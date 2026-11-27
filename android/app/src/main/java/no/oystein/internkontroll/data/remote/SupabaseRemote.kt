package no.oystein.internkontroll.data.remote

import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.exceptions.HttpRequestException
import io.github.jan.supabase.exceptions.RestException
import io.github.jan.supabase.exceptions.UnauthorizedRestException
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.Order
import io.github.jan.supabase.storage.storage
import io.ktor.client.plugins.HttpRequestTimeoutException
import io.ktor.http.ContentType
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.JsonObject
import no.oystein.internkontroll.sync.RemoteException
import no.oystein.internkontroll.sync.RemoteFileStorage
import no.oystein.internkontroll.sync.RemoteSource
import java.io.IOException

const val ATTACHMENT_BUCKET = "attachments"

/** Oversett supabase-kt/ktor-feil til feiltypene synkmotoren forstår. */
internal suspend fun <T> remoteCall(block: suspend () -> T): T = try {
    block()
} catch (e: CancellationException) {
    throw e
} catch (e: UnauthorizedRestException) {
    throw RemoteException.Auth(e.message ?: "Ikke autorisert", e)
} catch (e: RestException) {
    if (e.statusCode == 401) throw RemoteException.Auth(e.message ?: "Ikke autorisert", e)
    if (e.statusCode >= 500 || e.statusCode == 429) throw RemoteException.Network("Server midlertidig utilgjengelig (${e.statusCode})", e)
    throw RemoteException.Rejected(e.description ?: e.error, e)
} catch (e: HttpRequestException) {
    throw RemoteException.Network(e.message ?: "Nettverksfeil", e)
} catch (e: HttpRequestTimeoutException) {
    throw RemoteException.Network("Tidsavbrudd", e)
} catch (e: IOException) {
    throw RemoteException.Network(e.message ?: "Nettverksfeil", e)
}

class SupabaseRemoteSource(private val client: SupabaseClient) : RemoteSource {

    override suspend fun upsert(table: String, rows: List<JsonObject>): List<JsonObject> = remoteCall {
        // Prefer: resolution=merge-duplicates + return=representation.
        // Rader som forkastes av LWW-triggeren mangler i svaret.
        client.from(table).upsert(rows) {
            onConflict = "id"
            select()
        }.decodeList<JsonObject>()
    }

    override suspend fun fetchByIds(table: String, ids: List<String>): List<JsonObject> = remoteCall {
        if (ids.isEmpty()) return@remoteCall emptyList()
        client.from(table).select {
            filter { isIn("id", ids) }
        }.decodeList<JsonObject>()
    }

    override suspend fun pullPage(
        table: String,
        afterUpdatedAt: String?,
        afterId: String?,
        limit: Int,
    ): List<JsonObject> = remoteCall {
        client.from(table).select {
            filter {
                if (afterUpdatedAt != null) {
                    if (afterId == null) {
                        gte("updated_at", afterUpdatedAt)
                    } else {
                        or {
                            gt("updated_at", afterUpdatedAt)
                            and {
                                eq("updated_at", afterUpdatedAt)
                                gt("id", afterId)
                            }
                        }
                    }
                }
            }
            order("updated_at", Order.ASCENDING)
            order("id", Order.ASCENDING)
            limit(limit.toLong())
        }.decodeList<JsonObject>()
    }
}

class SupabaseFileStorage(private val client: SupabaseClient) : RemoteFileStorage {

    override suspend fun upload(storagePath: String, bytes: ByteArray, mimeType: String) {
        remoteCall {
            client.storage.from(ATTACHMENT_BUCKET).upload(storagePath, bytes) {
                upsert = true // idempotent: samme sti ved nytt forsøk
                contentType = ContentType.parse(mimeType)
            }
        }
    }

    override suspend fun download(storagePath: String): ByteArray = remoteCall {
        client.storage.from(ATTACHMENT_BUCKET).downloadAuthenticated(storagePath)
    }
}
