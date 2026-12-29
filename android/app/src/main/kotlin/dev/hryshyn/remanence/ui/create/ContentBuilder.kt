package dev.hryshyn.remanence.ui.create

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.hryshyn.remanence.ui.hold.HoldColors

/*
 * Astra's content screen, variant 2 "the card builder" (ui-prototypes/
 * astra63_content_concepts.html): a lilac tray of frames, then two tactile
 * cards (the text, the sound) that open their editors in a sheet. Glyphs and
 * sketches are her SVG paths, drawn as they are.
 */

internal object ContentGlyph {
    const val IMAGE = "M6 3.5h12q3 0 3 3v11q0 3-3 3H6q-3 0-3-3v-11q0-3 3-3ZM3 17l5-5 4 4 3-3 6 6M16 7a1.6 1.6 0 1 0 .01 3.2A1.6 1.6 0 0 0 16 7"
    const val VIDEO = "M5 5.5h8q2.5 0 2.5 2.5v8q0 2.5-2.5 2.5H5q-2.5 0-2.5-2.5V8q0-2.5 2.5-2.5Zm10.5 5L21.5 7v10l-6-3.5"
    const val MUSIC = "M9 17V6l11-3v11M9 9l11-3M9 17a3.5 2.7-15 1 1-7 1.6A3.5 2.7-15 1 1 9 17m11-3a3.5 2.7-15 1 1-7 1.6A3.5 2.7-15 1 1 20 14"
    const val MIC = "M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6"
    const val TRASH = "M3 6h18M9 6V3h6v3m-10 0 1 13q.2 2 2 2h8q1.8 0 2-2l1-13m-9 4v7m4-7v7"
    const val CHECK = "m4 12 5 5L20 6"
    const val NEXT = "m9 6 6 6-6 6"
    const val CLOSE = "M5 5l14 14M19 5 5 19"
    const val PLACE = "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21ZM12 7a2.5 2.5 0 1 0 .01 5A2.5 2.5 0 0 0 12 7"
    const val DATE = "M7 5h10q3 0 3 3v9q0 3-3 3H7q-3 0-3-3V8q0-3 3-3ZM4 10h16M8 3v4m8-4v4"
    const val FOLDER = "M3 7q0-2 2-2h4l2 2h8q2 0 2 2v8q0 2-2 2H5q-2 0-2-2Z"
}

private val pathCache = java.util.concurrent.ConcurrentHashMap<String, androidx.compose.ui.graphics.Path>()
private fun svg(d: String): androidx.compose.ui.graphics.Path = pathCache.computeIfAbsent(d) { PathParser().parsePathString(d).toPath() }

