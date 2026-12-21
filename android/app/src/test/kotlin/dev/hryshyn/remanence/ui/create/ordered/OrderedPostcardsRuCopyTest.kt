package dev.hryshyn.remanence.ui.create.ordered

import android.content.Context
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.billing.LocalLabPostcardBilling
import dev.hryshyn.remanence.ui.hold.HoldTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/** Russian copy: the switch never says "бесплатная"; the counter sheet title is the approved one. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], qualifiers = "ru-w390dp-h844dp-mdpi")
class OrderedPostcardsRuCopyTest {
    @get:Rule val composeRule = createComposeRule()
    private val context: Context = ApplicationProvider.getApplicationContext()

    private fun billing() = LocalLabPostcardBilling(
        context.getSharedPreferences(LocalLabPostcardBilling.PREFS_NAME, Context.MODE_PRIVATE).also { it.edit().clear().commit() })

    @Test fun switchUsesApprovedLabelsAndNeutralBalance() {
        val b = billing().apply { setPrintedBalance(3) }
        composeRule.setContent {
            HoldTheme { Column { AttachStep(b, OrderedPostcardState(PlaceholderPostcardCoverGenerator(), null), {}) { m -> Box(m.testTag("fake_camera")) } } }
        }
        composeRule.onNodeWithText("своя открытка").assertIsDisplayed()
        composeRule.onNodeWithText("заказать отправку").assertIsDisplayed()
        composeRule.onNodeWithTag("attach_mode_balance", useUnmergedTree = true).assertTextEquals("на счету: 3")
        composeRule.onNodeWithTag("attach_mode_switch").onChildren()
            .filter(hasText("бесплатн", substring = true, ignoreCase = true)).assertCountEquals(0)
        composeRule.onNodeWithText("осталось 3 из 3 бесплатных отправок своих открыток").assertIsDisplayed()
    }

    @Test fun counterSheetTitleAndAlwaysOpenPromo() {
        composeRule.setContent { HoldTheme { PrintedCounterSheetContent(billing(), onClose = {}) } }
        composeRule.onNodeWithText("печатные открытки с доставкой").assertIsDisplayed()
        composeRule.onNodeWithTag("counter_balance").assertTextEquals("на счету: 0 открыток")
        composeRule.onNodeWithTag("counter_promo_field").assertExists()
        composeRule.onAllNodesWithText("подар", substring = true).assertCountEquals(0)
    }
}
