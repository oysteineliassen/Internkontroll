package no.oystein.internkontroll.ui.inspection

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.FileDownload
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.QuestionMark
import androidx.compose.material.icons.filled.RemoveCircleOutline
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.ThumbUp
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import no.oystein.internkontroll.data.local.AppDatabase
import no.oystein.internkontroll.data.local.AttachmentEntity
import no.oystein.internkontroll.data.local.DeviationStatus
import no.oystein.internkontroll.data.local.InspectionMeasurementEntity
import no.oystein.internkontroll.data.local.InspectionResultEntity
import no.oystein.internkontroll.data.local.InspectionStatus
import no.oystein.internkontroll.data.local.ResultValue
import no.oystein.internkontroll.data.local.category
import no.oystein.internkontroll.data.local.controlNumber
import no.oystein.internkontroll.data.local.plannedLabel
import no.oystein.internkontroll.data.repo.AttachmentOwner
import no.oystein.internkontroll.data.repo.AttachmentRepository
import no.oystein.internkontroll.data.repo.InspectionRepository
import no.oystein.internkontroll.data.repo.MasterDataRepository
import no.oystein.internkontroll.data.repo.MeasurementRepository
import no.oystein.internkontroll.platform.fileExists
import no.oystein.internkontroll.ui.NavArgs
import no.oystein.internkontroll.ui.components.ActionBottomBar
import no.oystein.internkontroll.ui.components.ActionMenuDialog
import no.oystein.internkontroll.ui.components.BaseViewModel
import no.oystein.internkontroll.ui.components.ConfirmDialog
import no.oystein.internkontroll.ui.components.DarkTopBar
import no.oystein.internkontroll.ui.components.MenuAction
import no.oystein.internkontroll.ui.components.PhotoStrip
import no.oystein.internkontroll.ui.components.formatDate
import no.oystein.internkontroll.ui.components.rememberPhotoCapture
import no.oystein.internkontroll.ui.theme.AnbefalingColor
import no.oystein.internkontroll.ui.theme.AvvikColor
import no.oystein.internkontroll.ui.theme.IaColor
import no.oystein.internkontroll.ui.theme.IkColor
import no.oystein.internkontroll.ui.theme.MalingColor
import no.oystein.internkontroll.ui.theme.ObservasjonColor
import org.koin.compose.viewmodel.koinViewModel

// =============================================================================== Sjekkpunkt

class CheckpointViewModel(
    handle: NavArgs,
    private val repo: InspectionRepository,
    private val attachments: AttachmentRepository,
    private val measurementRepo: MeasurementRepository,
    db: AppDatabase,
) : BaseViewModel() {
    val id: String = checkNotNull(handle["id"])
    val result = db.results().observe(id).state(null)
    private val inspectionId = db.results().observe(id).filterNotNull().map { it.inspectionId }
    val inspection = inspectionId.flatMapLatest { db.inspections().observe(it) }.state(null)
    val siblings = inspectionId.flatMapLatest { repo.results(it) }.state(emptyList())
    val deviations = db.deviations().observeForResult(id).state(emptyList())
    val measurements = inspectionId.flatMapLatest { repo.measurements(it) }.map { l -> l.filter { it.inspectionResultId == id } }.state(emptyList())
    val allMeasurements = inspectionId.flatMapLatest { repo.measurements(it) }.state(emptyList())
    val photos = inspectionId.flatMapLatest { attachments.forInspection(it) }.map { l -> l.filter { it.inspectionResultId == id } }.state(emptyList())
    val navigateTo = MutableStateFlow<String?>(null)

    fun newCaptureFile(): String = attachments.newCaptureFile()
    fun addPhoto(file: String) = launchSafe { attachments.addPhoto(AttachmentOwner.InspectionResult(id), file) }
    fun deletePhoto(a: AttachmentEntity) = launchSafe { attachments.delete(a) }

    fun setResult(value: String?) = launchSafe { result.value?.let { repo.saveResult(it.copy(result = value)) } }

    fun saveText(comment: String?, measured: String?) = launchSafe {
        val r = result.value ?: return@launchSafe
        val updated = if (r.measurementType == "number") {
            r.copy(comment = comment, measuredValue = measured?.replace(',', '.')?.toDoubleOrNull())
        } else {
            r.copy(comment = comment, measuredText = measured)
        }
        if (updated != r) repo.saveResult(updated)
    }

    fun newDeviation(kind: String) = launchSafe {
        val r = result.value ?: return@launchSafe
        navigateTo.value = "deviation/" + repo.createDeviationFrom(r, kind)
    }

    fun importFrom(fromResultId: String) = launchSafe {
        val i = inspection.value ?: return@launchSafe
        val n = measurementRepo.copyFrom(fromResultId, id, i)
        message.value = if (n == 0) "Fant ingen målinger på punktet" else "$n måling(er) importert – fyll inn resultat"
    }
}

