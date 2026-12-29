package dev.hryshyn.remanence.ui.collage

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same scenes, numbers and names as the web's `photo-mood.test.ts`. */
class PhotoMoodTest {
    private fun scene(vararg parts: IntArray): IntArray = parts.flatMap { (count, r, g, b) ->
        List(count) { (0xFF shl 24) or (r shl 16) or (g shl 8) or b }
    }.toIntArray()

    private val rave = scene(intArrayOf(70, 12, 8, 20), intArrayOf(12, 230, 20, 160), intArrayOf(10, 40, 60, 240), intArrayOf(8, 20, 220, 230))
    private val coast = scene(intArrayOf(45, 170, 210, 240), intArrayOf(30, 240, 225, 195), intArrayOf(20, 250, 248, 240), intArrayOf(5, 70, 110, 120))
    private val fog = scene(intArrayOf(60, 170, 172, 175), intArrayOf(40, 140, 143, 146))

    private fun mood(pixels: IntArray) = PhotoMood.ofPixels(pixels)!!

    private fun best(pixels: IntArray, count: Int): List<String> = StyleMood.fit(mood(pixels)).entries
        .sortedWith(compareBy({ -it.value }, { it.key })).take(count).map { it.key }

    private fun paper(style: String): Double {
        val value = StyleRegistry.style(style)!!.palette.paper.removePrefix("#").toInt(16)
        return (0.2126 * (value shr 16) + 0.7152 * ((value shr 8) and 255) + 0.0722 * (value and 255)) / 255
    }

    @Test
    fun darkNeonABrightCoastAndFogReadAsTheyLook() {
        assertTrue(mood(rave).darkness > 0.8)
        assertTrue(mood(rave).vividness > 0.8)
        assertTrue(mood(coast).darkness < 0.1)
        assertTrue(mood(fog).vividness < 0.05)
        assertTrue(mood(fog).contrast < 0.05)
        assertNull(PhotoMood.ofPixels(IntArray(0)))
        assertNull(PhotoMood.combine(emptyList()))
        val both = PhotoMood.combine(listOf(mood(rave), mood(coast)))!!
        assertEquals((mood(rave).darkness + mood(coast).darkness) / 2, both.darkness, 1e-12)
    }

    @Test
    fun darkPapersSuitDarkPhotosAndLightPapersBrightOnes() {
        assertTrue(best(rave, 20).map(::paper).average() < 0.3)
        assertTrue(best(coast, 20).map(::paper).average() > 0.75)
        // The web's golden lists: both platforms rank alike.
        assertEquals(listOf("violet-lime-trail", "petrol-pink", "violet-lime", "midnight-chrome", "burgundy-brass", "street-lamp", "pine-mint", "rain-check"), best(rave, 8))
        assertEquals(listOf("registration", "folio", "ultraviolet", "saffron-r2", "koto-rice-paper", "linen"), best(coast, 6))
        assertEquals(StyleRegistry.ids, StyleMood.fit(mood(rave)).keys)
    }

    @Test
    fun afterDarkStylesRiseForANightSetAndStayLowByDay() {
        val night = StyleRegistry.ids.filter { StyleRegistry.style(it)!!.version == PACK6_VERSION }
        // A rave, a concert in red light, a night street, black and white after dark.
        for (mood in listOf(PhotoMood(1.0, 1.0, 0.45, 0.6), PhotoMood(0.95, 0.8, 0.7, 0.6), PhotoMood(0.9, 0.6, 0.5, 0.7), PhotoMood(0.9, 0.02, 0.5, 0.9))) {
            val fit = StyleMood.fit(mood)
            assertTrue("$mood", night.minOf { fit.getValue(it) } > 0.75)
        }
        val noon = StyleMood.fit(mood(coast))
        assertTrue(night.maxOf { noon.getValue(it) } < 0.35)
        assertEquals(1.0, StyleMood.nightness(mood(rave)), 1e-12)
        assertEquals(0.0, StyleMood.nightness(mood(coast)), 0.0)
        assertTrue(StyleMood.goldenHour(PhotoMood(0.2, 0.6, 0.8, 0.5)))
        assertTrue(!StyleMood.goldenHour(PhotoMood(0.95, 0.6, 0.8, 0.5)))
    }

    @Test
    fun everyPack7LayoutHasSixToEightPalettesAndShowsTheFourThatSuitThePhotos() {
        for (grammar in 53..59) {
            val ids = StyleRegistry.ids.filter { StyleRegistry.style(it)!!.grammar == grammar }
            assertTrue("g$grammar", ids.size in 6..8)
            val fit = StyleMood.fit(mood(coast))
            val shown = StyleMood.bestPalettes(ids, mood(coast))
            assertEquals(4, shown.size)
            assertTrue("g$grammar", shown.minOf { fit.getValue(it) } >= (ids - shown.toSet()).maxOf { fit.getValue(it) })
            assertTrue("night differs from day", StyleMood.bestPalettes(ids, mood(rave)).toSet() != shown.toSet())
            assertEquals(ids.take(4), StyleMood.bestPalettes(ids, null))
        }
    }
}
