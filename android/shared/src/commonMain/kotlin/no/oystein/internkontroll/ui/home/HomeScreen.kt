package no.oystein.internkontroll.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Apartment
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Palette
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material.icons.filled.Build
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Card
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import no.oystein.internkontroll.data.local.AppDatabase
import no.oystein.internkontroll.data.local.DeviationCard
import no.oystein.internkontroll.data.local.DeviationStatus
import no.oystein.internkontroll.data.local.Discipline
import no.oystein.internkontroll.data.local.InspectionCard
import no.oystein.internkontroll.data.local.WorkOrderCard
import no.oystein.internkontroll.data.local.category
import no.oystein.internkontroll.data.local.controlNumber
import no.oystein.internkontroll.data.local.shortPlanned
import no.oystein.internkontroll.data.repo.AuthRepository
import no.oystein.internkontroll.data.repo.CurrentUser
import no.oystein.internkontroll.data.repo.InspectionRepository
import no.oystein.internkontroll.data.repo.WorkOrderRepository
import no.oystein.internkontroll.platform.fileExists
import no.oystein.internkontroll.sync.SyncStatus
import no.oystein.internkontroll.sync.SyncStatusRepository
import no.oystein.internkontroll.ui.components.ActionBottomBar
import no.oystein.internkontroll.ui.components.ActionMenuDialog
import no.oystein.internkontroll.ui.components.BaseViewModel
import no.oystein.internkontroll.ui.components.ConfirmDialog
import no.oystein.internkontroll.ui.components.DarkTopBar
import no.oystein.internkontroll.ui.components.MenuAction
import no.oystein.internkontroll.ui.components.formatDate
import no.oystein.internkontroll.ui.theme.AvvikColor
import no.oystein.internkontroll.ui.theme.HeaderColor
import no.oystein.internkontroll.ui.theme.OnHeaderColor
import no.oystein.internkontroll.ui.theme.ThemeMode
import no.oystein.internkontroll.ui.theme.ThemePrefs
import org.koin.compose.viewmodel.koinViewModel

// =============================================================================== ViewModel

@OptIn(ExperimentalCoroutinesApi::class)
class HomeViewModel(
    user: CurrentUser,
    inspections: InspectionRepository,
    orders: WorkOrderRepository,
    sync: SyncStatusRepository,
    db: AppDatabase,
    private val auth: AuthRepository,
    private val themePrefs: ThemePrefs,
) : BaseViewModel() {
    val profile = user.profile.state(null)
    private val userId = user.profile.map { it?.id }
    val orgName = db.organizations().observeFirst().map { it?.name }.state(null)
    val inspections = userId.flatMapLatest { id -> if (id == null) flowOf(emptyList()) else inspections.mine(id) }.state(emptyList())
    val orders = userId.flatMapLatest { id -> if (id == null) flowOf(emptyList()) else orders.mine(id) }.state(emptyList())
    val deviations = userId.flatMapLatest { id -> if (id == null) flowOf(emptyList()) else orders.myOpenDeviations(id) }.state(emptyList())
    val syncStatus = sync.status.state(SyncStatus(0, 0, 0, false, null))
    val authProblem = sync.authProblem
    val themeMode = themePrefs.mode
    val query = MutableStateFlow("")

    fun setTheme(m: ThemeMode) = themePrefs.set(m)
    fun signOut() = launchSafe { auth.signOut() }
}

// =============================================================================== Skjerm

/**
 * Startskjerm som i Norik: «Kontroller» (mine, gruppert per kunde) og «Tiltak»
 * (mine ordre og åpne avvik jeg har registrert). Utbedrer ser bare Tiltak.
 */
