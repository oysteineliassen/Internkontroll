package no.oystein.internkontroll.di

import androidx.room.Room
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import com.russhwolf.settings.NSUserDefaultsSettings
import com.russhwolf.settings.Settings
import no.oystein.internkontroll.data.local.AppDatabase
import no.oystein.internkontroll.data.local.DATABASE_NAME
import no.oystein.internkontroll.platform.AppConfig
import no.oystein.internkontroll.platform.ImageProcessor
import no.oystein.internkontroll.platform.IoDispatcher
import no.oystein.internkontroll.platform.IosImageProcessor
import no.oystein.internkontroll.platform.IosSyncScheduler
import no.oystein.internkontroll.platform.SyncScheduler
import no.oystein.internkontroll.platform.cachesDir
import no.oystein.internkontroll.platform.documentsDir
import no.oystein.internkontroll.sync.AttachmentFiles
import org.koin.core.context.startKoin
import org.koin.dsl.module
import platform.Foundation.NSUserDefaults

fun iosPlatformModule(config: AppConfig) = module {
    single { config }
    single<AppDatabase> {
        Room.databaseBuilder<AppDatabase>(name = documentsDir() + "/" + DATABASE_NAME)
            .setDriver(BundledSQLiteDriver())
            .setQueryCoroutineContext(IoDispatcher)
            .build()
    }
    single { AttachmentFiles(documentsDir(), cachesDir()) }
    single<ImageProcessor> { IosImageProcessor() }
    single<SyncScheduler> { IosSyncScheduler(get()) }
    single<Settings>(SESSION_SETTINGS) { NSUserDefaultsSettings(NSUserDefaults(suiteName = "session")) }
    single<Settings>(SUPABASE_SETTINGS) { NSUserDefaultsSettings(NSUserDefaults(suiteName = "supabase")) }
    single<Settings>(APP_SETTINGS) { NSUserDefaultsSettings(NSUserDefaults(suiteName = "settings")) }
}

private var started = false

/** Kalles én gang fra iPhone-appen før første skjerm vises. */
fun initKoin(config: AppConfig) {
    if (started) return
    started = true
    startKoin { modules(sharedModule, iosPlatformModule(config)) }
}
