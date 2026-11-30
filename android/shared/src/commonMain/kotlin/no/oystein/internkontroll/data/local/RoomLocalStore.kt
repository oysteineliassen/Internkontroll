package no.oystein.internkontroll.data.local

import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import no.oystein.internkontroll.sync.FileState
import no.oystein.internkontroll.sync.LocalRow
import no.oystein.internkontroll.sync.LocalStore
import no.oystein.internkontroll.sync.LocalTable
import no.oystein.internkontroll.sync.SyncConflict
import no.oystein.internkontroll.sync.SyncTableSpec

val SyncJson = Json {
    ignoreUnknownKeys = true
    encodeDefaults = true
    explicitNulls = true
}

/**
 * Tabellene som synkes, i FK-rekkefølge (foreldre før barn).
 * organizations og profiles er skrivebeskyttet fra appen.
 */
val SYNC_TABLES = listOf(
    SyncTableSpec("organizations", push = false),
    SyncTableSpec("profiles", push = false),
    SyncTableSpec("customers"),
    SyncTableSpec("buildings"),
    SyncTableSpec("installations"),
    SyncTableSpec("checklist_templates"),
    SyncTableSpec("checklist_items"),
    SyncTableSpec("form_templates", push = false), // vedleggsmaler endres bare på nettsiden
    SyncTableSpec("schedule_tasks"),
    SyncTableSpec("inspections"),
    SyncTableSpec("inspection_results"),
    SyncTableSpec("inspection_measurements"),
    SyncTableSpec("inspection_forms"),  // før avvik (avvik kan peke på rad i vedlegg)
    SyncTableSpec("work_orders"),       // før avvik (avvik peker på ordre)
    SyncTableSpec("deviations"),
    SyncTableSpec("deviation_actions"),
    SyncTableSpec("asset_items"),
    SyncTableSpec("attachments"),
)

/** Generisk Room-tabell for synkmotoren. */
class RoomLocalTable<E : SyncEntity<E>>(
    override val name: String,
    private val db: AppDatabase,
    private val dao: SyncDao<E>,
    private val serializer: KSerializer<E>,
    /** Slå sammen serverversjon med lokale felt (f.eks. filtilstand for vedlegg). */
    private val mergeLocal: (existing: E?, incoming: E) -> E = { _, incoming -> incoming },
) : LocalTable {

    private fun toRow(e: E) = LocalRow(
        id = e.id,
        localVersion = e.localVersion,
        dirty = e.dirty,
        clientUpdatedAt = e.clientUpdatedAt,
        data = SyncJson.encodeToJsonElement(serializer, e).jsonObject,
    )

    private fun decode(row: JsonObject): E = SyncJson.decodeFromJsonElement(serializer, row)

    override suspend fun dirtyRows(limit: Int, excludeIds: Set<String>) =
        dao.dirty(limit, excludeIds.toList()).map(::toRow)

    override suspend fun get(id: String) = dao.byId(id)?.let(::toRow)

    override suspend fun putFromServer(row: JsonObject) {
        val incoming = decode(row)
        val existing = dao.byId(incoming.id)
        val merged = mergeLocal(existing, incoming)
            .withSync(dirty = false, localVersion = existing?.localVersion ?: 0, syncError = null)
        dao.upsert(merged)
    }

    override suspend fun markPushed(id: String, pushedVersion: Long, serverRow: JsonObject): Boolean =
        db.tx {
            val current = dao.byId(id) ?: return@tx false
            if (current.localVersion != pushedVersion) return@tx false
            val merged = mergeLocal(current, decode(serverRow))
                .withSync(dirty = false, localVersion = current.localVersion, syncError = null)
            dao.upsert(merged)
            true
        }

    override suspend fun setSyncError(id: String, error: String?) {
        val current = dao.byId(id) ?: return
        dao.upsert(current.withSync(current.dirty, current.localVersion, error))
    }

    override suspend fun countDirty() = dao.countDirty()

    // ---- brukes av repositories ----

    suspend fun entity(id: String): E? = dao.byId(id)

    /** Lokal endring: les gjeldende versjon og skriv med dirty = true. Kall inne i transaksjon. */
    suspend fun save(entity: E, now: String): E {
        val current = dao.byId(entity.id)
        val saved = entity.touched(now, (current?.localVersion ?: 0) + 1)
        dao.upsert(saved)
        return saved
    }
}

