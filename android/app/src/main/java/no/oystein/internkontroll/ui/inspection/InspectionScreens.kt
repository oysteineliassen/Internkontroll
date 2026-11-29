package no.oystein.internkontroll.ui.inspection

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import no.oystein.internkontroll.data.local.AttachmentEntity
import no.oystein.internkontroll.data.local.ChecklistTemplateEntity
import no.oystein.internkontroll.data.local.DeviationEntity
import no.oystein.internkontroll.data.local.DeviationStatus
import no.oystein.internkontroll.data.local.Discipline
import no.oystein.internkontroll.data.local.InspectionEntity
import no.oystein.internkontroll.data.local.InspectionResultEntity
import no.oystein.internkontroll.data.local.InspectionStatus
import no.oystein.internkontroll.data.local.ResultValue
import no.oystein.internkontroll.data.local.DeviationCategory
import no.oystein.internkontroll.data.local.category
import no.oystein.internkontroll.data.local.plannedLabel
import no.oystein.internkontroll.data.local.controlNumber
import no.oystein.internkontroll.data.repo.AttachmentOwner
import no.oystein.internkontroll.data.repo.AttachmentRepository
import no.oystein.internkontroll.data.repo.DeviationRepository
import no.oystein.internkontroll.data.repo.InspectionRepository
import no.oystein.internkontroll.data.repo.MasterDataRepository
import no.oystein.internkontroll.ui.components.AppScaffold
import no.oystein.internkontroll.ui.components.BaseViewModel
import no.oystein.internkontroll.ui.components.CenteredText
import no.oystein.internkontroll.ui.components.EmptyText
import no.oystein.internkontroll.ui.components.PhotoStrip
import no.oystein.internkontroll.ui.components.SectionTitle
import no.oystein.internkontroll.ui.components.SyncAction
import no.oystein.internkontroll.ui.components.formatDate
import no.oystein.internkontroll.ui.components.formatDateTime
import no.oystein.internkontroll.ui.components.rememberPhotoCapture
import no.oystein.internkontroll.ui.theme.AvvikColor
import no.oystein.internkontroll.ui.theme.IaColor
import no.oystein.internkontroll.ui.theme.OkColor
import java.io.File
import javax.inject.Inject

// =============================================================================== Anleggsdetalj

@HiltViewModel
class InstallationDetailViewModel @Inject constructor(
    handle: SavedStateHandle,
    master: MasterDataRepository,
    private val inspections: InspectionRepository,
    private val deviations: DeviationRepository,
) : BaseViewModel() {
    val id: String = checkNotNull(handle["id"])
    val installation = master.installation(id).state(null)
    val openDeviations = deviations.openForInstallation(id).state(emptyList())
    val inspectionList = inspections.forInstallation(id).state(emptyList())
    val schedule = master.scheduleTasks(id).state(emptyList())

    val templateChoices = MutableStateFlow<List<ChecklistTemplateEntity>?>(null)
    val navigateTo = MutableStateFlow<String?>(null) // "inspection/<id>" eller "deviation/<id>"

    fun startInspection() = launchSafe {
        val inst = installation.value ?: return@launchSafe
        val templates = inspections.templatesFor(inst.discipline)
        when (templates.size) {
            0 -> message.value = "Ingen sjekklistemal for ${Discipline.label(inst.discipline)}. Synkroniser, eller be admin opprette en."
            1 -> startWith(templates.single())
            else -> templateChoices.value = templates
        }
    }

    fun startWith(template: ChecklistTemplateEntity) = launchSafe {
        templateChoices.value = null
        navigateTo.value = "inspection/" + inspections.start(id, template.id)
    }

    fun newDeviation() = launchSafe {
        navigateTo.value = "deviation/" + deviations.createStandalone(id)
    }
}

