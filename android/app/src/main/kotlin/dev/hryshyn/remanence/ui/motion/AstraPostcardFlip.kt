package dev.hryshyn.remanence.ui.motion

import android.graphics.Bitmap
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.Shader
import android.os.Build
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.invisibleToUser
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import dev.hryshyn.remanence.capture.CapturedPostcard
import dev.hryshyn.remanence.ui.scan.LIFT_MS
import dev.hryshyn.remanence.ui.scan.PostcardPainter
import dev.hryshyn.remanence.ui.scan.drawPostcardEdge
import dev.hryshyn.remanence.ui.scan.drawPostcardFace
import dev.hryshyn.remanence.ui.scan.drawPostcardSheen
import dev.hryshyn.remanence.ui.scan.uprightRatio
import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.rememberRemanenceHaptics
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.math.min

/**
 * Tells the opening that the capsule on the card's back is there to be seen
 * (or has failed and says so): only then does the card turn over.
 */
class OpeningGate(
    /** Width / height of the turning card, and how wide it is drawn: what its back is printed for. */
    val cardRatio: Float = 0.75f,
    val cardWidthPx: Int = 720,
) {
    private val opened = CompletableDeferred<Unit>()
    private val back = CompletableDeferred<Bitmap?>()
    private val landing = CompletableDeferred<Unit>()

    /** [backComing]: a print of the capsule's back is on its way through [offerBack]. */
    fun open(backComing: Boolean = false) {
        if (!backComing) back.complete(null)
        opened.complete(Unit)
    }

    /** The printed back of the card, or null when it could not be made. */
    fun offerBack(print: Bitmap?) {
        back.complete(print)
    }

    internal fun land() {
        landing.complete(Unit)
    }

    /** Returns once the card has turned and opened out, so nothing beside it moves before that. */
    internal suspend fun awaitLanding() = landing.await()

    internal val isOpen: Boolean get() = opened.isCompleted

    internal suspend fun await() = opened.await()

    internal suspend fun awaitBack(): Bitmap? = back.await()
}

/** Set while a capsule opens under a turning card; null everywhere else. */
val LocalOpeningGate = staticCompositionLocalOf<OpeningGate?> { null }

/**
 * The capsule opening, in this order: the recipient's own card finishes its
 * lift out of the photo, glides to the middle of the screen and is held there
 * until the capsule has loaded ([OpeningGate], at most [READY_TIMEOUT_MS]);
 * it turns right over, card-sized; and only once it lies flat with the capsule
 * up does it open out to the full screen, developing into full colour.
 *
 * The capsule content is composed once, from the first frame, at one stable
 * position, so it loads while the card is held; only its layer transform
 * changes and nothing inside it restarts. The face is the recipient's photo
 * of the card, never capsule content. A tap during the turn skips to the end.
 */
