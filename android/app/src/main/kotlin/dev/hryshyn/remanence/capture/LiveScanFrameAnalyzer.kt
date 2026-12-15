package dev.hryshyn.remanence.capture

import android.graphics.Bitmap
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import dev.hryshyn.remanence.core.recognition.CaptureQualityMeter
import dev.hryshyn.remanence.core.recognition.PostcardContourDetector
import dev.hryshyn.remanence.core.recognition.RecognitionProfile

/**
 * Throttled live viewfinder analysis. Runs on the adapter's single background
 * analysis executor, reuses the recognition signals (`CaptureQualityMeter`,
 * `PostcardContourDetector`) on a small downscaled frame, and reports raw
 * [LiveScanFrameSignals] through [onSignals]. It never feeds the capture or
 * matching pipeline: the one real still is unchanged.
 *
 * Every frame is closed in `finally`, every bitmap is recycled, and any
 * analysis failure (including missing OpenCV natives) just skips the frame.
 */
internal class LiveScanFrameAnalyzer(
    profile: RecognitionProfile = RecognitionProfile.postcardSiftRootSiftV1(),
    private val clockMillis: () -> Long = android.os.SystemClock::elapsedRealtime,
    private val throttle: LiveScanThrottle = LiveScanThrottle(),
    private val onSignals: (LiveScanFrameSignals) -> Unit,
) : ImageAnalysis.Analyzer {

    // Created lazily on the analysis thread; the executor is single-threaded.
    private val detector by lazy { PostcardContourDetector(profile) }
    private val meter by lazy { CaptureQualityMeter() }

    @Volatile
    private var disabled = false
    private var reported = false
    private var failed = false

    override fun analyze(image: ImageProxy) {
        try {
            if (disabled || !throttle.tryAcquire(clockMillis())) return
            val signals = measure(image) ?: return
            if (!reported) { reported = true; android.util.Log.i("LiveScan", "first frame: area=${signals.detectedAreaRatio}") }
            onSignals(signals)
        } catch (_: UnsatisfiedLinkError) {
            android.util.Log.w("LiveScan", "natives unavailable")
            disabled = true // natives unavailable: stay silent, never crash the camera
        } catch (failure: Exception) {
            // A bad frame is skipped; the next one is independent.
            if (!failed) { failed = true; android.util.Log.w("LiveScan", "frame failed: ${failure::class.simpleName}") }
        } finally {
            image.close()
        }
    }

    private fun measure(image: ImageProxy): LiveScanFrameSignals? {
        val full = image.toBitmap()
        var small: Bitmap? = null
        try {
            val scale = ANALYSIS_LONG_EDGE.toFloat() / maxOf(full.width, full.height)
            small = if (scale < 1f) {
                Bitmap.createScaledBitmap(
                    full,
                    (full.width * scale).toInt().coerceAtLeast(1),
                    (full.height * scale).toInt().coerceAtLeast(1),
                    true,
                )
            } else {
                full
            }
            val width = small.width
            val height = small.height
            val pixels = IntArray(width * height)
            small.getPixels(pixels, 0, width, 0, 0, width, height)
            val quality = meter.measure(pixels, width, height)
            val area = detector.detect(pixels, width, height).firstOrNull()?.areaRatio
            return LiveScanFrameSignals(
                detectedAreaRatio = area,
                laplacianVariance = quality.laplacianVariance,
                largestGlareFraction = quality.largestGlareFraction,
            )
        } finally {
            if (small != null && small !== full) small.recycle()
            full.recycle()
        }
    }

    internal companion object {
        const val ANALYSIS_LONG_EDGE = 320

        fun thresholds(profile: RecognitionProfile = RecognitionProfile.postcardSiftRootSiftV1()) =
            LiveScanThresholds.fromGates(
                minCardAreaRatio = profile.capture.minCardAreaRatio,
                minLaplacianVariance = profile.capture.minLaplacianVariance,
                maxGlareRegionFraction = profile.capture.maxGlareRegionFraction,
            )
    }
}
