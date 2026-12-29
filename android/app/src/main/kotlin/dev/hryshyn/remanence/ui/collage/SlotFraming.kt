package dev.hryshyn.remanence.ui.collage

import dev.hryshyn.remanence.core.model.GeneratorExpression.CropWindow
import dev.hryshyn.remanence.core.model.GeneratorExpression.Placement
import kotlin.math.max
import kotlin.math.min

/**
 * What a frame shows of its photo: [fx], [fy] are the source point at the
 * frame's centre, in fractions of the photo; [z] is the zoom over the smallest
 * picture that still fills the frame. It does not depend on the frame's shape,
 * so a photo keeps its framing from layout to layout.
 */
data class Framing(val fx: Double, val fy: Double, val z: Double)

/**
 * A photo inside its fixed frame, moved and zoomed by hand. The site's
 * `framing.ts` is the same code, and both read
 * `protocol/fixtures/slot-framing-v1.json`. Only the quantized window a framing
 * makes is ever sealed.
 */
object SlotFraming {
    const val ZOOM_MAX = 3.0

    /** How far a pinch may stretch past the limits before it springs back. */
    const val ZOOM_SLACK = 3.1

    data class Size(val width: Double, val height: Double) {
        constructor(width: Int, height: Int) : this(width.toDouble(), height.toDouble())
    }

    /** The largest centred window with the frame's shape. */
    private fun cover(source: Size, cell: Size): NormalizedCrop? {
        if (listOf(source.width, source.height, cell.width, cell.height).any { !it.isFinite() || it <= 0 }) return null
        val scale = max(cell.width / source.width, cell.height / source.height)
        if (!scale.isFinite() || scale <= 0) return null
        val width = min(1.0, cell.width / (source.width * scale))
        val height = min(1.0, cell.height / (source.height * scale))
        return NormalizedCrop(max(0.0, (1 - width) / 2), max(0.0, (1 - height) / 2), width, height)
    }

    private fun clamp(value: Double, low: Double, high: Double): Double = min(high, max(low, value))

    /** The nearest framing that leaves no empty edge; null for sizes that cannot be framed. */
    fun settle(source: Size, cell: Size, framing: Framing, zoomMax: Double = ZOOM_MAX): Framing? {
        val cover = cover(source, cell) ?: return null
        if (!framing.fx.isFinite() || !framing.fy.isFinite() || !framing.z.isFinite()) return null
        val z = clamp(framing.z, 1.0, zoomMax)
        val halfWidth = cover.width / z / 2
        val halfHeight = cover.height / z / 2
        return Framing(clamp(framing.fx, halfWidth, 1 - halfWidth), clamp(framing.fy, halfHeight, 1 - halfHeight), z)
    }

    /** What the frame shows, in fractions of the photo. */
    fun crop(source: Size, cell: Size, framing: Framing, zoomMax: Double = ZOOM_MAX): NormalizedCrop? {
        val settled = settle(source, cell, framing, zoomMax) ?: return null
        val cover = cover(source, cell) ?: return null
        val width = cover.width / settled.z
        val height = cover.height / settled.z
        return NormalizedCrop(clamp(settled.fx - width / 2, 0.0, 1 - width), clamp(settled.fy - height / 2, 0.0, 1 - height), width, height)
    }

    /** The sealed window of a framing. */
    fun window(source: Size, cell: Size, framing: Framing, zoomMax: Double = ZOOM_MAX): CropWindow? =
        crop(source, cell, framing, zoomMax)?.toCropWindow()

    /** The framing behind a sealed window, so a hand starts from what is on screen. */
    fun of(source: Size, cell: Size, window: CropWindow): Framing? {
        val cover = cover(source, cell) ?: return null
        if (window.width <= 0 || window.height <= 0) return null
        val z = max(cover.width * 10_000 / window.width, cover.height * 10_000 / window.height)
        return settle(source, cell, Framing((window.x + window.width / 2.0) / 10_000, (window.y + window.height / 2.0) / 10_000, z))
    }

    /** The photo follows the finger; [dx], [dy] are fractions of the frame. */
    fun pan(source: Size, cell: Size, framing: Framing, dx: Double, dy: Double, zoomMax: Double = ZOOM_MAX): Framing? {
        val crop = crop(source, cell, framing, zoomMax) ?: return null
        return settle(source, cell,
            Framing(crop.x + crop.width / 2 - dx * crop.width, crop.y + crop.height / 2 - dy * crop.height, framing.z), zoomMax)
    }

    /** Zooms about a point of the frame ([px], [py] in 0…1), which keeps its place under the fingers. */
    fun zoom(source: Size, cell: Size, framing: Framing, factor: Double, px: Double = 0.5, py: Double = 0.5, zoomMax: Double = ZOOM_MAX): Framing? {
        val before = crop(source, cell, framing, zoomMax) ?: return null
        if (!(factor > 0)) return null
        val z = clamp(framing.z * factor, 1.0, zoomMax)
        val scale = clamp(framing.z, 1.0, zoomMax) / z
        val width = before.width * scale
        val height = before.height * scale
        return settle(source, cell, Framing(
            before.x + px * before.width + (0.5 - px) * width,
            before.y + py * before.height + (0.5 - py) * height,
            z,
        ), zoomMax)
    }

    /**
     * Two photos trade frames; for each slot the result says whose frame its
     * photo took. Null when either is the video square, which lives only in its own.
     */
    fun swapSeats(seats: List<Int>, a: Int, b: Int, video: Int?): List<Int>? {
        if (a == b || a == video || b == video || a !in seats.indices || b !in seats.indices) return null
        return seats.toMutableList().also { it[a] = seats[b]; it[b] = seats[a] }
    }

    /**
     * The layout with the sender's swaps and framings (the site's `editView`):
     * swapped photos take each other's frame and the placements stay in authored
     * order, so the sealed expression has the same form as an untouched one. A
     * swapped photo starts centred on what its own crop held. Null when a photo
     * cannot be framed.
     */
    fun arrange(placements: List<Placement>, sources: Map<String, Size>, seats: List<Int>?, framings: Map<String, Framing>): List<Placement>? {
        if (seats != null && seats.sorted() != placements.indices.toList()) return null
        return placements.mapIndexed { index, placement ->
            val frame = placements[seats?.get(index) ?: index]
            val framing = framings[placement.contentId]
            if (frame === placement && framing == null) return@mapIndexed placement
            val source = sources[placement.contentId] ?: return null
            val wanted = framing ?: placement.crop?.let { of(source, placement.cell(), it) }?.copy(z = 1.0) ?: return null
            val window = window(source, frame.cell(), wanted) ?: return null
            frame.copy(contentId = placement.contentId, crop = window)
        }
    }

    fun Placement.cell(): Size = Size(width, height)
}
