package no.oystein.internkontroll.ui.master

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import no.oystein.internkontroll.data.local.BuildingEntity
import no.oystein.internkontroll.data.local.CustomerEntity
import no.oystein.internkontroll.data.local.Discipline
import no.oystein.internkontroll.data.local.InstallationEntity
import no.oystein.internkontroll.data.repo.AuthRepository
import no.oystein.internkontroll.data.repo.CurrentUser
import no.oystein.internkontroll.data.repo.MasterDataRepository
import no.oystein.internkontroll.data.repo.AttachmentOwner
import no.oystein.internkontroll.data.repo.AttachmentRepository
import no.oystein.internkontroll.ui.components.PhotoStrip
import no.oystein.internkontroll.ui.components.rememberPhotoCapture
import no.oystein.internkontroll.sync.SyncStatusRepository
import no.oystein.internkontroll.ui.components.AppScaffold
import no.oystein.internkontroll.ui.components.BaseViewModel
import no.oystein.internkontroll.ui.components.CenteredText
import no.oystein.internkontroll.ui.components.ConfirmDialog
import no.oystein.internkontroll.ui.components.DropdownField
import no.oystein.internkontroll.ui.components.EmptyText
import no.oystein.internkontroll.ui.components.SectionTitle
import no.oystein.internkontroll.ui.components.SyncAction
import no.oystein.internkontroll.ui.components.TextFieldRow
import javax.inject.Inject

// =============================================================================== Kundeliste

@HiltViewModel
class CustomerListViewModel @Inject constructor(
    repo: MasterDataRepository,
    user: CurrentUser,
    sync: SyncStatusRepository,
    private val auth: AuthRepository,
    private val themePrefs: no.oystein.internkontroll.ui.theme.ThemePrefs,
) : BaseViewModel() {
    val themeMode = themePrefs.mode
    fun setTheme(m: no.oystein.internkontroll.ui.theme.ThemeMode) = themePrefs.set(m)
    val query = MutableStateFlow("")

    @OptIn(ExperimentalCoroutinesApi::class)
    val customers = query.flatMapLatest { repo.customers(it) }.state(emptyList())
    val profile = user.profile.state(null)
    val authProblem = sync.authProblem
    val lastSync = sync.status.map { it.lastSuccess }.state(null)
    val pendingChanges = sync.status.map { it.pendingChanges + it.pendingUploads }.state(0)

    fun signOut() = launchSafe { auth.signOut() }
}

