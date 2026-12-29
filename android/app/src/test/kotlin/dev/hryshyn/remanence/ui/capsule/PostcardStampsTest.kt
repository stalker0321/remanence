package dev.hryshyn.remanence.ui.capsule

import androidx.compose.ui.graphics.vector.PathParser
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import dev.hryshyn.remanence.ui.collage.CardArt
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.collage.StyleRegistry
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
        assertEquals(art.cities.map { it.id }, loaded.cities.map { it.id }.take(art.cities.size))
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
        // Twelve are still drawn, each with its landmark plate: open line work on the 200 x 140 plate.
        val drawn = art.cities.filter { it.stamps.isNotEmpty() }
        assertEquals(12, drawn.size)
        art.cities.forEach { assertEquals(it.id, it.stamps.isEmpty(), it.engraving == null) }
        drawn.forEach { city ->
            assertNotNull(city.id, city.engraving)
            val plate = city.engraving!!
            assertEquals(city.id, 200f, plate.width)
            assertEquals(city.id, 140f, plate.height)
            assertTrue(city.id, plate.layers.size > 3 && plate.layers.all { it.fill == null })
        }
        assertEquals(listOf("LAKE", "COTTAGE", "SAIL", "RIVER"), art.neutral.map { it.motif })
        drawn.forEach { city ->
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
        val arnhem = art.backFace(PostcardBackStamp(cityId = "arnhem", dateIso = "2026-06-13"), StampLang.RU)
        assertNotNull(arnhem.engraving)
        assertEquals("Арнем", arnhem.place)
        assertEquals("ARNHEM", arnhem.inscription)
        assertEquals("NEDERLAND", arnhem.nation)
        assertEquals("Арнем · 13.06.2026", arnhem.placeLine)
        assertEquals("EUSEBIUSKERK", arnhem.art.motif)
        // Bemmel is not curated: the sender's words, neutral prints, V4 mark with no text of its own.
        val bemmel = art.backFace(PostcardBackStamp(place = "Bemmel", dateIso = "2026-12-12", variant = 2), StampLang.EN)
        assertNull(bemmel.city)
        assertNull(bemmel.engraving)
        assertEquals("BEMMEL", bemmel.inscription)
        assertEquals("", bemmel.nation)
        assertEquals("SAIL", bemmel.art.motif)
        assertEquals("Bemmel · 12.12.2026", bemmel.placeLine)
        assertEquals("REMANENCE", bemmel.stampTitle)
        // No place at all falls back to the mark.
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
        var stamp: PostcardBackStamp? = PostcardBackStamp(cityId = "arnhem")
        val motifs = (0 until 4).map {
            art.backFace(stamp, StampLang.EN).art.motif.also { stamp = stamp!!.copy(variant = art.nextVariant(stamp)) }
        }
        assertEquals(listOf("EUSEBIUSKERK", "SONSBEEK", "TROLLEYBUS", "EUSEBIUSKERK"), motifs)
        assertEquals(4, art.variantCount(null))
        assertEquals(3, art.variantCount(PostcardBackStamp(cityId = "moscow")))
    }

    @Test
    fun nightStylesInkTheBackInTheirOwnTones() {
        fun luminance(color: Int): Double = listOf(16, 8, 0).map { ((color shr it) and 255) / 255.0 }
            .map { if (it <= 0.03928) it / 12.92 else Math.pow((it + 0.055) / 1.055, 2.4) }.let { (r, g, b) -> 0.2126 * r + 0.7152 * g + 0.0722 * b }
        fun contrast(ink: Int) = (luminance(art.stock) + 0.05) / (luminance(ink) + 0.05)
        val night = StyleRegistry.ids.mapNotNull(StyleRegistry::style).filter { it.back != null }
        assertEquals(10, night.size)
        for (style in night) {
            val tones = style.back!!
            val scene = CollageRenderer.Scene(
                canvasWidth = 360, canvasHeight = 640, styleId = style.id, grammarId = "g${style.grammar}", paper = 0, ink = 0, sound = 0, soundInk = 0,
                photos = emptyList(), note = null, music = null, artwork = null, art = CardArt.sceneArt(CardArt(), style),
            )
            val palette = art.palette(scene)
            assertEquals(style.id, parseHex(tones.ink), palette.ink)
            assertEquals(style.id, parseHex(tones.accent), palette.accent)
            assertEquals(style.id, art.palette(tones.base).roles - setOf("ink", "accent"), palette.roles - setOf("ink", "accent"))
            assertTrue(style.id, contrast(palette.ink) >= 7 && contrast(palette.accent) >= 4.5)
            // The generated stamps are repainted too, also where the base is their own blue.
            assertTrue(style.id, RasterPalette.of(palette).recolor)
        }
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
        assertEquals("@mila", PostcardStamps.senderHandle("From mila"))
        assertEquals("@anna.k_2", PostcardStamps.senderHandle("From anna.k_2"))
        assertEquals("@anna", PostcardStamps.senderHandle("From @anna"))
        assertNull(PostcardStamps.senderHandle("From "))
    }

    @Test
    fun senderHandlePrefersAnAtHandleOverTheLinesFirstWord() {
        assertEquals("@anna", PostcardStamps.senderHandle("От @anna"))
        assertEquals("@anna", PostcardStamps.senderHandle("from @anna"))
        assertEquals("@anna", PostcardStamps.senderHandle("Від\u00A0@anna"))
        assertEquals("@anna", PostcardStamps.senderHandle("@anna"))
        // No @: the sealed "From " line, as before.
        assertEquals("@anna", PostcardStamps.senderHandle("From anna"))
        // An @ inside a word is not a handle.
        assertEquals("@anna", PostcardStamps.senderHandle("From anna@example"))
    }

    @Test
    fun cachedArtIsTheInstalledRegistryWithoutReadingTheAsset() {
        PostcardStamps.install(art)
        assertSame(art, PostcardStamps.cachedArt())
        val assets = ApplicationProvider.getApplicationContext<android.content.Context>().assets
        assertSame(art, PostcardStamps.art(assets))
    }

    // Nimbus Roman Bold and Nimbus Sans advances (em) for the characters the registry prints.
    private val serifBoldEm: Map<Char, Float> = metrics(
        " $,-.0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZhkrstz¢£¥ÁÈÉËÍÓÖØÜčĪİŁłŃ€",
        "0.250,0.500,0.250,0.333,0.250,0.500,0.500,0.500,0.500,0.500,0.500,0.500,0.500,0.500,0.500,0.722," +
            "0.667,0.722,0.722,0.667,0.611,0.778,0.778,0.389,0.500,0.778,0.667,0.944,0.722,0.778,0.611,0.778," +
            "0.722,0.556,0.667,0.722,0.722,1.000,0.722,0.722,0.667,0.556,0.556,0.444,0.389,0.333,0.444,0.500," +
            "0.500,0.500,0.722,0.667,0.667,0.667,0.389,0.778,0.778,0.778,0.722,0.444,0.389,0.389,0.667,0.278," +
            "0.722,0.500",
    )
    private val sansEm: Map<Char, Float> = metrics(
        " ABCDEFGHIJKLMNOPQRSTUVXYZÁÉËÍÑÖÜČİЇ",
        "0.278,0.667,0.667,0.722,0.722,0.667,0.611,0.778,0.722,0.278,0.500,0.667,0.556,0.833,0.722,0.778," +
            "0.667,0.778,0.722,0.667,0.611,0.722,0.667,0.667,0.667,0.611,0.667,0.667,0.667,0.278,0.722,0.778," +
            "0.722,0.722,0.278,0.278",
    )

    private fun metrics(chars: String, widths: String): Map<Char, Float> {
        val values = widths.split(',').map { it.toFloat() }
        assertEquals(chars.length, values.size)
        return chars.toList().zip(values).toMap()
    }

    /** A line's real advance: glyphs at [size] plus [tracking] per character (unknown glyphs at 0.6 em). */
    private fun realWidth(em: Map<Char, Float>, text: String, size: Float, tracking: Float) =
        text.sumOf { ((em[it] ?: 0.6f) * size + tracking).toDouble() }.toFloat()

    @Test
    fun longCountryNamesShrinkInsideThePostmarksInnerRing() {
        for (nation in listOf("UNITED KINGDOM", "MAGYARORSZÁG", "DEUTSCHLAND", "PRATHET THAI", "ÖSTERREICH")) {
            val line = nationSize(nation)
            assertTrue("$nation estimate ${line.estimatedWidth()}", line.estimatedWidth() <= NATION_MAX_WIDTH + 1e-3f)
            assertTrue("$nation shrinks", line.size < 7.3f && line.tracking < 1f)
            assertTrue("$nation drawn ${realWidth(sansEm, nation, line.size, line.tracking)}",
                realWidth(sansEm, nation, line.size, line.tracking) <= NATION_MAX_WIDTH)
        }
        // Short and middling names keep the designed sizes.
        assertEquals(Inscription("ITALIA", 8.6f, 1.75f), nationSize("ITALIA"))
        assertEquals(Inscription("PORTUGAL", 7.3f, 1f), nationSize("PORTUGAL"))
        // Every country in the registry fits.
        for (city in art.cities) {
            val line = nationSize(city.nation)
            assertTrue("${city.nation} ${line.estimatedWidth()}", line.estimatedWidth() <= NATION_MAX_WIDTH + 1e-3f)
        }
    }

    @Test
    fun stampTitleAndValueNeverMeetInTheFooter() {
        val room = STAMP_FOOTER_SPAN - STAMP_FOOTER_GAP
        fun drawn(title: String, value: String): Float {
            val footer = stampFooter(
                title, value,
                titleWidth = { size, tracking -> realWidth(serifBoldEm, title, size, tracking) },
                valueWidth = { size -> realWidth(serifBoldEm, value, size, 0f) },
            )
            return realWidth(serifBoldEm, title, footer.titleSize, footer.titleTracking) +
                realWidth(serifBoldEm, value, footer.valueSize, 0f)
        }
        for ((title, value) in listOf("ZÜRICH" to "Fr. 1.20", "WARSZAWA" to "4,90 zł", "KAMIANETS-PODILSKYI" to "23,00")) {
            assertTrue("$title $value ${drawn(title, value)}", drawn(title, value) <= room + 1e-3f)
        }
        for (city in art.cities) {
            assertTrue("${city.latin} ${city.value}", drawn(city.latin, city.value) <= room + 1e-3f)
        }
        // A footer that fits is left as designed.
        assertEquals(StampFooter(9.5f, 0.6f, STAMP_VALUE_SIZE), stampFooter("ROMA", "€1,30"))
        // The estimate alone also keeps them apart for a short city and a long price.
        val zurich = stampFooter("ZÜRICH", "Fr. 1.20")
        assertTrue(zurich.titleSize < 9.5f)
        assertTrue(
            estimatedWidth("ZÜRICH", zurich.titleSize, zurich.titleTracking, STAMP_TITLE_EM) +
                estimatedWidth("Fr. 1.20", zurich.valueSize, 0f, STAMP_VALUE_EM) <= room + 1e-3f,
        )
        // The title gives way first, to its floor, then the value.
        val kamianets = stampFooter(
            "KAMIANETS-PODILSKYI", "23,00",
            titleWidth = { size, tracking -> realWidth(serifBoldEm, "KAMIANETS-PODILSKYI", size, tracking) },
            valueWidth = { size -> realWidth(serifBoldEm, "23,00", size, 0f) },
        )
        assertEquals(3.6f, kamianets.titleSize)
        assertTrue(kamianets.valueSize < STAMP_VALUE_SIZE)
    }
}
