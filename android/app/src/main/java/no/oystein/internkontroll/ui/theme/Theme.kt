package no.oystein.internkontroll.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val Blue = Color(0xFF1B4F72)
private val Light = lightColorScheme(primary = Blue, secondary = Color(0xFF2E86C1), tertiary = Color(0xFFB9770E))
private val Dark = darkColorScheme(primary = Color(0xFF85C1E9), secondary = Color(0xFF5DADE2), tertiary = Color(0xFFF5B041))

val OkColor = Color(0xFF2E7D32)
val AvvikColor = Color(0xFFC62828)
val IaColor = Color(0xFF616161)

@Composable
fun InternkontrollTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Dark else Light, content = content)
}