/** One of Astra's 24-unit line glyphs. */
@Composable
internal fun Glyph(
    d: String,
    modifier: Modifier = Modifier,
    size: Dp = 22.dp,
    color: Color = LocalContentColor.current,
    stroke: Float = 1.65f,
) {
    Canvas(modifier.size(size).clearAndSetSemantics {}) {
        val k = this.size.minDimension / 24f
        scale(k, k, pivot = Offset.Zero) {
            drawPath(svg(d), color, style = Stroke(stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

private fun circle(cx: Float, cy: Float, r: Float) =
    "M${cx - r} ${cy}a$r $r 0 1 0 ${2 * r} 0a$r $r 0 1 0 ${-2 * r} 0Z"

private fun box(x: Float, y: Float, w: Float, h: Float, r: Float) =
    "M${x + r} ${y}h${w - 2 * r}q$r 0 $r ${r}v${h - 2 * r}q0 $r ${-r} ${r}h${-(w - 2 * r)}q${-r} 0 ${-r} ${-r}v${-(h - 2 * r)}q0 ${-r} $r ${-r}Z"

private fun DrawScope.shape(
    d: String, fill: Color? = null, line: Color? = null, width: Float = 1.6f,
    alpha: Float = 1f, dash: FloatArray? = null, round: Boolean = true,
) {
    val p = svg(d)
    if (fill != null) drawPath(p, fill, alpha = alpha)
    if (line != null) drawPath(p, line, alpha = alpha, style = Stroke(width,
        cap = if (round) StrokeCap.Round else StrokeCap.Butt, join = StrokeJoin.Round,
        pathEffect = dash?.let { PathEffect.dashPathEffect(it) }))
}

private inline fun DrawScope.viewBox(w: Float, h: Float, block: DrawScope.() -> Unit) {
    val k = minOf(size.width / w, size.height / h)
    withTransform({
        translate((size.width - w * k) / 2f, (size.height - h * k) / 2f)
        scale(k, k, pivot = Offset.Zero)
    }, block)
}

/** The sheet of paper and the pencil on the text card. */
@Composable
internal fun PaperSketch(modifier: Modifier = Modifier) {
    Canvas(modifier.clearAndSetSemantics {}) {
        val ink = HoldColors.Accent
        viewBox(76f, 76f) {
            rotate(-9f, Offset(32f, 37f)) {
                shape(box(10f, 12f, 44f, 55f, 5f), fill = HoldColors.SandEdge)
                shape(box(9f, 9f, 44f, 55f, 5f), fill = HoldColors.Paper, line = ink)
                shape("M18 22h25M18 30h20M18 38h15M18 46h11", line = ink, alpha = .6f)
            }
            rotate(34f, Offset(53f, 35f)) {
                shape("M48 13q0-4 4-4h3q4 0 4 4v39l-5.5 10L48 52Z", fill = HoldColors.Lilac, line = ink)
                shape("M48 18h11m-11 34h11M53 18v34m-1 7h3", line = ink)
            }
        }
    }
}

/** The record and the voice memo on the empty sound card. */
@Composable
internal fun RecordSketch(modifier: Modifier = Modifier) {
    Canvas(modifier.clearAndSetSemantics {}) {
        val ink = HoldColors.Accent
        viewBox(76f, 76f) {
            shape(circle(43f, 34f, 27f), fill = HoldColors.Lilac, line = ink, width = 1.5f)
            shape(circle(43f, 34f, 21f), line = ink, width = 1.5f, alpha = .5f)
            shape(circle(43f, 34f, 16f), line = ink, width = 1.5f, alpha = .5f)
            shape(circle(43f, 34f, 9f), fill = HoldColors.Sand, line = ink, width = 1.5f)
            shape(circle(43f, 34f, 2f), fill = ink)
            rotate(-10f, Offset(30f, 48f)) {
                shape(box(5f, 23f, 45f, 45f, 4f), fill = HoldColors.Paper, line = ink, width = 1.5f)
                shape("M16 43v6m6-11v16m6-22v27m6-20v14m6-11v7", line = ink, width = 2.5f)
            }
        }
    }
}

/** The stamp and postmark beside the screen title. */
@Composable
internal fun ContentStampArt(modifier: Modifier = Modifier) {
    Canvas(modifier.clearAndSetSemantics {}) {
        val ink = HoldColors.Accent
        viewBox(112f, 74f) {
            rotate(10f, Offset(78f, 36f)) {
                shape(box(53f, 6f, 50f, 62f, 1f), fill = HoldColors.Lilac, line = HoldColors.Lilac, width = 5f,
                    dash = floatArrayOf(3.1f, 3.1f), round = false)
                shape(box(58f, 11f, 40f, 52f, 0f), line = ink, width = 1.2f)
                shape(circle(78f, 37f, 8f), fill = HoldColors.Sand, line = ink, width = 1.2f)
                for (i in 0 until 16) rotate(22.5f * i, Offset(78f, 37f)) {
                    shape("M78 26v-${if (i % 2 == 1) 3 else 6}", line = ink, width = 1.3f)
                }
                shape("M63 16h6m18 42h6", line = ink, width = 1.3f)
            }
            rotate(-8f, Offset(33f, 37f)) {
                shape(circle(38f, 39f, 21f), line = ink, width = 1.3f, alpha = .8f,
                    dash = floatArrayOf(42f, 32f, 41f, 17f), round = false)
                shape(circle(38f, 39f, 18f), line = ink, width = 1.3f, alpha = .8f,
                    dash = floatArrayOf(30f, 42f, 39f, 5f), round = false)
                shape("M1 34q9-6 18 0t18 0t18 0t18 0M1 40q9-6 18 0t18 0t18 0t18 0M1 46q9-6 18 0t18 0t18 0t18 0",
                    line = ink, width = 1.3f, alpha = .8f)
            }
        }
    }
}

/**
 * A raised surface with a 6 dp lip under it. Pressing travels it 4 dp down
 * onto the lip; without [onClick] it is a still tray.
 */
@Composable
internal fun TactileCard(
    color: Color,
    lip: Color,
    radius: Dp,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    enabled: Boolean = true,
    clickLabel: String? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val travel by animateDpAsState(
        if (pressed && enabled && onClick != null) 4.dp else 0.dp,
        if (pressed) snap() else tween(110), label = "card press",
    )
    val shape = RoundedCornerShape(radius)
    Box(modifier.padding(bottom = 6.dp)) {
        Box(Modifier.matchParentSize().offset(y = 6.dp).background(lip, shape))
        Box(
            Modifier.fillMaxWidth().offset(y = travel).clip(shape).background(color)
                .then(if (onClick != null) Modifier.clickable(interaction, null, enabled = enabled,
                    onClickLabel = clickLabel, role = Role.Button, onClick = onClick) else Modifier),
            content = content,
        )
    }
}

/** A secondary action inside a tray: paper on lilac, an icon and a label. */
@Composable
internal fun RowScope.TrayAction(
    glyph: String,
    label: String,
    tag: String,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    Row(
        Modifier.weight(1f).heightIn(min = 48.dp).clip(RoundedCornerShape(12.dp))
            .background(HoldColors.Paper)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 10.dp).testTag(tag),
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
    ) {
        val tint = if (enabled) HoldColors.Ink else HoldColors.Muted
        Glyph(glyph, size = 19.dp, color = tint)
        Spacer(Modifier.width(6.dp))
        // The app's face is wider than Astra's Inter: 13 sp keeps both labels whole on a 360 dp phone.
        Text(label, style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp), color = tint, maxLines = 1,
            overflow = TextOverflow.Ellipsis)
    }
}

/** An empty frame slot: dashed, numbered. */
@Composable
internal fun BlankSlot(number: Int, extra: Boolean, modifier: Modifier = Modifier) {
    Box(
        modifier.aspectRatio(1f).drawBehind {
            val r = 8.dp.toPx()
            val w = 1.dp.toPx()
            drawRoundRect(HoldColors.Paper.copy(alpha = if (extra) 0f else .25f), cornerRadius = CornerRadius(r))
            drawRoundRect(HoldColors.Muted.copy(alpha = if (extra) .31f else .5f),
                topLeft = Offset(w / 2, w / 2), size = androidx.compose.ui.geometry.Size(size.width - w, size.height - w),
                cornerRadius = CornerRadius(r), style = Stroke(w, pathEffect = PathEffect.dashPathEffect(
                    floatArrayOf(3.dp.toPx(), 3.dp.toPx()))))
        }.clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) {
        Text("$number", style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
    }
}

/** The round white "×" that sits on a tile's corner. Exactly its own size to touch. */
@Composable
internal fun BoxScope.RemoveBadge(label: String, tag: String, enabled: Boolean, onClick: () -> Unit) {
    val exact = object : androidx.compose.ui.platform.ViewConfiguration
    by androidx.compose.ui.platform.LocalViewConfiguration.current {
        override val minimumTouchTargetSize: androidx.compose.ui.unit.DpSize
            get() = androidx.compose.ui.unit.DpSize.Zero
    }
    CompositionLocalProvider(androidx.compose.ui.platform.LocalViewConfiguration provides exact) {
        Box(
            Modifier.align(Alignment.TopEnd).offset(x = 8.dp, y = (-8).dp).size(34.dp)
                .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
                .semantics { contentDescription = label }.testTag(tag),
            contentAlignment = Alignment.Center,
        ) {
            Box(Modifier.size(22.dp).shadow(2.dp, RoundedCornerShape(50)).background(HoldColors.OnAccent, RoundedCornerShape(50)),
                contentAlignment = Alignment.Center) {
                Glyph(ContentGlyph.CLOSE, size = 14.dp, color = HoldColors.Ink, stroke = 2f)
            }
        }
    }
}

/** The title row of a sheet: heading on the left, "done" on the right. */
@Composable
internal fun SheetHeading(title: String, done: String, doneTag: String, onDone: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, style = MaterialTheme.typography.headlineSmall, color = HoldColors.Ink, modifier = Modifier.weight(1f))
        Text(done, style = MaterialTheme.typography.labelLarge, color = HoldColors.Accent,
            modifier = Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(12.dp))
                .clickable(role = Role.Button, onClick = onDone)
                .padding(horizontal = 8.dp, vertical = 12.dp).testTag(doneTag))
    }
}

/**
 * An in-screen bottom sheet over a scrim, as in Astra's prototype. With
 * [fixedHeight] the frame never changes height while its body switches.
 */
@Composable
internal fun ContentSheet(
    onDismiss: () -> Unit,
    tag: String,
    fixedHeight: Dp? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize().imePadding()) {
        Box(Modifier.fillMaxSize().background(HoldColors.Ink.copy(alpha = .35f))
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null,
                onClick = onDismiss).testTag("${tag}_scrim"))
        val cap = maxHeight - 16.dp
        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                .then(if (fixedHeight != null) Modifier.height(minOf(fixedHeight, cap)) else Modifier.heightIn(max = cap))
                .clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
                .background(HoldColors.Paper)
                // Taps on the sheet stay on the sheet, without making it one button for TalkBack.
                .pointerInput(Unit) { detectTapGestures { } }
                .navigationBarsPadding()
                .padding(start = 20.dp, end = 20.dp, bottom = 20.dp)
                .testTag(tag),
            content = content,
        )
    }
}

