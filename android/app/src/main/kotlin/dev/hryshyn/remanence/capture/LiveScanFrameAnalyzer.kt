package dev.hryshyn.remanence.capture

import android.graphics.Bitmap
import android.graphics.Matrix
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import dev.hryshyn.remanence.core.recognition.CaptureQualityMeter
import dev.hryshyn.remanence.core.recognition.CardQuadGeometry
import dev.hryshyn.remanence.core.recognition.CardQuadTracker
import dev.hryshyn.remanence.core.recognition.PointD
import dev.hryshyn.remanence.core.recognition.PostcardContourDetector
import dev.hryshyn.remanence.core.recognition.RecognitionProfile
import dev.hryshyn.remanence.core.recognition.TrackedCard
import kotlin.math.roundToInt

/**
 * Throttled live viewfinder analysis on the adapter's single background
 * executor. The same network that crops the capture ([LiveScanPorts.finder])
 * finds the card on a small upright copy of the frame, [CardQuadTracker]
 * steadies its corners, and [CaptureQualityMeter] reads glare and sharpness on
 * the card alone. Raw [LiveScanFrameSignals] go to [onSignals]; a sharp frame
 * with a card lying still in it is offered to [LiveScanPorts.reader].
 *
 * Every frame is closed in `finally`, every bitmap is recycled, and any
 * analysis failure (including missing OpenCV natives) just skips the frame.
 */
