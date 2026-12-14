package dev.hryshyn.remanence.ui.capsule

import androidx.compose.ui.graphics.vector.PathParser
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/**
 * The bundled `assets/postcard/stamp_art.json`: it loads through the app's
 * assets and from the source tree alike, every drawing parses, and the rules
 * match the site's `postcard-back-stamp.test.ts` (curated cities, their
 * engravings, the neutral prints and the V4 Remanence mark for every other place).
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class PostcardStampsTest {

    private val art: PostcardStampArt by lazy {
        val file = generateSequence(File("").absoluteFile) { it.parentFile }.flatMap { base ->
            sequenceOf(File(base, "src/main/assets"), File(base, "app/src/main/assets"), File(base, "android/app/src/main/assets"))
        }.map { File(it, PostcardStamps.ASSET) }.first { it.exists() }
        PostcardStampArt.parse(file.readText())
    }

    @Test
    fun assetLoadsOnceThroughTheAppAssets() {
        val assets = ApplicationProvider.getApplicationContext<android.content.Context>().assets
        val loaded = PostcardStamps.art(assets)
        assertSame(loaded, PostcardStamps.art(assets))
        assertEquals(art.cities.map { it.id }, loaded.cities.map { it.id })
    }

    @Test
    fun registryHoldsTheCuratedCitiesAndNeutralPrints() {
        assertEquals(0xFFFAFAF8.toInt(), art.stock)
        assertEquals(0xFF2B3044.toInt(), art.text)
        assertEquals(
            listOf(
                "rome", "nijmegen", "kyoto", "paris", "amsterdam", "kyiv", "tokyo", "lisbon",
                // The first European issue.
                "london", "barcelona", "venice", "florence", "milan", "naples", "prague", "vienna",
                "berlin", "budapest", "athens", "santorini", "istanbul", "krakow", "lviv", "stockholm",
                // The second sheet (Amsterdam above is redrawn on it).
                "rotterdam", "the-hague", "hamburg", "dnipro", "moscow",
            ),
            art.cities.map { it.id }.take(29),
        )
        // Then the world sheets (world-NN.mjs), ten cities each, every id once.
        assertEquals(100, art.cities.size - 29)
        assertEquals(art.cities.size, art.cities.map { it.id }.toSet().size)
        // Every curated city has its landmark plate: open line work on the 200 x 140 plate.
        art.cities.forEach { city ->
            assertNotNull(city.id, city.engraving)
            val plate = city.engraving!!
            assertEquals(city.id, 200f, plate.width)
            assertEquals(city.id, 140f, plate.height)
            assertTrue(city.id, plate.layers.size > 3 && plate.layers.all { it.fill == null })
        }
        assertEquals(listOf("LAKE", "COTTAGE", "SAIL", "RIVER"), art.neutral.map { it.motif })
        art.cities.forEach { city ->
            assertEquals(3, city.stamps.size)
            city.stamps.forEach { assertEquals(StampLang.entries.toSet(), it.names.keys) }
        }
        assertEquals(setOf("blue", "coal", "wine", "ochre", "sage"), art.palettes.keys)
    }

    @Test
    fun everyDrawingIsValidPathData() {
        val paths = buildList {
            add(art.frame.edge); add(art.frame.screen); add(art.postmark.waves)
            art.mark.layers.forEach { add(it.d) }
            art.neutral.flatMap { it.layers }.forEach { add(it.d) }
            art.cities.forEach { city ->
                city.engraving?.layers?.forEach { add(it.d) }
                city.stamps.flatMap { it.layers }.forEach { add(it.d) }
            }
        }
        paths.forEach { assertTrue(it, PathParser().parsePathString(it).toNodes().isNotEmpty()) }
        // Every role a drawing names exists in every palette.
        val roles = (art.neutral + art.cities.flatMap { it.stamps }).flatMap { it.layers }
            .flatMap { listOfNotNull(it.fill, it.stroke) }.filterNot { it.startsWith("#") }.toSet()
        art.palettes.values.forEach { palette -> roles.forEach { assertNotNull(it, palette.inkOf(it)) } }
    }

    @Test
    fun curatedCitiesEngraveAndEveryOtherPlaceGetsTheRemanenceMark() {
        val rome = art.backFace(PostcardBackStamp(cityId = "rome", dateIso = "2026-06-13"), StampLang.RU)
        assertNotNull(rome.engraving)
        assertEquals("Рим", rome.place)
        assertEquals("ROMA", rome.inscription)
        assertEquals("ITALIA", rome.nation)
        assertEquals("Рим · 13.06.2026", rome.placeLine)
        assertEquals("COLOSSEO", rome.art.motif)
        // Bemmel is not curated: the sender's words, neutral prints, V4 mark with no text of its own.
        val bemmel = art.backFace(PostcardBackStamp(place = "Bemmel", dateIso = "2026-12-12", variant = 2), StampLang.EN)
        assertNull(bemmel.city)
        assertNull(bemmel.engraving)
        assertEquals("BEMMEL", bemmel.inscription)
        assertEquals("", bemmel.nation)
        assertEquals("SAIL", bemmel.art.motif)
        assertEquals("Bemmel · 12.12.2026", bemmel.placeLine)
        assertEquals("REMANENCE", bemmel.stampTitle)
        // Every curated city engraves (Paris, Moscow); no place at all falls back to the mark.
        assertNotNull(art.backFace(PostcardBackStamp(cityId = "paris"), StampLang.EN).engraving)
        assertNotNull(art.backFace(PostcardBackStamp(cityId = "moscow"), StampLang.EN).engraving)
        val none = art.backFace(null, StampLang.UK)
        assertNull(none.engraving)
        assertNull(none.placeLine)
        assertEquals("REMANENCE", none.inscription)
        // A slug from a newer registry still names its place.
        assertEquals("Las Palmas", art.backFace(PostcardBackStamp(cityId = "las-palmas"), StampLang.EN).place)
    }

    @Test
    fun spellingsFindCitiesAndTapsCycleTheirPrints() {
        assertEquals("rome", art.matchCity(" Roma ")?.id)
        assertEquals("kyiv", art.matchCity("Київ")?.id)
        assertEquals("kyoto", art.matchCity("КИОТО")?.id)
        assertNull(art.matchCity("Bemmel"))
        assertEquals("lviv", art.matchCity("Львов")?.id)
        assertEquals("vienna", art.matchCity("Wien")?.id)
        assertEquals("athens", art.matchCity("Αθήνα")?.id)
        listOf("Dnipro", "Dnepr", "Днипро", "Днепр", "Дніпро", "Dnipropetrovsk").forEach { assertEquals(it, "dnipro", art.matchCity(it)?.id) }
        listOf("Den Haag", "The Hague", "Гаага", "'s-Gravenhage").forEach { assertEquals(it, "the-hague", art.matchCity(it)?.id) }
        listOf("Москва", "Moscow", "Moskva").forEach { assertEquals(it, "moscow", art.matchCity(it)?.id) }
        assertEquals("Гаага", art.backFace(PostcardBackStamp(cityId = "the-hague"), StampLang.RU).place)
        // Every spelling finds its own city, never an earlier one that shares it.
        art.cities.forEach { city ->
            (listOf(city.id, city.latin) + city.aliases + city.names.values).forEach { key ->
                assertEquals(key, city.id, art.matchCity(key)?.id)
            }
        }
        assertEquals(listOf("kyoto", "kyiv"), art.searchCities("ky").take(2).map { it.id })
        var stamp: PostcardBackStamp? = PostcardBackStamp(cityId = "kyoto")
        val motifs = (0 until 4).map {
            art.backFace(stamp, StampLang.EN).art.motif.also { stamp = stamp!!.copy(variant = art.nextVariant(stamp)) }
        }
        assertEquals(listOf("INARI", "YASAKA", "KINKAKU-JI", "INARI"), motifs)
        assertEquals(4, art.variantCount(null))
        assertEquals(3, art.variantCount(PostcardBackStamp(cityId = "rome")))
    }

    @Test
    fun frontStyleChoosesTheInkPalette() {
        val argb = { rgb: Int -> (0xff shl 24) or rgb }
        assertEquals("coal", PostcardStamps.paletteFor(listOf(argb(0xffffff), argb(0x111111))))
        assertEquals("blue", PostcardStamps.paletteFor(listOf(argb(0xf4f1ea), argb(0x305d99))))
        assertEquals("wine", PostcardStamps.paletteFor(listOf(argb(0x842d47))))
        assertEquals("ochre", PostcardStamps.paletteFor(listOf(argb(0xdc8a2c))))
        assertEquals("sage", PostcardStamps.paletteFor(listOf(argb(0x3d6a4e))))
        // Transparent paints never vote.
        assertEquals("coal", PostcardStamps.paletteFor(listOf(0x10ff0000)))
    }

    @Test
    fun postmarkAndStampTextShrinkToFit() {
        assertEquals(12f, inscriptionSize("ROMA").size)
        val long = inscriptionSize("A VERY LONG OWN PLACE NAME INDEED")
        assertTrue(long.text.endsWith("…"))
        assertEquals(22, long.text.length)
        assertEquals(9.5f, stampTitleSize("ROMA"))
        assertEquals(6.8f, stampTitleSize("REMANENCE"))
        assertEquals(5.8f, stampTitleSize("MONTPELLIER"))
        assertEquals(3.8f, stampTitleSize("PALMA DE MALLORCA"))
        assertEquals(3.6f, stampTitleSize("KAMIANETS-PODILSKYI"))
    }

    @Test
    fun senderHandleReadsTheSealedLineWithoutAnAt() {
        // GeneratorExpression.senderMarkText seals "From " + handleNormalized, which has no @.
        assertEquals("@vodkolyan", PostcardStamps.senderHandle("From vodkolyan"))
        assertEquals("@anna.k_2", PostcardStamps.senderHandle("From anna.k_2"))
        assertEquals("@anna", PostcardStamps.senderHandle("From @anna"))
        assertNull(PostcardStamps.senderHandle("From "))
    }
}
