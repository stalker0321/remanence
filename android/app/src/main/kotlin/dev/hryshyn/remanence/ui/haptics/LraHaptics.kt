package dev.hryshyn.remanence.ui.haptics

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibrationEffect.Composition.PRIMITIVE_CLICK
import android.os.VibrationEffect.Composition.PRIMITIVE_LOW_TICK
import android.os.VibrationEffect.Composition.PRIMITIVE_QUICK_RISE
import android.os.VibrationEffect.Composition.PRIMITIVE_SLOW_RISE
import android.os.VibrationEffect.Composition.PRIMITIVE_THUD
import android.os.VibrationEffect.Composition.PRIMITIVE_TICK
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings

/** One primitive of a composition, [delayMs] after the one before it has ended. */
internal data class Beat(val primitive: Int, val scale: Float, val delayMs: Int = 0)

/**
 * The signature moments, composed for a linear motor. Each is written three
 * times: as [beats] for motors that know the primitives, as an amplitude
 * envelope ([timings], [amplitudes]) for those that only take strengths, and as
 * one ready-made effect ([basic]) for the rest.
 */
internal enum class LraPattern(
    val beats: List<Beat>,
    val timings: LongArray,
    val amplitudes: IntArray,
    val basic: Int,
) {
    /** The postcard is caught: a camera's two-stage lock. */
    LOCK(
        listOf(Beat(PRIMITIVE_TICK, 0.55f), Beat(PRIMITIVE_CLICK, 0.85f, 42)),
        longArrayOf(0, 10, 42, 16), intArrayOf(0, 135, 0, 230), VibrationEffect.EFFECT_HEAVY_CLICK,
    ),

    /** The card lets go of the photo it was taken in. */
    LIFT_OFF(
        listOf(Beat(PRIMITIVE_LOW_TICK, 0.6f), Beat(PRIMITIVE_TICK, 0.3f, 40)),
        longArrayOf(0, 12, 40, 8), intArrayOf(0, 95, 0, 70), VibrationEffect.EFFECT_TICK,
    ),

    /** The turn builds: a swell that lasts until the card stands on its edge. */
    RISE(
        listOf(Beat(PRIMITIVE_SLOW_RISE, 0.8f)),
        longArrayOf(0, 45, 45, 45, 45, 45, 45, 45, 45, 45, 45), intArrayOf(0, 10, 18, 28, 40, 55, 72, 92, 115, 140, 170),
        VibrationEffect.EFFECT_CLICK,
    ),

    /** The card passes its edge in mid-air. */
    MID_AIR(
        listOf(Beat(PRIMITIVE_LOW_TICK, 0.45f)),
        longArrayOf(0, 14), intArrayOf(0, 110), VibrationEffect.EFFECT_TICK,
    ),

    /** The living card lands face up: a deep soft thud, then the edge of the paper. */
    LANDING(
        listOf(Beat(PRIMITIVE_QUICK_RISE, 0.65f), Beat(PRIMITIVE_THUD, 1f), Beat(PRIMITIVE_CLICK, 0.72f, 28)),
        longArrayOf(0, 25, 25, 25, 35, 30, 30, 30, 28, 14), intArrayOf(0, 45, 95, 150, 255, 165, 85, 35, 0, 190),
        VibrationEffect.EFFECT_HEAVY_CLICK,
    ),

    /** Cardstock snapping over in the hand. */
    FLIP(
        listOf(Beat(PRIMITIVE_QUICK_RISE, 0.45f), Beat(PRIMITIVE_TICK, 0.7f, 25)),
        longArrayOf(0, 20, 20, 20, 25, 12), intArrayOf(0, 30, 65, 105, 0, 180), VibrationEffect.EFFECT_CLICK,
    ),

    STAMP_OUT(listOf(Beat(PRIMITIVE_TICK, 0.5f)), longArrayOf(0, 11), intArrayOf(0, 130), VibrationEffect.EFFECT_CLICK),
    STAMP_BACK(listOf(Beat(PRIMITIVE_LOW_TICK, 0.3f)), longArrayOf(0, 11), intArrayOf(0, 75), VibrationEffect.EFFECT_TICK),
    PHOTO_LIFT(listOf(Beat(PRIMITIVE_CLICK, 0.75f)), longArrayOf(0, 16), intArrayOf(0, 200), VibrationEffect.EFFECT_HEAVY_CLICK),
    SLOT_ENTER(listOf(Beat(PRIMITIVE_LOW_TICK, 0.4f)), longArrayOf(0, 10), intArrayOf(0, 95), VibrationEffect.EFFECT_TICK),
    PHOTO_DROP(
        listOf(Beat(PRIMITIVE_THUD, 0.7f)),
        longArrayOf(0, 28, 22, 22), intArrayOf(0, 190, 95, 35), VibrationEffect.EFFECT_HEAVY_CLICK,
    ),
    ZOOM_DETENT(listOf(Beat(PRIMITIVE_LOW_TICK, 0.35f)), longArrayOf(0, 10), intArrayOf(0, 85), VibrationEffect.EFFECT_TICK),
}