internal class LiveScanFrameAnalyzer(
    private val ports: LiveScanPorts = LiveScanPorts(),
    profile: RecognitionProfile = RecognitionProfile.postcardSiftRootSiftV1(),
    private val clockMillis: () -> Long = android.os.SystemClock::elapsedRealtime,
    private val throttle: LiveScanThrottle = LiveScanThrottle(),
    private val pace: LiveScanPace = LiveScanPace(),
    private val onSignals: (LiveScanFrameSignals) -> Unit,
) : ImageAnalysis.Analyzer {

    private val thresholds = thresholds(profile)
    // Created lazily on the analysis thread; the executor is single-threaded.
    // Only builds without the localizer still look for contours.
    private val finder by lazy {
        ports.finder ?: PostcardContourDetector(profile).let { contours ->
            LiveCardFinder { argb, width, height -> contours.detect(argb, width, height).firstOrNull()?.corners?.let(OpeningQuad::order) }
        }
    }
    private val meter by lazy { CaptureQualityMeter() }
    private val tracker = CardQuadTracker()

    @Volatile
    private var disabled = false
    private var reported = false
    private var failed = false

    override fun analyze(image: ImageProxy) {
        try {
            if (disabled || !throttle.tryAcquire(clockMillis())) return
            // toBitmap() returns the whole sensor buffer, ignoring cropRect and rotation. The
            // viewport's cropRect (buffer coordinates) is what the preview shows, so the card's
            // place inside it is its place in the viewfinder.
            val full = image.toBitmap()
            val visible = liveScanVisibleWindow(
                image.cropRect.let { PixelWindow(it.left, it.top, it.width(), it.height()) },
                full.width,
                full.height,
            )
            try {
                look(full, visible, image.imageInfo.rotationDegrees)
            } finally {
                full.recycle()
            }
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

    /** One frame: [visible] is what the viewfinder shows of [full], [rotation] turns it upright. */
    internal fun look(full: Bitmap, visible: PixelWindow, rotation: Int) {
        // Sharpness keeps the resolution its threshold was set at.
        val mid = upright(full, visible, rotation, SHARPNESS_LONG_EDGE)
        try {
            val scale = liveScanDownscale(mid.width, mid.height)
            val small = if (scale < 1f) {
                Bitmap.createScaledBitmap(mid, maxOf(1, (mid.width * scale).roundToInt()), maxOf(1, (mid.height * scale).roundToInt()), true)
            } else {
                mid
            }
            val width = small.width
            val height = small.height
            val pixels = IntArray(width * height)
            small.getPixels(pixels, 0, width, 0, 0, width, height)
            if (small !== mid) small.recycle()
            val began = clockMillis()
            val found = finder.findCard(pixels, width, height)
            val now = clockMillis()
            throttle.minIntervalMillis = pace.looked(now - began, found != null)
            val card = tracker.update(found, width, height, now)
            if (card == null) ports.reader?.cardLost()
            val signals = if (found == null || card == null) {
                // No card: the frame reads SEARCHING whatever its sharpness, so skip that work.
                LiveScanFrameSignals(null, 0.0, 0.0, card = card?.shares(width, height))
            } else {
                measure(card, pixels, width, height, mid)
            }
            pixels.fill(0)
            if (!reported) { reported = true; android.util.Log.i("LiveScan", "first frame: area=${signals.detectedAreaRatio}") }
            onSignals(signals)
            val reader = ports.reader ?: return
            if (found != null && card?.steady == true && pace.recognises &&
                signals.laplacianVariance >= thresholds.minLaplacianVariance && reader.wantsFrame()
            ) {
                offer(reader, full, visible, rotation)
            }
        } finally {
            if (mid !== full) mid.recycle()
        }
    }

    private fun offer(reader: LiveFrameReader, full: Bitmap, visible: PixelWindow, rotation: Int) {
        val frame = upright(full, visible, rotation, Int.MAX_VALUE)
        val pixels = IntArray(frame.width * frame.height)
        try {
            frame.getPixels(pixels, 0, frame.width, 0, 0, frame.width, frame.height)
            reader.read(pixels, frame.width, frame.height)
        } finally {
            pixels.fill(0)
            if (frame !== full) frame.recycle()
        }
    }

    private fun measure(card: TrackedCard, pixels: IntArray, width: Int, height: Int, mid: Bitmap): LiveScanFrameSignals {
        val quad = card.quad
        val margin = EDGE_MARGIN * maxOf(width, height)
        val toMid = mid.width.toDouble() / width
        // A lamp or a white table beside the card is no glare on it.
        val centre = CardQuadGeometry.centre(quad)
        val inner = liveScanBounds(CardQuadGeometry.lerp(quad, List(4) { centre }, 0.1), width, height)
        val crop = IntArray(inner.width * inner.height)
        for (y in 0 until inner.height) pixels.copyInto(crop, y * inner.width, (inner.top + y) * width + inner.left, (inner.top + y) * width + inner.left + inner.width)
        // The sharpest of five patches: a clear sky in the middle of a card is not blur.
        val side = (0.3 * minOf(inner.width, inner.height) * toMid).toInt().coerceAtLeast(MIN_PATCH)
        val sharpness = (listOf(centre) + quad.map { PointD((it.x + centre.x) / 2, (it.y + centre.y) / 2) }).maxOf { at ->
            val patch = liveScanPatch(PointD(at.x * toMid, at.y * toMid), side, mid.width, mid.height)
            val argb = IntArray(patch.width * patch.height)
            mid.getPixels(argb, 0, patch.width, patch.left, patch.top, patch.width, patch.height)
            meter.measure(argb, patch.width, patch.height).laplacianVariance
        }
        return LiveScanFrameSignals(
            detectedAreaRatio = CardQuadGeometry.area(quad) / (width.toDouble() * height),
            laplacianVariance = sharpness,
            largestGlareFraction = meter.measure(crop, inner.width, inner.height).largestGlareFraction,
            touchesEdge = quad.any {
                it.x <= margin || it.y <= margin || it.x >= width - 1 - margin || it.y >= height - 1 - margin
            },
            longSideRatio = CardQuadGeometry.longestSide(quad) / maxOf(width, height),
            card = card.shares(width, height),
        )
    }

    private fun TrackedCard.shares(width: Int, height: Int) =
        LiveCard(quad.map { PointD(it.x / width, it.y / height) }, locked, steady)

    /** [window] of [full], turned upright, with its long edge at most [longEdge]. */
    private fun upright(full: Bitmap, window: PixelWindow, rotation: Int, longEdge: Int): Bitmap {
        val scale = (longEdge.toFloat() / maxOf(window.width, window.height)).coerceAtMost(1f)
        val matrix = Matrix().apply {
            if (scale < 1f) postScale(scale, scale)
            if (rotation != 0) postRotate(rotation.toFloat())
        }
        return Bitmap.createBitmap(full, window.left, window.top, window.width, window.height, matrix, true)
    }

    internal companion object {
        const val ANALYSIS_LONG_EDGE = 320
        /** A corner closer than this share of the long edge to the border counts as on it. */
        const val EDGE_MARGIN = 0.015
        /** Sharpness is measured on a copy of this size: the threshold was set on 640x480 frames. */
        const val SHARPNESS_LONG_EDGE = 640
        private const val MIN_PATCH = 16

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

/** The whole-pixel box around [quad], inside the frame and never empty. */
internal fun liveScanBounds(quad: List<PointD>, width: Int, height: Int): PixelWindow {
    val left = quad.minOf { it.x }.toInt().coerceIn(0, width - 1)
    val top = quad.minOf { it.y }.toInt().coerceIn(0, height - 1)
    val right = quad.maxOf { it.x }.toInt().coerceIn(left + 1, width)
    val bottom = quad.maxOf { it.y }.toInt().coerceIn(top + 1, height)
    return PixelWindow(left, top, right - left, bottom - top)
}

/** A square of [side] around [at], pushed inside the frame. */
internal fun liveScanPatch(at: PointD, side: Int, width: Int, height: Int): PixelWindow {
    val size = side.coerceIn(1, minOf(width, height))
    return PixelWindow(
        left = (at.x - size / 2.0).toInt().coerceIn(0, width - size),
        top = (at.y - size / 2.0).toInt().coerceIn(0, height - size),
        width = size,
        height = size,
    )
}
