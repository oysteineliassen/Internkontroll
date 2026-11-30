package no.oystein.internkontroll.data.local

// GENERERT STRUKTUR: synk-spørringene (dirty/byId/countDirty/upsert) er like for alle
// tabeller. Skjermspesifikke spørringer står under hver DAO.

import androidx.room.Dao
import androidx.room.Embedded
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

/** Spørringene synkmotoren trenger for hver tabell. */
interface SyncDao<E> {
    suspend fun byId(id: String): E?
    suspend fun dirty(limit: Int, exclude: List<String>): List<E>
    suspend fun countDirty(): Int
    suspend fun upsert(entity: E)
}

@Dao
interface OrganizationDao {
    @Query("SELECT * FROM organizations WHERE deletedAt IS NULL LIMIT 1")
    fun observeFirst(): Flow<OrganizationEntity?>

    @Query("SELECT * FROM organizations WHERE id = :id")
    suspend fun byId(id: String): OrganizationEntity?

    @Query("SELECT * FROM organizations WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<OrganizationEntity>

    @Query("SELECT COUNT(*) FROM organizations WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: OrganizationEntity)
}

@Dao
interface ProfileDao {
    @Query("SELECT * FROM profiles WHERE id = :id")
    suspend fun byId(id: String): ProfileEntity?

    @Query("SELECT * FROM profiles WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<ProfileEntity>

    @Query("SELECT COUNT(*) FROM profiles WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: ProfileEntity)

    @Query("SELECT * FROM profiles WHERE id = :id")
    fun observe(id: String): Flow<ProfileEntity?>

    @Query("SELECT * FROM profiles WHERE deletedAt IS NULL AND active = 1 AND role IN ('admin', 'tekniker') ORDER BY fullName COLLATE NOCASE")
    fun observeStaff(): Flow<List<ProfileEntity>>
}

@Dao
interface CustomerDao {
    @Query("SELECT * FROM customers WHERE id = :id")
    suspend fun byId(id: String): CustomerEntity?

    @Query("SELECT * FROM customers WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<CustomerEntity>

    @Query("SELECT COUNT(*) FROM customers WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: CustomerEntity)

    @Query("SELECT * FROM customers WHERE deletedAt IS NULL AND (:q = '' OR name LIKE '%' || :q || '%') ORDER BY name COLLATE NOCASE")
    fun observeAll(q: String): Flow<List<CustomerEntity>>

    @Query("SELECT * FROM customers WHERE id = :id")
    fun observe(id: String): Flow<CustomerEntity?>
}

@Dao
interface BuildingDao {
    @Query("SELECT * FROM buildings WHERE id = :id")
    suspend fun byId(id: String): BuildingEntity?

    @Query("SELECT * FROM buildings WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<BuildingEntity>

    @Query("SELECT COUNT(*) FROM buildings WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: BuildingEntity)

    @Query("SELECT * FROM buildings WHERE customerId = :customerId AND deletedAt IS NULL ORDER BY name COLLATE NOCASE")
    fun observeForCustomer(customerId: String): Flow<List<BuildingEntity>>

    @Query("SELECT * FROM buildings WHERE id = :id")
    fun observe(id: String): Flow<BuildingEntity?>
}

@Dao
interface InstallationDao {
    @Query("SELECT * FROM installations WHERE id = :id")
    suspend fun byId(id: String): InstallationEntity?

    @Query("SELECT * FROM installations WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<InstallationEntity>

    @Query("SELECT COUNT(*) FROM installations WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: InstallationEntity)

    @Query("SELECT * FROM installations WHERE buildingId = :buildingId AND deletedAt IS NULL ORDER BY discipline, name COLLATE NOCASE")
    fun observeForBuilding(buildingId: String): Flow<List<InstallationEntity>>

    @Query("SELECT * FROM installations WHERE id = :id")
    fun observe(id: String): Flow<InstallationEntity?>
}

@Dao
interface ChecklistTemplateDao {
    @Query("SELECT * FROM checklist_templates WHERE id = :id")
    suspend fun byId(id: String): ChecklistTemplateEntity?

    @Query("SELECT * FROM checklist_templates WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<ChecklistTemplateEntity>

    @Query("SELECT COUNT(*) FROM checklist_templates WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: ChecklistTemplateEntity)

    @Query("SELECT * FROM checklist_templates WHERE discipline = :discipline AND isActive = 1 AND deletedAt IS NULL ORDER BY name")
    suspend fun activeForDiscipline(discipline: String): List<ChecklistTemplateEntity>
}

@Dao
interface ChecklistItemDao {
    @Query("SELECT * FROM checklist_items WHERE id = :id")
    suspend fun byId(id: String): ChecklistItemEntity?

    @Query("SELECT * FROM checklist_items WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<ChecklistItemEntity>

    @Query("SELECT COUNT(*) FROM checklist_items WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: ChecklistItemEntity)

    @Query("SELECT * FROM checklist_items WHERE templateId = :templateId AND deletedAt IS NULL ORDER BY sortOrder")
    suspend fun forTemplate(templateId: String): List<ChecklistItemEntity>
}

@Dao
interface ScheduleTaskDao {
    @Query("SELECT * FROM schedule_tasks WHERE id = :id")
    suspend fun byId(id: String): ScheduleTaskEntity?

    @Query("SELECT * FROM schedule_tasks WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<ScheduleTaskEntity>

    @Query("SELECT COUNT(*) FROM schedule_tasks WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: ScheduleTaskEntity)

    @Query("SELECT * FROM schedule_tasks WHERE installationId = :installationId AND deletedAt IS NULL AND active = 1 ORDER BY nextDue")
    fun observeForInstallation(installationId: String): Flow<List<ScheduleTaskEntity>>
}

@Dao
interface InspectionDao {
    @Query("SELECT * FROM inspections WHERE id = :id")
    suspend fun byId(id: String): InspectionEntity?

    @Query("SELECT * FROM inspections WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<InspectionEntity>

    @Query("SELECT COUNT(*) FROM inspections WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: InspectionEntity)

    @Query("SELECT * FROM inspections WHERE installationId = :installationId AND deletedAt IS NULL ORDER BY CASE status WHEN 'planlagt' THEN 0 WHEN 'utkast' THEN 1 ELSE 2 END, COALESCE(startedAt, plannedDate, createdAt) DESC")
    fun observeForInstallation(installationId: String): Flow<List<InspectionEntity>>

    @Query("SELECT * FROM inspections WHERE id = :id")
    fun observe(id: String): Flow<InspectionEntity?>

    @Query("SELECT * FROM inspections WHERE installationId = :installationId AND deletedAt IS NULL ORDER BY createdAt DESC")
    suspend fun forInstallation(installationId: String): List<InspectionEntity>

    /** Startskjermen: mine ikke-fullførte kontroller med kunde, bygg, forsidebilde og fremdrift. */
    @Query(
        """
        SELECT i.*, c.id AS customerId, c.name AS customerName, b.id AS buildingId, b.name AS buildingName,
          inst.name AS installationName, inst.discipline AS discipline,
          (SELECT COUNT(*) FROM inspection_results r WHERE r.inspectionId = i.id AND r.deletedAt IS NULL) AS total,
          (SELECT COUNT(*) FROM inspection_results r WHERE r.inspectionId = i.id AND r.deletedAt IS NULL AND r.result IS NOT NULL) AS answered,
          (SELECT COUNT(*) FROM deviations d WHERE d.inspectionId = i.id AND d.deletedAt IS NULL AND d.status != 'lukket') AS deviationCount,
          (SELECT a.localPath FROM attachments a WHERE a.buildingId = b.id AND a.kind = 'forside' AND a.deletedAt IS NULL
             AND a.localPath IS NOT NULL ORDER BY a.createdAt DESC LIMIT 1) AS coverPath
        FROM inspections i
        JOIN installations inst ON inst.id = i.installationId
        LEFT JOIN buildings b ON b.id = inst.buildingId
        LEFT JOIN customers c ON c.id = b.customerId
        WHERE i.deletedAt IS NULL AND i.status != 'fullfort'
          AND (i.performedBy = :userId OR i.responsibleId = :userId OR i.observerId = :userId)
        ORDER BY c.name COLLATE NOCASE, COALESCE(i.plannedDate, printf('%04d-%02d', i.plannedYear, i.plannedMonth), i.startedAt, i.createdAt)
        """,
    )
    fun observeMine(userId: String): Flow<List<InspectionCard>>

    /** Én kontroll med sted og forsidebilde (topp på kontrollsiden). */
    @Query(
        """
        SELECT i.*, c.id AS customerId, c.name AS customerName, b.id AS buildingId, b.name AS buildingName,
          inst.name AS installationName, inst.discipline AS discipline,
          (SELECT COUNT(*) FROM inspection_results r WHERE r.inspectionId = i.id AND r.deletedAt IS NULL) AS total,
          (SELECT COUNT(*) FROM inspection_results r WHERE r.inspectionId = i.id AND r.deletedAt IS NULL AND r.result IS NOT NULL) AS answered,
          (SELECT COUNT(*) FROM deviations d WHERE d.inspectionId = i.id AND d.deletedAt IS NULL AND d.status != 'lukket') AS deviationCount,
          (SELECT a.localPath FROM attachments a WHERE a.buildingId = b.id AND a.kind = 'forside' AND a.deletedAt IS NULL
             AND a.localPath IS NOT NULL ORDER BY a.createdAt DESC LIMIT 1) AS coverPath
        FROM inspections i
        JOIN installations inst ON inst.id = i.installationId
        LEFT JOIN buildings b ON b.id = inst.buildingId
        LEFT JOIN customers c ON c.id = b.customerId
        WHERE i.id = :id
        """,
    )
    fun observeCard(id: String): Flow<InspectionCard?>
}

/** Kontroll med sted og fremdrift (startskjerm og toppen av kontrollsiden). */
data class InspectionCard(
    @Embedded val inspection: InspectionEntity,
    val customerId: String?,
    val customerName: String?,
    val buildingId: String?,
    val buildingName: String?,
    val installationName: String?,
    val discipline: String?,
    val total: Int,
    val answered: Int,
    val deviationCount: Int,
    val coverPath: String?,
) {
    val percentDone: Int get() = if (total == 0) 0 else answered * 100 / total
}

/** Avvik med sted (Tiltak-fanen). */
data class DeviationCard(
    @Embedded val deviation: DeviationEntity,
    val customerName: String?,
    val buildingName: String?,
    val installationName: String?,
    val discipline: String?,
)

/** Ordre med sted og antall avvik. */
data class WorkOrderCard(
    @Embedded val order: WorkOrderEntity,
    val buildingName: String?,
    val customerName: String?,
    val total: Int,
    val open: Int,
)

@Dao
interface InspectionResultDao {
    @Query("SELECT * FROM inspection_results WHERE id = :id")
    suspend fun byId(id: String): InspectionResultEntity?

    @Query("SELECT * FROM inspection_results WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<InspectionResultEntity>

    @Query("SELECT COUNT(*) FROM inspection_results WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: InspectionResultEntity)

    @Query("SELECT * FROM inspection_results WHERE inspectionId = :inspectionId AND deletedAt IS NULL ORDER BY sortOrder")
    fun observeForInspection(inspectionId: String): Flow<List<InspectionResultEntity>>

    @Query("SELECT * FROM inspection_results WHERE id = :id")
    fun observe(id: String): Flow<InspectionResultEntity?>
}

@Dao
interface DeviationDao {
    @Query("SELECT * FROM deviations WHERE id = :id")
    suspend fun byId(id: String): DeviationEntity?

    @Query("SELECT * FROM deviations WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<DeviationEntity>

    @Query("SELECT COUNT(*) FROM deviations WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: DeviationEntity)

    @Query("SELECT * FROM deviations WHERE installationId = :installationId AND deletedAt IS NULL AND status != 'lukket' ORDER BY CASE kind WHEN 'avvik' THEN 1 ELSE 0 END DESC, COALESCE(severity, 0) DESC, createdAt DESC")
    fun observeOpenForInstallation(installationId: String): Flow<List<DeviationEntity>>

    @Query("SELECT * FROM deviations WHERE inspectionId = :inspectionId AND deletedAt IS NULL")
    fun observeForInspection(inspectionId: String): Flow<List<DeviationEntity>>

    @Query("SELECT * FROM deviations WHERE id = :id")
    fun observe(id: String): Flow<DeviationEntity?>

    @Query("SELECT * FROM deviations WHERE formId = :formId AND deletedAt IS NULL")
    fun observeForForm(formId: String): Flow<List<DeviationEntity>>

    @Query("SELECT * FROM deviations WHERE inspectionResultId = :resultId AND deletedAt IS NULL ORDER BY createdAt")
    fun observeForResult(resultId: String): Flow<List<DeviationEntity>>

    @Query("SELECT * FROM deviations WHERE workOrderId = :orderId AND deletedAt IS NULL")
    suspend fun forOrder(orderId: String): List<DeviationEntity>

    /** Tiltak: åpne avvik jeg har registrert, eller som ligger i en åpen ordre der jeg er utførende. */
    @Query(
        """
        SELECT d.*, c.name AS customerName, b.name AS buildingName, inst.name AS installationName, inst.discipline AS discipline
        FROM deviations d
        LEFT JOIN installations inst ON inst.id = d.installationId
        LEFT JOIN buildings b ON b.id = inst.buildingId
        LEFT JOIN customers c ON c.id = b.customerId
        WHERE d.deletedAt IS NULL AND d.status != 'lukket'
          AND (d.createdBy = :userId OR d.workOrderId IN
               (SELECT w.id FROM work_orders w WHERE w.assigneeId = :userId AND w.deletedAt IS NULL AND w.status = 'apen'))
        ORDER BY c.name COLLATE NOCASE, b.name COLLATE NOCASE, CASE d.kind WHEN 'avvik' THEN 1 ELSE 0 END DESC, COALESCE(d.severity, 0) DESC, d.createdAt
        """,
    )
    fun observeMyOpen(userId: String): Flow<List<DeviationCard>>

    @Query(
        """
        SELECT d.*, c.name AS customerName, b.name AS buildingName, inst.name AS installationName, inst.discipline AS discipline
        FROM deviations d
        LEFT JOIN installations inst ON inst.id = d.installationId
        LEFT JOIN buildings b ON b.id = inst.buildingId
        LEFT JOIN customers c ON c.id = b.customerId
        WHERE d.deletedAt IS NULL AND d.workOrderId = :orderId
        ORDER BY CASE d.status WHEN 'lukket' THEN 1 ELSE 0 END, COALESCE(d.number, 0)
        """,
    )
    fun observeForOrder(orderId: String): Flow<List<DeviationCard>>
}

@Dao
interface DeviationActionDao {
    @Query("SELECT * FROM deviation_actions WHERE id = :id")
    suspend fun byId(id: String): DeviationActionEntity?

    @Query("SELECT * FROM deviation_actions WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<DeviationActionEntity>

    @Query("SELECT COUNT(*) FROM deviation_actions WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: DeviationActionEntity)

    @Query("SELECT * FROM deviation_actions WHERE deviationId = :deviationId AND deletedAt IS NULL ORDER BY performedAt DESC")
    fun observeForDeviation(deviationId: String): Flow<List<DeviationActionEntity>>
}

@Dao
interface AssetItemDao {
    @Query("SELECT * FROM asset_items WHERE id = :id")
    suspend fun byId(id: String): AssetItemEntity?

    @Query("SELECT * FROM asset_items WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<AssetItemEntity>

    @Query("SELECT COUNT(*) FROM asset_items WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: AssetItemEntity)
}

@Dao
interface AttachmentDao {
    @Query("SELECT * FROM attachments WHERE id = :id")
    suspend fun byId(id: String): AttachmentEntity?

    @Query("SELECT * FROM attachments WHERE dirty = 1 AND (fileState NOT IN ('LOCAL_PENDING', 'FAILED') OR deletedAt IS NOT NULL) AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<AttachmentEntity>

    @Query("SELECT COUNT(*) FROM attachments WHERE dirty = 1 AND (fileState NOT IN ('LOCAL_PENDING', 'FAILED') OR deletedAt IS NOT NULL)")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: AttachmentEntity)

    @Query("SELECT a.* FROM attachments a JOIN inspection_results r ON a.inspectionResultId = r.id WHERE r.inspectionId = :inspectionId AND a.deletedAt IS NULL ORDER BY a.createdAt")
    fun observeForInspection(inspectionId: String): Flow<List<AttachmentEntity>>

    @Query("SELECT * FROM attachments WHERE inspectionFormId = :formId AND deletedAt IS NULL ORDER BY createdAt")
    fun observeForForm(formId: String): Flow<List<AttachmentEntity>>

    @Query("SELECT * FROM attachments WHERE buildingId = :buildingId AND kind = 'forside' AND deletedAt IS NULL ORDER BY createdAt DESC")
    fun observeCoversForBuilding(buildingId: String): Flow<List<AttachmentEntity>>

    @Query("SELECT * FROM attachments WHERE deviationId = :deviationId AND deletedAt IS NULL ORDER BY createdAt")
    fun observeForDeviation(deviationId: String): Flow<List<AttachmentEntity>>

    @Query("SELECT a.* FROM attachments a JOIN deviation_actions d ON a.deviationActionId = d.id WHERE d.deviationId = :deviationId AND a.deletedAt IS NULL ORDER BY a.createdAt")
    fun observeForDeviationActions(deviationId: String): Flow<List<AttachmentEntity>>

    // ---- overføringskø ----
    @Query("SELECT * FROM attachments WHERE fileState = 'LOCAL_PENDING' AND deletedAt IS NULL AND nextAttemptAt <= :nowMillis ORDER BY createdAt LIMIT :limit")
    suspend fun pendingUploads(nowMillis: Long, limit: Int): List<AttachmentEntity>

    @Query("SELECT * FROM attachments WHERE fileState = 'REMOTE_ONLY' AND deletedAt IS NULL AND nextAttemptAt <= :nowMillis ORDER BY createdAt DESC LIMIT :limit")
    suspend fun pendingDownloads(nowMillis: Long, limit: Int): List<AttachmentEntity>

    @Query("SELECT COUNT(*) FROM attachments WHERE fileState = 'LOCAL_PENDING' AND deletedAt IS NULL")
    fun observePendingUploadCount(): Flow<Int>

    @Query("SELECT COUNT(*) FROM attachments WHERE fileState = 'REMOTE_ONLY' AND deletedAt IS NULL")
    fun observePendingDownloadCount(): Flow<Int>

    @Query("SELECT * FROM attachments WHERE fileState = 'FAILED' AND deletedAt IS NULL")
    fun observeFailedUploads(): Flow<List<AttachmentEntity>>

    @Query("UPDATE attachments SET fileState = 'LOCAL_PENDING', transferAttempts = 0, nextAttemptAt = 0, transferError = NULL WHERE fileState = 'FAILED'")
    suspend fun retryFailedUploads()

    @Query("UPDATE attachments SET transferAttempts = 0, nextAttemptAt = 0 WHERE fileState IN ('LOCAL_PENDING', 'REMOTE_ONLY')")
    suspend fun resetBackoff()
}

data class RowErrorView(val tableName: String, val rowId: String, val message: String)

@Dao
interface SyncMetaDao {
    @Query("SELECT cursor FROM sync_cursors WHERE tableName = :table")
    suspend fun cursor(table: String): String?

    @Query("DELETE FROM sync_cursors WHERE tableName IN (:tables)")
    suspend fun deleteCursors(tables: List<String>)

    @Upsert
    suspend fun setCursor(cursor: SyncCursorEntity)

    @Upsert
    suspend fun insertConflict(conflict: SyncConflictEntity)

    @Query("SELECT * FROM sync_conflicts ORDER BY id DESC LIMIT 50")
    fun observeConflicts(): Flow<List<SyncConflictEntity>>

    @Query("DELETE FROM sync_conflicts WHERE id NOT IN (SELECT id FROM sync_conflicts ORDER BY id DESC LIMIT 500)")
    suspend fun trimConflicts()

    @Upsert
    suspend fun insertRun(run: SyncRunEntity)

    @Query("DELETE FROM sync_runs WHERE id NOT IN (SELECT id FROM sync_runs ORDER BY id DESC LIMIT 50)")
    suspend fun trimRuns()

    @Query("SELECT * FROM sync_runs ORDER BY id DESC LIMIT 10")
    fun observeRuns(): Flow<List<SyncRunEntity>>

    @Query("SELECT * FROM sync_runs WHERE outcome IN ('OK', 'PARTIAL') ORDER BY id DESC LIMIT 1")
    fun observeLastSuccessful(): Flow<SyncRunEntity?>

    /** Antall lokale endringer som venter på å bli sendt. */
    @Query("SELECT (SELECT COUNT(*) FROM customers WHERE dirty = 1) + (SELECT COUNT(*) FROM buildings WHERE dirty = 1) + (SELECT COUNT(*) FROM installations WHERE dirty = 1) + (SELECT COUNT(*) FROM checklist_templates WHERE dirty = 1) + (SELECT COUNT(*) FROM checklist_items WHERE dirty = 1) + (SELECT COUNT(*) FROM schedule_tasks WHERE dirty = 1) + (SELECT COUNT(*) FROM inspections WHERE dirty = 1) + (SELECT COUNT(*) FROM inspection_results WHERE dirty = 1) + (SELECT COUNT(*) FROM deviations WHERE dirty = 1) + (SELECT COUNT(*) FROM deviation_actions WHERE dirty = 1) + (SELECT COUNT(*) FROM asset_items WHERE dirty = 1) + (SELECT COUNT(*) FROM attachments WHERE dirty = 1) + (SELECT COUNT(*) FROM inspection_forms WHERE dirty = 1)")
    fun observePendingChanges(): Flow<Int>

    @Query("SELECT 'organizations' AS tableName, id AS rowId, syncError AS message FROM organizations WHERE syncError IS NOT NULL UNION ALL SELECT 'profiles' AS tableName, id AS rowId, syncError AS message FROM profiles WHERE syncError IS NOT NULL UNION ALL SELECT 'customers' AS tableName, id AS rowId, syncError AS message FROM customers WHERE syncError IS NOT NULL UNION ALL SELECT 'buildings' AS tableName, id AS rowId, syncError AS message FROM buildings WHERE syncError IS NOT NULL UNION ALL SELECT 'installations' AS tableName, id AS rowId, syncError AS message FROM installations WHERE syncError IS NOT NULL UNION ALL SELECT 'checklist_templates' AS tableName, id AS rowId, syncError AS message FROM checklist_templates WHERE syncError IS NOT NULL UNION ALL SELECT 'checklist_items' AS tableName, id AS rowId, syncError AS message FROM checklist_items WHERE syncError IS NOT NULL UNION ALL SELECT 'schedule_tasks' AS tableName, id AS rowId, syncError AS message FROM schedule_tasks WHERE syncError IS NOT NULL UNION ALL SELECT 'inspections' AS tableName, id AS rowId, syncError AS message FROM inspections WHERE syncError IS NOT NULL UNION ALL SELECT 'inspection_results' AS tableName, id AS rowId, syncError AS message FROM inspection_results WHERE syncError IS NOT NULL UNION ALL SELECT 'deviations' AS tableName, id AS rowId, syncError AS message FROM deviations WHERE syncError IS NOT NULL UNION ALL SELECT 'deviation_actions' AS tableName, id AS rowId, syncError AS message FROM deviation_actions WHERE syncError IS NOT NULL UNION ALL SELECT 'asset_items' AS tableName, id AS rowId, syncError AS message FROM asset_items WHERE syncError IS NOT NULL UNION ALL SELECT 'attachments' AS tableName, id AS rowId, syncError AS message FROM attachments WHERE syncError IS NOT NULL UNION ALL SELECT 'inspection_forms' AS tableName, id AS rowId, syncError AS message FROM inspection_forms WHERE syncError IS NOT NULL")
    fun observeRowErrors(): Flow<List<RowErrorView>>
}

// Adaptere: Room-generert Java takler ikke generisk arv av suspend-metoder,
// så DAO-ene kobles til SyncDao her.

fun OrganizationDao.asSyncDao(): SyncDao<OrganizationEntity> = object : SyncDao<OrganizationEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: OrganizationEntity) = this@asSyncDao.upsert(entity)
}

fun ProfileDao.asSyncDao(): SyncDao<ProfileEntity> = object : SyncDao<ProfileEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: ProfileEntity) = this@asSyncDao.upsert(entity)
}

fun CustomerDao.asSyncDao(): SyncDao<CustomerEntity> = object : SyncDao<CustomerEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: CustomerEntity) = this@asSyncDao.upsert(entity)
}

fun BuildingDao.asSyncDao(): SyncDao<BuildingEntity> = object : SyncDao<BuildingEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: BuildingEntity) = this@asSyncDao.upsert(entity)
}

fun InstallationDao.asSyncDao(): SyncDao<InstallationEntity> = object : SyncDao<InstallationEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: InstallationEntity) = this@asSyncDao.upsert(entity)
}

fun ChecklistTemplateDao.asSyncDao(): SyncDao<ChecklistTemplateEntity> = object : SyncDao<ChecklistTemplateEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: ChecklistTemplateEntity) = this@asSyncDao.upsert(entity)
}

fun ChecklistItemDao.asSyncDao(): SyncDao<ChecklistItemEntity> = object : SyncDao<ChecklistItemEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: ChecklistItemEntity) = this@asSyncDao.upsert(entity)
}

fun ScheduleTaskDao.asSyncDao(): SyncDao<ScheduleTaskEntity> = object : SyncDao<ScheduleTaskEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: ScheduleTaskEntity) = this@asSyncDao.upsert(entity)
}

fun InspectionDao.asSyncDao(): SyncDao<InspectionEntity> = object : SyncDao<InspectionEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: InspectionEntity) = this@asSyncDao.upsert(entity)
}

fun InspectionResultDao.asSyncDao(): SyncDao<InspectionResultEntity> = object : SyncDao<InspectionResultEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: InspectionResultEntity) = this@asSyncDao.upsert(entity)
}

fun DeviationDao.asSyncDao(): SyncDao<DeviationEntity> = object : SyncDao<DeviationEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: DeviationEntity) = this@asSyncDao.upsert(entity)
}

fun DeviationActionDao.asSyncDao(): SyncDao<DeviationActionEntity> = object : SyncDao<DeviationActionEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: DeviationActionEntity) = this@asSyncDao.upsert(entity)
}

fun AssetItemDao.asSyncDao(): SyncDao<AssetItemEntity> = object : SyncDao<AssetItemEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: AssetItemEntity) = this@asSyncDao.upsert(entity)
}

