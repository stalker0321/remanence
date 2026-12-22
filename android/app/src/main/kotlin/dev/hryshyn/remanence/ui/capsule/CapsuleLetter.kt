package dev.hryshyn.remanence.ui.capsule

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.motion.CardShadowPainter
import dev.hryshyn.remanence.ui.motion.RevealPose
import dev.hryshyn.remanence.ui.motion.cardShadow
import dev.hryshyn.remanence.ui.motion.shadowOutline
import dev.hryshyn.remanence.ui.motion.turnLift
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.unit.IntOffset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import dev.hryshyn.remanence.ui.collage.CollageTextMeasurer
import dev.hryshyn.remanence.ui.collage.noteOrigin
import dev.hryshyn.remanence.ui.collage.toMeasureRequest
import kotlin.math.roundToInt

/**
 * The letter is the back of the card (ADR-021 §2). The front keeps the start
 * of the text and a small turn mark at the end of the note; tapping the note turns the card over
 * to the whole text on the paper the note is written on, in the note's own face. Nothing here is
 * sealed: a receiver draws the mark and the back whenever the manifest carries
 * a letter, so older receivers simply see the front. The site's `CardBack.tsx`
 * is the same card.
 */

/** Back while the card shows its back flips it to the front instead of leaving. */
@Composable
internal fun LetterBackHandler(turned: Boolean, onTurnBack: () -> Unit) {
    androidx.activity.compose.BackHandler(enabled = turned, onBack = onTurnBack)
}

/** Turns the sheet over in place: the front until halfway, then the back. */
@Composable
internal fun CardSides(
    turned: Boolean,
    modifier: Modifier = Modifier,
    front: @Composable () -> Unit,
    back: @Composable () -> Unit,
    /** A horizontal swipe across the card turns it over, either way (owner, 12 December 2026). */
    onSwipe: (() -> Unit)? = null,
    /** The card lies on a table and casts a soft shadow there. */
    shadow: Boolean = false,
) {
    // Read only while placing and drawing, so a turn never recomposes the two sides.
    val angle = animateFloatAsState(if (turned) 180f else 0f, tween(600), label = "card-turn")
    val pastEdge by remember { derivedStateOf { angle.value > 90f } }
    val shadowPainter = remember { CardShadowPainter() }
    val swipe = if (onSwipe == null) Modifier else Modifier.pointerInput(onSwipe) {
        val threshold = 48.dp.toPx()
        var travel = 0f
        detectHorizontalDragGestures(
            onDragStart = { travel = 0f },
            onDragEnd = { if (kotlin.math.abs(travel) >= threshold) onSwipe() },
            onDragCancel = { travel = 0f },
        ) { change, dx -> travel += dx; change.consume() }
    }
    // Shadow, turn and light all take the one angle of the frame being drawn. The shadow lies on
    // the table behind the turning layer, not on it, so it narrows with the card and never trails it.
    Box(modifier.then(swipe).testTag("card_sides").drawBehind {
        if (!shadow) return@drawBehind
        val lift = turnLift(angle.value)
        val outline = shadowOutline(Rect(Offset.Zero, size), RevealPose(rotationY = angle.value))
        drawIntoCanvas { shadowPainter.draw(it.nativeCanvas, outline, cardShadow(lift, density), density) }
    }) {
        Box(Modifier.fillMaxSize().graphicsLayer {
            rotationY = angle.value
            cameraDistance = 16f * density
        }.drawWithContent {
            drawContent()
            drawTurnLight(angle.value)
        }) {
            // The front stays composed (hidden past halfway) so "save picture" still captures it.
            // Only the side the card is turned to is in the semantics tree, for the whole turn.
            Box(Modifier.fillMaxSize().then(if (turned) Modifier.clearAndSetSemantics {} else Modifier)
                .graphicsLayer { alpha = if (pastEdge) 0f else 1f }) { front() }
            if (pastEdge) {
                // Taps on the back never reach the hidden front's photos.
                Box(Modifier.fillMaxSize().then(if (!turned) Modifier.clearAndSetSemantics {} else Modifier)
                    .graphicsLayer { rotationY = 180f }.pointerInput(Unit) { detectTapGestures { } }) { back() }
            }
        }
    }
}

/**
 * Paper turning away from the light: the edge that swings back darkens a
 * little, the near one catches a faint gloss, and both are gone when the card
 * lies flat. Drawn in the card's own plane, so it runs on through the edge.
 */
private fun DrawScope.drawTurnLight(angle: Float) {
    val tilt = turnLift(angle)
    if (tilt < 0.01f) return
    drawRect(
        Brush.horizontalGradient(
            0f to Color.White.copy(alpha = 0.08f * tilt),
            0.35f to Color.Transparent,
            1f to Color.Black.copy(alpha = 0.14f * tilt),
        ),
    )
}

