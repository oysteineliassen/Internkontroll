package no.oystein.internkontroll.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import org.koin.compose.viewmodel.koinViewModel
import androidx.lifecycle.ViewModel
import androidx.navigation.NavBackStackEntry
import org.koin.core.parameter.parametersOf

import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import no.oystein.internkontroll.data.repo.AuthRepository
import no.oystein.internkontroll.ui.deviation.DeviationScreen
import no.oystein.internkontroll.ui.forms.FormScreen
import no.oystein.internkontroll.ui.inspection.InspectionScreen
import no.oystein.internkontroll.ui.inspection.InstallationDetailScreen
import no.oystein.internkontroll.ui.login.LoginScreen
import no.oystein.internkontroll.ui.master.BuildingDetailScreen
import no.oystein.internkontroll.ui.master.BuildingEditScreen
import no.oystein.internkontroll.ui.master.CustomerDetailScreen
import no.oystein.internkontroll.ui.master.CustomerEditScreen
import no.oystein.internkontroll.ui.master.CustomerListScreen
import no.oystein.internkontroll.ui.master.InstallationEditScreen
import no.oystein.internkontroll.ui.sync.SyncStatusScreen
import no.oystein.internkontroll.ui.home.HomeScreen
import no.oystein.internkontroll.ui.inspection.CheckpointScreen
import no.oystein.internkontroll.ui.inspection.InspectionInfoScreen
import no.oystein.internkontroll.ui.inspection.MeasurementScreen
import no.oystein.internkontroll.ui.orders.OrderScreen

class RootViewModel(auth: AuthRepository) : ViewModel() {
    val userId = auth.userId
}

/** Rute-argumentene som NavArgs, gitt til ViewModel. */
private fun NavBackStackEntry.navArgs(vararg names: String) = NavArgs(names.associateWith { arguments?.getString(it) })

@Composable
private inline fun <reified VM : androidx.lifecycle.ViewModel> NavBackStackEntry.vm(vararg names: String): VM {
    val args = navArgs(*names)
    return koinViewModel<VM> { parametersOf(args) }
}

private fun optionalArgs(vararg names: String) = names.map {
    navArgument(it) { type = NavType.StringType; nullable = true; defaultValue = null }
}

@Composable
fun AppNav(root: RootViewModel = koinViewModel()) {
    val nav = rememberNavController()
    val userId by root.userId.collectAsState()

    // Inn-/utlogging styrer hvilken graf som vises
    LaunchedEffect(userId) {
        val target = if (userId == null) "login" else "home"
        if (nav.currentDestination?.route != target) {
            nav.navigate(target) { popUpTo(0) { inclusive = true } }
        }
    }

    val sync = { nav.navigate("sync") }
    val back: () -> Unit = { nav.popBackStack() }

    val start = androidx.compose.runtime.remember { if (userId == null) "login" else "home" }
    NavHost(nav, startDestination = start) {
        composable("login") { LoginScreen() }
        composable("home") {
            HomeScreen(
                onOpenInspection = { nav.navigate("inspection/$it") },
                onOpenDeviation = { nav.navigate("deviation/$it") },
                onOpenOrder = { nav.navigate("order/$it") },
                onCustomers = { nav.navigate("customers") },
                onSync = sync,
                onRelogin = { nav.navigate("login") },
            )
        }
        composable("checkpoint/{id}") {
            CheckpointScreen(
                vm = it.vm("id"),
                onBack = back,
                onNavigate = { r -> nav.navigate(r) },
                onReplace = { r -> nav.navigate(r) { popUpTo("checkpoint/{id}") { inclusive = true } } },
            )
        }
        composable("measurement?id={id}&inspectionId={inspectionId}&resultId={resultId}", arguments = optionalArgs("id", "inspectionId", "resultId")) {
            MeasurementScreen(onBack = back, vm = it.vm("id", "inspectionId", "resultId"))
        }
        composable("inspection_info/{id}") {
            InspectionInfoScreen(onBack = back, onNavigate = { r -> nav.navigate(r) }, vm = it.vm("id"))
        }
        composable("order/{id}") {
            OrderScreen(onBack = back, onNavigate = { r -> nav.navigate(r) }, onSync = sync, vm = it.vm("id"))
        }
        composable("customers") {
            CustomerListScreen(
                onBack = back,
                onOpen = { nav.navigate("customer/$it") },
                onNew = { nav.navigate("customer_edit") },
                onSync = sync,
                onRelogin = { nav.navigate("login") },
            )
        }
        composable("customer/{id}") {
            CustomerDetailScreen(
                vm = it.vm("id"),
                onBack = back,
                onEdit = { nav.navigate("customer_edit?id=$it") },
                onOpenBuilding = { nav.navigate("building/$it") },
                onNewBuilding = { nav.navigate("building_edit?customerId=$it") },
                onSync = sync,
            )
        }
        composable("customer_edit?id={id}", arguments = optionalArgs("id")) { CustomerEditScreen(onDone = back, vm = it.vm("id")) }
        composable("building/{id}") {
            BuildingDetailScreen(
                vm = it.vm("id"),
                onBack = back,
                onEdit = { nav.navigate("building_edit?id=$it") },
                onOpenInstallation = { nav.navigate("installation/$it") },
                onNewInstallation = { nav.navigate("installation_edit?buildingId=$it") },
                onSync = sync,
            )
        }
        composable("building_edit?id={id}&customerId={customerId}", arguments = optionalArgs("id", "customerId")) {
            BuildingEditScreen(onDone = back, vm = it.vm("id", "customerId"))
        }
        composable("installation/{id}") {
            InstallationDetailScreen(
                vm = it.vm("id"),
                onBack = back,
                onEdit = { nav.navigate("installation_edit?id=$it") },
                onNavigate = { r -> nav.navigate(r) },
                onSync = sync,
            )
        }
        composable("installation_edit?id={id}&buildingId={buildingId}", arguments = optionalArgs("id", "buildingId")) {
            InstallationEditScreen(onDone = back, vm = it.vm("id", "buildingId"))
        }
        composable("inspection/{id}") {
            InspectionScreen(onBack = back, onNavigate = { r -> nav.navigate(r) }, onSync = sync, vm = it.vm("id"))
        }
        composable("deviation/{id}") { DeviationScreen(onBack = back, onSync = sync, vm = it.vm("id")) }
        composable("form/{id}") { FormScreen(onBack = back, onNavigate = { r -> nav.navigate(r) }, vm = it.vm("id")) }
        composable("sync") { SyncStatusScreen(onBack = back) }
    }
}