fun AttachmentDao.asSyncDao(): SyncDao<AttachmentEntity> = object : SyncDao<AttachmentEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: AttachmentEntity) = this@asSyncDao.upsert(entity)
}

// ---------------------------------------------------------------- vedlegg (trinn C)

@Dao
interface FormTemplateDao {
    @Query("SELECT * FROM form_templates WHERE id = :id")
    suspend fun byId(id: String): FormTemplateEntity?

    @Query("SELECT * FROM form_templates WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<FormTemplateEntity>

    @Query("SELECT COUNT(*) FROM form_templates WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: FormTemplateEntity)

    @Query("SELECT * FROM form_templates WHERE deletedAt IS NULL AND isActive = 1 ORDER BY sortOrder, name")
    suspend fun active(): List<FormTemplateEntity>
}

@Dao
interface InspectionFormDao {
    @Query("SELECT * FROM inspection_forms WHERE id = :id")
    suspend fun byId(id: String): InspectionFormEntity?

    @Query("SELECT * FROM inspection_forms WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<InspectionFormEntity>

    @Query("SELECT COUNT(*) FROM inspection_forms WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: InspectionFormEntity)

    @Query("SELECT * FROM inspection_forms WHERE inspectionId = :inspectionId AND deletedAt IS NULL ORDER BY sortOrder, createdAt")
    fun observeForInspection(inspectionId: String): Flow<List<InspectionFormEntity>>

    @Query("SELECT * FROM inspection_forms WHERE inspectionId = :inspectionId AND deletedAt IS NULL ORDER BY sortOrder, createdAt")
    suspend fun forInspection(inspectionId: String): List<InspectionFormEntity>

    @Query("SELECT * FROM inspection_forms WHERE id = :id")
    fun observe(id: String): Flow<InspectionFormEntity?>
}

@Dao
interface InspectionMeasurementDao {
    @Query("SELECT * FROM inspection_measurements WHERE id = :id")
    suspend fun byId(id: String): InspectionMeasurementEntity?

    @Query("SELECT * FROM inspection_measurements WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<InspectionMeasurementEntity>

    @Query("SELECT COUNT(*) FROM inspection_measurements WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: InspectionMeasurementEntity)

    @Query("SELECT * FROM inspection_measurements WHERE inspectionId = :inspectionId AND deletedAt IS NULL ORDER BY sortOrder, createdAt")
    fun observeForInspection(inspectionId: String): Flow<List<InspectionMeasurementEntity>>

    @Query("SELECT * FROM inspection_measurements WHERE id = :id")
    fun observe(id: String): Flow<InspectionMeasurementEntity?>

    @Query("SELECT COALESCE(MAX(sortOrder), 0) FROM inspection_measurements WHERE inspectionId = :inspectionId")
    suspend fun maxSort(inspectionId: String): Int
}

@Dao
interface WorkOrderDao {
    @Query("SELECT * FROM work_orders WHERE id = :id")
    suspend fun byId(id: String): WorkOrderEntity?

    @Query("SELECT * FROM work_orders WHERE dirty = 1 AND id NOT IN (:exclude) ORDER BY clientUpdatedAt LIMIT :limit")
    suspend fun dirty(limit: Int, exclude: List<String>): List<WorkOrderEntity>

    @Query("SELECT COUNT(*) FROM work_orders WHERE dirty = 1")
    suspend fun countDirty(): Int

    @Upsert
    suspend fun upsert(entity: WorkOrderEntity)

    @Query("SELECT * FROM work_orders WHERE id = :id")
    fun observe(id: String): Flow<WorkOrderEntity?>

    /** Mine ordre (utførende), åpne først. */
    @Query(
        """
        SELECT w.*, b.name AS buildingName, c.name AS customerName,
          (SELECT COUNT(*) FROM deviations d WHERE d.workOrderId = w.id AND d.deletedAt IS NULL) AS total,
          (SELECT COUNT(*) FROM deviations d WHERE d.workOrderId = w.id AND d.deletedAt IS NULL AND d.status != 'lukket') AS open
        FROM work_orders w
        LEFT JOIN buildings b ON b.id = w.buildingId
        LEFT JOIN customers c ON c.id = b.customerId
        WHERE w.deletedAt IS NULL AND w.assigneeId = :userId
        ORDER BY CASE w.status WHEN 'apen' THEN 0 ELSE 1 END, COALESCE(w.dueDate, '9999'), w.number
        """,
    )
    fun observeMine(userId: String): Flow<List<WorkOrderCard>>
}

fun InspectionMeasurementDao.asSyncDao(): SyncDao<InspectionMeasurementEntity> = object : SyncDao<InspectionMeasurementEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: InspectionMeasurementEntity) = this@asSyncDao.upsert(entity)
}

fun WorkOrderDao.asSyncDao(): SyncDao<WorkOrderEntity> = object : SyncDao<WorkOrderEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: WorkOrderEntity) = this@asSyncDao.upsert(entity)
}

fun FormTemplateDao.asSyncDao(): SyncDao<FormTemplateEntity> = object : SyncDao<FormTemplateEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: FormTemplateEntity) = this@asSyncDao.upsert(entity)
}

fun InspectionFormDao.asSyncDao(): SyncDao<InspectionFormEntity> = object : SyncDao<InspectionFormEntity> {
    override suspend fun byId(id: String) = this@asSyncDao.byId(id)
    override suspend fun dirty(limit: Int, exclude: List<String>) = this@asSyncDao.dirty(limit, exclude)
    override suspend fun countDirty() = this@asSyncDao.countDirty()
    override suspend fun upsert(entity: InspectionFormEntity) = this@asSyncDao.upsert(entity)
}
