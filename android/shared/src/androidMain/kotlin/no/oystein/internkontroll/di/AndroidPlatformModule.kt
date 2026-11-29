package no.oystein.internkontroll.di

import android.content.Context
import androidx.room.Room
import com.russhwolf.settings.Settings
import com.russhwolf.settings.SharedPreferencesSettings
import no.oystein.internkontroll.data.local.AppDatabase
import no.oystein.internkontroll.data.local.DATABASE_NAME
import no.oystein.internkontroll.platform.AndroidImageProcessor
import no.oystein.internkontroll.platform.AppConfig
import no.oystein.internkontroll.platform.ImageProcessor
import no.oystein.internkontroll.sync.AttachmentFiles
import org.koin.dsl.module

/**
 * Android-delen av avhengighetene. Samme databasefil og innstillingsfiler som før
 * flyttingen til felles kode, så lokale data og innlogging beholdes ved oppdatering.
 */
fun androidPlatformModule(context: Context, config: AppConfig) = module {
    single { config }
    single<AppDatabase> {
        // Androids innebygde SQLite (som før); iPhone bruker den medfølgende SQLite-driveren.
        Room.databaseBuilder<AppDatabase>(context, context.getDatabasePath(DATABASE_NAME).absolutePath).build()
    }
    single { AttachmentFiles(context.filesDir.absolutePath, context.cacheDir.absolutePath) }
    single<ImageProcessor> { AndroidImageProcessor() }
    single<Settings>(SESSION_SETTINGS) {
        SharedPreferencesSettings(context.getSharedPreferences("session", Context.MODE_PRIVATE))
    }
    single<Settings>(SUPABASE_SETTINGS) {
        // Samme fil som supabase-kt brukte automatisk før, så innloggingen beholdes
        SharedPreferencesSettings(context.getSharedPreferences(context.packageName + "_preferences", Context.MODE_PRIVATE))
    }
    single<Settings>(APP_SETTINGS) {
        SharedPreferencesSettings(context.getSharedPreferences("settings", Context.MODE_PRIVATE))
    }
}
