package no.oystein.internkontroll.data.local

import no.oystein.internkontroll.platform.norsk
import no.oystein.internkontroll.platform.pad2

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient
import kotlinx.serialization.json.JsonObject

/*
 * Room-entiteter som speiler Supabase-tabellene 1:1.
 *
 *  - Feltene med @SerialName er serverkolonner og sendes/mottas ved synk.
 *  - Feltene merket @Transient (kotlinx) er KUN lokale: synkstatus og filtilstand.
 *    De lagres i Room, men sendes aldri til serveren.
 *  - Tidsstempler lagres som ISO-8601-strenger, datoer som "yyyy-MM-dd".
 */

/** Felles grensesnitt for alle synkbare entiteter. */
interface SyncEntity<E : SyncEntity<E>> {
    val id: String
    val clientUpdatedAt: String
    val updatedAt: String?
    val deletedAt: String?
    val dirty: Boolean
    val localVersion: Long
    val syncError: String?

    /** Sett synkstatus (brukes når serverversjon skrives lokalt). */
    fun withSync(dirty: Boolean, localVersion: Long, syncError: String?): E

    /** Lokal endring: dirty, ny versjon og ny klienttid. */
    fun touched(clientUpdatedAt: String, localVersion: Long): E
}

@Serializable
@Entity(tableName = "organizations")
data class OrganizationEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("name") val name: String = "",
    @SerialName("org_no") val orgNo: String? = null,
    @SerialName("address") val address: String? = null,
    @SerialName("phone") val phone: String? = null,
    @SerialName("email") val email: String? = null,
    @SerialName("logo_path") val logoPath: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<OrganizationEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "profiles")
data class ProfileEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String? = null,
    @SerialName("full_name") val fullName: String? = null,
    @SerialName("email") val email: String? = null,
    @SerialName("phone") val phone: String? = null,
    @SerialName("role") val role: String = "tekniker",
    @SerialName("customer_id") val customerId: String? = null,
    @SerialName("active") val active: Boolean = true,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<ProfileEntity> {
    val displayName: String get() = fullName?.takeIf { it.isNotBlank() } ?: email ?: "Ukjent"
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "customers")
data class CustomerEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("name") val name: String,
    @SerialName("org_no") val orgNo: String? = null,
    @SerialName("contact_name") val contactName: String? = null,
    @SerialName("contact_email") val contactEmail: String? = null,
    @SerialName("contact_phone") val contactPhone: String? = null,
    @SerialName("invoice_address") val invoiceAddress: String? = null,
    @SerialName("notes") val notes: String? = null,
    @SerialName("external_ref") val externalRef: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<CustomerEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "buildings", indices = [Index("customerId")])
data class BuildingEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("customer_id") val customerId: String,
    @SerialName("name") val name: String,
    @SerialName("address") val address: String? = null,
    @SerialName("postal_code") val postalCode: String? = null,
    @SerialName("city") val city: String? = null,
    @SerialName("gnr_bnr") val gnrBnr: String? = null,
    @SerialName("notes") val notes: String? = null,
    @SerialName("external_ref") val externalRef: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<BuildingEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "installations", indices = [Index("buildingId")])
data class InstallationEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("building_id") val buildingId: String,
    @SerialName("discipline") val discipline: String,
    @SerialName("name") val name: String,
    @SerialName("manufacturer") val manufacturer: String? = null,
    @SerialName("model") val model: String? = null,
    @SerialName("serial_no") val serialNo: String? = null,
    @SerialName("location") val location: String? = null,
    @SerialName("installed_year") val installedYear: Int? = null,
    @SerialName("description") val description: String? = null,
    @SerialName("external_ref") val externalRef: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<InstallationEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "checklist_templates")
data class ChecklistTemplateEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("discipline") val discipline: String,
    @SerialName("name") val name: String,
    @SerialName("description") val description: String? = null,
    @SerialName("version") val version: Int = 1,
    @SerialName("is_active") val isActive: Boolean = true,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<ChecklistTemplateEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "checklist_items", indices = [Index("templateId")])
