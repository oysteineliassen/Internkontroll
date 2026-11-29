package no.oystein.internkontroll.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/*
 * «Luftig» stil – samme uttrykk som nettsiden: lys grå bakgrunn, hvite kort,
 * runde former, tydelige overskrifter. Hovedfarge = nettsidens standardblå.
 */
private val Brand = Color(0xFF1B4F72)
private val BrandLight = Color(0xFFE3EEF6)
private val Page = Color(0xFFF5F7FA)

private val Light = lightColorScheme(
    primary = Brand,
    onPrimary = Color.White,
    primaryContainer = BrandLight,
    onPrimaryContainer = Color(0xFF0C2C42),
    secondary = Color(0xFF2E86C1),
    secondaryContainer = BrandLight,
    onSecondaryContainer = Color(0xFF0C2C42),
    tertiary = Color(0xFFB9770E),
    background = Page,
    onBackground = Color(0xFF1F2933),
    surface = Color.White,
    onSurface = Color(0xFF1F2933),
    surfaceVariant = Color(0xFFEEF1F5),
    onSurfaceVariant = Color(0xFF5F6B7A),
    // Kort og lister er hvite på grå bakgrunn
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color.White,
    surfaceContainer = Color.White,
    surfaceContainerHigh = Color(0xFFF8F9FB),
    surfaceContainerHighest = Color.White,
    outline = Color(0xFFD5DBE2),
    outlineVariant = Color(0xFFE6EAEF),
)

private val Dark = darkColorScheme(primary = Color(0xFF85C1E9), secondary = Color(0xFF5DADE2), tertiary = Color(0xFFF5B041))

private val AppShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(20.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

private val Base = Typography()
private val AppTypography = Base.copy(
    titleLarge = Base.titleLarge.copy(fontWeight = FontWeight.SemiBold, fontSize = 22.sp),
    titleMedium = Base.titleMedium.copy(fontWeight = FontWeight.SemiBold),
    labelLarge = Base.labelLarge.copy(fontWeight = FontWeight.SemiBold),
)

val OkColor = Color(0xFF2E7D32)
val AvvikColor = Color(0xFFC62828)
val IaColor = Color(0xFF616161)

@Composable
fun InternkontrollTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (isSystemInDarkTheme()) Dark else Light,
        shapes = AppShapes,
        typography = AppTypography,
        content = content,
    )
}
