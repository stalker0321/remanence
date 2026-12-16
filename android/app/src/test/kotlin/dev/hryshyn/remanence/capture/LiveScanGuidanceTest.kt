package dev.hryshyn.remanence.capture

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveScanGuidanceTest {

    private val thresholds = LiveScanThresholds.fromGates(
        minCardAreaRatio = 0.35,
        minLaplacianVariance = 80.0,
        maxGlareRegionFraction = 0.12,
    )

    private fun signals(area: Double? = 0.6, blur: Double = 200.0, glare: Double = 0.0) =
        LiveScanFrameSignals(area, blur, glare)

    @Test fun framedSharpPostcardIsReady() =
        assertEquals(LiveScanGuidance.READY, classifyLiveScanFrame(signals(), thresholds))

    @Test fun noQuadrilateralIsSearching() =
        assertEquals(LiveScanGuidance.SEARCHING, classifyLiveScanFrame(signals(area = null), thresholds))

    @Test fun smallAreaIsTooFar() =
        assertEquals(LiveScanGuidance.TOO_FAR, classifyLiveScanFrame(signals(area = 0.2), thresholds))

    @Test fun lowSharpnessIsHoldSteady() =
        assertEquals(LiveScanGuidance.HOLD_STEADY, classifyLiveScanFrame(signals(blur = 10.0), thresholds))

    @Test fun liveBlurFloorIsHalfTheCaptureGate() {
        // 50 is below the capture gate (80) but not clear motion blur live.
        assertEquals(LiveScanGuidance.READY, classifyLiveScanFrame(signals(blur = 50.0), thresholds))
    }

    @Test fun glareBeatsEverythingElse() {
        assertEquals(
            LiveScanGuidance.GLARE,
            classifyLiveScanFrame(signals(area = 0.2, blur = 10.0, glare = 0.3), thresholds),
        )
        assertEquals(
            LiveScanGuidance.GLARE,
            classifyLiveScanFrame(signals(area = null, glare = 0.3), thresholds),
        )
    }

    @Test fun blurBeatsTooFar() =
        assertEquals(
            LiveScanGuidance.HOLD_STEADY,
            classifyLiveScanFrame(signals(area = 0.2, blur = 10.0), thresholds),
        )

    @Test fun nonFiniteAreaIsTreatedAsNothingFound() =
        assertEquals(
            LiveScanGuidance.SEARCHING,
            classifyLiveScanFrame(signals(area = Double.NaN), thresholds),
        )

    @Test fun startsOnTheDefaultLine() =
        assertEquals(LiveScanGuidance.SEARCHING, LiveScanGuidanceStabilizer().shown)

    @Test fun newValueNeedsHalfASecondOfStability() {
        val s = LiveScanGuidanceStabilizer(500)
        assertEquals(LiveScanGuidance.SEARCHING, s.offer(LiveScanGuidance.READY, 0))
        assertEquals(LiveScanGuidance.SEARCHING, s.offer(LiveScanGuidance.READY, 499))
        assertEquals(LiveScanGuidance.READY, s.offer(LiveScanGuidance.READY, 500))
    }

    @Test fun frameToFrameFlickerNeverChangesTheLine() {
        val s = LiveScanGuidanceStabilizer(500)
        s.offer(LiveScanGuidance.READY, 0)
        s.offer(LiveScanGuidance.READY, 600)
        assertEquals(LiveScanGuidance.READY, s.shown)
        var t = 700L
        repeat(40) { i ->
            val raw = if (i % 2 == 0) LiveScanGuidance.GLARE else LiveScanGuidance.TOO_FAR
            assertEquals(LiveScanGuidance.READY, s.offer(raw, t))
            t += 285
        }
    }

    @Test fun aMissedFrameDoesNotRestartTheClock() {
        // The detector loses the card for one frame: the card is still the majority.
        val s = LiveScanGuidanceStabilizer(400)
        s.offer(LiveScanGuidance.READY, 0)
        s.offer(LiveScanGuidance.SEARCHING, 285)
        assertEquals(LiveScanGuidance.READY, s.offer(LiveScanGuidance.READY, 570))
    }

    @Test fun aCardFoundOnEveryOtherFrameHoldsReady() {
        val s = LiveScanGuidanceStabilizer(400)
        var t = 0L
        repeat(20) { i -> s.offer(if (i % 2 == 0) LiveScanGuidance.READY else LiveScanGuidance.SEARCHING, t); t += 300 }
        assertEquals(LiveScanGuidance.READY, s.shown)
    }

    @Test fun mostlyMissedFramesFallBackToSearching() {
        val s = LiveScanGuidanceStabilizer(400)
        s.offer(LiveScanGuidance.READY, 0)
        s.offer(LiveScanGuidance.READY, 500)
        assertEquals(LiveScanGuidance.READY, s.shown)
        var t = 500L
        repeat(4) { t += 285; s.offer(LiveScanGuidance.SEARCHING, t) }
        assertEquals(LiveScanGuidance.SEARCHING, s.offer(LiveScanGuidance.SEARCHING, t + 285))
    }

    @Test fun changingCandidateRestartsTheClock() {
        val s = LiveScanGuidanceStabilizer(500)
        s.offer(LiveScanGuidance.GLARE, 0)
        s.offer(LiveScanGuidance.HOLD_STEADY, 400)
        assertEquals(LiveScanGuidance.SEARCHING, s.offer(LiveScanGuidance.HOLD_STEADY, 800))
        assertEquals(LiveScanGuidance.HOLD_STEADY, s.offer(LiveScanGuidance.HOLD_STEADY, 900))
    }

    @Test fun resetReturnsToTheDefaultAndForgetsTheCandidate() {
        val s = LiveScanGuidanceStabilizer(500)
        s.offer(LiveScanGuidance.READY, 0)
        s.offer(LiveScanGuidance.READY, 500)
        s.reset()
        assertEquals(LiveScanGuidance.SEARCHING, s.shown)
        // The old candidate clock is gone: a fresh reading starts from zero.
        assertEquals(LiveScanGuidance.SEARCHING, s.offer(LiveScanGuidance.READY, 600))
        assertEquals(LiveScanGuidance.READY, s.offer(LiveScanGuidance.READY, 1100))
    }

    @Test fun throttleAdmitsAboutThreeToFourFramesPerSecond() {
        val t = LiveScanThrottle(285)
        assertTrue(t.tryAcquire(1_000))
        assertFalse(t.tryAcquire(1_100))
        assertFalse(t.tryAcquire(1_284))
        assertTrue(t.tryAcquire(1_285))
    }
}
