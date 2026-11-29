package no.oystein.internkontroll.sync

import kotlinx.coroutines.CancellationException
import kotlinx.datetime.Instant
import kotlin.math.roundToInt
import kotlin.time.Duration
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.seconds

/** Filtilstand for et vedlegg på denne enheten. */
enum class FileState {
    /** Tatt på denne enheten, venter på opplasting. Metadata pushes ikke ennå. */
    LOCAL_PENDING,
    /** Lastet opp; lokal kopi finnes. */
    UPLOADED,
    /** Opplasting feilet for mange ganger; krever «Prøv igjen». */
    FAILED,
    /** Finnes på server, ikke lastet ned. */
    REMOTE_ONLY,
    /** Lastet ned fra server; lokal kopi finnes. */
    DOWNLOADED,
}

data class PendingFile(
    val attachmentId: String,
    val storagePath: String,
    val localPath: String?,
    val mimeType: String,
    val attempts: Int,
)

/** Kø-tilstanden for vedleggsfiler (Room i appen). */
interface AttachmentQueue {
    suspend fun pendingUploads(now: Instant, limit: Int): List<PendingFile>
    suspend fun pendingDownloads(now: Instant, limit: Int): List<PendingFile>
    suspend fun markUploaded(attachmentId: String)
    suspend fun markDownloaded(attachmentId: String, localPath: String)
    suspend fun markAttemptFailed(attachmentId: String, attempts: Int, nextAttemptAt: Instant, error: String, permanent: Boolean)
}

/** Fjernlagring (Supabase Storage). Opplasting skal være upsert (idempotent). */
interface RemoteFileStorage {
    suspend fun upload(storagePath: String, bytes: ByteArray, mimeType: String)
    suspend fun download(storagePath: String): ByteArray
}

/** Lokale filer. */
interface LocalFiles {
    fun read(localPath: String): ByteArray?
    /** Lagre nedlastet fil, returner lokal sti. */
    fun writeDownloaded(attachmentId: String, mimeType: String, bytes: ByteArray): String
}

/** Eksponentiell backoff: 30 s, 1 min, 2 min … maks 1 time. */
object RetryPolicy {
    const val MAX_UPLOAD_ATTEMPTS = 10
    private val BASE: Duration = 30.seconds
    private val MAX: Duration = 1.hours

    fun delayFor(attempts: Int): Duration {
        if (attempts <= 0) return Duration.ZERO
        val shift = (attempts - 1).coerceAtMost(20)
        val d = BASE * (1L shl shift).toDouble()
        return if (d > MAX) MAX else d
    }
}

/**
 * Laster opp ventende bilder og laster ned manglende bilder.
 *
 *  - Opplasting til fast sti med upsert, så et nytt forsøk etter avbrudd er ufarlig.
 *  - Nettfeil avbryter hele runden (kastes videre), uten å telle som forsøk.
 *  - Andre feil gir backoff; etter [RetryPolicy.MAX_UPLOAD_ATTEMPTS] markeres opplastingen FAILED.
 *  - Mangler den lokale filen, er feilen permanent.
 */
class AttachmentTransfer(
    private val queue: AttachmentQueue,
    private val storage: RemoteFileStorage,
    private val files: LocalFiles,
    private val clock: Clock = Clock.SYSTEM,
    private val batchSize: Int = 20,
) : FileTransfer {

    override suspend fun uploadPending(): Int {
        var count = 0
        val tried = mutableSetOf<String>()
        while (true) {
            val batch = queue.pendingUploads(clock.now(), batchSize).filter { it.attachmentId !in tried }
            if (batch.isEmpty()) return count
            for (file in batch) {
                tried += file.attachmentId
                val bytes = file.localPath?.let(files::read)
                if (bytes == null) {
                    queue.markAttemptFailed(file.attachmentId, file.attempts + 1, clock.now(),
                        "Lokal bildefil mangler", permanent = true)
                    continue
                }
                try {
                    storage.upload(file.storagePath, bytes, file.mimeType)
                    queue.markUploaded(file.attachmentId)
                    count++
                } catch (e: CancellationException) {
                    throw e
                } catch (e: RemoteException.Network) {
                    throw e
                } catch (e: RemoteException.Auth) {
                    throw e
                } catch (e: Exception) {
                    val attempts = file.attempts + 1
                    queue.markAttemptFailed(
                        file.attachmentId, attempts,
                        clock.now() + RetryPolicy.delayFor(attempts),
                        e.message ?: "Opplasting feilet",
                        permanent = attempts >= RetryPolicy.MAX_UPLOAD_ATTEMPTS,
                    )
                }
            }
        }
    }

    override suspend fun downloadMissing(): Int {
        var count = 0
        val tried = mutableSetOf<String>()
        while (true) {
            val batch = queue.pendingDownloads(clock.now(), batchSize).filter { it.attachmentId !in tried }
            if (batch.isEmpty()) return count
            for (file in batch) {
                tried += file.attachmentId
                try {
                    val bytes = storage.download(file.storagePath)
                    val path = files.writeDownloaded(file.attachmentId, file.mimeType, bytes)
                    queue.markDownloaded(file.attachmentId, path)
                    count++
                } catch (e: CancellationException) {
                    throw e
                } catch (e: RemoteException.Network) {
                    throw e
                } catch (e: RemoteException.Auth) {
                    throw e
                } catch (e: Exception) {
                    val attempts = file.attempts + 1
                    queue.markAttemptFailed(
                        file.attachmentId, attempts,
                        clock.now() + RetryPolicy.delayFor(attempts),
                        e.message ?: "Nedlasting feilet",
                        permanent = false,
                    )
                }
            }
        }
    }
}

/** Beregning for bildekomprimering (lengste side maks [maxSide] px). */
object ImageSizing {
    const val MAX_SIDE = 2000
    const val JPEG_QUALITY = 80

    /** Største potens av 2 som gir bilde ≥ maxSide (for BitmapFactory.inSampleSize). */
    fun inSampleSize(width: Int, height: Int, maxSide: Int = MAX_SIDE): Int {
        var sample = 1
        val longest = maxOf(width, height)
        while (longest / (sample * 2) >= maxSide) sample *= 2
        return sample
    }

    /** Målstørrelse som bevarer sideforhold. */
    fun targetSize(width: Int, height: Int, maxSide: Int = MAX_SIDE): Pair<Int, Int> {
        val longest = maxOf(width, height)
        if (longest <= maxSide) return width to height
        val scale = maxSide.toDouble() / longest
        return maxOf(1, (width * scale).roundToInt()) to maxOf(1, (height * scale).roundToInt())
    }
}
