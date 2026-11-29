package no.oystein.internkontroll.ui.forms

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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import no.oystein.internkontroll.data.forms.ChecklistAnswer
import no.oystein.internkontroll.data.forms.FormData
import no.oystein.internkontroll.data.forms.FormField
import no.oystein.internkontroll.data.forms.FormKind
import no.oystein.internkontroll.data.forms.FormRow
import no.oystein.internkontroll.data.forms.Forms
import no.oystein.internkontroll.data.local.AppDatabase
import no.oystein.internkontroll.data.local.AttachmentEntity
import no.oystein.internkontroll.data.local.InspectionStatus
import no.oystein.internkontroll.data.repo.AttachmentOwner
import no.oystein.internkontroll.data.repo.AttachmentRepository
import no.oystein.internkontroll.data.repo.FormRepository
import no.oystein.internkontroll.ui.components.AppScaffold
import no.oystein.internkontroll.ui.components.BaseViewModel
import no.oystein.internkontroll.ui.components.CenteredText
import no.oystein.internkontroll.ui.components.ConfirmDialog
import no.oystein.internkontroll.ui.components.DropdownField
import no.oystein.internkontroll.ui.components.PhotoStrip
import no.oystein.internkontroll.ui.components.rememberGalleryPick
import no.oystein.internkontroll.ui.components.rememberPhotoCapture
import no.oystein.internkontroll.ui.theme.AvvikColor
import no.oystein.internkontroll.ui.theme.IaColor
import no.oystein.internkontroll.ui.theme.OkColor
import java.io.File
import javax.inject.Inject

@HiltViewModel
class FormViewModel @Inject constructor(
    handle: SavedStateHandle,
    private val repo: FormRepository,
    private val attachments: AttachmentRepository,
    db: AppDatabase,
) : BaseViewModel() {
    val id: String = checkNotNull(handle["id"])
    val form = repo.form(id).state(null)
    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    val inspection = repo.form(id).filterNotNull().flatMapLatest { db.inspections().observe(it.inspectionId) }.state(null)
    val photos = attachments.forForm(id).map { list -> list.groupBy { it.formRowId.orEmpty() } }.state(emptyMap())
    val rowDeviations = db.deviations().observeForForm(id).map { list -> list.associateBy { it.formRowId.orEmpty() } }.state(emptyMap())

    /** Lokal utfylling. Lagres til Room med kort forsinkelse (ikke for hvert tastetrykk). */
    val data = MutableStateFlow<FormData?>(null)
    val navigateTo = MutableStateFlow<String?>(null)
    private var saveJob: Job? = null
    private var pending = false

    init {
        launchSafe { data.value = Forms.data(repo.form(id).filterNotNull().first().data) }
    }

    fun update(change: (FormData) -> FormData) {
        val current = data.value ?: return
        data.value = change(current)
        pending = true
        saveJob?.cancel()
        saveJob = launchSafe { delay(600); flush() }
    }

    private suspend fun flush() {
        val f = form.value ?: repo.form(id).filterNotNull().first()
        val d = data.value ?: return
        if (!pending) return
        pending = false
        repo.saveData(id, Forms.toJson(f.kind, d))
    }

    fun newCaptureFile(): File = attachments.newCaptureFile()

    fun addPhoto(tag: String, file: File) = launchSafe {
        // tag = "<rad-id>|foto" eller "<rad-id>|ir"
        val (rowId, kind) = tag.split("|").let { it[0] to it.getOrElse(1) { "foto" } }
        attachments.addPhoto(AttachmentOwner.FormRow(id, rowId), file, kind = kind)
    }

    fun deletePhoto(a: AttachmentEntity) = launchSafe { attachments.delete(a) }

    fun deviationFromRow(rowId: String) = launchSafe {
        saveJob?.cancel(); pending = true; flush()
        navigateTo.value = "deviation/" + repo.createDeviationFromRow(id, rowId)
    }

    override fun onCleared() {
        // Lagre det siste selv om skjermen lukkes før forsinkelsen er ute
        if (pending) CoroutineScope(Dispatchers.IO + NonCancellable).launch { runCatching { flush() } }
        super.onCleared()
    }
}

