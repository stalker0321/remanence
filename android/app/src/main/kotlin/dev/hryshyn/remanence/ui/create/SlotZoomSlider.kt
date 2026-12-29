package dev.hryshyn.remanence.ui.create

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.unit.dp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.collage.SlotFraming
import dev.hryshyn.remanence.ui.hold.HoldColors
import kotlin.math.abs

/** The slider's whole width beside the card, wide enough for a finger; the card leaves this much room on both sides. */
internal val SLOT_ZOOM_WIDTH = 44.dp
private val RAIL_INSET = 14.dp
private val THUMB = 10.dp

/** The thumb is taken hold of rather than jumped to when the finger lands this near it. */
private val GRAB = 26.dp

/**
 * The zoom of the open photo, on a thin rail beside the card's right edge: 1×
 * at the bottom, the most a frame allows at the top. It is there only while a
 * photo is open. The site's `ZoomSlider` is the same rail.
 */
@Composable
internal fun SlotZoomSlider(
    open: Boolean,
    /** Read while drawing, so a pinch moves the thumb without a recomposition of the card. */
    zoom: () -> Double,
    onZoom: (Double) -> Unit,
    /** The thumb fell into the notch at 1×. */
    onDetent: () -> Unit,
    onEnd: () -> Unit,
    calm: Boolean,
    modifier: Modifier = Modifier,
) {
    val label = stringResource(R.string.create_zoom)
    val currentZoom by rememberUpdatedState(zoom)
    val currentOnZoom by rememberUpdatedState(onZoom)
    val currentOnDetent by rememberUpdatedState(onDetent)
    val currentOnEnd by rememberUpdatedState(onEnd)
    val currentOpen by rememberUpdatedState(open)
    fun set(z: Double) {
        val before = currentZoom()
        if (z == before) return
        currentOnZoom(z)
        if (entersDetent(before, z)) currentOnDetent()
    }
    AnimatedVisibility(
        open, modifier,
        enter = if (calm) EnterTransition.None else fadeIn(tween(160)) + slideInHorizontally(tween(200)) { -it / 5 },
        exit = if (calm) ExitTransition.None else fadeOut(tween(140)),
    ) {
        Canvas(
            Modifier.fillMaxSize().testTag("slot_zoom")
                .semantics {
                    contentDescription = label
                    progressBarRangeInfo = ProgressBarRangeInfo(currentZoom().toFloat(), 1f..SlotFraming.ZOOM_MAX.toFloat())
                    setProgress { wanted ->
                        set(wanted.toDouble().coerceIn(1.0, SlotFraming.ZOOM_MAX))
                        currentOnEnd()
                        true
                    }
                }
                .pointerInput(Unit) {
                    awaitEachGesture {
                        val down = awaitFirstDown()
                        down.consume()
                        if (!currentOpen) return@awaitEachGesture
                        val bottom = size.height - RAIL_INSET.toPx()
                        val length = bottom - RAIL_INSET.toPx()
                        val thumb = bottom - railOfZoom(currentZoom()).toFloat() * length
                        val offset = if (abs(down.position.y - thumb) <= GRAB.toPx()) thumb - down.position.y else 0f
                        fun follow(y: Float) = set(zoomOfRail(((bottom - y - offset) / length).toDouble()))
                        if (offset == 0f) follow(down.position.y)
                        try {
                            while (true) {
                                val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                                if (change.position.y != change.previousPosition.y) follow(change.position.y)
                                change.consume()
                                if (!change.pressed) break
                            }
                        } finally {
                            currentOnEnd()
                        }
                    }
                },
        ) {
            val inset = RAIL_INSET.toPx()
            val bottom = size.height - inset
            val x = size.width / 2f
            val y = bottom - railOfZoom(zoom()).toFloat() * (bottom - inset)
            val half = 2.dp.toPx()
            drawRoundRect(HoldColors.Ink.copy(alpha = 0.18f), Offset(x - half, inset), Size(half * 2, bottom - inset), CornerRadius(half))
            drawRoundRect(HoldColors.Accent, Offset(x - half, y), Size(half * 2, bottom - y), CornerRadius(half))
            val radius = THUMB.toPx()
            for (ring in 3 downTo 1) drawCircle(Color(0x12242A3D), radius + ring * 1.2.dp.toPx(), Offset(x, y + 1.5.dp.toPx()))
            drawCircle(Color(0xFFFFFEF8), radius, Offset(x, y))
            drawCircle(HoldColors.Accent, radius, Offset(x, y), style = Stroke(1.5.dp.toPx()))
        }
    }
}
