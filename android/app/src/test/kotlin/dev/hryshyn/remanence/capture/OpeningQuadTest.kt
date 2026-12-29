package dev.hryshyn.remanence.capture

import dev.hryshyn.remanence.core.recognition.PointD
import dev.hryshyn.remanence.core.recognition.QuadCandidate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class OpeningQuadTest {
    private fun rect(l: Double, t: Double, r: Double, b: Double) =
        listOf(PointD(l, t), PointD(r, t), PointD(r, b), PointD(l, b))

    private fun candidate(corners: List<PointD>, area: Double = 0.2, rect: Double = 0.97, edge: Double? = 1.0) =
        QuadCandidate(corners, area, rect, edge)

    @Test fun strictCropIsUsedAsIs() {
        val card = rect(100.0, 100.0, 400.0, 310.0)
        assertEquals(card, OpeningQuad.select(candidate(card), usedGuideFallback = false, lineCandidates = null, frameWidth = 800, frameHeight = 600))
    }

    @Test fun guideFallbackRecoversASmallButClearPostcard() {
        val guide = rect(0.0, 0.0, 800.0, 600.0)
        val small = rect(300.0, 200.0, 440.0, 300.0) // 1.4 aspect
        assertEquals(small, OpeningQuad.select(candidate(guide), true, listOf(candidate(small, area = 0.09)), 800, 600))
    }

    @Test fun nonPostcardProportionsOrWeakEdgesAreRefused() {
        val guide = rect(0.0, 0.0, 800.0, 600.0)
        val half = rect(300.0, 200.0, 370.0, 300.0)
        val square = rect(300.0, 200.0, 400.0, 300.0)
        assertNull(OpeningQuad.select(candidate(guide), true, listOf(candidate(square)), 800, 600))
        assertNull(OpeningQuad.select(candidate(guide), true, listOf(candidate(half, edge = 0.80)), 800, 600))
        assertNull(OpeningQuad.select(candidate(guide), true, listOf(candidate(half, edge = null)), 800, 600))
        assertNull(OpeningQuad.select(candidate(guide), true, null, 800, 600))
    }

    @Test fun cornersAreOrderedTopLeftClockwise() {
        val shuffled = listOf(PointD(400.0, 310.0), PointD(100.0, 100.0), PointD(100.0, 310.0), PointD(400.0, 100.0))
        assertEquals(rect(100.0, 100.0, 400.0, 310.0), OpeningQuad.order(shuffled))
    }

    @Test fun aTiltedPostcardIsAcceptedByItsRealProportions() {
        // An A6 card pitched 40 degrees: its photographed sides say 1.10, the card itself is 1.41.
        val tilted = listOf(PointD(290.0, 427.0), PointD(610.0, 427.0), PointD(681.0, 850.0), PointD(219.0, 850.0))
        org.junit.Assert.assertFalse(OpeningQuad.aspect(tilted) in OpeningQuad.MIN_ASPECT..OpeningQuad.MAX_ASPECT)
        assertEquals(105.0 / 148, OpeningQuad.postcardAspect(tilted, 900, 1200)!!, 0.03)
        assertEquals(1.4, OpeningQuad.postcardAspect(rect(100.0, 200.0, 800.0, 700.0), 900, 1200)!!, 1e-6)
        assertNull("a square is no postcard", OpeningQuad.postcardAspect(rect(200.0, 300.0, 700.0, 800.0), 900, 1200))
        assertNull("neither is a strip", OpeningQuad.postcardAspect(rect(100.0, 500.0, 800.0, 700.0), 900, 1200))
    }
}
