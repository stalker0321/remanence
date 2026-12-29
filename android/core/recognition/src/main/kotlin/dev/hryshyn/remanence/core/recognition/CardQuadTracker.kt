package dev.hryshyn.remanence.core.recognition

import kotlin.math.abs
import kotlin.math.max

/** One card followed from frame to frame. Corners are in the pixels of the camera frame. */
data class TrackedCard(
    val quad: List<PointD>,
    /** Seen in enough frames for the brackets to leave the guide and hold it. */
    val locked: Boolean,
    /** Lying still, whole, centred and large enough to be read without the shutter. */
    val steady: Boolean,
)

/**
 * Follows the localizer's corners: jitter is averaged away, a moving card is
 * followed at once, a frame or two without a card is bridged, and another card
 * starts over. Same numbers as the site's `quadTracker.ts`. Not thread safe.
 */
class CardQuadTracker {
    private var quad: List<PointD>? = null
    private var frames = 0
    private var misses = 0
    private var stillSince = 0L

    fun update(found: List<PointD>?, width: Int, height: Int, nowMillis: Long): TrackedCard? {
        val previous = quad
        if (found == null) {
            if (previous == null) return null
            misses++
            stillSince = nowMillis
            if (misses >= LOST_FRAMES) {
                reset()
                return null
            }
            return TrackedCard(previous, frames >= LOCK_FRAMES, steady = false)
        }
        misses = 0
        val next = if (previous == null) found else CardQuadGeometry.alignTo(previous, found)
        val shift = if (previous == null) {
            Double.POSITIVE_INFINITY
        } else {
            CardQuadGeometry.largestShift(previous, next) / max(1.0, CardQuadGeometry.longestSide(next))
        }
        val shown = if (previous == null || shift > SAME_CARD_SHIFT) {
            frames = 1
            stillSince = nowMillis
            next
        } else {
            frames++
            if (shift > STILL_SHIFT) stillSince = nowMillis
            // Small differences are the localizer's noise, large ones the hand.
            CardQuadGeometry.lerp(previous, next, (shift / 0.08).coerceIn(0.35, 1.0))
        }
        quad = shown
        val locked = frames >= LOCK_FRAMES
        return TrackedCard(shown, locked, locked && nowMillis - stillSince >= STEADY_MILLIS && readable(shown, width, height))
    }

    fun reset() {
        quad = null
        frames = 0
        misses = 0
    }

    companion object {
        /** Shares of the card's longest side. */
        const val SAME_CARD_SHIFT = 0.25
        const val STILL_SHIFT = 0.035
        const val STEADY_MILLIS = 350L
        const val LOCK_FRAMES = 2
        const val LOST_FRAMES = 3

        /** The card's longest side over the frame's: a card lying across an upright frame counts the same. */
        const val MIN_LONG_SIDE = 0.38
        private const val EDGE = 0.01
        private const val OFF_CENTRE = 0.2

        /** Whole in the frame, near its middle, and large enough. */
        fun readable(quad: List<PointD>, width: Int, height: Int): Boolean {
            val centre = CardQuadGeometry.centre(quad)
            return CardQuadGeometry.longestSide(quad) >= MIN_LONG_SIDE * max(width, height) &&
                quad.all { it.x in EDGE * width..(1 - EDGE) * width && it.y in EDGE * height..(1 - EDGE) * height } &&
                abs(centre.x / width - 0.5) <= OFF_CENTRE && abs(centre.y / height - 0.5) <= OFF_CENTRE
        }
    }
}

/**
 * Opening a postcard cannot be undone and tells its sender, so one frame never
 * decides: only the same answer from two pictures in a row, taken apart in
 * time, passes. Anything else in between starts over. Not thread safe.
 */
class ConsecutiveMatchGate {
    private var answer: String? = null
    private var count = 0
    private var at = 0L

    /** [next] is what one picture matched (null: nothing). True once it is confirmed; it passes only once. */
    fun offer(next: String?, takenAtMillis: Long): Boolean {
        if (next == null || next != answer) {
            answer = next
            count = if (next == null) 0 else 1
            at = takenAtMillis
            return false
        }
        // Two pictures of the same instant are one piece of evidence.
        if (takenAtMillis - at < MIN_APART_MILLIS) return false
        at = takenAtMillis
        count++
        if (count < CONFIRMATIONS) return false
        reset()
        return true
    }

    fun reset() {
        answer = null
        count = 0
        at = 0L
    }

    companion object {
        const val CONFIRMATIONS = 2
        const val MIN_APART_MILLIS = 200L
    }
}
