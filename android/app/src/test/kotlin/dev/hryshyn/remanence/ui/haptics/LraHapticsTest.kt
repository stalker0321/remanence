package dev.hryshyn.remanence.ui.haptics

import android.content.Context
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibrationEffect.Composition.PRIMITIVE_CLICK
import android.os.VibrationEffect.Composition.PRIMITIVE_LOW_TICK
import android.os.VibrationEffect.Composition.PRIMITIVE_QUICK_RISE
import android.os.VibrationEffect.Composition.PRIMITIVE_SLOW_RISE
import android.os.VibrationEffect.Composition.PRIMITIVE_THUD
import android.os.VibrationEffect.Composition.PRIMITIVE_TICK
import android.os.Vibrator
import android.provider.Settings
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.ui.motion.OpeningHaptics
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class LraHapticsTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    @Suppress("DEPRECATION")
    private val vibrator = context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    private val motor get() = shadowOf(vibrator)

    private fun device(vararg primitives: Int, amplitude: Boolean = false) {
        motor.setHasVibrator(true)
        motor.setHasAmplitudeControl(amplitude)
        motor.setSupportedPrimitives(primitives.toList())
    }

    // ---- The composed moments, as the founder asked for them ----

    @Test fun everySignatureMomentHasItsComposition() {
        assertEquals(listOf(Beat(PRIMITIVE_TICK, 0.55f), Beat(PRIMITIVE_CLICK, 0.85f, 42)), LraPattern.LOCK.beats)
        assertEquals(listOf(Beat(PRIMITIVE_SLOW_RISE, 0.8f)), LraPattern.RISE.beats)
        assertEquals(listOf(Beat(PRIMITIVE_LOW_TICK, 0.45f)), LraPattern.MID_AIR.beats)
        assertEquals(listOf(Beat(PRIMITIVE_QUICK_RISE, 0.65f), Beat(PRIMITIVE_THUD, 1f), Beat(PRIMITIVE_CLICK, 0.72f, 28)), LraPattern.LANDING.beats)
        assertEquals(listOf(Beat(PRIMITIVE_QUICK_RISE, 0.45f), Beat(PRIMITIVE_TICK, 0.7f, 25)), LraPattern.FLIP.beats)
        assertEquals(listOf(Beat(PRIMITIVE_TICK, 0.5f)), LraPattern.STAMP_OUT.beats)
        assertEquals(listOf(Beat(PRIMITIVE_LOW_TICK, 0.3f)), LraPattern.STAMP_BACK.beats)
        assertEquals(listOf(Beat(PRIMITIVE_CLICK, 0.75f)), LraPattern.PHOTO_LIFT.beats)
        assertEquals(listOf(Beat(PRIMITIVE_LOW_TICK, 0.4f)), LraPattern.SLOT_ENTER.beats)
        assertEquals(listOf(Beat(PRIMITIVE_THUD, 0.7f)), LraPattern.PHOTO_DROP.beats)
        assertEquals(listOf(Beat(PRIMITIVE_LOW_TICK, 0.35f)), LraPattern.ZOOM_DETENT.beats)
    }

    @Test fun everyEnvelopeIsOneTheSystemAccepts() {
        for (pattern in LraPattern.entries) {
            assertEquals("$pattern", pattern.timings.size, pattern.amplitudes.size)
            assertTrue("$pattern", pattern.amplitudes.all { it in 0..255 } && pattern.amplitudes.any { it > 0 })
            assertTrue("$pattern is a touch, not a buzz", pattern.timings.sum() <= 460)
            VibrationEffect.createWaveform(pattern.timings, pattern.amplitudes, -1)
        }
        // The swell only grows, and nothing is stronger than the landing.
        val rise = LraPattern.RISE.amplitudes.toList()
        assertEquals(rise.sorted(), rise)
        assertEquals(LraPattern.LANDING, LraPattern.entries.maxBy { it.amplitudes.max() })
    }

    // ---- What a device is given ----

    @Test fun aDeviceIsGivenTheBestItCanDo() {
        val landing = LraPattern.LANDING
        assertEquals(LraRoute.Composed(landing.beats), landing.route(34, true) { true })
        assertEquals(LraRoute.Envelope, landing.route(34, true) { false })
        assertEquals(LraRoute.Basic(VibrationEffect.EFFECT_HEAVY_CLICK), landing.route(34, false) { false })
        assertEquals(LraRoute.Basic(VibrationEffect.EFFECT_CLICK), LraPattern.FLIP.route(29, false) { error("asked before Android 11") })
        assertEquals(LraRoute.Envelope, landing.route(28, true) { error("asked before Android 11") })
        assertEquals(LraRoute.Pulse, landing.route(28, false) { error("asked before Android 11") })
        // Android 11 has neither the thud nor the low tick.
        val android11 = landing.route(30, true) { PRIMITIVE_THUD !in it && PRIMITIVE_LOW_TICK !in it } as LraRoute.Composed
        assertEquals(listOf(PRIMITIVE_QUICK_RISE, PRIMITIVE_CLICK, PRIMITIVE_CLICK), android11.beats.map { it.primitive })
    }

    @Test fun primitivesAreComposedAsTouchFeedback() {
        device(PRIMITIVE_CLICK, PRIMITIVE_THUD, PRIMITIVE_QUICK_RISE, PRIMITIVE_TICK, amplitude = true)
        assertTrue(LraHaptics(context).play(LraPattern.LANDING))
        val segments = motor.primitiveSegmentsInPrimitiveEffects!!
        assertEquals(LraPattern.LANDING.beats.map { it.primitive }, segments.map { it.id })
        assertEquals(LraPattern.LANDING.beats.map { it.scale }, segments.map { it.scale })
        assertEquals(VibrationAttributes.USAGE_TOUCH, (motor.vibrationAttributesFromLastVibration as VibrationAttributes).usage)
    }

    @Test fun aMotorWithoutPrimitivesPlaysTheEnvelope() {
        device(amplitude = true)
        assertTrue(LraHaptics(context).play(LraPattern.LANDING))
        assertArrayEquals(LraPattern.LANDING.timings, motor.pattern)
    }

    // Android 10 to 11: the shadow of a later vibrator does not keep a ready-made effect's id.
    @Test @Config(sdk = [30]) fun aBasicMotorPlaysAReadyMadeClick() {
        device()
        assertTrue(LraHaptics(context).play(LraPattern.LANDING))
        assertEquals(VibrationEffect.EFFECT_HEAVY_CLICK, motor.effectId)
        assertTrue(LraHaptics(context).play(LraPattern.FLIP))
        assertEquals(VibrationEffect.EFFECT_CLICK, motor.effectId)
    }

    @Test fun theOpeningsOwnBeatsUseTheSamePatterns() {
        device(PRIMITIVE_SLOW_RISE, PRIMITIVE_LOW_TICK)
        val opening = OpeningHaptics(context)
        opening.turn()
        assertEquals(listOf(PRIMITIVE_SLOW_RISE), motor.primitiveSegmentsInPrimitiveEffects!!.map { it.id })
        opening.edge()
        assertEquals(PRIMITIVE_LOW_TICK, motor.primitiveSegmentsInPrimitiveEffects!!.last().id)
    }

    // ---- Silence ----

    @Test fun withoutAMotorNothingIsPlayedAndNothingBreaks() {
        motor.setHasVibrator(false)
        assertFalse(LraPattern.entries.any { LraHaptics(context).play(it) })
    }

    @Test @Config(sdk = [31]) fun theTouchFeedbackSwitchIsRespectedWhereTheSystemDoesNotDoIt() {
        device(amplitude = true)
        @Suppress("DEPRECATION")
        fun switch(on: Int) = Settings.System.putInt(context.contentResolver, Settings.System.HAPTIC_FEEDBACK_ENABLED, on)
        switch(0)
        assertFalse(LraHaptics(context).play(LraPattern.LOCK))
        switch(1)
        assertTrue(LraHaptics(context).play(LraPattern.LOCK))
    }
}