data class ChecklistItemEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("template_id") val templateId: String,
    @SerialName("sort_order") val sortOrder: Int = 0,
    @SerialName("section") val section: String? = null,
    @SerialName("text") val text: String,
    @SerialName("regulation_ref") val regulationRef: String? = null,
    @SerialName("guidance") val guidance: String? = null,
    @SerialName("default_deviation_title") val defaultDeviationTitle: String? = null,
    @SerialName("default_deviation_action") val defaultDeviationAction: String? = null,
    @SerialName("default_severity") val defaultSeverity: Int? = null,
    @SerialName("measurement_type") val measurementType: String = "none",
    @SerialName("measurement_unit") val measurementUnit: String? = null,
    @SerialName("limit_min") val limitMin: Double? = null,
    @SerialName("limit_max") val limitMax: Double? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<ChecklistItemEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "schedule_tasks", indices = [Index("installationId")])
data class ScheduleTaskEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("installation_id") val installationId: String,
    @SerialName("template_id") val templateId: String? = null,
    @SerialName("title") val title: String,
    @SerialName("description") val description: String? = null,
    @SerialName("interval_months") val intervalMonths: Int = 12,
    @SerialName("next_due") val nextDue: String? = null,
    @SerialName("last_done_at") val lastDoneAt: String? = null,
    @SerialName("last_inspection_id") val lastInspectionId: String? = null,
    @SerialName("assigned_to") val assignedTo: String? = null,
    @SerialName("active") val active: Boolean = true,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<ScheduleTaskEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "inspections", indices = [Index("installationId")])
data class InspectionEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("installation_id") val installationId: String,
    @SerialName("template_id") val templateId: String? = null,
    @SerialName("schedule_task_id") val scheduleTaskId: String? = null,
    @SerialName("title") val title: String? = null,
    @SerialName("performed_by") val performedBy: String? = null,
    /** null for kontroller som er planlagt fra nettsiden og ikke startet ennå. */
    @SerialName("started_at") val startedAt: String? = null,
    /** Kontrollnummer – tildeles av server. */
    @SerialName("number") val number: Long? = null,
    @SerialName("planned_year") val plannedYear: Int? = null,
    @SerialName("planned_month") val plannedMonth: Int? = null,
    @SerialName("planned_date") val plannedDate: String? = null,
    /** Beskjed til teknikeren fra planleggingen på nettsiden. */
    @SerialName("comment") val comment: String? = null,
    /** Ansvarlig og observatør (planlegges på nettsiden). «Mine kontroller» bruker disse + utførende. */
    @SerialName("responsible_id") val responsibleId: String? = null,
    @SerialName("observer_id") val observerId: String? = null,
    @SerialName("completed_at") val completedAt: String? = null,
    @SerialName("status") val status: String = InspectionStatus.UTKAST,
    @SerialName("summary") val summary: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<InspectionEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "inspection_results", indices = [Index("inspectionId")])
data class InspectionResultEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("inspection_id") val inspectionId: String,
    @SerialName("checklist_item_id") val checklistItemId: String? = null,
    @SerialName("sort_order") val sortOrder: Int = 0,
    @SerialName("section") val section: String? = null,
    @SerialName("item_text") val itemText: String,
    @SerialName("regulation_ref") val regulationRef: String? = null,
    @SerialName("measurement_type") val measurementType: String = "none",
    @SerialName("measurement_unit") val measurementUnit: String? = null,
    @SerialName("limit_min") val limitMin: Double? = null,
    @SerialName("limit_max") val limitMax: Double? = null,
    @SerialName("result") val result: String? = null,
    @SerialName("measured_value") val measuredValue: Double? = null,
    @SerialName("measured_text") val measuredText: String? = null,
    @SerialName("comment") val comment: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<InspectionResultEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "deviations", indices = [Index("installationId"), Index("inspectionId"), Index("inspectionResultId")])
data class DeviationEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("installation_id") val installationId: String,
    @SerialName("inspection_id") val inspectionId: String? = null,
    @SerialName("inspection_result_id") val inspectionResultId: String? = null,
    /** Løpenummer – tildeles av server. null = ikke synket ennå. */
    @SerialName("number") val number: Long? = null,
    @SerialName("title") val title: String,
    @SerialName("description") val description: String? = null,
    @SerialName("action_text") val actionText: String? = null,
    @SerialName("location") val location: String? = null,
    /** avvik | observasjon | anbefaling */
    @ColumnInfo(defaultValue = "avvik")
    @SerialName("kind") val kind: String = "avvik",
    /** 3 = haster, 2 = må utbedres, 1 = bør utbedres, null = «Annet» (ikke gradert). */
    @SerialName("severity") val severity: Int? = null,
    @SerialName("cost_estimate") val costEstimate: Double? = null,
    @SerialName("responsible_profile_id") val responsibleProfileId: String? = null,
    @SerialName("responsible_text") val responsibleText: String? = null,
    @SerialName("due_date") val dueDate: String? = null,
    @SerialName("status") val status: String = DeviationStatus.APEN,
    @SerialName("closed_at") val closedAt: String? = null,
    @SerialName("closed_by") val closedBy: String? = null,
    /** Avvik fra en rad i et tabellvedlegg. */
    @SerialName("form_id") val formId: String? = null,
    @SerialName("form_row_id") val formRowId: String? = null,
    /** Ordre avviket er lagt i (opprettes på nettsiden). */
    @SerialName("work_order_id") val workOrderId: String? = null,
    /** Hvem som registrerte avviket (serveren setter dette ved første lagring). */
    @SerialName("created_by") val createdBy: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<DeviationEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "deviation_actions", indices = [Index("deviationId")])