/** Behold lokal filtilstand når vedleggsmetadata kommer fra server. */
private fun mergeAttachment(existing: AttachmentEntity?, incoming: AttachmentEntity): AttachmentEntity =
    if (existing == null) {
        incoming.copy(fileState = FileState.REMOTE_ONLY.name)
    } else {
        incoming.copy(
            localPath = existing.localPath,
            fileState = existing.fileState,
            transferAttempts = existing.transferAttempts,
            nextAttemptAt = existing.nextAttemptAt,
            transferError = existing.transferError,
        )
    }

class RoomLocalStore(val db: AppDatabase) : LocalStore {

    val organizations = RoomLocalTable("organizations", db, db.organizations().asSyncDao(), OrganizationEntity.serializer())
    val profiles = RoomLocalTable("profiles", db, db.profiles().asSyncDao(), ProfileEntity.serializer())
    val customers = RoomLocalTable("customers", db, db.customers().asSyncDao(), CustomerEntity.serializer())
    val buildings = RoomLocalTable("buildings", db, db.buildings().asSyncDao(), BuildingEntity.serializer())
    val installations = RoomLocalTable("installations", db, db.installations().asSyncDao(), InstallationEntity.serializer())
    val templates = RoomLocalTable("checklist_templates", db, db.templates().asSyncDao(), ChecklistTemplateEntity.serializer())
    val templateItems = RoomLocalTable("checklist_items", db, db.templateItems().asSyncDao(), ChecklistItemEntity.serializer())
    val scheduleTasks = RoomLocalTable("schedule_tasks", db, db.scheduleTasks().asSyncDao(), ScheduleTaskEntity.serializer())
    val inspections = RoomLocalTable("inspections", db, db.inspections().asSyncDao(), InspectionEntity.serializer())
    val results = RoomLocalTable("inspection_results", db, db.results().asSyncDao(), InspectionResultEntity.serializer())
    val deviations = RoomLocalTable("deviations", db, db.deviations().asSyncDao(), DeviationEntity.serializer())
    val deviationActions = RoomLocalTable("deviation_actions", db, db.deviationActions().asSyncDao(), DeviationActionEntity.serializer())
    val assetItems = RoomLocalTable("asset_items", db, db.assetItems().asSyncDao(), AssetItemEntity.serializer())
    val attachments = RoomLocalTable("attachments", db, db.attachments().asSyncDao(), AttachmentEntity.serializer(), ::mergeAttachment)
    val formTemplates = RoomLocalTable("form_templates", db, db.formTemplates().asSyncDao(), FormTemplateEntity.serializer())
    val inspectionForms = RoomLocalTable("inspection_forms", db, db.inspectionForms().asSyncDao(), InspectionFormEntity.serializer())
    val measurements = RoomLocalTable("inspection_measurements", db, db.measurements().asSyncDao(), InspectionMeasurementEntity.serializer())
    val workOrders = RoomLocalTable("work_orders", db, db.workOrders().asSyncDao(), WorkOrderEntity.serializer())

    private val all: Map<String, RoomLocalTable<*>> = listOf(
        organizations, profiles, customers, buildings, installations, templates, templateItems,
        scheduleTasks, inspections, results, deviations, deviationActions, assetItems, attachments,
        formTemplates, inspectionForms, measurements, workOrders,
    ).associateBy { it.name }

    init {
        check(all.keys == SYNC_TABLES.map { it.name }.toSet()) { "SYNC_TABLES og RoomLocalStore er ikke i takt" }
    }

    override fun table(name: String): LocalTable = all[name] ?: error("Ukjent tabell $name")

    override suspend fun <R> transaction(block: suspend () -> R): R = db.tx { block() }

    override suspend fun getCursor(table: String) = db.syncMeta().cursor(table)

    override suspend fun setCursor(table: String, cursor: String) =
        db.syncMeta().setCursor(SyncCursorEntity(table, cursor))

    override suspend fun logConflict(conflict: SyncConflict) {
        db.syncMeta().insertConflict(
            SyncConflictEntity(
                tableName = conflict.table,
                rowId = conflict.rowId,
                resolution = conflict.resolution.name,
                localJson = conflict.localData?.toString(),
                serverJson = conflict.serverData?.toString(),
                at = conflict.at,
            ),
        )
    }
}
