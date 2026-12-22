package dev.hryshyn.remanence.ui.auth

import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import android.content.Context
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/** Executable resource/render assertions for the handle step, not XML parity alone. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class AuthLocalizationTest {
    @get:Rule val rule = createComposeRule()
    private val context: Context get() = ApplicationProvider.getApplicationContext()

    @Test fun englishHandleStepIsHumanReadable() =
        checkHandleStep("3–30 characters: a–z, 0–9, _ or .", "check your connection and try again")

    @Test @Config(qualifiers = "ru")
    fun russianHandleStepIsLocalized() =
        checkHandleStep("3–30 символов: a–z, 0–9, _ или .", "проверьте интернет и попробуйте снова")

    @Test @Config(qualifiers = "uk")
    fun ukrainianHandleStepIsLocalized() =
        checkHandleStep("3–30 символів: a–z, 0–9, _ або .", "перевірте інтернет і спробуйте знову")

    private fun checkHandleStep(expectedRule: String, expectedNetwork: String) {
        val network = context.getString(AuthMessage.NETWORK.resourceId)
        rule.setContent { MaterialTheme {
            HandleSetupContent(handle = "ab", onChange = {}, busy = false, onContinue = {}, serverError = network)
        } }
        rule.onNodeWithTag("access_handle_guidance").assertTextEquals(expectedRule)
        rule.onNodeWithTag("access_handle_server_error").assertTextEquals(expectedNetwork)
    }
}
