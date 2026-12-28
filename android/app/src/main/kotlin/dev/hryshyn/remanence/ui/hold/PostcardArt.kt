package dev.hryshyn.remanence.ui.hold

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.hryshyn.remanence.R

/*
 * The drawn postcards of the quiet screens (nothing found, nothing sent yet,
 * a postcard from a newer version). All decorative: they carry no semantics,
 * the words beside them say everything.
 */

private fun DrawScope.dashes() = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx()))

/** The back of a postcard nobody has written on: an empty place for the stamp and three address lines. */
@Composable
internal fun BlankPostcard(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        rotate(-4f) {
            val card = Size(size.width * 0.9f, size.height * 0.84f)
            val left = (size.width - card.width) / 2f
            val top = (size.height - card.height) / 2f
            val corner = CornerRadius(8.dp.toPx())
            val hair = Stroke(1.dp.toPx())
            // A soft edge under the card, then the warm sheet itself.
            drawRoundRect(HoldColors.SandEdge.copy(alpha = 0.45f), Offset(left, top + 4.dp.toPx()), card, corner)
            drawRoundRect(HoldColors.OnAccent, Offset(left, top), card, corner)
            drawRoundRect(HoldColors.SandEdge, Offset(left, top), card, corner, style = hair)
            val inset = card.height * 0.13f
            val stamp = Size(card.height * 0.27f, card.height * 0.35f)
            drawRoundRect(
                HoldColors.LilacEdge, Offset(left + card.width - inset - stamp.width, top + inset), stamp,
                CornerRadius(2.dp.toPx()), style = Stroke(1.25.dp.toPx(), pathEffect = dashes()),
            )
            val middle = left + card.width / 2f
            drawLine(HoldColors.SandEdge, Offset(middle, top + inset), Offset(middle, top + card.height - inset), 1.dp.toPx())
            for (line in 0 until 3) {
                val y = top + card.height * (0.62f + 0.125f * line)
                drawLine(HoldColors.SandEdge, Offset(middle + inset, y),
                    Offset(left + card.width - inset - if (line == 2) card.width * 0.12f else 0f, y),
                    1.5.dp.toPx(), StrokeCap.Round)
            }
        }
    }
}

/** A postcard still under its veil, looking out of an open envelope: it is there, only not visible yet. */
@Composable
internal fun VeiledPostcard(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val w = size.width
        val h = size.height
        val hair = Stroke(1.dp.toPx())
        val corner = CornerRadius(6.dp.toPx())
        // The envelope's inside, behind the card.
        drawRoundRect(HoldColors.SandEdge, Offset(w * .06f, h * .42f), Size(w * .88f, h * .52f), corner)
        rotate(-3f, Offset(w / 2f, h * .5f)) {
            val card = Rect(w * .15f, h * .06f, w * .85f, h * .76f)
            val shape = Path().apply { addRoundRect(RoundRect(card, corner)) }
            clipPath(shape) {
                drawRect(Brush.verticalGradient(listOf(HoldColors.Lilac, HoldColors.Sand), card.top, card.bottom), card.topLeft, card.size)
                drawCircle(HoldColors.OnAccent.copy(alpha = .8f), h * .09f, Offset(w * .36f, h * .26f))
                val hills = Path().apply {
                    moveTo(card.left, h * .5f)
                    cubicTo(w * .34f, h * .3f, w * .5f, h * .56f, card.right, h * .36f)
                    lineTo(card.right, card.bottom)
                    lineTo(card.left, card.bottom)
                    close()
                }
                drawPath(hills, HoldColors.LilacEdge.copy(alpha = .75f))
                // The veil itself.
                drawRect(HoldColors.OnAccent.copy(alpha = .55f), card.topLeft, card.size)
            }
            drawPath(shape, HoldColors.SandEdge, style = hair)
            val stamp = Size(h * .13f, h * .17f)
            val at = Offset(card.right - stamp.width - w * .04f, card.top + h * .05f)
            drawRoundRect(HoldColors.OnAccent, at, stamp, CornerRadius(2.dp.toPx()))
            drawRoundRect(HoldColors.Accent.copy(alpha = .7f), Offset(at.x + 2.dp.toPx(), at.y + 2.dp.toPx()),
                Size(stamp.width - 4.dp.toPx(), stamp.height - 4.dp.toPx()), CornerRadius(1.dp.toPx()))
        }
        // The envelope's front: two side folds meeting under the card.
        val front = Path().apply {
            addRoundRect(RoundRect(Rect(w * .06f, h * .42f, w * .94f, h * .94f), corner))
        }
        clipPath(front) {
            val pocket = Path().apply {
                moveTo(w * .06f, h * .42f)
                lineTo(w * .5f, h * .7f)
                lineTo(w * .94f, h * .42f)
                lineTo(w * .94f, h * .94f)
                lineTo(w * .06f, h * .94f)
                close()
            }
            drawPath(pocket, HoldColors.Sand)
            drawPath(pocket, HoldColors.SandEdge, style = hair)
            drawLine(HoldColors.SandEdge, Offset(w * .06f, h * .94f), Offset(w * .44f, h * .66f), 1.dp.toPx())
            drawLine(HoldColors.SandEdge, Offset(w * .94f, h * .94f), Offset(w * .56f, h * .66f), 1.dp.toPx())
        }
    }
}

