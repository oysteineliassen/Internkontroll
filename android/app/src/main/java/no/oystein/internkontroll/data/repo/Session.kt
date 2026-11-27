package no.oystein.internkontroll.data.repo

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.exception.AuthRestException
import io.github.jan.supabase.auth.providers.builtin.Email
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.withContext
import no.oystein.internkontroll.BuildConfig
import no.oystein.internkontroll.data.local.AppDatabase
import no.oystein.internkontroll.data.local.ProfileEntity
import no.oystein.internkontroll.data.remote.remoteCall
import no.oystein.internkontroll.sync.AttachmentFiles
import no.oystein.internkontroll.sync.RemoteException
import no.oystein.internkontroll.sync.SyncScheduler
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Lokal innloggingstilstand. Appen regnes som innlogget så lenge vi har en bruker-id
 * lagret – også uten nett (offline-bruk). Supabase-sesjonen lagres av supabase-kt.
 */
@Singleton
class SessionPrefs @Inject constructor(@ApplicationContext context: Context) {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)
    private val _userId = MutableStateFlow(prefs.getString(KEY_USER, null))
    val userId: StateFlow<String?> = _userId.asStateFlow()

    /** Brukeren som eier dataene i den lokale databasen (også etter utlogging). */
    val dataOwner: String? get() = prefs.getString(KEY_OWNER, null)

    fun setLoggedIn(userId: String) {
        prefs.edit().putString(KEY_USER, userId).putString(KEY_OWNER, userId).apply()
        _userId.value = userId
    }

    fun setLoggedOut() {
        prefs.edit().remove(KEY_USER).apply()
        _userId.value = null
    }

    private companion object {
        const val KEY_USER = "user_id"
        const val KEY_OWNER = "data_owner"
    }
}

val isSupabaseConfigured: Boolean
    get() = BuildConfig.SUPABASE_URL.isNotBlank() && BuildConfig.SUPABASE_ANON_KEY.isNotBlank()

@Singleton
class AuthRepository @Inject constructor(
    private val client: SupabaseClient,
    private val prefs: SessionPrefs,
    private val db: AppDatabase,
    private val files: AttachmentFiles,
    private val scheduler: SyncScheduler,
) {
    val userId: StateFlow<String?> = prefs.userId

    /** @return null ved suksess, ellers en feilmelding på norsk. */
    suspend fun signIn(email: String, password: String): String? {
        if (!isSupabaseConfigured) return "Supabase er ikke konfigurert (se README: local.properties)."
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
                withContext(Dispatchers.IO) {
                    db.clearAllTables()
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
@Singleton
class CurrentUser @Inject constructor(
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