/** Ett sjekkpunkt (som i Norik): «12/19» med piler, svar, kommentar, bilder, tiltak og målinger. */
@Composable
fun CheckpointScreen(
    onBack: () -> Unit,
    onNavigate: (String) -> Unit,
    onReplace: (String) -> Unit,
    vm: CheckpointViewModel = koinViewModel(),
) {
    val r by vm.result.collectAsState()
    val inspection by vm.inspection.collectAsState()
    val siblings by vm.siblings.collectAsState()
    val deviations by vm.deviations.collectAsState()
    val measurements by vm.measurements.collectAsState()
    val allMeasurements by vm.allMeasurements.collectAsState()
    val photos by vm.photos.collectAsState()
    val nav by vm.navigateTo.collectAsState()
    LaunchedEffect(nav) { nav?.let { vm.navigateTo.value = null; onNavigate(it) } }
    val snackbar = remember { SnackbarHostState() }
    val msg by vm.message.collectAsState()
    LaunchedEffect(msg) { msg?.let { snackbar.showSnackbar(it); vm.message.value = null } }

    var menu by remember { mutableStateOf(false) }
    var importing by remember { mutableStateOf(false) }
    var tab by remember { mutableStateOf(0) }
    val capture = rememberPhotoCapture(vm::newCaptureFile) { _, f -> vm.addPhoto(f) }
    val locked = inspection?.status == InspectionStatus.FULLFORT || inspection?.status == InspectionStatus.PLANLAGT
    val index = siblings.indexOfFirst { it.id == vm.id }
    val prev = siblings.getOrNull(index - 1)
    val next = siblings.getOrNull(index + 1)

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = { DarkTopBar(title = inspection?.title ?: "Sjekkpunkt", onBack = onBack) },
        bottomBar = {
            ActionBottomBar(
                onMenu = { menu = true },
                left = {
                    // OK og gå videre til neste punkt
                    IconButton(enabled = !locked, onClick = {
                        vm.setResult(ResultValue.OK)
                        next?.let { onReplace("checkpoint/${it.id}") }
                    }) { Icon(Icons.Default.Check, "OK og neste") }
                },
                right = { IconButton(enabled = !locked, onClick = { capture("") }) { Icon(Icons.Default.PhotoCamera, "Ta bilde") } },
            )
        },
    ) { padding ->
        val result = r
        if (result == null) {
            Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.Center) { Text("Laster …") }
            return@Scaffold
        }
        Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState())) {
            // Hode: 12/19 med piler og spørsmålet
            Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant).padding(12.dp),
                horizontalAlignment = Alignment.CenterHorizontally) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { prev?.let { onReplace("checkpoint/${it.id}") } }, enabled = prev != null) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, "Forrige")
                    }
                    Text("${index + 1} / ${siblings.size}", style = MaterialTheme.typography.titleMedium)
                    IconButton(onClick = { next?.let { onReplace("checkpoint/${it.id}") } }, enabled = next != null) {
                        Icon(Icons.AutoMirrored.Filled.ArrowForward, "Neste")
                    }
                }
                result.section?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                Text(result.itemText, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp))
                result.regulationRef?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            }

            Column(Modifier.padding(12.dp)) {
                val options = listOf(ResultValue.OK to "OK", ResultValue.AVVIK to "Avvik", ResultValue.IA to "IA", ResultValue.IK to "Ikke k.")
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                    options.forEachIndexed { i, (value, label) ->
                        SegmentedButton(
                            selected = result.result == value,
                            onClick = { vm.setResult(if (result.result == value) null else value) },
                            enabled = !locked,
                            shape = SegmentedButtonDefaults.itemShape(i, options.size),
                        ) { Text(label, maxLines = 1) }
                    }
                }
                CheckpointTexts(result, locked, vm::saveText)
                PhotoStrip(photos, onTakePhoto = if (locked) null else ({ capture("") }), onDelete = if (locked) null else ({ a -> vm.deletePhoto(a) }))
            }

            TabRow(selectedTabIndex = tab, containerColor = MaterialTheme.colorScheme.surface) {
                Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text("Tiltak ${deviations.size}") })
                Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text("Målinger ${measurements.size}") })
            }
            if (tab == 0) {
                deviations.forEach { d ->
                    ListItem(
                        headlineContent = { Text("${d.number?.let { "#$it " } ?: ""}${d.title}") },
                        supportingContent = { Text("${d.category.label} · ${DeviationStatus.label(d.status)}") },
                        leadingContent = {
                            Icon(when (d.kind) { "observasjon" -> Icons.Default.Visibility; "anbefaling" -> Icons.Default.ThumbUp; else -> Icons.Default.ErrorOutline },
                                null, tint = when (d.kind) { "observasjon" -> ObservasjonColor; "anbefaling" -> AnbefalingColor; else -> AvvikColor })
                        },
                        trailingContent = { Icon(Icons.Default.ChevronRight, null) },
                        modifier = Modifier.clickable { onNavigate("deviation/${d.id}") },
                    )
                    HorizontalDivider()
                }
                if (deviations.isEmpty()) Hint("Ingen tiltak. Bruk «…» for nytt avvik, anbefaling eller observasjon.")
            } else {
                measurements.forEach { m ->
                    ListItem(
                        headlineContent = { Text(m.summary) },
                        leadingContent = { Icon(Icons.Default.Speed, null, tint = MalingColor) },
                        trailingContent = { Icon(Icons.Default.ChevronRight, null) },
                        modifier = Modifier.clickable { onNavigate("measurement?id=${m.id}&inspectionId=${result.inspectionId}") },
                    )
                    HorizontalDivider()
                }
                if (measurements.isEmpty()) Hint("Ingen målinger. Bruk «…» → «Ny måling».")
            }
            Spacer(Modifier.height(24.dp))
        }
    }

    if (menu) {
        val res = r
        ActionMenuDialog(
            listOf(
                MenuAction("Nytt avvik", Icons.Default.ErrorOutline, AvvikColor, enabled = !locked) { vm.newDeviation("avvik") },
                MenuAction("Ny anbefaling", Icons.Default.ThumbUp, AnbefalingColor, enabled = !locked) { vm.newDeviation("anbefaling") },
                MenuAction("Ny observasjon", Icons.Default.Visibility, ObservasjonColor, enabled = !locked) { vm.newDeviation("observasjon") },
                MenuAction("Ny måling", Icons.Default.Speed, MalingColor, enabled = !locked, dividerBefore = true) {
                    res?.let { onNavigate("measurement?inspectionId=${it.inspectionId}&resultId=${it.id}") }
                },
                MenuAction("Importer fra sjekkpunkt", Icons.Default.FileDownload, enabled = !locked) { importing = true },
                MenuAction("Ikke aktuelt", Icons.Default.RemoveCircleOutline, IaColor, enabled = !locked, dividerBefore = true) { vm.setResult(ResultValue.IA) },
                MenuAction("Ikke kontrollert", Icons.Default.QuestionMark, IkColor, enabled = !locked) { vm.setResult(ResultValue.IK) },
            ),
            onDismiss = { menu = false },
        )
    }
    if (importing) {
        val withMeasurements = siblings.filter { s -> s.id != vm.id && allMeasurements.any { it.inspectionResultId == s.id } }
        AlertDialog(
            onDismissRequest = { importing = false },
            title = { Text("Importer målinger fra sjekkpunkt") },
            text = {
                LazyColumn {
                    items(withMeasurements, key = { it.id }) { s ->
                        ListItem(
                            headlineContent = { Text(s.itemText) },
                            supportingContent = { Text("${allMeasurements.count { it.inspectionResultId == s.id }} måling(er)") },
                            modifier = Modifier.clickable { importing = false; vm.importFrom(s.id) },
                        )
                    }
                    if (withMeasurements.isEmpty()) item { Text("Ingen andre punkter på kontrollen har målinger.") }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { importing = false }) { Text("Avbryt") } },
        )
    }
}

