package no.oystein.internkontroll

import android.app.Application
import androidx.hilt.work.HiltWorkerFactory
import androidx.work.Configuration
import dagger.hilt.android.HiltAndroidApp
import no.oystein.internkontroll.data.repo.SessionPrefs
import no.oystein.internkontroll.sync.SyncScheduler
import javax.inject.Inject

@HiltAndroidApp
class InternkontrollApp : Application(), Configuration.Provider {
    @Inject lateinit var workerFactory: HiltWorkerFactory
    @Inject lateinit var scheduler: SyncScheduler
    @Inject lateinit var session: SessionPrefs

    override val workManagerConfiguration: Configuration
        get() = Configuration.Builder().setWorkerFactory(workerFactory).build()

    override fun onCreate() {
        super.onCreate()
        if (session.userId.value != null) {
            scheduler.schedulePeriodic()
            scheduler.requestSync()
        }
    }
}
