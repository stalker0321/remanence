package dev.hryshyn.remanence.ui.capsule

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.asComposePath
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.layout.layout
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.motion.AstraMotionSpec
import dev.hryshyn.remanence.ui.motion.CardShadowPainter
import dev.hryshyn.remanence.ui.motion.RevealPose
import dev.hryshyn.remanence.ui.motion.cardShadow
import dev.hryshyn.remanence.ui.motion.rememberAstraMotion
import dev.hryshyn.remanence.ui.motion.shadowOutline
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * The back of the card. Every postcard has one: crisp matte white cardstock
 * (never the front's colour, never parchment) with a hairline frame, a colour
 * stamp and a wavy postmark top right, inked in the front style's palette.
 * With a letter the back holds the whole text under that header; without one
 * it is Composition A: four ruled lines, with the sender, the place and the
 * date each on its own line and the rest left empty, over a quiet engraving of the city, or over the large Remanence mark (V4) for every other
 * place. Nothing on the surface names the side; the flip lives in the chrome.
 * The site's `CardBack.tsx` is the same card. Lengths are in "u", a hundredth
 * of the card's width (the site's `cqw`).
 */
@Composable
internal fun PostcardBack(
    scene: CollageRenderer.Scene,
    letter: String?,
    stamp: PostcardBackStamp?,
    modifier: Modifier = Modifier,
    /** Creator only: a tap on the stamp shows its next print. */
    onStampTap: (() -> Unit)? = null,
    /** Creator only: a tap on the postmark opens the place and date. */
    onPostmarkTap: (() -> Unit)? = null,
    /** Reader only: a tap on the stamp brings it up to look at, another tap anywhere puts it back. */
    closeUp: StampCloseUp? = null,
    /** Sent to oneself: no sender line at all, as on a collector's postcard (owner, 22 December 2026). */
    selfAddressed: Boolean = false,
) {
    val art = rememberPostcardStampArt()
    val lang = StampLang.of(LocalConfiguration.current.locales[0])
    val face = remember(art, stamp, lang) { art?.backFace(stamp, lang) }
    val palette = remember(art, scene) { art?.palette(scene) }
    val stock = Color(art?.stock ?: STOCK)
    val textInk = Color(art?.text ?: BACK_TEXT)
    val accent = palette?.let { Color(it.accent) } ?: textInk
    val rule = accent.copy(alpha = 0.35f)
    val handle = remember(scene, selfAddressed) { if (selfAddressed) null else PostcardStamps.senderHandle(scene) }
    val title = stringResource(R.string.postcard_back_title)
    val from = stringResource(R.string.postcard_back_from)
    val serif = FontFamily(Font(R.font.nimbus_roman_regular))
    val serifItalic = FontFamily(Font(R.font.nimbus_roman_italic, FontWeight.Normal, FontStyle.Italic))
    val sans = FontFamily(Font(R.font.nimbus_sans_regular))
    val fonts = rememberBackFonts()
    BoxWithConstraints(
        modifier.fillMaxSize().background(stock).semantics { contentDescription = title }.testTag("capsule_card_back"),
    ) {
        // Not measured yet (or collapsed): nothing to draw, and u = 0 would turn heightU into NaN.
        if (maxWidth <= 0.dp || maxHeight <= 0.dp) return@BoxWithConstraints
        val u = maxWidth.value / 100f
        val heightU = maxHeight.value / u
        val stampPx = with(androidx.compose.ui.platform.LocalDensity.current) { (24.5f * u).dp.toPx() }
        val prints = rememberRasterPrints(face, palette, stampPx, fonts, ahead = onStampTap != null)
        // Frame and, without a letter, the quiet plate under everything else.
        val plateTag = when {
            face?.engraving != null || face?.raster?.engraving != null -> "card_back_plate_${face.city?.id}"
            else -> "card_back_plate_remanence"
        }
        Canvas(Modifier.fillMaxSize().testTag(plateTag)) {
            drawBackFrame(rule, 1.dp.toPx())
            if (art != null && palette != null && face != null) drawPlate(art, face, palette, size.width / 100f, prints)
        }
        // Set while the stamp is out of its corner: it is drawn last, over everything on the card.
        var raised: State<Float>? = null
        if (art != null && face != null && palette != null) {
            // The postmark goes down first: the stamp lies over the ends of its waves.
            val postWidth = 64f * u
            val postHeight = postWidth * art.postmark.height / art.postmark.width
            Canvas(
                Modifier.absoluteOffset((10.2f * u).dp, (11.2f * u).dp).size(postWidth.dp, postHeight.dp)
                    .testTag("card_back_postmark"),
            ) { drawPostmark(art, face, accent.copy(alpha = 0.87f), fonts) }
            val stampTap = if (closeUp != null) ({ closeUp.onChange(true) }) else onStampTap.takeIf { face.count > 1 }
            val near = animateFloatAsState(
                if (closeUp?.open == true) 1f else 0f,
                if (rememberAstraMotion() == AstraMotionSpec.Resolved.INSTANT) snap()
                else if (closeUp?.open == true) spring(dampingRatio = 0.68f, stiffness = 330f)
                else spring(dampingRatio = 0.9f, stiffness = 420f, visibilityThreshold = 0.002f),
                label = "stamp-close-up",
            )
            val away by remember { derivedStateOf { near.value > 0f } }
            if (away || closeUp?.open == true) raised = near
            // A generated stamp goes by its city's name, a drawn one by its picture's.
            val generated = face.raster?.takeIf { it.stamps.isNotEmpty() && (prints.stamp != null || prints.loading) }
            val stampName = if (generated != null) face.city?.names?.get(lang) ?: generated.stampLabel else face.art.names[lang] ?: face.art.motif
            val stampLabel = stringResource(
                if (stampTap != null && closeUp == null) R.string.postcard_back_stamp_change else R.string.postcard_back_stamp,
                stampName, face.variant + 1, face.count,
            )
            val stampWidth = 24.5f * u
            val stampHeight = stampWidth * stampAspect(art, face, prints)
            Box(
                Modifier.absoluteOffset(((100f - 9.45f - 24.5f) * u).dp, (9.45f * u).dp)
                    .size(stampWidth.dp, stampHeight.dp)
                    .then(
                        if (stampTap != null) {
                            Modifier.clickable(role = Role.Button, onClickLabel = stampLabel, onClick = stampTap)
                        } else {
                            Modifier
                        },
                    )
                    .semantics { contentDescription = stampLabel }
                    .testTag("card_back_stamp"),
            ) {
                Canvas(Modifier.fillMaxSize().graphicsLayer { alpha = if (away) 0f else 1f }) { drawStamp(art, face, palette, fonts, prints) }
            }
            if (onPostmarkTap != null) {
                val label = stringResource(R.string.postcard_back_postmark)
                Box(
                    Modifier.absoluteOffset((10.2f * u).dp, (11.2f * u).dp).size((23.2f * u).dp).clip(CircleShape)
                        .clickable(role = Role.Button, onClickLabel = label, onClick = onPostmarkTap)
                        .semantics { contentDescription = label }
                        .testTag("card_back_postmark_tap"),
                )
            }
        }
        val label = TextStyle(fontFamily = sans, fontSize = (2.85f * u).sp, letterSpacing = 0.15.em, color = accent)
        if (letter != null) {
            // Every letter is set in the italic serif, the card's handwriting, whatever the front's face.
            val face2 = serifItalic
            // The largest letter step that fits the box, measured as it is drawn; the smallest scrolls.
            val boxHeight = (heightU - 44f - 34f).coerceAtLeast(10f) * u
            val textMeasurer = androidx.compose.ui.text.rememberTextMeasurer()
            val density = androidx.compose.ui.platform.LocalDensity.current
            val step = remember(letter, face2, u, heightU, density) {
                val width = with(density) { (78f * u).dp.roundToPx() }
                val height = with(density) { boxHeight.dp.toPx() }
                LETTER_STEPS.firstOrNull { size ->
                    textMeasurer.measure(
                        letter, TextStyle(fontFamily = face2, fontSize = (size * u).sp, lineHeight = (size * u * 1.45f).sp),
                        constraints = androidx.compose.ui.unit.Constraints(maxWidth = width),
                    ).size.height <= height + 1f
                } ?: LETTER_STEPS.last()
            }
            Box(
                Modifier.absoluteOffset((11f * u).dp, (44f * u).dp)
                    .size((78f * u).dp, boxHeight.dp)
                    .testTag("capsule_letter_back"),
            ) {
                Text(
                    letter,
                    style = TextStyle(fontFamily = face2, fontSize = (step * u).sp, lineHeight = (step * u * 1.45f).sp),
                    color = textInk,
                    modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).testTag("capsule_letter_text"),
                )
            }
            if (handle != null) {
                Box(Modifier.fillMaxSize().padding(start = (11 * u).dp, end = (11 * u).dp, bottom = (19 * u).dp),
                    contentAlignment = Alignment.BottomStart) {
                    Row(Modifier.testTag("card_back_sender"), verticalAlignment = Alignment.Bottom) {
                        Text(from.uppercase(), style = label, maxLines = 1,
                            modifier = Modifier.padding(end = (3 * u).dp).alignByBaseline())
                        Text(handle, style = TextStyle(fontFamily = serifItalic, fontSize = (5.4f * u).sp, color = textInk),
                            maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.alignByBaseline())
                    }
                }
            }
        } else {
            // Composition A: the ruled address block over the plate, always whole; the hand fills it from the top.
            val hand = TextStyle(fontFamily = serifItalic, fontSize = (BACK_HAND * u).sp, color = textInk)
            val written = listOfNotNull(
                handle?.let { "card_back_sender" to it },
                face?.place?.let { "card_back_place" to it },
                face?.date?.takeIf { it.isNotEmpty() }?.let { "card_back_date" to it },
            )
            Column(Modifier.absoluteOffset((11f * u).dp, (BACK_LINES_TOP * u).dp).width((78f * u).dp).testTag("card_back_form")) {
                repeat(BACK_LINES) { index ->
                    BackLine(u, rule) {
                        val (tag, text) = written.getOrNull(index) ?: return@BackLine
                        if (tag == "card_back_sender") {
                            Text(from.uppercase(), style = label, maxLines = 1,
                                modifier = Modifier.padding(end = (2.4f * u).dp).onTheLine(u))
                        }
                        Text(text, style = hand, maxLines = 1, overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.onTheLine(u).testTag(tag))
                    }
                }
            }
        }
        Text(
            "REMANENCE",
            style = TextStyle(fontFamily = serif, fontSize = (2.86f * u).sp, letterSpacing = 0.49.em,
                color = lerp(stock, accent, 0.39f), textAlign = TextAlign.Center),
            maxLines = 1,
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = (9.7f * u).dp).fillMaxWidth(),
        )
        if (closeUp != null && raised != null && art != null && face != null && palette != null) {
            StampUpClose(art, face, palette, fonts, prints, raised, u, heightU, onClose = { closeUp.onChange(false) })
        }
    }
}

