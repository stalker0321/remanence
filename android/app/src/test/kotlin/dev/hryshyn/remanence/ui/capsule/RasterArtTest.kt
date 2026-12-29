package dev.hryshyn.remanence.ui.capsule

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import java.io.ByteArrayOutputStream
import java.io.FileNotFoundException
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Generated city artwork: manifest, spellings, colour, the framed stamp and the way back to the drawn art. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RasterArtTest {
    @get:Rule
    val composeRule = createComposeRule()

    private val assets = ApplicationProvider.getApplicationContext<Context>().assets
    private val drawn = PostcardStampArt.parse(assets.open(PostcardStamps.ASSET).bufferedReader().use { it.readText() })
    private val art = drawn.withRaster(parseRasterManifest(MANIFEST))
    private val fonts = BackFonts(Typeface.DEFAULT_BOLD, Typeface.SANS_SERIF, Typeface.DEFAULT_BOLD)

    /** An ochre picture and a solid black mask; anything else is not there. */
    private val files: (String) -> java.io.InputStream = { path ->
        when {
            path.endsWith("stamps/paris-1.webp") || path.endsWith("stamps/new-orleans-1.webp") -> png(288, 384, OCHRE)
            path.endsWith("stamps/paris-2.webp") -> png(288, 384, SLATE)
            path.endsWith("engravings/paris.webp") -> png(600, 400, Color.BLACK)
            else -> throw FileNotFoundException(path)
        }
    }

    private fun png(width: Int, height: Int, color: Int) = ByteArrayOutputStream().also { out ->
        Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).apply { eraseColor(color) }.compress(Bitmap.CompressFormat.PNG, 100, out)
    }.toByteArray().inputStream()

    @Before
    fun clean() { RasterArt.forget() }

    @After
    fun restore() { RasterArt.source = null; RasterArt.forget(); PostcardStamps.forget() }

    private fun face(cityId: String?, place: String? = null, variant: Int = 0, from: PostcardStampArt = art) =
        from.backFace(PostcardBackStamp(cityId = cityId, place = place, dateIso = "2026-06-14", variant = variant), StampLang.EN)

    private fun prints(id: String, palette: String = "blue", bucket: Int = 288) =
        RasterArt.prints(files, art.cityById(id)!!.raster!!, art.palette(palette), bucket, fonts.serifBold)

    @Test
    fun theShippedManifestParsesAndItsFilesArePacked() {
        val shipped = parseRasterManifest(assets.open(RasterArt.MANIFEST).bufferedReader().use { it.readText() })
        assertEquals(308, shipped.size)
        fun check(path: String, hash: String) {
            val bytes = assets.open(path).use { it.readBytes() }
            assertEquals(path, hash, java.security.MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }.take(10))
        }
        for (city in shipped) {
            city.stamps.forEachIndexed { variant, hash -> check(city.stampAsset(variant), hash) }
            check(city.engravingAsset, city.engraving!!.hash)
        }
        assertEquals(630, shipped.sumOf { it.stamps.size })
        assertEquals(630, assets.list("postcard/raster/stamps")!!.size)
        assertEquals(308, assets.list("postcard/raster/engravings")!!.size)
        PostcardStamps.forget()
        assertEquals(shipped.size, PostcardStamps.art(assets).cities.count { it.raster != null })
    }

    @Test
    fun anUnknownSchemaOrAnEmptyManifestLeavesTheDrawnCitiesAlone() {
        assertTrue(parseRasterManifest("""{"version":1,"cities":[{}]}""").isEmpty())
        assertSame(drawn, drawn.withRaster(parseRasterManifest("""{"version":2,"cities":[]}""")))
    }

    @Test
    fun findsACityBySlugLabelAliasAndAnyLanguage() {
        for (query in listOf("new-orleans", "New Orleans", "neworleans", "nola", "новый орлеан"))
            assertEquals(query, "new-orleans", art.matchCity(query)?.id)
        assertEquals("paris", art.matchCity("lutetia")?.id)
        assertEquals("paris", art.matchCity("Париж")?.id)
        assertNull(art.matchCity("New"))
        assertEquals(listOf("new-orleans"), art.searchCities("orlea").map { it.id })
        assertEquals(drawn.cities.size + 1, art.cities.size)
    }

    @Test
    fun aPlaceInTheSendersOwnWordsFindsTheArtworkAndKeepsTheWords() {
        val nola = face(null, place = "Nola")
        assertEquals("new-orleans", nola.raster?.slug)
        assertEquals("Nola", nola.place)
        assertEquals("NOLA", nola.inscription)
        assertNull(face(null, place = "Nola", from = drawn).city)
        assertNull(face(null, place = "Our dacha").raster)
    }

    @Test
    fun theSealedVariantPicksTheGeneratedPrintAndACityWithoutDrawingsHasTheNeutralUnderIt() {
        // A card sealed when the city had more prints wraps round.
        assertEquals(listOf(0, 1, 0, 1), (0..3).map { face("paris", variant = it).variant })
        assertEquals(2, face("paris").count)
        assertEquals(2, art.variantCount(PostcardBackStamp(cityId = "paris")))
        assertEquals(1, art.nextVariant(PostcardBackStamp(cityId = "paris", variant = 0)))
        assertEquals(0, art.nextVariant(PostcardBackStamp(cityId = "paris", variant = 1)))
        assertEquals("COTTAGE", face("paris", variant = 1).art.motif)
        assertEquals(1, art.variantCount(PostcardBackStamp(cityId = "new-orleans")))
        assertEquals("SONSBEEK", face("arnhem", variant = 1).art.motif)
        assertEquals("NEW ORLEANS", face("new-orleans").stampTitle)
        assertEquals("USA", face("new-orleans").nation)
        assertNull(face("arnhem").raster)
    }

    /** Computed by the approved preview's own recolorImageData; the site's raster-art.test.ts holds the same table. */
    @Test
    fun recoloursAsTheApprovedPreviewDoes() {
        val wine = RasterPalette.of(art.palette("wine"))
        assertEquals(RasterPalette(rgb(80, 30, 50), rgb(184, 120, 129), rgb(234, 165, 60), rgb(245, 238, 229), recolor = true), wine)
        val from = intArrayOf(rgb(28, 53, 87), rgb(100, 138, 174), rgb(215, 152, 62), rgb(246, 243, 232), rgb(255, 255, 255), rgb(0, 0, 0),
            rgb(180, 150, 120), rgb(120, 100, 60), rgb(94, 94, 94), rgb(150, 150, 150), rgb(230, 200, 150), rgb(60, 40, 10), 0x00010203)
        val to = intArrayOf(rgb(95, 43, 62), rgb(196, 142, 148), rgb(214, 151, 55), rgb(245, 238, 229), rgb(245, 238, 229), rgb(80, 30, 50),
            rgb(213, 150, 55), rgb(199, 140, 51), rgb(109, 55, 72), rgb(202, 155, 158), rgb(227, 160, 58), rgb(93, 41, 60), 0x00010203)
        val native = from.copyOf()
        recolorPixels(native, RasterPalette.of(art.palette("blue")))
        assertArrayEquals(from, native)
        recolorPixels(from, wine)
        assertArrayEquals(to, from)
    }

    @Test
    fun printsAPerforatedStampInTheCardsInks() {
        for ((id, picture) in listOf("blue" to OCHRE, "wine" to rgb(214, 151, 55))) {
            val stamp = prints("paris", id).stamp!!
            assertEquals(288 to 384, stamp.width to stamp.height)
            val k = 288 / 600f
            fun at(x: Float, y: Float) = stamp.getPixel((x * k).toInt(), (y * k).toInt())
            assertEquals("picture", picture, at(300f, 300f))
            assertEquals("paper", RasterPalette.of(art.palette(id)).paper, at(30f, 30f))
            // Notches on all four edges, paper between them.
            for ((x, y) in listOf(600f / 13 to 1f, 600f / 13 to 798f, 1f to 800f / 17, 598f to 800f / 17)) assertEquals(0, Color.alpha(at(x, y)))
            assertEquals(255, Color.alpha(at(600f / 13 * 1.5f, 3f)))
            assertTrue("footer lettering", (70..530).any { x -> Color.luminance(at(x.toFloat(), 704f)) < 0.1f })
        }
    }

    @Test
    fun keepsAPrintPerPaletteAndSize() {
        val city = art.cityById("paris")!!.raster!!
        assertTrue(RasterArt.cached(city, art.palette("blue"), 288, plate = true).loading)
        val first = prints("paris")
        val again = RasterArt.cached(city, art.palette("blue"), 288, plate = true)
        assertFalse(again.loading)
        assertSame(first.stamp, again.stamp)
        assertSame(first.plate, again.plate)
        assertTrue(RasterArt.cached(city, art.palette("wine"), 288, plate = true).loading)
        assertTrue(RasterArt.cached(city, art.palette("blue"), 96, plate = false).loading)
        assertEquals(listOf(96, 192, 288, 576, 768), listOf(23f, 97f, 264f, 500f, 5000f).map(RasterArt::bucket))
    }

    @Test
    fun eachVariantIsItsOwnPicture() {
        fun print(variant: Int) = RasterArt.prints(files, art.cityById("paris")!!.raster!!, art.palette("blue"), 288, fonts.serifBold, variant = variant).stamp!!
        assertEquals(listOf(OCHRE, SLATE), listOf(0, 1).map { print(it).getPixel(144, 144) })
        assertSame(print(1), RasterArt.cached(art.cityById("paris")!!.raster!!, art.palette("blue"), 288, plate = false, variant = 1).stamp)
    }

    @Test
    fun longNamesNeverRunIntoThePrice() {
        val paint = Paint().apply { typeface = Typeface.DEFAULT_BOLD; textSize = 1f; isLinearText = true; isSubpixelText = true }
        assertEquals(48f, rasterFooter("KYIV", 2.6f, 1.5f).label)
        assertEquals(31f, rasterFooter("NEW ORLEANS", 7.7f, 1.5f).label)
        for ((label, price) in listOf("KAMIANETS-PODILSKYI" to "23,00", "SAN CRISTÓBAL DE LAS CASAS" to "MX$ 15.00", "X".repeat(48) to "€1,30")) {
            val widths = paint.measureText(label) to paint.measureText(price)
            val footer = rasterFooter(label, widths.first, widths.second)
            assertTrue(label, footer.label > 0f && footer.label * widths.first + footer.price * widths.second <= RASTER_FOOTER_ROOM + 0.1f)
        }
    }

    private fun card(stamp: PostcardBackStamp, from: PostcardStampArt, prints: RasterPrints = RasterPrints.NONE) =
        printPostcardBack(from, from.backFace(stamp, StampLang.EN), from.palette("blue"), fonts,
            handle = "@anna", from = "from", written = true, width = 600, ratio = 0.7f, prints = prints)

    @Test
    fun thePrintedBackWearsTheArtworkAndFallsBackToTheDrawnCity() {
        val stamp = PostcardBackStamp(cityId = "paris", dateIso = "2026-06-14")
        val missing = RasterArt.prints({ throw FileNotFoundException(it) }, art.cityById("paris")!!.raster!!, art.palette("blue"), 192, fonts.serifBold)
        assertFalse(RasterArt.cached(art.cityById("paris")!!.raster!!, art.palette("blue"), 192, plate = true).loading)
        val before = card(stamp, drawn)
        assertTrue("no artwork: the neutral print and the mark, pixel for pixel", before.sameAs(card(stamp, art, missing)))
        RasterArt.forget()
        val generated = card(stamp, art, prints("paris"))
        fun Bitmap.count(color: Int): Int { var n = 0; for (y in 0 until height) for (x in 0 until width) if (getPixel(x, y) == color) n++; return n }
        assertTrue("the picture is on the card", generated.count(OCHRE) > 2_000)
        // The solid mask, 65 x 43.3 wide on the ground line, at the plates' tone; the card prints 600 px for 82 units here.
        val px = minOf(600f / 100f, generated.height / (640f / 3.6f))
        val tinted = generated.getPixel(300, (100f * px).toInt())
        assertTrue("a quiet tone: ${Integer.toHexString(tinted)}", Color.red(tinted) in 215..240)
    }

    private val scene = CollageRenderer.Scene(
        canvasWidth = 360, canvasHeight = 640, styleId = "press", paper = 0xFF333633.toInt(), ink = 0xFFF0F0F0.toInt(),
        sound = 0xFF000000.toInt(), soundInk = 0xFFFFFFFF.toInt(), photos = emptyList(), note = null, music = null, decor = emptyList(),
    )

    @Test
    fun theLiveBackShowsTheGeneratedStampThreeByFourAndATapShowsTheNext() {
        RasterArt.source = files
        PostcardStamps.install(art)
        var taps = 0
        composeRule.setContent {
            Box(Modifier.size(300.dp, 533.dp)) {
                PostcardBack(scene, letter = null, stamp = PostcardBackStamp(cityId = "paris"), onStampTap = { taps++ })
            }
        }
        composeRule.waitUntil(10_000) { !RasterArt.cached(art.cityById("paris")!!.raster!!, art.palette("coal"), RasterArt.bucket(73.5f), plate = true).loading }
        composeRule.waitForIdle()
        val stamp = composeRule.onNodeWithTag("card_back_stamp")
        val bounds = stamp.fetchSemanticsNode().boundsInRoot
        assertEquals(4f / 3f, bounds.height / bounds.width, 0.03f)
        stamp.performClick()
        assertEquals(1, taps)
        // The next print is made before it is asked for.
        composeRule.waitUntil(10_000) { !RasterArt.cached(art.cityById("paris")!!.raster!!, art.palette("coal"), RasterArt.bucket(73.5f), plate = true, variant = 1).loading }
        composeRule.onNodeWithTag("card_back_plate_paris").assertExists()
    }

    @Test
    fun aMissingFileLeavesTheDrawnStampAndItsTaps() {
        RasterArt.source = { throw FileNotFoundException(it) }
        PostcardStamps.install(art)
        composeRule.setContent {
            Box(Modifier.size(300.dp, 533.dp)) {
                PostcardBack(scene, letter = null, stamp = PostcardBackStamp(cityId = "paris"), onStampTap = {})
            }
        }
        composeRule.waitUntil(10_000) { !RasterArt.cached(art.cityById("paris")!!.raster!!, art.palette("coal"), RasterArt.bucket(73.5f), plate = true).loading }
        composeRule.waitForIdle()
        val node = composeRule.onNodeWithTag("card_back_stamp").fetchSemanticsNode()
        assertEquals(108f / 90f, node.boundsInRoot.height / node.boundsInRoot.width, 0.03f)
        assertTrue(node.config.contains(androidx.compose.ui.semantics.SemanticsActions.OnClick))
    }

    private companion object {
        fun rgb(r: Int, g: Int, b: Int) = (0xFF shl 24) or (r shl 16) or (g shl 8) or b
        val OCHRE = rgb(215, 152, 62)
        val SLATE = rgb(100, 138, 174)
        const val MANIFEST = """{"version":2,"cities":[
            {"slug":"paris","stampLabel":"PARIS","stampPrice":"€1,99","country":"FRANCE","aliases":["Lutetia"],
             "stamps":["aaa1","aaa2"],"engraving":{"width":600,"height":400,"hash":"bbbb"}},
            {"slug":"new-orleans","stampLabel":"NEW ORLEANS","stampPrice":"68¢","country":"USA","aliases":["NOLA"],
             "names":{"en":"New Orleans","ru":"Новый Орлеан","uk":"Новий Орлеан"},"stamps":["cccc"]}]}"""
    }
}
