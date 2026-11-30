package no.oystein.internkontroll.ui.inspection

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Replay
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material.icons.filled.ThumbUp
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.TabRowDefaults
import androidx.compose.material3.TabRowDefaults.tabIndicatorOffset
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import no.oystein.internkontroll.data.local.AppDatabase
import no.oystein.internkontroll.data.local.DeviationEntity
import no.oystein.internkontroll.data.local.Discipline
import no.oystein.internkontroll.data.local.FormTemplateEntity
import no.oystein.internkontroll.data.local.InspectionCard
import no.oystein.internkontroll.data.local.InspectionResultEntity
import no.oystein.internkontroll.data.local.InspectionStatus
import no.oystein.internkontroll.data.local.ResultValue
import no.oystein.internkontroll.data.local.category
import no.oystein.internkontroll.data.local.controlNumber
import no.oystein.internkontroll.data.local.plannedLabel
import no.oystein.internkontroll.data.repo.AttachmentRepository
import no.oystein.internkontroll.data.repo.DeviationRepository
import no.oystein.internkontroll.data.repo.FormRepository
import no.oystein.internkontroll.data.repo.InspectionRepository
import no.oystein.internkontroll.platform.fileExists
import no.oystein.internkontroll.ui.NavArgs
import no.oystein.internkontroll.ui.components.ActionBottomBar
import no.oystein.internkontroll.ui.components.ActionMenuDialog
import no.oystein.internkontroll.ui.components.BaseViewModel
import no.oystein.internkontroll.ui.components.ConfirmDialog
import no.oystein.internkontroll.ui.components.CounterTile
import no.oystein.internkontroll.ui.components.DarkTopBar
import no.oystein.internkontroll.ui.components.MenuAction
import no.oystein.internkontroll.ui.components.ResultCircle
import no.oystein.internkontroll.ui.components.formatDateTime
import no.oystein.internkontroll.ui.theme.AnbefalingColor
import no.oystein.internkontroll.ui.theme.AvvikColor
import no.oystein.internkontroll.ui.theme.HeaderColor
import no.oystein.internkontroll.ui.theme.MalingColor
import no.oystein.internkontroll.ui.theme.ObservasjonColor
import no.oystein.internkontroll.ui.theme.OnHeaderColor
import no.oystein.internkontroll.ui.theme.OnHeaderDim
import org.koin.compose.viewmodel.koinViewModel

// =============================================================================== ViewModel

class InspectionViewModel(
    handle: NavArgs,
    private val repo: InspectionRepository,
    private val deviationRepo: DeviationRepository,
    private val formRepo: FormRepository,
    attachmentRepo: AttachmentRepository,
    private val db: AppDatabase,
) : BaseViewModel() {
    val id: String = checkNotNull(handle["id"])
    val card = repo.card(id).state(null)
    val results = repo.results(id).state(emptyList())
    val deviations = repo.deviations(id).state(emptyList())
    val measurements = repo.measurements(id).state(emptyList())
    val forms = formRepo.forInspection(id).state(emptyList())
    val photoCount = attachmentRepo.forInspection(id).map { l -> l.groupingBy { it.inspectionResultId.orEmpty() }.eachCount() }.state(emptyMap())
    val formTemplates = MutableStateFlow<List<FormTemplateEntity>?>(null)
    val navigateTo = MutableStateFlow<String?>(null)

    private val inspection get() = card.value?.inspection

    /** Trykk på sirkelen: ubesvart/annet → OK, OK → ubesvart. */
    fun toggleOk(r: InspectionResultEntity) = launchSafe {
        repo.saveResult(r.copy(result = if (r.result == ResultValue.OK) null else ResultValue.OK))
    }

    fun setUnansweredOk(list: List<InspectionResultEntity>) = launchSafe {
        val n = repo.setUnansweredOk(list)
        message.value = if (n == 0) "Ingen ubesvarte punkter" else "$n punkt(er) satt til OK"
    }

    fun newDeviation(kind: String) = launchSafe {
        val i = inspection ?: return@launchSafe
        navigateTo.value = "deviation/" + deviationRepo.createStandalone(i.installationId, i.id, kind)
    }

    fun showAddForm() = launchSafe {
        val i = inspection ?: return@launchSafe
        val discipline = db.installations().byId(i.installationId)?.discipline.orEmpty()
        formTemplates.value = formRepo.templatesFor(discipline)
    }

    fun addForm(t: FormTemplateEntity) = launchSafe {
        formTemplates.value = null
        val i = inspection ?: return@launchSafe
        navigateTo.value = "form/" + formRepo.add(i, t)
    }

    fun copyPreviousForms() = launchSafe {
        formTemplates.value = null
        val i = inspection ?: return@launchSafe
        message.value = if (formRepo.copyPrevious(i)) "Vedlegg kopiert fra forrige kontroll" else "Fant ingen tidligere kontroll med vedlegg"
    }

    fun complete(summary: String?) = launchSafe {
        inspection?.let { repo.complete(it, summary); message.value = "Kontrollen er fullført" }
    }

    fun reopen() = launchSafe { inspection?.let { repo.reopen(it) } }

    fun startPlanned() = launchSafe { inspection?.let { repo.startPlanned(it); message.value = "Kontrollen er startet" } }
}

