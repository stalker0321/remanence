package dev.hryshyn.remanence.ui.create.ordered

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.sp
import dev.hryshyn.remanence.R
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/*
 * The remanence postage stamp (web `stampArt.tsx`, the same numbers): a
 * perforated paper with one ink and the logo. LogoStamp is the small one for
 * the counter, with its own teeth rather than a shrunken big one; BigStamp is
 * the engraved one in the booklet and behind a postcard.
 */

internal val StampPaper = Color(0xFFFDFBF4)
internal val StampInk = Color(0xFF535E94)
private val StampPaleInk = Color(0xFFB4B8CF)
private val StampLine = Color(0xFFDCD9EE)
private val StampGold = Color(0xFFF0BD74)

internal val StampSerif = FontFamily(
    Font(R.font.nimbus_roman_regular, FontWeight.Normal),
    Font(R.font.nimbus_roman_bold, FontWeight.Bold),
    Font(R.font.nimbus_roman_italic, FontWeight.Normal, FontStyle.Italic),
)
private val StampSans = FontFamily(Font(R.font.hold_sans))

/** Perforated edge: round bites of radius [r] between [nx] x [ny] teeth. */
internal fun perforation(w: Float, h: Float, nx: Int, ny: Int, r: Float): String = buildString {
    val px = w / nx
    val py = h / ny
    fun bite(x: Float, y: Float) = append("A$r $r 0 0 0 $x $y")
    append("M0 0")
    for (i in 1 until nx) { append("H${px * i - r}"); bite(px * i + r, 0f) }
    append("H$w")
    for (i in 1 until ny) { append("V${py * i - r}"); bite(w, py * i + r) }
    append("V$h")
    for (i in nx - 1 downTo 1) { append("H${px * i + r}"); bite(px * i - r, h) }
    append("H0")
    for (i in ny - 1 downTo 1) { append("V${py * i + r}"); bite(0f, py * i - r) }
    append("Z")
}

private fun path(data: String): Path = PathParser().parsePathString(data).toPath()

private val SmallEdge by lazy { path(perforation(24f, 32f, 5, 7, 1.25f)) }
private val BigEdge by lazy { path(perforation(90f, 120f, 12, 16, 2.35f)) }

/** The logo's own paths (res/drawable/remainder_foreground.xml). */
private val Logo by lazy {
    path("M15,14H35V47C35,57 39,61 49,61H65V81H46C25,81 15,70 15,50V14ZM47,14H67C76,14 82,20 82,29V48H63V36C63,33 61,31 58,31H47V14Z")
}

private val Rosette by lazy {
    Path().apply {
        for (i in 0 until 6) {
            for (t in 0 until 150) {
                val a = t / 150.0 * 2 * PI
                val q = 23 + 5.5 * sin(9 * a + i * 2 * PI / 6)
                val x = (45 + q * cos(a)).toFloat()
                val y = (49 + q * sin(a)).toFloat()
                if (t == 0) moveTo(x, y) else lineTo(x, y)
            }
            close()
        }
    }
}

private fun DrawScope.logo(cx: Float, cy: Float, width: Float) = withTransform({
    translate(cx - width / 2, cy - width / 2)
    scale(width / 67f, width / 67f, Offset.Zero)
    translate(-15f, -14f)
}) { drawPath(Logo, StampPaper) }

/** One small stamp with the logo; [muted] is the counter at 0. Give it a width or a height; it keeps 3:4. */
@Composable
internal fun LogoStamp(modifier: Modifier = Modifier, muted: Boolean = false) {
    Canvas(modifier.aspectRatio(3f / 4f)) {
        scale(size.width / 24f, size.height / 32f, Offset.Zero) {
            if (!muted) translate(0f, .9f) { drawPath(SmallEdge, Color(0x2624273D)) }
            drawPath(SmallEdge, StampPaper)
            drawPath(SmallEdge, Color(0x30333951), style = Stroke(.5f))
            drawRect(if (muted) StampPaleInk else StampInk, Offset(3.2f, 3.2f), Size(17.6f, 25.6f))
            logo(12f, 16f, 11f)
        }
    }
}

/** An empty place in the booklet. */
@Composable
internal fun StampSlot(modifier: Modifier = Modifier) {
    Canvas(modifier.aspectRatio(3f / 4f)) {
        scale(size.width / 24f, size.height / 32f, Offset.Zero) {
            drawRect(Color(0xFFA5A08F), Offset(.8f, .8f), Size(22.4f, 30.4f),
                style = Stroke(1f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(2.6f, 2f))))
        }
    }
}

/** The engraved stamp. [word] is the small word by the numeral; [reply] prints "for a reply" on a gifted one. */
@Composable
internal fun BigStamp(word: String, modifier: Modifier = Modifier, reply: String? = null) {
    val measurer = rememberTextMeasurer(16)
    // The words are part of the drawing: they follow its size, never the reader's font scale.
    val unit = remember { Density(1f, 1f) }
    Canvas(modifier.aspectRatio(3f / 4f)) {
        val k = size.width / 90f
        scale(k, size.height / 120f, Offset.Zero) {
            translate(0f, 2.2f) { drawPath(BigEdge, Color(0x3024273D)) }
            drawPath(BigEdge, StampPaper)
            drawRect(StampInk, Offset(6.5f, 6.5f), Size(77f, 107f))
            drawRect(StampLine.copy(alpha = .75f), Offset(8.7f, 8.7f), Size(72.6f, 102.6f), style = Stroke(.55f))
            drawPath(Rosette, StampLine.copy(alpha = .72f), style = Stroke(.42f))
            drawCircle(StampInk, 17f, Offset(45f, 49f))
            drawCircle(StampLine, 17f, Offset(45f, 49f), style = Stroke(.6f))
            logo(45f, 49f, 18f)
            drawLine(StampLine.copy(alpha = .75f), Offset(12f, 91.5f), Offset(78f, 91.5f), .5f)
        }
        fun words(text: String, x: Float, baseline: Float, px: Float, align: Float, color: Color, style: TextStyle) =
            stampWords(measurer, unit, k, text, x, baseline, px, align, color, style)
        words("remanence", 45f, 16.8f, 6.4f, .5f, StampPaper, TextStyle(fontFamily = StampSans))
        if (reply != null) words(reply, 45f, 87.5f, if (reply.length > 9) 12f else 14f, .5f, StampGold,
            TextStyle(fontFamily = StampSerif, fontStyle = FontStyle.Italic))
        words("1", 12.5f, 107.6f, 19f, 0f, StampPaper, TextStyle(fontFamily = StampSerif, fontWeight = FontWeight.Bold))
        words(word, 77.5f, 106.3f, 11.3f, 1f, StampPaper, TextStyle(fontFamily = StampSerif, fontStyle = FontStyle.Italic))
    }
}

private fun DrawScope.stampWords(
    measurer: TextMeasurer, unit: Density, k: Float, text: String,
    x: Float, baseline: Float, px: Float, align: Float, color: Color, style: TextStyle,
) {
    val laid = measurer.measure(text, style.copy(fontSize = (px * k).sp, color = color), softWrap = false, density = unit)
    drawText(laid, topLeft = Offset(x * k - laid.size.width * align, baseline * k - laid.firstBaseline))
}
