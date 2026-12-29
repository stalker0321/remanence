package dev.hryshyn.remanence.ui.haptics

import android.Manifest
import android.app.Application
import android.content.Context
import android.view.HapticFeedbackConstants
import android.view.View
import androidx.activity.ComponentActivity
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.ui.navigation.AuthUiState
import dev.hryshyn.remanence.billing.LocalLabPostcardBilling
import dev.hryshyn.remanence.capture.CaptureAttemptController
import dev.hryshyn.remanence.capture.CaptureAttemptSurface
import dev.hryshyn.remanence.capture.CapturePermissionStep
import dev.hryshyn.remanence.capture.FakeStillCameraAdapter
import dev.hryshyn.remanence.core.recognition.QualityReason
import dev.hryshyn.remanence.session.RootScreen
import dev.hryshyn.remanence.ui.create.VoiceDraft
import dev.hryshyn.remanence.ui.create.ordered.CoverPickerContent
import dev.hryshyn.remanence.ui.create.ordered.OrderedPostcardFlow
import dev.hryshyn.remanence.ui.create.ordered.OrderedPostcardState
import dev.hryshyn.remanence.ui.create.ordered.OrderedStage
import dev.hryshyn.remanence.ui.create.ordered.PlaceholderPostcardCoverGenerator
import dev.hryshyn.remanence.ui.create.ordered.PrintedCounterSheetContent
import dev.hryshyn.remanence.ui.hold.HoldTheme
import dev.hryshyn.remanence.ui.navigation.AppDestination
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-mdpi")
class RemanenceHapticsTest {
    @get:Rule val composeRule = createAndroidComposeRule<ComponentActivity>()
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val haptics = RecordingHaptics()
    private lateinit var billing: LocalLabPostcardBilling

    @Before fun setUp() {
        context.getSharedPreferences(LocalLabPostcardBilling.PREFS_NAME, Context.MODE_PRIVATE).edit().clear().commit()
        billing = LocalLabPostcardBilling.create(context)
    }

    private fun felt(vararg cues: HapticCue) = composeRule.runOnIdle { assertEquals(cues.toList(), haptics.cues) }

    // ---- The mapping ----

    @Test fun everyCueHasAConstantThatItsAndroidVersionKnows() {
        fun on(sdk: Int) = HapticCue.entries.associateWith { it.feedbackConstant(sdk) }
        assertEquals(mapOf(
            HapticCue.Tick to HapticFeedbackConstants.CLOCK_TICK,
            HapticCue.Shutter to HapticFeedbackConstants.CONTEXT_CLICK,
            HapticCue.CardFlip to HapticFeedbackConstants.CLOCK_TICK,
            HapticCue.StampPress to HapticFeedbackConstants.CONTEXT_CLICK,
            HapticCue.Reject to HapticFeedbackConstants.LONG_PRESS,
            HapticCue.MatchLocked to HapticFeedbackConstants.CONTEXT_CLICK,
            HapticCue.Landing to HapticFeedbackConstants.CONTEXT_CLICK,
            HapticCue.StampOut to HapticFeedbackConstants.CLOCK_TICK,
            HapticCue.StampBack to HapticFeedbackConstants.CLOCK_TICK,
            HapticCue.PhotoLift to HapticFeedbackConstants.LONG_PRESS,
            HapticCue.SlotEnter to HapticFeedbackConstants.CLOCK_TICK,
            HapticCue.PhotoDrop to HapticFeedbackConstants.CONTEXT_CLICK,
            HapticCue.ZoomDetent to HapticFeedbackConstants.CLOCK_TICK,
        ), on(29))
        val android11 = mapOf(
            HapticCue.Tick to HapticFeedbackConstants.CLOCK_TICK,
            HapticCue.Shutter to HapticFeedbackConstants.GESTURE_START,
            HapticCue.CardFlip to HapticFeedbackConstants.CLOCK_TICK,
            HapticCue.StampPress to HapticFeedbackConstants.CONFIRM,
            HapticCue.Reject to HapticFeedbackConstants.REJECT,
            HapticCue.MatchLocked to HapticFeedbackConstants.CONFIRM,
            HapticCue.Landing to HapticFeedbackConstants.CONFIRM,
            HapticCue.StampOut to HapticFeedbackConstants.CLOCK_TICK,
            HapticCue.StampBack to HapticFeedbackConstants.CLOCK_TICK,
            HapticCue.PhotoLift to HapticFeedbackConstants.LONG_PRESS,
            HapticCue.SlotEnter to HapticFeedbackConstants.CLOCK_TICK,
            HapticCue.PhotoDrop to HapticFeedbackConstants.CONFIRM,
            HapticCue.ZoomDetent to HapticFeedbackConstants.CLOCK_TICK,
        )
        assertEquals(android11, on(30))
        assertEquals(android11, on(33))
        val ticks = listOf(HapticCue.Tick, HapticCue.StampOut, HapticCue.StampBack, HapticCue.SlotEnter, HapticCue.ZoomDetent)
        assertEquals(android11 + ticks.associateWith { HapticFeedbackConstants.SEGMENT_FREQUENT_TICK } + mapOf(
            HapticCue.CardFlip to HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE,
        ), on(34))
    }

