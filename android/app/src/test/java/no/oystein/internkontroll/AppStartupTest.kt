package no.oystein.internkontroll

import androidx.test.core.app.ActivityScenario
import androidx.lifecycle.Lifecycle
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper

/** Røyktest: appen og hovedskjermen skal starte uten å krasje. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class AppStartupTest {
    @Test
    fun `appen starter uten krasj`() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            ShadowLooper.idleMainLooper()
            assertEquals(Lifecycle.State.RESUMED, scenario.state)
        }
    }
}