/** The mark's square in canvas px; [backed] when it sits over the end of a full line. */
internal data class LetterMarkPlace(val x: Float, val y: Float, val size: Float, val backed: Boolean)

/**
 * The layouts leave 7 to 17 px between their elements, so the mark has no
 * room of its own: it lives inside the note region, right after the last
 * word ([lastLineWidth] and [lastBaseline] are that row's, the baseline from
 * the region's top; null when the note has no rows). When the last line is
 * full it takes the end of that line on a patch of paper. The site's
 * `letterMarkPlace` is the same rule.
 */
internal fun letterMarkPlace(
    region: CollageRenderer.RectI,
    noteSize: Int,
    lastLineWidth: Float?,
    lastBaseline: Float?,
): LetterMarkPlace {
    val size = (noteSize * 1.1f).roundToInt().coerceIn(12, 18).toFloat()
    val gap = maxOf(4, (noteSize * 0.3f).roundToInt())
    val right = (region.x + region.width).toFloat()
    val lineEnd = if (lastLineWidth == null) right else region.x + lastLineWidth
    val baseline = region.y + (lastBaseline ?: noteSize.toFloat())
    val backed = lineEnd + gap + size > right
    val x = if (backed) right - size else lineEnd + gap
    val centre = baseline - noteSize * 0.3f
    val y = (centre - size / 2).coerceIn(region.y.toFloat(), maxOf(region.y.toFloat(), region.y + region.height - size))
    return LetterMarkPlace(x, y, size, backed)
}

/**
 * The colour the note is written on. Some layouts lay the note on a plane of
 * their own (a mount, a printed panel), painted over the paper; the last such
 * plane under the middle of the note is its ground. The site's `noteGround`
 * is the same rule.
 */
internal fun noteGround(scene: CollageRenderer.Scene): Int {
    val region = scene.note?.region ?: return scene.paper
    scene.art?.noteGround?.let { return it }
    val x = region.x + region.width / 2f
    val y = region.y + region.height / 2f
    var ground = scene.paper
    for (decor in scene.decor) {
        val plane = decor.region
        if (x >= plane.x && x < plane.x + plane.width && y >= plane.y && y < plane.y + plane.height) ground = decor.background
    }
    return ground
}

