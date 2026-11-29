package no.oystein.internkontroll.sync

import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.time.Duration.Companion.seconds

class SyncEngineTest {

    private val local = FakeLocalStore()
    private val remote = FakeRemote()
    private val tables = listOf(
        SyncTableSpec("profiles", push = false),
        SyncTableSpec("customers"),
        SyncTableSpec("buildings"),
    )

    private fun engine(
        config: SyncEngine.Config = SyncEngine.Config(),
        files: FileTransfer? = null,
        specs: List<SyncTableSpec> = tables,
    ) = SyncEngine(local, remote, specs, files, FixedClock(), config)

    // ------------------------------------------------------------------ push

    @Test
    fun `dirty rader pushes og markeres rene`() = runTest {
        local.edit("customers", "c1", "2026-11-27T11:00:00Z", "name" to "Kunde 1")
        local.edit("customers", "c2", "2026-11-27T11:00:01Z", "name" to "Kunde 2")

        val report = engine().sync()

        assertEquals(SyncOutcome.OK, report.outcome)
        assertEquals(2, report.pushed)
        assertEquals("Kunde 1", remote.rows("customers")["c1"]!!.str("name"))
        assertFalse(local.rows("customers")["c1"]!!.dirty)
        // Serverens updated_at er tatt inn lokalt
        assertNotNull(local.rows("customers")["c1"]!!.data.str("updated_at"))
    }

    @Test
    fun `endring under push forblir dirty og pushes i samme runde`() = runTest {
        local.edit("customers", "c1", "2026-11-27T11:00:00Z", "name" to "Før")
        var edited = false
        remote.beforeUpsert = { table, _ ->
            if (table == "customers" && !edited) {
                edited = true
                // Brukeren redigerer mens forespørselen er på vei
                local.edit("customers", "c1", "2026-11-27T11:00:05Z", "name" to "Etter")
            }
        }

        val report = engine().sync()

        assertEquals(SyncOutcome.OK, report.outcome)
        assertEquals("Etter", remote.rows("customers")["c1"]!!.str("name"))
        val entry = local.rows("customers")["c1"]!!
        assertFalse(entry.dirty)
        assertEquals("Etter", entry.data.str("name"))
        assertEquals(2L, entry.localVersion)
    }

    @Test
    fun `server nyere ved push - server vinner og konflikt logges`() = runTest {
        remote.otherDeviceWrites("customers", row("c1", "name" to "Fra kontoret", "client_updated_at" to "2026-11-27T11:30:00Z"))
        // Lokal endring med eldre klienttid (gjort offline tidligere)
        local.rows("customers")["c1"] = FakeLocalStore.Entry(row("c1", "name" to "Fra felt", "client_updated_at" to "2026-11-27T11:00:00Z"), dirty = true, localVersion = 1)

        val report = engine().sync()

        assertEquals(SyncOutcome.OK, report.outcome)
        assertEquals("Fra kontoret", remote.rows("customers")["c1"]!!.str("name"))
        assertEquals("Fra kontoret", local.rows("customers")["c1"]!!.data.str("name"))
        assertFalse(local.rows("customers")["c1"]!!.dirty)
        assertEquals(1, local.conflicts.size)
        assertEquals(ConflictResolution.SERVER_WON, local.conflicts.single().resolution)
        assertEquals("Fra felt", local.conflicts.single().localData!!.str("name"))
    }

    @Test
    fun `lokal nyere ved push - lokal vinner uten konflikt`() = runTest {
        remote.otherDeviceWrites("customers", row("c1", "name" to "Gammel", "client_updated_at" to "2026-11-27T09:00:00Z"))
        local.edit("customers", "c1", "2026-11-27T11:00:00Z", "name" to "Ny")

        engine().sync()

        assertEquals("Ny", remote.rows("customers")["c1"]!!.str("name"))
        assertTrue(local.conflicts.isEmpty())
    }

    @Test
    fun `tabeller pushes i FK-rekkefølge og skrivebeskyttede tabeller pushes ikke`() = runTest {
        local.edit("buildings", "b1", "2026-11-27T11:00:00Z", "customer_id" to "c1")
        local.edit("customers", "c1", "2026-11-27T11:00:01Z")
        local.edit("profiles", "p1", "2026-11-27T11:00:02Z", "full_name" to "Hacker")

        engine().sync()

        assertEquals(listOf("customers", "buildings"), remote.upsertLog)
        assertTrue(remote.rows("profiles").isEmpty())
    }

