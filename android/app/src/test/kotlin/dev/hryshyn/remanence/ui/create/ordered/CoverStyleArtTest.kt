package dev.hryshyn.remanence.ui.create.ordered

import android.content.Context
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.unit.IntSize
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The style previews: the shipped asset reads whole, and every style of the generator has its own drawing. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35])
class CoverStyleArtTest {
    private val art = CoverStyleArt.load(ApplicationProvider.getApplicationContext<Context>().assets)

    @Test fun everyStyleHasAFaceAndADrawing() {
        assertEquals(CoverArtStyle.entries.toList(), CoverStyleFace.entries.map { it.style })
        assertEquals(art.styles.keys, CoverStyleFace.entries.map { it.art }.toSet())
        art.styles.values.forEach { layers -> assertTrue(layers.isNotEmpty() && layers.all { it.fill != null || it.stroke != null }) }
    }

    @Test fun eachDrawingFillsItsPictureAndDiffersFromTheOthers() {
        val size = IntSize(252, 174) // the row's picture at 3x, a little off 3:2
        val prints = CoverStyleFace.entries.map { face ->
            val picture = art.render(face, size).asAndroidBitmap()
            assertEquals(size.width, picture.width); assertEquals(size.height, picture.height)
            val colors = (0 until 24).flatMap { y -> (0 until 24).map { x -> picture.getPixel(x * 251 / 23, y * 173 / 23) } }
            assertTrue("${face.name}: painted edge to edge", colors.all { android.graphics.Color.alpha(it) == 255 })
            assertTrue("${face.name}: a picture, not a flat", colors.toSet().size > 4)
            colors
        }
        assertEquals(prints.size, prints.toSet().size)
    }
}