    @Test fun withoutARecorderTheCurrentViewPerformsTheCue() {
        lateinit var view: View
        lateinit var real: RemanenceHaptics
        composeRule.setContent { view = LocalView.current; real = rememberRemanenceHaptics() }
        composeRule.runOnIdle {
            real.perform(HapticCue.Reject)
            assertEquals(HapticFeedbackConstants.REJECT, shadowOf(view).lastHapticFeedbackPerformed())
        }
    }

    @Test fun aSignatureCueIsComposedForTheMotorAndTheViewStaysOutOfIt() {
        lateinit var view: View
        lateinit var real: RemanenceHaptics
        val motor = shadowOf(context.getSystemService(android.os.VibratorManager::class.java).defaultVibrator)
        motor.setHasVibrator(true)
        motor.setSupportedPrimitives((1..8).toList())
        composeRule.setContent { view = LocalView.current; real = rememberRemanenceHaptics() }
        composeRule.runOnIdle {
            real.perform(HapticCue.MatchLocked)
            assertEquals(2, motor.primitiveSegmentsInPrimitiveEffects!!.size)
            assertEquals(-1, shadowOf(view).lastHapticFeedbackPerformed())
        }
    }

    // ---- Scan ----

    @Test fun theShutterClicksOnceAndEachRejectionIsFeltOnce() {
        val controller = CaptureAttemptController()
        lateinit var camera: FakeStillCameraAdapter
        var recomposed by mutableStateOf(0)
        composeRule.setContent {
            haptics.Provide {
                HoldTheme {
                    recomposed
                    CaptureAttemptSurface(controller, "shutter", "retake", onBeginAttempt = { controller.beginAttempt(); true }, onDelivered = {},
                        onRetake = controller::startRetake, adapterFactory = { FakeStillCameraAdapter().also { camera = it } },
                        requestPermissionOnAttach = false)
                }
            }
        }
        composeRule.runOnIdle { controller.onPermissionResolved(CapturePermissionStep.Granted) }
        composeRule.runOnIdle { camera.emitReady() }
        composeRule.onNodeWithTag("shutter").performClick()
        felt(HapticCue.Shutter)
        composeRule.runOnIdle { controller.reject(setOf(QualityReason.TOO_BLURRY)) }
        composeRule.runOnIdle { recomposed++ }
        felt(HapticCue.Shutter, HapticCue.Reject)

        composeRule.onNodeWithTag("retake").performScrollToIfNeeded().performClick()
        composeRule.runOnIdle { camera.emitReady() }
        composeRule.onNodeWithTag("shutter").performClick()
        composeRule.runOnIdle { controller.fail("no") }
        felt(HapticCue.Shutter, HapticCue.Reject, HapticCue.Shutter, HapticCue.Reject)
    }

