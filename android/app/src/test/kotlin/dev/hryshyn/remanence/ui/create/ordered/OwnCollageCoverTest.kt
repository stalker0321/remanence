package dev.hryshyn.remanence.ui.create.ordered

import android.graphics.Bitmap
import android.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.font.createFontFamilyResolver
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.test.core.app.ApplicationProvider
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.collage.CollageTextMeasurer
import dev.hryshyn.remanence.ui.collage.FontRegistry
import dev.hryshyn.remanence.ui.collage.StyleRegistry
import dev.hryshyn.remanence.ui.collage.renderCollageBitmap
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The "your collage" cover is the real collage paint pass, fitted on a 3:2 front, with the photo three-up as fallback. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
class OwnCollageCoverTest {
    private val gen = PlaceholderPostcardCoverGenerator()
    private val ids = listOf("p0", "p1", "p2")
    private val colors = listOf(Color.RED, Color.GREEN, Color.BLUE)
    private val paper = 0xFFF2F3B0.toInt()

    private fun measurer() = CollageTextMeasurer(
        TextMeasurer(createFontFamilyResolver(ApplicationProvider.getApplicationContext()), Density(1f, 1f), LayoutDirection.Ltr, 8),
    )

    private fun solid(color: Int, size: Int): ImageBitmap =
        Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888).apply { eraseColor(color) }.asImageBitmap()

    private fun images(size: Int = 1000) = ids.zip(colors).associate { (id, c) -> id to solid(c, size) }

    private fun rect(x: Int, y: Int, w: Int, h: Int) = CollageRenderer.RectI(x, y, w, h)

    private fun scene() = CollageRenderer.Scene(
        canvasWidth = 360, canvasHeight = 640, styleId = "press",
        paper = paper, ink = 0xFF191B19.toInt(), sound = 0xFF191B19.toInt(), soundInk = paper,
        photos = ids.mapIndexed { i, id -> CollageRenderer.ScenePhoto(id, rect(i * 120, 0, 120, 213), rect(0, 0, 4, 4)) },
        note = null, music = null,
    )

    /** A real sealed V3 expression: three photos in a row, no note or music. */
    private fun expression() = GeneratorExpression.ResolvedExpression(
        canvasVersion = 1, grammarId = "g-hold", grammarVersion = 3, branchId = "b-rows",
        input = GeneratorExpression.GeneratorInput(
            ownerId = "owner-1", epoch = 7L,
            photos = ids.mapIndexed { i, id ->
                GeneratorExpression.PhotoRef(contentId = id, ordinal = i, widthPx = 1000, heightPx = 1000,
                    contentHash = ('a' + i).toString().repeat(64))
            },
            note = null, music = null,
        ),
        placements = ids.mapIndexed { i, id ->
            GeneratorExpression.Placement(id, i * 120, 0, 120, 213, GeneratorExpression.CropWindow(0, 0, 10000, 10000), null, null)
        },
        noteTreatment = "regular-region", diagnostics = emptyList(),
        fontVersion = FontRegistry.VERSION, paletteVersion = CollageRenderer.PALETTE_REGISTRY_VERSION,
        expressionContractVersion = GeneratorExpression.EXPRESSION_CONTRACT_V3, noteRegion = null,
        style = GeneratorExpression.StyleBinding("press", "style-study-1", StyleRegistry.digest("press") ?: ByteArray(32)),
        noteType = GeneratorExpression.TextType("StudySans", 16, 400, false, 18), musicRegion = null,
    )

    @Test fun offscreenRenderPaintsTheSceneLikeTheCanvas() {
        val bmp = renderCollageBitmap(scene(), images(size = 4), measurer(), 360, 640)!!.asAndroidBitmap()
        assertEquals(360, bmp.width); assertEquals(640, bmp.height)
        assertEquals(Color.RED, bmp.getPixel(60, 106))
        assertEquals(Color.GREEN, bmp.getPixel(180, 106))
        assertEquals(Color.BLUE, bmp.getPixel(300, 106))
        assertEquals(paper, bmp.getPixel(180, 500)) // the collage's paper below the photos
    }

    @Test fun offscreenRenderFailsClosedLikeTheCanvas() {
        assertNull(renderCollageBitmap(scene(), images(size = 4) - "p2", measurer(), 360, 640)) // missing photo
        assertNull(renderCollageBitmap(scene(), images(size = 2), measurer(), 360, 640)) // bitmap smaller than its crop
        assertNull(renderCollageBitmap(scene(), images(size = 4), measurer(), 0, 640))
    }

    @Test fun fitOnFrontKeepsTheWholeCollageCentredOnItsPaper() {
        val collage = Bitmap.createBitmap(360, 640, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.RED) }
        val front = OwnCollageCover.fitOnFront(collage, paper, 2048, 1366)
        assertEquals(2048, front.width); assertEquals(1366, front.height)
        // Whole height used, so nothing is cropped: top and bottom rows are collage, sides are paper.
        assertEquals(Color.RED, front.getPixel(1024, 2)); assertEquals(Color.RED, front.getPixel(1024, 1363))
        assertEquals(paper, front.getPixel(10, 683)); assertEquals(paper, front.getPixel(2037, 683))
    }

    @Test fun renderDrawsTheChosenExpressionAtPrintSize() {
        val front = OwnCollageCover.render(expression(), null, null, images(), measurer())
        assertNotNull(front)
        front!!
        assertEquals(PlaceholderPostcardCoverGenerator.PRINT_W, front.width)
        assertEquals(PlaceholderPostcardCoverGenerator.PRINT_H, front.height)
        // The collage spans the full height in the middle; the three photos read left to right.
        val scale = 1366f / 640f
        val left = (2048 - 360 * scale) / 2f
        listOf(60, 180, 300).zip(colors).forEach { (x, c) ->
            assertEquals(c, front.getPixel((left + x * scale).toInt(), (106 * scale).toInt()))
        }
        assertEquals(front.getPixel(5, 683), front.getPixel(2042, 683)) // both margins are the same paper
        assertEquals(255, Color.alpha(front.getPixel(5, 683)))
    }

    @Test fun renderFallsBackToNullWhenTheCollageCannotBeDrawn() {
        assertNull(OwnCollageCover.render(expression(), null, null, emptyMap(), measurer()))
        assertNull(OwnCollageCover.render(expression(), null, null, images() - "p1", measurer()))
        val stale = expression().copy(expressionContractVersion = 1)
        assertNull(OwnCollageCover.render(stale, null, null, images(), measurer()))
    }

    @Test fun realVariantPreviewsAt720AndPrintsItsOwnFront() {
        val front = OwnCollageCover.fitOnFront(Bitmap.createBitmap(360, 640, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.RED) },
            paper, PlaceholderPostcardCoverGenerator.PRINT_W, PlaceholderPostcardCoverGenerator.PRINT_H)
        val v = OwnCollageCover.variant(front, "abc")
        assertTrue(OwnCollageCover.isOwn(v)); assertTrue(OwnCollageCover.isReal(v))
        assertEquals(720, v.preview.width); assertEquals(480, v.preview.height)
        val master = runBlocking { gen.renderPrintMaster(v) }
        assertSame(front, master.bitmap) // no upscale of the 720px preview
        assertTrue(master.textureOk)
    }

    @Test fun realRenderReplacesTheFallbackTileAndFollowsAPickOrChoice() {
        val photo = Bitmap.createBitmap(300, 200, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.RED) }
        val s = OrderedPostcardState(gen, null, ownPhotos = { listOf(photo, photo, photo) })
        val fallback = s.catalog.first()
        assertTrue(OwnCollageCover.isOwn(fallback)); assertFalse(OwnCollageCover.isReal(fallback))
        s.choose(fallback)
        val front = OwnCollageCover.fitOnFront(photo, paper, 2048, 1366)
        val real = OwnCollageCover.variant(front, "k1")
        s.offerOwnCollage(real, "k1")
        assertSame(real, s.catalog.first())
        assertEquals(gen.readyCatalog().size + 1, s.catalog.size)
        assertSame(real, s.chosen) // the preview and review show the real collage
        assertEquals("k1", s.ownCollageKey)
    }

    @Test fun realRenderLeavesAnotherChosenCoverAlone() {
        val s = OrderedPostcardState(gen, null)
        val readyCover = s.catalog.first()
        s.choose(readyCover)
        s.openSheet(); s.picked = readyCover
        val front = OwnCollageCover.fitOnFront(Bitmap.createBitmap(10, 10, Bitmap.Config.ARGB_8888), paper, 2048, 1366)
        s.offerOwnCollage(OwnCollageCover.variant(front, "k"), "k")
        assertSame(readyCover, s.chosen); assertSame(readyCover, s.picked)
        assertTrue(OwnCollageCover.isReal(s.catalog.first())) // and the tile appears even without photos
    }
}
