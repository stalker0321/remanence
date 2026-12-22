package dev.hryshyn.remanence.ui.motion

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.IntSize

/**
 * The one transition between ordinary screens and steps: the new surface
 * dissolves in over the last frame of the old one, which stays whole
 * underneath. What both share never dims, and no empty background shows.
 *
 * Only the *drawing* of the old surface outlives the change. Its composition is
 * disposed at once, as before: it cannot be tapped, holds no test tags or
 * semantics, has released its camera, and cannot react to view-model state that
 * already belongs to the next step. The drawing is dropped when the dissolve
 * ends, or immediately when a change does not animate (sign-out, reduced
 * motion), so no private pixel is ever drawn after the session.
 *
 * Content that stays composed across the change (a retained preparer) is
 * simply redrawn in place while the parts around it dissolve.
 *
 * The host must sit at a stable position above whatever [contentKey] switches.
 * [animate] decides per change whether the dissolve plays. The very first
 * composition never fades. [background] is what the surface stands on.
 */
@Composable
fun AstraCrossfade(
    motion: AstraMotionSpec.Resolved,
    contentKey: Any?,
    modifier: Modifier = Modifier,
    animate: (from: Any?, to: Any?) -> Boolean = { _, _ -> true },
    background: Color = MaterialTheme.colorScheme.background,
    content: @Composable () -> Unit,
) {
    val first = rememberGraphicsLayer()
    val second = rememberGraphicsLayer()
    val state = remember(first, second) { Dissolve(contentKey, live = first, frozen = second) }
    val progress = remember { Animatable(1f) }
    val currentAnimate by rememberUpdatedState(animate)
    val density = LocalDensity.current
    val direction = LocalLayoutDirection.current

    if (contentKey != state.key) {
        val from = state.key
        state.key = contentKey
        state.turn(motion != AstraMotionSpec.Resolved.INSTANT && currentAnimate(from, contentKey))
    }

    LaunchedEffect(state, state.turns, motion) {
        if (state.dissolving && motion != AstraMotionSpec.Resolved.INSTANT) {
            if (state.pending) {
                progress.snapTo(0f)
                state.pending = false
            }
            progress.animateTo(1f, astraTween(AstraMotionSpec.crossfadeMs(motion), FastOutSlowInEasing))
        }
        state.pending = false
        state.dissolving = false
        // Recording nothing releases the old surface's pixels.
        state.frozen.record(density, direction, IntSize(1, 1)) { }
        progress.snapTo(1f)
    }

    Box(
        modifier
            .drawBehind { if (state.dissolving && onHardware()) drawLayer(state.frozen) }
            .graphicsLayer {
                val animated = progress.value
                alpha = if (!state.dissolving) 1f else if (state.pending) 0f else animated
            }
            .drawWithContent {
                state.recording
                if (!onHardware()) {
                    drawContent()
                    return@drawWithContent
                }
                val opaque = state.dissolving
                state.live.record {
                    if (opaque) drawRect(background)
                    this@drawWithContent.drawContent()
                }
                drawLayer(state.live)
            },
    ) {
        content()
    }
}

/** A software canvas cannot replay a recorded layer: it would draw the live content instead. */
private fun DrawScope.onHardware(): Boolean = drawContext.canvas.nativeCanvas.isHardwareAccelerated

private class Dissolve(var key: Any?, var live: GraphicsLayer, var frozen: GraphicsLayer) {
    /** Changes so far: restarts the animation. Plain, since only composition reads it. */
    var turns = 0
        private set
    /** The same count for the drawing, which has to record into the swapped layer. */
    var recording by mutableIntStateOf(0)
        private set
    var dissolving by mutableStateOf(false)
    /** The first frame draws the new surface transparent, before the animation has started. */
    var pending = false

    /** The surface drawn so far becomes the frozen one; the next is recorded afresh. */
    fun turn(animated: Boolean) {
        live = frozen.also { frozen = live }
        turns++
        recording = turns
        pending = animated
        dissolving = animated
    }
}
