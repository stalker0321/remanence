package dev.hryshyn.remanence.ui.capsule

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Typeface
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The back printed for the opening's full turns: the real card, in the proportions of the recipient's own. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PostcardBackPrintTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val art = PostcardStamps.art(context.assets)

    private fun print(ratio: Float, name: String, stamp: PostcardBackStamp? = ROME, written: Boolean = true): Bitmap {
        val fonts = BackFonts(Typeface.DEFAULT_BOLD, Typeface.SANS_SERIF, Typeface.DEFAULT_BOLD)
        val bitmap = printPostcardBack(art, art.backFace(stamp, StampLang.EN), art.palette("blue"), fonts,
            handle = "@mykola".takeIf { written }, from = "from", written = written, width = 600, ratio = ratio)
        File("build/back-print").apply { mkdirs() }.resolve("$name.png").outputStream()
            .use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        return bitmap
    }

    /** Pixels in the given shares of the card that are clearly not paper. */
    private fun Bitmap.inked(x: ClosedFloatingPointRange<Float>, y: ClosedFloatingPointRange<Float>): Int {
        var count = 0
        for (py in (y.start * height).toInt() until (y.endInclusive * height).toInt())
            for (px in (x.start * width).toInt() until (x.endInclusive * width).toInt())
                if ((getPixel(px, py) shr 8 and 255) < 200) count++
        return count
    }

    @Test
    fun keepsTheCardsProportionsAndPutsTheStampTopRight() {
        for ((ratio, name) in listOf(9f / 16f to "tall", 0.7f to "postcard", 1.48f to "wide")) {
            val back = print(ratio, name)
            assertEquals(600, back.width)
            assertEquals(600 / ratio, back.height.toFloat(), 1f)
            assertEquals("the stock", art.stock, back.getPixel(4, 4))
            val stamp = back.inked(0.6f..0.95f, 0.04f..0.4f)
            assertTrue("$name: a stamp at the top right ($stamp)", stamp > 1_500)
            assertTrue("$name: not mirrored", stamp > 2 * back.inked(0.05f..0.4f, 0.6f..0.96f))
        }
    }

    @Test
    fun rulesFourLinesAndWritesNothingWhenThereIsALetter() {
        val blank = print(0.7f, "letter", written = false)
        // Near both ends of the lines, clear of the plate in the middle.
        val ends = listOf(blank.width * 13 / 100, blank.width * 87 / 100)
        val rules = (blank.height / 2 until blank.height * 86 / 100).filter { y ->
            ends.all { x -> (blank.getPixel(x, y) shr 8 and 255) < 236 }
        }
        assertEquals("four separate rules: $rules", BACK_LINES, rules.zipWithNext().count { (a, b) -> b - a > 2 } + 1)
        assertTrue(print(0.7f, "written").inked(0.08f..0.6f, 0.5f..0.75f) > blank.inked(0.08f..0.6f, 0.5f..0.75f) + 200)
    }

    @Test
    fun aCardWithoutAPlaceStillHasItsNeutralStamp() {
        assertTrue(print(0.7f, "neutral", stamp = null).inked(0.6f..0.95f, 0.04f..0.4f) > 1_000)
    }

    private companion object {
        val ROME = PostcardBackStamp(cityId = "rome", dateIso = "2026-06-13", variant = 0)
    }
}
