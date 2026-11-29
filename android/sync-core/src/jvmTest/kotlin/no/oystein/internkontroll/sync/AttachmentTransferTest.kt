package no.oystein.internkontroll.sync

import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import kotlinx.datetime.Instant
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.seconds

class AttachmentTransferTest {

    private val clock = FixedClock()

    private class Item(
        val id: String,
        var state: FileState,
        var localPath: String?,
        var attempts: Int = 0,
        var nextAttemptAt: Instant = Instant.fromEpochMilliseconds(0),
        var error: String? = null,
    )

    private val items = mutableMapOf<String, Item>()

    private val queue = object : AttachmentQueue {
        private fun toPending(i: Item) = PendingFile(i.id, "org/deviations/d1/${i.id}.jpg", i.localPath, "image/jpeg", i.attempts)

        override suspend fun pendingUploads(now: Instant, limit: Int) = items.values
            .filter { it.state == FileState.LOCAL_PENDING && it.nextAttemptAt <= now }
            .take(limit).map(::toPending)

        override suspend fun pendingDownloads(now: Instant, limit: Int) = items.values
            .filter { it.state == FileState.REMOTE_ONLY && it.nextAttemptAt <= now }
            .take(limit).map(::toPending)

        override suspend fun markUploaded(attachmentId: String) {
            items[attachmentId]!!.apply { state = FileState.UPLOADED; attempts = 0; error = null }
        }

        override suspend fun markDownloaded(attachmentId: String, localPath: String) {
            items[attachmentId]!!.apply { state = FileState.DOWNLOADED; this.localPath = localPath }
        }

        override suspend fun markAttemptFailed(attachmentId: String, attempts: Int, nextAttemptAt: Instant, error: String, permanent: Boolean) {
            items[attachmentId]!!.apply {
                this.attempts = attempts; this.nextAttemptAt = nextAttemptAt; this.error = error
                if (permanent && state == FileState.LOCAL_PENDING) state = FileState.FAILED
            }
        }
    }

    private val uploaded = mutableMapOf<String, ByteArray>()
    private var storageFailure: Exception? = null

    private val storage = object : RemoteFileStorage {
        override suspend fun upload(storagePath: String, bytes: ByteArray, mimeType: String) {
            storageFailure?.let { throw it }
            uploaded[storagePath] = bytes // upsert: samme sti overskrives
        }

        override suspend fun download(storagePath: String): ByteArray {
            storageFailure?.let { throw it }
            return uploaded[storagePath] ?: throw RemoteException.Rejected("Object not found")
        }
    }

    private val disk = mutableMapOf("/files/a1.jpg" to byteArrayOf(1, 2, 3))

    private val files = object : LocalFiles {
        override fun read(localPath: String) = disk[localPath]
        override fun writeDownloaded(attachmentId: String, mimeType: String, bytes: ByteArray): String {
            val p = "/files/$attachmentId.jpg"; disk[p] = bytes; return p
        }
    }

    private val transfer = AttachmentTransfer(queue, storage, files, clock)

    @Test
    fun `laster opp ventende fil og markerer den`() = runTest {
        items["a1"] = Item("a1", FileState.LOCAL_PENDING, "/files/a1.jpg")

        assertEquals(1, transfer.uploadPending())
        assertEquals(FileState.UPLOADED, items["a1"]!!.state)
        assertArrayEquals(byteArrayOf(1, 2, 3), uploaded["org/deviations/d1/a1.jpg"])
    }

    @Test
    fun `serverfeil gir backoff og nytt forsøk først etter ventetid`() = runTest {
        items["a1"] = Item("a1", FileState.LOCAL_PENDING, "/files/a1.jpg")
        storageFailure = RemoteException.Rejected("500")

        transfer.uploadPending()
        assertEquals(1, items["a1"]!!.attempts)
        assertEquals(clock.instant + 30.seconds, items["a1"]!!.nextAttemptAt)

        // Før ventetiden: ingen nye forsøk
        transfer.uploadPending()
        assertEquals(1, items["a1"]!!.attempts)

        // Etter ventetiden, og serveren er frisk igjen
        storageFailure = null
        clock.instant = clock.instant + 31.seconds
        transfer.uploadPending()
        assertEquals(FileState.UPLOADED, items["a1"]!!.state)
    }

    @Test
    fun `etter maks forsøk markeres opplastingen som feilet`() = runTest {
        items["a1"] = Item("a1", FileState.LOCAL_PENDING, "/files/a1.jpg", attempts = RetryPolicy.MAX_UPLOAD_ATTEMPTS - 1)
        storageFailure = RuntimeException("boom")

        transfer.uploadPending()

        assertEquals(FileState.FAILED, items["a1"]!!.state)
    }

    @Test
    fun `manglende lokal fil er permanent feil`() = runTest {
        items["a2"] = Item("a2", FileState.LOCAL_PENDING, "/files/finnes-ikke.jpg")
        transfer.uploadPending()
        assertEquals(FileState.FAILED, items["a2"]!!.state)
    }

    @Test
    fun `nettfeil kastes videre uten å telle som forsøk`() = runTest {
        items["a1"] = Item("a1", FileState.LOCAL_PENDING, "/files/a1.jpg")
        storageFailure = RemoteException.Network("offline")
        try {
            transfer.uploadPending()
            fail("forventet nettfeil")
        } catch (e: RemoteException.Network) {
            // ok
        }
        assertEquals(0, items["a1"]!!.attempts)
        assertEquals(FileState.LOCAL_PENDING, items["a1"]!!.state)
    }

    @Test
    fun `ny opplasting etter avbrudd er idempotent`() = runTest {
        items["a1"] = Item("a1", FileState.LOCAL_PENDING, "/files/a1.jpg")
        transfer.uploadPending()
        // Appen ble drept før markUploaded ble lagret:
        items["a1"]!!.state = FileState.LOCAL_PENDING
        transfer.uploadPending()
        assertEquals(1, uploaded.size)
        assertEquals(FileState.UPLOADED, items["a1"]!!.state)
    }

    @Test
    fun `nedlasting av bilder fra andre enheter`() = runTest {
        uploaded["org/deviations/d1/b1.jpg"] = byteArrayOf(9, 9)
        items["b1"] = Item("b1", FileState.REMOTE_ONLY, null)

        assertEquals(1, transfer.downloadMissing())
        assertEquals(FileState.DOWNLOADED, items["b1"]!!.state)
        assertArrayEquals(byteArrayOf(9, 9), disk[items["b1"]!!.localPath])
    }

    @Test
    fun `backoff øker eksponentielt og er begrenset til en time`() {
        assertEquals(30.seconds, RetryPolicy.delayFor(1))
        assertEquals(60.seconds, RetryPolicy.delayFor(2))
        assertEquals(120.seconds, RetryPolicy.delayFor(3))
        assertEquals(1.hours, RetryPolicy.delayFor(30))
    }

    @Test
    fun `bildestørrelse - lengste side maks 2000 px`() {
        assertEquals(2000 to 1500, ImageSizing.targetSize(4000, 3000))
        assertEquals(1125 to 2000, ImageSizing.targetSize(2250, 4000))
        assertEquals(800 to 600, ImageSizing.targetSize(800, 600))
        assertEquals(2, ImageSizing.inSampleSize(4000, 3000))
        assertEquals(4, ImageSizing.inSampleSize(8000, 6000))
        assertEquals(1, ImageSizing.inSampleSize(3000, 2000))
        assertTrue(ImageSizing.inSampleSize(1000, 1000) == 1)
    }
}
