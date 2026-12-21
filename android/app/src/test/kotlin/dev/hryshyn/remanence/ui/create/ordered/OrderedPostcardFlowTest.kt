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

    private fun labBilling(): dev.hryshyn.remanence.billing.LocalLabPostcardBilling {
        val ctx = androidx.test.core.app.ApplicationProvider.getApplicationContext<android.content.Context>()
        val prefs = ctx.getSharedPreferences(dev.hryshyn.remanence.billing.LocalLabPostcardBilling.PREFS_NAME, android.content.Context.MODE_PRIVATE)
        prefs.edit().clear().commit()
        return dev.hryshyn.remanence.billing.LocalLabPostcardBilling(prefs)
    }

    @Test fun journeyReachesDoneWithChosenCoverAndAddress() = runTest {
        val billing = labBilling().apply { setPrintedBalance(1) }
        val s = OrderedPostcardState(gen, PostcardBackStamp(place = "Kyiv", dateIso = "2026-12-01"))
        assertFalse(s.sheetOpen); assertFalse(s.active)
        s.openSheet(); assertTrue(s.sheetOpen)
        s.prompt = "lake"; s.generate()
        assertEquals(4, s.variants.size); assertTrue(s.sheetOpen); assertNull(s.picked)
        s.picked = s.variants[1]; s.choose()
        assertTrue(s.active); assertFalse(s.sheetOpen); assertEquals(OrderedStage.PREVIEW, s.stage); assertEquals(s.variants[1], s.chosen)
        s.stage = OrderedStage.ADDRESS
        s.address = PostalAddress("A", "B 1", "Kyiv", "01001", "UA"); assertTrue(s.address.isComplete)
        s.stage = OrderedStage.REVIEW
        s.submit(billing)
        assertEquals(OrderedStage.DONE, s.stage); assertNotNull(s.result); assertEquals("Kyiv · 01.12.2026", s.postmark)
        assertTrue(s.receipt!!.paidFromBalance)
        assertEquals(0, billing.state.value.printedBalance)
        assertEquals(3, billing.state.value.ownCardTrialRemaining) // own-card trial untouched
    }

    @Test fun orderWorksWithTrialExhaustedAndZeroBalance() = runTest {
        val billing = labBilling().apply { setOwnCardTrial(0) }
        val s = OrderedPostcardState(gen, null)
        s.choose(gen.readyCatalog().first())
        s.address = PostalAddress("A", "B 1", "Kyiv", "01001", "UA")
        s.submit(billing)
        assertEquals(OrderedStage.DONE, s.stage)
        assertFalse(s.receipt!!.paidFromBalance)
        assertEquals(0, billing.state.value.printedBalance)
        assertEquals(0, billing.state.value.ownCardTrialRemaining)
    }

    @Test fun backWalksTheStagesAndLeavesTheFlowFromPreview() {
        val s = OrderedPostcardState(gen, null)
        s.choose(gen.readyCatalog()[2])
        s.stage = OrderedStage.REVIEW
        assertTrue(s.back()); assertEquals(OrderedStage.ADDRESS, s.stage)
        assertTrue(s.back()); assertEquals(OrderedStage.PREVIEW, s.stage)
        assertFalse(s.back()); assertFalse(s.active)
        assertNotNull(s.chosen) // the intro keeps showing the chosen cover
    }

    @Test fun readyCatalogLeadsWithTheOwnCollageWhenThereArePhotos() {
        val photo = android.graphics.Bitmap.createBitmap(300, 200, android.graphics.Bitmap.Config.ARGB_8888).apply { eraseColor(android.graphics.Color.RED) }
        val s = OrderedPostcardState(gen, null, ownPhotos = { listOf(photo, photo, photo) })
        val own = s.catalog.first()
        assertTrue(own.id.startsWith(PlaceholderPostcardCoverGenerator.OWN_COLLAGE_ID))
        assertEquals(gen.readyCatalog().size + 1, s.catalog.size)
        assertEquals(PlaceholderPostcardCoverGenerator.PREVIEW_W, own.preview.width)
        assertEquals(gen.readyCatalog().size, OrderedPostcardState(gen, null).catalog.size)
        val master = kotlinx.coroutines.runBlocking { gen.renderPrintMaster(own) }
        assertEquals(2048, master.width)
    }
}
