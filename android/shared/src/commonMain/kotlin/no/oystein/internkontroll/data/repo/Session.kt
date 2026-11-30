package no.oystein.internkontroll.data.repo

import com.russhwolf.settings.Settings
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.exception.AuthRestException
import io.github.jan.supabase.auth.providers.builtin.Email
import kotlinx.coroutines.Dispatchers
import no.oystein.internkontroll.platform.IoDispatcher
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.withContext
import no.oystein.internkontroll.data.local.clearAll
import no.oystein.internkontroll.platform.AppConfig
import no.oystein.internkontroll.data.local.AppDatabase
import no.oystein.internkontroll.data.local.ProfileEntity
import no.oystein.internkontroll.data.remote.remoteCall
import no.oystein.internkontroll.sync.AttachmentFiles
import no.oystein.internkontroll.sync.RemoteException
import no.oystein.internkontroll.platform.SyncScheduler

/**
 * Lokal innloggingstilstand. Appen regnes som innlogget så lenge vi har en bruker-id
 * lagret – også uten nett (offline-bruk). Supabase-sesjonen lagres av supabase-kt.
 */
class SessionPrefs(private val prefs: Settings) {
    private val _userId = MutableStateFlow(prefs.getStringOrNull(KEY_USER))
    val userId: StateFlow<String?> = _userId.asStateFlow()

    /** Brukeren som eier dataene i den lokale databasen (også etter utlogging). */
    val dataOwner: String? get() = prefs.getStringOrNull(KEY_OWNER)

    fun setLoggedIn(userId: String) {
        prefs.putString(KEY_USER, userId)
        prefs.putString(KEY_OWNER, userId)
        _userId.value = userId
    }

    /** true første gang for [key] på denne enheten (engangsjobber etter oppdatering). */
    fun firstTime(key: String): Boolean {
        if (prefs.getBoolean(key, false)) return false
        prefs.putBoolean(key, true)
        return true
    }

    fun setLoggedOut() {
        prefs.remove(KEY_USER)
        _userId.value = null
    }

    private companion object {
        const val KEY_USER = "user_id"
        const val KEY_OWNER = "data_owner"
    }
}

class AuthRepository(
    private val client: SupabaseClient,
    private val prefs: SessionPrefs,
    private val db: AppDatabase,
    private val files: AttachmentFiles,
    private val scheduler: SyncScheduler,
    private val config: AppConfig,
) {
    val userId: StateFlow<String?> = prefs.userId

    /** @return null ved suksess, ellers en feilmelding på norsk. */
    suspend fun signIn(email: String, password: String): String? {
        if (!config.isSupabaseConfigured) return "Supabase er ikke konfigurert (se README: local.properties)."
        return try {
            remoteCall {
                client.auth.signInWith(Email) {
                    this.email = email.trim()
                    this.password = password
                }
            }
            val user = client.auth.currentUserOrNull() ?: return "Innlogging feilet"
            if (prefs.dataOwner != null && prefs.dataOwner != user.id) {
                // Ny bruker på enheten: tøm lokale data fra forrige bruker.
                withContext(IoDispatcher) {
                    db.clearAll()
                    files.deleteAll()
                }
            }
            prefs.setLoggedIn(user.id)
            // Ingen automatisk synk – brukeren trykker «Synkroniser» selv.
            null
        } catch (e: AuthRestException) {
            if (e.error == "invalid_credentials" || e.statusCode == 400) "Feil e-post eller passord" else e.message
        } catch (e: RemoteException.Network) {
            "Ingen nettforbindelse. Første innlogging krever nett."
        } catch (e: RemoteException) {
            e.message ?: "Innlogging feilet"
        }
    }

    /** Lokale data beholdes (slettes først hvis en annen bruker logger inn). */
    suspend fun signOut() {
        scheduler.cancelAll()
        runCatching { client.auth.signOut() }
        prefs.setLoggedOut()
    }
}

/** Innlogget brukers profil (fra lokal database) og org-id for nye rader. */
class CurrentUser(
    private val prefs: SessionPrefs,
    private val db: AppDatabase,
) {
    @OptIn(ExperimentalCoroutinesApi::class)
    val profile: Flow<ProfileEntity?> = prefs.userId.flatMapLatest { id ->
        if (id == null) flowOf(null) else db.profiles().observe(id)
    }

    val userId: String? get() = prefs.userId.value

    suspend fun requireUserId(): String = prefs.userId.value ?: throw IllegalStateException("Ikke innlogget")

    /** Org-id for nye rader. Krever at profilen er hentet ved første synk. */
    suspend fun requireOrgId(): String {
        val p = profile.first()
        return p?.orgId ?: throw IllegalStateException(
            "Brukeren er ikke knyttet til en organisasjon ennå. Synkroniser, eller be admin legge deg til.",
        )
    }
}
