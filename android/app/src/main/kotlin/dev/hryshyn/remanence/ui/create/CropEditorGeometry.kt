package dev.hryshyn.remanence.ui.create

import dev.hryshyn.remanence.ui.collage.CropTransform
import dev.hryshyn.remanence.ui.collage.FixedFrameCropCorrection
import dev.hryshyn.remanence.ui.collage.NormalizedCrop
import kotlin.math.max

internal data class Offset2(val x: Double, val y: Double)

/** Pixel rectangle inside the crop workspace. */
internal data class PxRect(val left: Double, val top: Double, val width: Double, val height: Double)

/**
 * Source-coordinate geometry of the crop editor: a static slot-aspect frame with the
 * photo panned/zoomed beneath it. The retained source window is the state; the
 * frame never moves.
 */
internal object CropEditorGeometry {
    private const val MAX_ZOOM = 1.25

    /** Static centered frame of [aspect] (w/h) fitted into the workspace with a visible margin. */
    fun frameRect(
        workspaceWidth: Double,
        workspaceHeight: Double,
        aspect: Double,
        marginPx: Double,
        maxFraction: Double = .84,
    ): PxRect {
        val availW = minOf(workspaceWidth * maxFraction, workspaceWidth - 2 * marginPx).coerceAtLeast(1.0)
        val availH = minOf(workspaceHeight * maxFraction, workspaceHeight - 2 * marginPx).coerceAtLeast(1.0)
        val safeAspect = if (aspect.isFinite() && aspect > 0) aspect else 1.0
        val width = if (availW / availH > safeAspect) availH * safeAspect else availW
        val height = width / safeAspect
        return PxRect((workspaceWidth - width) / 2, (workspaceHeight - height) / 2, width, height)
    }

    /** Whole source bitmap placed so that [retained] lands exactly on [frame]. */
    fun photoRect(frame: PxRect, retained: NormalizedCrop): PxRect {
        val width = frame.width / retained.width
        val height = frame.height / retained.height
        return PxRect(frame.left - retained.x * width, frame.top - retained.y * height, width, height)
    }

    /** Pinch about a workspace point; the source point under it stays under the fingers. */
    fun pinch(
        base: NormalizedCrop,
        transform: CropTransform,
        zoomFactor: Double,
        centroidPx: Offset2,
        frame: PxRect,
    ): CropTransform? {
        val retained = window(base, transform) ?: return null
        val photo = photoRect(frame, retained)
        return gesture(base, transform, 0.0, 0.0, zoomFactor,
            (centroidPx.x - photo.left) / photo.width, (centroidPx.y - photo.top) / photo.height)
    }

    /** Finger drag by [panX]/[panY] px moves the PHOTO, so the retained window moves the opposite way. */
    fun panPhoto(
        base: NormalizedCrop,
        transform: CropTransform,
        panX: Double,
        panY: Double,
        frame: PxRect,
    ): CropTransform? {
        val retained = window(base, transform) ?: return null
        val photo = photoRect(frame, retained)
        return gesture(base, transform, -panX / photo.width, -panY / photo.height, 1.0, .5, .5)
    }

    fun clamp(base: NormalizedCrop, transform: CropTransform): CropTransform? {
        if (!valid(base) || !transform.z.isFinite() || !transform.xPercent.isFinite() ||
            !transform.yPercent.isFinite()
        ) return null
        // Zooming out can recover the source around the solver's initial crop.
        // The frame always keeps its slot aspect and never crosses the source edge.
        val zoom = transform.z.coerceIn(max(base.width, base.height), MAX_ZOOM)
        val width = base.width / zoom
        val height = base.height / zoom
        val centerX = (base.x + base.width / 2 - transform.xPercent * width / 100)
            .coerceIn(width / 2, 1 - width / 2)
        val centerY = (base.y + base.height / 2 - transform.yPercent * height / 100)
            .coerceIn(height / 2, 1 - height / 2)
        return CropTransform(
            zoom,
            (base.x + base.width / 2 - centerX) * 100 / width,
            (base.y + base.height / 2 - centerY) * 100 / height,
        )
    }

    fun window(base: NormalizedCrop, transform: CropTransform): NormalizedCrop? =
        clamp(base, transform)?.let { FixedFrameCropCorrection.sourceWindow(base, it) }

    /**
     * Drag deltas and pinch centroid are fractions of the fitted source, excluding
     * letterboxing. Positive drag shifts the retained WINDOW in that direction (the photo
     * therefore moves the opposite way; see [panPhoto]).
     * Pinching out narrows the retained area around the pinch centroid.
     */
    fun gesture(
        base: NormalizedCrop,
        transform: CropTransform,
        dragX: Double,
        dragY: Double,
        zoomFactor: Double,
        centroidX: Double,
        centroidY: Double,
    ): CropTransform? {
        if (!dragX.isFinite() || !dragY.isFinite() || !zoomFactor.isFinite() ||
            zoomFactor <= 0 || !centroidX.isFinite() || !centroidY.isFinite()
        ) return null
        val bounded = clamp(base, transform) ?: return null
        val before = window(base, bounded) ?: return null
        val zoom = (bounded.z * zoomFactor).coerceIn(max(base.width, base.height), MAX_ZOOM)
        val scale = bounded.z / zoom
        val width = base.width / zoom
        val height = base.height / zoom
        val left = centroidX + (before.x - centroidX) * scale + dragX
        val top = centroidY + (before.y - centroidY) * scale + dragY
        return clamp(base, CropTransform(
            zoom,
            (base.x + base.width / 2 - left - width / 2) * 100 / width,
            (base.y + base.height / 2 - top - height / 2) * 100 / height,
        ))
    }

    private fun valid(crop: NormalizedCrop): Boolean =
        crop.x.isFinite() && crop.y.isFinite() && crop.width.isFinite() && crop.height.isFinite() &&
            crop.width > 0 && crop.height > 0 && crop.x >= 0 && crop.y >= 0 &&
            crop.x + crop.width <= 1.000001 && crop.y + crop.height <= 1.000001
}