@Composable
fun CustomerListScreen(
    onOpen: (String) -> Unit,
    onNew: () -> Unit,
    onSync: () -> Unit,
    onRelogin: () -> Unit,
    vm: CustomerListViewModel = hiltViewModel(),
) {
    val customers by vm.customers.collectAsState()
    val query by vm.query.collectAsState()
    val profile by vm.profile.collectAsState()
    val authProblem by vm.authProblem.collectAsState()
    val lastSync by vm.lastSync.collectAsState()
    val pending by vm.pendingChanges.collectAsState()
    var menu by remember { mutableStateOf(false) }
    var confirmLogout by remember { mutableStateOf(false) }
    var choosingTheme by remember { mutableStateOf(false) }
    val themeMode by vm.themeMode.collectAsState()

    AppScaffold(
        title = "Kunder",
        message = vm.message,
        actions = {
            SyncAction(onSync)
            IconButton(onClick = { menu = true }) { Icon(Icons.Default.MoreVert, "Meny") }
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                profile?.let { DropdownMenuItem(text = { Text("${it.displayName} (${it.role})") }, onClick = {}, enabled = false) }
                DropdownMenuItem(text = { Text("Utseende: ${themeMode.label}") }, onClick = { menu = false; choosingTheme = true })
                DropdownMenuItem(text = { Text("Logg ut") }, onClick = { menu = false; confirmLogout = true })
            }
        },
        floatingActionButton = {
            if (profile?.orgId != null) FloatingActionButton(onClick = onNew) { Icon(Icons.Default.Add, "Ny kunde") }
        },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            if (authProblem) {
                Card(Modifier.fillMaxWidth().padding(8.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text("Innloggingen er utløpt. Endringene dine er lagret lokalt, men synkes ikke før du logger inn igjen.")
                        TextButton(onClick = onRelogin) { Text("Logg inn på nytt") }
                    }
                }
            }
            if (profile != null && profile?.orgId == null) {
                Card(Modifier.fillMaxWidth().padding(8.dp)) {
                    Text("Brukeren din er ikke knyttet til en organisasjon. Be admin legge deg til (se README).",
                        Modifier.padding(12.dp))
                }
            }
            OutlinedTextField(
                value = query, onValueChange = { vm.query.value = it },
                leadingIcon = { Icon(Icons.Default.Search, null) },
                placeholder = { Text("Søk kunde") }, singleLine = true,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp),
            )
            if (customers.isEmpty()) {
                CenteredText(
                    when {
                        query.isNotBlank() -> "Ingen treff"
                        lastSync == null -> "Ingen data ennå. Trykk på synk-ikonet øverst og «Synkroniser nå» for å hente data (krever nett)."
                        else -> "Ingen kunder ennå"
                    },
                )
            } else {
                LazyColumn {
                    items(customers, key = { it.id }) { c ->
                        ListItem(
                            headlineContent = { Text(c.name) },
                            supportingContent = { listOfNotNull(c.contactName, c.contactPhone).joinToString(" · ").takeIf { it.isNotBlank() }?.let { Text(it) } },
                            trailingContent = { if (c.dirty) Text("Ikke synket", style = MaterialTheme.typography.labelSmall) },
                            modifier = Modifier.clickable { onOpen(c.id) },
                        )
                        HorizontalDivider()
                    }
                }
            }
        }
    }
    if (choosingTheme) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { choosingTheme = false },
            title = { Text("Utseende") },
            text = {
                Column {
                    no.oystein.internkontroll.ui.theme.ThemeMode.entries.forEach { m ->
                        Row(
                            Modifier.fillMaxWidth().clickable { vm.setTheme(m); choosingTheme = false }.padding(vertical = 4.dp),
                            verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
                        ) {
                            androidx.compose.material3.RadioButton(selected = themeMode == m, onClick = { vm.setTheme(m); choosingTheme = false })
                            Text(m.label)
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { choosingTheme = false }) { Text("Lukk") } },
        )
    }
    if (confirmLogout) {
        ConfirmDialog(
            "Logge ut?",
            if (pending > 0) "Du har $pending endringer/bilder som ikke er synket. De beholdes på enheten og synkes når du logger inn igjen med samme bruker – men slettes hvis en annen bruker logger inn."
            else "Lokale data beholdes på enheten.",
            "Logg ut", onConfirm = vm::signOut, onDismiss = { confirmLogout = false },
        )
    }
}

// =============================================================================== Kunde → bygg

@HiltViewModel
class CustomerDetailViewModel @Inject constructor(
    handle: SavedStateHandle,
    repo: MasterDataRepository,
) : BaseViewModel() {
    val id: String = checkNotNull(handle["id"])
    val customer = repo.customer(id).state(null)
    val buildings = repo.buildings(id).state(emptyList())
}

@Composable
fun CustomerDetailScreen(
    onBack: () -> Unit,
    onEdit: (String) -> Unit,
    onOpenBuilding: (String) -> Unit,
    onNewBuilding: (String) -> Unit,
    onSync: () -> Unit,
    vm: CustomerDetailViewModel = hiltViewModel(),
) {
    val customer by vm.customer.collectAsState()
    val buildings by vm.buildings.collectAsState()
    AppScaffold(
        title = customer?.name ?: "Kunde",
        onBack = onBack,
        actions = {
            SyncAction(onSync)
            IconButton(onClick = { onEdit(vm.id) }) { Icon(Icons.Default.Edit, "Rediger kunde") }
        },
        floatingActionButton = { FloatingActionButton(onClick = { onNewBuilding(vm.id) }) { Icon(Icons.Default.Add, "Nytt bygg") } },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            item {
                customer?.let { c ->
                    listOfNotNull(
                        c.orgNo?.let { "Org.nr: $it" },
                        c.contactName?.let { "Kontakt: $it" },
                        c.contactPhone, c.contactEmail, c.notes,
                    ).forEach { Text(it, style = MaterialTheme.typography.bodyMedium) }
                }
                SectionTitle("Bygg")
                if (buildings.isEmpty()) EmptyText("Ingen bygg registrert")
            }
            items(buildings, key = { it.id }) { b ->
                ListItem(
                    headlineContent = { Text(b.name) },
                    supportingContent = { listOfNotNull(b.address, listOfNotNull(b.postalCode, b.city).joinToString(" ").ifBlank { null }).joinToString(", ").takeIf { it.isNotBlank() }?.let { Text(it) } },
                    modifier = Modifier.clickable { onOpenBuilding(b.id) },
                )
                HorizontalDivider()
            }
        }
    }
}

