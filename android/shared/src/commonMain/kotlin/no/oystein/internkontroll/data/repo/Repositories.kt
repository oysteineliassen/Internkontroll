package no.oystein.internkontroll.data.repo

import kotlinx.coroutines.Dispatchers
import no.oystein.internkontroll.platform.IoDispatcher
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
import no.oystein.internkontroll.data.local.tx
import no.oystein.internkontroll.platform.ImageProcessor
import no.oystein.internkontroll.platform.deleteFile
import kotlin.uuid.Uuid
import kotlinx.coroutines.flow.first
import no.oystein.internkontroll.data.local.InspectionMeasurementEntity
import no.oystein.internkontroll.data.local.WorkOrderEntity

fun newId(): String = Uuid.random().toString()
fun nowIso(): String = kotlinx.datetime.Clock.System.now().toString()

/**
 * Felles skrivevei: alle lokale endringer skjer i en Room-transaksjon som setter
 * dirty/localVersion/clientUpdatedAt. Synk skjer KUN når brukeren trykker «Synkroniser».
 */
class LocalWriter(
    val db: AppDatabase,
    val store: RoomLocalStore,
) {
    suspend fun <R> write(block: suspend RoomLocalStore.(now: String) -> R): R =
        db.tx { store.block(nowIso()) }
}

// =============================================================================== kunder/bygg/anlegg

class MasterDataRepository(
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

class InspectionRepository(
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

    fun card(id: String) = db.inspections().observeCard(id)
    suspend fun saveInspection(i: InspectionEntity) = writer.write { now -> inspections.save(i, now) }
    fun mine(userId: String) = db.inspections().observeMine(userId)
    fun measurements(inspectionId: String) = db.measurements().observeForInspection(inspectionId)

    /** «Alle ubesvarte er OK» (som dobbel hake i Norik). Endrer ikke punkter som allerede er besvart. */
    suspend fun setUnansweredOk(list: List<InspectionResultEntity>): Int {
        val open = list.filter { it.result == null }
        if (open.isEmpty()) return 0
        writer.write { now -> open.forEach { results.save(it.copy(result = ResultValue.OK), now) } }
        return open.size
    }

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

    /**
     * Oppretter avvik/anbefaling/observasjon fra et sjekkpunkt, med standardtekst fra malen.
     * Et avvik setter punktet til «Avvik»; anbefaling/observasjon endrer ikke svaret.
     */
    suspend fun createDeviationFrom(result: InspectionResultEntity, kind: String = "avvik"): String {
        val inspection = db.inspections().byId(result.inspectionId) ?: error("Kontrollen finnes ikke")
        val item = result.checklistItemId?.let { db.templateItems().byId(it) }
        val deviationId = newId()
        writer.write { now ->
            if (kind == "avvik") results.save(result.copy(result = ResultValue.AVVIK), now)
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
                    kind = kind,
                    severity = if (kind == "avvik") item?.defaultSeverity else null,
                    responsibleProfileId = null,
                    createdBy = user.userId,
                    createdAt = now,
                ),
                now,
            )
        }
        return deviationId
    }
}

// =============================================================================== avvik

