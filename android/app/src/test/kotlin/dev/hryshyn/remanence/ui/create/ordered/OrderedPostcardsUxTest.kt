package dev.hryshyn.remanence.ui.create.ordered

import android.content.Context
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.billing.LocalLabPostcardBilling
import dev.hryshyn.remanence.ui.hold.HoldTheme
import dev.hryshyn.remanence.ui.home.BackendHealthUiState
import dev.hryshyn.remanence.ui.home.HomeScreen
import dev.hryshyn.remanence.ui.settings.PostcardBillingLabSection
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-mdpi")
class OrderedPostcardsUxTest {
    @get:Rule val composeRule = createComposeRule()
    private val context: Context = ApplicationProvider.getApplicationContext()
    private lateinit var billing: LocalLabPostcardBilling

    @Before fun setUp() {
        context.getSharedPreferences(LocalLabPostcardBilling.PREFS_NAME, Context.MODE_PRIVATE).edit().clear().commit()
        billing = LocalLabPostcardBilling.create(context)
    }

    // ---- Free-sends info and cover sheet ----

    @Test fun theInfoButtonBesideTheTrialLineExplainsTheFreeSends() {
        composeRule.setContent { HoldTheme { SentTrialFooter(2, lab = true) } }
        composeRule.onNodeWithTag("trial_info_sheet").assertDoesNotExist()
        composeRule.onNodeWithTag("trial_info").assertContentDescriptionEquals("how free sends work").performClick()
        composeRule.onNodeWithText("free sends").assertIsDisplayed()
        composeRule.onNodeWithText("printed postcards use stamps instead", substring = true).assertExists()
    }

    @Test fun coverSheetShowsTheChosenStyleAndTypesAnIdeaIntoTheEmptyPrompt() {
        val state = OrderedPostcardState(PlaceholderPostcardCoverGenerator(), null)
        composeRule.setContent { HoldTheme { CoverPickerContent(state, androidx.compose.runtime.rememberCoroutineScope()) } }
        composeRule.onNodeWithTag("ordered_style_row").assertIsDisplayed()
            .assertTextContains("watercolour").assertTextContains("see-through washes, soft and calm")
        composeRule.onNodeWithTag("ordered_styles").assertDoesNotExist()
        composeRule.mainClock.advanceTimeBy(600)
        composeRule.onNodeWithTag("ordered_prompt_hint", useUnmergedTree = true).assertTextContains("a quiet", substring = true)
        composeRule.onNodeWithTag("ordered_prompt").performClick()
        composeRule.onNodeWithTag("ordered_prompt_hint", useUnmergedTree = true).assertDoesNotExist()
    }

    @Test fun theStyleRowOpensAListInTheSameSheetAndAChoiceReturnsWithThePromptKept() {
        val state = OrderedPostcardState(PlaceholderPostcardCoverGenerator(), null).apply { prompt = "a quiet harbour" }
        composeRule.setContent { HoldTheme { CoverPickerContent(state, androidx.compose.runtime.rememberCoroutineScope()) } }
        composeRule.onNodeWithTag("ordered_style_row").performScrollTo().performClick()
        composeRule.onNodeWithTag("ordered_prompt").assertDoesNotExist()
        composeRule.onNodeWithTag("ordered_generate").assertDoesNotExist()
        composeRule.onNodeWithTag("ordered_style_WATERCOLOR").assertIsSelected()
        CoverArtStyle.entries.forEach {
            composeRule.onNodeWithTag("ordered_styles").performScrollToNode(hasTestTag("ordered_style_${it.name}"))
            composeRule.onNodeWithTag("ordered_style_${it.name}").assertIsDisplayed()
        }

        composeRule.onNodeWithTag("ordered_style_OIL_PASTEL").performClick()
        composeRule.onNodeWithTag("ordered_styles").assertDoesNotExist()
        composeRule.onNodeWithTag("ordered_style_row").assertTextContains("oil pastel")
        composeRule.onNodeWithTag("ordered_prompt").assertTextContains("a quiet harbour")
        composeRule.runOnIdle { assertEquals(CoverArtStyle.OIL_PASTEL, state.style) }
    }

