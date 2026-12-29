package dev.hryshyn.remanence.ui.create

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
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
import androidx.compose.ui.geometry.Rect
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
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerId
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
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
import androidx.compose.ui.unit.dp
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
import dev.hryshyn.remanence.ui.motion.CardShadowPainter
import dev.hryshyn.remanence.ui.motion.RevealPose
import dev.hryshyn.remanence.ui.motion.cardShadow
import dev.hryshyn.remanence.ui.motion.rememberAstraMotion
import dev.hryshyn.remanence.ui.motion.shadowOutline
import java.text.NumberFormat
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlinx.coroutines.delay

/** What the hand can do next; the line under the card says it. */
enum class SlotHint { TAP, MOVE, SWAP, VIDEO }

private const val W = 360f
private const val H = 640f

/** A press that travels less is a tap (card units, along the whole path). */
private const val TAP_SLOP = 5.0
private const val DRAG_START = 3.0

/** A press that has gone further than this from where it began is a drag, never a hold. */
private const val HOLD_SLOP = 8f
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

    /** Every finger is up but the zoom slider is held. */
    var railed = false

    /** The zoom the slider fades out with. */
    var lastZoom = 1.0

    val dragging: Boolean get() = railed || (down && moved > DRAG_START)

    fun rest() {
        lastZoom = live?.z ?: lastZoom
        railed = false
        live = null; ghost = 0f; grid = 0f; nudge = 0f; pill = 0f; goal = 0f; spring = false; down = false; moved = 0.0
    }
}

/** A photo off the card, under the finger; everything is in card units. */
private class SlotCarry {
    var from by mutableIntStateOf(-1)
    var over by mutableIntStateOf(-1)
    var by by mutableStateOf(Offset.Zero)

    /** Where the finger took hold: that point of the photo stays under it. */
    var grab = Offset.Zero

    /** Where it was let go: the slot it lands in, its own when it goes back; -1 while it is held. */
    var landing by mutableIntStateOf(-1)
    val lift = Animatable(0f)
    val fall = Animatable(0f)
}