@Composable
private fun FieldInput(field: FormField, value: String?, enabled: Boolean, onChange: (String) -> Unit) {
    val label = field.label + (field.unit?.let { " ($it)" } ?: "")
    when (field.type) {
        "select" -> DropdownField(label, listOf("") + field.options, value ?: "", { it.ifBlank { "–" } }, onChange,
            modifier = Modifier.fillMaxWidth(), enabled = enabled)
        "yesno" -> DropdownField(label, listOf("", "ja", "nei"), value ?: "", { mapOf("ja" to "Ja", "nei" to "Nei")[it] ?: "–" }, onChange,
            modifier = Modifier.fillMaxWidth(), enabled = enabled)
        else -> OutlinedTextField(
            value = value.orEmpty(), onValueChange = onChange, enabled = enabled,
            label = { Text(label) }, singleLine = field.type != "textarea",
            placeholder = if (field.type == "date") ({ Text("ÅÅÅÅ-MM-DD") }) else null,
            keyboardOptions = KeyboardOptions(keyboardType = if (field.type == "number") KeyboardType.Decimal else KeyboardType.Text),
            modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
        )
    }
}

private val STATUS = listOf("ok" to "OK", "avvik" to "Avvik", "ia" to "IA")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FormScreen(onBack: () -> Unit, onNavigate: (String) -> Unit, vm: FormViewModel = hiltViewModel()) {
    val form by vm.form.collectAsState()
    val inspection by vm.inspection.collectAsState()
    val data by vm.data.collectAsState()
    val photos by vm.photos.collectAsState()
    val devs by vm.rowDeviations.collectAsState()
    val nav by vm.navigateTo.collectAsState()
    LaunchedEffect(nav) { nav?.let { vm.navigateTo.value = null; onNavigate(it) } }

    val capture = rememberPhotoCapture(vm::newCaptureFile, vm::addPhoto)
    val gallery = rememberGalleryPick(vm::newCaptureFile, vm::addPhoto)
    var expanded by rememberSaveable { mutableStateOf<String?>(null) }
    var search by rememberSaveable { mutableStateOf("") }
    var onlyOpen by rememberSaveable { mutableStateOf(false) }
    var deleting by remember { mutableStateOf<FormRow?>(null) }

    val f = form
    val d = data
    // Kan fylles ut mens kontrollen pågår; låst når den er fullført eller ikke startet
    val editable = inspection?.status == InspectionStatus.UTKAST

    AppScaffold(title = f?.title ?: "Vedlegg", onBack = onBack, message = vm.message) { padding ->
        if (f == null || d == null) { CenteredText("Laster …", padding); return@AppScaffold }
        val def = Forms.definition(f.kind, f.definition)
        LazyColumn(Modifier.padding(padding).padding(horizontal = 12.dp)) {
            item {
                Text("${Forms.kindLabel(f.kind)} · ${Forms.summary(f.kind, def, Forms.toJson(f.kind, d))}",
                    style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(vertical = 8.dp))
                if (!editable) Text(if (inspection?.status == InspectionStatus.PLANLAGT) "Start kontrollen for å fylle ut." else "Kontrollen er fullført – gjenåpne for å endre.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            when (f.kind) {
                FormKind.FIELDS -> items(def.fields, key = { it.key }) { field ->
                    FieldInput(field, d.values[field.key], editable) { v -> vm.update { it.copy(values = it.values + (field.key to v)) } }
                }
                FormKind.CHECKLIST -> items(def.items, key = { it.key }) { q ->
                    val a = d.answers[q.key]
                    Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                        Column(Modifier.padding(12.dp)) {
                            Text(q.text)
                            val opts = listOf("ja" to "Ja", "nei" to "Nei")
                            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                                opts.forEachIndexed { i, (v, l) ->
                                    SegmentedButton(selected = a?.answer == v, enabled = editable, shape = SegmentedButtonDefaults.itemShape(i, opts.size),
                                        onClick = { vm.update { it.copy(answers = it.answers + (q.key to ChecklistAnswer(if (a?.answer == v) null else v, a?.comment.orEmpty()))) } }) { Text(l) }
                                }
                            }
                            OutlinedTextField(a?.comment.orEmpty(), { c -> vm.update { it.copy(answers = it.answers + (q.key to ChecklistAnswer(a?.answer, c))) } },
                                enabled = editable, label = { Text("Kommentar") }, modifier = Modifier.fillMaxWidth().padding(top = 4.dp))
                        }
                    }
                }
                else -> {
                    item {
                        OutlinedTextField(search, { search = it }, label = { Text("Søk i listen") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            FilterChip(selected = onlyOpen, onClick = { onlyOpen = !onlyOpen }, label = { Text("Kun ikke kontrollert") })
                            Spacer(Modifier.width(8.dp))
                            if (editable) TextButton(onClick = {
                                val r = Forms.newRow(); vm.update { it.copy(rows = it.rows + r) }; expanded = r.id
                            }) { Icon(Icons.Default.Add, null); Text("Ny rad") }
                        }
                    }
                    val rows = d.rows.withIndex().filter { (_, r) ->
                        (!onlyOpen || r.status == null) &&
                            (search.isBlank() || r.values.values.any { it.contains(search, ignoreCase = true) })
                    }
                    items(rows, key = { it.value.id }) { (index, row) ->
                        RowCard(
                            index = index, row = row, columns = def.fields, editable = editable,
                            expanded = expanded == row.id, photos = photos[row.id].orEmpty(), deviationNr = devs[row.id]?.let { it.number?.toString() ?: "ny" },
                            onToggle = { expanded = if (expanded == row.id) null else row.id },
                            onStatus = { s -> vm.update { it.copy(rows = it.rows.map { r -> if (r.id == row.id) r.copy(status = if (r.status == s) null else s) else r }) } },
                            onValue = { k, v -> vm.update { it.copy(rows = it.rows.map { r -> if (r.id == row.id) r.copy(values = r.values + (k to v)) else r }) } },
                            onPhoto = { kind -> capture("${row.id}|$kind") },
                            onGallery = { kind -> gallery("${row.id}|$kind") },
                            onDeletePhoto = vm::deletePhoto,
                            onDeviation = { devs[row.id]?.let { onNavigate("deviation/${it.id}") } ?: vm.deviationFromRow(row.id) },
                            onDelete = { deleting = row },
                        )
                    }
                }
            }
            item { Spacer(Modifier.padding(32.dp)) }
        }
    }
    deleting?.let { r ->
        ConfirmDialog("Slette rad?", "Raden fjernes fra listen.", "Slett",
            onConfirm = { vm.update { it.copy(rows = it.rows.filterNot { x -> x.id == r.id }) } }, onDismiss = { deleting = null })
    }
}