    private fun androidx.compose.ui.test.SemanticsNodeInteraction.performScrollToIfNeeded() =
        also { runCatching { performScrollTo() } }

    @Test fun aRecognizedPostcardLocksInOncePerOpening() {
        var destination by mutableStateOf<AppDestination>(AppDestination.Scan)
        composeRule.mainClock.autoAdvance = false
        composeRule.setContent {
            haptics.Provide {
                HoldTheme { RootScreen(AuthUiState.Authenticated("u", "me"), destination, {}, {}) }
            }
        }
        composeRule.mainClock.advanceTimeBy(500)
        assertEquals(emptyList<HapticCue>(), haptics.cues)
        composeRule.runOnUiThread {
            destination = AppDestination.Capsule("grant-1")
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
        }
        composeRule.mainClock.advanceTimeBy(500)
        assertEquals(listOf(HapticCue.MatchLocked), haptics.cues)
    }

    // ---- Recording ----

    @Test fun recordingClicksOnStartAndOnStop() {
        shadowOf(context as Application).grantPermissions(Manifest.permission.RECORD_AUDIO)
        composeRule.mainClock.autoAdvance = false
        composeRule.setContent { haptics.Provide { HoldTheme { VoiceDraft(null, onVoice = {}, songChosen = false, enabled = true) } } }
        composeRule.onNodeWithTag("voice_record").performClick()
        composeRule.mainClock.advanceTimeBy(100)
        assertEquals(listOf(HapticCue.Shutter), haptics.cues)
        composeRule.onNodeWithTag("voice_stop").performClick()
        composeRule.mainClock.advanceTimeBy(100)
        assertEquals(listOf(HapticCue.Shutter, HapticCue.Shutter), haptics.cues)
    }

    // ---- Stamps and the ordered postcard ----

    @Test fun aGrantedStampPackTicks() {
        composeRule.setContent { haptics.Provide { HoldTheme { PrintedCounterSheetContent(billing, onClose = {}) } } }
        composeRule.onNodeWithTag("counter_pack_3").performScrollTo().performClick()
        composeRule.runOnIdle { assertEquals(3, billing.state.value.printedBalance) }
        felt(HapticCue.Tick)
        // A code that gives nothing is silent.
        composeRule.onNodeWithTag("counter_promo_apply").performScrollTo().performClick()
        felt(HapticCue.Tick)
    }

    @Test fun pickingACoverTicksOnlyWhenThePickChanges() {
        val state = OrderedPostcardState(PlaceholderPostcardCoverGenerator(), null)
        state.selectTab(true)
        composeRule.setContent {
            haptics.Provide { HoldTheme { CoverPickerContent(state, androidx.compose.runtime.rememberCoroutineScope()) } }
        }
        val tile = "ordered_option_${state.catalog.first().id}"
        composeRule.onNodeWithTag(tile).performClick()
        composeRule.onNodeWithTag(tile).performClick()
        felt(HapticCue.Tick)
    }

    @Test fun theOrderedCardSnapsOverAndThePlacedOrderIsStamped() {
        val state = OrderedPostcardState(PlaceholderPostcardCoverGenerator(), null)
        state.choose(state.catalog.first())
        composeRule.setContent { haptics.Provide { HoldTheme { OrderedPostcardFlow(state, billing, null, onHome = {}) } } }
        composeRule.onNodeWithTag("ordered_flip_card").performClick()
        // The side that already shows does not turn.
        composeRule.onNodeWithTag("ordered_face_back").performClick()
        composeRule.onNodeWithTag("ordered_face_front").performClick()
        felt(HapticCue.CardFlip, HapticCue.CardFlip)
        composeRule.runOnIdle { kotlinx.coroutines.runBlocking { state.submit(billing) } }
        composeRule.runOnIdle { assertEquals(OrderedStage.DONE, state.stage) }
        felt(HapticCue.CardFlip, HapticCue.CardFlip, HapticCue.StampPress)
    }
}
