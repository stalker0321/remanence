package dev.hryshyn.remanence.pending

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.data.network.HandleCommitFailure
import dev.hryshyn.remanence.core.data.network.HandleCommitPort
import dev.hryshyn.remanence.core.data.network.HandleCommitResult
import dev.hryshyn.remanence.core.data.network.SessionRequestLease
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.session.PersistedAccountSummary
import dev.hryshyn.remanence.ui.hold.HoldTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/** The real page with synthetic answers: one field, one button, and a way back. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-xhdpi")
class PendingHandleSetupScreenTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()
    private val owner = "11111111-2222-3333-4444-555555555555"
    private var backs = 0
    private var answer: (String) -> HandleCommitResult = { HandleCommitResult.Committed(owner, it, 200) }
    private val recorded = mutableListOf<String>()
    private val model by lazy {
        PendingHandleSetupViewModel(HandleCommitPort { handle, _ -> answer(handle) },
            loadAccount = { PersistedAccountSummary(owner, null, "bundle-1") },
            captureLease = { SessionRequestLease(UserId.parseRest(owner), 1L) }, tokenFor = { "token" }, leaseLive = { true },
            recordHandle = { _, handle -> recorded += handle })
    }

    private fun show() = rule.setContent { HoldTheme { PendingHandleSetupScreen(model, onBack = { backs++ }) } }

    @Test fun saysItIsChosenOnceAndSavesIt() {
        show()
        rule.onNodeWithText(rule.activity.getString(R.string.pending_handle_setup_body)).assertIsDisplayed()
        rule.onNodeWithTag("access_handle_continue").assertIsNotEnabled()
        rule.onNodeWithTag("access_handle_input").performTextInput("mila")
        rule.onNodeWithTag("access_handle_continue").assertIsEnabled().performClick()
        rule.waitForIdle()
        assertEquals(listOf("mila"), recorded)
        // The root leaves this page now; until then nothing can be sent twice.
        rule.onNodeWithTag("access_handle_continue").assertIsNotEnabled()
    }

    @Test fun takenOneStaysOnThePageWithTheReasonNextToIt() {
        answer = { HandleCommitResult.Failure(HandleCommitFailure.HANDLE_UNAVAILABLE, 409, false) }
        show()
        rule.onNodeWithTag("access_handle_input").performTextInput("mila")
        rule.onNodeWithTag("access_handle_continue").performClick()
        rule.onNodeWithTag("access_handle_server_error").assertTextEquals(rule.activity.getString(R.string.pending_handle_setup_conflict))
        rule.onNodeWithTag("access_handle_input").assertTextContains("mila")
        rule.onNodeWithTag("access_handle_continue").assertIsEnabled()
        assertEquals(emptyList<String>(), recorded)
    }

    @Test fun arrowAndSystemBackBothLeaveWithoutChoosing() {
        show()
        rule.onNodeWithTag("access_back").performClick()
        rule.runOnIdle { rule.activity.onBackPressedDispatcher.onBackPressed() }
        rule.runOnIdle { assertEquals(2, backs) }
        assertEquals(emptyList<String>(), recorded)
    }
}
