package dev.hryshyn.remanence.capture

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.hryshyn.remanence.core.recognition.CardQuadGeometry
import dev.hryshyn.remanence.core.recognition.PointD
import dev.hryshyn.remanence.core.recognition.PostcardGuideGeometry
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.min

/** Time in which the brackets close about two thirds of the way to the card. */
private const val GLIDE_MILLIS = 90.0
/** Arm length over the shorter of the two sides that meet in the corner. */
private const val ARM = 0.13

/** The brackets' next place: always on the way to [target], never a jump. */
internal fun glideBrackets(from: List<PointD>, target: List<PointD>, elapsedMillis: Double): List<PointD> =
    CardQuadGeometry.lerp(from, target, 1 - exp(-elapsedMillis.coerceAtLeast(0.0) / GLIDE_MILLIS))

/** Start, corner and end of each bracket, lying in the card's own perspective. */
internal fun bracketArms(quad: List<PointD>): List<Triple<PointD, PointD, PointD>> = quad.indices.map { i ->
    val corner = quad[i]
    val before = quad[(i + 3) % 4]
    val after = quad[(i + 1) % 4]
    fun length(to: PointD) = hypot(to.x - corner.x, to.y - corner.y)
    val arm = ARM * min(length(before), length(after))
    fun toward(to: PointD): PointD {
        val share = arm / length(to).coerceAtLeast(1.0)
        return PointD(corner.x + (to.x - corner.x) * share, corner.y + (to.y - corner.y) * share)
    }
    Triple(toward(before), corner, toward(after))
}

private fun guideCorners(width: Double, height: Double): List<PointD> {
    val guide = PostcardGuideGeometry.normalizedFor(width, height)
    return listOf(
        PointD(guide.left, guide.top), PointD(guide.right, guide.top),
        PointD(guide.right, guide.bottom), PointD(guide.left, guide.bottom),
    )
}

/**
 * Four corner brackets over the viewfinder: at rest they outline the guide,
 * and they glide onto the card's own corners once it is found. The guide is
 * the recognition pipeline's shared geometry.
 */
@Composable
internal fun LiveBrackets(card: LiveCard?, ready: Boolean, modifier: Modifier = Modifier) {
    // Corners as shares of the picture; null until the first card, when the guide is their place.
    var shown by remember { mutableStateOf<List<PointD>?>(null) }
    var guide by remember { mutableStateOf<List<PointD>?>(null) }
    val target = card?.takeIf { it.locked }?.quad ?: guide
    LaunchedEffect(target) {
        val goal = target ?: return@LaunchedEffect
        // Runs only while the brackets are on their way: a resting viewfinder asks for no frames.
        var from = shown ?: guide ?: goal
        val aligned = CardQuadGeometry.alignTo(from, goal)
        var last: Long? = null
        while (CardQuadGeometry.largestShift(from, aligned) > SETTLED) {
            withFrameNanos { now ->
                from = glideBrackets(from, aligned, last?.let { (now - it) / 1e6 } ?: 0.0)
                last = now
                shown = from
            }
        }
        shown = aligned
    }
    Canvas(
        modifier.testTag("postcard_guide_overlay").onSizeChanged {
            if (it.width > 0 && it.height > 0) guide = guideCorners(it.width.toDouble(), it.height.toDouble())
        },
    ) {
        val corners = shown ?: guide ?: return@Canvas
        val arms = bracketArms(corners.map { PointD(it.x * size.width, it.y * size.height) })
        val path = Path()
        for ((start, corner, end) in arms) {
            path.moveTo(start.x.toFloat(), start.y.toFloat())
            path.lineTo(corner.x.toFloat(), corner.y.toFloat())
            path.lineTo(end.x.toFloat(), end.y.toFloat())
        }
        // White while searching, warm once the postcard sits well, heavier once it lies still.
        val ink = if (ready) LIVE_READY_WARM else Color.White
        val width = (if (card?.steady == true) 3.5.dp else 2.5.dp).toPx()
        for ((color, stroke) in listOf(Color.Black.copy(alpha = 0.22f) to width + 2.dp.toPx(), ink to width)) {
            drawPath(path, color, style = Stroke(stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

/** A share of the picture too small to see. */
private const val SETTLED = 0.0008

internal val LIVE_READY_WARM = Color(0xFFF2CE8A)
