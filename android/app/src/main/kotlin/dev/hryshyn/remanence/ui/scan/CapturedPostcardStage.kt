package dev.hryshyn.remanence.ui.scan

import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import androidx.compose.ui.zIndex
import dev.hryshyn.remanence.capture.CapturedPostcard
import dev.hryshyn.remanence.ui.motion.AstraCarryFront
import dev.hryshyn.remanence.ui.motion.AstraMotionSpec
import dev.hryshyn.remanence.ui.motion.LocalAstraCarryFront
import dev.hryshyn.remanence.ui.motion.OpeningRect
import dev.hryshyn.remanence.ui.motion.astraTween
import kotlinx.coroutines.delay
import kotlin.math.max
import kotlin.math.min

/**
 * The recipient's own postcard while the capsule is looked up: the frozen
 * photo stays exactly where the viewfinder showed it and fades away as the
 * card lifts off its four photographed corners, straightens and settles
 * upright in the middle. Its settled bounds and face are published for the
 * capsule opening, which turns the same card over.
 */
@Composable
fun CapturedPostcardStage(
    postcard: CapturedPostcard,
    motion: AstraMotionSpec.Resolved,
    modifier: Modifier = Modifier,
    settled: Boolean = false,
) {
    val carryFront = LocalAstraCarryFront.current
    // A settled card (the drawn stand-in) has no photo to lift out of.
    val lift = remember(postcard) { Animatable(if (motion == AstraMotionSpec.Resolved.FULL && !settled) 0f else 1f) }
    val haptics = dev.hryshyn.remanence.ui.motion.rememberOpeningHaptics()
    LaunchedEffect(postcard, motion) {
        if (motion == AstraMotionSpec.Resolved.FULL && !settled) {
            delay(LIFT_HOLD_MS)
            haptics.lift()
            lift.animateTo(1f, astraTween(LIFT_MS, FastOutSlowInEasing))
        } else {
            lift.snapTo(1f)
        }
    }
    val painter = remember { PostcardPainter() }
    var stageOrigin by remember { mutableStateOf<Offset?>(null) }
    Box(
        modifier
            .fillMaxWidth()
            .height(STAGE_HEIGHT)
            // The photo still lies where the viewfinder was, over the lines that will take its place.
            .then(if (postcard.place != null && !settled) Modifier.zIndex(1f) else Modifier.clipToBounds())
            .onGloballyPositioned { coordinates ->
                val origin = coordinates.positionInRoot()
                stageOrigin = origin
                val target = settledCardRect(coordinates.size.toSize(), postcard)
                carryFront?.publish(
                    OpeningRect(
                        origin.x + target.left,
                        origin.y + target.top,
                        origin.x + target.right,
                        origin.y + target.bottom,
                    ),
                )
                carryFront?.publishFace(postcard)
                carryFront?.publishLifting(
                    AstraCarryFront.Lifting(
                        OpeningRect(
                            origin.x, origin.y,
                            origin.x + coordinates.size.width, origin.y + coordinates.size.height,
                        ),
                    ) { lift.value },
                )
            }
            .drawBehind {
                drawIntoCanvas { canvas ->
                    painter.draw(canvas.nativeCanvas, size, postcard, lift.value, density, stageOrigin)
                }
            }
            .semantics {
                contentDescription = if (settled) "graphic postcard front" else "your postcard"
                role = Role.Image
            }
            .testTag("scan_captured_postcard"),
    )
}

/** Width / height of the card once it is upright. */
internal val CapturedPostcard.uprightRatio: Float
    get() = uprightAspect.toFloat()

/** Upright settled card: postcard proportions, centered, inside the stage. */
internal fun settledCardRect(stage: Size, postcard: CapturedPostcard): Rect {
    val ratio = postcard.uprightRatio
    val maxWidth = stage.width * 0.86f
    val width = min(maxWidth, stage.height * ratio)
    val height = width / ratio
    val left = (stage.width - width) / 2f
    val top = (stage.height - height) / 2f
    return Rect(left, top, left + width, top + height)
}

