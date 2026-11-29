package no.oystein.internkontroll.data.local

import androidx.room.AutoMigration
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
        SyncCursorEntity::class, SyncConflictEntity::class, SyncRunEntity::class,
    ],
    version = 3,
    exportSchema = true,
    autoMigrations = [
        // v2: kategori/valgfri grad på avvik, planlagte kontroller (nr, plan), forsidebilde på bygg
        AutoMigration(from = 1, to = 2),
        // v3: vedlegg (maler + utfylte vedlegg), avvik/bilder knyttet til rad i vedlegg
        AutoMigration(from = 2, to = 3),
    ],
)
@TypeConverters(Converters::class)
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
}
