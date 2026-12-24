package dev.hryshyn.remanence.ui.motion

import androidx.compose.runtime.ProvidableCompositionLocal
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect

/** The card's bounds in root pixels, handed from Scan to the opening ([AstraPostcardFlip]). */
data class OpeningRect(val left: Float, val top: Float, val right: Float, val bottom: Float) {
    val width: Float get() = right - left
    val height: Float get() = bottom - top
    val centerX: Float get() = (left + right) / 2f
    val centerY: Float get() = (top + bottom) / 2f
    val center: Offset get() = Offset(centerX, centerY)
}

fun Rect.toOpeningRect(): OpeningRect = OpeningRect(left, top, right, bottom)

/**
 * One-shot holder for the Scan postcard bounds. Published from layout,
 * consumed once by the Capsule entry; clearing on read bounds the write to a
 * single snapshot update so no recomposition loop can form.
 */
class AstraCarryFront {
    var rect: OpeningRect? by mutableStateOf(null)
        private set

    fun publish(value: OpeningRect) {
        rect = value
    }

    /** The photographed card shown at [rect], when the scan captured one. */
    var face: dev.hryshyn.remanence.capture.CapturedPostcard? by mutableStateOf(null)
        private set

    fun publishFace(value: dev.hryshyn.remanence.capture.CapturedPostcard?) {
        if (face !== value) face = value
    }

    /**
     * The scan stage and how far the card has lifted out of its photo: a quick
     * match opens the capsule mid-lift, and the opening finishes that lift.
     */
    class Lifting(val stage: OpeningRect, val progress: () -> Float)

    private var lifting: Lifting? = null

    fun publishLifting(value: Lifting) {
        lifting = value
    }

    /** Takes the published lift; at most once per handoff. */
    fun consumeLifting(): Lifting? = lifting.also { lifting = null }

    fun clear() {
        rect = null
        face = null
        lifting = null
    }

    /** Takes the published face together with its rect; see [consumeIf]. */
    fun consumeFaceIf(active: Boolean): dev.hryshyn.remanence.capture.CapturedPostcard? {
        val current = face
        if (active && current != null) {
            face = null
        }
        return if (active) current else null
    }

    /**
     * Returns the published rect when [active], clearing it so the opening can
     * run at most once per handoff. Writes only when a value existed.
     */
    fun consumeIf(active: Boolean): OpeningRect? {
        val current = rect
        if (active && current != null) {
            rect = null
        }
        return if (active) current else null
    }
}

val LocalAstraCarryFront: ProvidableCompositionLocal<AstraCarryFront?> =
    compositionLocalOf { null }