@Composable
private fun Hint(text: String) {
    Text(text, Modifier.padding(16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
}

/** Kommentar og (eventuell) målefelt fra malen. Lagres med kort forsinkelse. */
@Composable
private fun CheckpointTexts(r: InspectionResultEntity, locked: Boolean, onSave: (String?, String?) -> Unit) {
    var comment by remember(r.id) { mutableStateOf(r.comment.orEmpty()) }
    var measured by remember(r.id) {
        mutableStateOf(if (r.measurementType == "number") r.measuredValue?.toString().orEmpty() else r.measuredText.orEmpty())
    }
    LaunchedEffect(comment, measured) {
        delay(700)
        onSave(comment.ifBlank { null }, measured.ifBlank { null })
    }
    if (r.measurementType != "none") {
        val v = r.measuredValue
        val outside = v != null && ((r.limitMin != null && v < r.limitMin) || (r.limitMax != null && v > r.limitMax))
        OutlinedTextField(
            value = measured, onValueChange = { measured = it }, enabled = !locked, singleLine = true, isError = outside,
            label = { Text("Måling" + (r.measurementUnit?.let { " ($it)" } ?: "")) },
            supportingText = {
                val limits = listOfNotNull(r.limitMin?.let { "≥ $it" }, r.limitMax?.let { "≤ $it" }).joinToString(", ")
                Text(if (outside) "Utenfor grenseverdi – vurder avvik" else if (limits.isNotBlank()) "Grense: $limits ${r.measurementUnit.orEmpty()}" else "")
            },
            keyboardOptions = KeyboardOptions(keyboardType = if (r.measurementType == "number") KeyboardType.Decimal else KeyboardType.Text),
            modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
        )
    }
    OutlinedTextField(
        value = comment, onValueChange = { comment = it }, enabled = !locked,
        label = { Text("Kommentar") }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
    )
}

// =============================================================================== Måling

private val TYPES = listOf(
    "Spenning" to "V", "Strøm" to "A", "Isolasjonsmotstand" to "MΩ", "Kontinuitet" to "Ω", "Jordingsmotstand" to "Ω",
    "Utløsetid jordfeil" to "ms", "Utløsestrøm jordfeil" to "mA", "Batterispenning" to "V", "Lydnivå" to "dB",
    "Belysningsstyrke" to "lux", "Temperatur" to "°C",
)
private val UNITS = listOf("V", "A", "mA", "MΩ", "Ω", "ms", "dB", "lux", "°C", "%")

class MeasurementViewModel(
    handle: NavArgs,
    private val repo: MeasurementRepository,
    private val db: AppDatabase,
) : BaseViewModel() {
    private val existingId = handle["id"]
    private val inspectionId: String = checkNotNull(handle["inspectionId"])
    private val resultId = handle["resultId"]
    val measurement = MutableStateFlow<InspectionMeasurementEntity?>(null)
    val itemText = MutableStateFlow<String?>(null)
    val done = MutableStateFlow(false)
    val isNew get() = existingId == null

    init {
        launchSafe {
            val m = existingId?.let { db.measurements().byId(it) }
                ?: repo.new(db.inspections().byId(inspectionId) ?: error("Kontrollen finnes ikke"), resultId)
            measurement.value = m
            itemText.value = m.inspectionResultId?.let { db.results().byId(it)?.itemText }
        }
    }

    fun save(m: InspectionMeasurementEntity) = launchSafe { repo.save(m); done.value = true }
    fun delete() = launchSafe { measurement.value?.let { repo.delete(it) }; done.value = true }
}

/** Skjema for én måling: element, type, enhet, resultat og min/maks (som i Norik). */
@Composable
fun MeasurementScreen(onBack: () -> Unit, vm: MeasurementViewModel = koinViewModel()) {
    val loaded by vm.measurement.collectAsState()
    val itemText by vm.itemText.collectAsState()
    val done by vm.done.collectAsState()
    LaunchedEffect(done) { if (done) onBack() }
    var confirmDelete by remember { mutableStateOf(false) }
    val m0 = loaded
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            DarkTopBar(title = "Måling", onBack = onBack, actions = {
                if (!vm.isNew) IconButton(onClick = { confirmDelete = true }) { Icon(Icons.Default.Delete, "Slett") }
                TextButton(onClick = onBack) { Text("AVBRYT", color = no.oystein.internkontroll.ui.theme.OnHeaderColor) }
            })
        },
    ) { padding ->
        if (m0 == null) {
            Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.Center) { Text("Laster …") }
            return@Scaffold
        }
        var element by remember(m0.id) { mutableStateOf(m0.element.orEmpty()) }
        var type by remember(m0.id) { mutableStateOf(m0.type.orEmpty()) }
        var unit by remember(m0.id) { mutableStateOf(m0.unit.orEmpty()) }
        var result by remember(m0.id) { mutableStateOf(m0.result.orEmpty()) }
        var min by remember(m0.id) { mutableStateOf(m0.minResult.orEmpty()) }
        var max by remember(m0.id) { mutableStateOf(m0.maxResult.orEmpty()) }
        fun save() = vm.save(m0.copy(
            element = element.trim().ifBlank { null }, type = type.trim().ifBlank { null }, unit = unit.trim().ifBlank { null },
            result = result.trim().ifBlank { null }, minResult = min.trim().ifBlank { null }, maxResult = max.trim().ifBlank { null },
        ))
        Scaffold(
            modifier = Modifier.padding(padding),
            containerColor = MaterialTheme.colorScheme.background,
            bottomBar = { ActionBottomBar(onMenu = ::save, centerIcon = Icons.Default.Check, centerLabel = "Lagre") },
        ) { inner ->
            Column(Modifier.padding(inner).fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp)) {
                Text(itemText ?: "Generell måling (ikke knyttet til sjekkpunkt)", style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(bottom = 8.dp))
                OutlinedTextField(element, { element = it.take(50) }, label = { Text("Element") }, singleLine = true,
                    placeholder = { Text("F.eks. Sentral, kurs 3, detektor 1.034") }, modifier = Modifier.fillMaxWidth())
                Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(type, { type = it.take(50) }, label = { Text("Type") }, singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(unit, { unit = it.take(20) }, label = { Text("Enhet") }, singleLine = true, modifier = Modifier.weight(0.6f))
                }
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 4.dp)) {
                    items(TYPES) { (t, u) -> SuggestionChip(onClick = { type = t; if (unit.isBlank()) unit = u }, label = { Text(t) }) }
                }
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(UNITS) { u -> SuggestionChip(onClick = { unit = u }, label = { Text(u) }) }
                }
                OutlinedTextField(result, { result = it.take(50) }, label = { Text("Resultat") }, singleLine = true,
                    supportingText = { Text("${result.length} / 50") }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(min, { min = it.take(50) }, label = { Text("Min resultat") }, singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(max, { max = it.take(50) }, label = { Text("Maks resultat") }, singleLine = true, modifier = Modifier.weight(1f))
                }
            }
        }
    }
    if (confirmDelete) {
        ConfirmDialog("Slette målingen?", "Målingen fjernes fra kontrollen.", "Slett", onConfirm = vm::delete, onDismiss = { confirmDelete = false })
    }
}