/** Photo pixels to stage pixels. */
internal class LaidPhoto(private val dx: Float, private val dy: Float, private val sx: Float, private val sy: Float) {
    fun x(photoX: Float) = dx + photoX * sx
    fun y(photoY: Float) = dy + photoY * sy
}

/**
 * Where the photo lies before the card lifts: pixel for pixel where the
 * viewfinder showed it, when that is known; otherwise covering the stage,
 * centred on the card.
 */
internal fun layPhoto(stage: Size, postcard: CapturedPostcard, stageOrigin: Offset?): LaidPhoto {
    val photo = postcard.photo
    val place = postcard.place
    if (place != null && stageOrigin != null) {
        val (bounds, window) = place
        val sx = bounds.width / (window.width * photo.width)
        val sy = bounds.height / (window.height * photo.height)
        return LaidPhoto(
            bounds.left - stageOrigin.x - window.left * photo.width * sx,
            bounds.top - stageOrigin.y - window.top * photo.height * sy,
            sx, sy,
        )
    }
    val scale = max(stage.width / photo.width, stage.height / photo.height)
    val cardX = postcard.quad.map { it.x.toFloat() }.average().toFloat()
    val cardY = postcard.quad.map { it.y.toFloat() }.average().toFloat()
    // The covering edge can land a hair short of the stage in float math;
    // an inverted range would throw, so the overflow is never positive.
    return LaidPhoto(
        (stage.width / 2f - cardX * scale).coerceIn(min(stage.width - photo.width * scale, 0f), 0f),
        (stage.height / 2f - cardY * scale).coerceIn(min(stage.height - photo.height * scale, 0f), 0f),
        scale, scale,
    )
}

/** Draws the card mapped from its photographed outline onto [dst] corners. */
internal class PostcardPainter {
    private val matrix = Matrix()
    private val photoPaint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    private val cardPaint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    private val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFF4F1EA.toInt() }
    private val edgePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = CARDSTOCK_EDGE
        strokeJoin = Paint.Join.MITER
    }
    private val holePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF000000.toInt() }
    private val path = Path()
    private val photoWindow = Path()
    private val src = FloatArray(8)
    private val dst = FloatArray(8)
    private val photoRect = RectF()

    /** [stageOrigin] is the stage's place in the root, needed to lay a photo with a [CapturedPostcard.place] back on it. */
    fun draw(
        canvas: android.graphics.Canvas,
        stage: Size,
        postcard: CapturedPostcard,
        lift: Float,
        density: Float,
        stageOrigin: Offset? = null,
    ) {
        val photo = postcard.photo
        if (photo.isRecycled) return
        val laid = layPhoto(stage, postcard, stageOrigin)
        val photoAlpha = 1f - lift
        if (photoAlpha > 0f) {
            photoRect.set(laid.x(0f), laid.y(0f), laid.x(photo.width.toFloat()), laid.y(photo.height.toFloat()))
            photoPaint.alpha = (255 * photoAlpha).toInt()
            canvas.save()
            val bounds = postcard.place?.bounds
            if (bounds != null && stageOrigin != null) {
                val left = bounds.left - stageOrigin.x
                val top = bounds.top - stageOrigin.y
                photoWindow.reset()
                photoWindow.addRoundRect(
                    left, top, left + bounds.width, top + bounds.height, bounds.cornerPx, bounds.cornerPx, Path.Direction.CW,
                )
                canvas.clipPath(photoWindow)
            }
            canvas.drawBitmap(photo, null, photoRect, photoPaint)
            if (lift > 0f) {
                // Where the card lay there is its shadow, not a second card.
                outline(postcard) { i -> laid.x(postcard.quad[i].x.toFloat()) to laid.y(postcard.quad[i].y.toFloat()) }
                holePaint.alpha = (150 * photoAlpha * min(1f, lift * 5f)).toInt()
                canvas.drawPath(path, holePaint)
            }
            canvas.restore()
        }
        val target = settledCardRect(stage, postcard)
        val corners = cornersFor(target, postcard)
        for (i in 0 until 4) {
            val p = postcard.quad[i]
            src[i * 2] = p.x.toFloat()
            src[i * 2 + 1] = p.y.toFloat()
            val fromX = laid.x(p.x.toFloat())
            val fromY = laid.y(p.y.toFloat())
            dst[i * 2] = fromX + (corners[i].x - fromX) * lift
            dst[i * 2 + 1] = fromY + (corners[i].y - fromY) * lift
        }
        outline(postcard) { i -> dst[i * 2] to dst[i * 2 + 1] }
        if (lift > 0f) {
            shadowPaint.setShadowLayer(22f * density * lift, 0f, 10f * density * lift, 0x55000000)
            canvas.drawPath(path, shadowPaint)
        }
        matrix.setPolyToPoly(src, 0, dst, 0, 4)
        canvas.save()
        canvas.clipPath(path)
        canvas.drawBitmap(photo, matrix, cardPaint)
        canvas.restore()
        if (lift > 0f) {
            edgePaint.strokeWidth = 2f * density
            edgePaint.alpha = (255 * lift).toInt()
            canvas.drawPath(path, edgePaint)
        }
    }

    private inline fun outline(postcard: CapturedPostcard, corner: (Int) -> Pair<Float, Float>) {
        path.reset()
        for (i in postcard.quad.indices) {
            val (x, y) = corner(i)
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close()
    }

    /** Target corners in the photographed corner order (TL, TR, BR, BL). */
    private fun cornersFor(target: Rect, postcard: CapturedPostcard): List<Offset> =
        listOf(target.topLeft, target.topRight, target.bottomRight, target.bottomLeft)
}