    @Test
    fun `avvist rad isoleres og blokkerer ikke resten`() = runTest {
        local.edit("customers", "ok1", "2026-11-27T11:00:00Z")
        local.edit("customers", "bad", "2026-11-27T11:00:01Z")
        local.edit("customers", "ok2", "2026-11-27T11:00:02Z")
        remote.rejectIf = { _, r -> r.id() == "bad" }

        val report = engine().sync()

        assertEquals(SyncOutcome.PARTIAL, report.outcome)
        assertEquals(setOf("ok1", "ok2"), remote.rows("customers").keys)
        assertTrue(local.rows("customers")["bad"]!!.dirty)
        assertNotNull(local.rows("customers")["bad"]!!.error)
        assertEquals("bad", report.rowErrors.single().rowId)

        // Neste runde, når feilen er rettet på server, går raden gjennom og feilen fjernes
        remote.rejectIf = { _, _ -> false }
        val second = engine().sync()
        assertEquals(SyncOutcome.OK, second.outcome)
        assertFalse(local.rows("customers")["bad"]!!.dirty)
        assertNull(local.rows("customers")["bad"]!!.error)
    }

    @Test
    fun `nettfeil avbryter runden og ingenting markeres ferdig`() = runTest {
        local.edit("customers", "c1", "2026-11-27T11:00:00Z")
        remote.failNetworkOnNextCall = true

        val report = engine().sync()

        assertEquals(SyncOutcome.NETWORK_ERROR, report.outcome)
        assertTrue(local.rows("customers")["c1"]!!.dirty)
    }

    @Test
    fun `bekreftelse tapt etter commit - ny push er idempotent og gir ingen konflikt`() = runTest {
        local.edit("customers", "c1", "2026-11-27T11:00:00Z", "name" to "X")
        remote.loseResponseOnNextUpsert = true

        val first = engine().sync()
        assertEquals(SyncOutcome.NETWORK_ERROR, first.outcome)
        assertTrue(local.rows("customers")["c1"]!!.dirty)
        assertEquals("X", remote.rows("customers")["c1"]!!.str("name"))

        val second = engine().sync()
        assertEquals(SyncOutcome.OK, second.outcome)
        assertFalse(local.rows("customers")["c1"]!!.dirty)
        assertTrue(local.conflicts.isEmpty())
        assertEquals(1, remote.rows("customers").size)
    }

    // ------------------------------------------------------------------ pull

    @Test
    fun `pull henter nye rader og lagrer cursor`() = runTest {
        remote.otherDeviceWrites("customers", row("c1", "name" to "A", "client_updated_at" to "2026-11-27T09:00:00Z"))
        remote.otherDeviceWrites("customers", row("c2", "name" to "B", "client_updated_at" to "2026-11-27T09:00:00Z"))

        val report = engine().sync()

        assertEquals(2, report.pulled)
        assertEquals(setOf("c1", "c2"), local.rows("customers").keys)
        assertEquals(remote.rows("customers")["c2"]!!.str("updated_at"), local.cursors["customers"])
    }

    @Test
    fun `pull overlapp fanger rad som ble committet med eldre updated_at`() = runTest {
        remote.otherDeviceWrites("customers", row("c1", "client_updated_at" to "2026-11-27T09:00:00Z"))
        engine().sync()
        val cursor = local.cursors["customers"]!!

        // En transaksjon som startet før forrige pull, men ble committet etterpå:
        val lateTs = Timestamps.minus(cursor, 30.seconds)
        remote.otherDeviceWrites("customers", row("late", "client_updated_at" to "2026-11-27T09:00:00Z"), updatedAt = lateTs)

        engine().sync()

        assertTrue("late" in local.rows("customers"))
        assertEquals(cursor, local.cursors["customers"]) // cursor går ikke bakover
    }

    @Test
    fun `sidevis henting med mange rader på samme tidsstempel`() = runTest {
        val sameTs = "2026-11-27T10:30:00Z"
        for (i in 1..7) {
            remote.otherDeviceWrites("customers", row("c$i", "client_updated_at" to sameTs), updatedAt = sameTs)
        }

        val report = engine(SyncEngine.Config(pullPageSize = 3)).sync()

        assertEquals(SyncOutcome.OK, report.outcome)
        assertEquals(7, local.rows("customers").size)
    }

    @Test
    fun `appen drepes midt i pull - neste runde fortsetter uten tap`() = runTest {
        for (i in 1..6) remote.otherDeviceWrites("customers", row("c$i", "client_updated_at" to "2026-11-27T09:00:00Z"))
        var transactions = 0
        local.onTransaction = {
            transactions++
            if (transactions == 2) throw IllegalStateException("prosess drept")
        }

        val first = engine(SyncEngine.Config(pullPageSize = 2)).sync()
        assertEquals(SyncOutcome.FAILED, first.outcome)
        // Første side er lagret atomisk sammen med cursoren; andre side er rullet tilbake helt
        assertEquals(setOf("c1", "c2"), local.rows("customers").keys)
        assertEquals(remote.rows("customers")["c2"]!!.str("updated_at"), local.cursors["customers"])

        local.onTransaction = null
        val second = engine(SyncEngine.Config(pullPageSize = 2)).sync()
        assertEquals(SyncOutcome.OK, second.outcome)
        assertEquals(6, local.rows("customers").size)
    }