/** Two equal tabs on a field: the chosen one is filled with the accent. */
@Composable
internal fun SegmentTabs(
    tabs: List<Triple<String, String, Boolean>>,
    selected: Int,
    onSelect: (Int) -> Unit,
    enabled: Boolean = true,
) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp)).background(HoldColors.Field).padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        tabs.forEachIndexed { i, (label, tag, marked) ->
            val on = i == selected
            Row(
                Modifier.weight(1f).heightIn(min = 42.dp).clip(RoundedCornerShape(12.dp))
                    .background(if (on) HoldColors.Accent else Color.Transparent)
                    .clickable(enabled = enabled, role = Role.Tab) { onSelect(i) }
                    .semantics { this.selected = on }.testTag(tag),
                horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
            ) {
                val tint = if (on) HoldColors.OnAccent else HoldColors.Ink
                if (marked) { Glyph(ContentGlyph.CHECK, size = 18.dp, color = tint); Spacer(Modifier.width(6.dp)) }
                Text(label, style = MaterialTheme.typography.labelLarge, color = tint, textAlign = TextAlign.Center)
            }
        }
    }
}

/** A card's chevron on the right edge. */
@Composable
internal fun Chevron() = Glyph(ContentGlyph.NEXT, size = 21.dp, color = HoldColors.Muted)