    @Test fun backFromTheListOfStylesReturnsToTheSheetAndChangesNothing() {
        val state = OrderedPostcardState(PlaceholderPostcardCoverGenerator(), null).apply { openSheet(); prompt = "a quiet harbour"; style = CoverArtStyle.FILM }
        var back: androidx.activity.OnBackPressedDispatcher? = null
        composeRule.setContent {
            back = androidx.activity.compose.LocalOnBackPressedDispatcherOwner.current?.onBackPressedDispatcher
            HoldTheme { CoverPickerContent(state, androidx.compose.runtime.rememberCoroutineScope()) }
        }
        composeRule.onNodeWithTag("ordered_style_row").performScrollTo().performClick()
        composeRule.onNodeWithTag("ordered_styles_back").performClick()
        composeRule.onNodeWithTag("ordered_prompt").assertTextContains("a quiet harbour")

        composeRule.onNodeWithTag("ordered_style_row").performScrollTo().performClick()
        composeRule.runOnIdle { back!!.onBackPressed() }
        composeRule.onNodeWithTag("ordered_styles").assertDoesNotExist()
        composeRule.onNodeWithTag("ordered_style_row").assertTextContains("film still")
        composeRule.runOnIdle { assertTrue(state.sheetOpen); assertFalse(state.stylesOpen); assertEquals(CoverArtStyle.FILM, state.style) }
    }

    @Test fun aReopenedSheetStartsOnItsMainView() {
        val state = OrderedPostcardState(PlaceholderPostcardCoverGenerator(), null)
        state.openSheet(); state.openStyles(); state.closeSheet()
        assertFalse(state.stylesOpen)
        state.openStyles(); state.openSheet()
        assertFalse(state.stylesOpen)
    }

    // ---- Home ----

    @Test fun homePillShowsAtZeroAndOpensTheCounter() {
        var opened = 0
        composeRule.setContent {
            HoldTheme { HomeScreen(BackendHealthUiState.AVAILABLE, publicEntry = true, printedBalance = 0, onPrintedCounter = { opened++ }) }
        }
        composeRule.onNodeWithTag("home_printed_pill").assertIsDisplayed().assertContentDescriptionContains("0", substring = true)
        composeRule.onNodeWithTag("home_printed_pill").performClick()
        composeRule.runOnIdle { assertEquals(1, opened) }
        // Home stays clean: no trial counter, banner or "free" copy.
        composeRule.onAllNodesWithText("free", substring = true, ignoreCase = true).assertCountEquals(0)
        composeRule.onAllNodesWithText("sends left", substring = true).assertCountEquals(0)
    }

    @Test fun homePillShowsABalanceAboveZero() {
        composeRule.setContent { HoldTheme { HomeScreen(BackendHealthUiState.AVAILABLE, publicEntry = true, printedBalance = 4) } }
        composeRule.onNodeWithTag("home_printed_pill").assertIsDisplayed()
        composeRule.onNodeWithTag("home_printed_pill").assertContentDescriptionEquals("stamps: 4, open the stamp booklet")
    }

    @Test fun homeHasNoPillWhenTheFeatureIsOff() {
        composeRule.setContent { HoldTheme { HomeScreen(BackendHealthUiState.AVAILABLE, publicEntry = true) } }
        composeRule.onNodeWithTag("home_printed_pill").assertDoesNotExist()
    }

    // ---- Counter sheet ----

    @Test fun counterSheetHasPromoFieldOpenByDefaultAndNoGiftRow() {
        composeRule.setContent { HoldTheme { PrintedCounterSheetContent(billing, onClose = {}) } }
        composeRule.onNodeWithText("stamps for printed postcards").assertIsDisplayed()
        composeRule.onNodeWithTag("counter_balance").assertTextEquals("empty for now")
        composeRule.onNodeWithText("1 stamp = 1 printed postcard mailed").assertExists()
        composeRule.onNodeWithTag("counter_separate_note").assertTextEquals("your own paper postcard needs no stamp")
        composeRule.onNodeWithTag("counter_promo_field").assertExists()
        composeRule.onNodeWithTag("counter_promo_apply").assertExists()
        composeRule.onAllNodesWithText("gift", substring = true, ignoreCase = true).assertCountEquals(0)
        listOf(1, 3, 5).forEach { composeRule.onNodeWithTag("counter_pack_$it").assertExists() }
    }