/**
 * Photos on the card, moved by hand (the owner's approved round 2 gesture):
 * a tap opens a frame, which stays put while its photo slides and zooms under
 * it, with the zoom also on a slider beside the card; a glimpse of the photo's
 * hidden edges shows what there is to find. A tap on another photo opens that
 * one, a tap anywhere else lets go. Held for a moment, a photo comes off the
 * card, and dropped on another the two trade places. The card itself is repainted only when the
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
    /** Counts the taps beside the card and the turns of the card: each lets go of the open photo. */
    dismiss: Int = 0,
    modifier: Modifier = Modifier,
) {
    val photos = scene.photos
    val layout = Triple(scene.grammarId, scene.styleId, photos.map { it.contentId to it.destination })
    var at by remember(layout) { mutableIntStateOf(-1) }
    var learned by remember { mutableStateOf(false) }
    val hand = remember(layout) { SlotHand() }
    val carry = remember(layout) { SlotCarry() }
    // The video was asked to leave its square.
    var refused by remember(layout) { mutableStateOf(false) }
    val shadow = remember { CardShadowPainter() }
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
        refused = false
        at = index
    }

    fun tap(index: Int) {
        when (slotTap(at, index)) {
            SlotTap.OPEN -> select(index)
            SlotTap.CLOSE -> close()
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
        val pressed = hand.down || hand.railed
        val dragging = hand.dragging
        hand.ghost += (hand.goal - hand.ghost) * ease
        hand.grid += ((if (dragging) 1f else 0f) - hand.grid) * ease
        if (hand.nudge > 0f) {
            hand.nudge = if (calm) 0f else (hand.nudge - 0.02f * frames).coerceAtLeast(0f)
            if (hand.nudge == 0f && !pressed) hand.goal = 0f
        }
        if (hand.pill > 0f && !pressed) hand.pill = (hand.pill - 0.03f * frames).coerceAtLeast(0f)
        val live = hand.live
        if (hand.spring && live != null) {
            val goal = min(SlotFraming.ZOOM_MAX, live.z)
            val z = if (calm || live.z - goal < 0.004) goal else live.z + (goal - live.z) * (1 - 0.7.pow(frames.toDouble()))
            hand.live = SlotFraming.settle(size, cell(photo), live.copy(z = z), SlotFraming.ZOOM_SLACK)
            if (z == goal) hand.spring = false
        }
        return hand.nudge > 0f || hand.spring || (hand.pill > 0f && !pressed) || abs(hand.goal - hand.ghost) > 0.01f ||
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
    LaunchedEffect(dismiss) { if (carry.from < 0) close() }

    /** Takes slot [index] off the card at the end of a hold; false for the video, which says it stays. */
    fun lift(index: Int, grab: Offset): Boolean {
        val photo = photos.getOrNull(index)
        if (carry.from >= 0 || photo == null || images[photo.contentId] == null) return false
        refused = index == video
        if (refused) return false
        carry.over = -1
        carry.landing = -1
        carry.by = Offset.Zero
        carry.grab = grab
        carry.from = index
        haptics.perform(HapticCue.PhotoLift)
        return true
    }

    fun carryTo(point: Offset, start: Offset) {
        carry.by = point - start
        val hit = slotAt(photos, point.x.toDouble(), point.y.toDouble())
        refused = hit >= 0 && hit == video
        val over = if (canSwap(carry.from, hit, video)) hit else -1
        if (over == carry.over) return
        carry.over = over
        if (over >= 0) haptics.perform(HapticCue.SlotEnter)
    }

    /** Follows finger [id] with the lifted photo until it is let go. [toCard] turns the node's points into the card's. */
    suspend fun AwaitPointerEventScope.follow(id: PointerId, start: Offset, toCard: (Offset) -> Offset) {
        var dropped = false
        try {
            while (true) {
                // Before the buttons under the finger, so none of them takes the release for a tap.
                val event = awaitPointerEvent(PointerEventPass.Initial)
                val finger = event.changes.firstOrNull { it.id == id }
                val cancelled = finger == null || (finger.isConsumed && !finger.pressed)
                event.changes.forEach { it.consume() }
                if (finger == null || cancelled) break
                if (!finger.pressed) { dropped = true; break }
                carryTo(toCard(finger.position), start)
            }
        } finally {
            carry.landing = if (dropped && carry.over >= 0) carry.over else carry.from
        }
    }

    LaunchedEffect(carry, carry.from) {
        if (carry.from < 0) return@LaunchedEffect
        if (calm) carry.lift.snapTo(1f) else carry.lift.animateTo(1f, tween(140, easing = LinearOutSlowInEasing))
    }
    LaunchedEffect(carry, carry.landing) {
        val from = carry.from
        val to = carry.landing
        if (from < 0 || to < 0) return@LaunchedEffect
        if (!calm) carry.fall.animateTo(1f, tween(LAND_MS, easing = FastOutSlowInEasing))
        // The keys of this effect are cleared last: nothing after them may suspend.
        carry.lift.snapTo(0f)
        carry.fall.snapTo(0f)
        close()
        carry.from = -1
        carry.over = -1
        carry.landing = -1
        if (to != from) {
            haptics.perform(HapticCue.PhotoDrop)
            currentSwap(from, to)
        }
    }
    val hint = when {
        refused -> SlotHint.VIDEO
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

    Box(modifier.fillMaxSize()) {
    val root = remember { arrayOfNulls<LayoutCoordinates>(1) }
    BoxWithConstraints(Modifier.fillMaxSize().onGloballyPositioned { root[0] = it }.clipToBounds().testTag("slot_editor").onKeyEvent { event ->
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
        val swapLabels = photos.indices.map { stringResource(R.string.create_swap_with, it + 1) }
        photos.forEachIndexed { index, photo ->
            val self = remember { arrayOfNulls<LayoutCoordinates>(1) }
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
                    .onGloballyPositioned { self[0] = it }
                    // The card itself still takes swipes and the song's taps: only a hold on a photo is caught here.
                    .pointerInput(hand, index) {
                        awaitEachGesture {
                            val down = awaitFirstDown(requireUnconsumed = false)
                            fun toCard(point: Offset): Offset {
                                val card = root[0]?.takeIf { it.isAttached } ?: return Offset.Zero
                                val here = self[0]?.takeIf { it.isAttached } ?: return Offset.Zero
                                return card.localPositionOf(here, point) * (W / card.size.width)
                            }
                            val start = toCard(down.position)
                            if (held(down, HOLD_SLOP * size.width / rect.width) && lift(index, start)) follow(down.id, start, ::toCard)
                        }
                    }
                    .clickable(role = Role.Button, onClickLabel = label) { tap(index) }
                    .semantics {
                        contentDescription = label
                        selected = index == at
                        customActions = moves.map { (name, by) -> CustomAccessibilityAction(name) { adjust(by, 1.0) } } +
                            CustomAccessibilityAction(zoomIn) { adjust(0.0 to 0.0, 1.1) } +
                            CustomAccessibilityAction(zoomOut) { adjust(0.0 to 0.0, 1 / 1.1) } +
                            // Dragging is not for a screen reader, so the trade is an action as well.
                            photos.indices.filter { canSwap(index, it, video) }.map { other ->
                                CustomAccessibilityAction(swapLabels[other]) {
                                    close()
                                    haptics.perform(HapticCue.PhotoDrop)
                                    currentSwap(index, other)
                                    true
                                }
                            }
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
                    if (carry.from >= 0) return@awaitEachGesture
                    val first = down.position * scale
                    val start = slotAt(photos, first.x.toDouble(), first.y.toDouble())
                    val before = hand.live
                    var last = down.uptimeMillis
                    var still = start >= 0
                    refused = false
                    hand.down = true
                    hand.moved = 0.0
                    hand.nudge = 0f
                    try {
                        while (true) {
                            val event = if (!still) awaitPointerEvent() else {
                                withTimeoutOrNull((HOLD_MS - (last - down.uptimeMillis)).coerceAtLeast(1)) { awaitPointerEvent() }
                            }
                            if (event == null) {
                                still = false
                                if (lift(start, first)) {
                                    // What the finger moved before the hold was over goes back.
                                    hand.live = before
                                    follow(down.id, first) { it * scale }
                                    return@awaitEachGesture
                                }
                                continue
                            }
                            last = event.changes.maxOf { it.uptimeMillis }
                            still = still && event.changes.size == 1 && (event.changes[0].position * scale - first).getDistance() <= HOLD_SLOP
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
                            if (event.changes.none { it.pressed }) break
                        }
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
            // While a photo is off the card the layer under it shows the places instead.
            if (carry.from >= 0) return@Canvas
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
    photos.getOrNull(carry.from)?.let { photo ->
        // Not cut at the card's edge: the photo is in the hand now.
        Canvas(Modifier.fillMaxSize().testTag("slot_carry")) {
            val image = images[photo.contentId] ?: return@Canvas
            val size = sources[photo.contentId] ?: return@Canvas
            val crop = SlotFraming.crop(size, cell(photo), framings[photo.contentId] ?: return@Canvas) ?: return@Canvas
            val frame = photo.destination
            scale(this.size.width / W, this.size.height / H, Offset.Zero) {
                fun DrawScope.place(at: CollageRenderer.ScenePhoto, wash: Color, line: Color, width: Float) {
                    val shape = photoFramePath(scene.grammarId, at.destination, at.shape, at.clip)
                    rotate(at.rotationDeg.toFloat(), at.destination.middle()) {
                        drawPath(shape, wash)
                        drawPath(shape, line, style = Stroke(width))
                    }
                }
                place(photo, DIM, CREAM.copy(alpha = 0.35f), 1.5f)
                photos.getOrNull(carry.over)?.let { place(it, CREAM.copy(alpha = 0.25f), CREAM, 4f) }
                val target = photos.getOrNull(carry.landing)
                val fall = carry.fall.value
                val up = 1f + (liftScale(frame.width, frame.height) - 1f) * carry.lift.value
                val rest = target?.destination?.let { min(it.width / frame.width.toFloat(), it.height / frame.height.toFloat()) } ?: 1f
                val way = target?.let { it.destination.middle() - frame.middle() } ?: Offset.Zero
                val held = carry.by + (carry.grab - frame.middle()) * (1f - up)
                val by = held + (way - held) * fall
                val height = carry.lift.value * (1f - fall)
                val area = Size((frame.width / crop.width).toFloat(), (frame.height / crop.height).toFloat())
                translate(by.x, by.y) {
                    scale(up + (rest - up) * fall, frame.middle()) {
                        rotate(photo.rotationDeg.toFloat(), frame.middle()) {
                            val rect = Rect(Offset(frame.x.toFloat(), frame.y.toFloat()), Size(frame.width.toFloat(), frame.height.toFloat()))
                            drawIntoCanvas { shadow.draw(it.nativeCanvas, shadowOutline(rect, RevealPose.Rest), cardShadow(height, 1f, strength = 1.8f * height), 1f) }
                            clipPath(photoFramePath(scene.grammarId, frame, photo.shape, photo.clip)) {
                                withTransform({
                                    translate((frame.x - crop.x * area.width).toFloat(), (frame.y - crop.y * area.height).toFloat())
                                    scale(area.width / image.width, area.height / image.height, Offset.Zero)
                                }) { drawImage(image, colorFilter = if (photo.mono) MONO_FILTER else null, filterQuality = FilterQuality.High) }
                            }
                        }
                    }
                }
            }
        }
    }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val height = (maxHeight * 0.44f).coerceIn(150.dp, 260.dp)
        SlotZoomSlider(
            open = open != null && carry.from < 0,
            zoom = { hand.live?.z ?: hand.lastZoom },
            onZoom = { z ->
                hand.live?.let { live ->
                    hand.railed = true
                    hand.goal = 1f
                    hand.nudge = 0f
                    zoom(z / live.z, null, SlotFraming.ZOOM_MAX)
                    // The notch is exactly 1, whatever the division left.
                    hand.live = hand.live?.copy(z = z)
                    learned = true
                    hand.awake = true
                }
            },
            onDetent = { haptics.perform(HapticCue.ZoomDetent) },
            onEnd = {
                hand.railed = false
                hand.goal = 0f
                commit()
                hand.awake = true
            },
            calm = calm,
            modifier = Modifier.absoluteOffset(maxWidth, (maxHeight - height) / 2).size(SLOT_ZOOM_WIDTH, height),
        )
    }
    }
}

private fun CollageRenderer.RectI.middle() = Offset(x + width / 2f, y + height / 2f)

/** True once [down] has been kept still for [HOLD_MS]; false as soon as it is let go, moves off or is joined by another finger. */
private suspend fun AwaitPointerEventScope.held(down: PointerInputChange, slop: Float): Boolean = withTimeoutOrNull(HOLD_MS) {
    while (true) {
        val event = awaitPointerEvent(PointerEventPass.Initial)
        if (event.changes.size > 1 || !event.changes[0].pressed || (event.changes[0].position - down.position).getDistance() > slop) break
    }
} == null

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