/** The whole note turns the card; the small arrow at its end says so. */
@Composable
internal fun LetterMark(scene: CollageRenderer.Scene, measurer: CollageTextMeasurer, onTurn: () -> Unit) {
    val note = scene.note ?: return
    val label = stringResource(R.string.capsule_letter_mark)
    val place = remember(note, measurer) {
        val layout = measurer.layout(note.toMeasureRequest())
        val last = (layout.lineCount - 1 downTo 0).firstOrNull { layout.getLineEnd(it, visibleEnd = true) > layout.getLineStart(it) }
        // Pack 5 aligns its rows and stands them on their capitals.
        val shift = note.setting?.let { noteOrigin(note.region, it, note.line, layout) - Offset(note.region.x.toFloat(), note.region.y.toFloat()) } ?: Offset.Zero
        letterMarkPlace(
            note.region, note.size, last?.let { layout.getLineRight(it) + shift.x }, last?.let { layout.getLineBaseline(it) + shift.y },
        )
    }
    val paper = Color(noteGround(scene))
    val ink = Color(note.color)
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val scale = minOf(maxWidth.value / scene.canvasWidth, maxHeight.value / scene.canvasHeight)
        val r = note.region
        Box(
            Modifier
                .absoluteOffset((r.x * scale).dp, (r.y * scale).dp)
                .size((r.width * scale).dp, (r.height * scale).dp)
                .graphicsLayer { rotationZ = note.setting?.turn?.toFloat() ?: 0f }
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    role = Role.Button,
                    onClickLabel = label,
                    onClick = onTurn,
                )
                .semantics { contentDescription = label }
                .testTag("capsule_letter_mark"),
        ) {
            Canvas(
                Modifier
                    .absoluteOffset(((place.x - r.x) * scale).dp, ((place.y - r.y) * scale).dp)
                    .size((place.size * scale).dp),
            ) {
                // A 24-unit box: an arc over the top, left to right, and its arrowhead.
                val u = size.width / 24f
                if (place.backed) drawRect(paper, Offset(-8f * u, 0f), Size(size.width + 8f * u, size.height))
                val arrow = Path().apply {
                    arcTo(Rect(2.5f * u, 9f * u, 20.5f * u, 27f * u), 180f, 180f, true)
                    moveTo(15.5f * u, 14f * u)
                    lineTo(20.5f * u, 18f * u)
                    lineTo(23.5f * u, 12.5f * u)
                }
                drawPath(arrow, ink, style = Stroke(2.1f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
        }
    }
}

/**
 * The quiet flip in the chrome outside the card: every card turns over to its
 * white back, letter or not. The surface itself never names its side.
 */
@Composable
internal fun PostcardFlipButton(
    turned: Boolean,
    onFlip: () -> Unit,
    modifier: Modifier = Modifier,
    tag: String = "capsule_flip",
    /** The front shows only the start of the text: the flip says the rest is on the back, so nothing reads as lost. */
    continued: Boolean = false,
) {
    val label = stringResource(if (turned) R.string.postcard_flip_to_front else R.string.postcard_flip)
    val lead = continued && !turned
    androidx.compose.material3.TextButton(onClick = onFlip, modifier = modifier.heightIn(min = 48.dp).testTag(tag)
        .semantics { stateDescription = label },
        colors = if (lead) {
            androidx.compose.material3.ButtonDefaults.textButtonColors(
                containerColor = dev.hryshyn.remanence.ui.hold.HoldColors.Lilac,
                contentColor = dev.hryshyn.remanence.ui.hold.HoldColors.Accent,
            )
        } else {
            androidx.compose.material3.ButtonDefaults.textButtonColors(contentColor = dev.hryshyn.remanence.ui.hold.HoldColors.Ink)
        }) {
        FlipGlyph(turned, 19.dp)
        Text(stringResource(if (lead) R.string.postcard_flip_continued else R.string.postcard_flip), modifier = Modifier.padding(start = 8.dp),
            maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            style = androidx.compose.material3.MaterialTheme.typography.bodyMedium)
    }
}

/** Two arcs chasing each other: turn the card over. The glyph turns with it. */
@Composable
private fun FlipGlyph(turned: Boolean, size: androidx.compose.ui.unit.Dp) {
    val turn by animateFloatAsState(if (turned) 180f else 0f, tween(600), label = "flip-glyph")
    Canvas(Modifier.size(size).graphicsLayer { rotationZ = turn }) {
        val u = this.size.width / 24f
        val ink = dev.hryshyn.remanence.ui.hold.HoldColors.Accent
        val stroke = Stroke(1.8f * u, cap = StrokeCap.Round, join = StrokeJoin.Round)
        // Point-symmetric about (12, 12): each arrowhead's tip is its arc's end, opened
        // 45 degrees either side of the tangent. The web `Icon name="flip"` is the same path.
        val box = Offset(4f * u, 4f * u)
        val circle = Size(16f * u, 16f * u)
        drawArc(ink, 195f, 135f, false, box, circle, style = stroke)
        drawArc(ink, 15f, 135f, false, box, circle, style = stroke)
        drawPath(Path().apply { moveTo(20.02f * u, 3.94f * u); lineTo(18.93f * u, 8f * u); lineTo(14.87f * u, 6.91f * u) }, ink, style = stroke)
        drawPath(Path().apply { moveTo(3.98f * u, 20.06f * u); lineTo(5.07f * u, 16f * u); lineTo(9.13f * u, 17.09f * u) }, ink, style = stroke)
    }
}

/** The key's face, and with its lower edge the whole height it takes. */
internal val FLIP_ARROW_FACE = 56.dp
internal val FLIP_ARROW_EDGE = 4.dp

/**
 * The flip on the style step, at the right end of the row under the card: a
 * compact raised key with the arrow alone (no drawn card beside it, which
 * read as a phone). Its words are for a screen reader.
 */
@Composable
internal fun PostcardFlipArrow(turned: Boolean, onFlip: () -> Unit, modifier: Modifier = Modifier, tag: String = "create_flip") {
    val label = stringResource(if (turned) R.string.postcard_flip_to_front else R.string.postcard_flip)
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val sink by animateDpAsState(if (pressed) 3.dp else 0.dp, tween(110), label = "flip-key")
    val shape = RoundedCornerShape(16.dp)
    Box(
        modifier.size(60.dp, FLIP_ARROW_FACE + FLIP_ARROW_EDGE)
            .clickable(interaction, indication = null, role = Role.Button, onClick = onFlip)
            .semantics { contentDescription = label }
            .testTag(tag),
    ) {
        Box(Modifier.fillMaxSize().padding(top = FLIP_ARROW_EDGE).background(dev.hryshyn.remanence.ui.hold.HoldColors.LilacEdge, shape))
        Box(Modifier.fillMaxWidth().height(FLIP_ARROW_FACE).offset { IntOffset(0, sink.roundToPx()) }
            .background(dev.hryshyn.remanence.ui.hold.HoldColors.Lilac, shape), contentAlignment = Alignment.Center) {
            FlipGlyph(turned, 22.dp)
        }
    }
}
