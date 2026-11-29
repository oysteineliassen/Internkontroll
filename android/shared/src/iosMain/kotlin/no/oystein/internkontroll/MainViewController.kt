package no.oystein.internkontroll

import androidx.compose.ui.window.ComposeUIViewController
import no.oystein.internkontroll.di.initKoin
import no.oystein.internkontroll.platform.AppConfig
import no.oystein.internkontroll.ui.App
import platform.UIKit.UIViewController

/**
 * Inngang for iPhone-appen (SwiftUI/UIKit): `MainViewControllerKt.MainViewController(url:anonKey:)`.
 * Supabase-URL og anon-nøkkel kommer fra appens konfigurasjon (ikke sjekket inn).
 */
fun MainViewController(supabaseUrl: String, supabaseAnonKey: String): UIViewController {
    initKoin(AppConfig(supabaseUrl = supabaseUrl, supabaseAnonKey = supabaseAnonKey, clientName = "ios"))
    return ComposeUIViewController { App() }
}
