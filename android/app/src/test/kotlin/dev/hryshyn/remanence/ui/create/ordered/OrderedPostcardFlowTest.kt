package dev.hryshyn.remanence.ui.create.ordered

import dev.hryshyn.remanence.core.model.PostcardBackStamp
import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
class OrderedPostcardFlowTest {
    private val gen = PlaceholderPostcardCoverGenerator()

    @Test fun featureGateFollowsBuildType() {
        assertTrue(OrderedPostcardsFeature.isEnabledFor(debug = true, buildType = "debug"))
        assertTrue(OrderedPostcardsFeature.isEnabledFor(debug = false, buildType = "beta"))
        assertFalse(OrderedPostcardsFeature.isEnabledFor(debug = false, buildType = "release"))
        assertTrue(OrderedPostcardsFeature.enabled) // unit tests run the debug variant
    }

    @Test fun previewsAreFourDistinctVariantsPerStyle() = runTest {
        for (style in CoverArtStyle.values()) {
            val v = gen.generatePreviews("sea at dusk", style, 0)
            assertEquals(4, v.size)
            assertEquals(4, v.map { PlaceholderPostcardCoverGenerator.analyse(it.preview).second }.toSet().size)
            assertTrue(v.all { it.preview.width == 720 })
        }
        assertEquals(v(0).map { it.id }, v(0).map { it.id }) // deterministic ids
    }

    private fun v(seed: Int) = kotlinx.coroutines.runBlocking { gen.generatePreviews("x", CoverArtStyle.LINOCUT, seed) }

    @Test fun readyCatalogHasCuratedCovers() {
        val c = gen.readyCatalog()
        assertTrue(c.size in 4..6)
        assertEquals(c.size, c.map { it.id }.toSet().size)
    }

    @Test fun printMasterIsDeterministic2KAndTextured() = runTest {
        val variant = gen.generatePreviews("forest", CoverArtStyle.OIL_PASTEL, 3).first()
        val a = gen.renderPrintMaster(variant); val b = gen.renderPrintMaster(variant)
        assertEquals(2048, a.width); assertTrue(a.textureOk)
        assertEquals(a.fingerprint, b.fingerprint)
    }

    @Test fun backStampFlowsIntoPhysicalBackLine() {
        val stamp = PostcardBackStamp(place = "Roma", dateIso = "2026-06-13", variant = 1)
        assertEquals("Roma · 13.06.2026", OrderedPostmark.line(stamp))
        assertEquals("Rome · 13.06.2026", OrderedPostmark.line(PostcardBackStamp(cityId = "rome", dateIso = "2026-06-13")))
        assertNull(OrderedPostmark.line(null))
        assertEquals("Roma · 13.06.2026", OrderedPostcardState(gen, stamp).postmark)
    }

    @Test fun journeyReachesDoneWithChosenCoverAndAddress() = runTest {
        val s = OrderedPostcardState(gen, PostcardBackStamp(place = "Kyiv", dateIso = "2026-12-01"))
        s.prompt = "lake"; s.generate()
        assertEquals(4, s.variants.size); assertTrue(s.sheetOpen)
        s.choose(s.variants[1]); assertEquals(OrderedStage.ADDRESS, s.stage); assertFalse(s.sheetOpen)
        s.address = PostalAddress("A", "B 1", "Kyiv", "01001", "UA"); assertTrue(s.address.isComplete)
        s.submit()
        assertEquals(OrderedStage.DONE, s.stage); assertNotNull(s.result); assertEquals("Kyiv · 01.12.2026", s.postmark)
    }
}
