package no.oystein.internkontroll.data.local

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * Room 2.7 (felles kode): skrivetransaksjoner via useWriterConnection på Android,
 * nestede transaksjoner (synkmotoren + markPushed) og tømming av alle tabeller.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RoomTransactionTest {
    private lateinit var db: AppDatabase

    @Before
    fun setUp() {
        db = Room.inMemoryDatabaseBuilder<AppDatabase>(ApplicationProvider.getApplicationContext())
            .allowMainThreadQueries()
            .build()
    }

    @After
    fun tearDown() = db.close()

    private fun customer(id: String, name: String) = CustomerEntity(id = id, orgId = "o1", name = name)

    @Test
    fun `transaksjon lagrer og nestet transaksjon virker`() = runBlocking {
        db.tx {
            db.customers().upsert(customer("c1", "Kunde 1"))
            db.tx { db.customers().upsert(customer("c2", "Kunde 2")) }
        }
        assertEquals("Kunde 1", db.customers().byId("c1")?.name)
        assertEquals("Kunde 2", db.customers().byId("c2")?.name)
    }

    @Test
    fun `feil i transaksjon ruller tilbake`() = runBlocking {
        runCatching {
            db.tx {
                db.customers().upsert(customer("c3", "Skal bort"))
                error("avbrutt")
            }
        }
        assertNull(db.customers().byId("c3"))
    }

    @Test
    fun `clearAll tømmer tabellene`() = runBlocking {
        db.customers().upsert(customer("c4", "Kunde 4"))
        db.syncMeta().setCursor(SyncCursorEntity("customers", "2026-01-01T00:00:00Z"))
        db.clearAll()
        assertNull(db.customers().byId("c4"))
        assertNull(db.syncMeta().cursor("customers"))
    }

    @Test
    fun `RoomLocalStore markPushed inne i transaksjon`() = runBlocking {
        val store = RoomLocalStore(db)
        store.transaction {
            store.customers.save(customer("c5", "Ny"), "2026-01-01T00:00:00Z")
        }
        val row = store.customers.get("c5")!!
        val pushed = store.transaction { store.customers.markPushed("c5", row.localVersion, row.data) }
        assertEquals(true, pushed)
        assertEquals(false, store.customers.entity("c5")!!.dirty)
    }
}