@Composable
fun InstallationDetailScreen(
    onBack: () -> Unit,
    onEdit: (String) -> Unit,
    onNavigate: (String) -> Unit,
    onSync: () -> Unit,
    vm: InstallationDetailViewModel = hiltViewModel(),
) {
    val inst by vm.installation.collectAsState()
    val deviations by vm.openDeviations.collectAsState()
    val inspections by vm.inspectionList.collectAsState()
    val schedule by vm.schedule.collectAsState()
    val choices by vm.templateChoices.collectAsState()
    val nav by vm.navigateTo.collectAsState()
    LaunchedEffect(nav) { nav?.let { vm.navigateTo.value = null; onNavigate(it) } }

    AppScaffold(
        title = inst?.name ?: "Anlegg",
        onBack = onBack,
        message = vm.message,
        actions = {
            SyncAction(onSync)
            IconButton(onClick = { onEdit(vm.id) }) { Icon(Icons.Default.Edit, "Rediger anlegg") }
        },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            item {
                inst?.let { i ->
                    Text(Discipline.label(i.discipline), style = MaterialTheme.typography.labelLarge)
                    listOfNotNull(
                        listOfNotNull(i.manufacturer, i.model).joinToString(" ").ifBlank { null },
                        i.serialNo?.let { "S/N: $it" }, i.location, i.description,
                    ).forEach { Text(it, style = MaterialTheme.typography.bodyMedium) }
                }
                Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = vm::startInspection, modifier = Modifier.weight(1f)) { Text("Start ny kontroll") }
                    OutlinedButton(onClick = vm::newDeviation, modifier = Modifier.weight(1f)) { Text("Registrer avvik") }
                }
                SectionTitle("Åpne avvik (${deviations.size})")
                if (deviations.isEmpty()) EmptyText("Ingen åpne avvik")
            }
            items(deviations, key = { it.id }) { d -> DeviationRow(d) { onNavigate("deviation/${d.id}") } }
            item {
                if (schedule.isNotEmpty()) {
                    SectionTitle("Årshjul")
                    schedule.forEach { t ->
                        ListItem(
                            headlineContent = { Text(t.title) },
                            supportingContent = { Text("Hver ${t.intervalMonths}. mnd · neste: ${t.nextDue?.let(::formatDate) ?: "–"}") },
                        )
                    }
                }
                SectionTitle("Kontroller")
                if (inspections.isEmpty()) EmptyText("Ingen kontroller utført")
            }
            items(inspections, key = { it.id }) { insp ->
                ListItem(
                    headlineContent = { Text("${insp.controlNumber} ${insp.title ?: "Kontroll"}") },
                    overlineContent = { Text("Id ${insp.number ?: "ny"}") },
                    supportingContent = {
                        Text(when (insp.status) {
                            InspectionStatus.FULLFORT -> "Fullført ${formatDateTime(insp.completedAt)}"
                            InspectionStatus.PLANLAGT -> "Planlagt ${insp.plannedLabel} – ikke startet"
                            else -> "Pågår – startet ${formatDateTime(insp.startedAt)}"
                        })
                    },
                    modifier = Modifier.clickable { onNavigate("inspection/${insp.id}") },
                )
                HorizontalDivider()
            }
        }
    }

    choices?.let { list ->
        AlertDialog(
            onDismissRequest = { vm.templateChoices.value = null },
            title = { Text("Velg sjekkliste") },
            text = {
                Column {
                    list.forEach { t ->
                        TextButton(onClick = { vm.startWith(t) }, modifier = Modifier.fillMaxWidth()) { Text(t.name) }
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { vm.templateChoices.value = null }) { Text("Avbryt") } },
        )
    }
}

