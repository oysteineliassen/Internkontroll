package no.oystein.internkontroll.data.repo

import androidx.room.withTransaction
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withContext
import no.oystein.internkontroll.data.local.AppDatabase
import no.oystein.internkontroll.data.local.AttachmentEntity
import no.oystein.internkontroll.data.local.BuildingEntity
import no.oystein.internkontroll.data.local.ChecklistTemplateEntity
import no.oystein.internkontroll.data.local.CustomerEntity
import no.oystein.internkontroll.data.local.DeviationActionEntity
import no.oystein.internkontroll.data.local.DeviationEntity
import no.oystein.internkontroll.data.local.DeviationStatus
import no.oystein.internkontroll.data.local.InspectionEntity
import no.oystein.internkontroll.data.local.InspectionResultEntity
import no.oystein.internkontroll.data.local.InspectionStatus
import no.oystein.internkontroll.data.local.InstallationEntity
import no.oystein.internkontroll.data.local.isLockedInApp
import no.oystein.internkontroll.data.local.isSynced
import no.oystein.internkontroll.data.local.ProfileEntity
import no.oystein.internkontroll.data.local.ResultValue
import no.oystein.internkontroll.data.local.RoomLocalStore
import no.oystein.internkontroll.data.local.ScheduleTaskEntity
import no.oystein.internkontroll.sync.AttachmentFiles
import no.oystein.internkontroll.sync.FileState
import no.oystein.internkontroll.sync.ImageCompressor
import java.io.File
import java.time.Instant
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

fun newId(): String = UUID.randomUUID().toString()
fun nowIso(): String = Instant.now().toString()

/**
 * Felles skrivevei: alle lokale endringer skjer i en Room-transaksjon som setter
 * dirty/localVersion/clientUpdatedAt. Synk skjer KUN når brukeren trykker «Synkroniser».
 */
@Singleton
class LocalWriter @Inject constructor(
    val db: AppDatabase,
    val store: RoomLocalStore,
) {
    suspend fun <R> write(block: suspend RoomLocalStore.(now: String) -> R): R =
        db.withTransaction { store.block(nowIso()) }
}

// =============================================================================== kunder/bygg/anlegg

@Singleton
class MasterDataRepository @Inject constructor(
    private val db: AppDatabase,
    private val writer: LocalWriter,
    private val user: CurrentUser,
) {
    fun customers(query: String): Flow<List<CustomerEntity>> = db.customers().observeAll(query.trim())
    fun customer(id: String) = db.customers().observe(id)
    fun buildings(customerId: String) = db.buildings().observeForCustomer(customerId)
    fun building(id: String) = db.buildings().observe(id)
    fun installations(buildingId: String) = db.installations().observeForBuilding(buildingId)
    fun installation(id: String) = db.installations().observe(id)
    fun scheduleTasks(installationId: String): Flow<List<ScheduleTaskEntity>> =
        db.scheduleTasks().observeForInstallation(installationId)

    suspend fun newCustomer() = CustomerEntity(id = newId(), orgId = user.requireOrgId(), name = "", createdAt = nowIso())
    suspend fun newBuilding(customerId: String) =
        BuildingEntity(id = newId(), orgId = user.requireOrgId(), customerId = customerId, name = "", createdAt = nowIso())
    suspend fun newInstallation(buildingId: String) = InstallationEntity(
        id = newId(), orgId = user.requireOrgId(), buildingId = buildingId,
        discipline = "brannalarm", name = "", createdAt = nowIso(),
    )

    suspend fun save(customer: CustomerEntity) = writer.write { now -> customers.save(customer, now) }
    suspend fun save(building: BuildingEntity) = writer.write { now -> buildings.save(building, now) }
    suspend fun save(installation: InstallationEntity) = writer.write { now -> installations.save(installation, now) }

    /** Soft delete. Serveren tillater dette bare for admin. */
    suspend fun delete(customer: CustomerEntity) = writer.write { now -> customers.save(customer.copy(deletedAt = now), now) }
    suspend fun delete(building: BuildingEntity) = writer.write { now -> buildings.save(building.copy(deletedAt = now), now) }
    suspend fun delete(installation: InstallationEntity) =
        writer.write { now -> installations.save(installation.copy(deletedAt = now), now) }
}

// =============================================================================== kontroller