/** Whether the stamp of an opened card is up to be looked at; the card's owner keeps it, so a turn and Back can put it away. */
internal class StampCloseUp(val open: Boolean, val onChange: (Boolean) -> Unit)

/** The stamp in the middle of the card is this many times its size in the corner. The site's `.card-back-closeup` is the same. */
internal const val CLOSE_UP_SCALE = 2.4f

/**
 * The stamp on its way to the middle of the card and back ([near] 0..1), over
 * a quiet dim. It is printed for its full size there, so it is as sharp as in
 * its corner.
 */
@Composable
private fun StampUpClose(
    art: PostcardStampArt, face: BackFace, palette: StampPalette, fonts: BackFonts, small: RasterPrints,
    near: State<Float>, u: Float, heightU: Float, onClose: () -> Unit,
) {
    val width = STAMP_WIDTH * CLOSE_UP_SCALE
    val widthPx = with(LocalDensity.current) { (width * u).dp.toPx() }
    val large = rememberRasterPrints(face, palette, widthPx, fonts, plate = false)
    // The corner's print stands in until the large one is made.
    val prints = if (large.stamp != null) large else small
    val height = width * stampAspect(art, face, prints)
    val shadow = remember { CardShadowPainter() }
    Box(
        Modifier.fillMaxSize().drawBehind { drawRect(CLOSE_UP_DIM, alpha = near.value.coerceIn(0f, 1f)) }
            .clickable(interactionSource = null, indication = null, onClickLabel = stringResource(R.string.hold_close), onClick = onClose)
            .testTag("card_back_stamp_close_up"),
    ) {
        Canvas(
            Modifier.absoluteOffset(((100f - width) / 2f * u).dp, ((heightU - height) / 2f * u).dp)
                .size((width * u).dp, (height * u).dp)
                .graphicsLayer {
                    val p = near.value
                    val scale = 1f / CLOSE_UP_SCALE + (1f - 1f / CLOSE_UP_SCALE) * p
                    scaleX = scale
                    scaleY = scale
                    // From the corner's middle to the card's.
                    translationX = (100f - STAMP_INSET - STAMP_WIDTH / 2f - 50f) * u * density * (1f - p)
                    translationY = (STAMP_INSET + height / CLOSE_UP_SCALE / 2f - heightU / 2f) * u * density * (1f - p)
                },
        ) {
            val lift = near.value.coerceIn(0f, 1f)
            drawIntoCanvas {
                shadow.draw(it.nativeCanvas, shadowOutline(Rect(Offset.Zero, size), RevealPose.Rest), cardShadow(lift, density, strength = 2.2f * lift), density)
            }
            drawStamp(art, face, palette, fonts, prints)
        }
    }
}

