package dev.hryshyn.remanence.create

import dev.hryshyn.remanence.capture.OpeningQuad
import dev.hryshyn.remanence.capture.ProcessedStill
import dev.hryshyn.remanence.core.model.FrozenMatcherS3FingerprintCodec
import dev.hryshyn.remanence.core.recognition.CardQuadGeometry
import dev.hryshyn.remanence.core.recognition.PointD
import dev.hryshyn.remanence.core.recognition.QualityReason
import dev.hryshyn.remanence.test.PhotographedCard
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** A scan describes the card or nothing, and hands its own corners to the opening. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class FrozenMatcherS3RecipientCaptureTest {
    /** A 105x148 mm card pitched 40 degrees away, about 2.6 card heights from the phone. */
    private val tilted = listOf(PointD(290.0, 427.0), PointD(610.0, 427.0), PointD(681.0, 850.0), PointD(219.0, 850.0))

    @Before fun natives() = PhotographedCard.loadOpenCv()

    private fun recipient(localizer: Boolean = true) = FrozenMatcherS3StillProcessor(
        FrozenMatcherS3StillProcessor.Role.RECIPIENT,
        modelBytes = { if (localizer) ByteArray(1) else null },
        captureOpeningPostcard = true,
        openLocalizer = { PhotographedCard.TintLocalizer() },
    )

    private fun reasons(result: ProcessedStill) = (result as ProcessedStill.Rejected).reasons

    @Test fun aTableWithoutACardIsNeverDescribed() {
        val table = PhotographedCard.jpeg(PhotographedCard.bitmap(quad = null))
        assertEquals(setOf(QualityReason.CROP_UNCERTAIN), reasons(recipient().use { it.process(table) }))
    }

    @Test fun withoutTheLocalizerTheWholeFrameIsNeverDescribed() {
        val card = PhotographedCard.jpeg(PhotographedCard.bitmap())
        assertEquals(setOf(QualityReason.CROP_UNCERTAIN), reasons(recipient(localizer = false).use { it.process(card) }))
    }

    @Test fun aTiltedPostcardIsStillLiftedFromItsOwnCorners() {
        assertFalse("the old limit refused it", OpeningQuad.aspect(tilted) in OpeningQuad.MIN_ASPECT..OpeningQuad.MAX_ASPECT)
        val still = recipient().use { it.process(PhotographedCard.jpeg(PhotographedCard.bitmap(tilted))) } as ProcessedStill.Accepted
        val postcard = assertNotNull(still.openingPostcard).let { still.openingPostcard!! }
        val shift = CardQuadGeometry.largestShift(tilted, postcard.quad)
        assertTrue("corners within the 1.5% inset and mask rounding: $shift", shift < 15)
        assertEquals("its real proportions", 105.0 / 148, postcard.uprightAspect, 0.06)
        still.serializedBytes.fill(0)
    }

    @Test fun aLiveFrameIsDescribedLikeADeliveredStill() {
        val photo = PhotographedCard.bitmap()
        val pixels = PhotographedCard.argb(photo)
        val before = pixels.copyOf()
        recipient().use { processor ->
            val live = processor.processFrame(pixels, photo.width, photo.height) as ProcessedStill.Accepted
            val again = processor.processFrame(pixels, photo.width, photo.height) as ProcessedStill.Accepted
            assertArrayEquals(live.serializedBytes, again.serializedBytes)
            val still = processor.process(PhotographedCard.jpeg(photo)) as ProcessedStill.Accepted
            val a = FrozenMatcherS3FingerprintCodec.parse(live.serializedBytes)
            val b = FrozenMatcherS3FingerprintCodec.parse(still.serializedBytes)
            assertTrue(kotlin.math.abs(a.canonicalWidthPx - b.canonicalWidthPx) <= 4)
            assertTrue(kotlin.math.abs(a.canonicalHeightPx - b.canonicalHeightPx) <= 4)
            assertNotNull(live.openingPostcard)
        }
        assertArrayEquals("the caller keeps and wipes its frame", before, pixels)
    }
}
