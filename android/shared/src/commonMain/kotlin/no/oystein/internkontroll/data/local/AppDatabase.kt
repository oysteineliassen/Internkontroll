package no.oystein.internkontroll.data.local

import androidx.room.AutoMigration
import androidx.room.ConstructedBy
import androidx.room.RoomDatabaseConstructor
import androidx.room.immediateTransaction
import androidx.room.useWriterConnection
import androidx.room.Database
import androidx.room.RoomDatabase
import androidx.room.TypeConverter
import androidx.room.TypeConverters
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject

class Converters {
    @TypeConverter
    fun jsonToString(value: JsonObject?): String? = value?.toString()

    @TypeConverter
    fun stringToJson(value: String?): JsonObject? = value?.let { Json.parseToJsonElement(it) as JsonObject }

    @TypeConverter
    fun listToString(value: List<String>?): String? = value?.let { Json.encodeToString(kotlinx.serialization.builtins.ListSerializer(String.serializer()), it) }

    @TypeConverter
    fun stringToList(value: String?): List<String>? = value?.let { Json.decodeFromString(kotlinx.serialization.builtins.ListSerializer(String.serializer()), it) }
}

@Database(
    entities = [
        OrganizationEntity::class, ProfileEntity::class, CustomerEntity::class, BuildingEntity::class,
        InstallationEntity::class, ChecklistTemplateEntity::class, ChecklistItemEntity::class,
        ScheduleTaskEntity::class, InspectionEntity::class, InspectionResultEntity::class,
        DeviationEntity::class, DeviationActionEntity::class, AssetItemEntity::class, AttachmentEntity::class,
        FormTemplateEntity::class, InspectionFormEntity::class,
        InspectionMeasurementEntity::class, WorkOrderEntity::class,
        SyncCursorEntity::class, SyncConflictEntity::class, SyncRunEntity::class,
    ],
    version = 4,
    exportSchema = true,
    autoMigrations = [
        // v2: kategori/valgfri grad på avvik, planlagte kontroller (nr, plan), forsidebilde på bygg
        AutoMigration(from = 1, to = 2),
        // v3: vedlegg (maler + utfylte vedlegg), avvik/bilder knyttet til rad i vedlegg
        AutoMigration(from = 2, to = 3),
        // v4: målinger, ordre for utbedring, ansvarlig/observatør på kontroll, avvik.createdBy/workOrderId
        AutoMigration(from = 3, to = 4),
    ],
)
@TypeConverters(Converters::class)
@ConstructedBy(AppDatabaseConstructor::class)
abstract class AppDatabase : RoomDatabase() {
    abstract fun organizations(): OrganizationDao
    abstract fun profiles(): ProfileDao
    abstract fun customers(): CustomerDao
    abstract fun buildings(): BuildingDao
    abstract fun installations(): InstallationDao
    abstract fun templates(): ChecklistTemplateDao
    abstract fun templateItems(): ChecklistItemDao
    abstract fun scheduleTasks(): ScheduleTaskDao
    abstract fun inspections(): InspectionDao
    abstract fun results(): InspectionResultDao
    abstract fun deviations(): DeviationDao
    abstract fun deviationActions(): DeviationActionDao
    abstract fun assetItems(): AssetItemDao
    abstract fun attachments(): AttachmentDao
    abstract fun syncMeta(): SyncMetaDao
    abstract fun formTemplates(): FormTemplateDao
    abstract fun inspectionForms(): InspectionFormDao
    abstract fun measurements(): InspectionMeasurementDao
    abstract fun workOrders(): WorkOrderDao
}

/** Room genererer `actual` for hver plattform. */
@Suppress("NO_ACTUAL_FOR_EXPECT", "EXPECT_ACTUAL_CLASSIFIERS_ARE_IN_BETA_WARNING")
expect object AppDatabaseConstructor : RoomDatabaseConstructor<AppDatabase> {
    override fun initialize(): AppDatabase
}

const val DATABASE_NAME = "internkontroll.db"

/** Skrivetransaksjon (erstatter Android-spesifikke withTransaction). DAO-kall i blokken går i samme transaksjon. */
suspend fun <R> AppDatabase.tx(block: suspend () -> R): R =
    useWriterConnection { it.immediateTransaction { block() } }

private val ALL_TABLES = listOf(
    "organizations", "profiles", "customers", "buildings", "installations", "checklist_templates",
    "checklist_items", "schedule_tasks", "inspections", "inspection_results", "deviations",
    "deviation_actions", "asset_items", "attachments", "form_templates", "inspection_forms",
    "inspection_measurements", "work_orders",
    "sync_cursors", "sync_conflicts", "sync_runs",
)

/** Tøm alle tabeller (ny bruker på enheten). Erstatter clearAllTables, som bare finnes på Android. */
suspend fun AppDatabase.clearAll() {
    useWriterConnection { c ->
        c.immediateTransaction {
            ALL_TABLES.forEach { t -> c.usePrepared("DELETE FROM `$t`") { it.step() } }
        }
    }
}
