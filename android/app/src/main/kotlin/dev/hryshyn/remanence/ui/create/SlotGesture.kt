package dev.hryshyn.remanence.ui.create

import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.collage.SlotFraming
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/*
 * What a hand does to the photos on the card, without a canvas. A tap chooses
 * the photo to frame, a hold lifts it off the card, and only a lifted photo
 * dropped on another trades places with it. The site's `slotGesture.ts` is the
 * same rules.
 */

/** A press this long, kept still, lifts the photo. */
internal const val HOLD_MS = 290L

/** How long a dropped photo takes to land. */
internal const val LAND_MS = 180

/** A lifted photo is a little larger than in its frame, but never so large that it hides where it is going (card units). */
internal fun liftScale(width: Int, height: Int): Float = minOf(LIFT_SCALE, LIFT_MAX / maxOf(width, height))
private const val LIFT_SCALE = 1.05f
private const val LIFT_MAX = 165f

/** Near its lower end the zoom slider lets go only at exactly 1. */
internal const val ZOOM_DETENT = 0.06

/** What a tap does, see [slotTap]. */
internal enum class SlotTap { OPEN, CLOSE, NONE }

/** What a tap on slot [hit] does while slot [at] is open (-1: none). It never swaps. */
internal fun slotTap(at: Int, hit: Int): SlotTap = when {
    hit < 0 || hit == at -> if (at < 0) SlotTap.NONE else SlotTap.CLOSE
    else -> SlotTap.OPEN
}

/** Two photos may trade places; the video square lives only in its own. */
internal fun canSwap(from: Int, to: Int, video: Int?): Boolean =
    from >= 0 && to >= 0 && from != to && from != video && to != video

/** Where the slider's thumb stands for a zoom: 0 at the bottom (1×), 1 at the top. */
internal fun railOfZoom(z: Double): Double = ((z - 1) / (SlotFraming.ZOOM_MAX - 1)).coerceIn(0.0, 1.0)

/** The zoom at a place on the rail, caught by the notch at 1×. */
internal fun zoomOfRail(place: Double): Double {
    val z = 1 + place.coerceIn(0.0, 1.0) * (SlotFraming.ZOOM_MAX - 1)
    return if (z < 1 + ZOOM_DETENT) 1.0 else z
}

/** The notch is felt on the way in, once. */
internal fun entersDetent(before: Double, after: Double): Boolean = before > 1 && after == 1.0

/** The frame under a card point, or -1; turned frames are met in their own axes. */
internal fun slotAt(photos: List<CollageRenderer.ScenePhoto>, x: Double, y: Double): Int = photos.indexOfFirst { photo ->
    val r = photo.destination
    val cx = r.x + r.width / 2.0
    val cy = r.y + r.height / 2.0
    val (dx, dy) = turned(x - cx, y - cy, -photo.rotationDeg)
    cx + dx >= r.x && cx + dx <= r.x + r.width && cy + dy >= r.y && cy + dy <= r.y + r.height
}

internal fun turned(x: Double, y: Double, degrees: Double): Pair<Double, Double> {
    if (degrees == 0.0) return x to y
    val angle = degrees * PI / 180
    return x * cos(angle) - y * sin(angle) to x * sin(angle) + y * cos(angle)
}