/** What a device is given for a pattern. */
internal sealed interface LraRoute {
    data class Composed(val beats: List<Beat>) : LraRoute
    data object Envelope : LraRoute
    data class Basic(val effect: Int) : LraRoute
    /** Before Android 10 there is nothing ready-made: one short pulse. */
    data object Pulse : LraRoute
}

/** The best this device can do. [supports] is asked about all the primitives at once, on Android 11 and later. */
internal fun LraPattern.route(sdk: Int, amplitudeControl: Boolean, supports: (IntArray) -> Boolean): LraRoute {
    if (sdk >= Build.VERSION_CODES.R) {
        // Two of the primitives came with Android 12; Android 11 gets their nearest relatives.
        val known = if (sdk >= Build.VERSION_CODES.S) beats else beats.map {
            when (it.primitive) {
                PRIMITIVE_LOW_TICK -> it.copy(primitive = PRIMITIVE_TICK, scale = it.scale * 0.7f)
                PRIMITIVE_THUD -> it.copy(primitive = PRIMITIVE_CLICK)
                else -> it
            }
        }
        if (supports(known.map { it.primitive }.toIntArray())) return LraRoute.Composed(known)
    }
    return when {
        amplitudeControl -> LraRoute.Envelope
        sdk >= Build.VERSION_CODES.Q -> LraRoute.Basic(basic)
        else -> LraRoute.Pulse
    }
}

/**
 * Plays the patterns. Everything is best effort: no motor, a refusal or a
 * headless test is silence, never a crash. The vibrations are touch feedback,
 * so the system's own switch and strength for it stay in charge.
 */
internal class LraHaptics(private val context: Context) {
    private val vibrator: Vibrator? by lazy {
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                context.getSystemService(VibratorManager::class.java)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
        }.getOrNull()?.takeIf { it.hasVibrator() }
    }

    /** False when nothing was played. */
    fun play(pattern: LraPattern): Boolean = runCatching {
        val motor = vibrator ?: return@runCatching false
        if (!touchFeedbackOn()) return@runCatching false
        val route = pattern.route(Build.VERSION.SDK_INT, motor.hasAmplitudeControl()) {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && motor.areAllPrimitivesSupported(*it)
        }
        val effect = effectOf(pattern, route) ?: return@runCatching false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            motor.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH))
        } else {
            @Suppress("DEPRECATION")
            motor.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION).build())
        }
        true
    }.getOrDefault(false)

    private fun effectOf(pattern: LraPattern, route: LraRoute): VibrationEffect? = when (route) {
        is LraRoute.Composed -> if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) null else {
            VibrationEffect.startComposition()
                .apply { route.beats.forEach { addPrimitive(it.primitive, it.scale.coerceIn(0f, 1f), it.delayMs) } }
                .compose()
        }
        LraRoute.Envelope -> VibrationEffect.createWaveform(pattern.timings, pattern.amplitudes, -1)
        is LraRoute.Basic -> if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) null else VibrationEffect.createPredefined(route.effect)
        LraRoute.Pulse -> VibrationEffect.createOneShot(PULSE_MS, VibrationEffect.DEFAULT_AMPLITUDE)
    }

    /** From Android 13 the vibrator service reads the setting itself; before that only a view's own feedback did. */
    @Suppress("DEPRECATION")
    private fun touchFeedbackOn(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ||
        Settings.System.getInt(context.contentResolver, Settings.System.HAPTIC_FEEDBACK_ENABLED, 1) != 0

    private companion object {
        const val PULSE_MS = 14L
    }
}
