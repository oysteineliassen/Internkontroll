package no.oystein.internkontroll.di

import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.annotations.SupabaseInternal
import com.russhwolf.settings.Settings
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.SettingsCodeVerifierCache
import io.github.jan.supabase.auth.SettingsSessionManager
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.storage.Storage
import io.ktor.client.plugins.defaultRequest
import io.ktor.client.request.header
import no.oystein.internkontroll.data.local.RoomLocalStore
import no.oystein.internkontroll.data.local.SYNC_TABLES
import no.oystein.internkontroll.data.remote.SupabaseFileStorage
import no.oystein.internkontroll.data.remote.SupabaseRemoteSource
import no.oystein.internkontroll.data.repo.AttachmentRepository
import no.oystein.internkontroll.data.repo.AuthRepository
import no.oystein.internkontroll.data.repo.CurrentUser
import no.oystein.internkontroll.data.repo.DeviationRepository
import no.oystein.internkontroll.data.repo.FormRepository
import no.oystein.internkontroll.data.repo.InspectionRepository
import no.oystein.internkontroll.data.repo.LocalWriter
import no.oystein.internkontroll.data.repo.MasterDataRepository
import no.oystein.internkontroll.data.repo.MeasurementRepository
import no.oystein.internkontroll.data.repo.WorkOrderRepository
import no.oystein.internkontroll.data.repo.SessionPrefs
import no.oystein.internkontroll.platform.AppConfig
import no.oystein.internkontroll.sync.AttachmentFiles
import no.oystein.internkontroll.sync.AttachmentTransfer
import no.oystein.internkontroll.sync.RoomAttachmentQueue
import no.oystein.internkontroll.sync.SyncEngine
import no.oystein.internkontroll.sync.SyncRunner
import no.oystein.internkontroll.sync.SyncStatusRepository
import no.oystein.internkontroll.ui.RootViewModel
import no.oystein.internkontroll.ui.components.SyncBadgeViewModel
import no.oystein.internkontroll.ui.deviation.DeviationViewModel
import no.oystein.internkontroll.ui.forms.FormViewModel
import no.oystein.internkontroll.ui.inspection.InspectionViewModel
import no.oystein.internkontroll.ui.inspection.InstallationDetailViewModel
import no.oystein.internkontroll.ui.login.LoginViewModel
import no.oystein.internkontroll.ui.master.BuildingDetailViewModel
import no.oystein.internkontroll.ui.master.BuildingEditViewModel
import no.oystein.internkontroll.ui.master.CustomerDetailViewModel
import no.oystein.internkontroll.ui.master.CustomerEditViewModel
import no.oystein.internkontroll.ui.master.CustomerListViewModel
import no.oystein.internkontroll.ui.master.InstallationEditViewModel
import no.oystein.internkontroll.ui.sync.SyncStatusViewModel
import no.oystein.internkontroll.ui.home.HomeViewModel
import no.oystein.internkontroll.ui.inspection.CheckpointViewModel
import no.oystein.internkontroll.ui.inspection.InspectionInfoViewModel
import no.oystein.internkontroll.ui.inspection.MeasurementViewModel
import no.oystein.internkontroll.ui.orders.OrderViewModel
import no.oystein.internkontroll.ui.theme.ThemePrefs
import org.koin.core.module.dsl.singleOf
import org.koin.core.module.dsl.viewModelOf
import org.koin.core.qualifier.named
import org.koin.dsl.module

/** Navn på de to innstillingsfilene plattformen må levere (som `Settings`). */
val SESSION_SETTINGS = named("session")
val APP_SETTINGS = named("settings")
/** Der supabase-kt lagrer innloggingssesjonen (Android: samme fil som før). */
val SUPABASE_SETTINGS = named("supabase")

/*
 * Avhengigheter som er felles for Android og iPhone. Plattformmodulen
 * (androidMain/iosMain) leverer: AppConfig, AppDatabase, AttachmentFiles,
 * ImageProcessor, SyncScheduler og tre Settings (SESSION_SETTINGS, APP_SETTINGS, SUPABASE_SETTINGS).
 */
