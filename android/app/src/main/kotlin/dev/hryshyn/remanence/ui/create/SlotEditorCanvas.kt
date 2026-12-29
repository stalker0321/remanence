package dev.hryshyn.remanence.ui.create

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.isSpecified
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.sp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.collage.Framing
import dev.hryshyn.remanence.ui.collage.MONO_FILTER
import dev.hryshyn.remanence.ui.collage.SlotFraming
import dev.hryshyn.remanence.ui.collage.photoDress
import dev.hryshyn.remanence.ui.collage.photoFramePath
import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.rememberRemanenceHaptics
import dev.hryshyn.remanence.ui.motion.AstraMotionSpec
import dev.hryshyn.remanence.ui.motion.rememberAstraMotion
import java.text.NumberFormat
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlinx.coroutines.delay

/** What the hand can do next; the line under the card says it. */
enum class SlotHint { TAP, MOVE, SWAP, VIDEO }

/** What a tap does, see [slotTap]. */
internal enum class SlotTap { OPEN, CLOSE, SWAP, NONE }

/** The frame under a card point, or -1; turned frames are met in their own axes. */
internal fun slotAt(photos: List<CollageRenderer.ScenePhoto>, x: Double, y: Double): Int = photos.indexOfFirst { photo ->
    val r = photo.destination
    val cx = r.x + r.width / 2.0
    val cy = r.y + r.height / 2.0
    val (dx, dy) = turned(x - cx, y - cy, -photo.rotationDeg)
    cx + dx >= r.x && cx + dx <= r.x + r.width && cy + dy >= r.y && cy + dy <= r.y + r.height
}

/** What a tap on slot [hit] does while slot [at] is open (-1: none). */
internal fun slotTap(at: Int, hit: Int, video: Int?): SlotTap = when {
    hit < 0 || hit == at -> if (at < 0) SlotTap.NONE else SlotTap.CLOSE
    at < 0 -> SlotTap.OPEN
    hit == video || at == video -> SlotTap.OPEN
    else -> SlotTap.SWAP
}

private fun turned(x: Double, y: Double, degrees: Double): Pair<Double, Double> {
    if (degrees == 0.0) return x to y
    val angle = degrees * PI / 180
    return x * cos(angle) - y * sin(angle) to x * sin(angle) + y * cos(angle)
}

private const val W = 360f
private const val H = 640f

/** A press that travels less is a tap (card units). */
private const val TAP_SLOP = 5.0
private const val DRAG_START = 3.0
private const val KEY_STEP = 8.0

/** The nudge may zoom past the limit for a moment. */
private const val NUDGE_ZOOM = SlotFraming.ZOOM_SLACK * 1.1
private val CREAM = Color(0xFFFFFDF3)
private val DIM = Color(0xA61D2136)
private val PILL = Color(0xD91D2136)

/** The open photo between two commits; drawn on the layer alone, so the card is not repainted under a finger. */
private class SlotHand {
    var live by mutableStateOf<Framing?>(null)
    var ghost by mutableFloatStateOf(0f)
    var grid by mutableFloatStateOf(0f)
    var nudge by mutableFloatStateOf(0f)
    var pill by mutableFloatStateOf(0f)
    var awake by mutableStateOf(false)
    var goal = 0f
    var spring = false
    var down = false
    var moved = 0.0

    fun rest() {
        live = null; ghost = 0f; grid = 0f; nudge = 0f; pill = 0f; goal = 0f; spring = false; down = false; moved = 0.0
    }
}

/**
 * Photos on the card, moved by hand (the owner's approved round 2 gesture):
 * a tap opens a frame, which stays put while its photo slides and zooms under
 * it; a glimpse of the photo's hidden edges shows what there is to find; a tap
 * on another photo trades the two. The card itself is repainted only when the
 * hand lets go, everything before that is drawn on this layer. The site's
 * `SlotEditor` follows the same rules.
 */
