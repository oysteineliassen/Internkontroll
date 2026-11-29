package no.oystein.internkontroll.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import no.oystein.internkontroll.ui.theme.InternkontrollTheme
import no.oystein.internkontroll.ui.theme.ThemePrefs
import no.oystein.internkontroll.ui.theme.isDark
import org.koin.compose.koinInject

/**
 * Hele appen (tema + navigasjon), felles for Android og iPhone.
 * [onDarkChanged] lar plattformen tilpasse statuslinjen til valgt tema.
 */
@Composable
fun App(onDarkChanged: (Boolean) -> Unit = {}) {
    val prefs = koinInject<ThemePrefs>()
    val mode by prefs.mode.collectAsState()
    val dark = isDark(mode)
    LaunchedEffect(dark) { onDarkChanged(dark) }
    InternkontrollTheme(mode) { AppNav() }
}