data class DeviationActionEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("deviation_id") val deviationId: String,
    @SerialName("performed_by") val performedBy: String? = null,
    @SerialName("performed_at") val performedAt: String,
    @SerialName("comment") val comment: String? = null,
    @SerialName("new_status") val newStatus: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<DeviationActionEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "asset_items", indices = [Index("installationId")])
data class AssetItemEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("installation_id") val installationId: String,
    @SerialName("kind") val kind: String,
    @SerialName("sort_order") val sortOrder: Int = 0,
    @SerialName("label") val label: String? = null,
    @SerialName("data") val data: JsonObject = JsonObject(emptyMap()),
    @SerialName("status") val status: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<AssetItemEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(
    tableName = "attachments",
    indices = [
        Index("inspectionResultId"), Index("deviationId"), Index("deviationActionId"),
        Index("installationId"), Index("fileState"),
    ],
)
data class AttachmentEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("inspection_id") val inspectionId: String? = null,
    @SerialName("inspection_result_id") val inspectionResultId: String? = null,
    @SerialName("deviation_id") val deviationId: String? = null,
    @SerialName("deviation_action_id") val deviationActionId: String? = null,
    @SerialName("installation_id") val installationId: String? = null,
    @SerialName("asset_item_id") val assetItemId: String? = null,
    @SerialName("building_id") val buildingId: String? = null,
    /** Bilde på en rad i et tabellvedlegg (f.eks. IR-bilde/foto per termografipunkt). */
    @SerialName("inspection_form_id") val inspectionFormId: String? = null,
    @SerialName("form_row_id") val formRowId: String? = null,
    @SerialName("kind") val kind: String = "foto",
    @SerialName("storage_path") val storagePath: String,
    @SerialName("mime_type") val mimeType: String = "image/jpeg",
    @SerialName("width") val width: Int? = null,
    @SerialName("height") val height: Int? = null,
    @SerialName("size_bytes") val sizeBytes: Long? = null,
    @SerialName("caption") val caption: String? = null,
    @SerialName("taken_at") val takenAt: String? = null,
    @SerialName("sort_order") val sortOrder: Int = 0,
    @SerialName("pair_id") val pairId: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
    // ---- kun lokalt: filtilstand og overføringskø ----
    @Transient val localPath: String? = null,
    /** Se [no.oystein.internkontroll.sync.FileState]. */
    @Transient val fileState: String = "REMOTE_ONLY",
    @Transient val transferAttempts: Int = 0,
    @Transient val nextAttemptAt: Long = 0,
    @Transient val transferError: String? = null,
) : SyncEntity<AttachmentEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

@Serializable
@Entity(tableName = "form_templates")
data class FormTemplateEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("name") val name: String,
    @SerialName("kind") val kind: String,
    @SerialName("disciplines") val disciplines: List<String> = emptyList(),
    @SerialName("auto_add") val autoAdd: Boolean = false,
    @SerialName("definition") val definition: JsonObject = JsonObject(emptyMap()),
    @SerialName("sort_order") val sortOrder: Int = 0,
    @SerialName("is_active") val isActive: Boolean = true,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<FormTemplateEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

