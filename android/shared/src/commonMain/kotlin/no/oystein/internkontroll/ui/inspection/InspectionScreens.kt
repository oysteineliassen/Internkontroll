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
import org.koin.compose.viewmodel.koinViewModel
import no.oystein.internkontroll.ui.NavArgs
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

// =============================================================================== Anleggsdetalj

class InstallationDetailViewModel(
    handle: NavArgs,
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
    vm: InstallationDetailViewModel = koinViewModel(),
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

