package dev.hryshyn.remanence.capture

/**
 * One quiet line of live viewfinder guidance. Exactly one is shown at a
 * time; the screen maps each to its localized copy.
 */
enum class LiveScanGuidance {
    /** Nothing credible in frame yet: ask for the whole postcard. */
    SEARCHING,
    TOO_FAR,
    /** The postcard runs off the frame: a corner sits on the frame's edge. */
    TOO_CLOSE,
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
    /** A corner of the detected postcard lies on the frame's edge, so part of it is cut off. */
    val touchesEdge: Boolean = false,
)

/** Thresholds for the live hint; derived from the recognition profile gates. */
data class LiveScanThresholds(
    val minAreaRatio: Double,
    val minLaplacianVariance: Double,
    val maxGlareFraction: Double,
) {
    companion object {
        /**
         * Sharpness is read on a crop of the analysis frame at its own
         * resolution (a downscale hides blur), against the capture gate.
         */
        const val LIVE_BLUR_FACTOR = 1.0

        /** Above this share of the frame the postcard is too close even when its corners are inside. */
        const val MAX_AREA_RATIO = 0.85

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
 * Pure per-frame classification. Framing comes first, since glare and
 * sharpness only mean something on a card that is wholly in view: no card
 * (frame the whole postcard), cut off by the edge or filling the frame (too
 * close), too small (closer), then glare, blur, and ready.
 */
fun classifyLiveScanFrame(
    signals: LiveScanFrameSignals,
    thresholds: LiveScanThresholds,
): LiveScanGuidance {
    val area = signals.detectedAreaRatio?.takeIf { it.isFinite() }
    return when {
        area == null -> LiveScanGuidance.SEARCHING
        signals.touchesEdge || area > LiveScanThresholds.MAX_AREA_RATIO -> LiveScanGuidance.TOO_CLOSE
        area < thresholds.minAreaRatio -> LiveScanGuidance.TOO_FAR
        signals.largestGlareFraction > thresholds.maxGlareFraction -> LiveScanGuidance.GLARE
        signals.laplacianVariance < thresholds.minLaplacianVariance -> LiveScanGuidance.HOLD_STEADY
        else -> LiveScanGuidance.READY
    }
}

/**
 * Calms raw per-frame guidance. The detector misses the card on some frames
 * even while it is in view, so one reading never decides the line: the
 * readings of the last [windowMillis] vote. When at least two of them, and at
 * least a third, found the card (on a phone it finds a card in view on about
 * half the frames and almost never finds one that is not there, so a lone
 * false find never decides), its most frequent state wins (ties go to the
 * newest); otherwise the winner is [LiveScanGuidance.SEARCHING]. A new winner
 * must then hold for [holdMillis] before it replaces the shown line, so
 * alternating readings never flicker it. When the card first turns up, that
 * clock starts at the first find still in the window, so waiting for the
 * second find costs no extra time. Not thread safe; drive from one thread (main).
 */
class LiveScanGuidanceStabilizer(
    private val holdMillis: Long = DEFAULT_HOLD_MILLIS,
    private val windowMillis: Long = DEFAULT_WINDOW_MILLIS,
) {
    var shown: LiveScanGuidance = LiveScanGuidance.SEARCHING
        private set

    private val readings = ArrayDeque<Pair<Long, LiveScanGuidance>>()
    private var candidate: LiveScanGuidance? = null
    private var candidateSince = 0L
    private var lastWinner = LiveScanGuidance.SEARCHING

    /** Feeds one raw reading at [nowMillis]; returns the line to show. */
    fun offer(raw: LiveScanGuidance, nowMillis: Long): LiveScanGuidance {
        readings.addLast(nowMillis to raw)
        while (readings.isNotEmpty() && nowMillis - readings.first().first > windowMillis) readings.removeFirst()
        val winner = winner()
        val cardTurnedUp = lastWinner == LiveScanGuidance.SEARCHING && winner != LiveScanGuidance.SEARCHING
        lastWinner = winner
        if (winner == shown) {
            candidate = null
            return shown
        }
        if (candidate != winner) {
            candidate = winner
            candidateSince = if (cardTurnedUp) readings.first { it.second == winner }.first else nowMillis
        }
        if (nowMillis - candidateSince >= holdMillis) {
            shown = winner
            candidate = null
        }
        return shown
    }

    private fun winner(): LiveScanGuidance {
        val found = readings.filter { it.second != LiveScanGuidance.SEARCHING }
        if (found.size < MIN_FOUND_READINGS || found.size * 3 < readings.size) return LiveScanGuidance.SEARCHING
        val counts = found.groupingBy { it.second }.eachCount()
        val top = counts.values.max()
        return found.last { counts[it.second] == top }.second
    }

    /** Back to the default line, e.g. when the camera rebinds. */
    fun reset() {
        shown = LiveScanGuidance.SEARCHING
        readings.clear()
        candidate = null
        candidateSince = 0L
        lastWinner = LiveScanGuidance.SEARCHING
    }

    companion object {
        const val DEFAULT_HOLD_MILLIS = 400L
        const val DEFAULT_WINDOW_MILLIS = 1000L

        /** Finds in the window needed before the card's state can win the vote. */
        const val MIN_FOUND_READINGS = 2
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
