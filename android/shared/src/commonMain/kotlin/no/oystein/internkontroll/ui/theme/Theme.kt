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

// Mørkt tema i samme stil: mørk grå bakgrunn, litt lysere kort, dempet blå hovedfarge
private val Dark = darkColorScheme(
    primary = Color(0xFF8CC4EC),
    onPrimary = Color(0xFF0C2C42),
    primaryContainer = Color(0xFF1E3A50),
    onPrimaryContainer = Color(0xFFD6E8F6),
    secondary = Color(0xFF7FB9E6),
    secondaryContainer = Color(0xFF1E3A50),
    onSecondaryContainer = Color(0xFFD6E8F6),
    tertiary = Color(0xFFF5B041),
    background = Color(0xFF111417),
    onBackground = Color(0xFFE4E7EB),
    surface = Color(0xFF1A1E23),
    onSurface = Color(0xFFE4E7EB),
    surfaceVariant = Color(0xFF262B31),
    onSurfaceVariant = Color(0xFFA7B0BB),
    surfaceContainerLowest = Color(0xFF15191D),
    surfaceContainerLow = Color(0xFF1A1E23),
    surfaceContainer = Color(0xFF1A1E23),
    surfaceContainerHigh = Color(0xFF20252B),
    surfaceContainerHighest = Color(0xFF262B31),
    outline = Color(0xFF3A414A),
    outlineVariant = Color(0xFF2C323A),
)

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
/** «Ikke kontrollert» */
val IkColor = Color(0xFFB9770E)
val ObservasjonColor = Color(0xFF2E86C1)
val AnbefalingColor = Color(0xFF7D3C98)
val MalingColor = Color(0xFF138D75)
/** Mørk topplinje som i Norik (samme i lyst og mørkt tema). */
val HeaderColor = Color(0xFF1E2B37)
val OnHeaderColor = Color.White
val OnHeaderDim = Color(0xFFB8C4CE)

/** true når appen skal vises mørk (valgt i menyen, eller fra telefonen). */
@Composable
fun isDark(mode: ThemeMode): Boolean = when (mode) {
    ThemeMode.SYSTEM -> isSystemInDarkTheme()
    ThemeMode.LIGHT -> false
    ThemeMode.DARK -> true
}

@Composable
fun InternkontrollTheme(mode: ThemeMode = ThemeMode.SYSTEM, content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (isDark(mode)) Dark else Light,
        shapes = AppShapes,
        typography = AppTypography,
        content = content,
    )
}