    @Test fun counterPacksCreditInstantlyInTheLab() {
        composeRule.setContent { HoldTheme { PrintedCounterSheetContent(billing, onClose = {}) } }
        composeRule.onNodeWithTag("counter_pack_3").performScrollTo().performClick()
        composeRule.waitUntil(2_000) { billing.state.value.printedBalance == 3 }
        composeRule.onNodeWithTag("counter_pack_1").performScrollTo().performClick()
        composeRule.waitUntil(2_000) { billing.state.value.printedBalance == 4 }
        composeRule.onNodeWithTag("counter_balance").assertTextEquals("you have 4 stamps")
        composeRule.onNodeWithTag("counter_flash").assertTextEquals("added to your booklet: +1")
        assertEquals(3, billing.state.value.ownCardTrialRemaining)
    }

    @Test fun promoAppliesOnceThenSaysUsedAndRejectsUnknown() {
        composeRule.setContent { HoldTheme { PrintedCounterSheetContent(billing, onClose = {}) } }
        fun apply(code: String) {
            composeRule.onNodeWithTag("counter_promo_field").performScrollTo().performTextReplacement(code)
            composeRule.onNodeWithTag("counter_promo_apply").performScrollTo().performClick()
            composeRule.waitForIdle()
        }
        apply("remanence")
        composeRule.waitUntil(2_000) { billing.state.value.printedBalance == 1 }
        composeRule.onNodeWithTag("counter_promo_message").assertTextEquals("code accepted: +1 stamp")
        apply("REMANENCE")
        composeRule.onNodeWithTag("counter_promo_message").assertTextEquals("you’ve already used this code")
        apply("WHATEVER")
        composeRule.onNodeWithTag("counter_promo_message").assertTextEquals("there’s no such code. check the letters")
        assertEquals(1, billing.state.value.printedBalance)
    }

    // ---- Attach step ----

    private fun setAttach(state: OrderedPostcardState = OrderedPostcardState(PlaceholderPostcardCoverGenerator(), null)): OrderedPostcardState {
        composeRule.setContent {
            HoldTheme {
                Column(Modifier.fillMaxSize()) {
                    AttachStep(billing, state, onUnlock = { kotlinx.coroutines.runBlocking { billing.unlockFullVersion() } },
                        camera = { m -> Box(m.testTag("fake_camera")) })
                }
                if (state.sheetOpen) CoverPickerSheet(state, kotlinx.coroutines.MainScope())
            }
        }
        return state
    }

    @Test fun switchLabelsAreNeutralAndShowBalanceOnlyWhenAboveZero() {
        setAttach()
        composeRule.onNodeWithText("your own card").assertIsDisplayed()
        composeRule.onNodeWithText("order delivery").assertIsDisplayed()
        composeRule.onNodeWithTag("attach_mode_balance", useUnmergedTree = true).assertDoesNotExist()
        composeRule.runOnIdle { billing.setPrintedBalance(2) }
        composeRule.onNodeWithTag("attach_mode_balance", useUnmergedTree = true).assertTextEquals("stamps: 2")
        composeRule.onNodeWithTag("attach_mode_switch").onChildren().filter(hasText("free", substring = true, ignoreCase = true)).assertCountEquals(0)
    }

    @Test fun ownTabWithFullTrialShowsCameraAndRemainingLine() {
        setAttach()
        composeRule.onNodeWithTag("fake_camera").assertExists()
        composeRule.onNodeWithTag("own_trial_line").assertExists()
        composeRule.onNodeWithText("3 of 3 free sends left").assertIsDisplayed()
    }

    @Test fun ownTabOnLastTrialSendShowsTheWarmLine() {
        billing.setOwnCardTrial(1)
        setAttach()
        composeRule.onNodeWithTag("fake_camera").assertExists()
        composeRule.onNodeWithTag("own_trial_last").assertExists()
        composeRule.onNodeWithText("this is your last free send").assertIsDisplayed()
    }

    @Test fun ownTabWithFullVersionIsPureCamera() {
        billing.setFullVersion(true)
        setAttach()
        composeRule.onNodeWithTag("fake_camera").assertExists()
        composeRule.onNodeWithTag("own_trial_line").assertDoesNotExist()
        composeRule.onNodeWithTag("own_trial_last").assertDoesNotExist()
        composeRule.onAllNodesWithText("free", substring = true, ignoreCase = true).assertCountEquals(0)
    }

