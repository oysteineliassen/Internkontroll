package no.oystein.internkontroll.ui.components

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.CloudDownload
import androidx.compose.material.icons.filled.CloudUpload
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberDatePickerState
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.core.content.FileProvider
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import coil.compose.AsyncImage
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import no.oystein.internkontroll.data.local.AttachmentEntity
import no.oystein.internkontroll.sync.FileState
import no.oystein.internkontroll.sync.SyncStatus
import no.oystein.internkontroll.sync.SyncStatusRepository
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import javax.inject.Inject

// ============================================================================ ViewModel-basis

abstract class BaseViewModel : ViewModel() {
    /** Melding som vises i snackbar (feil eller bekreftelse). */
    val message = MutableStateFlow<String?>(null)

    protected fun launchSafe(block: suspend () -> Unit) = viewModelScope.launch {
        try {
            block()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            message.value = e.message ?: "Noe gikk galt"
        }
    }

    protected fun <T> kotlinx.coroutines.flow.Flow<T>.state(initial: T): StateFlow<T> =
        stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), initial)
}

// ============================================================================ Scaffold

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppScaffold(
    title: String,
    onBack: (() -> Unit)? = null,
    message: MutableStateFlow<String?>? = null,
    actions: @Composable () -> Unit = {},
    floatingActionButton: @Composable () -> Unit = {},
    bottomBar: @Composable () -> Unit = {},
    content: @Composable (PaddingValues) -> Unit,
) {
    val snackbar = remember { SnackbarHostState() }
    val msg = message?.collectAsState()?.value
    LaunchedEffect(msg) {
        if (msg != null) {
            snackbar.showSnackbar(msg)
            message.value = null
        }
    }
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                    titleContentColor = MaterialTheme.colorScheme.onBackground,
                ),
                title = { Text(title, maxLines = 1, style = MaterialTheme.typography.titleLarge) },
                navigationIcon = {
                    if (onBack != null) {
                        IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Tilbake") }
                    }
                },
                actions = { actions() },
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
        floatingActionButton = floatingActionButton,
        bottomBar = bottomBar,
        content = content,
    )
}

// ============================================================================ Synk-ikon

@HiltViewModel
class SyncBadgeViewModel @Inject constructor(repo: SyncStatusRepository) : BaseViewModel() {
    val status = repo.status.state(SyncStatus(0, 0, 0, false, null))
}

/** Synk-ikon i toppfeltet med antall ventende endringer + bilder. */
@Composable
fun SyncAction(onClick: () -> Unit, vm: SyncBadgeViewModel = hiltViewModel()) {
    val s by vm.status.collectAsState()
    val pending = s.pendingChanges + s.pendingUploads
    IconButton(onClick = onClick) {
        BadgedBox(badge = { if (pending > 0) Badge { Text(if (pending > 99) "99+" else pending.toString()) } }) {
            Icon(if (s.running) Icons.Default.CloudUpload else Icons.Default.Sync, contentDescription = "Synkstatus")
        }
    }
}

// ============================================================================ Skjemafelt

@Composable
fun TextFieldRow(
    label: String,
    value: String?,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    singleLine: Boolean = true,
    keyboardType: KeyboardType = KeyboardType.Text,
    isError: Boolean = false,
    supportingText: String? = null,
    enabled: Boolean = true,
) {
    OutlinedTextField(
        value = value.orEmpty(),
        onValueChange = onChange,
        label = { Text(label) },
        modifier = modifier.fillMaxWidth().padding(vertical = 4.dp),
        singleLine = singleLine,
        minLines = if (singleLine) 1 else 2,
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
        isError = isError,
        enabled = enabled,
        supportingText = supportingText?.let { { Text(it) } },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun <T> DropdownField(
    label: String,
    options: List<T>,
    selected: T?,
    optionLabel: (T) -> String,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    var expanded by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { if (enabled) expanded = it }, modifier = modifier) {
        OutlinedTextField(
            value = selected?.let(optionLabel).orEmpty(),
            onValueChange = {},
            readOnly = true,
            enabled = enabled,
            label = { Text(label) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded) },
            modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable, enabled).fillMaxWidth().padding(vertical = 4.dp),
        )
        ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            options.forEach { option ->
                DropdownMenuItem(text = { Text(optionLabel(option)) }, onClick = { onSelect(option); expanded = false })
            }
        }
    }
}

/** Datofelt ("yyyy-MM-dd") med datovelger. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DateField(label: String, value: String?, onChange: (String?) -> Unit, enabled: Boolean = true) {
    var open by remember { mutableStateOf(false) }
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        OutlinedTextField(
            value = value?.let { formatDate(it) }.orEmpty(),
            onValueChange = {},
            readOnly = true,
            enabled = enabled,
            label = { Text(label) },
            modifier = Modifier.weight(1f).padding(vertical = 4.dp),
        )
        TextButton(onClick = { open = true }, enabled = enabled) { Text("Velg") }
        if (value != null) TextButton(onClick = { onChange(null) }, enabled = enabled) { Text("Fjern") }
    }
    if (open) {
        val initial = value?.let { LocalDate.parse(it).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli() }
        val state = rememberDatePickerState(initialSelectedDateMillis = initial)
        DatePickerDialog(
            onDismissRequest = { open = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let {
                        onChange(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString())
                    }
                    open = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { open = false }) { Text("Avbryt") } },
        ) { DatePicker(state = state) }
    }
}

@Composable
fun ConfirmDialog(title: String, text: String, confirm: String, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = { Text(text) },
        confirmButton = { TextButton(onClick = { onConfirm(); onDismiss() }) { Text(confirm) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Avbryt") } },
    )
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier) {
    Text(
        text,
        style = MaterialTheme.typography.titleMedium,
        color = MaterialTheme.colorScheme.primary,
        modifier = modifier.padding(top = 16.dp, bottom = 4.dp),
    )
}

@Composable
fun EmptyText(text: String) {
    Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(vertical = 8.dp))
}

@Composable
fun CenteredText(text: String, padding: PaddingValues = PaddingValues()) {
    Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.Center) {
        Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

// ============================================================================ Datoformat

private val dateFmt = DateTimeFormatter.ofPattern("dd.MM.yyyy")
private val dateTimeFmt = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm")

fun formatDate(isoDate: String): String = runCatching { LocalDate.parse(isoDate).format(dateFmt) }.getOrDefault(isoDate)

fun formatDateTime(iso: String?): String = iso?.let {
    runCatching {
        java.time.Instant.ofEpochMilli(no.oystein.internkontroll.sync.Timestamps.parse(it).toEpochMilliseconds()).atZone(ZoneId.systemDefault()).format(dateTimeFmt)
    }.getOrDefault(it)
} ?: "–"

// ============================================================================ Kamera og bilder

/**
 * Systemkameraet via TakePicture. [tag] (f.eks. id til sjekkpunktet) overlever at
 * aktiviteten gjenskapes mens kameraet er åpent.
 */