    @Test
    fun `pull overskriver ikke nyere lokal endring - lokal beholdes og pushes`() = runTest {
        local.edit("customers", "c1", "2026-11-27T11:00:00Z", "name" to "Original")
        engine().sync()

        var once = false
        remote.beforePull = { table ->
            if (table == "customers" && !once) {
                once = true
                // Annen enhet skriver (med eldre klienttid) ...
                remote.otherDeviceWrites("customers", row("c1", "name" to "Kontor", "client_updated_at" to "2026-11-27T11:10:00Z"))
                // ... og brukeren redigerer lokalt akkurat nå (nyere klienttid)
                local.edit("customers", "c1", "2026-11-27T11:20:00Z", "name" to "Felt")
            }
        }

        val report = engine().sync()

        assertEquals(SyncOutcome.OK, report.outcome)
        assertEquals(ConflictResolution.LOCAL_KEPT, local.conflicts.single().resolution)
        assertEquals("Felt", local.rows("customers")["c1"]!!.data.str("name"))
        assertEquals("Felt", remote.rows("customers")["c1"]!!.str("name")) // pushet i andre push-runde
        assertFalse(local.rows("customers")["c1"]!!.dirty)
    }

    @Test
    fun `pull med nyere serverversjon over lokal dirty rad - server vinner og konflikt logges`() = runTest {
        local.edit("customers", "c1", "2026-11-27T11:00:00Z", "name" to "Original")
        engine().sync()

        var once = false
        remote.beforePull = { table ->
            if (table == "customers" && !once) {
                once = true
                // Enheten har klokke som går for sakte: lokal endring får eldre tid enn serverens
                local.edit("customers", "c1", "2026-11-27T11:05:00Z", "name" to "Felt")
                remote.otherDeviceWrites("customers", row("c1", "name" to "Kontor", "client_updated_at" to "2026-11-27T11:30:00Z"))
            }
        }

        engine().sync()

        assertEquals(ConflictResolution.SERVER_WON, local.conflicts.single().resolution)
        assertEquals("Kontor", local.rows("customers")["c1"]!!.data.str("name"))
        assertFalse(local.rows("customers")["c1"]!!.dirty)
    }

    @Test
    fun `slettinger (tombstones) synkes`() = runTest {
        remote.otherDeviceWrites("customers", row("c1", "client_updated_at" to "2026-11-27T09:00:00Z"))
        engine().sync()
        remote.otherDeviceWrites("customers", row("c1", "client_updated_at" to "2026-11-27T09:30:00Z", "deleted_at" to "2026-11-27T09:30:00Z"))

        engine().sync()

        assertEquals("2026-11-27T09:30:00Z", local.rows("customers")["c1"]!!.data.str("deleted_at"))
    }

    @Test
    fun `skrivebeskyttede tabeller hentes`() = runTest {
        remote.otherDeviceWrites("profiles", row("p1", "full_name" to "Ola", "client_updated_at" to "2026-11-27T09:00:00Z"))
        engine().sync()
        assertEquals("Ola", local.rows("profiles")["p1"]!!.data.str("full_name"))
    }

    // ------------------------------------------------------------------ filer

    @Test
    fun `vedleggsmetadata pushes først når filen er lastet opp`() = runTest {
        val specs = listOf(SyncTableSpec("attachments"))
        local.edit("attachments", "a1", "2026-11-27T11:00:00Z", "file_uploaded" to false)
        local.pushFilter["attachments"] = { it.data.str("file_uploaded") == "true" }

        // Første runde: opplasting feiler → metadata skal ikke pushes
        val failingFiles = object : FileTransfer {
            override suspend fun uploadPending() = 0
            override suspend fun downloadMissing() = 0
        }
        engine(files = failingFiles, specs = specs).sync()
        assertTrue(remote.rows("attachments").isEmpty())
        assertTrue(local.rows("attachments")["a1"]!!.dirty)

        // Andre runde: filen lastes opp først i runden → metadata pushes i samme runde
        val okFiles = object : FileTransfer {
            override suspend fun uploadPending(): Int {
                val e = local.rows("attachments")["a1"]!!
                local.rows("attachments")["a1"] = e.copy(data = e.data.with("file_uploaded" to true))
                return 1
            }
            override suspend fun downloadMissing() = 0
        }
        val report = engine(files = okFiles, specs = specs).sync()
        assertEquals(1, report.uploads)
        assertTrue("a1" in remote.rows("attachments"))
        assertFalse(local.rows("attachments")["a1"]!!.dirty)
    }

    @Test
    fun `parallelle synkkall kjøres etter hverandre`() = runTest {
        local.edit("customers", "c1", "2026-11-27T11:00:00Z")
        val e = engine()
        val a = async { e.sync() }
        val b = async { e.sync() }
        assertEquals(SyncOutcome.OK, a.await().outcome)
        assertEquals(SyncOutcome.OK, b.await().outcome)
        assertEquals(1, remote.upsertLog.size)
    }
}