@Composable
fun HomeScreen(
    onOpenInspection: (String) -> Unit,
    onOpenDeviation: (String) -> Unit,
    onOpenOrder: (String) -> Unit,
    onCustomers: () -> Unit,
    onSync: () -> Unit,
    onRelogin: () -> Unit,
    vm: HomeViewModel = koinViewModel(),
) {
    val profile by vm.profile.collectAsState()
    val orgName by vm.orgName.collectAsState()
    val inspections by vm.inspections.collectAsState()
    val orders by vm.orders.collectAsState()
    val deviations by vm.deviations.collectAsState()
    val sync by vm.syncStatus.collectAsState()
    val authProblem by vm.authProblem.collectAsState()
    val themeMode by vm.themeMode.collectAsState()
    val query by vm.query.collectAsState()
    val isUtbedrer = profile?.role == "utbedrer"
    var tab by rememberSaveable { mutableStateOf(0) }
    val activeTab = if (isUtbedrer) 1 else tab
    var menu by remember { mutableStateOf(false) }
    var searching by remember { mutableStateOf(false) }
    var choosingTheme by remember { mutableStateOf(false) }
    var confirmLogout by remember { mutableStateOf(false) }
    val snackbar = remember { SnackbarHostState() }
    val msg by vm.message.collectAsState()
    LaunchedEffect(msg) { msg?.let { snackbar.showSnackbar(it); vm.message.value = null } }

    val q = query.trim().lowercase()
    val shownInspections = inspections.filter { c ->
        q.isEmpty() || listOfNotNull(c.inspection.title, c.customerName, c.buildingName, c.installationName, c.inspection.controlNumber)
            .any { it.lowercase().contains(q) }
    }
    val shownDeviations = deviations.filter { d ->
        q.isEmpty() || listOfNotNull(d.deviation.title, d.customerName, d.buildingName, d.installationName).any { it.lowercase().contains(q) }
    }
    val shownOrders = orders.filter { o ->
        q.isEmpty() || listOfNotNull(o.order.title, o.order.label, o.customerName, o.buildingName).any { it.lowercase().contains(q) }
    }
    val openOrders = orders.count { it.order.status == "apen" }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            Column {
                DarkTopBar(
                    title = orgName ?: "Internkontroll",
                    navigationIcon = { IconButton(onClick = { menu = true }) { Icon(Icons.Default.Menu, "Meny") } },
                )
                if (!isUtbedrer) {
                    TabRow(selectedTabIndex = activeTab, containerColor = MaterialTheme.colorScheme.surface) {
                        Tab(selected = activeTab == 0, onClick = { tab = 0 }, text = { Text("Kontroller ${inspections.size}") })
                        Tab(selected = activeTab == 1, onClick = { tab = 1 }, text = { Text("Tiltak ${deviations.size + openOrders}") })
                    }
                } else {
                    Box(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).padding(14.dp)) {
                        Text("Mine ordre og avvik", style = MaterialTheme.typography.titleSmall)
                    }
                }
                if (searching) {
                    OutlinedTextField(
                        value = query, onValueChange = { vm.query.value = it }, singleLine = true,
                        placeholder = { Text("Søk") }, leadingIcon = { Icon(Icons.Default.Search, null) },
                        trailingIcon = { IconButton(onClick = { vm.query.value = ""; searching = false }) { Icon(Icons.Default.Close, "Lukk søk") } },
                        modifier = Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
        },
        bottomBar = {
            ActionBottomBar(
                onMenu = { menu = true },
                left = {
                    IconButton(onClick = onSync) {
                        val pending = sync.pendingChanges + sync.pendingUploads
                        BadgedBox(badge = { if (pending > 0) Badge { Text(if (pending > 99) "99+" else "$pending") } }) {
                            Icon(Icons.Default.Sync, "Synkroniser")
                        }
                    }
                },
                right = { IconButton(onClick = { searching = !searching }) { Icon(Icons.Default.Search, "Søk") } },
            )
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
                    Text("Brukeren din er ikke knyttet til en organisasjon. Be admin legge deg til.", Modifier.padding(12.dp))
                }
            }
            when (activeTab) {
                0 -> InspectionList(shownInspections, sync.lastSuccess == null, onOpenInspection)
                else -> MeasuresList(shownOrders, shownDeviations, isUtbedrer, sync.lastSuccess == null, onOpenOrder, onOpenDeviation)
            }
        }
    }

    if (menu) {
        ActionMenuDialog(
            listOfNotNull(
                MenuAction("Synkroniser", Icons.Default.Sync, onClick = onSync),
                if (!isUtbedrer) MenuAction("Kunder og anlegg", Icons.Default.Business, onClick = onCustomers) else null,
                MenuAction("Utseende: ${themeMode.label}", Icons.Default.Palette, dividerBefore = true, onClick = { choosingTheme = true }),
                MenuAction("Logg ut${profile?.let { " (${it.displayName})" } ?: ""}", Icons.Default.Logout, onClick = { confirmLogout = true }),
            ),
            onDismiss = { menu = false },
        )
    }
    if (choosingTheme) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { choosingTheme = false },
            title = { Text("Utseende") },
            text = {
                Column {
                    ThemeMode.entries.forEach { m ->
                        Row(Modifier.fillMaxWidth().clickable { vm.setTheme(m); choosingTheme = false }.padding(vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically) {
                            RadioButton(selected = themeMode == m, onClick = { vm.setTheme(m); choosingTheme = false })
                            Text(m.label)
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { choosingTheme = false }) { Text("Lukk") } },
        )
    }
    if (confirmLogout) {
        val pending = sync.pendingChanges + sync.pendingUploads
        ConfirmDialog(
            "Logge ut?",
            if (pending > 0) "Du har $pending endringer/bilder som ikke er synket. De beholdes på enheten og synkes når du logger inn igjen med samme bruker – men slettes hvis en annen bruker logger inn."
            else "Lokale data beholdes på enheten.",
            "Logg ut", onConfirm = vm::signOut, onDismiss = { confirmLogout = false },
        )
    }
}