val sharedModule = module {
    single { supabase(get(), get(SUPABASE_SETTINGS)) }
    single { RoomLocalStore(get()) }
    single {
        SyncEngine(
            local = get<RoomLocalStore>(),
            remote = SupabaseRemoteSource(get()),
            tables = SYNC_TABLES,
            files = AttachmentTransfer(RoomAttachmentQueue(get()), SupabaseFileStorage(get()), get<AttachmentFiles>()),
        )
    }
    single { SessionPrefs(get(SESSION_SETTINGS)) }
    single { ThemePrefs(get(APP_SETTINGS)) }

    singleOf(::LocalWriter)
    singleOf(::CurrentUser)
    singleOf(::AuthRepository)
    singleOf(::MasterDataRepository)
    singleOf(::InspectionRepository)
    singleOf(::DeviationRepository)
    singleOf(::AttachmentRepository)
    singleOf(::FormRepository)
    singleOf(::MeasurementRepository)
    singleOf(::WorkOrderRepository)
    singleOf(::SyncRunner)
    singleOf(::SyncStatusRepository)

    // ViewModels med rute-argumenter får NavArgs via parametersOf(...)
    viewModelOf(::RootViewModel)
    viewModelOf(::LoginViewModel)
    viewModelOf(::SyncBadgeViewModel)
    viewModelOf(::SyncStatusViewModel)
    viewModelOf(::CustomerListViewModel)
    viewModelOf(::CustomerDetailViewModel)
    viewModelOf(::CustomerEditViewModel)
    viewModelOf(::BuildingDetailViewModel)
    viewModelOf(::BuildingEditViewModel)
    viewModelOf(::InstallationEditViewModel)
    viewModelOf(::InstallationDetailViewModel)
    viewModelOf(::InspectionViewModel)
    viewModelOf(::DeviationViewModel)
    viewModelOf(::FormViewModel)
    viewModelOf(::HomeViewModel)
    viewModelOf(::CheckpointViewModel)
    viewModelOf(::MeasurementViewModel)
    viewModelOf(::InspectionInfoViewModel)
    viewModelOf(::OrderViewModel)
}

private fun supabase(config: AppConfig, settings: Settings): SupabaseClient = try {
    build(config.supabaseUrl, config.supabaseAnonKey, config.clientName, settings)
} catch (e: Exception) {
    // Ugyldig URL/nøkkel skal ikke krasje appen; innlogging feiler da med melding.
    println("Internkontroll: ugyldig Supabase-konfigurasjon: $e")
    build("", "", config.clientName, settings)
}

// httpConfig er merket intern i supabase-kt; sjekk ved oppgradering av biblioteket.
@OptIn(SupabaseInternal::class)
private fun build(url: String, key: String, clientName: String, settings: Settings): SupabaseClient = createSupabaseClient(
    // Uten konfigurasjon brukes en plassholder; innloggingsskjermen viser da en advarsel.
    supabaseUrl = url.trimEnd('/').ifBlank { "https://ikke-konfigurert.supabase.co" },
    supabaseKey = key.ifBlank { "ikke-konfigurert" },
) {
    install(Auth) {
        // Sesjonen lagres og fornyes automatisk. Uten nett feiler fornyelsen stille,
        // og appen fortsetter offline mot Room.
        alwaysAutoRefresh = true
        autoLoadFromStorage = true
        // Eksplisitt lagring: standardoppsettet i supabase-kt krever automatisk Android-initialisering
        sessionManager = SettingsSessionManager(settings)
        codeVerifierCache = SettingsCodeVerifierCache(settings)
    }
    install(Postgrest)
    install(Storage)
    // Serveren bruker denne til å låse synkede avvik for endring fra mobilappen.
    httpConfig {
        defaultRequest { header("x-ik-client", clientName) }
    }
}