private val PostmarkSans = FontFamily(Font(R.font.hold_sans))

/** What a postmark says about a postcard: cancelled in ink on a day, still waiting for its ink, or faded. */
internal enum class PostmarkKind { INKED, WAITING, FADED }

/**
 * A round postmark, 3:2 with its waves. [day] and [month] are part of the
 * drawing: they follow its size, never the reader's font scale, so the same
 * date must also stand in words beside it.
 */
@Composable
internal fun Postmark(kind: PostmarkKind, modifier: Modifier = Modifier, day: String? = null, month: String? = null) {
    val measurer = rememberTextMeasurer(4)
    val unit = remember { Density(1f, 1f) }
    Canvas(modifier) {
        val ring = size.height / 2f - 1.dp.toPx()
        val center = Offset(size.height / 2f, size.height / 2f)
        val ink = when (kind) {
            PostmarkKind.INKED -> HoldColors.Accent
            PostmarkKind.WAITING -> HoldColors.LilacEdge
            PostmarkKind.FADED -> HoldColors.SandEdge
        }
        rotate(-8f, center) {
            if (kind == PostmarkKind.WAITING) {
                drawCircle(ink, ring, center, style = Stroke(1.25.dp.toPx(), pathEffect = dashes()))
                return@rotate
            }
            drawCircle(ink, ring, center, style = Stroke(1.25.dp.toPx()))
            drawCircle(ink, ring * .82f, center, style = Stroke(.75.dp.toPx()))
            if (kind == PostmarkKind.FADED) {
                drawLine(ink, Offset(center.x - ring * .5f, center.y), Offset(center.x + ring * .5f, center.y), 1.25.dp.toPx(), StrokeCap.Round)
                return@rotate
            }
            val from = center.x + ring + 2.dp.toPx()
            val step = (size.width - from) / 2f
            if (step > 0f) for (line in -1..1) {
                val y = center.y + line * ring * .4f
                drawPath(Path().apply {
                    moveTo(from, y)
                    repeat(2) { relativeQuadraticTo(step / 4f, -ring * .22f, step / 2f, 0f); relativeQuadraticTo(step / 4f, ring * .22f, step / 2f, 0f) }
                }, ink, style = Stroke(1.dp.toPx(), cap = StrokeCap.Round))
            }
            fun word(text: String, px: Float, y: Float) {
                val room = ring * 1.42f
                fun measured(at: Float) = measurer.measure(text, TextStyle(fontFamily = PostmarkSans, fontSize = at.sp, color = ink),
                    maxLines = 1, softWrap = false, density = unit)
                val first = measured(px)
                val fitted = if (first.size.width > room) measured(px * room / first.size.width) else first
                drawText(fitted, topLeft = Offset(center.x - fitted.size.width / 2f, y - fitted.size.height / 2f))
            }
            if (day != null) word(day, ring * .72f, center.y - ring * .16f)
            if (month != null) word(month, ring * .4f, center.y + ring * .38f)
        }
    }
}

/** One quiet full-screen message: a drawing, a heading, a line of explanation and the actions. */
@Composable
internal fun HoldNotice(
    title: String,
    detail: String,
    titleTag: String,
    detailTag: String,
    modifier: Modifier = Modifier,
    art: @Composable () -> Unit = { BlankPostcard(Modifier.size(width = 176.dp, height = 132.dp)) },
    actions: @Composable ColumnScope.() -> Unit,
) {
    BoxWithConstraints(modifier.fillMaxSize().background(HoldColors.Paper)) {
        Column(
            // Centred while it fits, scrollable at a large type size or on a short screen.
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).heightIn(min = maxHeight)
                .padding(horizontal = HoldSpace.pageGutter(), vertical = HoldSpace.Section),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            art()
            Spacer(Modifier.height(HoldSpace.Section))
            Text(
                title, style = MaterialTheme.typography.headlineSmall, color = HoldColors.Ink, textAlign = TextAlign.Center,
                modifier = Modifier.widthIn(max = 320.dp).semantics { heading() }.testTag(titleTag),
            )
            Spacer(Modifier.height(HoldSpace.Related))
            Text(
                detail, style = MaterialTheme.typography.bodyLarge, color = HoldColors.Muted, textAlign = TextAlign.Center,
                modifier = Modifier.widthIn(max = 320.dp).testTag(detailTag),
            )
            Spacer(Modifier.height(HoldSpace.Section))
            Column(
                Modifier.widthIn(max = 320.dp).fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(HoldSpace.Small),
                content = actions,
            )
        }
    }
}