@Composable
fun AstraPostcardFlip(
    /** Where the card settled in the scan; null brings it up in the middle of the screen. */
    front: OpeningRect?,
    face: CapturedPostcard,
    backdropColor: Color,
    modifier: Modifier = Modifier,
    /** Picks the reveal choreography deterministically (e.g. the capsule id). */
    seed: String? = null,
    reducedMotion: Boolean = false,
    /** The scan's unfinished lift, if the match was quicker than it. */
    lifting: AstraCarryFront.Lifting? = null,
    content: @Composable () -> Unit,
) {
    val style = remember(seed) { PostcardRevealStyle.forSeed(seed) }
    val clock = remember { Animatable(0f) }
    val arrive = remember { Animatable(0f) }
    val lift = remember { Animatable(lifting?.progress?.invoke() ?: 1f) }
    val screenWidth = LocalContext.current.resources.displayMetrics.widthPixels
    val gate = remember {
        OpeningGate(face.uprightRatio, (screenWidth * CARD_WIDTH).toInt().coerceIn(1, MAX_BACK_WIDTH_PX))
    }
    // Fixed before the turn starts, so the paper never changes while it is in view.
    var back by remember { mutableStateOf<Bitmap?>(null) }
    val scope = rememberCoroutineScope()
    val haptics = rememberRemanenceHaptics()
    val beats = rememberOpeningHaptics()
    LaunchedEffect(Unit) {
        val ready = async { withTimeoutOrNull(READY_TIMEOUT_MS) { gate.await() } }
        if (lift.value < 1f) {
            val left = ((1f - lift.value) * LIFT_MS).toInt()
            lift.animateTo(1f, tween(left, easing = LinearOutSlowInEasing))
        }
        arrive.animateTo(1f, tween(ARRIVE_MS, easing = FastOutSlowInEasing))
        if (ready.await() != null && style.showsPaperBack) back = withTimeoutOrNull(BACK_TIMEOUT_MS) { gate.awaitBack() }
        // The capsule's first composition and layout are heavy: let them pass
        // before the clock starts, or the turn would lose its first frames to them.
        repeat(2) { withFrameNanos { } }
        clock.animateTo(1f, tween(style.durationMs, easing = LinearEasing))
        back = null
    }
    LaunchedEffect(Unit) {
        // Watched rather than called after the turn: a skip cancels that animation.
        snapshotFlow { clock.value >= 1f }.first { it }
        gate.land()
    }
    LaunchedEffect(Unit) {
        // A skip jumps straight to the last stage, so only the landing plays.
        snapshotFlow { openingHapticStage(clock.value, style) }
            .distinctUntilChanged()
            .collect { stage ->
                when (stage) {
                    // 0 is silent: the recognition cue has just played.
                    1 -> beats.turn()
                    2 -> beats.edge()
                    3 -> haptics.perform(HapticCue.CardFlip)
                }
            }
    }
    val running by remember { derivedStateOf { clock.value < 1f } }
    val stillLifting by remember { derivedStateOf { lift.value < 1f } }
    var origin by remember { mutableStateOf<Rect?>(null) }
    val facePaint = remember { Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG) }
    val faceMatrix = remember { Matrix() }
    val backPainter = remember { CardBackPainter() }
    val shadowPainter = remember { CardShadowPainter() }
    val liftPainter = remember { PostcardPainter() }
    fun frameIn(size: Size) =
        flipFrame(clock.value, front, origin, size, style, reducedMotion, arrive.value, face.uprightRatio)
    // A card with no place in the scan fades up where it will turn.
    fun presence() = if (front == null) arrive.value else 1f

    Box(
        modifier
            .fillMaxSize()
            .background(backdropColor)
            .onGloballyPositioned { coordinates ->
                val bounds = coordinates.boundsInRoot()
                if (origin != bounds) origin = bounds
            }
            // One shadow on the table for both sides of the card, from the same frame that places it.
            .drawBehind {
                if (!running || stillLifting) return@drawBehind
                val frame = frameIn(size)
                val shadow = cardShadow(
                    HELD_LIFT + (1f - HELD_LIFT) * frame.pose.lift, density,
                    strength = HELD_SHADOW * presence() * (1f - frame.expand),
                    height = frame.pose.ground?.height ?: 0f,
                )
                drawIntoCanvas { shadowPainter.draw(it.nativeCanvas, shadowOutline(frame.rect, frame.pose), shadow, density) }
            },
    ) {
        // Back: the capsule itself, windowed to the card while it turns.
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer {
                    val frame = frameIn(size)
                    val pose = frame.pose
                    val scale = frame.coverScale(size)
                    alpha = pose.backAlpha
                    scaleX = scale * pose.scale
                    scaleY = scale * pose.scale
                    // The window is drawn 1/scale large, so an off-centre pivot sits further
                    // out than on the card; the second term brings the window back onto it.
                    val offX = (pose.pivotX - 0.5f) * frame.rect.width
                    val offY = (pose.pivotY - 0.5f) * frame.rect.height
                    translationX = frame.rect.center.x - size.width / 2f + pose.translationX * frame.rect.width +
                        offX * (1f - 1f / scale)
                    translationY = frame.rect.center.y - size.height / 2f + pose.translationY * frame.rect.height +
                        offY * (1f - 1f / scale)
                    rotationX = pose.rotationX
                    rotationY = pose.rotationY
                    rotationZ = pose.rotationZ
                    cameraDistance = CAMERA_DISTANCE * density
                    transformOrigin = TransformOrigin(0.5f + offX / scale / size.width, 0.5f + offY / scale / size.height)
                    shape = WindowShape(frame.rect.width / scale, frame.rect.height / scale, frame.cornerPx / scale)
                    clip = frame.expand < 1f
                    renderEffect = developEffect(frame.develop)
                },
        ) {
            CompositionLocalProvider(LocalOpeningGate provides gate) { content() }
        }
        // Face: the recipient's card, until it has turned edge-on.
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer {
                    val frame = frameIn(size)
                    val pose = frame.pose
                    alpha = if (stillLifting) 0f else (1f - pose.backAlpha) * presence()
                    scaleX = pose.scale
                    scaleY = pose.scale
                    translationX = frame.rect.center.x - size.width / 2f + pose.translationX * frame.rect.width
                    translationY = frame.rect.center.y - size.height / 2f + pose.translationY * frame.rect.height
                    rotationX = pose.rotationX
                    rotationY = pose.rotationY
                    rotationZ = pose.rotationZ
                    cameraDistance = CAMERA_DISTANCE * density
                    transformOrigin = TransformOrigin(
                        0.5f + (pose.pivotX - 0.5f) * frame.rect.width / size.width,
                        0.5f + (pose.pivotY - 0.5f) * frame.rect.height / size.height,
                    )
                }
                .drawBehind {
                    val frame = frameIn(size)
                    if (frame.pose.backAlpha >= 1f) return@drawBehind
                    val w = frame.rect.width
                    val h = frame.rect.height
                    drawIntoCanvas { canvas ->
                        val native = canvas.nativeCanvas
                        native.save()
                        native.translate((size.width - w) / 2f, (size.height - h) / 2f)
                        if (frame.pose.showingPaperBack) {
                            backPainter.draw(native, w, h, back, style)
                        } else {
                            drawPostcardFace(native, Size(w, h), face, faceMatrix, facePaint)
                        }
                        drawPostcardEdge(native, Size(w, h), density)
                        drawPostcardSheen(native, Size(w, h), frame.pose.sheen)
                        native.restore()
                    }
                }
                .clearAndSetSemantics {
                    invisibleToUser()
                    testTag = "astra_postcard_flip_face"
                },
        )
        // The scan's own picture of the card, until its lift has finished.
        if (lifting != null && stillLifting) {
            Box(
                Modifier.fillMaxSize().drawBehind {
                    val stage = lifting.stage
                    val left = stage.left - (origin?.left ?: 0f)
                    val top = stage.top - (origin?.top ?: 0f)
                    drawIntoCanvas { canvas ->
                        val native = canvas.nativeCanvas
                        native.save()
                        // A photo laid back on the viewfinder reaches past the stage.
                        if (face.place == null) native.clipRect(left, top, left + stage.width, top + stage.height)
                        native.translate(left, top)
                        liftPainter.draw(
                            native, Size(stage.width, stage.height), face, lift.value, density,
                            androidx.compose.ui.geometry.Offset(stage.left, stage.top),
                        )
                        native.restore()
                    }
                },
            )
        }
        // Skip: a tap during the turn lands the capsule at once. While the card is
        // only held there is nothing to land on yet, and no tap reaches the unseen capsule.
        if (running) {
            Box(
                Modifier
                    .fillMaxSize()
                    .pointerInput(Unit) {
                        detectTapGestures { if (clock.value > 0f) scope.launch { clock.snapTo(1f) } }
                    }
                    .testTag("astra_postcard_flip_skip"),
            )
        }
    }
}

