package no.oystein.internkontroll

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import android.graphics.Color
import dagger.hilt.android.AndroidEntryPoint
import no.oystein.internkontroll.ui.theme.ThemePrefs
import no.oystein.internkontroll.ui.theme.isDark
import javax.inject.Inject
import no.oystein.internkontroll.ui.AppNav
import no.oystein.internkontroll.ui.theme.InternkontrollTheme

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    @Inject lateinit var themePrefs: ThemePrefs

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (CrashLog.read(this) != null) {
            startActivity(android.content.Intent(this, CrashActivity::class.java))
            finish()
            return
        }
        enableEdgeToEdge()
        setContent {
            val mode by themePrefs.mode.collectAsState()
            val dark = isDark(mode)
            // Statuslinjens ikoner skal følge appens tema, ikke bare telefonens
            LaunchedEffect(dark) {
                val bars = if (dark) SystemBarStyle.dark(Color.TRANSPARENT) else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
                enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
            }
            InternkontrollTheme(mode) { AppNav() }
        }
    }
}
