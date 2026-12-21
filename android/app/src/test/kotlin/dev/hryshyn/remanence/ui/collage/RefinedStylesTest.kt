package dev.hryshyn.remanence.ui.collage

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The refined old styles: new ids beside readable originals, offered in place of the ones they replace. */
class RefinedStylesTest {

    private fun style(id: String): StyleRegistry.Style = requireNotNull(StyleRegistry.style(id)) { id }

    private val refined = StyleRegistry.ids.map(::style).filter { it.version == REFINED_VERSION }

    @Test
    fun refinementsAreNewIdsOnTheirOriginalsGrammar() {
        assertEquals(
            REFINED_REPLACES.values.toSet() + setOf("saffron-r2", "tidal-light"),
            refined.map { it.id }.toSet(),
        )
        for ((old, next) in REFINED_REPLACES) {
            val original = style(old)
            assertNotEquals(REFINED_VERSION, original.version)
            assertEquals(next, original.grammar, style(next).grammar)
        }
        assertEquals(26, style("saffron-r2").grammar)
        assertEquals(26, style("tidal-light").grammar)
    }

    @Test
    fun sendersGetTheRefinementsAndKeepTheOriginalsTheReviewKept() {
        assertTrue(REFINED_STYLES_OFFERED)
        assertTrue(refined.all { it.offeredToSenders })
        assertTrue(REFINED_REPLACES.keys.none { style(it).offeredToSenders })
        for (id in listOf("saffron", "blue-hour", "press", "poster", "signal", "plum", "construction", "pool",
            "telemetry", "studio", "apricot", "glacier", "ember", "proof", "ochre", "darkroom")) {
            assertTrue(id, style(id).offeredToSenders)
        }
        val g26 = AllFamilyV4Adapter.stylesForGrammar(26).map { it.id }
        assertTrue(g26.containsAll(listOf("saffron", "saffron-r2", "blue-hour", "tidal-light")))
        val g27 = AllFamilyV4Adapter.stylesForGrammar(27).map { it.id }
        assertTrue("nocturne-r2" in g27 && "porcelain" in g27)
        assertFalse("nocturne" in g27)
    }

    @Test
    fun verbatimRecordsDigestAsTheHandoffPublished() {
        val published = mapOf(
            "tracing-paper" to "dd05495a664a829ff653d02a240e554a58fb1998de9a50d6de7f8b6687522974",
            "correspondence-r2" to "37c26d31ab83bab77bc9f826ebe22a9165f269b14d6d3db2a7b6c7f669290db8",
            "brass-r2" to "4eee5a74ace9bf19548c1480a3e21985c81445a552ff567bfa1e5989b778ca8e",
            "amaranth-ink" to "efea2e93e3471c6f57f99df8b402d213de9cfebb02d13114df459791d8e43552",
            "rose-stock-r2" to "3400b5f131a2da9dd88bcd3c2b70fc8c5c369215e0f868b2191480f3d4e4c94a",
            "saffron-r2" to "84ab179151dda0d57c1236e44561b784ca5a7c715f7938c95cf3d29716b7de7e",
            "tidal-light" to "f7b8dc9373f69b7b9dfe1de748890d8f3bf23204ac08e0953b93ff9baebc9646",
        )
        for ((id, hex) in published) {
            assertEquals(id, hex, requireNotNull(StyleRegistry.digest(id)).joinToString("") { "%02x".format(it) })
        }
    }

    @Test
    fun theReviewsKeepsAreKept() {
        val lacquer = style("lacquer")
        val lacquerR2 = style("lacquer-r2")
        assertEquals(lacquer.palette.ink, lacquerR2.wordmark?.ink)
        assertEquals(lacquer.brand, lacquerR2.brand)
        assertEquals(lacquer.tracking, lacquerR2.tracking, 0.0)
        assertNotEquals(lacquer.palette.ink, lacquerR2.palette.ink)

        val aubergine = style("aubergine")
        val aubergineR2 = style("aubergine-r2")
        val sameButBand = { s: StyleRegistry.Style ->
            s.copy(id = "", version = "", palette = s.palette.copy(sound = "", soundInk = ""))
        }
        assertEquals(sameButBand(aubergine), sameButBand(aubergineR2))
        assertNotEquals(aubergine.palette.sound, aubergineR2.palette.sound)

        assertEquals(style("ultraviolet").sender, style("ultraviolet-r2").sender)

        val registration = style("registration")
        val registrationR2 = style("registration-r2")
        assertEquals(registration.brand, registrationR2.brand)
        assertEquals(registration.tracking, registrationR2.tracking, 0.0)
        assertNull(registrationR2.wordmark)
    }
}