    @Test fun exhaustedTrialShowsNoCameraAndUnlockOpensIt() {
        billing.setOwnCardTrial(0)
        setAttach()
        composeRule.onNodeWithTag("fake_camera").assertDoesNotExist()
        composeRule.onNodeWithTag("own_exhausted").assertExists()
        composeRule.onNodeWithText("you’ve used all your free sends").assertIsDisplayed()
        composeRule.onNodeWithTag("own_unlock").performClick()
        composeRule.waitUntil(2_000) { billing.state.value.fullVersion }
        composeRule.onNodeWithTag("fake_camera").assertExists()
        composeRule.onNodeWithTag("own_exhausted").assertDoesNotExist()
    }

    @Test fun exhaustedTrialSwitchesToOrderWithoutCameraOrSheet() {
        billing.setOwnCardTrial(0)
        val state = setAttach()
        composeRule.onNodeWithTag("own_to_order").performScrollTo().performClick()
        composeRule.onNodeWithTag("order_intro").assertExists()
        composeRule.onNodeWithTag("fake_camera").assertDoesNotExist()
        composeRule.runOnIdle { assertFalse(state.sheetOpen); assertEquals(AttachMode.ORDER, state.attachMode) }
        composeRule.onNodeWithTag("ordered_sheet").assertDoesNotExist()
    }

    @Test fun orderTabShowsIntroAndOpensTheCoverSheetOnlyFromTheButton() {
        val state = setAttach()
        composeRule.onNodeWithTag("attach_mode_order").performClick()
        composeRule.onNodeWithTag("order_intro").assertExists()
        composeRule.onNodeWithTag("order_intro_explain").assertExists()
        composeRule.onNodeWithText("printing and mail delivery · ~$5").assertExists()
        composeRule.runOnIdle { assertFalse(state.sheetOpen) }
        composeRule.onNodeWithTag("ordered_sheet").assertDoesNotExist()
        composeRule.onNodeWithTag("order_pick_cover").performClick()
        composeRule.runOnIdle { assertTrue(state.sheetOpen) }
        composeRule.onNodeWithTag("ordered_tab_prompt").assertExists()
        composeRule.onNodeWithTag("ordered_tab_ready").performClick()
        composeRule.onAllNodesWithText("check", substring = true, ignoreCase = true).assertCountEquals(0)
    }

    @Test fun orderStatusSaysBalanceWithoutFreeWording() {
        billing.setPrintedBalance(2)
        setAttach().attachMode = AttachMode.ORDER
        composeRule.onNodeWithText("you have 2 stamps, this postcard will use one", substring = true).assertExists()
        composeRule.onAllNodesWithText("free", substring = true, ignoreCase = true).assertCountEquals(0)
    }

    // ---- Sent footer + Settings lab ----

    @Test fun sentFooterShowsRemainingOrLast() {
        var remaining by androidx.compose.runtime.mutableIntStateOf(2)
        composeRule.setContent { HoldTheme { SentTrialFooter(remaining) } }
        composeRule.onNodeWithText("2 free sends left").assertIsDisplayed()
        remaining = 1
        composeRule.onNodeWithText("1 free send left").assertIsDisplayed()
        remaining = 0
        composeRule.onNodeWithText("that was your last free send").assertIsDisplayed()
    }

    @Test fun settingsLabRowsDriveTheStore() {
        composeRule.setContent { HoldTheme { PostcardBillingLabSection(billing, billing) } }
        composeRule.onNodeWithTag("settings_lab_trial_zero").performClick()
        composeRule.runOnIdle { assertEquals(0, billing.state.value.ownCardTrialRemaining) }
        composeRule.onNodeWithTag("settings_lab_trial_reset").performClick()
        composeRule.runOnIdle { assertEquals(3, billing.state.value.ownCardTrialRemaining) }
        composeRule.onNodeWithTag("settings_lab_full_toggle").performClick()
        composeRule.runOnIdle { assertTrue(billing.state.value.fullVersion) }
        composeRule.onNodeWithTag("settings_lab_full_toggle").performClick()
        composeRule.runOnIdle { assertFalse(billing.state.value.fullVersion) }
        composeRule.runOnIdle { billing.setPrintedBalance(5) }
        composeRule.onNodeWithTag("settings_lab_balance_zero").performClick()
        composeRule.runOnIdle { assertEquals(0, billing.state.value.printedBalance) }
    }
}
