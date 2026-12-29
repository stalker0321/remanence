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
 * The site's `ui/haptics.ts` has the same ones, but for the landing.
 */
enum class HapticCue(internal val pattern: LraPattern? = null) {
    /** A light notch: another layout, style, cover, place, date or stamp. */
    Tick,

    /** A mechanical click: the photo is taken, a recording starts or stops. */
    Shutter,

    /** Paper snapping over: a card turned by hand. */
    CardFlip(LraPattern.FLIP),

    /** A stamp pressed onto paper: put in, received, or the postcard is sent. */
    StampPress,

    /** The photo or the search did not work and asks for another try. */
    Reject,

    /** The postcard is recognized and its opening begins. */
    MatchLocked(LraPattern.LOCK),

    /** The revealed card lands face up. */
    Landing(LraPattern.LANDING),

    /** The stamp on an opened card's back comes up to be looked at. */
    StampOut(LraPattern.STAMP_OUT),

    /** The stamp goes back to its corner. */
    StampBack(LraPattern.STAMP_BACK),

    /** A photo comes off the card under the finger. */
    PhotoLift(LraPattern.PHOTO_LIFT),

    /** The lifted photo is over another it can trade with. */
    SlotEnter(LraPattern.SLOT_ENTER),

    /** Two photos have traded places. */
    PhotoDrop(LraPattern.PHOTO_DROP),

    /** The zoom slider falls into its notch at 1×. */
    ZoomDetent(LraPattern.ZOOM_DETENT),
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

/**
 * The signature moments are composed for the motor ([LraPattern]); the everyday
 * ones, and any the motor did not take, are the view's own feedback. The
 * system's touch-feedback setting decides over both.
 */
internal class ViewHaptics(private val view: View) : RemanenceHaptics {
    private val motor = LraHaptics(view.context.applicationContext)

    override fun perform(cue: HapticCue) {
        if (cue.pattern != null && view.isHapticFeedbackEnabled && motor.play(cue.pattern)) return
        view.performHapticFeedback(cue.feedbackConstant(Build.VERSION.SDK_INT))
    }
}

/** Constants newer than [sdk] are unknown to that device and would be silent, so each cue has an older stand-in. */
internal fun HapticCue.feedbackConstant(sdk: Int): Int = when (this) {
    HapticCue.Tick, HapticCue.StampOut, HapticCue.StampBack, HapticCue.SlotEnter, HapticCue.ZoomDetent ->
        if (sdk >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) HapticFeedbackConstants.SEGMENT_FREQUENT_TICK
        else HapticFeedbackConstants.CLOCK_TICK
    HapticCue.Shutter ->
        if (sdk >= Build.VERSION_CODES.R) HapticFeedbackConstants.GESTURE_START
        else HapticFeedbackConstants.CONTEXT_CLICK
    HapticCue.CardFlip ->
        if (sdk >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE
        else HapticFeedbackConstants.CLOCK_TICK
    HapticCue.StampPress, HapticCue.MatchLocked, HapticCue.Landing, HapticCue.PhotoDrop ->
        if (sdk >= Build.VERSION_CODES.R) HapticFeedbackConstants.CONFIRM
        else HapticFeedbackConstants.CONTEXT_CLICK
    HapticCue.PhotoLift -> HapticFeedbackConstants.LONG_PRESS
    HapticCue.Reject ->
        if (sdk >= Build.VERSION_CODES.R) HapticFeedbackConstants.REJECT
        else HapticFeedbackConstants.LONG_PRESS
}