/** Utfylt vedlegg på en kontroll. definition = kopi av malen, data = utfylling (se data/forms/FormModel.kt). */
@Serializable
@Entity(tableName = "inspection_forms", indices = [Index("inspectionId")])
data class InspectionFormEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("inspection_id") val inspectionId: String,
    @SerialName("template_id") val templateId: String? = null,
    @SerialName("title") val title: String,
    @SerialName("kind") val kind: String,
    @SerialName("definition") val definition: JsonObject = JsonObject(emptyMap()),
    @SerialName("data") val data: JsonObject = JsonObject(emptyMap()),
    @SerialName("sort_order") val sortOrder: Int = 0,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<InspectionFormEntity> {
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

/** Måling på en kontroll; flere per sjekkpunkt (som i Norik). Uten sjekkpunkt = generell måling. */
@Serializable
@Entity(tableName = "inspection_measurements", indices = [Index("inspectionId"), Index("inspectionResultId")])
data class InspectionMeasurementEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("inspection_id") val inspectionId: String,
    @SerialName("inspection_result_id") val inspectionResultId: String? = null,
    @SerialName("element") val element: String? = null,
    @SerialName("type") val type: String? = null,
    @SerialName("unit") val unit: String? = null,
    @SerialName("result") val result: String? = null,
    @SerialName("min_result") val minResult: String? = null,
    @SerialName("max_result") val maxResult: String? = null,
    @SerialName("sort_order") val sortOrder: Int = 0,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<InspectionMeasurementEntity> {
    /** «Sentral · Spenning: 230 V (min 207, maks 253)» */
    val summary: String
        get() {
            val what = listOfNotNull(element, type).filter { it.isNotBlank() }.joinToString(" · ")
            val value = listOfNotNull(result, unit).filter { it.isNotBlank() }.joinToString(" ").ifBlank { "–" }
            val limits = listOfNotNull(
                minResult?.takeIf { it.isNotBlank() }?.let { "min $it" },
                maxResult?.takeIf { it.isNotBlank() }?.let { "maks $it" },
            ).joinToString(", ")
            return (if (what.isNotBlank()) "$what: " else "") + value + (if (limits.isNotBlank()) " ($limits)" else "")
        }
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

/** Ordre for utbedring av avvik. Opprettes på nettsiden; utførende lukker den i appen. */
@Serializable
@Entity(tableName = "work_orders", indices = [Index("assigneeId")])
data class WorkOrderEntity(
    @PrimaryKey @SerialName("id") override val id: String,
    @SerialName("org_id") val orgId: String,
    @SerialName("number") val number: Long? = null,
    @SerialName("building_id") val buildingId: String? = null,
    @SerialName("title") val title: String = "",
    @SerialName("description") val description: String? = null,
    @SerialName("assignee_id") val assigneeId: String? = null,
    @SerialName("due_date") val dueDate: String? = null,
    @SerialName("status") val status: String = "apen",
    @SerialName("closed_at") val closedAt: String? = null,
    @SerialName("closed_by") val closedBy: String? = null,
    @SerialName("closing_comment") val closingComment: String? = null,
    @SerialName("created_by") val createdBy: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") override val updatedAt: String? = null,
    @SerialName("client_updated_at") override val clientUpdatedAt: String = "",
    @SerialName("updated_by") val updatedBy: String? = null,
    @SerialName("deleted_at") override val deletedAt: String? = null,
    @Transient override val dirty: Boolean = false,
    @Transient override val localVersion: Long = 0,
    @Transient override val syncError: String? = null,
) : SyncEntity<WorkOrderEntity> {
    val label: String get() = number?.let { "O-$it" } ?: "Ny"
    override fun withSync(dirty: Boolean, localVersion: Long, syncError: String?) =
        copy(dirty = dirty, localVersion = localVersion, syncError = syncError)
    override fun touched(clientUpdatedAt: String, localVersion: Long) =
        copy(clientUpdatedAt = clientUpdatedAt, dirty = true, localVersion = localVersion, syncError = null)
}

// ---------------------------------------------------------------- lokale synktabeller

@Entity(tableName = "sync_cursors")
data class SyncCursorEntity(
    @PrimaryKey val tableName: String,
    val cursor: String,
)

@Entity(tableName = "sync_conflicts")
data class SyncConflictEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val tableName: String,
    val rowId: String,
    val resolution: String,
    val localJson: String?,
    val serverJson: String?,
    val at: String,
)

@Entity(tableName = "sync_runs")
data class SyncRunEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val startedAt: String,
    val finishedAt: String,
    val outcome: String,
    val message: String?,
    val pushed: Int,
    val pulled: Int,
    val conflicts: Int,
    val uploads: Int,
    val downloads: Int,
    val errors: Int,
)

// ---------------------------------------------------------------- konstanter

object InspectionStatus {
    const val PLANLAGT = "planlagt"
    const val UTKAST = "utkast"
    const val FULLFORT = "fullfort"
}