/** Draws the settled, straightened card into [size] (the opening's face). */
fun drawPostcardFace(canvas: android.graphics.Canvas, size: Size, postcard: CapturedPostcard, painter: Matrix, paint: Paint) {
    val photo = postcard.photo
    if (photo.isRecycled) return
    val src = FloatArray(8)
    postcard.quad.forEachIndexed { i, p ->
        src[i * 2] = p.x.toFloat()
        src[i * 2 + 1] = p.y.toFloat()
    }
    val dst = floatArrayOf(0f, 0f, size.width, 0f, size.width, size.height, 0f, size.height)
    painter.setPolyToPoly(src, 0, dst, 0, 4)
    canvas.save()
    canvas.clipRect(0f, 0f, size.width, size.height)
    canvas.drawBitmap(photo, painter, paint)
    canvas.restore()
}

/** Warm cardstock colour of the physical card's cut edge. */
internal const val CARDSTOCK_EDGE = 0xFFFBF8F1.toInt()

private val edgeStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    color = CARDSTOCK_EDGE
}
private val sheenPaint = Paint(Paint.ANTI_ALIAS_FLAG)

/** Crisp 2 dp cardstock border, inset so it stays inside [size]. */
fun drawPostcardEdge(canvas: android.graphics.Canvas, size: Size, density: Float) {
    val stroke = 2f * density
    edgeStroke.strokeWidth = stroke
    canvas.drawRect(stroke / 2f, stroke / 2f, size.width - stroke / 2f, size.height - stroke / 2f, edgeStroke)
}

/** Diagonal specular band at [position] 0..1 across the card; none at 0. */
fun drawPostcardSheen(canvas: android.graphics.Canvas, size: Size, position: Float) {
    if (position <= 0f) return
    val span = size.width + size.height
    val center = -0.25f * span + 1.5f * span * position
    val half = 0.18f * span
    sheenPaint.shader = android.graphics.LinearGradient(
        center - half, center - half, center + half, center + half,
        intArrayOf(0x00FFFFFF, 0x38FFFFFF, 0x00FFFFFF), floatArrayOf(0f, 0.5f, 1f),
        android.graphics.Shader.TileMode.CLAMP,
    )
    canvas.drawRect(0f, 0f, size.width, size.height, sheenPaint)
}

private val STAGE_HEIGHT = 300.dp
private const val LIFT_HOLD_MS = 160L
internal const val LIFT_MS = 900
