package no.oystein.internkontroll.ui.sync

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import dagger.hilt.android.lifecycle.HiltViewModel
import no.oystein.internkontroll.sync.SyncStatus
import no.oystein.internkontroll.sync.SyncStatusRepository
import no.oystein.internkontroll.ui.components.AppScaffold
import no.oystein.internkontroll.ui.components.BaseViewModel
import no.oystein.internkontroll.ui.components.EmptyText
import no.oystein.internkontroll.ui.components.SectionTitle
import no.oystein.internkontroll.ui.components.formatDateTime
import javax.inject.Inject

@HiltViewModel
class SyncStatusViewModel @Inject constructor(private val repo: SyncStatusRepository) : BaseViewModel() {
    val status = repo.status.state(SyncStatus(0, 0, 0, false, null))
    val runs = repo.runs.state(emptyList())
    val conflicts = repo.conflicts.state(emptyList())
    val rowErrors = repo.rowErrors.state(emptyList())
    val failedUploads = repo.failedUploads.state(emptyList())
    val authProblem = repo.authProblem

    fun syncNow() = repo.syncNow()
    fun retryFailed() = launchSafe { repo.retryFailed() }
}

private fun outcomeLabel(o: String) = when (o) {
    "OK" -> "OK"
    "PARTIAL" -> "Delvis (noen rader feilet)"
    "NETWORK_ERROR" -> "Ingen nett"
    "AUTH_ERROR" -> "Innlogging utløpt"
    else -> "Feilet"
}

@Composable
fun SyncStatusScreen(onBack: () -> Unit, vm: SyncStatusViewModel = hiltViewModel()) {
    val s by vm.status.collectAsState()
    val runs by vm.runs.collectAsState()
    val conflicts by vm.conflicts.collectAsState()
    val errors by vm.rowErrors.collectAsState()
    val failed by vm.failedUploads.collectAsState()
    val authProblem by vm.authProblem.collectAsState()

    AppScaffold(title = "Synkstatus", onBack = onBack, message = vm.message) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            item {
                Card(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
                    Column(Modifier.padding(16.dp)) {
                        Text("Ventende endringer: ${s.pendingChanges}", style = MaterialTheme.typography.titleMedium)
                        Text("Bilder som venter på opplasting: ${s.pendingUploads}")
                        Text("Bilder som venter på nedlasting: ${s.pendingDownloads}")
                        Text("Siste vellykkede synk: ${formatDateTime(s.lastSuccess?.finishedAt)}")
                        if (authProblem) Text("Innloggingen er utløpt – logg ut og inn igjen.", color = MaterialTheme.colorScheme.error)
                        Text("Synkronisering skjer kun når du trykker på knappen.", style = MaterialTheme.typography.bodySmall)
                        runs.firstOrNull()?.takeIf { it.outcome == "NETWORK_ERROR" }?.let {
                            Text("Siste forsøk feilet: ingen nett. Prøv igjen når du har dekning.", color = MaterialTheme.colorScheme.error)
                        }
                        Button(onClick = vm::syncNow, enabled = !s.running, modifier = Modifier.padding(top = 12.dp)) {
                            if (s.running) CircularProgressIndicator(Modifier.padding(2.dp)) else Text("Synkroniser nå")
                        }
                    }
                }
            }
            if (failed.isNotEmpty()) {
                item {
                    SectionTitle("Bilder som ikke kunne lastes opp (${failed.size})")
                    failed.forEach { Text("• ${it.transferError ?: "Ukjent feil"}", style = MaterialTheme.typography.bodySmall) }
                    OutlinedButton(onClick = vm::retryFailed) { Text("Prøv igjen") }
                }
            }
            item {
                SectionTitle("Feil på rader (${errors.size})")
                if (errors.isEmpty()) EmptyText("Ingen")
            }
            items(errors) { e ->
                ListItem(headlineContent = { Text(e.message) }, supportingContent = { Text("${e.tableName} · ${e.rowId.take(8)}") })
            }
            item { SectionTitle("Siste synkroniseringer") }
            items(runs, key = { it.id }) { r ->
                ListItem(
                    headlineContent = { Text("${formatDateTime(r.finishedAt)} – ${outcomeLabel(r.outcome)}") },
                    supportingContent = {
                        Text("Sendt ${r.pushed} · hentet ${r.pulled} · bilder opp ${r.uploads}/ned ${r.downloads} · konflikter ${r.conflicts}" +
                            (r.message?.let { "\n$it" } ?: ""))
                    },
                )
            }
            item {
                SectionTitle("Konflikter (${conflicts.size})")
                Text("Ved samtidige endringer vinner den siste endringen. Konflikter logges her.",
                    style = MaterialTheme.typography.bodySmall)
                if (conflicts.isEmpty()) EmptyText("Ingen konflikter")
            }
            items(conflicts, key = { it.id }) { c ->
                ListItem(
                    headlineContent = { Text(if (c.resolution == "SERVER_WON") "Serverens versjon beholdt" else "Din versjon beholdt") },
                    supportingContent = { Text("${c.tableName} · ${c.rowId.take(8)} · ${formatDateTime(c.at)}") },
                )
            }
        }
    }
}
