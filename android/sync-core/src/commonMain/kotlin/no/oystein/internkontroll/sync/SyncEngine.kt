package no.oystein.internkontroll.sync

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonObject
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes

/**
 * Synkmotoren. Én runde:
 *
 *  1. Last opp ventende filer ([FileTransfer.uploadPending]). Vedleggsmetadata
 *     pushes først når filen ligger på serveren.
 *  2. Push dirty rader tabell for tabell i FK-rekkefølge.
 *  3. Pull endrede rader per tabell (updated_at >= cursor - overlapp).
 *  4. Push på nytt hvis noe ble endret lokalt underveis.
 *  5. Last ned manglende filer ([FileTransfer.downloadMissing]).
 *
 * Robusthet:
 *  - Ingenting markeres ferdig før serveren har bekreftet det. Avbrudd (appen drepes)
 *    fører i verste fall til at noe sendes på nytt; upsert på klient-UUID er idempotent.
 *  - Cursor og rader lagres i samme lokale transaksjon.
 *  - En rad serveren avviser (RLS/FK/validering) isoleres og merkes med feil,
 *    uten å blokkere resten.
 *  - Nettfeil/autentiseringsfeil avbryter runden; WorkManager prøver igjen.
 */
class SyncEngine(
    private val local: LocalStore,
    private val remote: RemoteSource,
    private val tables: List<SyncTableSpec>,
    private val files: FileTransfer? = null,
    private val clock: Clock = Clock.SYSTEM,
    private val config: Config = Config(),
) {
    data class Config(
        val pushBatchSize: Int = 200,
        val pullPageSize: Int = 500,
        /** Overlapp ved pull: dekker transaksjoner som committes etter senere transaksjoner. */
        val pullOverlap: Duration = 2.minutes,
        /** Sikring mot evig løkke hvis noe er galt. */
        val maxBatchesPerTable: Int = 1_000,
    )

    private val mutex = Mutex()

    /** Kjører én synkrunde. Parallelle kall venter på hverandre. */
    suspend fun sync(): SyncReport = mutex.withLock {
        val report = SyncReport.Builder(startedAt = Timestamps.format(clock.now()))
        try {
            files?.let { report.uploads += it.uploadPending() }
            pushAll(report)
            pullAll(report)
            val failedCount = report.failedIds.values.sumOf { it.size }
            if (tables.filter { it.push }.sumOf { local.table(it.name).countDirty() } > failedCount) {
                pushAll(report)
            }
            files?.let { report.downloads += it.downloadMissing() }
            report.outcome = if (report.rowErrors.isEmpty() && report.tableErrors.isEmpty()) {
                SyncOutcome.OK
            } else {
                SyncOutcome.PARTIAL
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: RemoteException.Network) {
            report.outcome = SyncOutcome.NETWORK_ERROR
            report.message = e.message
        } catch (e: RemoteException.Auth) {
            report.outcome = SyncOutcome.AUTH_ERROR
            report.message = e.message
        } catch (e: Exception) {
            report.outcome = SyncOutcome.FAILED
            report.message = e.message ?: e::class.simpleName
        }
        report.build(Timestamps.format(clock.now()))
    }

    // ------------------------------------------------------------------ push

    private suspend fun pushAll(report: SyncReport.Builder) {
        for (spec in tables) {
            if (spec.push) pushTable(local.table(spec.name), report)
        }
    }

    private suspend fun pushTable(table: LocalTable, report: SyncReport.Builder) {
        // Rader som feilet i denne runden forsøkes ikke igjen før neste runde.
        val failedThisRun = report.failedIds.getOrPut(table.name) { mutableSetOf() }
        repeat(config.maxBatchesPerTable) {
            val batch = table.dirtyRows(config.pushBatchSize, failedThisRun)
            if (batch.isEmpty()) return
            try {
                val written = remote.upsert(table.name, batch.map { it.data })
                failedThisRun += handlePushResponse(table, batch, written, report)
            } catch (e: RemoteException.Rejected) {
                // Finn raden(e) som feiler ved å sende én og én.
                for (row in batch) {
                    try {
                        val written = remote.upsert(table.name, listOf(row.data))
                        failedThisRun += handlePushResponse(table, listOf(row), written, report)
                    } catch (single: RemoteException.Rejected) {
                        failedThisRun += row.id
                        table.setSyncError(row.id, single.message ?: "Avvist av server")
                        report.rowErrors += RowError(table.name, row.id, single.message ?: "Avvist av server")
                    }
                }
            }
        }
    }

    /** @return id-er som ikke kan løses i denne runden (skal ikke forsøkes på nytt nå). */
    private suspend fun handlePushResponse(
        table: LocalTable,
        sent: List<LocalRow>,
        written: List<JsonObject>,
        report: SyncReport.Builder,
    ): Set<String> {
        val byId = written.associateBy { it.id() }
        val rejectedByLww = mutableListOf<LocalRow>()
        local.transaction {
            for (row in sent) {
                val server = byId[row.id]
                if (server != null) {
                    if (table.markPushed(row.id, row.localVersion, server)) report.pushed++
                } else {
                    rejectedByLww += row
                }
            }
        }
        if (rejectedByLww.isEmpty()) return emptySet()
        val unresolved = mutableSetOf<String>()

        // Serveren har en nyere versjon (last-write-wins). Hent den og overskriv lokalt.
        val serverRows = remote.fetchByIds(table.name, rejectedByLww.map { it.id }).associateBy { it.id() }
        local.transaction {
            for (row in rejectedByLww) {
                val server = serverRows[row.id]
                val current = table.get(row.id)
                if (server == null) {
                    table.setSyncError(row.id, "Ble ikke lagret på server, og finnes ikke der")
                    report.rowErrors += RowError(table.name, row.id, "Ikke lagret på server")
                    unresolved += row.id
                    continue
                }
                if (current != null && current.localVersion != row.localVersion) {
                    // Endret lokalt igjen under push → nyere enn begge; pushes neste runde.
                    continue
                }
                table.putFromServer(server)
                logConflict(table.name, row.id, ConflictResolution.SERVER_WON, row.data, server, report)
            }
        }
        return unresolved
    }

    // ------------------------------------------------------------------ pull

    private suspend fun pullAll(report: SyncReport.Builder) {
        for (spec in tables) {
            try {
                pullTable(local.table(spec.name), report)
            } catch (e: RemoteException.Rejected) {
                report.tableErrors += TableError(spec.name, e.message ?: "Henting feilet")
            }
        }
    }

    private suspend fun pullTable(table: LocalTable, report: SyncReport.Builder) {
        val cursor = local.getCursor(table.name)
        var afterTs: String? = cursor?.let { Timestamps.minus(it, config.pullOverlap) }
        var afterId: String? = null
        repeat(config.maxBatchesPerTable) {
            val page = remote.pullPage(table.name, afterTs, afterId, config.pullPageSize)
            if (page.isEmpty()) return
            local.transaction {
                for (server in page) applyPulled(table, server, report)
                val newest = page.mapNotNull { it.str("updated_at") }.maxWithOrNull(Timestamps::compare)
                if (newest != null) {
                    // Cursor går aldri bakover.
                    local.setCursor(table.name, Timestamps.max(local.getCursor(table.name), newest))
                }
            }
            if (page.size < config.pullPageSize) return
            val last = page.last()
            afterTs = last.str("updated_at")
            afterId = last.id()
        }
    }

    private suspend fun applyPulled(table: LocalTable, server: JsonObject, report: SyncReport.Builder) {
        val id = server.id()
        val current = table.get(id)
        if (current == null || !current.dirty) {
            table.putFromServer(server)
            report.pulled++
            return
        }
        // Lokalt endret og ikke pushet: last-write-wins på client_updated_at.
        val cmp = Timestamps.compare(server.str("client_updated_at"), current.clientUpdatedAt)
        when {
            cmp == 0 -> {
                // Ekko av vår egen push (push lyktes, men bekreftelsen gikk tapt).
                table.putFromServer(server)
                report.pulled++
            }
            cmp > 0 -> {
                table.putFromServer(server)
                report.pulled++
                logConflict(table.name, id, ConflictResolution.SERVER_WON, current.data, server, report)
            }
            else -> logConflict(table.name, id, ConflictResolution.LOCAL_KEPT, current.data, server, report)
        }
    }

    private suspend fun logConflict(
        table: String,
        id: String,
        resolution: ConflictResolution,
        localData: JsonObject?,
        serverData: JsonObject?,
        report: SyncReport.Builder,
    ) {
        local.logConflict(SyncConflict(table, id, resolution, localData, serverData, Timestamps.format(clock.now())))
        report.conflicts++
    }
}

/** Filoverføring (bilder). Implementeres av [AttachmentTransfer]. */
interface FileTransfer {
    suspend fun uploadPending(): Int
    suspend fun downloadMissing(): Int
}

enum class SyncOutcome { OK, PARTIAL, NETWORK_ERROR, AUTH_ERROR, FAILED }

data class RowError(val table: String, val rowId: String, val message: String)
data class TableError(val table: String, val message: String)

data class SyncReport(
    val startedAt: String,
    val finishedAt: String,
    val outcome: SyncOutcome,
    val message: String?,
    val pushed: Int,
    val pulled: Int,
    val conflicts: Int,
    val uploads: Int,
    val downloads: Int,
    val rowErrors: List<RowError>,
    val tableErrors: List<TableError>,
) {
    class Builder(val startedAt: String) {
        var outcome = SyncOutcome.FAILED
        var message: String? = null
        var pushed = 0
        var pulled = 0
        var conflicts = 0
        var uploads = 0
        var downloads = 0
        val rowErrors = mutableListOf<RowError>()
        val tableErrors = mutableListOf<TableError>()
        internal val failedIds = mutableMapOf<String, MutableSet<String>>()

        fun build(finishedAt: String) = SyncReport(
            startedAt, finishedAt, outcome, message, pushed, pulled, conflicts,
            uploads, downloads, rowErrors.toList(), tableErrors.toList(),
        )
    }
}