/**
 * The back as it goes by in a full turn. The layer is already rotated past its
 * edge, which mirrors whatever is drawn on it across the axis of the turn; the
 * print is mirrored the same way first, so it reads upright and left to right.
 * Without a print (it was late, or the capsule has none) the paper keeps its frame.
 */
private class CardBackPainter {
    private val print = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    private val paper = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFFAFAF8.toInt() }
    private val frame = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x59535E94; style = Paint.Style.STROKE }
    private val bounds = RectF()

    fun draw(canvas: android.graphics.Canvas, width: Float, height: Float, back: Bitmap?, style: PostcardRevealStyle) {
        canvas.drawRect(0f, 0f, width, height, paper)
        if (back == null) {
            val inset = 0.0465f * min(width, height)
            frame.strokeWidth = min(width, height) / 300f
            canvas.drawRect(inset, inset, width - inset, height - inset, frame)
            return
        }
        canvas.save()
        if (style.turnsOverTop) canvas.scale(1f, -1f, 0f, height / 2f) else canvas.scale(-1f, 1f, width / 2f, 0f)
        bounds.set(0f, 0f, width, height)
        canvas.drawBitmap(back, null, bounds, print)
        canvas.restore()
    }
}

/** One sampled instant of the opening, in the container's own coordinates. */
internal data class FlipFrame(
    val rect: Rect,
    val expand: Float,
    val develop: Float,
    val cornerPx: Float,
    val pose: RevealPose = RevealPose.Rest,
) {
    /** Uniform scale that makes the full-size capsule cover [rect]. */
    fun coverScale(full: Size): Float =
        maxOf(rect.width / full.width, rect.height / full.height).coerceIn(0.01f, 1f)
}

/** Haptic beat for [t]: lift, turn starts, edge-on, landed. */
internal fun openingHapticStage(t: Float, style: PostcardRevealStyle = PostcardRevealStyle.MAGNETIC_TURN): Int {
    val turned = phase(t, 0f, POSE_END)
    return when {
        turned >= 0.85f -> 3
        !PostcardRevealChoreography.pose(style, turned).showingFace -> 2
        turned >= 0.12f -> 1
        else -> 0
    }
}

/**
 * The opening at [t]. The turn is played whole at card size in the middle of
 * the screen; the card opens out only after it lies flat, so no rotation is
 * ever unwound or cut short by the expansion. [arrive] (0..1) brings the card
 * from [front] to the middle and is over before the turn starts.
 */