@Singleton
class InspectionRepository @Inject constructor(
    private val db: AppDatabase,
    private val writer: LocalWriter,
    private val user: CurrentUser,
) {
    fun forInstallation(installationId: String) = db.inspections().observeForInstallation(installationId)
    fun inspection(id: String) = db.inspections().observe(id)
    fun results(inspectionId: String) = db.results().observeForInspection(inspectionId)
    fun deviations(inspectionId: String) = db.deviations().observeForInspection(inspectionId)

    suspend fun templatesFor(discipline: String): List<ChecklistTemplateEntity> =
        db.templates().activeForDiscipline(discipline)

    /**
     * Starter en kontroll: oppretter kontrollen og ALLE resultatrader (med øyeblikksbilde
     * av sjekkpunktene) i én transaksjon. Da kan ikke to enheter lage hver sin rad for
     * samme punkt.
     */
    suspend fun start(installationId: String, templateId: String): String {
        val orgId = user.requireOrgId()
        val discipline = db.installations().byId(installationId)?.discipline.orEmpty()
        val userId = user.requireUserId()
        val template = db.templates().byId(templateId) ?: error("Malen finnes ikke lokalt")
        val items = db.templateItems().forTemplate(templateId)
        val inspectionId = newId()
        writer.write { now ->
            inspections.save(
                InspectionEntity(
                    id = inspectionId, orgId = orgId, installationId = installationId,
                    templateId = templateId, title = template.name, performedBy = userId,
                    startedAt = now, createdAt = now,
                ),
                now,
            )
            for (item in items) {
                results.save(
                    InspectionResultEntity(
                        id = newId(), orgId = orgId, inspectionId = inspectionId, checklistItemId = item.id,
                        sortOrder = item.sortOrder, section = item.section, itemText = item.text,
                        regulationRef = item.regulationRef, measurementType = item.measurementType,
                        measurementUnit = item.measurementUnit, limitMin = item.limitMin, limitMax = item.limitMax,
                        createdAt = now,
                    ),
                    now,
                )
            }
            // Vedlegg: kopi fra forrige kontroll på anlegget, ellers standardvedlegg for faget
            addInitialForms(this, orgId, inspectionId, installationId, discipline, now)
        }
        return inspectionId
    }

    suspend fun saveResult(result: InspectionResultEntity) = writer.write { now -> results.save(result, now) }

    suspend fun complete(inspection: InspectionEntity, summary: String?) = writer.write { now ->
        inspections.save(
            inspection.copy(status = InspectionStatus.FULLFORT, completedAt = now, summary = summary, startedAt = inspection.startedAt ?: now),
            now,
        )
    }

    /** Start en kontroll som er planlagt fra nettsiden (sjekkpunktene finnes allerede). */
    suspend fun startPlanned(inspection: InspectionEntity) = writer.write { now ->
        inspections.save(
            inspection.copy(status = InspectionStatus.UTKAST, startedAt = now, performedBy = inspection.performedBy ?: user.userId),
            now,
        )
    }

    /** Gjenåpne en fullført kontroll (tillatt for både admin og tekniker). */
    suspend fun reopen(inspection: InspectionEntity) = writer.write { now ->
        inspections.save(inspection.copy(status = InspectionStatus.UTKAST, completedAt = null), now)
    }

    /** Oppretter avvik fra et sjekkpunkt, med standardtekst fra malen. Setter punktet til «Avvik». */
    suspend fun createDeviationFrom(result: InspectionResultEntity): String {
        val inspection = db.inspections().byId(result.inspectionId) ?: error("Kontrollen finnes ikke")
        val item = result.checklistItemId?.let { db.templateItems().byId(it) }
        val deviationId = newId()
        writer.write { now ->
            results.save(result.copy(result = ResultValue.AVVIK), now)
            deviations.save(
                DeviationEntity(
                    id = deviationId,
                    orgId = result.orgId,
                    installationId = inspection.installationId,
                    inspectionId = inspection.id,
                    inspectionResultId = result.id,
                    title = item?.defaultDeviationTitle ?: result.itemText,
                    description = listOfNotNull(
                        result.itemText,
                        result.regulationRef?.let { "Henvisning: $it" },
                        result.measuredValue?.let { "Målt: $it ${result.measurementUnit.orEmpty()}".trim() },
                        result.comment?.takeIf { it.isNotBlank() },
                    ).joinToString("\n"),
                    actionText = item?.defaultDeviationAction,
                    kind = "avvik",
                    severity = item?.defaultSeverity,
                    responsibleProfileId = null,
                    createdAt = now,
                ),
                now,
            )
        }
        return deviationId
    }
}