// =============================================================================== Bygg → anlegg

@HiltViewModel
class BuildingDetailViewModel @Inject constructor(
    handle: SavedStateHandle,
    repo: MasterDataRepository,
    private val attachments: AttachmentRepository,
) : BaseViewModel() {
    val id: String = checkNotNull(handle["id"])
    val building = repo.building(id).state(null)
    val installations = repo.installations(id).state(emptyList())
    /** Forsidebilde til kontrollrapporten – det nyeste brukes. */
    val covers = attachments.coversForBuilding(id).state(emptyList())

    fun newCaptureFile(): java.io.File = attachments.newCaptureFile()
    fun addCover(file: java.io.File) = launchSafe {
        attachments.addPhoto(AttachmentOwner.Building(id), file, kind = "forside")
        message.value = "Forsidebildet er lagret (lastes opp ved neste synk)"
    }
    fun deletePhoto(a: no.oystein.internkontroll.data.local.AttachmentEntity) = launchSafe { attachments.delete(a) }
}

@Composable
fun BuildingDetailScreen(
    onBack: () -> Unit,
    onEdit: (String) -> Unit,
    onOpenInstallation: (String) -> Unit,
    onNewInstallation: (String) -> Unit,
    onSync: () -> Unit,
    vm: BuildingDetailViewModel = hiltViewModel(),
) {
    val building by vm.building.collectAsState()
    val installations by vm.installations.collectAsState()
    val covers by vm.covers.collectAsState()
    val capture = rememberPhotoCapture(vm::newCaptureFile) { _, f -> vm.addCover(f) }
    AppScaffold(
        title = building?.name ?: "Bygg",
        onBack = onBack,
        message = vm.message,
        actions = {
            SyncAction(onSync)
            IconButton(onClick = { onEdit(vm.id) }) { Icon(Icons.Default.Edit, "Rediger bygg") }
        },
        floatingActionButton = { FloatingActionButton(onClick = { onNewInstallation(vm.id) }) { Icon(Icons.Default.Add, "Nytt anlegg") } },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            item {
                building?.let { b ->
                    listOfNotNull(b.address, listOfNotNull(b.postalCode, b.city).joinToString(" ").ifBlank { null },
                        b.gnrBnr?.let { "Gnr/bnr: $it" }, b.notes)
                        .forEach { Text(it, style = MaterialTheme.typography.bodyMedium) }
                }
                SectionTitle("Forsidebilde (rapport)")
                PhotoStrip(covers.take(1), onTakePhoto = { capture("cover") }, onDelete = vm::deletePhoto)
                SectionTitle("Anlegg")
                if (installations.isEmpty()) EmptyText("Ingen anlegg registrert")
            }
            items(installations, key = { it.id }) { i ->
                ListItem(
                    headlineContent = { Text(i.name) },
                    overlineContent = { Text(Discipline.label(i.discipline)) },
                    supportingContent = { listOfNotNull(i.manufacturer, i.model, i.location).joinToString(" · ").takeIf { it.isNotBlank() }?.let { Text(it) } },
                    modifier = Modifier.clickable { onOpenInstallation(i.id) },
                )
                HorizontalDivider()
            }
        }
    }
}

// =============================================================================== Skjema: felles

/**
 * Felles redigeringsmodell: laster eksisterende rad eller lager ny, holder utkastet
 * i minnet og lagrer til Room ved «Lagre».
 */
abstract class EditViewModel<E : Any>(private val user: CurrentUser) : BaseViewModel() {
    val draft = MutableStateFlow<E?>(null)
    val saved = MutableStateFlow(false)
    val isAdmin = user.profile.map { it?.role == "admin" }.state(false)
    var isNew = false
        private set