@Composable
internal fun SlotEditorCanvas(
    scene: CollageRenderer.Scene,
    images: Map<String, ImageBitmap>,
    /** The photos' own sizes, by content id. */
    sources: Map<String, SlotFraming.Size>,
    /** What each photo shows now, by content id. */
    framings: Map<String, Framing>,
    /** The video square's slot. */
    video: Int?,
    onFraming: (String, Framing) -> Unit,
    onSwap: (Int, Int) -> Unit,
    onHint: (SlotHint) -> Unit,
    modifier: Modifier = Modifier,
) {
    val photos = scene.photos
    val layout = Triple(scene.grammarId, scene.styleId, photos.map { it.contentId to it.destination })
    var at by remember(layout) { mutableIntStateOf(-1) }
    var learned by remember { mutableStateOf(false) }
    val hand = remember(layout) { SlotHand() }
    val haptics = rememberRemanenceHaptics()
    val calm = rememberAstraMotion() == AstraMotionSpec.Resolved.INSTANT
    val currentFraming by rememberUpdatedState(onFraming)
    val currentSwap by rememberUpdatedState(onSwap)
    val currentFramings by rememberUpdatedState(framings)
    val open = photos.getOrNull(at)
    fun cell(photo: CollageRenderer.ScenePhoto) = SlotFraming.Size(photo.destination.width, photo.destination.height)

    fun close() {
        hand.rest()
        at = -1
    }

    fun select(index: Int) {
        val photo = photos.getOrNull(index) ?: return close()
        val framing = currentFramings[photo.contentId] ?: return close()
        hand.rest()
        hand.live = framing
        hand.goal = 1f
        if (calm) hand.ghost = 1f else hand.nudge = 1f
        hand.awake = true
        haptics.perform(HapticCue.Tick)
        at = index
    }

    fun tap(index: Int) {
        val now = at
        when (slotTap(now, index, video)) {
            SlotTap.OPEN -> select(index)
            SlotTap.CLOSE -> close()
            SlotTap.SWAP -> {
                close()
                haptics.perform(HapticCue.CardFlip)
                currentSwap(now, index)
            }
            SlotTap.NONE -> Unit
        }
    }

    fun pan(dx: Double, dy: Double) {
        val photo = photos.getOrNull(at) ?: return
        val size = sources[photo.contentId] ?: return
        val live = hand.live ?: return
        val (x, y) = turned(dx, dy, -photo.rotationDeg)
        hand.live = SlotFraming.pan(size, cell(photo), live, x / photo.destination.width, y / photo.destination.height, SlotFraming.ZOOM_SLACK) ?: live
    }

    fun zoom(factor: Double, centre: Offset?, limit: Double = SlotFraming.ZOOM_SLACK) {
        val photo = photos.getOrNull(at) ?: return
        val size = sources[photo.contentId] ?: return
        val live = hand.live ?: return
        val frame = photo.destination
        val px = centre?.let { ((it.x - frame.x) / frame.width).toDouble().coerceIn(0.0, 1.0) } ?: 0.5
        val py = centre?.let { ((it.y - frame.y) / frame.height).toDouble().coerceIn(0.0, 1.0) } ?: 0.5
        hand.live = SlotFraming.zoom(size, cell(photo), live, factor, px, py, limit) ?: live
        hand.pill = 1f
    }

    fun commit() {
        val photo = photos.getOrNull(at) ?: return
        val size = sources[photo.contentId] ?: return
        val settled = SlotFraming.settle(size, cell(photo), hand.live ?: return) ?: return
        currentFraming(photo.contentId, settled)
    }

    /** One step of [frames] sixtieths of a second; false when everything has come to rest. */
    fun step(frames: Float): Boolean {
        val photo = photos.getOrNull(at) ?: return false
        val size = sources[photo.contentId] ?: return false
        val ease = if (calm) 1f else 1f - 0.8f.pow(frames)
        val dragging = hand.down && hand.moved > DRAG_START
        hand.ghost += (hand.goal - hand.ghost) * ease
        hand.grid += ((if (dragging) 1f else 0f) - hand.grid) * ease
        if (hand.nudge > 0f) {
            hand.nudge = if (calm) 0f else (hand.nudge - 0.02f * frames).coerceAtLeast(0f)
            if (hand.nudge == 0f && !hand.down) hand.goal = 0f
        }
        if (hand.pill > 0f && !hand.down) hand.pill = (hand.pill - 0.03f * frames).coerceAtLeast(0f)
        val live = hand.live
        if (hand.spring && live != null) {
            val goal = min(SlotFraming.ZOOM_MAX, live.z)
            val z = if (calm || live.z - goal < 0.004) goal else live.z + (goal - live.z) * (1 - 0.7.pow(frames.toDouble()))
            hand.live = SlotFraming.settle(size, cell(photo), live.copy(z = z), SlotFraming.ZOOM_SLACK)
            if (z == goal) hand.spring = false
        }
        return hand.nudge > 0f || hand.spring || (hand.pill > 0f && !hand.down) || abs(hand.goal - hand.ghost) > 0.01f ||
            (hand.grid > 0.01f && !dragging) || (dragging && hand.grid < 0.98f)
    }

    LaunchedEffect(hand, hand.awake) {
        if (!hand.awake) return@LaunchedEffect
        var last = withFrameNanos { it }
        do {
            val now = withFrameNanos { it }
            val frames = ((now - last) / 16_666_667f).coerceIn(0f, 4f)
            last = now
        } while (step(frames))
        hand.awake = false
    }
    // Without motion the hidden edges simply stay in sight for a moment.
    LaunchedEffect(hand, at) {
        if (calm && at >= 0) {
            delay(1_200)
            if (!hand.down) { hand.goal = 0f; hand.awake = true }
        }
    }
    val hint = when {
        at < 0 -> SlotHint.TAP
        !learned -> SlotHint.MOVE
        at == video -> SlotHint.VIDEO
        else -> SlotHint.SWAP
    }
    LaunchedEffect(hint) { onHint(hint) }
    BackHandler(enabled = at >= 0) { close() }

    val moves = listOf(
        R.string.media_crop_left to Pair(-.05, .0), R.string.media_crop_right to Pair(.05, .0),
        R.string.media_crop_up to Pair(.0, -.05), R.string.media_crop_down to Pair(.0, .05),
    ).map { (label, by) -> stringResource(label) to by }
    val zoomIn = stringResource(R.string.media_crop_zoom_in)
    val zoomOut = stringResource(R.string.media_crop_zoom_out)
    val measurer = rememberTextMeasurer()
    val pillStyle = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, color = CREAM)
    val locale = LocalConfiguration.current.locales[0]
    val number = remember(locale) { NumberFormat.getNumberInstance(locale).apply { minimumFractionDigits = 1; maximumFractionDigits = 1 } }

    BoxWithConstraints(modifier.fillMaxSize().clipToBounds().testTag("slot_editor").onKeyEvent { event ->
        if (at < 0 || event.type != KeyEventType.KeyDown) return@onKeyEvent false
        when (event.key) {
            Key.DirectionLeft -> pan(-KEY_STEP, 0.0)
            Key.DirectionRight -> pan(KEY_STEP, 0.0)
            Key.DirectionUp -> pan(0.0, -KEY_STEP)
            Key.DirectionDown -> pan(0.0, KEY_STEP)
            Key.Plus, Key.Equals, Key.NumPadAdd -> zoom(1.1, null, SlotFraming.ZOOM_MAX)
            Key.Minus, Key.NumPadSubtract -> zoom(0.9, null, SlotFraming.ZOOM_MAX)
            Key.Escape -> { close(); return@onKeyEvent true }
            else -> return@onKeyEvent false
        }
        learned = true
        commit()
        hand.awake = true
        true
    }) {
        val unit = maxWidth / W
        photos.forEachIndexed { index, photo ->
            val rect = photo.destination
            val label = stringResource(R.string.media_crop_photo, index + 1, photos.size)
            // A screen reader moves the photo without opening it: the window over the photo goes the named way.
            fun adjust(by: Pair<Double, Double>, factor: Double): Boolean {
                val size = sources[photo.contentId] ?: return false
                val framing = currentFramings[photo.contentId] ?: return false
                val next = SlotFraming.pan(size, cell(photo), framing, -by.first, -by.second)
                    ?.let { SlotFraming.zoom(size, cell(photo), it, factor) } ?: return false
                currentFraming(photo.contentId, next)
                return true
            }
            Box(
                Modifier.absoluteOffset(unit * rect.x, unit * rect.y).size(unit * rect.width, unit * rect.height)
                    .photoDress(photo)
                    .clickable(role = Role.Button, onClickLabel = label) { tap(index) }
                    .semantics {
                        contentDescription = label
                        selected = index == at
                        customActions = moves.map { (name, by) -> CustomAccessibilityAction(name) { adjust(by, 1.0) } } +
                            CustomAccessibilityAction(zoomIn) { adjust(0.0 to 0.0, 1.1) } +
                            CustomAccessibilityAction(zoomOut) { adjust(0.0 to 0.0, 1 / 1.1) }
                    }
                    .testTag("crop_hotspot_$index"),
            )
        }
        if (open != null) Canvas(
            Modifier.fillMaxSize().testTag("slot_editor_open").pointerInput(hand) {
                awaitEachGesture {
                    val scale = W / size.width
                    val down = awaitFirstDown(requireUnconsumed = false)
                    down.consume()
                    val start = slotAt(photos, (down.position.x * scale).toDouble(), (down.position.y * scale).toDouble())
                    hand.down = true
                    hand.moved = 0.0
                    hand.nudge = 0f
                    try {
                        do {
                            val event = awaitPointerEvent()
                            hand.moved += event.changes.sumOf { (it.positionChange().getDistance() * scale).toDouble() }
                            if (hand.moved > DRAG_START) {
                                hand.goal = 1f
                                val factor = event.calculateZoom()
                                val centre = event.calculateCentroid(useCurrent = true)
                                if (factor != 1f && centre.isSpecified) zoom(factor.toDouble(), centre * scale)
                                val by = event.calculatePan() * scale
                                if (by != Offset.Zero) pan(by.x.toDouble(), by.y.toDouble())
                                learned = true
                                hand.awake = true
                            }
                            event.changes.forEach { it.consume() }
                        } while (event.changes.any { it.pressed })
                    } finally {
                        hand.down = false
                        hand.goal = 0f
                    }
                    if (hand.moved <= TAP_SLOP) tap(start) else {
                        hand.spring = (hand.live?.z ?: 1.0) > SlotFraming.ZOOM_MAX
                        commit()
                    }
                    hand.awake = true
                }
            },
        ) {
            val size = sources[open.contentId] ?: return@Canvas
            val image = images[open.contentId] ?: return@Canvas
            val live = hand.live ?: return@Canvas
            val nudge = hand.nudge.toDouble()
            val shown = if (nudge <= 0) live else {
                val sway = sin((1 - nudge) * PI * 2) * nudge
                Framing(live.fx + sway * 0.035, live.fy + sway * 0.02, live.z * (1 + 0.09 * sin((1 - nudge) * PI)))
            }
            val crop = SlotFraming.crop(size, cell(open), shown, NUDGE_ZOOM) ?: return@Canvas
            scale(this.size.width / W, this.size.height / H, Offset.Zero) {
                val frame = open.destination
                val area = Size((frame.width / crop.width).toFloat(), (frame.height / crop.height).toFloat())
                val origin = Offset((frame.x - crop.x * area.width).toFloat(), (frame.y - crop.y * area.height).toFloat())
                val middle = Offset(frame.x + frame.width / 2f, frame.y + frame.height / 2f)
                val outline = photoFramePath(scene.grammarId, frame, open.shape, open.clip)
                fun DrawScope.photo(alpha: Float, mono: Boolean) = withTransform({
                    translate(origin.x, origin.y)
                    scale(area.width / image.width, area.height / image.height, Offset.Zero)
                }) { drawImage(image, alpha = alpha, colorFilter = if (mono) MONO_FILTER else null, filterQuality = FilterQuality.High) }
                drawRect(DIM, size = Size(W, H))
                rotate(open.rotationDeg.toFloat(), middle) {
                    if (hand.ghost > 0.01f) {
                        photo(0.5f * hand.ghost, false)
                        drawRect(CREAM, origin, area, alpha = 0.8f * hand.ghost,
                            style = Stroke(0.8f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(4f, 4f))))
                    }
                    clipPath(outline) {
                        photo(1f, open.mono)
                        if (hand.grid > 0.01f) for (part in listOf(1 / 3f, 2 / 3f)) {
                            val x = frame.x + frame.width * part
                            val y = frame.y + frame.height * part
                            drawLine(Color.White, Offset(x, frame.y.toFloat()), Offset(x, (frame.y + frame.height).toFloat()), 0.7f, alpha = 0.55f * hand.grid)
                            drawLine(Color.White, Offset(frame.x.toFloat(), y), Offset((frame.x + frame.width).toFloat(), y), 0.7f, alpha = 0.55f * hand.grid)
                        }
                    }
                    drawPath(outline, CREAM, style = Stroke(3f))
                    drawPath(corners(frame), CREAM, style = Stroke(6f, cap = StrokeCap.Round, join = StrokeJoin.Round))
                }
                if (at != video) photos.forEachIndexed { index, other ->
                    if (index != at && index != video) swapMark(other.destination, 1 - hand.ghost)
                }
                if (hand.pill > 0f) {
                    val alpha = min(1f, hand.pill * 2)
                    val top = Offset(middle.x - 23f, frame.y + 11f)
                    drawRoundRect(PILL, top, Size(46f, 24f), CornerRadius(12f), alpha = alpha)
                    // The words are laid out in pixels, the card in its own units.
                    val words = measurer.measure("${number.format(live.z)}×", pillStyle.copy(fontSize = 13.sp / fontScale / density))
                    drawText(words, topLeft = Offset(middle.x - words.size.width / 2f, top.y + 12f - words.size.height / 2f), alpha = alpha)
                }
            }
        }
    }
}

