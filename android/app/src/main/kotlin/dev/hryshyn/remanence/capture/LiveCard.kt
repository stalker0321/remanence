package dev.hryshyn.remanence.capture

import dev.hryshyn.remanence.core.recognition.PointD

/** Finds the one postcard in a small upright camera frame: TL, TR, BR, BL in its pixels, or null. */
fun interface LiveCardFinder {
    fun findCard(argb: IntArray, width: Int, height: Int): List<PointD>?
}

/**
 * Reads whole camera frames while the person aims, once a card lies still in
 * them. Both calls come from the camera's analysis thread, one at a time, so
 * frames never queue.
 */
interface LiveFrameReader {
    fun wantsFrame(): Boolean

    /** [argb] is upright and belongs to the caller, who wipes it afterwards. */
    fun read(argb: IntArray, width: Int, height: Int)

    /** The card left the picture: what was seen of it proves nothing about the next one. */
    fun cardLost()
}

/** What the live viewfinder is connected to; empty ports leave the plain contour hint. */
class LiveScanPorts(val finder: LiveCardFinder? = null, val reader: LiveFrameReader? = null)

/** The followed card for the brackets: corners as shares of the visible picture. */
data class LiveCard(val quad: List<PointD>, val locked: Boolean, val steady: Boolean)

/** The part of an upright photo the viewfinder showed, as shares of the photo. */
data class FrameWindow(val left: Float, val top: Float, val right: Float, val bottom: Float) {
    val width: Float get() = right - left
    val height: Float get() = bottom - top

    companion object {
        val WHOLE = FrameWindow(0f, 0f, 1f, 1f)

        /** A camera buffer's crop, turned upright by [rotationDegrees] clockwise. */
        fun upright(left: Int, top: Int, right: Int, bottom: Int, width: Int, height: Int, rotationDegrees: Int): FrameWindow {
            if (width <= 0 || height <= 0) return WHOLE
            val l = left.toFloat() / width
            val t = top.toFloat() / height
            val r = right.toFloat() / width
            val b = bottom.toFloat() / height
            val window = when (((rotationDegrees % 360) + 360) % 360) {
                90 -> FrameWindow(1f - b, l, 1f - t, r)
                180 -> FrameWindow(1f - r, 1f - b, 1f - l, 1f - t)
                270 -> FrameWindow(t, 1f - r, b, 1f - l)
                else -> FrameWindow(l, t, r, b)
            }
            val sane = window.left >= 0f && window.top >= 0f && window.right <= 1f && window.bottom <= 1f &&
                window.width > 0f && window.height > 0f
            return if (sane) window else WHOLE
        }
    }
}

/** Where the viewfinder shows its picture: root pixels, with its rounded corners. */
data class ViewfinderBounds(val left: Float, val top: Float, val right: Float, val bottom: Float, val cornerPx: Float) {
    val width: Float get() = right - left
    val height: Float get() = bottom - top
}

/** Where a photo was on the screen when it was taken: its [window] filled [bounds]. */
data class PhotoPlace(val bounds: ViewfinderBounds, val window: FrameWindow = FrameWindow.WHOLE)
