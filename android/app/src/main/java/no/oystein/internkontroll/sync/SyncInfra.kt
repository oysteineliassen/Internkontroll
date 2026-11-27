package no.oystein.internkontroll.sync

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import androidx.exifinterface.media.ExifInterface
import androidx.hilt.work.HiltWorker
import androidx.room.withTransaction
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import no.oystein.internkontroll.data.local.AppDatabase
import no.oystein.internkontroll.data.local.AttachmentEntity
import no.oystein.internkontroll.data.local.SyncRunEntity
import no.oystein.internkontroll.data.repo.SessionPrefs
import java.io.File
import java.time.Instant
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton

// ============================================================================ planlegging

@Singleton
class SyncScheduler @Inject constructor(@ApplicationContext private val context: Context) {
    private val wm get() = WorkManager.getInstance(context)
    private val network = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    /** Periodisk synk hvert 15. minutt når nett finnes. */
    fun schedulePeriodic() {
        val req = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(network)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        wm.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, req)
    }

    /**
     * Etter lokal endring: synk om ca. 5 sekunder (debounce). Står det allerede en
     * forespørsel i kø, gjøres ingenting – den vil ta med endringen.
     */
    fun requestSync() {
        val req = OneTimeWorkRequestBuilder<SyncWorker>()
            .setInitialDelay(5, TimeUnit.SECONDS)
            .setConstraints(network)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        wm.enqueueUniqueWork(AUTO, ExistingWorkPolicy.KEEP, req)
    }

    /** «Synkroniser»-knappen. */
    fun syncNow() {
        val req = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(network)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        wm.enqueueUniqueWork(MANUAL, ExistingWorkPolicy.REPLACE, req)
    }

    fun cancelAll() {
        listOf(PERIODIC, AUTO, MANUAL).forEach { wm.cancelUniqueWork(it) }
    }

    /** true når en manuell synk venter på nett. */
    val waitingForNetwork: Flow<Boolean> = wm.getWorkInfosForUniqueWorkFlow(MANUAL)
        .map { infos -> infos.any { it.state == WorkInfo.State.ENQUEUED } }

    private companion object {
        const val PERIODIC = "sync-periodic"
        const val AUTO = "sync-auto"
        const val MANUAL = "sync-manual"
    }
}

// ============================================================================ worker

@HiltWorker
class SyncWorker @AssistedInject constructor(
    @Assisted context: Context,
    @Assisted params: WorkerParameters,
    private val runner: SyncRunner,
) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        val report = runner.run() ?: return Result.success() // ikke innlogget
        return when (report.outcome) {
            SyncOutcome.OK, SyncOutcome.PARTIAL -> Result.success()
            SyncOutcome.NETWORK_ERROR -> if (runAttemptCount < 20) Result.retry() else Result.failure()
            SyncOutcome.AUTH_ERROR -> Result.failure() // brukeren må logge inn på nytt
            SyncOutcome.FAILED -> if (runAttemptCount < 5) Result.retry() else Result.failure()
        }
    }
}

/** Kjører synkmotoren og lagrer resultatet for Synkstatus-skjermen. */
@Singleton
class SyncRunner @Inject constructor(
    private val engine: SyncEngine,
    private val db: AppDatabase,
    private val prefs: SessionPrefs,
) {
    private val _running = MutableStateFlow(false)
    val running: StateFlow<Boolean> = _running.asStateFlow()

    private val _authProblem = MutableStateFlow(false)
    /** Sesjonen er utløpt/ugyldig – brukeren bør logge inn på nytt. */
    val authProblem: StateFlow<Boolean> = _authProblem.asStateFlow()

    suspend fun run(): SyncReport? {
        if (prefs.userId.value == null) return null
        _running.value = true
        try {
            val report = engine.sync()
            _authProblem.value = report.outcome == SyncOutcome.AUTH_ERROR
            db.syncMeta().insertRun(
                SyncRunEntity(
                    startedAt = report.startedAt,
                    finishedAt = report.finishedAt,
                    outcome = report.outcome.name,
                    message = report.message ?: report.tableErrors.firstOrNull()?.let { "${it.table}: ${it.message}" },
                    pushed = report.pushed,
                    pulled = report.pulled,
                    conflicts = report.conflicts,
                    uploads = report.uploads,
                    downloads = report.downloads,
                    errors = report.rowErrors.size + report.tableErrors.size,
                ),
            )
            db.syncMeta().trimRuns()
            db.syncMeta().trimConflicts()
            return report
        } finally {
            _running.value = false
        }
    }
}

// ============================================================================ filer

/** Lokale vedleggsfiler i appens private lagring. */
@Singleton
class AttachmentFiles @Inject constructor(@ApplicationContext context: Context) : LocalFiles {
    val dir: File = File(context.filesDir, "attachments").apply { mkdirs() }
    val captureDir: File = File(context.cacheDir, "captures").apply { mkdirs() }

    fun fileFor(attachmentId: String, ext: String = "jpg") = File(dir, "$attachmentId.$ext")

    override fun read(localPath: String): ByteArray? = File(localPath).takeIf { it.exists() }?.readBytes()

    override fun writeDownloaded(attachmentId: String, mimeType: String, bytes: ByteArray): String {
        val target = fileFor(attachmentId, extensionFor(mimeType))
        val tmp = File(dir, "${target.name}.tmp")
        tmp.writeBytes(bytes)
        if (!tmp.renameTo(target)) {
            target.delete(); tmp.renameTo(target)
        }
        return target.absolutePath
    }