private val CLOSE_UP_DIM = Color(0x4D141A2C)

/** The stamp's width and its distance from the card's top and right edges, in card widths. */
private const val STAMP_WIDTH = 24.5f
private const val STAMP_INSET = 9.45f

/** The back's current stamp as a small print, for chrome outside the card (the place pill). */
@Composable
internal fun PostcardStampThumb(scene: CollageRenderer.Scene, stamp: PostcardBackStamp?, modifier: Modifier = Modifier, width: Float = 15f) {
    val art = rememberPostcardStampArt() ?: return
    val lang = StampLang.of(LocalConfiguration.current.locales[0])
    val face = remember(art, stamp, lang) { art.backFace(stamp, lang) }
    val palette = remember(art, scene) { art.palette(scene) }
    val fonts = rememberBackFonts()
    val stampPx = with(androidx.compose.ui.platform.LocalDensity.current) { width.dp.toPx() }
    val prints = rememberRasterPrints(face, palette, stampPx, fonts, plate = false)
    Canvas(modifier.size(width.dp, (width * stampAspect(art, face, prints)).dp)) { drawStamp(art, face, palette, fonts, prints) }
}

/**
 * "Place & date" under the card on the style step: a wide pill with the
 * back's stamp and the place and date once they are chosen, else the
 * action's name. The words are fitted, never cut ([PlaceWords]).
 */