@Composable
private fun RowCard(
    index: Int, row: FormRow, columns: List<FormField>, editable: Boolean, expanded: Boolean,
    photos: List<AttachmentEntity>, deviationNr: String?,
    onToggle: () -> Unit, onStatus: (String) -> Unit, onValue: (String, String) -> Unit,
    onPhoto: (String) -> Unit, onGallery: (String) -> Unit, onDeletePhoto: (AttachmentEntity) -> Unit,
    onDeviation: () -> Unit, onDelete: () -> Unit,
) {
    val color = when (row.status) { "ok" -> OkColor; "avvik" -> AvvikColor; "ia" -> IaColor; else -> null }
    Card(
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        border = color?.let { androidx.compose.foundation.BorderStroke(2.dp, it) },
        colors = CardDefaults.cardColors(),
    ) {
        Column(Modifier.padding(10.dp)) {
            Row(Modifier.fillMaxWidth().clickable(onClick = onToggle), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("${index + 1}. ${Forms.rowSummary(columns, row)}", style = MaterialTheme.typography.bodyLarge)
                    val extra = listOfNotNull(if (photos.isNotEmpty()) "${photos.size} bilde(r)" else null, deviationNr?.let { "Avvik $it" })
                    if (extra.isNotEmpty()) Text(extra.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Text(if (expanded) "Lukk" else "Detaljer", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
            }
            // Raske statusknapper rett på kortet (f.eks. nødlystest per armatur)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 6.dp)) {
                STATUS.forEach { (v, l) ->
                    FilterChip(selected = row.status == v, enabled = editable, onClick = { onStatus(v) }, label = { Text(l) })
                }
            }
            if (expanded) {
                columns.forEach { c -> FieldInput(c, row.values[c.key], editable) { onValue(c.key, it) } }
                Text("Bilder", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 8.dp))
                PhotoStrip(photos, onTakePhoto = null, onDelete = if (editable) onDeletePhoto else null)
                if (editable) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedButton(onClick = { onPhoto("foto") }) { Icon(Icons.Default.CameraAlt, null); Text(" Foto") }
                        OutlinedButton(onClick = { onGallery("ir") }) { Icon(Icons.Default.PhotoLibrary, null); Text(" IR fra galleri") }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        TextButton(onClick = { onPhoto("ir") }) { Text("IR med kamera") }
                        TextButton(onClick = { onGallery("foto") }) { Text("Foto fra galleri") }
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp)) {
                    if (deviationNr != null) TextButton(onClick = onDeviation) { Text("Åpne avvik $deviationNr") }
                    else if (editable) Button(onClick = onDeviation) { Text("Opprett avvik") }
                    Spacer(Modifier.weight(1f))
                    if (editable && deviationNr == null) IconButton(onClick = onDelete) { Icon(Icons.Default.Delete, "Slett rad") }
                }
            }
        }
    }
}