@Composable
fun rememberPhotoCapture(newFile: () -> File, onCaptured: (tag: String, file: File) -> Unit): (tag: String) -> Unit {
    val context = LocalContext.current
    var pendingPath by rememberSaveable { mutableStateOf<String?>(null) }
    var pendingTag by rememberSaveable { mutableStateOf<String?>(null) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val path = pendingPath
        val tag = pendingTag
        pendingPath = null
        pendingTag = null
        if (path != null) {
            val file = File(path)
            if (ok && tag != null && file.length() > 0) onCaptured(tag, file) else file.delete()
        }
    }
    return { tag ->
        val file = newFile()
        pendingPath = file.absolutePath
        pendingTag = tag
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        launcher.launch(uri)
    }
}

/** Rad med miniatyrbilder + kameraknapp. Langt trykk sletter. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun PhotoStrip(
    photos: List<AttachmentEntity>,
    onTakePhoto: (() -> Unit)?,
    onDelete: ((AttachmentEntity) -> Unit)? = null,
) {
    var viewing by remember { mutableStateOf<AttachmentEntity?>(null) }
    var deleting by remember { mutableStateOf<AttachmentEntity?>(null) }
    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(vertical = 4.dp)) {
        items(photos, key = { it.id }) { photo ->
            Box(
                Modifier
                    .size(72.dp)
                    .background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(6.dp))
                    .combinedClickable(onClick = { viewing = photo }, onLongClick = { if (onDelete != null) deleting = photo }),
                contentAlignment = Alignment.Center,
            ) {
                val path = photo.localPath
                if (path != null && File(path).exists()) {
                    AsyncImage(model = File(path), contentDescription = photo.caption ?: "Bilde",
                        contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                } else {
                    Icon(Icons.Default.CloudDownload, contentDescription = "Lastes ned")
                }
                val badge = when (photo.fileState) {
                    FileState.LOCAL_PENDING.name -> Icons.Default.CloudUpload
                    FileState.FAILED.name -> Icons.Default.ErrorOutline
                    else -> null
                }
                if (badge != null) {
                    Icon(badge, contentDescription = "Ikke lastet opp", tint = MaterialTheme.colorScheme.tertiary,
                        modifier = Modifier.align(Alignment.TopEnd).size(18.dp)
                            .background(MaterialTheme.colorScheme.surface, RoundedCornerShape(9.dp)))
                }
            }
        }
        if (onTakePhoto != null) {
            item {
                OutlinedButton(onClick = onTakePhoto, modifier = Modifier.size(72.dp), contentPadding = PaddingValues(0.dp)) {
                    Icon(Icons.Default.CameraAlt, contentDescription = "Ta bilde")
                }
            }
        }
    }
    viewing?.let { photo ->
        Dialog(onDismissRequest = { viewing = null }) {
            Column(Modifier.background(MaterialTheme.colorScheme.surface).padding(8.dp)) {
                val path = photo.localPath
                if (path != null && File(path).exists()) {
                    AsyncImage(model = File(path), contentDescription = null, modifier = Modifier.fillMaxWidth())
                } else {
                    Text("Bildet er ikke lastet ned ennå. Det hentes ved neste synk.")
                }
                photo.transferError?.let { Text("Feil: $it", color = MaterialTheme.colorScheme.error) }
                TextButton(onClick = { viewing = null }, modifier = Modifier.align(Alignment.End)) { Text("Lukk") }
            }
        }
    }
    deleting?.let { photo ->
        ConfirmDialog("Slette bilde?", "Bildet fjernes fra kontrollen/avviket.", "Slett",
            onConfirm = { onDelete?.invoke(photo) }, onDismiss = { deleting = null })
    }
}

/**
 * Velg bilde fra galleriet (f.eks. IR-bilde overført fra termografikamera).
 * Bildet kopieres til en midlertidig fil og går deretter samme vei som kamerabilder.
 */
@Composable
fun rememberGalleryPick(newFile: () -> File, onPicked: (tag: String, file: File) -> Unit): (tag: String) -> Unit {
    val context = LocalContext.current
    var pendingTag by rememberSaveable { mutableStateOf<String?>(null) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        val tag = pendingTag
        pendingTag = null
        if (uri != null && tag != null) {
            val file = newFile()
            runCatching {
                context.contentResolver.openInputStream(uri)?.use { input -> file.outputStream().use { input.copyTo(it) } }
            }
            if (file.length() > 0) onPicked(tag, file) else file.delete()
        }
    }
    return { tag ->
        pendingTag = tag
        launcher.launch("image/*")
    }
}
