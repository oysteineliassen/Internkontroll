package no.oystein.internkontroll.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.QuestionMark
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.Card
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import no.oystein.internkontroll.data.local.ResultValue
import no.oystein.internkontroll.ui.theme.AvvikColor
import no.oystein.internkontroll.ui.theme.HeaderColor
import no.oystein.internkontroll.ui.theme.IaColor
import no.oystein.internkontroll.ui.theme.IkColor
import no.oystein.internkontroll.ui.theme.OkColor
import no.oystein.internkontroll.ui.theme.OnHeaderColor

/** Mørk topplinje (som i Norik). */
@Composable
fun DarkTopBar(
    title: String,
    onBack: (() -> Unit)? = null,
    navigationIcon: (@Composable () -> Unit)? = null,
    actions: @Composable () -> Unit = {},
) {
    TopAppBar(
        colors = TopAppBarDefaults.topAppBarColors(
            containerColor = HeaderColor, titleContentColor = OnHeaderColor,
            navigationIconContentColor = OnHeaderColor, actionIconContentColor = OnHeaderColor,
        ),
        title = { Text(title, maxLines = 1, style = MaterialTheme.typography.titleLarge) },
        navigationIcon = {
            when {
                onBack != null -> IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Tilbake") }
                navigationIcon != null -> navigationIcon()
            }
        },
        actions = { actions() },
    )
}

/** Bunnlinje: valgfri knapp til venstre og høyre, «…»-meny i midten. */
@Composable
fun ActionBottomBar(
    onMenu: () -> Unit,
    left: (@Composable () -> Unit)? = null,
    right: (@Composable () -> Unit)? = null,
    centerIcon: ImageVector = Icons.Default.MoreHoriz,
    centerLabel: String = "Meny",
) {
    Surface(tonalElevation = 2.dp, shadowElevation = 6.dp, color = MaterialTheme.colorScheme.surface) {
        Row(
            Modifier.fillMaxWidth().navigationBarsPadding().height(64.dp).padding(horizontal = 24.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceEvenly,
        ) {
            Box(Modifier.width(56.dp), contentAlignment = Alignment.Center) { left?.invoke() }
            Box(
                Modifier.size(width = 64.dp, height = 46.dp).background(HeaderColor, RoundedCornerShape(12.dp)).clickable(onClick = onMenu),
                contentAlignment = Alignment.Center,
            ) { Icon(centerIcon, centerLabel, tint = OnHeaderColor) }
            Box(Modifier.width(56.dp), contentAlignment = Alignment.Center) { right?.invoke() }
        }
    }
}

/** Ett valg i «…»-menyen. */
data class MenuAction(
    val label: String,
    val icon: ImageVector? = null,
    val tint: Color? = null,
    val enabled: Boolean = true,
    /** Strek over valget (ny gruppe). */
    val dividerBefore: Boolean = false,
    val onClick: () -> Unit,
)

/** «…»-meny som dialog (som i Norik). */
@Composable
fun ActionMenuDialog(actions: List<MenuAction>, onDismiss: () -> Unit) {
    Dialog(onDismissRequest = onDismiss) {
        Card(shape = RoundedCornerShape(8.dp)) {
            Column(Modifier.padding(vertical = 8.dp)) {
                actions.forEach { a ->
                    if (a.dividerBefore) HorizontalDivider(Modifier.padding(vertical = 4.dp))
                    Row(
                        Modifier.fillMaxWidth()
                            .clickable(enabled = a.enabled) { onDismiss(); a.onClick() }
                            .padding(horizontal = 20.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.width(36.dp)) {
                            a.icon?.let { Icon(it, null, tint = a.tint ?: MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(22.dp)) }
                        }
                        Text(
                            a.label,
                            fontWeight = FontWeight.SemiBold,
                            color = if (a.enabled) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f),
                        )
                    }
                }
            }
        }
    }
}

/** Rund statusknapp for et sjekkpunkt: tom, OK (hake), avvik (kryss), IA (strek), ikke kontrollert (?). */
@Composable
fun ResultCircle(result: String?, onClick: (() -> Unit)?, size: Int = 36) {
    val (color, icon) = when (result) {
        ResultValue.OK -> OkColor to Icons.Default.Check
        ResultValue.AVVIK -> AvvikColor to Icons.Default.Close
        ResultValue.IA -> IaColor to Icons.Default.Remove
        ResultValue.IK -> IkColor to Icons.Default.QuestionMark
        else -> MaterialTheme.colorScheme.outline to Icons.Default.Check
    }
    val filled = result != null
    Box(
        Modifier.size(size.dp)
            .background(if (filled) color.copy(alpha = 0.12f) else Color.Transparent, CircleShape)
            .border(1.5.dp, color, CircleShape)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = resultLabel(result), tint = if (filled) color else color.copy(alpha = 0.7f), modifier = Modifier.size((size * 0.55).dp))
    }
}

fun resultLabel(result: String?) = when (result) {
    ResultValue.OK -> "OK"
    ResultValue.AVVIK -> "Avvik"
    ResultValue.IA -> "Ikke aktuelt"
    ResultValue.IK -> "Ikke kontrollert"
    else -> "Ikke besvart"
}

/** Liten teller-flis («2 Avvik»). */
@Composable
fun CounterTile(count: Int, label: String, icon: ImageVector, color: Color, highlighted: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Card(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(8.dp),
        colors = androidx.compose.material3.CardDefaults.cardColors(
            containerColor = if (highlighted) color.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surface,
        ),
        border = androidx.compose.foundation.BorderStroke(1.dp, if (highlighted) color.copy(alpha = 0.4f) else MaterialTheme.colorScheme.outlineVariant),
    ) {
        Column(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(icon, null, tint = if (highlighted) color else MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(14.dp))
                Spacer(Modifier.width(4.dp))
                Text(count.toString(), style = MaterialTheme.typography.titleMedium, color = if (highlighted) color else MaterialTheme.colorScheme.onSurface)
            }
            Text(label, style = MaterialTheme.typography.labelSmall, color = if (highlighted) color else MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
        }
    }
}
