package dev.hryshyn.remanence.ui.motion

import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.os.Build
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

/**
 * The light on a card that turns above the table. Everything here is a pure
 * function of the card's pose, sampled in the same frame that places the card,
 * so the shadow can never trail it. The platform's elevation shadow is not
 * used: for a layer turned in depth it falls as a skewed wedge.
 */
internal data class CardShadow(
    /** Mask blur radius, px. */
    val blur: Float,
    /** The light stands above and a little to the left. */
    val offset: Offset,
    val alpha: Float,
)

/** The higher the card is held ([lift] 0..1), the softer, fainter and further away its shadow. */
internal fun cardShadow(
    lift: Float,
    density: Float,
    strength: Float = 1f,
    /** 0..1: how far a card that has left the hand is above the table. */
    height: Float = 0f,
): CardShadow {
    val l = lift.coerceIn(0f, 1f)
    return CardShadow(
        blur = (10f + 14f * l + 12f * height) * density,
        offset = Offset(3f * l * density, (4f + 7f * l) * density),
        alpha = ((0.24f - 0.07f * l) * strength * (1f - 0.4f * height)).coerceIn(0f, 1f),
    )
}

/** How high a card turning in place by [degrees] stands: 0 lying flat, 1 on its edge. */
internal fun turnLift(degrees: Float): Float = abs(sin(degrees * PI.toFloat() / 180f))

/**
 * The card's outline as the light from straight above lays it on the table:
 * TL, TR, BR, BL as x, y pairs. [rect] is the card lying flat; the pose turns
 * it about its pivot in the order the layers do (Z, then Y, then X). Edge-on
 * the outline closes to a line. A pose that says where its shadow falls
 * ([RevealPose.ground]) has it laid there instead.
 */
internal fun shadowOutline(rect: Rect, pose: RevealPose): FloatArray {
    pose.ground?.let { ground ->
        val x = rect.center.x + ground.x * rect.width
        val y = rect.center.y + ground.y * rect.width
        val rx = ground.rightX * rect.width / 2f
        val ry = ground.rightY * rect.width / 2f
        val dx = ground.downX * rect.width / 2f
        val dy = ground.downY * rect.width / 2f
        return floatArrayOf(
            x - rx - dx, y - ry - dy, x + rx - dx, y + ry - dy, x + rx + dx, y + ry + dy, x - rx + dx, y - ry + dy,
        )
    }
    val rad = PI.toFloat() / 180f
    val cx = cos(pose.rotationX * rad)
    val sx = sin(pose.rotationX * rad)
    val cy = cos(pose.rotationY * rad)
    val sy = sin(pose.rotationY * rad)
    val cz = cos(pose.rotationZ * rad)
    val sz = sin(pose.rotationZ * rad)
    val px = rect.left + pose.pivotX * rect.width
    val py = rect.top + pose.pivotY * rect.height
    val out = FloatArray(8)
    listOf(rect.topLeft, rect.topRight, rect.bottomRight, rect.bottomLeft).forEachIndexed { i, corner ->
        val x = (corner.x - px) * pose.scale
        val y = (corner.y - py) * pose.scale
        val zx = x * cz - y * sz
        val zy = x * sz + y * cz
        out[i * 2] = px + zx * cy + pose.translationX * rect.width
        out[i * 2 + 1] = py + zy * cx + zx * sx * sy + pose.translationY * rect.height
    }
    return out
}

/** Draws the shadow; one instance per card, reusing its paint and path. */
internal class CardShadowPainter {
    private val path = Path()
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL_AND_STROKE }

    fun draw(canvas: Canvas, outline: FloatArray, shadow: CardShadow, density: Float) {
        // Older hardware canvases ignore mask filters and would paint a hard slab.
        if (shadow.alpha <= 0f || Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return
        path.rewind()
        path.moveTo(outline[0], outline[1])
        for (i in 1 until 4) path.lineTo(outline[i * 2], outline[i * 2 + 1])
        path.close()
        path.offset(shadow.offset.x, shadow.offset.y)
        // The card's own thickness: on its edge it still leaves a thin soft line.
        paint.strokeWidth = 2f * density
        paint.maskFilter = BlurMaskFilter(shadow.blur, BlurMaskFilter.Blur.NORMAL)
        paint.color = (shadow.alpha * 255).toInt() shl 24
        canvas.drawPath(path, paint)
    }
}
