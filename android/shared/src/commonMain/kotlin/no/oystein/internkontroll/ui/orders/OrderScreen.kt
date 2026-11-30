package no.oystein.internkontroll.ui.orders

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Replay
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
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
import androidx.compose.ui.unit.dp
import no.oystein.internkontroll.data.local.DeviationStatus
import no.oystein.internkontroll.data.repo.WorkOrderRepository
import no.oystein.internkontroll.ui.NavArgs
import no.oystein.internkontroll.ui.components.ActionBottomBar
import no.oystein.internkontroll.ui.components.ActionMenuDialog
import no.oystein.internkontroll.ui.components.BaseViewModel
import no.oystein.internkontroll.ui.components.DarkTopBar
import no.oystein.internkontroll.ui.components.MenuAction
import no.oystein.internkontroll.ui.components.formatDate
import no.oystein.internkontroll.ui.components.formatDateTime
import no.oystein.internkontroll.ui.home.DeviationRow
import no.oystein.internkontroll.ui.home.GroupHeader
import org.koin.compose.viewmodel.koinViewModel

class OrderViewModel(handle: NavArgs, private val repo: WorkOrderRepository) : BaseViewModel() {
    val id: String = checkNotNull(handle["id"])
    val order = repo.order(id).state(null)
    val deviations = repo.deviations(id).state(emptyList())

    fun close(comment: String, closeDeviations: Boolean) = launchSafe {
        order.value?.let { repo.close(it, comment, closeDeviations); message.value = "Ordren er lukket. Trykk synk for å sende." }
    }

    fun reopen() = launchSafe { order.value?.let { repo.reopen(it) } }
}

/** Ordre for utbedring: avvikene i ordren, og lukking med kommentar. */
@Composable
fun OrderScreen(onBack: () -> Unit, onNavigate: (String) -> Unit, onSync: () -> Unit, vm: OrderViewModel = koinViewModel()) {
    val order by vm.order.collectAsState()
    val deviations by vm.deviations.collectAsState()
    val snackbar = remember { SnackbarHostState() }
    val msg by vm.message.collectAsState()
    LaunchedEffect(msg) { msg?.let { snackbar.showSnackbar(it); vm.message.value = null } }
    var menu by remember { mutableStateOf(false) }
    var closing by remember { mutableStateOf(false) }
    val o = order
    val open = deviations.count { it.deviation.status != DeviationStatus.LUKKET }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = { DarkTopBar(title = o?.let { "${it.label} ${it.title}" } ?: "Ordre", onBack = onBack) },
        bottomBar = { ActionBottomBar(onMenu = { menu = true }) },
    ) { padding ->
        if (o == null) {
            Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.Center) { Text("Laster …") }
            return@Scaffold
        }
        LazyColumn(Modifier.padding(padding).fillMaxSize()) {
            item {
                Card(Modifier.fillMaxWidth().padding(12.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text(if (o.status == "lukket") "Lukket ${formatDateTime(o.closedAt)}" else "$open av ${deviations.size} avvik er åpne",
                            style = MaterialTheme.typography.titleMedium)
                        o.dueDate?.let { Text("Frist: ${formatDate(it)}") }
                        o.description?.let { Text(it, modifier = Modifier.padding(top = 6.dp)) }
                        o.closingComment?.let { Text("Kommentar ved lukking: $it", modifier = Modifier.padding(top = 6.dp)) }
                        Text("Åpne et avvik for å registrere utbedring (kommentar, bilder og status).",
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 6.dp))
                    }
                }
            }
            item { GroupHeader("Avvik i ordren", deviations.size, collapsed = false) {} }
            items(deviations, key = { it.deviation.id }) { d -> DeviationRow(d) { onNavigate("deviation/${d.deviation.id}") } }
        }
    }

    if (menu && o != null) {
        ActionMenuDialog(
            listOf(
                if (o.status == "lukket") MenuAction("Gjenåpne ordren", Icons.Default.Replay, onClick = vm::reopen)
                else MenuAction("Lukk ordren", Icons.Default.CheckCircle, onClick = { closing = true }),
                MenuAction("Synkroniser", Icons.Default.Sync, dividerBefore = true, onClick = onSync),
            ),
            onDismiss = { menu = false },
        )
    }
    if (closing) {
        var comment by remember { mutableStateOf("") }
        var closeAll by remember { mutableStateOf(true) }
        AlertDialog(
            onDismissRequest = { closing = false },
            title = { Text("Lukk ordre") },
            text = {
                Column {
                    OutlinedTextField(comment, { comment = it }, label = { Text("Kommentar") }, minLines = 3, modifier = Modifier.fillMaxWidth())
                    if (open > 0) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 8.dp)) {
                            Checkbox(closeAll, { closeAll = it })
                            Text("Lukk også $open avvik som er åpne (med kommentaren over)")
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { closing = false; vm.close(comment, closeAll) }) { Text("Lukk ordre") } },
            dismissButton = { TextButton(onClick = { closing = false }) { Text("Avbryt") } },
        )
    }
}