// =============================================================================== avvik

@Singleton
class DeviationRepository @Inject constructor(
    private val db: AppDatabase,
    private val writer: LocalWriter,
    private val user: CurrentUser,
    private val attachments: AttachmentRepository,
) {
    fun openForInstallation(installationId: String) = db.deviations().observeOpenForInstallation(installationId)
    fun deviation(id: String) = db.deviations().observe(id)
    fun actions(deviationId: String) = db.deviationActions().observeForDeviation(deviationId)
    fun staff(): Flow<List<ProfileEntity>> = db.profiles().observeStaff()

    /** Frittstående avvik på et anlegg (ikke knyttet til kontroll). */
    suspend fun createStandalone(installationId: String): String {
        val orgId = user.requireOrgId()
        val id = newId()
        writer.write { now ->
            deviations.save(
                DeviationEntity(id = id, orgId = orgId, installationId = installationId, title = "Nytt avvik", createdAt = now),
                now,
            )
        }
        return id
    }

    /** Lagre avviksfelt. Ikke tillatt etter første synk (endres da på web). */
    suspend fun save(deviation: DeviationEntity) {
        val stored = db.deviations().byId(deviation.id)
        if (stored != null && stored.isLockedInApp) throw IllegalStateException(LOCKED_MESSAGE)
        writer.write { now -> deviations.save(withStatusFields(deviation, now), now) }
    }

    /**
     * Registrer utbedring/handling. Eventuell statusendring settes på avviket i samme
     * transaksjon, og bilder kobles til handlingen («etter»-bilder).
     */
    suspend fun registerAction(deviation: DeviationEntity, comment: String, newStatus: String?, photos: List<File>) {
        val actionId = newId()
        val userId = user.requireUserId()
        writer.write { now ->
            // Les lagret versjon: for låste avvik endres kun status (øvrige felt er serverens).
            val current = deviations.entity(deviation.id) ?: deviation
            deviationActions.save(
                DeviationActionEntity(
                    id = actionId, orgId = deviation.orgId, deviationId = deviation.id,
                    performedBy = userId, performedAt = now, comment = comment.ifBlank { null },
                    newStatus = newStatus, createdAt = now,
                ),
                now,
            )
            if (newStatus != null && newStatus != current.status) {
                deviations.save(withStatusFields(current.copy(status = newStatus), now), now)
            }
        }
        for (photo in photos) attachments.addPhoto(AttachmentOwner.DeviationAction(actionId), photo)
    }

    private fun withStatusFields(d: DeviationEntity, now: String): DeviationEntity = when {
        d.status == DeviationStatus.LUKKET && d.closedAt == null -> d.copy(closedAt = now, closedBy = user.userId)
        d.status != DeviationStatus.LUKKET && d.closedAt != null -> d.copy(closedAt = null, closedBy = null)
        else -> d
    }
}

const val LOCKED_MESSAGE = "Avviket er synket og kan kun endres på web. Du kan fortsatt registrere utbedring."

// =============================================================================== vedlegg

sealed class AttachmentOwner(val table: String, val id: String) {
    class InspectionResult(id: String) : AttachmentOwner("inspection_results", id)
    class Deviation(id: String) : AttachmentOwner("deviations", id)
    class DeviationAction(id: String) : AttachmentOwner("deviation_actions", id)
    class Installation(id: String) : AttachmentOwner("installations", id)
    /** Forsidebilde til kontrollrapporten. */
    class Building(id: String) : AttachmentOwner("buildings", id)
    /** Bilde (foto/IR) på en rad i et tabellvedlegg. */
    class FormRow(formId: String, val rowId: String) : AttachmentOwner("inspection_forms", formId)
}