internal fun flipFrame(
    t: Float,
    front: OpeningRect?,
    origin: Rect?,
    size: Size,
    style: PostcardRevealStyle = PostcardRevealStyle.MAGNETIC_TURN,
    reducedMotion: Boolean = false,
    arrive: Float = 1f,
    /** Card width / height. */
    ratio: Float = if (front != null) front.width / front.height else 0.75f,
): FlipFrame {
    val centeredWidth = min(size.width * CARD_WIDTH, size.height * 0.62f * ratio)
    val centeredHeight = centeredWidth / ratio
    val centered = Rect(
        (size.width - centeredWidth) / 2f,
        (size.height - centeredHeight) / 2f,
        (size.width + centeredWidth) / 2f,
        (size.height + centeredHeight) / 2f,
    )
    val start = if (front == null) centered else {
        Rect(front.left, front.top, front.right, front.bottom).translate(-(origin?.left ?: 0f), -(origin?.top ?: 0f))
    }
    val full = Rect(0f, 0f, size.width, size.height)
    val expand = FastOutSlowInEasing.transform(phase(t, POSE_END, EXPAND_END))
    val room = CornerRoom(
        aspect = ratio,
        side = full.width / 2f / centered.width,
        above = centered.top / centered.height,
        below = (full.height - centered.bottom) / centered.height,
    )
    return FlipFrame(
        rect = if (expand > 0f) lerp(centered, full, expand) else lerp(start, centered, arrive),
        expand = expand,
        develop = phase(t, if (style == PostcardRevealStyle.CORNER_HANG) CORNER_DEVELOP_START else DEVELOP_START, 1f),
        cornerPx = CARD_CORNER_PX * (1f - expand),
        pose = PostcardRevealChoreography.pose(style, phase(t, 0f, POSE_END), reducedMotion, room),
    )
}

private fun phase(t: Float, from: Float, to: Float): Float = ((t - from) / (to - from)).coerceIn(0f, 1f)

/** Soft, faded print sharpening into full colour (API 31+; plain otherwise). */
private fun developEffect(progress: Float): androidx.compose.ui.graphics.RenderEffect? {
    if (progress >= 1f || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null
    val eased = FastOutSlowInEasing.transform(progress)
    val saturation = ColorMatrix().apply { setSaturation(0.15f + 0.85f * eased) }
    val warm = ColorMatrix(
        floatArrayOf(
            1f, 0f, 0f, 0f, 18f * (1f - eased),
            0f, 1f, 0f, 0f, 8f * (1f - eased),
            0f, 0f, 1f, 0f, -10f * (1f - eased),
            0f, 0f, 0f, 1f, 0f,
        ),
    ).apply { postConcat(saturation) }
    val color = RenderEffect.createColorFilterEffect(ColorMatrixColorFilter(warm))
    val blurRadius = 22f * (1f - eased)
    val effect = if (blurRadius >= 0.5f) {
        RenderEffect.createChainEffect(color, RenderEffect.createBlurEffect(blurRadius, blurRadius, Shader.TileMode.CLAMP))
    } else {
        color
    }
    return effect.asComposeRenderEffect()
}

/** Centered rounded window of [width] x [height] inside the layer. */
private class WindowShape(val width: Float, val height: Float, val radius: Float) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
        val left = (size.width - width) / 2f
        val top = (size.height - height) / 2f
        return Outline.Rounded(
            RoundRect(left, top, left + width, top + height, androidx.compose.ui.geometry.CornerRadius(radius)),
        )
    }
}

/** The turn's share of the opening; the site's `REVEAL_POSE_END` is the same. */
internal const val POSE_END = 0.80f
private const val EXPAND_END = 0.97f
/** The print sharpens from about when each style first shows it. */
private const val DEVELOP_START = 0.35f
private const val CORNER_DEVELOP_START = 0.55f
/** From the scan's stage to the middle of the screen. */
internal const val ARRIVE_MS = 420
/** A capsule that has not loaded by then (a slow song cover) is turned to anyway. */
internal const val READY_TIMEOUT_MS = 4_000L
/** The back is printed in tens of milliseconds; past this the turn goes on with plain paper. */
private const val BACK_TIMEOUT_MS = 600L
/** The turning card's share of the screen's width. */
private const val CARD_WIDTH = 0.80f
private const val MAX_BACK_WIDTH_PX = 1080
/** The held card's shadow, matched to the one the scan stage leaves it with. */
private const val HELD_LIFT = 0.85f
private const val HELD_SHADOW = 1.8f
private const val CAMERA_DISTANCE = 14f
private const val CARD_CORNER_PX = 18f