/**
 * Et avvik er låst i appen når det finnes på serveren (synket minst én gang).
 * Da kan appen bare registrere utbedring/endre status; øvrige felt endres på web.
 * updatedAt settes kun fra serveren, aldri ved lokale endringer.
 */
val DeviationEntity.isLockedInApp: Boolean get() = updatedAt != null

/** Vedlegg som er synket kan ikke slettes fra appen. */
val AttachmentEntity.isSynced: Boolean get() = updatedAt != null

object DeviationStatus {
    const val APEN = "apen"
    const val UTBEDRET = "utbedret"
    const val LUKKET = "lukket"

    fun label(status: String) = when (status) {
        APEN -> "Åpen"
        UTBEDRET -> "Utbedret"
        LUKKET -> "Lukket"
        else -> status
    }
}

object ResultValue {
    const val OK = "ok"
    const val AVVIK = "avvik"
    const val IA = "ia"
    /** Ikke kontrollert */
    const val IK = "ik"
}

enum class Discipline(val key: String, val label: String) {
    ELEKTRO("elektro", "Elektro"),
    BRANNALARM("brannalarm", "Brannalarm"),
    NODLYS("nodlys", "Nødlys"),
    INNBRUDD("innbrudd", "Innbruddsalarm"),
    ADGANG("adgang", "Adgangskontroll"),
    TERMOGRAFI("termografi", "Termografering");

    companion object {
        fun of(key: String) = entries.firstOrNull { it.key == key }
        fun label(key: String) = of(key)?.label ?: key
    }
}

/** Kategori på avvik (som i Norik): grad 3/2/1, «Annet» (ikke gradert), observasjon og anbefaling. */
enum class DeviationCategory(val label: String, val kind: String, val severity: Int?) {
    HASTER("3 – Haster", "avvik", 3),
    MA_UTBEDRES("2 – Må utbedres", "avvik", 2),
    BOR_UTBEDRES("1 – Bør utbedres", "avvik", 1),
    ANNET("Annet (ikke gradert)", "avvik", null),
    OBSERVASJON("Observasjon", "observasjon", null),
    ANBEFALING("Anbefaling", "anbefaling", null);

    companion object {
        fun of(kind: String?, severity: Int?): DeviationCategory = when (kind) {
            "observasjon" -> OBSERVASJON
            "anbefaling" -> ANBEFALING
            else -> when (severity) { 3 -> HASTER; 2 -> MA_UTBEDRES; 1 -> BOR_UTBEDRES; else -> ANNET }
        }
    }
}

val DeviationEntity.category: DeviationCategory get() = DeviationCategory.of(kind, severity)

private val MONTHS = listOf("januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember")

/** «mars 2027» / dato for planlagt kontroll. */
val InspectionEntity.plannedLabel: String
    get() = plannedDate?.let { runCatching { kotlinx.datetime.LocalDate.parse(it).norsk() }.getOrNull() }
        ?: plannedYear?.let { y -> listOfNotNull(plannedMonth?.let { MONTHS.getOrNull(it - 1) }, y.toString()).joinToString(" ") }
        ?: "–"


private val SHORT_MONTHS = listOf("jan", "feb", "mar", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "des")

/** «nov '26» (kort kontrollmåned til lister). */
val InspectionEntity.shortPlanned: String?
    get() {
        val d = plannedDate?.let { runCatching { kotlinx.datetime.LocalDate.parse(it) }.getOrNull() }
        val y = d?.year ?: plannedYear ?: return null
        val m = d?.monthNumber ?: plannedMonth ?: return y.toString()
        return "${SHORT_MONTHS[m - 1]} '${pad2(y % 100)}"
    }

/** Kontrollnummer som i Norik: ÅÅMM for kontrollmåneden (2611 = november 2026). */
val InspectionEntity.controlNumber: String
    get() {
        var y = plannedYear
        var m = plannedMonth
        if (y == null || m == null) {
            val src = plannedDate ?: completedAt ?: startedAt ?: createdAt ?: return "–"
            // De første 10 tegnene i en ISO-tid er datoen i tidens egen sone (som OffsetDateTime.toLocalDate)
            val date = runCatching { kotlinx.datetime.LocalDate.parse(src.take(10)) }.getOrNull() ?: return "–"
            y = y ?: date.year
            m = m ?: date.monthNumber
        }
        return pad2(y % 100) + pad2(m)
    }