@Singleton
class AttachmentRepository @Inject constructor(
    private val db: AppDatabase,
    private val writer: LocalWriter,
    private val user: CurrentUser,
    private val files: AttachmentFiles,
) {
    fun forInspection(inspectionId: String) = db.attachments().observeForInspection(inspectionId)
    fun forDeviation(deviationId: String) = db.attachments().observeForDeviation(deviationId)
    fun forDeviationActions(deviationId: String) = db.attachments().observeForDeviationActions(deviationId)

    fun newCaptureFile(): File = files.newCaptureFile()

    /**
     * Bilde fra kamera: komprimeres og lagres lokalt FØRST, deretter legges det i
     * opplastingskøen (fileState = LOCAL_PENDING). Metadata pushes når filen er oppe.
     */
    fun coversForBuilding(buildingId: String) = db.attachments().observeCoversForBuilding(buildingId)
    fun forForm(formId: String) = db.attachments().observeForForm(formId)

    suspend fun addPhoto(owner: AttachmentOwner, captured: File, kind: String = "foto"): String {
        val orgId = user.requireOrgId()
        val id = newId()
        val target = files.fileFor(id)
        val info = withContext(Dispatchers.IO) {
            ImageCompressor.compress(captured, target).also { captured.delete() }
        }
        writer.write { now ->
            attachments.save(
                AttachmentEntity(
                    id = id,
                    orgId = orgId,
                    inspectionResultId = (owner as? AttachmentOwner.InspectionResult)?.id,
                    deviationId = (owner as? AttachmentOwner.Deviation)?.id,
                    deviationActionId = (owner as? AttachmentOwner.DeviationAction)?.id,
                    installationId = (owner as? AttachmentOwner.Installation)?.id,
                    buildingId = (owner as? AttachmentOwner.Building)?.id,
                    inspectionFormId = (owner as? AttachmentOwner.FormRow)?.id,
                    formRowId = (owner as? AttachmentOwner.FormRow)?.rowId,
                    kind = kind,
                    storagePath = "$orgId/${owner.table}/${owner.id}/$id.jpg",
                    mimeType = "image/jpeg",
                    width = info.width,
                    height = info.height,
                    sizeBytes = info.sizeBytes,
                    takenAt = now,
                    createdAt = now,
                    localPath = target.absolutePath,
                    fileState = FileState.LOCAL_PENDING.name,
                ),
                now,
            )
        }
        return id
    }

    suspend fun delete(attachment: AttachmentEntity) {
        if (attachment.isSynced) throw IllegalStateException("Bildet er synket og kan kun slettes på web.")
        writer.write { now -> attachments.save(attachment.copy(deletedAt = now), now) }
    }
}

// =============================================================================== vedlegg (trinn C)

/**
 * Vedlegg på en ny kontroll – samme regel som nettsiden: kopier fra siste tidligere kontroll
 * på anlegget som har vedlegg (verdier/rader beholdes, status/svar nullstilles), ellers malene
 * merket «legges til automatisk» for faget. Kalles inne i en skrivetransaksjon.
 */
internal suspend fun addInitialForms(
    store: RoomLocalStore, orgId: String, inspectionId: String, installationId: String, discipline: String, now: String,
) {
    val db = store.db
    val previous = db.inspections().forInstallation(installationId).filter { it.id != inspectionId && it.deletedAt == null }
    for (p in previous) {
        val forms = db.inspectionForms().forInspection(p.id)
        if (forms.isNotEmpty()) {
            forms.forEach { f ->
                store.inspectionForms.save(
                    f.copy(
                        id = newId(), inspectionId = inspectionId, createdAt = now, updatedAt = null, updatedBy = null,
                        data = no.oystein.internkontroll.data.forms.Forms.dataForNewInspection(f.kind, f.data),
                        dirty = false, localVersion = 0, syncError = null,
                    ),
                    now,
                )
            }
            return
        }
    }
    db.formTemplates().active().filter { it.autoAdd && (it.disciplines.isEmpty() || discipline in it.disciplines) }.forEach { t ->
        store.inspectionForms.save(
            no.oystein.internkontroll.data.local.InspectionFormEntity(
                id = newId(), orgId = orgId, inspectionId = inspectionId, templateId = t.id, title = t.name, kind = t.kind,
                definition = t.definition, data = no.oystein.internkontroll.data.forms.Forms.emptyData(t.kind), sortOrder = t.sortOrder, createdAt = now,
            ),
            now,
        )
    }
}

