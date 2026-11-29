package no.oystein.internkontroll.sync

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import no.oystein.internkontroll.platform.SyncScheduler

/**
 * Synk skjer KUN manuelt («Synkroniser»-knappen). Jobben kjøres via WorkManager slik at
 * den fullføres selv om brukeren forlater skjermen, men den prøves ikke automatisk på
 * nytt – feiler den (f.eks. uten nett), må brukeren trykke igjen.
 */
class AndroidSyncScheduler(private val context: Context) : SyncScheduler {
    private val wm get() = WorkManager.getInstance(context)

    override fun syncNow() {
        wm.enqueueUniqueWork(MANUAL, ExistingWorkPolicy.KEEP, OneTimeWorkRequestBuilder<SyncWorker>().build())
    }

    /** Fjerner periodisk/automatisk synk fra tidligere app-versjoner. */
    fun cancelAutomatic() {
        LEGACY.forEach { wm.cancelUniqueWork(it) }
    }

    override fun cancelAll() {
        cancelAutomatic()
        wm.cancelUniqueWork(MANUAL)
    }

    private companion object {
        const val MANUAL = "sync-manual"
        val LEGACY = listOf("sync-periodic", "sync-auto")
    }
}

class SyncWorker(
    context: Context,
    params: WorkerParameters,
    private val runner: SyncRunner,
) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        val report = runner.run() ?: return Result.success() // ikke innlogget
        // Ingen automatiske nye forsøk: synk skjer kun når brukeren ber om det.
        return when (report.outcome) {
            SyncOutcome.OK, SyncOutcome.PARTIAL -> Result.success()
            else -> Result.failure()
        }
    }
}
