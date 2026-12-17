package dev.hryshyn.remanence.capture

import android.graphics.Bitmap
import android.graphics.Matrix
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
        // toBitmap() returns the whole sensor buffer, ignoring cropRect and rotation. The
        // viewport's cropRect (buffer coordinates) is what the preview and the still show, so
        // framing is read inside it. Rotation is left alone: the area ratio and the edge test
        // below treat both axes alike, so they do not change when the frame is turned.
        val full = image.toBitmap()
        var small: Bitmap? = null
        try {
            val visible = liveScanVisibleWindow(
                image.cropRect.let { PixelWindow(it.left, it.top, it.width(), it.height()) },
                full.width,
                full.height,
            )
            val scale = liveScanDownscale(visible.width, visible.height)
            small = Bitmap.createBitmap(
                full,
                visible.left,
                visible.top,
                visible.width,
                visible.height,
                if (scale < 1f) Matrix().apply { setScale(scale, scale) } else null,
                true,
            )
            val width = small.width
            val height = small.height
            val pixels = IntArray(width * height)
            small.getPixels(pixels, 0, width, 0, 0, width, height)
            val glare = meter.measure(pixels, width, height).largestGlareFraction
            val quad = detector.detect(pixels, width, height).firstOrNull()
                // No card: the frame reads SEARCHING whatever its sharpness, so skip that work.
                ?: return LiveScanFrameSignals(
                    detectedAreaRatio = null,
                    laplacianVariance = 0.0,
                    largestGlareFraction = glare,
                )
            val margin = EDGE_MARGIN * maxOf(width, height)
            val touches = quad.corners.any {
                it.x <= margin || it.y <= margin || it.x >= width - 1 - margin || it.y >= height - 1 - margin
            }
            // Sharpness on the visible frame's centre at its own resolution: a downscale hides blur.
            val centre = liveScanCentreSquare(visible)
            val crop = IntArray(centre.width * centre.height)
            full.getPixels(crop, 0, centre.width, centre.left, centre.top, centre.width, centre.height)
            return LiveScanFrameSignals(
                detectedAreaRatio = quad.areaRatio,
                laplacianVariance = meter.measure(crop, centre.width, centre.height).laplacianVariance,
                largestGlareFraction = glare,
                touchesEdge = touches,
            )
        } finally {
            if (small != null && small !== full) small.recycle()
            full.recycle()
        }
    }

    internal companion object {
        const val ANALYSIS_LONG_EDGE = 320
        /** A corner closer than this share of the long edge to the border counts as on it. */
        const val EDGE_MARGIN = 0.015

        fun thresholds(profile: RecognitionProfile = RecognitionProfile.postcardSiftRootSiftV1()) =
            LiveScanThresholds.fromGates(
                minCardAreaRatio = profile.capture.minCardAreaRatio,
                minLaplacianVariance = profile.capture.minLaplacianVariance,
                maxGlareRegionFraction = profile.capture.maxGlareRegionFraction,
            )
    }
}

/** An axis-aligned pixel window in buffer coordinates. */
internal data class PixelWindow(val left: Int, val top: Int, val width: Int, val height: Int)

/**
 * The part of a [bufferWidth] x [bufferHeight] analysis buffer the viewport shows: [cropRect]
 * clamped to the buffer, or the whole buffer when the crop is empty or outside it.
 */
internal fun liveScanVisibleWindow(cropRect: PixelWindow, bufferWidth: Int, bufferHeight: Int): PixelWindow {
    val left = cropRect.left.coerceIn(0, bufferWidth)
    val top = cropRect.top.coerceIn(0, bufferHeight)
    val right = (cropRect.left + cropRect.width).coerceIn(0, bufferWidth)
    val bottom = (cropRect.top + cropRect.height).coerceIn(0, bufferHeight)
    if (right - left <= 0 || bottom - top <= 0) return PixelWindow(0, 0, bufferWidth, bufferHeight)
    return PixelWindow(left, top, right - left, bottom - top)
}

/** Scale that brings the long edge down to [LiveScanFrameAnalyzer.ANALYSIS_LONG_EDGE]; 1 when already small. */
internal fun liveScanDownscale(width: Int, height: Int): Float =
    (LiveScanFrameAnalyzer.ANALYSIS_LONG_EDGE.toFloat() / maxOf(width, height, 1)).coerceAtMost(1f)

/** Centre square of [window], half its short edge on a side, for the full-resolution sharpness read. */
internal fun liveScanCentreSquare(window: PixelWindow): PixelWindow {
    val side = (minOf(window.width, window.height) / 2).coerceAtLeast(1)
    return PixelWindow(
        left = window.left + (window.width - side) / 2,
        top = window.top + (window.height - side) / 2,
        width = side,
        height = side,
    )
}
