package no.oystein.internkontroll.sync

import kotlinx.coroutines.Dispatchers
import no.oystein.internkontroll.platform.IoDispatcher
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
import kotlinx.datetime.Instant
import no.oystein.internkontroll.data.local.tx
import no.oystein.internkontroll.platform.SyncScheduler
import no.oystein.internkontroll.platform.fs
import okio.Path
import okio.Path.Companion.toPath
import kotlin.uuid.Uuid

/** Kjører synkmotoren og lagrer resultatet for Synkstatus-skjermen. */
class SyncRunner(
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
        // Database v4 har nye kolonner (ansvarlig på kontroll, ordre på avvik): hent disse tabellene på nytt én gang.
        if (prefs.firstTime("resync_v4")) db.syncMeta().deleteCursors(listOf("inspections", "deviations"))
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

/**
 * Lokale vedleggsfiler i appens private lagring. [baseDir] er appens filmappe,
 * [cacheDir] mappen for midlertidige kamerabilder (gis av plattformen).
 */
class AttachmentFiles(baseDir: String, cacheDir: String) : LocalFiles {
    val dir: Path = baseDir.toPath() / "attachments"
    val captureDir: Path = cacheDir.toPath() / "captures"

    init {
        fs.createDirectories(dir)
        fs.createDirectories(captureDir)
    }

    fun fileFor(attachmentId: String, ext: String = "jpg"): String = (dir / "$attachmentId.$ext").toString()

    override fun read(localPath: String): ByteArray? {
        val p = localPath.toPath()
        return if (fs.exists(p)) fs.read(p) { readByteArray() } else null
    }

    override fun writeDownloaded(attachmentId: String, mimeType: String, bytes: ByteArray): String {
        val target = fileFor(attachmentId, extensionFor(mimeType)).toPath()
        val tmp = dir / "${target.name}.tmp"
        fs.write(tmp) { write(bytes) }
        fs.atomicMove(tmp, target)
        return target.toString()
    }

    fun deleteAll() {
        listOf(dir, captureDir).forEach { d -> runCatching { fs.list(d).forEach { fs.delete(it) } } }
    }

    fun newCaptureFile(): String = (captureDir / "capture-${Uuid.random()}.jpg").toString()

    companion object {
        fun extensionFor(mimeType: String) = when (mimeType) {
            "image/png" -> "png"
            "image/webp" -> "webp"
            "application/pdf" -> "pdf"
            else -> "jpg"
        }
    }
}

/** Room-implementasjon av vedleggskøen. */
class RoomAttachmentQueue(private val db: AppDatabase) : AttachmentQueue {
    private val dao get() = db.attachments()

    private fun AttachmentEntity.toPending() = PendingFile(id, storagePath, localPath, mimeType, transferAttempts)

    override suspend fun pendingUploads(now: Instant, limit: Int) =
        dao.pendingUploads(now.toEpochMilliseconds(), limit).map { it.toPending() }

    override suspend fun pendingDownloads(now: Instant, limit: Int) =
        dao.pendingDownloads(now.toEpochMilliseconds(), limit).map { it.toPending() }

    private suspend fun update(id: String, change: (AttachmentEntity) -> AttachmentEntity) {
        db.tx { dao.byId(id)?.let { dao.upsert(change(it)) } }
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
            nextAttemptAt = nextAttemptAt.toEpochMilliseconds(),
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

class SyncStatusRepository(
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

    fun syncNow() = scheduler.syncNow()

    suspend fun retryFailed() = withContext(IoDispatcher) {
        db.attachments().retryFailedUploads()
        db.attachments().resetBackoff()
        scheduler.syncNow()
    }
}
