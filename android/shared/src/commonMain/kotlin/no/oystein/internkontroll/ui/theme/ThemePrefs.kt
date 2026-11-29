package no.oystein.internkontroll.ui.theme

import com.russhwolf.settings.Settings
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Lyst, mørkt eller følg telefonens innstilling. Lagres på enheten. */
enum class ThemeMode(val label: String) { SYSTEM("Følg telefonen"), LIGHT("Lyst"), DARK("Mørkt") }

/** [prefs] er en egen innstillingsfil («settings» på Android). */
class ThemePrefs(private val prefs: Settings) {
    private val _mode = MutableStateFlow(
        runCatching { ThemeMode.valueOf(prefs.getString(KEY, ThemeMode.SYSTEM.name)) }.getOrDefault(ThemeMode.SYSTEM),
    )
    val mode: StateFlow<ThemeMode> = _mode.asStateFlow()

    fun set(mode: ThemeMode) {
        prefs.putString(KEY, mode.name)
        _mode.value = mode
    }

    private companion object { const val KEY = "theme_mode" }
}