class DeviationRepository(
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
    suspend fun createStandalone(installationId: String, inspectionId: String? = null, kind: String = "avvik"): String {
        val orgId = user.requireOrgId()
        val id = newId()
        val title = when (kind) { "anbefaling" -> "Ny anbefaling"; "observasjon" -> "Ny observasjon"; else -> "Nytt avvik" }
        writer.write { now ->
            deviations.save(
                DeviationEntity(id = id, orgId = orgId, installationId = installationId, inspectionId = inspectionId, kind = kind,
                    title = title, createdBy = user.userId, createdAt = now),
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
    suspend fun registerAction(deviation: DeviationEntity, comment: String, newStatus: String?, photos: List<String>) {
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

class AttachmentRepository(
    private val db: AppDatabase,
    private val writer: LocalWriter,
    private val user: CurrentUser,
    private val files: AttachmentFiles,
    private val images: ImageProcessor,
) {
    fun forInspection(inspectionId: String) = db.attachments().observeForInspection(inspectionId)
    fun forDeviation(deviationId: String) = db.attachments().observeForDeviation(deviationId)
    fun forDeviationActions(deviationId: String) = db.attachments().observeForDeviationActions(deviationId)

    fun newCaptureFile(): String = files.newCaptureFile()

    /**
     * Bilde fra kamera: komprimeres og lagres lokalt FØRST, deretter legges det i
     * opplastingskøen (fileState = LOCAL_PENDING). Metadata pushes når filen er oppe.
     */
    fun coversForBuilding(buildingId: String) = db.attachments().observeCoversForBuilding(buildingId)
    fun forForm(formId: String) = db.attachments().observeForForm(formId)

    suspend fun addPhoto(owner: AttachmentOwner, captured: String, kind: String = "foto"): String {
        val orgId = user.requireOrgId()
        val id = newId()
        val target = files.fileFor(id)
        val info = withContext(IoDispatcher) {
            images.compress(captured, target).also { deleteFile(captured) }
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
                    localPath = target,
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

class FormRepository(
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
                    formId = formId, formRowId = rowId, kind = "avvik", severity = null, createdBy = user.userId,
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


// =============================================================================== målinger

class MeasurementRepository(
    private val db: AppDatabase,
    private val writer: LocalWriter,
) {
    fun measurement(id: String) = db.measurements().observe(id)

    /** Ny eller endret måling. Returnerer id. */
    suspend fun save(m: InspectionMeasurementEntity): String {
        val sort = if (db.measurements().byId(m.id) == null) db.measurements().maxSort(m.inspectionId) + 10 else m.sortOrder
        writer.write { now -> measurements.save(m.copy(sortOrder = sort, createdAt = m.createdAt ?: now), now) }
        return m.id
    }

    fun new(inspection: InspectionEntity, resultId: String?) =
        InspectionMeasurementEntity(id = newId(), orgId = inspection.orgId, inspectionId = inspection.id, inspectionResultId = resultId)

    suspend fun delete(m: InspectionMeasurementEntity) = writer.write { now -> measurements.save(m.copy(deletedAt = now), now) }

    /** «Importer fra sjekkpunkt»: kopier målingene fra et annet punkt (uten verdier). */
    suspend fun copyFrom(fromResultId: String, toResultId: String, inspection: InspectionEntity): Int {
        val source = db.measurements().observeForInspection(inspection.id).first().filter { it.inspectionResultId == fromResultId }
        source.forEach { save(it.copy(id = newId(), inspectionResultId = toResultId, result = null, createdAt = null, updatedAt = null,
            dirty = false, localVersion = 0, syncError = null)) }
        return source.size
    }
}

// =============================================================================== ordre (utbedring)

class WorkOrderRepository(
    private val db: AppDatabase,
    private val writer: LocalWriter,
    private val user: CurrentUser,
) {
    fun mine(userId: String) = db.workOrders().observeMine(userId)
    fun order(id: String) = db.workOrders().observe(id)
    fun deviations(orderId: String) = db.deviations().observeForOrder(orderId)
    fun myOpenDeviations(userId: String) = db.deviations().observeMyOpen(userId)

    /**
     * Lukk ordren med kommentar. Med [closeDeviations] lukkes også avvik som fortsatt er åpne,
     * med en utbedringslinje (kommentaren) på hvert avvik.
     */
    suspend fun close(order: WorkOrderEntity, comment: String, closeDeviations: Boolean) {
        val userId = user.requireUserId()
        val open = db.deviations().forOrder(order.id).filter { it.status != DeviationStatus.LUKKET }
        writer.write { now ->
            if (closeDeviations) {
                for (d in open) {
                    deviationActions.save(
                        DeviationActionEntity(
                            id = newId(), orgId = d.orgId, deviationId = d.id, performedBy = userId, performedAt = now,
                            comment = comment.ifBlank { "Lukket med ordre ${order.label}" }, newStatus = DeviationStatus.LUKKET, createdAt = now,
                        ),
                        now,
                    )
                    val current = deviations.entity(d.id) ?: d
                    deviations.save(current.copy(status = DeviationStatus.LUKKET, closedAt = now, closedBy = userId), now)
                }
            }
            val current = workOrders.entity(order.id) ?: order
            workOrders.save(current.copy(status = "lukket", closingComment = comment.ifBlank { null }, closedAt = now, closedBy = userId), now)
        }
    }

    suspend fun reopen(order: WorkOrderEntity) = writer.write { now ->
        val current = workOrders.entity(order.id) ?: order
        workOrders.save(current.copy(status = "apen", closedAt = null, closedBy = null), now)
    }
}
