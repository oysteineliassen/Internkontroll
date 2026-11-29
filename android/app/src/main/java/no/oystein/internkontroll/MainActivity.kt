package no.oystein.internkontroll

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import dagger.hilt.android.AndroidEntryPoint
import no.oystein.internkontroll.ui.AppNav
import no.oystein.internkontroll.ui.theme.InternkontrollTheme

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (CrashLog.read(this) != null) {
            startActivity(android.content.Intent(this, CrashActivity::class.java))
            finish()
            return
        }
        enableEdgeToEdge()
        setContent { InternkontrollTheme { AppNav() } }
    }
}