    protected fun load(existing: suspend () -> E?, create: suspend () -> E) = launchSafe {
        val e = existing()
        isNew = e == null
        draft.value = e ?: create()
    }

    fun update(change: (E) -> E) { draft.value = draft.value?.let(change) }

    protected abstract suspend fun persist(entity: E)
    protected abstract suspend fun remove(entity: E)
    abstract fun validate(entity: E): String?

    fun save() = launchSafe {
        val e = draft.value ?: return@launchSafe
        validate(e)?.let { message.value = it; return@launchSafe }
        persist(e)
        saved.value = true
    }

    fun delete() = launchSafe {
        val e = draft.value ?: return@launchSafe
        remove(e)
        saved.value = true
    }
}

@Composable
fun <E : Any> EditScreen(
    newTitle: String,
    editTitle: String,
    vm: EditViewModel<E>,
    onDone: () -> Unit,
    fields: @Composable (E) -> Unit,
) {
    val draft by vm.draft.collectAsState()
    val saved by vm.saved.collectAsState()
    val isAdmin by vm.isAdmin.collectAsState()
    var confirmDelete by remember { mutableStateOf(false) }
    if (saved) { onDone(); vm.saved.value = false }
    AppScaffold(
        title = if (draft != null && vm.isNew) newTitle else editTitle,
        onBack = onDone,
        message = vm.message,
        actions = {
            // Sletting er kun for admin (håndheves også på server)
            if (isAdmin && !vm.isNew) IconButton(onClick = { confirmDelete = true }) { Icon(Icons.Default.Delete, "Slett") }
        },
    ) { padding ->
        val d = draft
        if (d == null) {
            CenteredText("Laster …", padding)
        } else {
            Column(Modifier.padding(padding).padding(16.dp).verticalScroll(rememberScrollState())) {
                fields(d)
                Button(onClick = vm::save, modifier = Modifier.fillMaxWidth().padding(top = 16.dp)) { Text("Lagre") }
            }
        }
    }
    if (confirmDelete) {
        ConfirmDialog("Slette?", "Raden markeres som slettet og forsvinner for alle brukere.", "Slett",
            onConfirm = vm::delete, onDismiss = { confirmDelete = false })
    }
}

private fun String.nullIfBlank() = ifBlank { null }

// =============================================================================== Skjema: kunde

@HiltViewModel
class CustomerEditViewModel @Inject constructor(
    handle: SavedStateHandle,
    private val repo: MasterDataRepository,
    user: CurrentUser,
) : EditViewModel<CustomerEntity>(user) {
    init {
        val id: String? = handle["id"]
        load({ id?.let { repo.customer(it).first() } }, { repo.newCustomer() })
    }
    override suspend fun persist(entity: CustomerEntity) = repo.save(entity).let {}
    override suspend fun remove(entity: CustomerEntity) = repo.delete(entity).let {}
    override fun validate(entity: CustomerEntity) = if (entity.name.isBlank()) "Navn må fylles ut" else null
}

@Composable
fun CustomerEditScreen(onDone: () -> Unit, vm: CustomerEditViewModel = hiltViewModel()) {
    EditScreen("Ny kunde", "Rediger kunde", vm, onDone) { c ->
        TextFieldRow("Navn *", c.name, { v -> vm.update { it.copy(name = v) } })
        TextFieldRow("Org.nr", c.orgNo, { v -> vm.update { it.copy(orgNo = v.nullIfBlank()) } }, keyboardType = KeyboardType.Number)
        TextFieldRow("Kontaktperson", c.contactName, { v -> vm.update { it.copy(contactName = v.nullIfBlank()) } })
        TextFieldRow("Telefon", c.contactPhone, { v -> vm.update { it.copy(contactPhone = v.nullIfBlank()) } }, keyboardType = KeyboardType.Phone)
        TextFieldRow("E-post", c.contactEmail, { v -> vm.update { it.copy(contactEmail = v.nullIfBlank()) } }, keyboardType = KeyboardType.Email)
        TextFieldRow("Fakturaadresse", c.invoiceAddress, { v -> vm.update { it.copy(invoiceAddress = v.nullIfBlank()) } }, singleLine = false)
        TextFieldRow("Notater", c.notes, { v -> vm.update { it.copy(notes = v.nullIfBlank()) } }, singleLine = false)
    }
}