// =============================================================================== Skjerm

private const val NO_GROUP = "Ingen gruppe"

@Composable
fun InspectionScreen(
    onBack: () -> Unit,
    onNavigate: (String) -> Unit,
    onSync: () -> Unit,
    vm: InspectionViewModel = koinViewModel(),
) {
    val card by vm.card.collectAsState()
    val results by vm.results.collectAsState()
    val deviations by vm.deviations.collectAsState()
    val measurements by vm.measurements.collectAsState()
    val forms by vm.forms.collectAsState()
    val photoCount by vm.photoCount.collectAsState()
    val formTemplates by vm.formTemplates.collectAsState()
    val nav by vm.navigateTo.collectAsState()
    LaunchedEffect(nav) { nav?.let { vm.navigateTo.value = null; onNavigate(it) } }
    val snackbar = remember { SnackbarHostState() }
    val msg by vm.message.collectAsState()
    LaunchedEffect(msg) { msg?.let { snackbar.showSnackbar(it); vm.message.value = null } }

    var tab by rememberSaveable { mutableStateOf(0) }
    var menu by remember { mutableStateOf(false) }
    var completing by remember { mutableStateOf(false) }
    var confirmAllOk by remember { mutableStateOf<List<InspectionResultEntity>?>(null) }
    var searching by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var showKind by remember { mutableStateOf<String?>(null) }

    val inspection = card?.inspection
    val planned = inspection?.status == InspectionStatus.PLANLAGT
    val completed = inspection?.status == InspectionStatus.FULLFORT
    val locked = planned || completed
    val answered = results.count { it.result != null }
    val devByResult = deviations.filter { it.inspectionResultId != null && it.kind == "avvik" }.groupingBy { it.inspectionResultId!! }.eachCount()
    val measByResult = measurements.filter { it.inspectionResultId != null }.groupingBy { it.inspectionResultId!! }.eachCount()

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            Column {
                DarkTopBar(
                    title = inspection?.title ?: card?.discipline?.let { Discipline.label(it) } ?: "Kontroll",
                    onBack = onBack,
                    actions = { IconButton(onClick = { onNavigate("inspection_info/${vm.id}") }) { Icon(Icons.Default.Info, "Detaljer") } },
                )
                card?.let { PlaceHeader(it) { onNavigate("inspection_info/${vm.id}") } }
                TabRow(
                    selectedTabIndex = tab, containerColor = HeaderColor, contentColor = OnHeaderColor,
                    indicator = { pos -> TabRowDefaults.SecondaryIndicator(Modifier.tabIndicatorOffset(pos[tab]), color = OnHeaderColor) },
                ) {
                    Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text("Sjekkliste") }, unselectedContentColor = OnHeaderDim)
                    Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text("Vedlegg ${forms.size}") }, unselectedContentColor = OnHeaderDim)
                    Tab(selected = tab == 2, onClick = { tab = 2 }, text = { Text("Målinger ${measurements.size}") }, unselectedContentColor = OnHeaderDim)
                }
                if (searching) {
                    OutlinedTextField(
                        value = query, onValueChange = { query = it }, singleLine = true, placeholder = { Text("Søk i sjekkpunkter") },
                        leadingIcon = { Icon(Icons.Default.Search, null) },
                        trailingIcon = { IconButton(onClick = { query = ""; searching = false }) { Icon(Icons.Default.Close, "Lukk søk") } },
                        modifier = Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
        },
        bottomBar = {
            ActionBottomBar(
                onMenu = { menu = true },
                left = {
                    IconButton(onClick = { confirmAllOk = results }, enabled = !locked) { Icon(Icons.Default.DoneAll, "Alle ubesvarte OK") }
                },
                right = { IconButton(onClick = { searching = !searching; tab = 0 }) { Icon(Icons.Default.Search, "Søk") } },
            )
        },
    ) { padding ->
        if (card == null) {
            Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.Center) { Text("Laster …") }
            return@Scaffold
        }
        Column(Modifier.padding(padding).fillMaxSize()) {
            when (tab) {
                0 -> ChecklistTab(
                    results = results.filter { query.isBlank() || it.itemText.contains(query.trim(), ignoreCase = true) },
                    allResults = results, answered = answered, locked = locked, planned = planned, completed = completed,
                    card = card!!, deviations = deviations, measurementCount = measurements.size,
                    devByResult = devByResult, measByResult = measByResult, photoCount = photoCount,
                    onToggle = vm::toggleOk, onGroupOk = { confirmAllOk = it },
                    onOpen = { onNavigate("checkpoint/${it.id}") },
                    onStart = vm::startPlanned, onReopen = vm::reopen,
                    onCounter = { kind -> if (kind == "maling") tab = 2 else showKind = kind },
                )
                1 -> FormsTab(forms, locked, onOpen = { onNavigate("form/$it") }, onAdd = vm::showAddForm)
                else -> MeasurementsTab(measurements, results, locked,
                    onOpen = { onNavigate("measurement?id=$it&inspectionId=${vm.id}") },
                    onAdd = { onNavigate("measurement?inspectionId=${vm.id}") })
            }
        }
    }

    if (menu) {
        ActionMenuDialog(
            listOfNotNull(
                when {
                    planned -> MenuAction("Start kontroll", Icons.Default.PlayArrow, onClick = vm::startPlanned)
                    completed -> MenuAction("Gjenåpne kontrollen", Icons.Default.Replay, onClick = vm::reopen)
                    else -> MenuAction("Fullfør kontrollen", Icons.Default.CheckCircle, onClick = { completing = true })
                },
                MenuAction("Nytt avvik", Icons.Default.ErrorOutline, AvvikColor, enabled = !locked, dividerBefore = true) { vm.newDeviation("avvik") },
                MenuAction("Ny anbefaling", Icons.Default.ThumbUp, AnbefalingColor, enabled = !locked) { vm.newDeviation("anbefaling") },
                MenuAction("Ny observasjon", Icons.Default.Visibility, ObservasjonColor, enabled = !locked) { vm.newDeviation("observasjon") },
                MenuAction("Ny måling", Icons.Default.Speed, MalingColor, enabled = !locked) { onNavigate("measurement?inspectionId=${vm.id}") },
                MenuAction("Legg til vedlegg", Icons.Default.AttachFile, enabled = !locked, onClick = vm::showAddForm),
                MenuAction("Detaljer og forsidebilde", Icons.Default.PhotoCamera, dividerBefore = true) { onNavigate("inspection_info/${vm.id}") },
                MenuAction("Synkroniser", Icons.Default.Sync, onClick = onSync),
            ),
            onDismiss = { menu = false },
        )
    }

    confirmAllOk?.let { list ->
        val open = list.count { it.result == null }
        ConfirmDialog(
            "Sette ubesvarte til OK?",
            if (open == 0) "Alle punktene er allerede besvart." else "$open ubesvarte punkt(er) settes til OK. Punkter som er besvart endres ikke.",
            "Sett OK", onConfirm = { vm.setUnansweredOk(list) }, onDismiss = { confirmAllOk = null },
        )
    }

    showKind?.let { kind ->
        val list = deviations.filter { it.kind == kind }
        AlertDialog(
            onDismissRequest = { showKind = null },
            title = { Text(kindTitle(kind)) },
            text = {
                LazyColumn {
                    items(list, key = { it.id }) { d ->
                        ListItem(
                            headlineContent = { Text("${d.number?.let { "#$it " } ?: ""}${d.title}") },
                            supportingContent = { Text(d.category.label) },
                            modifier = Modifier.clickable { showKind = null; onNavigate("deviation/${d.id}") },
                        )
                    }
                    if (list.isEmpty()) item { Text("Ingen registrert") }
                }
            },
            confirmButton = { if (!locked) TextButton(onClick = { showKind = null; vm.newDeviation(kind) }) { Text("Ny") } },
            dismissButton = { TextButton(onClick = { showKind = null }) { Text("Lukk") } },
        )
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
            confirmButton = { TextButton(onClick = { vm.complete(summary.ifBlank { null }); completing = false }) { Text("Fullfør") } },
            dismissButton = { TextButton(onClick = { completing = false }) { Text("Avbryt") } },
        )
    }
}

