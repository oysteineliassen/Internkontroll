package no.oystein.internkontroll

import android.app.Application
import androidx.hilt.work.HiltWorkerFactory
import androidx.work.Configuration
import dagger.hilt.android.HiltAndroidApp
import no.oystein.internkontroll.sync.SyncScheduler
import javax.inject.Inject

@HiltAndroidApp
class InternkontrollApp : Application(), Configuration.Provider {
    @Inject lateinit var workerFactory: HiltWorkerFactory
    @Inject lateinit var scheduler: SyncScheduler

    override fun attachBaseContext(base: android.content.Context) {
        super.attachBaseContext(base)
        // Så tidlig som mulig, slik at også oppstartsfeil logges.
        CrashLog.install(this)
    }

    override val workManagerConfiguration: Configuration
        get() = Configuration.Builder().setWorkerFactory(workerFactory).build()

    override fun onCreate() {
        super.onCreate()
        // Synk skjer kun manuelt. Fjern automatiske jobber fra tidligere versjoner.
        runCatching { scheduler.cancelAutomatic() }
    }
}