// =============================================================================== Skjema: bygg

@HiltViewModel
class BuildingEditViewModel @Inject constructor(
    handle: SavedStateHandle,
    private val repo: MasterDataRepository,
    user: CurrentUser,
) : EditViewModel<BuildingEntity>(user) {
    init {
        val id: String? = handle["id"]
        val customerId: String? = handle["customerId"]
        load({ id?.let { repo.building(it).first() } }, { repo.newBuilding(checkNotNull(customerId)) })
    }
    override suspend fun persist(entity: BuildingEntity) = repo.save(entity).let {}
    override suspend fun remove(entity: BuildingEntity) = repo.delete(entity).let {}
    override fun validate(entity: BuildingEntity) = if (entity.name.isBlank()) "Navn må fylles ut" else null
}

@Composable
fun BuildingEditScreen(onDone: () -> Unit, vm: BuildingEditViewModel = hiltViewModel()) {
    EditScreen("Nytt bygg", "Rediger bygg", vm, onDone) { b ->
        TextFieldRow("Navn *", b.name, { v -> vm.update { it.copy(name = v) } })
        TextFieldRow("Adresse", b.address, { v -> vm.update { it.copy(address = v.nullIfBlank()) } })
        TextFieldRow("Postnr", b.postalCode, { v -> vm.update { it.copy(postalCode = v.nullIfBlank()) } }, keyboardType = KeyboardType.Number)
        TextFieldRow("Poststed", b.city, { v -> vm.update { it.copy(city = v.nullIfBlank()) } })
        TextFieldRow("Gnr/bnr", b.gnrBnr, { v -> vm.update { it.copy(gnrBnr = v.nullIfBlank()) } })
        TextFieldRow("Notater", b.notes, { v -> vm.update { it.copy(notes = v.nullIfBlank()) } }, singleLine = false)
    }
}

// =============================================================================== Skjema: anlegg

@HiltViewModel
class InstallationEditViewModel @Inject constructor(
    handle: SavedStateHandle,
    private val repo: MasterDataRepository,
    user: CurrentUser,
) : EditViewModel<InstallationEntity>(user) {
    init {
        val id: String? = handle["id"]
        val buildingId: String? = handle["buildingId"]
        load({ id?.let { repo.installation(it).first() } }, { repo.newInstallation(checkNotNull(buildingId)) })
    }
    override suspend fun persist(entity: InstallationEntity) = repo.save(entity).let {}
    override suspend fun remove(entity: InstallationEntity) = repo.delete(entity).let {}
    override fun validate(entity: InstallationEntity) = if (entity.name.isBlank()) "Navn må fylles ut" else null
}

@Composable
fun InstallationEditScreen(onDone: () -> Unit, vm: InstallationEditViewModel = hiltViewModel()) {
    EditScreen("Nytt anlegg", "Rediger anlegg", vm, onDone) { i ->
        DropdownField("Fag", Discipline.entries, Discipline.of(i.discipline), { it.label },
            { d -> vm.update { it.copy(discipline = d.key) } }, modifier = Modifier.fillMaxWidth())
        TextFieldRow("Navn * (f.eks. «Brannalarm, AutroSafe»)", i.name, { v -> vm.update { it.copy(name = v) } })
        TextFieldRow("Produsent", i.manufacturer, { v -> vm.update { it.copy(manufacturer = v.nullIfBlank()) } })
        TextFieldRow("Modell", i.model, { v -> vm.update { it.copy(model = v.nullIfBlank()) } })
        TextFieldRow("Serienummer", i.serialNo, { v -> vm.update { it.copy(serialNo = v.nullIfBlank()) } })
        TextFieldRow("Plassering", i.location, { v -> vm.update { it.copy(location = v.nullIfBlank()) } })
        TextFieldRow("Installasjonsår", i.installedYear?.toString(), { v -> vm.update { it.copy(installedYear = v.toIntOrNull()) } },
            keyboardType = KeyboardType.Number)
        TextFieldRow("Beskrivelse", i.description, { v -> vm.update { it.copy(description = v.nullIfBlank()) } }, singleLine = false)
    }
}
