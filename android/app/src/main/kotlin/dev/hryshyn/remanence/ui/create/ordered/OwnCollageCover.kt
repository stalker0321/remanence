package dev.hryshyn.remanence.ui.create.ordered

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.collage.CollageTextMeasurer
import dev.hryshyn.remanence.ui.collage.SongBand
import dev.hryshyn.remanence.ui.collage.renderCollageBitmap
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The "your collage" cover: the sender's frozen collage drawn off-screen by
 * the real collage paint pass, then set on a landscape postcard front.
 *
 * The collage canvas is portrait (360x640) and the printed front is
 * landscape 3:2, so the whole collage is fitted (never cropped: the note,
 * band and marks stay whole) and the side margins take the collage's own
 * paper colour, so the card reads as one designed front.
 */
object OwnCollageCover {
    /** Scene → print-size front. Null when the collage cannot be drawn (the caller keeps the photo fallback). */
    fun render(
        expression: GeneratorExpression.ResolvedExpression,
        note: String?,
        track: CapsuleTrackSnapshotV1?,
        images: Map<String, ImageBitmap>,
        measurer: CollageTextMeasurer,
        artwork: ImageBitmap? = null,
        voice: SongBand.VoiceWords? = null,
        width: Int = PlaceholderPostcardCoverGenerator.PRINT_W,
        height: Int = PlaceholderPostcardCoverGenerator.PRINT_H,
    ): Bitmap? = runCatching {
        if (images.isEmpty()) return null
        val sizes = images.mapValues { CollageRenderer.SourcePhoto(it.value.width, it.value.height) }
        val prepared = CollageRenderer.prepare(expression, note, track, sizes, measurer,
            artwork = artwork?.let { CollageRenderer.SourcePhoto(it.width, it.height) }, voice = voice)
        val scene = (prepared as? CollageRenderer.SceneResult.Ready)?.scene ?: return null
        // Render at the size the collage will occupy on the front, so nothing is resampled twice.
        val scale = min(width.toFloat() / scene.canvasWidth, height.toFloat() / scene.canvasHeight)
        val w = (scene.canvasWidth * scale).roundToInt().coerceAtLeast(1)
        val h = (scene.canvasHeight * scale).roundToInt().coerceAtLeast(1)
        val collage = renderCollageBitmap(scene, images, measurer, w, h, artwork) ?: return null
        fitOnFront(collage.asAndroidBitmap(), scene.paper, width, height)
    }.getOrNull()

    /** [collage] scaled to fit, centred on a [width] x [height] front filled with [paper]. */
    fun fitOnFront(collage: Bitmap, paper: Int, width: Int, height: Int): Bitmap {
        val front = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val c = Canvas(front)
        c.drawColor(paper or 0xFF000000.toInt())
        val scale = min(width.toFloat() / collage.width, height.toFloat() / collage.height)
        val w = collage.width * scale
        val h = collage.height * scale
        val left = (width - w) / 2f
        val top = (height - h) / 2f
        c.drawBitmap(collage, null, RectF(left, top, left + w, top + h), Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG))
        return front
    }

    /**
     * The cover for a rendered [front] (print size). The preview is a 720px
     * downscale; the print master reuses [front] itself. [key] names the
     * frozen collage so a re-render of the same choice is skipped.
     */
    fun variant(front: Bitmap, key: String): CoverVariant {
        val preview = Bitmap.createScaledBitmap(front, PlaceholderPostcardCoverGenerator.PREVIEW_W,
            PlaceholderPostcardCoverGenerator.PREVIEW_H, true)
        return CoverVariant("${PlaceholderPostcardCoverGenerator.OWN_COLLAGE_ID}-$REAL-$key", CoverArtStyle.FILM, 0, "", preview, printSource = front)
    }

    const val REAL = "real"

    fun isOwn(v: CoverVariant?): Boolean = v?.id?.startsWith(PlaceholderPostcardCoverGenerator.OWN_COLLAGE_ID) == true
    fun isReal(v: CoverVariant?): Boolean = v?.id?.startsWith("${PlaceholderPostcardCoverGenerator.OWN_COLLAGE_ID}-$REAL-") == true
}
