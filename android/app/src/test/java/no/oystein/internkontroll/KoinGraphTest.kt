package no.oystein.internkontroll

import androidx.lifecycle.ViewModel
import no.oystein.internkontroll.data.repo.AuthRepository
import no.oystein.internkontroll.data.repo.FormRepository
import no.oystein.internkontroll.platform.SyncScheduler
import no.oystein.internkontroll.sync.SyncEngine
import no.oystein.internkontroll.sync.SyncStatusRepository
import no.oystein.internkontroll.ui.NavArgs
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
import no.oystein.internkontroll.ui.theme.ThemePrefs
import org.junit.Assert.assertNotNull
import org.junit.Test
import org.junit.runner.RunWith
import org.koin.core.context.GlobalContext
import org.koin.core.parameter.parametersOf
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.reflect.KClass

/** Alle avhengigheter og ViewModels kan lages (fanger manglende Koin-definisjoner). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class KoinGraphTest {
    private val koin get() = GlobalContext.get()

    @Test
    fun `tjenester kan lages`() {
        listOf(
            AuthRepository::class, FormRepository::class, SyncEngine::class,
            SyncStatusRepository::class, SyncScheduler::class, ThemePrefs::class,
        ).forEach { assertNotNull(it.simpleName, koin.get<Any>(it)) }
    }

    @Test
    fun `alle ViewModels kan lages`() {
        val args = NavArgs(mapOf("id" to "x", "customerId" to "c", "buildingId" to "b"))
        val newArgs = NavArgs(mapOf("id" to null, "customerId" to "c", "buildingId" to "b"))
        val viewModels: List<Pair<KClass<out ViewModel>, NavArgs?>> = listOf(
            RootViewModel::class to null, LoginViewModel::class to null, SyncBadgeViewModel::class to null,
            SyncStatusViewModel::class to null, CustomerListViewModel::class to null,
            CustomerDetailViewModel::class to args, CustomerEditViewModel::class to args, CustomerEditViewModel::class to newArgs,
            BuildingDetailViewModel::class to args, BuildingEditViewModel::class to newArgs,
            InstallationEditViewModel::class to newArgs, InstallationDetailViewModel::class to args,
            InspectionViewModel::class to args, DeviationViewModel::class to args, FormViewModel::class to args,
            no.oystein.internkontroll.ui.home.HomeViewModel::class to null,
            no.oystein.internkontroll.ui.inspection.CheckpointViewModel::class to args,
            no.oystein.internkontroll.ui.inspection.InspectionInfoViewModel::class to args,
            no.oystein.internkontroll.ui.inspection.MeasurementViewModel::class to NavArgs(mapOf("id" to null, "inspectionId" to "x", "resultId" to null)),
            no.oystein.internkontroll.ui.orders.OrderViewModel::class to args,
        )
        viewModels.forEach { (type, a) ->
            val vm = koin.get<ViewModel>(type, parameters = a?.let { { parametersOf(it) } })
            assertNotNull(type.simpleName, vm)
        }
    }
}
