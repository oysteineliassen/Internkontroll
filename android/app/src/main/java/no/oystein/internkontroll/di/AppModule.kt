package no.oystein.internkontroll.di

import android.content.Context
import androidx.room.Room
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.annotations.SupabaseInternal
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.storage.Storage
import io.ktor.client.plugins.defaultRequest
import io.ktor.client.request.header
import no.oystein.internkontroll.BuildConfig
import no.oystein.internkontroll.data.local.AppDatabase
import no.oystein.internkontroll.data.local.RoomLocalStore
import no.oystein.internkontroll.data.local.SYNC_TABLES
import no.oystein.internkontroll.data.remote.SupabaseFileStorage
import no.oystein.internkontroll.data.remote.SupabaseRemoteSource
import no.oystein.internkontroll.sync.AttachmentFiles
import no.oystein.internkontroll.sync.AttachmentTransfer
import no.oystein.internkontroll.sync.RoomAttachmentQueue
import no.oystein.internkontroll.sync.SyncEngine
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object AppModule {

    // httpConfig er merket intern i supabase-kt; sjekk ved oppgradering av biblioteket.
    @OptIn(SupabaseInternal::class)
    @Provides
    @Singleton
    fun supabase(): SupabaseClient = try {
        build(BuildConfig.SUPABASE_URL, BuildConfig.SUPABASE_ANON_KEY)
    } catch (e: Exception) {
        // Ugyldig URL/nøkkel skal ikke krasje appen; innlogging feiler da med melding.
        android.util.Log.e("Internkontroll", "Ugyldig Supabase-konfigurasjon", e)
        build("", "")
    }

    @OptIn(SupabaseInternal::class)
    private fun build(url: String, key: String): SupabaseClient = createSupabaseClient(
        // Uten konfigurasjon brukes en plassholder; innloggingsskjermen viser da en advarsel.
        supabaseUrl = url.ifBlank { "https://ikke-konfigurert.supabase.co" },
        supabaseKey = key.ifBlank { "ikke-konfigurert" },
    ) {
        install(Auth) {
            // Sesjonen lagres og fornyes automatisk. Uten nett feiler fornyelsen stille,
            // og appen fortsetter offline mot Room.
            alwaysAutoRefresh = true
            autoLoadFromStorage = true
        }
        install(Postgrest)
        install(Storage)
        // Serveren bruker denne til å låse synkede avvik for endring fra appen.
        httpConfig {
            defaultRequest { header("x-ik-client", "android") }
        }
    }

    @Provides
    @Singleton
    fun database(@ApplicationContext context: Context): AppDatabase =
        Room.databaseBuilder(context, AppDatabase::class.java, "internkontroll.db").build()

    @Provides
    @Singleton
    fun localStore(db: AppDatabase) = RoomLocalStore(db)

    @Provides
    @Singleton
    fun syncEngine(
        store: RoomLocalStore,
        db: AppDatabase,
        client: SupabaseClient,
        files: AttachmentFiles,
    ): SyncEngine = SyncEngine(
        local = store,
        remote = SupabaseRemoteSource(client),
        tables = SYNC_TABLES,
        files = AttachmentTransfer(RoomAttachmentQueue(db), SupabaseFileStorage(client), files),
    )
}
