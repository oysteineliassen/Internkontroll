package no.oystein.internkontroll.data.local

import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EntitySerializationTest {

    @Test
    fun `lokale synkfelt sendes ikke til server`() {
        val json = SyncJson.encodeToJsonElement(
            AttachmentEntity.serializer(),
            AttachmentEntity(id = "a1", orgId = "o1", deviationId = "d1", storagePath = "o1/deviations/d1/a1.jpg",
                dirty = true, localVersion = 3, localPath = "/data/x.jpg", fileState = "LOCAL_PENDING"),
        ).jsonObject
        listOf("dirty", "localVersion", "syncError", "localPath", "fileState", "transferAttempts").forEach {
            assertFalse("$it skal ikke sendes", it in json)
        }
        assertEquals("o1/deviations/d1/a1.jpg", json["storage_path"]!!.jsonPrimitive.content)
        assertTrue("null-felt sendes eksplisitt (for å kunne tømmes)", "inspection_id" in json)
    }

    @Test
    fun `serverrad med ukjente kolonner og postgres-typer kan leses`() {
        val raw = """{"id":"c1","org_id":"o1","name":"Kunde","updated_at":"2026-11-27T10:00:00.123456+00:00",
            "client_updated_at":"2026-11-27T10:00:00+00:00","ny_kolonne":42,"deleted_at":null}"""
        val c = SyncJson.decodeFromString(CustomerEntity.serializer(), raw)
        assertEquals("Kunde", c.name)
        assertFalse(c.dirty)
    }

    @Test
    fun `avvik med numeric og bigint`() {
        val raw = """{"id":"d1","org_id":"o1","installation_id":"i1","title":"T","number":17,
            "severity":3,"cost_estimate":1250.50,"status":"apen"}"""
        val d = SyncJson.decodeFromString(DeviationEntity.serializer(), raw)
        assertEquals(17L, d.number)
        assertEquals(1250.5, d.costEstimate!!, 0.001)
    }
}

class DeviationLockTest {
    private val base = DeviationEntity(id = "d1", orgId = "o1", installationId = "i1", title = "T")

    @Test
    fun `nytt avvik som ikke er synket kan endres`() {
        assertFalse(base.isLockedInApp)
        // Lokale endringer setter ikke updatedAt
        assertFalse(base.touched("2026-11-27T12:00:00Z", 2).isLockedInApp)
    }

    @Test
    fun `avvik som er bekreftet av server er låst`() {
        val fromServer = SyncJson.decodeFromString(
            DeviationEntity.serializer(),
            """{"id":"d1","org_id":"o1","installation_id":"i1","title":"T","updated_at":"2026-11-27T12:00:00+00:00"}""",
        )
        assertTrue(fromServer.isLockedInApp)
        assertTrue(fromServer.touched("2026-11-27T13:00:00Z", 1).isLockedInApp)
    }
}
