package dev.hryshyn.remanence.ui.create

import android.Manifest
import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.ui.hold.HoldTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], application = Application::class)
class OpenedNotificationOfferTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()
    private val application get() = shadowOf(rule.activity.application)

    private fun show() = rule.setContent { HoldTheme { OpenedNotificationOffer() } }

    @Test fun itAsksForThePermissionOnlyOnATap() {
        show()
        rule.onNodeWithText("we’ll tell you when it’s opened").assertIsDisplayed()
        assertNull(shadowOf(rule.activity).lastRequestedPermission)
        rule.onNodeWithText("turn on notifications").performClick()
        rule.runOnIdle {
            assertEquals(listOf(Manifest.permission.POST_NOTIFICATIONS), shadowOf(rule.activity).lastRequestedPermission.requestedPermissions.toList())
        }
    }

    @Test fun closingItIsRemembered() {
        show()
        rule.onNodeWithTag("opened_offer_close").performClick()
        rule.onNodeWithTag("opened_offer").assertDoesNotExist()
        rule.activityRule.scenario.recreate()
        rule.activityRule.scenario.onActivity { it.setContentForTest() }
        rule.onNodeWithTag("opened_offer").assertDoesNotExist()
    }

    @Test fun allowedMeanwhileInTheSettingsItLeaves() {
        show()
        rule.onNodeWithTag("opened_offer").assertExists()
        rule.activityRule.scenario.moveToState(Lifecycle.State.STARTED)
        application.grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        rule.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        rule.onNodeWithTag("opened_offer").assertDoesNotExist()
    }

    @Test fun nothingIsOfferedOnceAllowed() {
        application.grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        show()
        rule.onNodeWithTag("opened_offer").assertDoesNotExist()
    }

    @Test @Config(sdk = [32]) fun nothingIsOfferedBelowAndroid13() {
        show()
        rule.onNodeWithTag("opened_offer").assertDoesNotExist()
    }

    private fun ComponentActivity.setContentForTest() =
        setContentView(androidx.compose.ui.platform.ComposeView(this).apply { setContent { HoldTheme { OpenedNotificationOffer() } } })
}