    fun deleteAll() {
        dir.listFiles()?.forEach { it.delete() }
        captureDir.listFiles()?.forEach { it.delete() }
    }

    fun newCaptureFile(): File = File(captureDir, "capture-${System.nanoTime()}.jpg")

    companion object {
        fun extensionFor(mimeType: String) = when (mimeType) {
            "image/png" -> "png"
            "image/webp" -> "webp"
            "application/pdf" -> "pdf"
            else -> "jpg"
        }
    }
}

/** Komprimerer kamerabilder: lengste side ≤ 2000 px, JPEG 80 %, riktig rotasjon, uten EXIF/GPS. */
object ImageCompressor {
    data class Result(val width: Int, val height: Int, val sizeBytes: Long)

    fun compress(source: File, target: File): Result {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(source.absolutePath, bounds)
        require(bounds.outWidth > 0 && bounds.outHeight > 0) { "Kunne ikke lese bildet" }

        val opts = BitmapFactory.Options().apply {
            inSampleSize = ImageSizing.inSampleSize(bounds.outWidth, bounds.outHeight)
        }
        var bitmap = BitmapFactory.decodeFile(source.absolutePath, opts)
            ?: throw IllegalArgumentException("Kunne ikke dekode bildet")

        val rotation = when (ExifInterface(source.absolutePath)
            .getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
        val (tw, th) = ImageSizing.targetSize(bitmap.width, bitmap.height)
        val matrix = Matrix().apply {
            postScale(tw.toFloat() / bitmap.width, th.toFloat() / bitmap.height)
            if (rotation != 0f) postRotate(rotation)
        }
        if (rotation != 0f || tw != bitmap.width || th != bitmap.height) {
            val transformed = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
            if (transformed !== bitmap) bitmap.recycle()
            bitmap = transformed
        }

        val tmp = File(target.parentFile, "${target.name}.tmp")
        tmp.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, ImageSizing.JPEG_QUALITY, it) }
        if (!tmp.renameTo(target)) {
            target.delete(); tmp.renameTo(target)
        }
        val result = Result(bitmap.width, bitmap.height, target.length())
        bitmap.recycle()
        return result
    }
}

/** Room-implementasjon av vedleggskøen. */
class RoomAttachmentQueue(private val db: AppDatabase) : AttachmentQueue {
    private val dao get() = db.attachments()

    private fun AttachmentEntity.toPending() = PendingFile(id, storagePath, localPath, mimeType, transferAttempts)

    override suspend fun pendingUploads(now: Instant, limit: Int) =
        dao.pendingUploads(now.toEpochMilli(), limit).map { it.toPending() }

    override suspend fun pendingDownloads(now: Instant, limit: Int) =
        dao.pendingDownloads(now.toEpochMilli(), limit).map { it.toPending() }

    private suspend fun update(id: String, change: (AttachmentEntity) -> AttachmentEntity) {
        db.withTransaction { dao.byId(id)?.let { dao.upsert(change(it)) } }
    }

    override suspend fun markUploaded(attachmentId: String) = update(attachmentId) {
        it.copy(fileState = FileState.UPLOADED.name, transferAttempts = 0, nextAttemptAt = 0, transferError = null)
    }

    override suspend fun markDownloaded(attachmentId: String, localPath: String) = update(attachmentId) {
        it.copy(fileState = FileState.DOWNLOADED.name, localPath = localPath, transferAttempts = 0, nextAttemptAt = 0, transferError = null)
    }

    override suspend fun markAttemptFailed(
        attachmentId: String,
        attempts: Int,
        nextAttemptAt: Instant,
        error: String,
        permanent: Boolean,
    ) = update(attachmentId) {
        val failed = permanent && it.fileState == FileState.LOCAL_PENDING.name
        it.copy(
            transferAttempts = attempts,
            nextAttemptAt = nextAttemptAt.toEpochMilli(),
            transferError = error,
            fileState = if (failed) FileState.FAILED.name else it.fileState,
        )
    }
}

// ============================================================================ status

data class SyncStatus(
    val pendingChanges: Int,
    val pendingUploads: Int,
    val pendingDownloads: Int,
    val running: Boolean,
    val lastSuccess: SyncRunEntity?,
)

@Singleton
class SyncStatusRepository @Inject constructor(
    private val db: AppDatabase,
    private val runner: SyncRunner,
    private val scheduler: SyncScheduler,
) {
    val status: Flow<SyncStatus> = combine(
        db.syncMeta().observePendingChanges(),
        db.attachments().observePendingUploadCount(),
        db.attachments().observePendingDownloadCount(),
        runner.running,
        db.syncMeta().observeLastSuccessful(),
    ) { changes, uploads, downloads, running, last -> SyncStatus(changes, uploads, downloads, running, last) }

    val runs = db.syncMeta().observeRuns()
    val conflicts = db.syncMeta().observeConflicts()
    val rowErrors = db.syncMeta().observeRowErrors()
    val failedUploads = db.attachments().observeFailedUploads()
    val authProblem = runner.authProblem
    val waitingForNetwork = scheduler.waitingForNetwork

    fun syncNow() = scheduler.syncNow()

    suspend fun retryFailed() = withContext(Dispatchers.IO) {
        db.attachments().retryFailedUploads()
        db.attachments().resetBackoff()
        scheduler.syncNow()
    }
}