// =============================================================================== Kontroller

@Composable
private fun InspectionList(list: List<InspectionCard>, neverSynced: Boolean, onOpen: (String) -> Unit) {
    if (list.isEmpty()) {
        EmptyState(
            if (neverSynced) "Ingen data ennå. Trykk på synk-knappen nederst til venstre for å hente kontrollene dine (krever nett)."
            else "Ingen kontroller tildelt deg. Kontroller planlegges på nettsiden, eller startes fra «Kunder og anlegg» i menyen.",
        )
        return
    }
    val collapsed = remember { mutableStateListOf<String>() }
    val groups = list.groupBy { it.customerName ?: "Uten kunde" }
    LazyColumn(Modifier.fillMaxSize()) {
        groups.forEach { (customer, cards) ->
            item(key = "g-$customer") {
                GroupHeader(customer, cards.size, customer in collapsed) {
                    if (customer in collapsed) collapsed.remove(customer) else collapsed.add(customer)
                }
            }
            if (customer !in collapsed) {
                items(cards, key = { it.inspection.id }) { c -> InspectionRow(c) { onOpen(c.inspection.id) } }
            }
        }
    }
}

@Composable
fun GroupHeader(title: String, count: Int, collapsed: Boolean, onToggle: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant).clickable(onClick = onToggle).padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(if (collapsed) Icons.Default.ExpandMore else Icons.Default.ExpandLess, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(title, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
        Text("$count", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    HorizontalDivider()
}

@Composable
private fun InspectionRow(c: InspectionCard, onClick: () -> Unit) {
    val i = c.inspection
    Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).clickable(onClick = onClick).padding(10.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Thumbnail(c.coverPath)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            val title = listOfNotNull(i.controlNumber.takeIf { it != "–" }, i.title ?: Discipline.label(c.discipline.orEmpty())).joinToString(" ")
            Text(title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(c.buildingName ?: c.installationName ?: "", style = MaterialTheme.typography.bodySmall, fontStyle = FontStyle.Italic,
                color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(if (i.status == "planlagt") "Planlagt" else "${c.percentDone}% ferdig", style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                i.shortPlanned?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                if (c.deviationCount > 0) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.ErrorOutline, "Avvik", tint = AvvikColor, modifier = Modifier.size(14.dp))
                        Text(" ${c.deviationCount}", style = MaterialTheme.typography.labelMedium, color = AvvikColor)
                    }
                }
                if (i.dirty) Text("Ikke synket", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.tertiary)
            }
        }
    }
    HorizontalDivider()
}