@Composable
fun DeviationRow(d: DeviationEntity, onClick: () -> Unit) {
    ListItem(
        overlineContent = { Text("${d.number?.let { "#$it" } ?: "Ny"} · ${DeviationStatus.label(d.status)} · ${d.category.label}") },
        headlineContent = { Text(d.title) },
        supportingContent = { d.dueDate?.let { Text("Frist: ${formatDate(it)}") } },
        leadingContent = {
            Icon(Icons.Default.Warning, null, tint = when (d.category) {
                DeviationCategory.HASTER -> AvvikColor
                DeviationCategory.MA_UTBEDRES -> MaterialTheme.colorScheme.tertiary
                DeviationCategory.OBSERVASJON, DeviationCategory.ANBEFALING -> MaterialTheme.colorScheme.primary
                else -> IaColor
            })
        },
        modifier = Modifier.clickable(onClick = onClick),
    )
    HorizontalDivider()
}

// =============================================================================== Kontroll

@HiltViewModel
class InspectionViewModel @Inject constructor(
    handle: SavedStateHandle,
    private val repo: InspectionRepository,
    private val attachmentRepo: AttachmentRepository,
    private val formRepo: no.oystein.internkontroll.data.repo.FormRepository,
    private val db: no.oystein.internkontroll.data.local.AppDatabase,
) : BaseViewModel() {
    val id: String = checkNotNull(handle["id"])
    val forms = formRepo.forInspection(id).state(emptyList())
    val formTemplates = MutableStateFlow<List<no.oystein.internkontroll.data.local.FormTemplateEntity>?>(null)

    fun showAddForm() = launchSafe {
        val insp = inspection.value ?: return@launchSafe
        val discipline = db.installations().byId(insp.installationId)?.discipline.orEmpty()
        formTemplates.value = formRepo.templatesFor(discipline)
    }

    fun addForm(t: no.oystein.internkontroll.data.local.FormTemplateEntity) = launchSafe {
        formTemplates.value = null
        val insp = inspection.value ?: return@launchSafe
        navigateTo.value = "form/" + formRepo.add(insp, t)
    }

    fun copyPreviousForms() = launchSafe {
        formTemplates.value = null
        val insp = inspection.value ?: return@launchSafe
        message.value = if (formRepo.copyPrevious(insp)) "Vedlegg kopiert fra forrige kontroll" else "Fant ingen tidligere kontroll med vedlegg"
    }
    val inspection = repo.inspection(id).state(null)
    val results = repo.results(id).state(emptyList())
    val photosByResult = attachmentRepo.forInspection(id)
        .map { list -> list.groupBy { it.inspectionResultId.orEmpty() } }.state(emptyMap())
    val deviationsByResult = repo.deviations(id)
        .map { list -> list.filter { it.inspectionResultId != null }.groupBy { it.inspectionResultId!! } }.state(emptyMap())
    val navigateTo = MutableStateFlow<String?>(null)

    fun newCaptureFile(): File = attachmentRepo.newCaptureFile()

    fun setResult(r: InspectionResultEntity, value: String?) = launchSafe {
        repo.saveResult(r.copy(result = if (r.result == value) null else value))
    }

    fun saveText(r: InspectionResultEntity, comment: String?, measured: String?) = launchSafe {
        val updated = if (r.measurementType == "number") {
            r.copy(comment = comment, measuredValue = measured?.replace(',', '.')?.toDoubleOrNull())
        } else {
            r.copy(comment = comment, measuredText = measured)
        }
        if (updated != r) repo.saveResult(updated)
    }

    fun addPhoto(resultId: String, file: File) = launchSafe {
        attachmentRepo.addPhoto(AttachmentOwner.InspectionResult(resultId), file)
    }

    fun deletePhoto(a: AttachmentEntity) = launchSafe { attachmentRepo.delete(a) }

    fun createDeviation(r: InspectionResultEntity) = launchSafe {
        navigateTo.value = "deviation/" + repo.createDeviationFrom(r)
    }

    fun complete(summary: String?) = launchSafe {
        inspection.value?.let { repo.complete(it, summary); message.value = "Kontrollen er fullført" }
    }

    fun reopen() = launchSafe { inspection.value?.let { repo.reopen(it) } }

    fun startPlanned() = launchSafe { inspection.value?.let { repo.startPlanned(it); message.value = "Kontrollen er startet" } }
}

@Composable
fun InspectionScreen(
    onBack: () -> Unit,
    onNavigate: (String) -> Unit,
    onSync: () -> Unit,
    vm: InspectionViewModel = hiltViewModel(),
) {
    val inspection by vm.inspection.collectAsState()
    val results by vm.results.collectAsState()
    val photos by vm.photosByResult.collectAsState()
    val deviations by vm.deviationsByResult.collectAsState()
    val nav by vm.navigateTo.collectAsState()
    val forms by vm.forms.collectAsState()
    val formTemplates by vm.formTemplates.collectAsState()
    var completing by remember { mutableStateOf(false) }
    LaunchedEffect(nav) { nav?.let { vm.navigateTo.value = null; onNavigate(it) } }

    val capture = rememberPhotoCapture(vm::newCaptureFile) { resultId, file -> vm.addPhoto(resultId, file) }
    val planned = inspection?.status == InspectionStatus.PLANLAGT
    val locked = inspection?.status == InspectionStatus.FULLFORT || planned
    val answered = results.count { it.result != null }

    AppScaffold(
        title = inspection?.title ?: "Kontroll",
        onBack = onBack,
        message = vm.message,
        actions = { SyncAction(onSync) },
        bottomBar = {
            Surface(tonalElevation = 3.dp) {
                Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("$answered av ${results.size} besvart", style = MaterialTheme.typography.labelLarge)
                        LinearProgressIndicator(
                            progress = { if (results.isEmpty()) 0f else answered.toFloat() / results.size },
                            modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    when {
                        planned -> Button(onClick = vm::startPlanned) { Text("Start kontroll") }
                        locked -> OutlinedButton(onClick = vm::reopen) { Text("Gjenåpne") }
                        else -> Button(onClick = { completing = true }, enabled = inspection != null) { Text("Fullfør") }
                    }
                }
            }
        },
    ) { padding ->
        if (inspection == null) {
            CenteredText("Laster …", padding)
            return@AppScaffold
        }
        LazyColumn(Modifier.padding(padding).padding(horizontal = 12.dp)) {
            if (planned) {
                item {
                    Card(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
                        Column(Modifier.padding(12.dp)) {
                            Text("Planlagt kontroll ${inspection?.controlNumber ?: ""}", style = MaterialTheme.typography.titleMedium)
                            Text("Planlagt: ${inspection?.plannedLabel}")
                            inspection?.comment?.let { Text("Beskjed: $it") }
                            Text("Trykk «Start kontroll» for å begynne.", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            } else if (locked) {
                item {
                    Text("Fullført ${formatDateTime(inspection?.completedAt)}. Gjenåpne for å endre.",
                        style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 8.dp))
                    inspection?.summary?.let { Text("Oppsummering: $it") }
                }
            }
            // Vedlegg (skjema/tabell/sjekkliste)
            item(key = "forms-header") {
                Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Vedlegg", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary, modifier = Modifier.weight(1f))
                    if (!locked) TextButton(onClick = vm::showAddForm) { Text("Legg til") }
                }
                if (forms.isEmpty()) Text("Ingen vedlegg", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            items(forms, key = { "form-${it.id}" }) { f ->
                val def = no.oystein.internkontroll.data.forms.Forms.definition(f.kind, f.definition)
                ListItem(
                    headlineContent = { Text(f.title) },
                    supportingContent = { Text("${no.oystein.internkontroll.data.forms.Forms.kindLabel(f.kind)} · ${no.oystein.internkontroll.data.forms.Forms.summary(f.kind, def, f.data)}") },
                    modifier = Modifier.clickable { onNavigate("form/${f.id}") },
                )
                HorizontalDivider()
            }
            item(key = "results-header") { SectionTitle("Sjekkliste") }
            var lastSection: String? = null
            results.forEach { r ->
                if (r.section != null && r.section != lastSection) {
                    val section = r.section
                    item(key = "section-$section-${r.id}") { SectionTitle(section) }
                }
                lastSection = r.section
                item(key = r.id) {
                    ResultCard(
                        r = r,
                        locked = locked,
                        photos = photos[r.id].orEmpty(),
                        deviations = deviations[r.id].orEmpty(),
                        onResult = { vm.setResult(r, it) },
                        onText = { c, m -> vm.saveText(r, c, m) },
                        onPhoto = { capture(r.id) },
                        onDeletePhoto = vm::deletePhoto,
                        onCreateDeviation = { vm.createDeviation(r) },
                        onOpenDeviation = { onNavigate("deviation/$it") },
                    )
                }
            }
            item { Spacer(Modifier.padding(32.dp)) }
        }
    }

    formTemplates?.let { list ->
        AlertDialog(
            onDismissRequest = { vm.formTemplates.value = null },
            title = { Text("Legg til vedlegg") },
            text = {
                LazyColumn {
                    item { TextButton(onClick = vm::copyPreviousForms, modifier = Modifier.fillMaxWidth()) { Text("Kopier fra forrige kontroll") } }
                    items(list, key = { it.id }) { t ->
                        TextButton(onClick = { vm.addForm(t) }, modifier = Modifier.fillMaxWidth()) {
                            Text("${t.name} · ${no.oystein.internkontroll.data.forms.Forms.kindLabel(t.kind)}")
                        }
                    }
                    if (list.isEmpty()) item { Text("Ingen vedleggsmaler for faget. Synkroniser, eller be admin opprette en.") }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { vm.formTemplates.value = null }) { Text("Avbryt") } },
        )
    }

    if (completing) {
        var summary by remember { mutableStateOf(inspection?.summary.orEmpty()) }
        val unanswered = results.size - answered
        AlertDialog(
            onDismissRequest = { completing = false },
            title = { Text("Fullføre kontrollen?") },
            text = {
                Column {
                    if (unanswered > 0) Text("$unanswered punkt(er) er ikke besvart.", color = MaterialTheme.colorScheme.error)
                    OutlinedTextField(summary, { summary = it }, label = { Text("Oppsummering (valgfritt)") },
                        modifier = Modifier.fillMaxWidth().padding(top = 8.dp))
                }
            },
            confirmButton = {
                TextButton(onClick = { vm.complete(summary.ifBlank { null }); completing = false }) { Text("Fullfør") }
            },
            dismissButton = { TextButton(onClick = { completing = false }) { Text("Avbryt") } },
        )
    }
}

private fun isOutsideLimits(r: InspectionResultEntity): Boolean {
    val v = r.measuredValue ?: return false
    return (r.limitMin != null && v < r.limitMin) || (r.limitMax != null && v > r.limitMax)
}

private fun limitText(r: InspectionResultEntity): String? {
    val unit = r.measurementUnit.orEmpty()
    return when {
        r.limitMin != null && r.limitMax != null -> "Grense: ${r.limitMin}–${r.limitMax} $unit"
        r.limitMin != null -> "Grense: ≥ ${r.limitMin} $unit"
        r.limitMax != null -> "Grense: ≤ ${r.limitMax} $unit"
        else -> null
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ResultCard(
    r: InspectionResultEntity,
    locked: Boolean,
    photos: List<AttachmentEntity>,
    deviations: List<DeviationEntity>,
    onResult: (String?) -> Unit,
    onText: (comment: String?, measured: String?) -> Unit,
    onPhoto: () -> Unit,
    onDeletePhoto: (AttachmentEntity) -> Unit,
    onCreateDeviation: () -> Unit,
    onOpenDeviation: (String) -> Unit,
) {
    // Lokal tekststate, lagres til Room med kort forsinkelse (ikke for hvert tastetrykk).
    var comment by remember(r.id) { mutableStateOf(r.comment.orEmpty()) }
    var measured by remember(r.id) {
        mutableStateOf(if (r.measurementType == "number") r.measuredValue?.toString().orEmpty() else r.measuredText.orEmpty())
    }
    LaunchedEffect(comment, measured) {
        delay(700)
        onText(comment.ifBlank { null }, measured.ifBlank { null })
    }

    val border = when (r.result) {
        ResultValue.OK -> OkColor
        ResultValue.AVVIK -> AvvikColor
        ResultValue.IA -> IaColor
        else -> Color.Transparent
    }
    Card(
        modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
        border = if (r.result != null) androidx.compose.foundation.BorderStroke(2.dp, border) else null,
        colors = CardDefaults.cardColors(),
    ) {
        Column(Modifier.padding(12.dp)) {
            Text(r.itemText, style = MaterialTheme.typography.bodyLarge)
            r.regulationRef?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }

            val options = listOf(ResultValue.OK to "OK", ResultValue.AVVIK to "Avvik", ResultValue.IA to "IA")
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                options.forEachIndexed { index, (value, label) ->
                    SegmentedButton(
                        selected = r.result == value,
                        onClick = { onResult(value) },
                        enabled = !locked,
                        shape = SegmentedButtonDefaults.itemShape(index, options.size),
                    ) { Text(label) }
                }
            }

            if (r.measurementType != "none") {
                val outside = isOutsideLimits(r)
                OutlinedTextField(
                    value = measured,
                    onValueChange = { measured = it },
                    enabled = !locked,
                    label = { Text("Måling" + (r.measurementUnit?.let { " ($it)" } ?: "")) },
                    singleLine = true,
                    isError = outside,
                    supportingText = {
                        val t = if (outside) "Utenfor grenseverdi – vurder avvik" else limitText(r)
                        t?.let { Text(it) }
                    },
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
                        keyboardType = if (r.measurementType == "number") KeyboardType.Decimal else KeyboardType.Text,
                    ),
                    modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                )
            }

            OutlinedTextField(
                value = comment, onValueChange = { comment = it }, enabled = !locked,
                label = { Text("Kommentar") }, modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
            )

            PhotoStrip(photos, onTakePhoto = if (locked) null else onPhoto, onDelete = if (locked) null else onDeletePhoto)

            deviations.forEach { d ->
                TextButton(onClick = { onOpenDeviation(d.id) }) {
                    Text("Avvik ${d.number?.let { "#$it" } ?: "(ny)"}: ${d.title} – ${DeviationStatus.label(d.status)}")
                }
            }
            if (!locked && (r.result == ResultValue.AVVIK || isOutsideLimits(r)) && deviations.isEmpty()) {
                Button(onClick = onCreateDeviation, modifier = Modifier.padding(top = 4.dp)) { Text("Opprett avvik") }
            }
        }
    }
}