/** A cover tilted like a print laid on the card. */
@Composable
internal fun TiltedCover(modifier: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) {
    Box(modifier.size(64.dp).rotate(-5f).shadow(2.dp, RoundedCornerShape(8.dp))
        .clip(RoundedCornerShape(8.dp)).background(HoldColors.Lilac), contentAlignment = Alignment.Center, content = content)
}

/** Columns of a static voice wave, the prototype's deterministic heights. */
@Composable
internal fun StaticWave(bars: Int, modifier: Modifier = Modifier, color: Color = HoldColors.Accent) {
    Canvas(modifier.clearAndSetSemantics {}) {
        val gap = 2.dp.toPx()
        val w = ((size.width - gap * (bars - 1)) / bars).coerceAtMost(4.dp.toPx())
        val step = (size.width - w) / (bars - 1).coerceAtLeast(1)
        for (k in 0 until bars) {
            val h = (14 + Math.round(84 * Math.abs(Math.sin(k * 12.72 + .1) * Math.cos(k * 3.54 + .4)))) / 100f
            val bh = size.height * h
            drawRoundRect(color, topLeft = Offset(k * step, (size.height - bh) / 2), size =
                androidx.compose.ui.geometry.Size(w, bh), cornerRadius = CornerRadius(w / 2))
        }
    }
}

internal val ContentCardMinHeight = 92.dp
internal val ContentCardIllustration = Modifier.width(58.dp).height(60.dp)

/** What the card holds now: a cover, two lines and a trash can (Astra's `.now`). */
@Composable
internal fun NowCard(
    title: String,
    subtitle: String,
    extra: String?,
    removeLabel: String,
    removeTag: String,
    enabled: Boolean,
    onRemove: () -> Unit,
    modifier: Modifier = Modifier,
    cover: @Composable BoxScope.() -> Unit,
) {
    Row(modifier.fillMaxWidth().clip(RoundedCornerShape(19.dp)).background(HoldColors.Field).padding(14.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(64.dp).clip(RoundedCornerShape(8.dp)).background(HoldColors.Lilac),
            contentAlignment = Alignment.Center, content = cover)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium, color = HoldColors.Ink)
            Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted, modifier = Modifier.padding(top = 3.dp))
            if (extra != null) Text(extra, style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
                modifier = Modifier.padding(top = 3.dp))
        }
        Box(Modifier.size(44.dp).clip(RoundedCornerShape(12.dp))
            .clickable(enabled = enabled, role = Role.Button, onClick = onRemove)
            .semantics { contentDescription = removeLabel }.testTag(removeTag),
            contentAlignment = Alignment.Center) {
            Glyph(ContentGlyph.TRASH, size = 22.dp, color = HoldColors.Destructive)
        }
    }
}

/** A full-width secondary action on the sheet: field colour, icon and label. */
@Composable
internal fun WideAction(
    glyph: String?,
    label: String,
    tag: String,
    enabled: Boolean = true,
    primary: Boolean = false,
    onClick: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = if (primary) 52.dp else 48.dp)
            .clip(RoundedCornerShape(if (primary) 15.dp else 12.dp))
            .background(if (primary) HoldColors.Accent else HoldColors.Field)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp).testTag(tag),
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
    ) {
        val tint = when { primary -> HoldColors.OnAccent; enabled -> HoldColors.Ink; else -> HoldColors.Muted }
        if (glyph != null) { Glyph(glyph, size = 19.dp, color = tint); Spacer(Modifier.width(8.dp)) }
        Text(label, style = MaterialTheme.typography.labelLarge, color = tint)
    }
}