/** The open frame's four corner ticks. */
private fun corners(frame: CollageRenderer.RectI): Path {
    val arm = 20f
    val inset = 3.5f
    val left = frame.x + inset
    val top = frame.y + inset
    val right = frame.x + frame.width - inset
    val bottom = frame.y + frame.height - inset
    return Path().apply {
        for ((corner, way) in listOf(Offset(left, top) to Offset(1f, 1f), Offset(right, top) to Offset(-1f, 1f),
            Offset(right, bottom) to Offset(-1f, -1f), Offset(left, bottom) to Offset(1f, -1f))) {
            moveTo(corner.x + arm * way.x, corner.y)
            lineTo(corner.x, corner.y)
            lineTo(corner.x, corner.y + arm * way.y)
        }
    }
}

/** Two arrows on a photo that a tap would trade with the open one. */
private fun DrawScope.swapMark(frame: CollageRenderer.RectI, alpha: Float) {
    val cx = frame.x + frame.width / 2f
    val cy = frame.y + frame.height / 2f
    drawCircle(Color(0xFFFAF9F5), 19f, Offset(cx, cy), alpha = alpha)
    val arrows = Path().apply {
        moveTo(cx - 8, cy - 4); lineTo(cx + 8, cy - 4); lineTo(cx + 4, cy - 8)
        moveTo(cx + 8, cy + 4); lineTo(cx - 8, cy + 4); lineTo(cx - 4, cy + 8)
    }
    drawPath(arrows, Color(0xFF333951), alpha = alpha, style = Stroke(2f, cap = StrokeCap.Round, join = StrokeJoin.Round))
}
