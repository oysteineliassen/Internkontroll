package no.oystein.internkontroll.sync

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/**
 * Grensesnittene synkmotoren jobber mot. Android-appen implementerer dem med
 * Room og supabase-kt; testene bruker enkle fakes i minnet.
 *
 * Rader utveksles som [JsonObject] med serverens kolonnenavn (snake_case),
 * slik at motoren er generisk for alle tabeller.
 */

/** En lokal rad slik synkmotoren ser den. */
data class LocalRow(
    val id: String,
    /** Økes ved hver lokal endring. Brukes til å oppdage endring under push. */
    val localVersion: Long,
    val dirty: Boolean,
    val clientUpdatedAt: String?,
    /** Serverrepresentasjonen av raden (uten lokale felt). */
    val data: JsonObject,
)

interface LocalTable {
    val name: String

    /**
     * Dirty rader som er klare til push, eldste endring først.
     * For vedlegg: kun rader der filen er lastet opp (fil før metadata).
     */
    suspend fun dirtyRows(limit: Int, excludeIds: Set<String>): List<LocalRow>

    suspend fun get(id: String): LocalRow?

    /** Skriv serverversjonen lokalt og sett dirty = false (lokale felt bevares). */
    suspend fun putFromServer(row: JsonObject)

    /**
     * Bekreft push. Hvis raden er endret lokalt etter at den ble sendt
     * (localVersion != pushedVersion), skal den forbli dirty og returnere false.
     */
    suspend fun markPushed(id: String, pushedVersion: Long, serverRow: JsonObject): Boolean

    suspend fun setSyncError(id: String, error: String?)

    suspend fun countDirty(): Int
}

interface LocalStore {
    fun table(name: String): LocalTable

    /** Kjør [block] atomisk (Room-transaksjon). */
    suspend fun <R> transaction(block: suspend () -> R): R

    suspend fun getCursor(table: String): String?
    suspend fun setCursor(table: String, cursor: String)
    suspend fun logConflict(conflict: SyncConflict)
}

interface RemoteSource {
    /** Upsert på id. Returnerer radene serveren faktisk skrev (LWW-forkastede mangler). */
    suspend fun upsert(table: String, rows: List<JsonObject>): List<JsonObject>

    suspend fun fetchByIds(table: String, ids: List<String>): List<JsonObject>

    /**
     * Hent rader sortert på (updated_at, id).
     *  - afterUpdatedAt == null: alle rader fra start.
     *  - afterId == null: updated_at >= afterUpdatedAt (første side, med overlapp).
     *  - ellers: (updated_at, id) > (afterUpdatedAt, afterId) (neste side, keyset).
     */
    suspend fun pullPage(table: String, afterUpdatedAt: String?, afterId: String?, limit: Int): List<JsonObject>
}

/** Feil fra server/nett, klassifisert slik motoren trenger. */
sealed class RemoteException(message: String, cause: Throwable? = null) : Exception(message, cause) {
    /** Ingen nettforbindelse / tidsavbrudd. Hele runden avbrytes og prøves senere. */
    class Network(message: String, cause: Throwable? = null) : RemoteException(message, cause)

    /** Ikke innlogget / sesjon utløpt. Hele runden avbrytes. */
    class Auth(message: String, cause: Throwable? = null) : RemoteException(message, cause)

    /** Serveren avviste forespørselen (RLS, FK, validering). Gjelder bare de aktuelle radene. */
    class Rejected(message: String, cause: Throwable? = null) : RemoteException(message, cause)
}

enum class ConflictResolution { SERVER_WON, LOCAL_KEPT }

data class SyncConflict(
    val table: String,
    val rowId: String,
    val resolution: ConflictResolution,
    val localData: JsonObject?,
    val serverData: JsonObject?,
    val at: String,
)

/** Spesifikasjon av en synkbar tabell. Rekkefølgen i listen = FK-rekkefølge. */
data class SyncTableSpec(
    val name: String,
    /** false for tabeller appen bare leser (organizations, profiles). */
    val push: Boolean = true,
)

internal fun JsonObject.str(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull
internal fun JsonObject.id(): String = requireNotNull(str("id")) { "Rad mangler id" }
