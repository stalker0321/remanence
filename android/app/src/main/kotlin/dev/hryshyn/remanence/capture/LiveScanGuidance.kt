package dev.hryshyn.remanence.capture

/**
 * One quiet line of live viewfinder guidance. Exactly one is shown at a
 * time; the screen maps each to its localized copy.
 */
enum class LiveScanGuidance {
    /** Nothing credible in frame yet: ask for the whole postcard. */
    SEARCHING,
    TOO_FAR,
    HOLD_STEADY,
    GLARE,
    /** The postcard sits well in frame: calm confirmation. */
    READY,
}

/**
 * Raw per-frame measurements from the existing recognition signals
 * (`CaptureQualityMeter` + `PostcardContourDetector`), on a downscaled
 * analysis frame. [detectedAreaRatio] is null when no postcard-shaped
 * quadrilateral was found.
 */
data class LiveScanFrameSignals(
    val detectedAreaRatio: Double?,
    val laplacianVariance: Double,
    val largestGlareFraction: Double,
)

/** Thresholds for the live hint; derived from the recognition profile gates. */
data class LiveScanThresholds(
    val minAreaRatio: Double,
    val minLaplacianVariance: Double,
    val maxGlareFraction: Double,
) {
    companion object {
        /**
         * The live frame is a small downscale, so the blur floor is deliberately
         * half the capture gate: the line only asks for a pause on clear motion
         * blur, never on ordinary softness the real capture would accept.
         */
        const val LIVE_BLUR_FACTOR = 0.5

        fun fromGates(
            minCardAreaRatio: Double,
            minLaplacianVariance: Double,
            maxGlareRegionFraction: Double,
        ) = LiveScanThresholds(
            minAreaRatio = minCardAreaRatio,
            minLaplacianVariance = minLaplacianVariance * LIVE_BLUR_FACTOR,
            maxGlareFraction = maxGlareRegionFraction,
        )
    }
}

/**
 * Pure per-frame classification. Priority (most actionable first):
 * glare, blur/motion, too far, then ready; with no postcard-shaped region
 * the line stays on the default "frame the whole postcard".
 */
fun classifyLiveScanFrame(
    signals: LiveScanFrameSignals,
    thresholds: LiveScanThresholds,
): LiveScanGuidance {
    val area = signals.detectedAreaRatio?.takeIf { it.isFinite() }
    return when {
        signals.largestGlareFraction > thresholds.maxGlareFraction -> LiveScanGuidance.GLARE
        area != null && signals.laplacianVariance < thresholds.minLaplacianVariance ->
            LiveScanGuidance.HOLD_STEADY
        area == null -> LiveScanGuidance.SEARCHING
        area < thresholds.minAreaRatio -> LiveScanGuidance.TOO_FAR
        else -> LiveScanGuidance.READY
    }
}

/**
 * Debounces raw per-frame guidance so the visible line never flickers: a new
 * raw value must hold for [holdMillis] before it replaces the shown one. A
 * raw value that flips back resets the candidate clock. Not thread safe;
 * drive from one thread (main).
 */
class LiveScanGuidanceStabilizer(
    private val holdMillis: Long = DEFAULT_HOLD_MILLIS,
) {
    var shown: LiveScanGuidance = LiveScanGuidance.SEARCHING
        private set

    private var candidate: LiveScanGuidance? = null
    private var candidateSince = 0L

    /** Feeds one raw reading at [nowMillis]; returns the line to show. */
    fun offer(raw: LiveScanGuidance, nowMillis: Long): LiveScanGuidance {
        if (raw == shown) {
            candidate = null
            return shown
        }
        if (candidate != raw) {
            candidate = raw
            candidateSince = nowMillis
            return shown
        }
        if (nowMillis - candidateSince >= holdMillis) {
            shown = raw
            candidate = null
        }
        return shown
    }

    /** Back to the default line, e.g. when the camera rebinds. */
    fun reset() {
        shown = LiveScanGuidance.SEARCHING
        candidate = null
        candidateSince = 0L
    }

    companion object {
        const val DEFAULT_HOLD_MILLIS = 500L
    }
}

/** Admits at most one analysis frame per interval (~3.5 FPS by default). */
class LiveScanThrottle(private val minIntervalMillis: Long = DEFAULT_INTERVAL_MILLIS) {
    private var last = Long.MIN_VALUE

    fun tryAcquire(nowMillis: Long): Boolean {
        if (last != Long.MIN_VALUE && nowMillis - last < minIntervalMillis) return false
        last = nowMillis
        return true
    }

    companion object {
        const val DEFAULT_INTERVAL_MILLIS = 285L
    }
}