@Composable
internal fun PostcardPlacePill(
    scene: CollageRenderer.Scene,
    stamp: PostcardBackStamp?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val art = rememberPostcardStampArt()
    val lang = StampLang.of(LocalConfiguration.current.locales[0])
    val action = stringResource(R.string.postcard_place_date)
    val face = remember(art, stamp, lang) { stamp?.takeUnless { it.isEmpty }?.let { art?.backFace(it, lang) } }
    val line = face?.placeLine
    val ink = dev.hryshyn.remanence.ui.hold.HoldColors.Ink
    val accent = dev.hryshyn.remanence.ui.hold.HoldColors.Accent
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(28.dp)
    Row(
        modifier.height(PLACE_PILL_HEIGHT)
            .clip(shape)
            .background(Color(0xFFFFFEF8))
            .border(1.dp, ink.copy(alpha = 0.19f), shape)
            .clickable(role = Role.Button, onClickLabel = action, onClick = onClick)
            .semantics { contentDescription = line?.let { "$action: $it" } ?: action }
            .padding(start = 18.dp, end = 16.dp)
            .testTag("create_place_date"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PostcardStampThumb(scene, stamp, Modifier.graphicsLayer { rotationZ = -7f }, width = 23f)
        PlaceWords(face?.place, face?.date.orEmpty(), action, Modifier.weight(1f).padding(horizontal = 12.dp, vertical = 4.dp))
        // A plus while there is something to add, then the way in to change it.
        Canvas(Modifier.size(20.dp)) {
            val u = size.width / 24f
            val mark = Path().apply {
                if (line == null) { moveTo(12f * u, 5f * u); lineTo(12f * u, 19f * u); moveTo(5f * u, 12f * u); lineTo(19f * u, 12f * u) }
                else { moveTo(9f * u, 5f * u); lineTo(16f * u, 12f * u); lineTo(9f * u, 19f * u) }
            }
            drawPath(mark, accent, style = Stroke(1.7f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

internal val PLACE_PILL_HEIGHT = 56.dp

/** How the pill sets its words: the place's size, and whether the date stands under it. */
internal data class PlaceFit(val size: Float, val stacked: Boolean, val lines: Int)

/** Type steps in sp. The small ones are for the longest own places and for large system text. */
internal val PLACE_STEPS = listOf(15f, 14f, 13f, 12f, 11f, 10f, 9f, 8f)

/**
 * The first setting that holds every letter: all on one line, then the date
 * under the place, then the place on two lines, each a little smaller if it
 * must be. [fits] measures one of them.
 */
internal fun placeFit(both: Boolean, fits: (PlaceFit) -> Boolean): PlaceFit {
    val settings = buildList {
        PLACE_STEPS.take(2).forEach { add(PlaceFit(it, stacked = false, lines = 1)) }
        if (both) PLACE_STEPS.take(3).forEach { add(PlaceFit(it, stacked = true, lines = 1)) }
        PLACE_STEPS.drop(1).forEach { add(PlaceFit(it, stacked = both, lines = 2)) }
    }
    return settings.firstOrNull(fits) ?: settings.last()
}

@Composable
internal fun PlaceWords(place: String?, date: String, action: String, modifier: Modifier = Modifier) {
    val ink = dev.hryshyn.remanence.ui.hold.HoldColors.Ink
    val muted = dev.hryshyn.remanence.ui.hold.HoldColors.Muted
    val base = androidx.compose.material3.MaterialTheme.typography.bodyMedium
    val measurer = androidx.compose.ui.text.rememberTextMeasurer()
    val both = place != null && date.isNotEmpty()
    val whole = listOfNotNull(place, date.takeIf { it.isNotEmpty() }).joinToString(" · ").ifEmpty { action }
    fun words(size: Float) = base.copy(fontSize = size.sp, lineHeight = (size * 1.25f).sp)
    fun under(size: Float) = words(minOf(size, 12f))
    BoxWithConstraints(modifier) {
        val width = constraints.maxWidth
        val height = constraints.maxHeight
        val fit = remember(place, date, whole, width, height, base, measurer, androidx.compose.ui.platform.LocalDensity.current) {
            val room = androidx.compose.ui.unit.Constraints(maxWidth = width)
            placeFit(both) { setting ->
                val top = measurer.measure(if (setting.stacked) place!! else whole, words(setting.size), constraints = room)
                val bottom = if (setting.stacked) measurer.measure(date, under(setting.size), constraints = room) else null
                top.lineCount <= setting.lines && (bottom?.lineCount ?: 1) == 1 && top.size.height + (bottom?.size?.height ?: 0) <= height
            }
        }
        Column {
            Text(if (fit.stacked) place!! else whole, color = ink, style = words(fit.size), maxLines = fit.lines, overflow = TextOverflow.Ellipsis)
            if (fit.stacked) Text(date, color = muted, style = under(fit.size), maxLines = 1)
        }
    }
}

/** One ruled line of the address block, written on or left empty. */
@Composable
private fun BackLine(u: Float, rule: Color, content: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit) {
    Box(Modifier.fillMaxWidth().height((BACK_LINE_PITCH * u).dp)) {
        Row(Modifier.fillMaxSize(), content = content)
        Box(Modifier.align(Alignment.BottomStart).fillMaxWidth().height((0.22f * u).dp).background(rule).testTag("card_back_line"))
    }
}

/** Stands the text's baseline [BACK_BASELINE] above the rule under it, whatever the face's metrics. */
private fun Modifier.onTheLine(u: Float) = layout { measurable, constraints ->
    val text = measurable.measure(constraints.copy(minHeight = 0, maxHeight = androidx.compose.ui.unit.Constraints.Infinity))
    val height = constraints.maxHeight
    layout(text.width, height) {
        text.place(0, height - (BACK_BASELINE * u).dp.roundToPx() - text[androidx.compose.ui.layout.LastBaseline])
    }
}

/**
 * The address block of a back without a letter, in card widths: four ruled
 * lines from 104 to 146, clear of the header above and the imprint below, and
 * off the ground line of the plates (109 to 112). The site's `.card-back-form` in tokens.css is the same.
 */
internal const val BACK_LINES = 4
internal const val BACK_LINES_TOP = 90f
internal const val BACK_LINE_PITCH = 14f
internal const val BACK_BASELINE = 1.6f
internal const val BACK_HAND = 6.8f

/**
 * The letter's type steps in card widths: a longer letter is set smaller, as
 * a hand writes smaller towards the edge of a card (owner, 13 December 2026).
 * The sender's 600 characters fit at 4 in most faces; 3.6 is the reserve.
 * The site's `CardBack.LETTER_STEPS` is the same.
 */
internal val LETTER_STEPS = listOf(5f, 4.5f, 4f, 3.6f)

/** The engraving's line tone (the V4 mark at nine tenths of it); the site's `CardBack.PLATE_TONE` is the same. */
internal const val PLATE_TONE = 0.08f
internal const val PLATE_MARK_TONE = 0.072f

/** Crisp matte white cardstock and the body ink, should the asset be unreadable. */
private const val STOCK = 0xFFFAFAF8.toInt()
private const val BACK_TEXT = 0xFF2B3044.toInt()

/**
 * The stamp registry, or null until it is read. The first caller reads the 0.3 MB
 * of assets on [Dispatchers.IO] and the back draws its stamp a moment later; once it
 * is cached every composition gets it at once, with no empty first frame.
 */
@Composable
internal fun rememberPostcardStampArt(): PostcardStampArt? {
    val assets = LocalContext.current.assets
    var art by remember(assets) { mutableStateOf(PostcardStamps.cachedArt()) }
    if (art == null) {
        LaunchedEffect(assets) {
            art = withContext(Dispatchers.IO) { runCatching { PostcardStamps.art(assets) }.getOrNull() }
        }
    }
    return art
}

internal class BackFonts(
    val serifBold: Typeface, val sans: Typeface, val sansBold: Typeface,
    val serif: Typeface = Typeface.SERIF, val hand: Typeface = Typeface.SERIF,
)

@Composable
internal fun rememberBackFonts(): BackFonts {
    val context = LocalContext.current
    return remember(context) {
        fun font(id: Int, fallback: Typeface) =
            runCatching { androidx.core.content.res.ResourcesCompat.getFont(context, id) }.getOrNull() ?: fallback
        BackFonts(
            serifBold = font(R.font.nimbus_roman_bold, Typeface.create(Typeface.SERIF, Typeface.BOLD)),
            sans = font(R.font.nimbus_sans_regular, Typeface.SANS_SERIF),
            sansBold = font(R.font.nimbus_sans_bold, Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)),
            serif = font(R.font.nimbus_roman_regular, Typeface.SERIF),
            hand = font(R.font.nimbus_roman_italic, Typeface.create(Typeface.SERIF, Typeface.ITALIC)),
        )
    }
}

private val parsedPaths = ConcurrentHashMap<String, Path>()

/** SVG path data (and its optional matrix) as a cached path; the drawings are a fixed set. */
internal fun artPath(d: String, t: FloatArray? = null): Path {
    val key = if (t == null) d else d + "|" + t.joinToString(",")
    return parsedPaths.getOrPut(key) {
        val path = PathParser().parsePathString(d).toPath()
        if (t == null) path else {
            val platform = path.asAndroidPath()
            val matrix = android.graphics.Matrix().apply { setValues(floatArrayOf(t[0], t[2], t[4], t[1], t[3], t[5], 0f, 0f, 1f)) }
            platform.transform(matrix)
            platform.asComposePath()
        }
    }
}

/** The hairline double frame, a fixed share of the card's width inside its edge. */
internal fun DrawScope.drawBackFrame(rule: Color, hairline: Float) {
    val px = size.minDimension / 100f
    val stroke = Stroke(hairline)
    val outer = 4.65f * px
    drawRoundRect(rule, Offset(outer, outer), Size(size.width - 2 * outer, size.height - 2 * outer),
        CornerRadius(0.35f * px), style = stroke)
    val inner = outer + 0.72f * px
    drawRect(rule.copy(alpha = rule.alpha * 0.5f), Offset(inner, inner), Size(size.width - 2 * inner, size.height - 2 * inner),
        style = stroke)
}

/**
 * The quiet plate under everything else, [px] being a hundredth of the card's
 * width. Every back carries it in one place, letter or not, at one quiet tone
 * (owner, 13 December 2026).
 */
internal fun DrawScope.drawPlate(
    art: PostcardStampArt, face: BackFace, palette: StampPalette, px: Float, prints: RasterPrints = RasterPrints.NONE,
) {
    val engraving = face.engraving
    if (prints.plate != null) {
        drawRasterPlate(prints.plate, palette.ink, px)
    } else if (prints.loading && face.raster?.engraving != null) {
        // On its way: the paper stays blank rather than flash another plate.
    } else if (engraving != null) {
        drawEngraving(engraving, Color(palette.ink), Color(0xFF34393E), PLATE_TONE, 17.5f * px, 68f * px, 65f * px, mark = false)
    } else {
        drawEngraving(art.mark, Color(0xFF323536), Color(0xFF212322), PLATE_MARK_TONE, 15f * px, 62f * px, 70f * px, mark = true)
    }
}

private fun DrawScope.drawLayers(layers: List<ArtLayer>, palette: StampPalette) {
    for (layer in layers) {
        val path = artPath(layer.d, layer.t)
        val alpha = layer.o ?: 1f
        palette.inkOf(layer.fill)?.let { drawPath(path, Color(it), alpha) }
        palette.inkOf(layer.stroke)?.let {
            drawPath(path, Color(it), alpha, Stroke(layer.w ?: 1f, join = StrokeJoin.Round))
        }
    }
}

private fun textPaint(typeface: Typeface, size: Float, tracking: Float) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    this.typeface = typeface
    textSize = size
    letterSpacing = if (size > 0f) tracking / size else 0f
    isSubpixelText = true
    isLinearText = true
}

/** The advance of [text] as [svgText] sets it. */
internal fun textWidth(text: String, size: Float, typeface: Typeface, tracking: Float = 0f): Float =
    if (text.isEmpty()) 0f else textPaint(typeface, size, tracking).measureText(text)

internal fun DrawScope.svgText(
    text: String, x: Float, y: Float, size: Float, typeface: Typeface, color: Color,
    tracking: Float = 0f, align: Paint.Align = Paint.Align.LEFT,
) {
    if (text.isEmpty()) return
    drawIntoCanvas { canvas ->
        val paint = textPaint(typeface, size, tracking).apply {
            textAlign = align
            this.color = color.toArgb()
        }
        canvas.nativeCanvas.drawText(text, x, y, paint)
    }
}

/** One small colour print in its perforated frame: the city's generated stamp, or the study's 90 x 108 one. */
internal fun DrawScope.drawStamp(
    art: PostcardStampArt, face: BackFace, palette: StampPalette, fonts: BackFonts, prints: RasterPrints = RasterPrints.NONE,
) {
    if (prints.stamp != null) return drawRasterStamp(prints.stamp)
    if (prints.loading && face.raster?.stamps?.isNotEmpty() == true) return
    val frame = art.frame
    val k = size.width / frame.width
    val ink = Color(palette.ink)
    val accent = Color(palette.accent)
    scale(k, k, Offset.Zero) {
        val edge = artPath(frame.edge)
        // A soft drop shadow under the paper, then the paper itself.
        translate(0f, 0.9f) { drawPath(edge, Color(0x22142030)) }
        drawPath(edge, Color(0xFFFFFEFA))
        drawPath(edge, Color(0x0D1B2C45), style = Stroke(0.7f))
        drawRect(accent.copy(alpha = 0.53f), Offset(4.3f, 4.3f), Size(81.4f, 99.4f), style = Stroke(0.6f))
        val (wx, wy, ww, wh) = frame.window
        translate(wx, wy) {
            clipRect(0f, 0f, ww, wh) {
                drawLayers(face.art.layers, palette)
                drawPath(artPath(frame.screen), ink, 0.3f, Stroke(0.55f))
            }
            drawRect(ink, Offset.Zero, Size(ww, wh), style = Stroke(0.85f))
        }
        val footer = stampFooter(
            face.stampTitle,
            face.stampValue,
            titleWidth = { size, tracking -> textWidth(face.stampTitle, size, fonts.serifBold, tracking) },
            valueWidth = { size -> textWidth(face.stampValue, size, fonts.serifBold) },
        )
        svgText(face.stampTitle, STAMP_FOOTER_LEFT, 93.8f, footer.titleSize, fonts.serifBold, ink, footer.titleTracking)
        svgText(face.stampValue, STAMP_FOOTER_RIGHT, 93.8f, footer.valueSize, fonts.serifBold, accent, align = Paint.Align.RIGHT)
        svgText(face.stampLine, 7.5f, 100f, 4.15f, fonts.sans, ink, 0.65f)
    }
}

/**
 * The stamp's name gives way to its value: 9.5 up to six letters, then 8, then
 * 6.8; from ten letters it shrinks with its length, never below 3.6. The site's
 * `CardBack.stampTitleSize` is the same rule.
 */
internal fun stampTitleSize(title: String): Float {
    val length = title.codePointCount(0, title.length)
    return when {
        length <= 6 -> 9.5f
        length <= 8 -> 8f
        length <= 9 -> 6.8f
        else -> maxOf(3.6f, Math.round(64f / length * 10f) / 10f)
    }
}

private const val STAMP_FOOTER_LEFT = 7.5f
private const val STAMP_FOOTER_RIGHT = 82.5f
/** The stamp's title and value share this run, title from the left, value from the right. */
internal const val STAMP_FOOTER_SPAN = STAMP_FOOTER_RIGHT - STAMP_FOOTER_LEFT
/** The least space between the two. */
internal const val STAMP_FOOTER_GAP = 2.5f
internal const val STAMP_VALUE_SIZE = 8.5f
private const val STAMP_TITLE_TRACKING = 0.6f
private const val STAMP_VALUE_MIN_SIZE = 5f
private const val STAMP_TITLE_MIN_SIZE = 3.6f
/**
 * Advance per character in em, a little over the widest the faces set:
 * Nimbus Roman Bold caps run 0.59 to 0.76 (WARSZAWA), its prices 0.39 to 0.5.
 */
internal const val STAMP_TITLE_EM = 0.78f
internal const val STAMP_VALUE_EM = 0.52f

internal data class StampFooter(val titleSize: Float, val titleTracking: Float, val valueSize: Float)

/** Estimated width of [text] at [size] with [tracking] per character, [em] the advance per character. */
internal fun estimatedWidth(text: String, size: Float, tracking: Float, em: Float): Float =
    text.codePointCount(0, text.length) * (size * em + tracking)

/**
 * The stamp's footer: the title at [stampTitleSize] and the value at 8.5 when both
 * fit the 75-unit run. Else the title gives way to the value first, its tracking
 * shrinking with it, down to the title's 3.6 floor; then the value gives way too
 * (not below 5), so a short city with a long price (ZÜRICH, Fr. 1.20) or a long
 * city with any price (KAMIANETS-PODILSKYI, 23,00) never runs one into the other.
 * [titleWidth] and [valueWidth] measure a line at a size (and tracking); the
 * drawing passes the real faces, the defaults estimate them.
 */
internal fun stampFooter(
    title: String,
    value: String,
    titleWidth: (size: Float, tracking: Float) -> Float = { size, tracking -> estimatedWidth(title, size, tracking, STAMP_TITLE_EM) },
    valueWidth: (size: Float) -> Float = { size -> estimatedWidth(value, size, 0f, STAMP_VALUE_EM) },
): StampFooter {
    val base = stampTitleSize(title)
    val baseValue = if (value.isEmpty()) 0f else valueWidth(STAMP_VALUE_SIZE)
    val baseTitle = if (title.isEmpty()) 0f else titleWidth(base, STAMP_TITLE_TRACKING)
    val room = STAMP_FOOTER_SPAN - STAMP_FOOTER_GAP
    if (baseTitle + baseValue <= room) return StampFooter(base, STAMP_TITLE_TRACKING, STAMP_VALUE_SIZE)
    // Size and tracking shrink together, so the title's width scales with its size.
    val fitted = if (baseTitle <= 0f) base else (room - baseValue) / baseTitle * base
    val titleSize = fitted.coerceIn(minOf(base, STAMP_TITLE_MIN_SIZE), base)
    val titleTracking = STAMP_TITLE_TRACKING * titleSize / base
    val titleRun = baseTitle * titleSize / base
    val valueSize = if (baseValue <= 0f) STAMP_VALUE_SIZE else {
        ((room - titleRun) / baseValue * STAMP_VALUE_SIZE).coerceIn(STAMP_VALUE_MIN_SIZE, STAMP_VALUE_SIZE)
    }
    return StampFooter(titleSize, titleTracking, valueSize)
}

internal data class Inscription(val text: String, val size: Float, val tracking: Float)

/** Room for the postmark's bottom line: the inner ring's chord at its baseline (y 75.6) is about 60. */
internal const val NATION_MAX_WIDTH = 55f
/** Nimbus Sans caps run 0.5 to 0.71 em a letter (MAGYARORSZÁG); this sits just past the wide end. */
internal const val NATION_EM = 0.72f

/** Estimated width of the postmark's bottom line. */
internal fun Inscription.estimatedWidth(): Float = estimatedWidth(text, size, tracking, NATION_EM)

/**
 * The postmark's bottom line: 8.6 with wide tracking up to six letters, else 7.3;
 * a longer country (UNITED KINGDOM, MAGYARORSZÁG) shrinks, tracking with it, until
 * its estimated width is [NATION_MAX_WIDTH], inside the inner ring.
 */
internal fun nationSize(nation: String): Inscription {
    val length = nation.codePointCount(0, nation.length)
    val base = if (length > 6) Inscription(nation, 7.3f, 1f) else Inscription(nation, 8.6f, 1.75f)
    if (length == 0 || base.estimatedWidth() <= NATION_MAX_WIDTH) return base
    val ratio = base.tracking / base.size
    val size = NATION_MAX_WIDTH / (length * (NATION_EM + ratio))
    return Inscription(nation, size, size * ratio)
}

/** The postmark's top line shrinks to its ring; very long places end in an ellipsis (the site's `inscriptionSize`). */
internal fun inscriptionSize(text: String): Inscription {
    val points = text.codePoints().toArray()
    val clipped = if (points.size > 22) String(points, 0, 21).trimEnd() + "…" else text
    val length = clipped.codePointCount(0, clipped.length)
    return when {
        length <= 5 -> Inscription(clipped, 12f, 1.7f)
        length <= 6 -> Inscription(clipped, 11f, 1.7f)
        length <= 8 -> Inscription(clipped, 9.5f, 1.2f)
        else -> Inscription(clipped, (70f / (length * 0.7f)).coerceIn(5.2f, 8.4f), 0.5f)
    }
}

/** The round cancel with its five waves, in the front's accent. */
internal fun DrawScope.drawPostmark(art: PostcardStampArt, face: BackFace, color: Color, fonts: BackFonts) {
    val k = size.width / art.postmark.width
    val top = inscriptionSize(face.inscription)
    scale(k, k, Offset.Zero) {
        drawPath(artPath(art.postmark.waves), color, 0.88f, Stroke(1.42f))
        drawCircle(color, 44f, Offset(46f, 50f), style = Stroke(2.15f))
        drawCircle(color, 39.5f, Offset(46f, 50f), style = Stroke(0.86f))
        drawLine(color, Offset(8f, 39f), Offset(84f, 39f), 1.15f)
        drawLine(color, Offset(8f, 61f), Offset(84f, 61f), 1.15f)
        svgText(top.text, 46f, 31.7f, top.size, fonts.sansBold, color, top.tracking, Paint.Align.CENTER)
        svgText(face.date, 46f, 54f, 11.4f, fonts.sans, color, 1f, Paint.Align.CENTER)
        if (face.nation.isNotEmpty()) {
            val bottom = nationSize(face.nation)
            svgText(bottom.text, 46f, 75.6f, bottom.size, fonts.sans, color, bottom.tracking, Paint.Align.CENTER)
        }
    }
}

/**
 * A blind-pressed plate: the same strokes three times, a white lip below, a
 * shadow above, the line itself at the given tone (about a tenth of ink).
 */
private fun DrawScope.drawEngraving(
    plate: Plate, ink: Color, depth: Color, tone: Float, left: Float, top: Float, width: Float, mark: Boolean,
) {
    val k = width / plate.width
    val unit = if (mark) 1.06f else 1f
    fun pass(color: Color, alpha: Float, dy: Float) {
        translate(left, top + dy * unit * k) {
            scale(k, k, Offset.Zero) {
                for (layer in plate.layers) {
                    drawPath(artPath(layer.d, layer.t), color, alpha,
                        Stroke(layer.w ?: 1.75f, cap = StrokeCap.Round, join = if (mark) StrokeJoin.Miter else StrokeJoin.Round))
                }
            }
        }
    }
    pass(Color.White, 1f, 0.95f)
    pass(depth, tone * if (mark) 0.49f else 0.54f, -0.64f)
    pass(ink, tone, 0f)
}