@Composable
fun Thumbnail(path: String?, size: Int = 64) {
    Box(
        Modifier.size(size.dp).clip(RoundedCornerShape(6.dp)).background(MaterialTheme.colorScheme.surfaceVariant),
        contentAlignment = Alignment.Center,
    ) {
        if (fileExists(path)) {
            AsyncImage(model = path, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        } else {
            Icon(Icons.Default.Apartment, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

// =============================================================================== Tiltak

@Composable
private fun MeasuresList(
    orders: List<WorkOrderCard>,
    deviations: List<DeviationCard>,
    isUtbedrer: Boolean,
    neverSynced: Boolean,
    onOpenOrder: (String) -> Unit,
    onOpenDeviation: (String) -> Unit,
) {
    if (orders.isEmpty() && deviations.isEmpty()) {
        EmptyState(
            when {
                neverSynced -> "Ingen data ennå. Trykk på synk-knappen nederst til venstre (krever nett)."
                isUtbedrer -> "Ingen ordre tildelt deg. Ordre opprettes på nettsiden og vises her etter synk."
                else -> "Ingen åpne tiltak. Her vises åpne avvik du har registrert, og ordre der du er utførende."
            },
        )
        return
    }
    val collapsed = remember { mutableStateListOf<String>() }
    val myDeviations = deviations.filter { d -> orders.none { it.order.id == d.deviation.workOrderId && it.order.status == "apen" } }
    val groups = myDeviations.groupBy { listOfNotNull(it.customerName, it.buildingName).joinToString(" / ").ifBlank { "Uten sted" } }
    LazyColumn(Modifier.fillMaxSize()) {
        if (orders.isNotEmpty()) {
            item(key = "orders") { GroupHeader("Ordre", orders.size, "orders" in collapsed) { toggle(collapsed, "orders") } }
            if ("orders" !in collapsed) items(orders, key = { "o-" + it.order.id }) { o -> OrderRow(o) { onOpenOrder(o.order.id) } }
        }
        groups.forEach { (place, list) ->
            item(key = "d-$place") { GroupHeader(place, list.size, place in collapsed) { toggle(collapsed, place) } }
            if (place !in collapsed) items(list, key = { it.deviation.id }) { d -> DeviationRow(d) { onOpenDeviation(d.deviation.id) } }
        }
    }
}

private fun toggle(list: MutableList<String>, key: String) { if (key in list) list.remove(key) else list.add(key) }

@Composable
private fun OrderRow(o: WorkOrderCard, onClick: () -> Unit) {
    val w = o.order
    Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).clickable(onClick = onClick).padding(12.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(40.dp).background(HeaderColor, RoundedCornerShape(8.dp)), contentAlignment = Alignment.Center) {
            Icon(Icons.Default.Build, null, tint = OnHeaderColor, modifier = Modifier.size(20.dp))
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text("${w.label} ${w.title}", style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            listOfNotNull(o.customerName, o.buildingName).joinToString(" / ").takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, fontStyle = FontStyle.Italic, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(if (w.status == "lukket") "Lukket" else "${o.open} av ${o.total} åpne", style = MaterialTheme.typography.labelMedium,
                    color = if (w.status == "lukket") MaterialTheme.colorScheme.onSurfaceVariant else AvvikColor)
                w.dueDate?.let { Text("Frist ${formatDate(it)}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            }
        }
    }
    HorizontalDivider()
}

@Composable
fun DeviationRow(c: DeviationCard, onClick: () -> Unit) {
    val d = c.deviation
    val cat = d.category
    Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).clickable(onClick = onClick).padding(12.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text("${d.number?.let { "#$it " } ?: ""}${d.title}", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium,
                maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(listOfNotNull(c.installationName, cat.label, DeviationStatus.label(d.status)).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (d.dirty) Text("Ikke synket", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.tertiary)
    }
    HorizontalDivider()
}

@Composable
private fun EmptyState(text: String) {
    Box(Modifier.fillMaxSize().padding(32.dp), contentAlignment = Alignment.Center) {
        Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
    }
}
