package no.oystein.internkontroll.sync

import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.datetime.Instant
import kotlin.time.Duration.Companion.seconds

fun row(id: String, vararg fields: Pair<String, Any?>): JsonObject = JsonObject(
    mapOf("id" to JsonPrimitive(id)) + fields.associate { (k, v) ->
        k to when (v) {
            null -> JsonNull
            is String -> JsonPrimitive(v)
            is Number -> JsonPrimitive(v)
            is Boolean -> JsonPrimitive(v)
            else -> error("ukjent type")
        }
    },
)

fun JsonObject.with(vararg fields: Pair<String, Any?>): JsonObject {
    val extra = row("x", *fields).filterKeys { it != "id" }
    return JsonObject(this + extra)
}

/** Lokal database i minnet med ekte transaksjonssemantikk (rollback ved unntak). */
class FakeLocalStore : LocalStore {
    data class Entry(
        val data: JsonObject,
        val dirty: Boolean,
        val localVersion: Long,
        val error: String? = null,
    )

    val tables = mutableMapOf<String, MutableMap<String, Entry>>()
    val cursors = mutableMapOf<String, String>()
    val conflicts = mutableListOf<SyncConflict>()

    /** Kalles i starten av hver transaksjon (for å simulere at appen drepes). */
    var onTransaction: (() -> Unit)? = null

    /** Ekstra filter for push-klare rader (f.eks. vedlegg som ikke er lastet opp). */
    val pushFilter = mutableMapOf<String, (Entry) -> Boolean>()

    fun rows(table: String) = tables.getOrPut(table) { linkedMapOf() }

    /** Simuler en lokal endring via repository: dirty + versjon + klienttid. */
    fun edit(table: String, id: String, clientUpdatedAt: String, vararg fields: Pair<String, Any?>) {
        val existing = rows(table)[id]
        val base = existing?.data ?: row(id)
        rows(table)[id] = Entry(
            data = base.with(*fields, "client_updated_at" to clientUpdatedAt),
            dirty = true,
            localVersion = (existing?.localVersion ?: 0) + 1,
        )
    }

    private var depth = 0

    override suspend fun <R> transaction(block: suspend () -> R): R {
        if (depth == 0) onTransaction?.invoke()
        val snapshotTables = tables.mapValues { LinkedHashMap(it.value) }
        val snapshotCursors = HashMap(cursors)
        val snapshotConflicts = conflicts.toList()
        depth++
        try {
            return block()
        } catch (e: Throwable) {
            if (depth == 1) {
                tables.clear(); tables.putAll(snapshotTables.mapValues { it.value.toMutableMap() })
                cursors.clear(); cursors.putAll(snapshotCursors)
                conflicts.clear(); conflicts.addAll(snapshotConflicts)
            }
            throw e
        } finally {
            depth--
        }
    }

    override suspend fun getCursor(table: String) = cursors[table]
    override suspend fun setCursor(table: String, cursor: String) { cursors[table] = cursor }
    override suspend fun logConflict(conflict: SyncConflict) { conflicts += conflict }

    override fun table(name: String): LocalTable = object : LocalTable {
        override val name = name
        private val map get() = rows(name)

        override suspend fun dirtyRows(limit: Int, excludeIds: Set<String>) = map.entries
            .filter { it.value.dirty && it.key !in excludeIds && (pushFilter[name]?.invoke(it.value) ?: true) }
            .sortedBy { it.value.data.str("client_updated_at") }
            .take(limit)
            .map { LocalRow(it.key, it.value.localVersion, true, it.value.data.str("client_updated_at"), it.value.data) }

        override suspend fun get(id: String) = map[id]?.let {
            LocalRow(id, it.localVersion, it.dirty, it.data.str("client_updated_at"), it.data)
        }

        override suspend fun putFromServer(row: JsonObject) {
            val id = row.id()
            map[id] = Entry(row, dirty = false, localVersion = map[id]?.localVersion ?: 0)
        }

        override suspend fun markPushed(id: String, pushedVersion: Long, serverRow: JsonObject): Boolean {
            val cur = map[id] ?: return false
            if (cur.localVersion != pushedVersion) return false
            map[id] = Entry(serverRow, dirty = false, localVersion = cur.localVersion)
            return true
        }

        override suspend fun setSyncError(id: String, error: String?) {
            map[id]?.let { map[id] = it.copy(error = error) }
        }

        override suspend fun countDirty() = map.values.count { it.dirty && (pushFilter[name]?.invoke(it) ?: true) }
    }
}

