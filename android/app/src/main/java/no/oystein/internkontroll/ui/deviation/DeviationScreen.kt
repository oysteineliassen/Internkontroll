package no.oystein.internkontroll.ui.deviation

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import no.oystein.internkontroll.data.local.AttachmentEntity
import no.oystein.internkontroll.data.local.DeviationEntity
import no.oystein.internkontroll.data.local.DeviationStatus
import no.oystein.internkontroll.data.local.ProfileEntity
import no.oystein.internkontroll.data.local.DeviationCategory
import no.oystein.internkontroll.data.local.category
import no.oystein.internkontroll.data.local.isLockedInApp
import no.oystein.internkontroll.data.local.isSynced
import no.oystein.internkontroll.data.repo.AttachmentOwner
import no.oystein.internkontroll.data.repo.AttachmentRepository
import no.oystein.internkontroll.data.repo.DeviationRepository
import no.oystein.internkontroll.ui.components.AppScaffold
import no.oystein.internkontroll.ui.components.BaseViewModel
import no.oystein.internkontroll.ui.components.CenteredText
import no.oystein.internkontroll.ui.components.DateField
import no.oystein.internkontroll.ui.components.DropdownField
import no.oystein.internkontroll.ui.components.EmptyText
import no.oystein.internkontroll.ui.components.PhotoStrip
import no.oystein.internkontroll.ui.components.SectionTitle
import no.oystein.internkontroll.ui.components.SyncAction
import no.oystein.internkontroll.ui.components.TextFieldRow
import no.oystein.internkontroll.ui.components.formatDateTime
import no.oystein.internkontroll.ui.components.rememberPhotoCapture
import java.io.File
import javax.inject.Inject

@HiltViewModel
class DeviationViewModel @Inject constructor(
    handle: SavedStateHandle,
    private val repo: DeviationRepository,
    private val attachments: AttachmentRepository,
) : BaseViewModel() {
    val id: String = checkNotNull(handle["id"])

    /** Utkast av skjemafeltene; lagres med «Lagre». Lagret versjon vises i [stored]. */
    val draft = MutableStateFlow<DeviationEntity?>(null)
    val stored = repo.deviation(id).state(null)
    val actions = repo.actions(id).state(emptyList())
    val beforePhotos = attachments.forDeviation(id).state(emptyList())
    val afterPhotos = attachments.forDeviationActions(id)
        .map { list -> list.groupBy { it.deviationActionId.orEmpty() } }.state(emptyMap())
    val staff = repo.staff().state(emptyList())
    val profilesById = repo.staff().map { list -> list.associateBy { it.id } }.state(emptyMap())

    init {
        launchSafe { draft.value = repo.deviation(id).first() }
    }

    fun update(change: (DeviationEntity) -> DeviationEntity) { draft.value = draft.value?.let(change) }

    fun save() = launchSafe {
        val d = draft.value ?: return@launchSafe
        if (d.title.isBlank()) { message.value = "Tittel må fylles ut"; return@launchSafe }
        // Status endres via utbedring; behold lagret status her
        val current = stored.value
        repo.save(if (current != null) d.copy(status = current.status, closedAt = current.closedAt, closedBy = current.closedBy, number = current.number) else d)
        message.value = "Lagret"
    }

    fun registerAction(comment: String, newStatus: String?, photos: List<File>) = launchSafe {
        val current = stored.value ?: return@launchSafe
        // Lagre eventuelle ulagrede feltendringer først (kun mulig før første synk)
        if (!current.isLockedInApp) {
            draft.value?.let { if (it != current) repo.save(it.copy(status = current.status, closedAt = current.closedAt, closedBy = current.closedBy, number = current.number)) }
        }
        repo.registerAction(repo.deviation(id).first() ?: current, comment, newStatus, photos)
        draft.value = repo.deviation(id).first()
        message.value = "Utbedring registrert"
    }

    fun newCaptureFile(): File = attachments.newCaptureFile()
    fun addBeforePhoto(file: File) = launchSafe { attachments.addPhoto(AttachmentOwner.Deviation(id), file) }
    fun deletePhoto(a: AttachmentEntity) = launchSafe { attachments.delete(a) }
}

private val statuses = listOf(DeviationStatus.APEN, DeviationStatus.UTBEDRET, DeviationStatus.LUKKET)

