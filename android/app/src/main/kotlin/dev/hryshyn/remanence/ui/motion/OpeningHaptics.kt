package dev.hryshyn.remanence.ui.motion

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import dev.hryshyn.remanence.ui.haptics.LraHaptics
import dev.hryshyn.remanence.ui.haptics.LraPattern

/**
 * Tactile beats while the card moves by itself: it lifts out of the photo, the
 * turn swells, the edge passes. The discrete moments around them (caught,
 * landed, turned by hand) are the shared cues of `RemanenceHaptics`; both play
 * the patterns of [LraPattern].
 */
internal class OpeningHaptics(context: Context) {
    private val motor = LraHaptics(context)

    /** Card lets go of the table. */
    fun lift() = motor.play(LraPattern.LIFT_OFF)

    /** The turn starts to build. */
    fun turn() = motor.play(LraPattern.RISE)

    /** The card passes edge-on: its back, the capsule, comes into view. */
    fun edge() = motor.play(LraPattern.MID_AIR)
}

@Composable
internal fun rememberOpeningHaptics(): OpeningHaptics {
    val context = LocalContext.current
    return remember(context) { OpeningHaptics(context.applicationContext) }
}
