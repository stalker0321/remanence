package dev.hryshyn.remanence.ui.capsule

import android.graphics.Bitmap
import android.graphics.Paint
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.inset
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.motion.LocalOpeningGate
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Prints this capsule's back for the opening, whose full turns show it for a
 * moment. Drawn once, off the main thread, while the card is still held; the
 * turn then only moves one bitmap. Without an opening around it does nothing.
 */
@Composable
internal fun OfferBackToOpening(
    scene: CollageRenderer.Scene, stamp: PostcardBackStamp?, hasLetter: Boolean, selfAddressed: Boolean,
) {
    val gate = LocalOpeningGate.current ?: return
    val art = rememberPostcardStampArt() ?: return
    val fonts = rememberBackFonts()
    val assets = LocalContext.current.assets
    val lang = StampLang.of(LocalConfiguration.current.locales[0])
    val from = stringResource(R.string.postcard_back_from)
    LaunchedEffect(gate, scene, stamp) {
        val print = try {
            withContext(Dispatchers.Default) {
                val face = art.backFace(stamp, lang)
                val palette = art.palette(PostcardStamps.paletteFor(PostcardStamps.frontColors(scene)))
                val prints = face.raster?.let {
                    RasterArt.prints(RasterArt.open(assets), it, palette, RasterArt.bucket(gate.cardWidthPx * 0.245f), fonts.serifBold)
                } ?: RasterPrints.NONE
                printPostcardBack(
                    art, face, palette, fonts,
                    // A letter is read after the card has opened, never glimpsed in the turn.
                    handle = if (hasLetter || selfAddressed) null else PostcardStamps.senderHandle(scene),
                    from = from, written = !hasLetter, width = gate.cardWidthPx, ratio = gate.cardRatio, prints = prints,
                )
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            null
        } catch (_: OutOfMemoryError) {
            null
        }
        gate.offerBack(print)
    }
}

/**
 * The same card as [PostcardBack], as a picture [width] wide in the
 * proportions of the recipient's own card ([ratio], width / height), which is
 * rarely the 9:16 the back is composed for: a shorter card carries the
 * composition smaller, a wide one puts the lines beside the stamp.
 */
internal fun printPostcardBack(
    art: PostcardStampArt, face: BackFace, palette: StampPalette, fonts: BackFonts,
    handle: String?, from: String, written: Boolean, width: Int, ratio: Float, prints: RasterPrints = RasterPrints.NONE,
): Bitmap {
    val height = (width / ratio).roundToInt().coerceAtLeast(1)
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val stock = Color(art.stock)
    val accent = Color(palette.accent)
    val rule = accent.copy(alpha = 0.35f)
    val size = Size(width.toFloat(), height.toFloat())
    CanvasDrawScope().draw(Density(1f), LayoutDirection.Ltr, Canvas(bitmap.asImageBitmap()), size) {
        drawRect(stock)
        drawBackFrame(rule, (size.minDimension / 300f).coerceAtLeast(1f))
        val form = if (ratio > 1f) BackForm.wide(size) else BackForm.upright(size)
        val px = form.px
        translate(form.plateLeft, form.plateTop) { drawPlate(art, face, palette, px * form.plateScale, prints) }
        val right = form.right
        // The postmark goes down first: the stamp lies over the ends of its waves.
        val postWidth = 64f * px
        box(right - 89.8f * px, 11.2f * px, postWidth, postWidth * art.postmark.height / art.postmark.width) {
            drawPostmark(art, face, accent.copy(alpha = 0.87f), fonts)
        }
        val stampWidth = 24.5f * px
        box(right - (9.45f + 24.5f) * px, 9.45f * px, stampWidth, stampWidth * stampAspect(art, face, prints)) {
            drawStamp(art, face, palette, fonts, prints)
        }
        val lines = if (written) listOfNotNull(handle, face.place, face.date.takeIf { it.isNotEmpty() }) else emptyList()
        repeat(BACK_LINES) { index ->
            val y = form.linesTop + form.pitch * (index + 1)
            drawRect(rule, Offset(form.linesLeft, y - 0.22f * px), Size(form.linesWidth, 0.22f * px))
            val text = lines.getOrNull(index) ?: return@repeat
            var x = form.linesLeft
            val baseline = y - BACK_BASELINE * px
            if (index == 0 && handle != null) {
                val label = from.uppercase()
                svgText(label, x, baseline, 2.85f * px, fonts.sans, accent, 0.4275f * px)
                x += textWidth(label, 2.85f * px, fonts.sans, 0.4275f * px) + 2.4f * px
            }
            val room = form.linesLeft + form.linesWidth - x
            val full = textWidth(text, form.hand, fonts.hand)
            svgText(text, x, baseline, if (full > room) form.hand * room / full else form.hand, fonts.hand, Color(art.text))
        }
        svgText("REMANENCE", size.width / 2f, size.height - 9.7f * px, 2.86f * px, fonts.serif, lerp(stock, accent, 0.39f),
            1.4f * px, Paint.Align.CENTER)
    }
    // Uploaded ahead of the turn, not in its first frame.
    bitmap.prepareToDraw()
    return bitmap
}

/** Where the composition stands on a card that is not 9:16; pixels, [px] a hundredth of the composition's width. */
private class BackForm(
    val px: Float, val right: Float,
    val plateLeft: Float, val plateTop: Float, val plateScale: Float,
    val linesLeft: Float, val linesWidth: Float, val linesTop: Float, val pitch: Float, val hand: Float,
) {
    companion object {
        /** The 9:16 composition in its own units. */
        private const val FULL_HEIGHT = 640f / 3.6f
        private const val WIDE_HEIGHT = 78f

        fun upright(size: Size): BackForm {
            val px = min(size.width / 100f, size.height / FULL_HEIGHT)
            // The header keeps to the right edge and the lines to the left: only the middle gives way.
            val left = 11f * px
            return BackForm(px, size.width, (size.width - 100f * px) / 2f, 0f, 1f,
                left, size.width - 2f * left, BACK_LINES_TOP * px, BACK_LINE_PITCH * px, BACK_HAND * px)
        }

        fun wide(size: Size): BackForm {
            val px = size.height / WIDE_HEIGHT
            val left = 11f * px
            return BackForm(px, size.width, size.width / 2f - 27.5f * px, -17f * px, 0.55f,
                left, size.width * 0.55f, 33f * px, 8f * px, 5f * px)
        }
    }
}

private inline fun DrawScope.box(left: Float, top: Float, width: Float, height: Float, draw: DrawScope.() -> Unit) =
    inset(left, top, size.width - left - width, size.height - top - height, draw)