@Composable
fun DeviationScreen(onBack: () -> Unit, onSync: () -> Unit, vm: DeviationViewModel = hiltViewModel()) {
    val draft by vm.draft.collectAsState()
    val stored by vm.stored.collectAsState()
    val actions by vm.actions.collectAsState()
    val before by vm.beforePhotos.collectAsState()
    val after by vm.afterPhotos.collectAsState()
    val staff by vm.staff.collectAsState()
    val profiles by vm.profilesById.collectAsState()
    var actionDialog by remember { mutableStateOf(false) }
    val actionPhotos = remember { mutableStateListOf<File>() }

    val captureBefore = rememberPhotoCapture(vm::newCaptureFile) { _, f -> vm.addBeforePhoto(f) }
    val captureAfter = rememberPhotoCapture(vm::newCaptureFile) { _, f -> actionPhotos += f }

    AppScaffold(
        title = stored?.let { "Avvik ${it.number?.let { n -> "#$n" } ?: "(ny)"}" } ?: "Avvik",
        onBack = onBack,
        message = vm.message,
        actions = { SyncAction(onSync) },
    ) { padding ->
        // Etter første synk vises serverens versjon, og feltene er låst.
        val locked = stored?.isLockedInApp == true
        val d = if (locked) stored else draft
        if (d == null) {
            CenteredText("Laster …", padding)
            return@AppScaffold
        }
        val canDelete: (AttachmentEntity) -> Unit = { a ->
            if (a.isSynced) vm.message.value = "Bildet er synket og kan kun slettes på web." else vm.deletePhoto(a)
        }
        Column(Modifier.padding(padding).padding(16.dp).verticalScroll(rememberScrollState())) {
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp)) {
                    Text("Status: ${DeviationStatus.label(stored?.status ?: d.status)}", style = MaterialTheme.typography.titleMedium)
                    stored?.closedAt?.let { Text("Lukket ${formatDateTime(it)}") }
                    if (locked) {
                        Text("🔒 Synket – avviket kan kun endres på web. Du kan registrere utbedring og endre status her.",
                            style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 4.dp))
                    } else {
                        Text("Ikke synket – kan endres fritt til du synkroniserer.",
                            style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 4.dp))
                    }
                    Button(onClick = { actionDialog = true }, modifier = Modifier.padding(top = 8.dp)) {
                        Text("Registrer utbedring / endre status")
                    }
                }
            }

            TextFieldRow("Tittel *", d.title, { v -> vm.update { it.copy(title = v) } }, enabled = !locked)
            TextFieldRow("Beskrivelse", d.description, { v -> vm.update { it.copy(description = v.ifBlank { null }) } }, singleLine = false, enabled = !locked)
            TextFieldRow("Foreslått tiltak", d.actionText, { v -> vm.update { it.copy(actionText = v.ifBlank { null }) } }, singleLine = false, enabled = !locked)
            TextFieldRow("Lokasjon", d.location, { v -> vm.update { it.copy(location = v.ifBlank { null }) } }, enabled = !locked)
            DropdownField("Kategori", DeviationCategory.entries, d.category, { it.label },
                { c -> vm.update { it.copy(kind = c.kind, severity = c.severity) } }, modifier = Modifier.fillMaxWidth(), enabled = !locked)
            TextFieldRow("Kostnadsestimat (kr)", d.costEstimate?.let { if (it % 1.0 == 0.0) it.toLong().toString() else it.toString() },
                { v -> vm.update { it.copy(costEstimate = v.replace(',', '.').replace(" ", "").toDoubleOrNull()) } },
                keyboardType = KeyboardType.Decimal, enabled = !locked)
            DropdownField<ProfileEntity?>(
                "Ansvarlig (bruker)", listOf<ProfileEntity?>(null) + staff, profiles[d.responsibleProfileId],
                { it?.displayName ?: "– ingen –" }, { p -> vm.update { it.copy(responsibleProfileId = p?.id) } },
                modifier = Modifier.fillMaxWidth(), enabled = !locked,
            )
            TextFieldRow("Ansvarlig (fritekst, f.eks. kundens driftsleder)", d.responsibleText,
                { v -> vm.update { it.copy(responsibleText = v.ifBlank { null }) } }, enabled = !locked)
            DateField("Frist", d.dueDate, { v -> vm.update { it.copy(dueDate = v) } }, enabled = !locked)
            if (!locked) Button(onClick = vm::save, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) { Text("Lagre") }

            SectionTitle("Bilder (før)")
            PhotoStrip(before, onTakePhoto = if (locked) null else ({ captureBefore("before") }), onDelete = if (locked) null else canDelete)

            SectionTitle("Utbedringer og historikk")
            if (actions.isEmpty()) EmptyText("Ingen registrerte utbedringer")
            actions.forEach { a ->
                Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text("${formatDateTime(a.performedAt)} · ${profiles[a.performedBy]?.displayName ?: "Ukjent"}",
                            style = MaterialTheme.typography.labelMedium)
                        a.newStatus?.let { Text("Status → ${DeviationStatus.label(it)}", style = MaterialTheme.typography.labelLarge) }
                        a.comment?.let { Text(it) }
                        val photos = after[a.id].orEmpty()
                        if (photos.isNotEmpty()) PhotoStrip(photos, onTakePhoto = null, onDelete = canDelete)
                    }
                }
            }
        }
    }

    if (actionDialog) {
        var comment by remember { mutableStateOf("") }
        var newStatus by remember { mutableStateOf(stored?.status ?: DeviationStatus.APEN) }
        AlertDialog(
            onDismissRequest = { actionDialog = false },
            title = { Text("Registrer utbedring") },
            text = {
                Column {
                    OutlinedTextField(comment, { comment = it }, label = { Text("Hva er gjort?") }, minLines = 2,
                        modifier = Modifier.fillMaxWidth())
                    DropdownField("Ny status", statuses, newStatus, DeviationStatus::label, { newStatus = it },
                        modifier = Modifier.fillMaxWidth())
                    Text("${actionPhotos.size} bilde(r) (etter)", modifier = Modifier.padding(top = 8.dp))
                    OutlinedButton(onClick = { captureAfter("after") }) { Text("Ta bilde") }
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        vm.registerAction(comment, newStatus.takeIf { it != stored?.status }, actionPhotos.toList())
                        actionPhotos.clear()
                        actionDialog = false
                    },
                    enabled = comment.isNotBlank() || newStatus != stored?.status || actionPhotos.isNotEmpty(),
                ) { Text("Lagre") }
            },
            dismissButton = {
                TextButton(onClick = { actionPhotos.forEach { it.delete() }; actionPhotos.clear(); actionDialog = false }) { Text("Avbryt") }
            },
        )
    }
}
