package dev.hryshyn.remanence.core.recognition

import kotlin.math.cos
import kotlin.math.sin
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The live outline and the two-answers rule; the site's `live-scan.test.ts` holds the same cases. */
class CardQuadTrackerTest {
    private val width = 960
    private val height = 1280

    private fun rect(left: Double, top: Double, w: Double, h: Double) =
        listOf(PointD(left, top), PointD(left + w, top), PointD(left + w, top + h), PointD(left, top + h))

    private val card = rect(230.0, 285.0, 500.0, 710.0)

    private fun moved(quad: List<PointD>, dx: Double) = quad.map { PointD(it.x + dx, it.y) }

    /** A flat [w] x [h] card turned about both axes, seen by a phone camera. */
    private fun photographed(w: Double, h: Double, pitch: Double, yaw: Double): List<PointD> {
        val f = 0.78 * height
        val a = Math.toRadians(pitch)
        val b = Math.toRadians(yaw)
        fun see(x: Double, y: Double): PointD {
            val x1 = x * cos(b)
            val z1 = -x * sin(b)
            val y2 = y * cos(a) - z1 * sin(a)
            val z2 = y * sin(a) + z1 * cos(a)
            return PointD(width / 2 + f * x1 / (3 + z2), height / 2 + f * y2 / (3 + z2))
        }
        return listOf(see(-w / 2, -h / 2), see(w / 2, -h / 2), see(w / 2, h / 2), see(-w / 2, h / 2))
    }

    @Test
    fun aTiltedCardKeepsItsRealProportions() {
        for ((pitch, yaw) in listOf(0.0 to 0.0, 25.0 to 0.0, 35.0 to 10.0, 40.0 to -20.0, -30.0 to 25.0)) {
            val aspect = CardQuadGeometry.trueAspect(photographed(1.05, 1.48, pitch, yaw), width.toDouble(), height.toDouble())
            assertEquals(1.05 / 1.48, aspect, 0.005, "tilt $pitch/$yaw")
            assertTrue(CardQuadGeometry.isPostcardAspect(aspect))
        }
        assertFalse(CardQuadGeometry.isPostcardAspect(1.0))
        assertFalse(CardQuadGeometry.isPostcardAspect(3.0))
        assertFalse(CardQuadGeometry.isPostcardAspect(Double.NaN))
    }

    @Test
    fun cornersKeepTheirPlacesWhenTheNumberingTurns() {
        assertEquals(card, CardQuadGeometry.alignTo(card, listOf(card[1], card[2], card[3], card[0])))
    }

    @Test
    fun locksOnTheSecondFrameAndIsSteadyOnlyAfterLyingStill() {
        val tracker = CardQuadTracker()
        assertFalse(assertNotNull(tracker.update(card, width, height, 0)).locked)
        val second = assertNotNull(tracker.update(card, width, height, 200))
        assertTrue(second.locked && !second.steady)
        assertTrue(assertNotNull(tracker.update(card, width, height, CardQuadTracker.STEADY_MILLIS)).steady)
    }

    @Test
    fun noiseIsAveragedAndAMissedFrameBridged() {
        val tracker = CardQuadTracker()
        tracker.update(card, width, height, 0)
        val x = assertNotNull(tracker.update(moved(card, 8.0), width, height, 100)).quad[0].x
        assertTrue(x > card[0].x && x < card[0].x + 8)
        val missed = assertNotNull(tracker.update(null, width, height, 200))
        assertTrue(missed.locked && !missed.steady)
        assertNotNull(tracker.update(null, width, height, 300))
        assertNull(tracker.update(null, width, height, 400))
    }

    @Test
    fun anotherCardStartsOverAndAMovingOneIsNeverSteady() {
        val tracker = CardQuadTracker()
        tracker.update(card, width, height, 0)
        tracker.update(card, width, height, 300)
        assertFalse(assertNotNull(tracker.update(moved(card, 260.0), width, height, 600)).locked)
        for (i in 1..7) assertFalse(assertNotNull(tracker.update(moved(card, i * 60.0), width, height, 600L + i * 300)).steady)
    }

    @Test
    fun aCardCutOffOrFarAwayIsNotRead() {
        for (quad in listOf(rect(0.0, 285.0, 500.0, 710.0), rect(400.0, 560.0, 150.0, 210.0))) {
            val tracker = CardQuadTracker()
            tracker.update(quad, width, height, 0)
            val later = assertNotNull(tracker.update(quad, width, height, 1000))
            assertTrue(later.locked && !later.steady)
        }
    }

    @Test
    fun onlyTheSameAnswerTwiceInARowPassesAndOnlyOnce() {
        val gate = ConsecutiveMatchGate()
        assertFalse(gate.offer("a", 0))
        assertFalse(gate.offer("a", ConsecutiveMatchGate.MIN_APART_MILLIS - 1), "two pictures of one instant")
        assertTrue(gate.offer("a", ConsecutiveMatchGate.MIN_APART_MILLIS))
        assertFalse(gate.offer("a", 1000))
        gate.reset()
        val answers = listOf("a", "b", "a", null, "a", "b", "b")
        assertEquals(
            listOf(false, false, false, false, false, false, true),
            answers.mapIndexed { i, answer -> gate.offer(answer, i * 1000L) },
        )
    }
}