fun kindTitle(kind: String) = when (kind) {
    "observasjon" -> "Observasjoner"
    "anbefaling" -> "Anbefalinger"
    else -> "Avvik"
}

/** Mørk stripe under topplinjen: forsidebilde, «Kunde / Bygg» og «Fag / Anlegg». */
@Composable
fun PlaceHeader(card: InspectionCard, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().background(HeaderColor).clickable(onClick = onClick).padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(44.dp).clip(CircleShape).background(Color(0xFF34495E)), contentAlignment = Alignment.Center) {
            if (fileExists(card.coverPath)) {
                AsyncImage(model = card.coverPath, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            }
        }
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text(listOfNotNull(card.customerName, card.buildingName).joinToString(" / "), color = OnHeaderColor,
                style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(listOfNotNull(card.discipline?.let { Discipline.label(it) }, card.installationName).joinToString(" / "),
                color = OnHeaderDim, style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Icon(Icons.Default.ChevronRight, "Detaljer", tint = OnHeaderDim)
    }
}

// =============================================================================== Sjekkliste

@Composable
private fun ChecklistTab(
    results: List<InspectionResultEntity>,
    allResults: List<InspectionResultEntity>,
    answered: Int,
    locked: Boolean,
    planned: Boolean,
    completed: Boolean,
    card: InspectionCard,
    deviations: List<DeviationEntity>,
    measurementCount: Int,
    devByResult: Map<String, Int>,
    measByResult: Map<String, Int>,
    photoCount: Map<String, Int>,
    onToggle: (InspectionResultEntity) -> Unit,
    onGroupOk: (List<InspectionResultEntity>) -> Unit,
    onOpen: (InspectionResultEntity) -> Unit,
    onStart: () -> Unit,
    onReopen: () -> Unit,
    onCounter: (String) -> Unit,
) {
    val collapsed = remember { mutableStateListOf<String>() }
    val groups = results.groupBy { it.section?.takeIf { s -> s.isNotBlank() } ?: NO_GROUP }
    LazyColumn(Modifier.fillMaxSize()) {
        if (planned) {
            item {
                Card(Modifier.fillMaxWidth().padding(12.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text("Planlagt kontroll ${card.inspection.controlNumber}", style = MaterialTheme.typography.titleMedium)
                        Text("Planlagt: ${card.inspection.plannedLabel}")
                        card.inspection.comment?.let { Text("Beskjed: $it") }
                        Button(onClick = onStart, modifier = Modifier.padding(top = 8.dp)) { Text("Start kontroll") }
                    }
                }
            }
        } else if (completed) {
            item {
                Card(Modifier.fillMaxWidth().padding(12.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text("Fullført ${formatDateTime(card.inspection.completedAt)}", style = MaterialTheme.typography.titleMedium)
                        card.inspection.summary?.let { Text("Oppsummering: $it") }
                        OutlinedButton(onClick = onReopen, modifier = Modifier.padding(top = 8.dp)) { Text("Gjenåpne for å endre") }
                    }
                }
            }
        }
        item {
            Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).padding(16.dp)) {
                Row(Modifier.fillMaxWidth()) {
                    Text("BESVART", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                    Text("$answered / ${allResults.size}", style = MaterialTheme.typography.labelMedium)
                }
                LinearProgressIndicator(
                    progress = { if (allResults.isEmpty()) 0f else answered.toFloat() / allResults.size },
                    modifier = Modifier.fillMaxWidth().padding(top = 6.dp).height(4.dp),
                    color = no.oystein.internkontroll.ui.theme.OkColor,
                )
                Row(Modifier.fillMaxWidth().padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    val count = { k: String -> deviations.count { it.kind == k } }
                    Counter(count("avvik"), "Avvik", Icons.Default.ErrorOutline, AvvikColor, Modifier.weight(1f)) { onCounter("avvik") }
                    Counter(count("observasjon"), "Observasjoner", Icons.Default.Visibility, ObservasjonColor, Modifier.weight(1f)) { onCounter("observasjon") }
                    Counter(count("anbefaling"), "Anbefalinger", Icons.Default.ThumbUp, AnbefalingColor, Modifier.weight(1f)) { onCounter("anbefaling") }
                    Counter(measurementCount, "Målinger", Icons.Default.Speed, MalingColor, Modifier.weight(1f)) { onCounter("maling") }
                }
            }
            HorizontalDivider()
        }
        if (allResults.isEmpty()) {
            item { Text("Kontrollen har ingen sjekkpunkter.", Modifier.padding(16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        groups.forEach { (section, list) ->
            item(key = "g-$section") {
                val groupAnswered = list.count { it.result != null }
                val groupDevs = list.sumOf { devByResult[it.id] ?: 0 }
                val groupResult = when {
                    list.any { it.result == ResultValue.AVVIK } -> ResultValue.AVVIK
                    list.isNotEmpty() && list.all { it.result != null } -> ResultValue.OK
                    else -> null
                }
                Row(
                    Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant)
                        .clickable { if (section in collapsed) collapsed.remove(section) else collapsed.add(section) }
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(if (section in collapsed) Icons.Default.ExpandMore else Icons.Default.ExpandLess, null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Column(Modifier.weight(1f)) {
                        Text(section, style = MaterialTheme.typography.titleSmall)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("$groupAnswered / ${list.size} besvart", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            if (groupDevs > 0) Badge(Icons.Default.ErrorOutline, groupDevs, AvvikColor)
                        }
                    }
                    ResultCircle(groupResult, onClick = if (locked) null else ({ onGroupOk(list) }))
                }
                HorizontalDivider()
            }
            if (section !in collapsed) {
                items(list, key = { it.id }) { r ->
                    Row(
                        Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).clickable { onOpen(r) }
                            .padding(start = 20.dp, end = 12.dp, top = 10.dp, bottom = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(r.itemText, style = MaterialTheme.typography.bodyLarge)
                            val d = devByResult[r.id] ?: 0
                            val m = measByResult[r.id] ?: 0
                            val p = photoCount[r.id] ?: 0
                            if (d + m + p > 0 || !r.comment.isNullOrBlank()) {
                                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(top = 2.dp)) {
                                    if (d > 0) Badge(Icons.Default.ErrorOutline, d, AvvikColor)
                                    if (m > 0) Badge(Icons.Default.Speed, m, MalingColor)
                                    if (p > 0) Badge(Icons.Default.PhotoCamera, p, MaterialTheme.colorScheme.onSurfaceVariant)
                                    if (!r.comment.isNullOrBlank()) Text("Kommentar", style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                        Spacer(Modifier.width(8.dp))
                        ResultCircle(r.result, onClick = if (locked) null else ({ onToggle(r) }))
                    }
                    HorizontalDivider(Modifier.padding(start = 20.dp))
                }
            }
        }
        item { Spacer(Modifier.height(24.dp)) }
    }
}

@Composable
private fun Counter(count: Int, label: String, icon: ImageVector, color: Color, modifier: Modifier, onClick: () -> Unit) =
    CounterTile(count, label, icon, color, highlighted = count > 0, onClick = onClick, modifier = modifier)

@Composable
fun Badge(icon: ImageVector, count: Int, color: Color) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, tint = color, modifier = Modifier.size(13.dp))
        Text(" $count", style = MaterialTheme.typography.labelSmall, color = color)
    }
}

// =============================================================================== Vedlegg og målinger

@Composable
private fun FormsTab(
    forms: List<no.oystein.internkontroll.data.local.InspectionFormEntity>,
    locked: Boolean,
    onOpen: (String) -> Unit,
    onAdd: () -> Unit,
) {
    LazyColumn(Modifier.fillMaxSize()) {
        items(forms, key = { it.id }) { f ->
            val def = no.oystein.internkontroll.data.forms.Forms.definition(f.kind, f.definition)
            ListItem(
                headlineContent = { Text(f.title) },
                supportingContent = {
                    Text("${no.oystein.internkontroll.data.forms.Forms.kindLabel(f.kind)} · ${no.oystein.internkontroll.data.forms.Forms.summary(f.kind, def, f.data)}")
                },
                trailingContent = { Icon(Icons.Default.ChevronRight, null) },
                modifier = Modifier.clickable { onOpen(f.id) },
            )
            HorizontalDivider()
        }
        if (forms.isEmpty()) item { Text("Ingen vedlegg", Modifier.padding(16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant) }
        if (!locked) item { TextButton(onClick = onAdd, modifier = Modifier.padding(8.dp)) { Text("Legg til vedlegg") } }
    }
}

@Composable
private fun MeasurementsTab(
    measurements: List<no.oystein.internkontroll.data.local.InspectionMeasurementEntity>,
    results: List<InspectionResultEntity>,
    locked: Boolean,
    onOpen: (String) -> Unit,
    onAdd: () -> Unit,
) {
    val text = results.associate { it.id to it.itemText }
    LazyColumn(Modifier.fillMaxSize()) {
        items(measurements, key = { it.id }) { m ->
            ListItem(
                headlineContent = { Text(m.summary) },
                supportingContent = { Text(m.inspectionResultId?.let { text[it] } ?: "Generell måling", maxLines = 2, overflow = TextOverflow.Ellipsis) },
                leadingContent = { Icon(Icons.Default.Speed, null, tint = MalingColor) },
                modifier = Modifier.clickable { onOpen(m.id) },
            )
            HorizontalDivider()
        }
        if (measurements.isEmpty()) {
            item { Text("Ingen målinger. Legg til fra et sjekkpunkt (… → Ny måling) eller her.", Modifier.padding(16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        if (!locked) item { TextButton(onClick = onAdd, modifier = Modifier.padding(8.dp)) { Text("Ny generell måling") } }
    }
}