// =============================================================================== Detaljer

class InspectionInfoViewModel(
    handle: NavArgs,
    private val repo: InspectionRepository,
    private val attachments: AttachmentRepository,
    masterData: MasterDataRepository,
) : BaseViewModel() {
    val id: String = checkNotNull(handle["id"])
    val card = repo.card(id).state(null)
    private val buildingId = repo.card(id).map { it?.buildingId }
    val customer = repo.card(id).flatMapLatest { c -> c?.customerId?.let { masterData.customer(it) } ?: flowOf(null) }.state(null)
    val building = buildingId.flatMapLatest { b -> b?.let { masterData.building(it) } ?: flowOf(null) }.state(null)
    val saved = MutableStateFlow(false)

    fun newCaptureFile(): String = attachments.newCaptureFile()
    fun addCover(file: String) = launchSafe {
        val b = card.value?.buildingId ?: error("Kontrollen mangler bygg")
        attachments.addPhoto(AttachmentOwner.Building(b), file, kind = "forside")
        message.value = "Forsidebildet er lagret"
    }

    fun save(title: String, summary: String) = launchSafe {
        val i = card.value?.inspection ?: return@launchSafe
        val updated = i.copy(title = title.trim().ifBlank { null }, summary = summary.trim().ifBlank { null })
        if (updated != i) repo.saveInspection(updated)
        saved.value = true
    }
}