/**
 * Server i minnet som oppfører seg som Postgres-triggerne:
 *  - updated_at settes av server (stigende klokke)
 *  - last-write-wins: eldre client_updated_at forkastes og returneres ikke
 */
class FakeRemote : RemoteSource {
    val tables = mutableMapOf<String, MutableMap<String, JsonObject>>()
    var serverTime: Instant = Instant.parse("2026-11-27T10:00:00Z")
    val upsertLog = mutableListOf<String>()

    /** Kaster Network før neste kall. */
    var failNetworkOnNextCall = false
    /** Lagrer på server, men "mister" svaret (nettet faller ut etter commit). */
    var loseResponseOnNextUpsert = false
    /** Avvis rader som matcher (simulerer RLS/FK-feil for hele batchen). */
    var rejectIf: (String, JsonObject) -> Boolean = { _, _ -> false }
    var beforeUpsert: (suspend (String, List<JsonObject>) -> Unit)? = null
    var beforePull: (suspend (String) -> Unit)? = null

    fun rows(table: String) = tables.getOrPut(table) { linkedMapOf() }

    private fun tick(): String {
        serverTime = serverTime + 1.seconds
        return serverTime.toString()
    }

    /** En annen enhet skriver direkte til serveren. */
    fun otherDeviceWrites(table: String, r: JsonObject, updatedAt: String = tick()) {
        rows(table)[r.id()] = r.with("updated_at" to updatedAt)
    }

    private fun checkNetwork() {
        if (failNetworkOnNextCall) {
            failNetworkOnNextCall = false
            throw RemoteException.Network("ingen nett")
        }
    }

    override suspend fun upsert(table: String, rows: List<JsonObject>): List<JsonObject> {
        checkNetwork()
        beforeUpsert?.invoke(table, rows)
        upsertLog += table
        if (rows.any { rejectIf(table, it) }) throw RemoteException.Rejected("new row violates row-level security policy")
        val written = mutableListOf<JsonObject>()
        for (r in rows) {
            val existing = rows(table)[r.id()]
            if (existing != null &&
                Timestamps.compare(r.str("client_updated_at"), existing.str("client_updated_at")) < 0
            ) continue // LWW
            val stored = r.with("updated_at" to tick())
            rows(table)[r.id()] = stored
            written += stored
        }
        if (loseResponseOnNextUpsert) {
            loseResponseOnNextUpsert = false
            throw RemoteException.Network("forbindelsen brøt etter commit")
        }
        return written
    }

    override suspend fun fetchByIds(table: String, ids: List<String>): List<JsonObject> {
        checkNetwork()
        return ids.mapNotNull { rows(table)[it] }
    }

    override suspend fun pullPage(table: String, afterUpdatedAt: String?, afterId: String?, limit: Int): List<JsonObject> {
        checkNetwork()
        beforePull?.invoke(table)
        return rows(table).values
            .filter { r ->
                val ts = r.str("updated_at")
                when {
                    afterUpdatedAt == null -> true
                    afterId == null -> Timestamps.compare(ts, afterUpdatedAt) >= 0
                    else -> {
                        val c = Timestamps.compare(ts, afterUpdatedAt)
                        c > 0 || (c == 0 && r.id() > afterId)
                    }
                }
            }
            .sortedWith(compareBy<JsonObject>({ Timestamps.parse(it.str("updated_at")!!) }, { it.id() }))
            .take(limit)
    }
}

class FixedClock(var instant: Instant = Instant.parse("2026-11-27T12:00:00Z")) : Clock {
    override fun now(): Instant = instant
}
