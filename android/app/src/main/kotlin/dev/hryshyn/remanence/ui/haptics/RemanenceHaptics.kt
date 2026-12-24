package dev.hryshyn.remanence.ui.haptics

import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.View
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalView

/**
 * What the hand feels, named by the physical moment and not by its strength.
 * One cue per discrete event: never per drag frame, never on ordinary buttons.
 * The site's `ui/haptics.ts` has the same six.
 */
enum class HapticCue {
    /** A light notch: another layout, style, cover, place, date or stamp. */
    Tick,

    /** A mechanical click: the photo is taken, a recording starts or stops. */
    Shutter,

    /** Paper snapping over: a card turned by hand, or settling after its reveal. */
    CardFlip,

    /** A stamp pressed onto paper: put in, received, or the postcard is sent. */
    StampPress,

    /** The photo or the search did not work and asks for another try. */
    Reject,

    /** The postcard is recognized and its opening begins. */
    MatchLocked,
}

fun interface RemanenceHaptics {
    fun perform(cue: HapticCue)
}

/** Null uses the platform feedback of the current view; tests provide a recorder. */
val LocalRemanenceHaptics = staticCompositionLocalOf<RemanenceHaptics?> { null }

@Composable
fun rememberRemanenceHaptics(): RemanenceHaptics {
    val provided = LocalRemanenceHaptics.current
    val view = LocalView.current
    return remember(provided, view) { provided ?: ViewHaptics(view) }
}

/** The view's own feedback: the system's touch-feedback setting decides, and no permission is involved. */
internal class ViewHaptics(private val view: View) : RemanenceHaptics {
    override fun perform(cue: HapticCue) {
        view.performHapticFeedback(cue.feedbackConstant(Build.VERSION.SDK_INT))
    }
}

/** Constants newer than [sdk] are unknown to that device and would be silent, so each cue has an older stand-in. */
internal fun HapticCue.feedbackConstant(sdk: Int): Int = when (this) {
    HapticCue.Tick ->
        if (sdk >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) HapticFeedbackConstants.SEGMENT_FREQUENT_TICK
        else HapticFeedbackConstants.CLOCK_TICK
    HapticCue.Shutter ->
        if (sdk >= Build.VERSION_CODES.R) HapticFeedbackConstants.GESTURE_START
        else HapticFeedbackConstants.CONTEXT_CLICK
    HapticCue.CardFlip ->
        if (sdk >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE
        else HapticFeedbackConstants.CLOCK_TICK
    HapticCue.StampPress, HapticCue.MatchLocked ->
        if (sdk >= Build.VERSION_CODES.R) HapticFeedbackConstants.CONFIRM
        else HapticFeedbackConstants.CONTEXT_CLICK
    HapticCue.Reject ->
        if (sdk >= Build.VERSION_CODES.R) HapticFeedbackConstants.REJECT
        else HapticFeedbackConstants.LONG_PRESS
}