/** «Detaljer» (som i Norik): stort forsidebilde, sted, tittel og kommentar, kontaktinfo. */
@Composable
fun InspectionInfoScreen(onBack: () -> Unit, onNavigate: (String) -> Unit, vm: InspectionInfoViewModel = koinViewModel()) {
    val card by vm.card.collectAsState()
    val customer by vm.customer.collectAsState()
    val building by vm.building.collectAsState()
    val saved by vm.saved.collectAsState()
    LaunchedEffect(saved) { if (saved) onBack() }
    val snackbar = remember { SnackbarHostState() }
    val msg by vm.message.collectAsState()
    LaunchedEffect(msg) { msg?.let { snackbar.showSnackbar(it); vm.message.value = null } }
    val capture = rememberPhotoCapture(vm::newCaptureFile) { _, f -> vm.addCover(f) }
    val c = card
    var title by remember(c?.inspection?.id) { mutableStateOf(c?.inspection?.title.orEmpty()) }
    var summary by remember(c?.inspection?.id) { mutableStateOf(c?.inspection?.summary.orEmpty()) }
    val locked = c?.inspection?.status == InspectionStatus.FULLFORT

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            DarkTopBar(title = "Detaljer", onBack = onBack, actions = {
                TextButton(onClick = { vm.save(title, summary) }, enabled = !locked) {
                    Text("Lagre", color = if (locked) no.oystein.internkontroll.ui.theme.OnHeaderDim else no.oystein.internkontroll.ui.theme.OnHeaderColor)
                }
            })
        },
    ) { padding ->
        if (c == null) {
            Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.Center) { Text("Laster …") }
            return@Scaffold
        }
        Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState())) {
            Box(Modifier.fillMaxWidth().aspectRatio(4f / 3f).background(MaterialTheme.colorScheme.surfaceVariant).clickable { capture("") },
                contentAlignment = Alignment.Center) {
                if (fileExists(c.coverPath)) {
                    AsyncImage(model = c.coverPath, contentDescription = "Forsidebilde", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                } else {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(Icons.Default.PhotoCamera, null, modifier = Modifier.size(40.dp))
                        Text("Ta forsidebilde av bygget")
                    }
                }
                Box(Modifier.align(Alignment.BottomEnd).padding(10.dp).clip(androidx.compose.foundation.shape.CircleShape)
                    .background(MaterialTheme.colorScheme.surface).padding(8.dp)) {
                    Icon(Icons.Default.PhotoCamera, "Nytt forsidebilde")
                }
            }
            ListItem(
                headlineContent = { Text(listOfNotNull(c.customerName, c.buildingName).joinToString(" / ")) },
                supportingContent = { Text(listOfNotNull(c.installationName, building?.address, listOfNotNull(building?.postalCode, building?.city).joinToString(" ").ifBlank { null }).joinToString(" · ")) },
                trailingContent = { Icon(Icons.Default.ChevronRight, null) },
                modifier = Modifier.clickable { onNavigate("installation/${c.inspection.installationId}") },
            )
            HorizontalDivider()
            Column(Modifier.padding(12.dp)) {
                OutlinedTextField(title, { title = it.take(100) }, label = { Text("Tittel") }, singleLine = true, enabled = !locked,
                    supportingText = { Text("${title.length} / 100") }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(summary, { summary = it }, label = { Text("Kommentar / oppsummering") }, enabled = !locked,
                    minLines = 2, modifier = Modifier.fillMaxWidth().padding(top = 4.dp))
                InfoLine("Kontaktperson", customer?.contactName)
                InfoLine("Telefon", customer?.contactPhone)
                InfoLine("E-post", customer?.contactEmail)
                InfoLine("Planlagt", c.inspection.plannedDate?.let { formatDate(it) } ?: c.inspection.plannedYear?.let { c.inspection.plannedLabel })
                InfoLine("Beskjed fra planlegging", c.inspection.comment)
                InfoLine("Kontrollnummer", c.inspection.controlNumber + (c.inspection.number?.let { " (id $it)" } ?: ""))
            }
        }
    }
}

@Composable
private fun InfoLine(label: String, value: String?) {
    if (value.isNullOrBlank()) return
    Column(Modifier.fillMaxWidth().padding(top = 10.dp)) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodyLarge)
    }
}
