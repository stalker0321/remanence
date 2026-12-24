package dev.hryshyn.remanence.ui.motion

import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.RecordingHaptics
import android.graphics.Bitmap
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.capture.CapturedPostcard
import dev.hryshyn.remanence.core.recognition.PointD
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/** The card is held until its back has something to show, and is never held for good. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [34])
class AstraPostcardFlipTest {
    @get:Rule
    val composeRule = createComposeRule()

    private val card = CapturedPostcard(
        Bitmap.createBitmap(30, 40, Bitmap.Config.ARGB_8888),
        listOf(PointD(0.0, 0.0), PointD(30.0, 0.0), PointD(30.0, 40.0), PointD(0.0, 40.0)),
    )
    private var gate: OpeningGate? = null
    private var mounts = 0
    private val haptics = RecordingHaptics()

    private fun open(lifting: AstraCarryFront.Lifting? = null) {
        composeRule.mainClock.autoAdvance = false
        composeRule.setContent {
            haptics.Provide { Box(Modifier.size(300.dp, 600.dp)) {
                AstraPostcardFlip(
                    front = OpeningRect(60f, 80f, 240f, 320f), face = card, backdropColor = Color.White, lifting = lifting,
                ) {
                    gate = LocalOpeningGate.current
                    DisposableEffect(Unit) { mounts++; onDispose { } }
                    Box(Modifier.fillMaxSize().testTag("capsule"))
                }
            } }
        }
        composeRule.mainClock.advanceTimeByFrame()
    }

    /** The skip layer is there until the opening has landed. */
    private fun landed(): Boolean = composeRule.onAllNodes(androidx.compose.ui.test.hasTestTag("astra_postcard_flip_skip"))
        .fetchSemanticsNodes().isEmpty()

    private val turnMs = PostcardRevealStyle.MAGNETIC_TURN.durationMs.toLong()

    @Test
    fun theCapsuleLoadsFromTheFirstFrameWhileTheCardIsHeld() {
        open()
        assertEquals(1, mounts)
        composeRule.mainClock.advanceTimeBy(3_000)
        assertTrue("still held: nothing reported ready", !landed())
        assertTrue(haptics.cues.isEmpty())
        composeRule.runOnIdle { gate!!.open() }
        composeRule.mainClock.advanceTimeBy(turnMs - 200)
        assertTrue("the whole turn plays after the capsule is ready", !landed())
        composeRule.mainClock.advanceTimeBy(500)
        assertTrue(landed())
        assertEquals("the capsule is never restarted", 1, mounts)
        assertEquals("the card settles once", listOf(HapticCue.CardFlip), haptics.cues)
    }

    @Test
    fun aCapsuleThatNeverReportsIsTurnedToAnyway() {
        open()
        composeRule.mainClock.advanceTimeBy(READY_TIMEOUT_MS - 200)
        assertTrue(!landed())
        composeRule.mainClock.advanceTimeBy(turnMs + 600)
        assertTrue(landed())
    }

    @Test
    fun aTapSkipsTheTurnButNotTheWait() {
        open()
        composeRule.mainClock.advanceTimeBy(1_000)
        composeRule.onNodeWithTag("astra_postcard_flip_skip").performClick()
        composeRule.mainClock.advanceTimeBy(100)
        assertTrue("held: there is nothing to land on yet", !landed())
        composeRule.runOnIdle { gate!!.open() }
        composeRule.mainClock.advanceTimeBy(300)
        composeRule.onNodeWithTag("astra_postcard_flip_skip").performClick()
        composeRule.mainClock.advanceTimeBy(100)
        assertTrue(landed())
        assertEquals(listOf(HapticCue.CardFlip), haptics.cues)
    }

    @Test
    fun aQuickMatchFinishesTheLiftBeforeTheTurn() {
        open(AstraCarryFront.Lifting(OpeningRect(0f, 0f, 300f, 400f)) { 0f })
        composeRule.runOnIdle { gate!!.open() }
        // 900 ms of lift and the glide come first.
        composeRule.mainClock.advanceTimeBy(900 + turnMs)
        assertTrue(!landed())
        composeRule.mainClock.advanceTimeBy(ARRIVE_MS + 200L)
        assertTrue(landed())
    }

    @Test
    fun theShadowNarrowsWithTheCardAndClosesOnItsEdge() {
        val rect = Rect(100f, 100f, 300f, 400f)
        fun width(angle: Float) = shadowOutline(rect, RevealPose(rotationY = angle)).let { kotlin.math.abs(it[2] - it[0]) }
        assertEquals(200f, width(0f), 0.01f)
        assertEquals(100f, width(60f), 0.01f)
        assertEquals(0f, width(90f), 0.01f)
        assertEquals(200f, width(180f), 0.01f)
        for (degree in 1..180) assertTrue(kotlin.math.abs(width(degree.toFloat()) - width(degree - 1f)) < 3.6f)
        // The corner hang turns about its corner, which stays put.
        val hung = shadowOutline(rect, RevealPose(rotationY = 130f, rotationZ = -29f, pivotX = 1f, pivotY = 0f))
        assertEquals(300f, hung[2], 0.01f)
        assertEquals(100f, hung[3], 0.01f)
        assertTrue(cardShadow(1f, 1f).blur > cardShadow(0f, 1f).blur)
        assertTrue(cardShadow(1f, 1f).alpha < cardShadow(0f, 1f).alpha)
    }
}
