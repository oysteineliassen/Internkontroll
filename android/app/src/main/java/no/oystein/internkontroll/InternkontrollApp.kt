package no.oystein.internkontroll

import android.app.Application
import androidx.work.Configuration
import no.oystein.internkontroll.di.androidPlatformModule
import no.oystein.internkontroll.di.sharedModule
import no.oystein.internkontroll.platform.AppConfig
import no.oystein.internkontroll.platform.SyncScheduler
import no.oystein.internkontroll.sync.AndroidSyncScheduler
import no.oystein.internkontroll.sync.SyncWorker
import org.koin.android.ext.android.get
import org.koin.android.ext.koin.androidContext
import org.koin.androidx.workmanager.dsl.workerOf
import org.koin.androidx.workmanager.factory.KoinWorkerFactory
import org.koin.core.context.GlobalContext
import org.koin.core.context.startKoin
import org.koin.dsl.bind
import org.koin.dsl.module

class InternkontrollApp : Application(), Configuration.Provider {

    override fun attachBaseContext(base: android.content.Context) {
        super.attachBaseContext(base)
        // Så tidlig som mulig, slik at også oppstartsfeil logges.
        CrashLog.install(this)
    }

    override val workManagerConfiguration: Configuration
        get() = Configuration.Builder().setWorkerFactory(KoinWorkerFactory()).build()

    override fun onCreate() {
        super.onCreate()
        val config = AppConfig(
            supabaseUrl = BuildConfig.SUPABASE_URL,
            supabaseAnonKey = BuildConfig.SUPABASE_ANON_KEY,
            clientName = "android",
        )
        // Robolectric-tester lager ny Application per test; Koin startes bare én gang per prosess.
        if (GlobalContext.getOrNull() == null) startKoin {
            androidContext(this@InternkontrollApp)
            modules(
                sharedModule,
                androidPlatformModule(this@InternkontrollApp, config),
                module {
                    single { AndroidSyncScheduler(get()) } bind SyncScheduler::class
                    workerOf(::SyncWorker)
                },
            )
        }
        // Synk skjer kun manuelt. Fjern automatiske jobber fra tidligere versjoner.
        runCatching { get<AndroidSyncScheduler>().cancelAutomatic() }
    }
}