@Singleton
class FormRepository @Inject constructor(
    private val db: AppDatabase,
    private val writer: LocalWriter,
    private val user: CurrentUser,
) {
    fun forInspection(inspectionId: String) = db.inspectionForms().observeForInspection(inspectionId)
    fun form(id: String) = db.inspectionForms().observe(id)

    /** Vedleggsmaler som passer faget (tom fagliste = alle). */
    suspend fun templatesFor(discipline: String) =
        db.formTemplates().active().filter { it.disciplines.isEmpty() || discipline in it.disciplines }

    suspend fun add(inspection: InspectionEntity, template: no.oystein.internkontroll.data.local.FormTemplateEntity): String {
        val id = newId()
        val maxOrder = db.inspectionForms().forInspection(inspection.id).maxOfOrNull { it.sortOrder } ?: 0
        writer.write { now ->
            inspectionForms.save(
                no.oystein.internkontroll.data.local.InspectionFormEntity(
                    id = id, orgId = inspection.orgId, inspectionId = inspection.id, templateId = template.id, title = template.name,
                    kind = template.kind, definition = template.definition,
                    data = no.oystein.internkontroll.data.forms.Forms.emptyData(template.kind), sortOrder = maxOrder + 10, createdAt = now,
                ),
                now,
            )
        }
        return id
    }

    /** «Kopier fra forrige kontroll». @return true hvis noe ble kopiert. */
    suspend fun copyPrevious(inspection: InspectionEntity): Boolean {
        val before = db.inspectionForms().forInspection(inspection.id).size
        writer.write { now -> addInitialFormsCopyOnly(this, inspection, now) }
        return db.inspectionForms().forInspection(inspection.id).size > before
    }

    private suspend fun addInitialFormsCopyOnly(store: RoomLocalStore, inspection: InspectionEntity, now: String) {
        val previous = db.inspections().forInstallation(inspection.installationId).filter { it.id != inspection.id && it.deletedAt == null }
        for (p in previous) {
            val forms = db.inspectionForms().forInspection(p.id)
            if (forms.isNotEmpty()) {
                forms.forEach { f ->
                    store.inspectionForms.save(
                        f.copy(id = newId(), inspectionId = inspection.id, createdAt = now, updatedAt = null, updatedBy = null,
                            data = no.oystein.internkontroll.data.forms.Forms.dataForNewInspection(f.kind, f.data),
                            dirty = false, localVersion = 0, syncError = null),
                        now,
                    )
                }
                return
            }
        }
    }

    /** Lagre utfyllingen (hele data-objektet). */
    suspend fun saveData(formId: String, data: kotlinx.serialization.json.JsonObject) = writer.write { now ->
        val current = inspectionForms.entity(formId) ?: error("Vedlegget finnes ikke")
        if (current.data != data) inspectionForms.save(current.copy(data = data), now)
    }

    suspend fun delete(form: no.oystein.internkontroll.data.local.InspectionFormEntity) =
        writer.write { now -> inspectionForms.save(form.copy(deletedAt = now), now) }

    /** Avvik fra en rad: raden settes til «avvik» og avviket kobles til raden. */
    suspend fun createDeviationFromRow(formId: String, rowId: String): String {
        val form = db.inspectionForms().byId(formId) ?: error("Vedlegget finnes ikke")
        val inspection = db.inspections().byId(form.inspectionId) ?: error("Kontrollen finnes ikke")
        val def = no.oystein.internkontroll.data.forms.Forms.definition(form.kind, form.definition)
        val data = no.oystein.internkontroll.data.forms.Forms.data(form.data)
        val row = data.rows.firstOrNull { it.id == rowId } ?: error("Raden finnes ikke")
        val deviationId = newId()
        writer.write { now ->
            val rows = data.rows.map { if (it.id == rowId) it.copy(status = "avvik") else it }
            inspectionForms.save(form.copy(data = no.oystein.internkontroll.data.forms.Forms.toJson(form.kind, data.copy(rows = rows))), now)
            deviations.save(
                DeviationEntity(
                    id = deviationId, orgId = form.orgId, installationId = inspection.installationId, inspectionId = inspection.id,
                    formId = formId, formRowId = rowId, kind = "avvik", severity = null,
                    title = "${form.title}: ${no.oystein.internkontroll.data.forms.Forms.rowSummary(def.fields, row)}",
                    description = def.fields.mapNotNull { f ->
                        no.oystein.internkontroll.data.forms.Forms.displayValue(f, row.values[f.key]).takeIf { it.isNotBlank() }?.let { "${f.label}: $it" }
                    }.joinToString("\n").ifBlank { null },
                    createdAt = now,
                ),
                now,
            )
        }
        return deviationId
    }
}
