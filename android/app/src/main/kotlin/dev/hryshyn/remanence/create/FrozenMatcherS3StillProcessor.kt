package dev.hryshyn.remanence.create

import android.graphics.Bitmap
import dev.hryshyn.remanence.capture.CapturedPostcard
import dev.hryshyn.remanence.capture.LiveCardFinder
import dev.hryshyn.remanence.capture.OpeningQuad
import dev.hryshyn.remanence.capture.ProcessedStill
import dev.hryshyn.remanence.capture.StillProcessor
import dev.hryshyn.remanence.core.model.FrozenMatcherS3FingerprintCodec
import dev.hryshyn.remanence.core.recognition.FrameGeometry
import dev.hryshyn.remanence.core.recognition.FrozenLocalizer
import dev.hryshyn.remanence.core.recognition.FrozenLocalizerSession
import dev.hryshyn.remanence.core.recognition.FrozenMatcherS3
import dev.hryshyn.remanence.core.recognition.FrozenMatcherS3Fingerprint
import dev.hryshyn.remanence.core.recognition.MaskQuad
import dev.hryshyn.remanence.core.recognition.OrtLocalizerRuntime
import dev.hryshyn.remanence.core.recognition.PointD
import dev.hryshyn.remanence.core.recognition.QualityReason
import dev.hryshyn.remanence.core.recognition.StillCapturePipeline
import org.opencv.core.CvType
import org.opencv.core.Mat
import org.opencv.core.Point
import org.opencv.core.Rect
import org.opencv.core.Size
import org.opencv.imgproc.Imgproc
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * FRONT capture through the frozen postcard matcher (S3).
 *
 * [Role.SENDER] describes the card a capsule is created for: the ONNX
 * visible-card mask over the whole photo (the 2:3 frame would cut landscape and
 * close-up cards), then grid SIFT on the rectified, slightly inset card. With
 * no confident card, or no localizer, the capture is rejected: the table must
 * never be described instead. [Role.RECIPIENT] describes a scan: the centred
 * 2:3 frame, the same mask, and grid SIFT on the mask's ROI. Both decode to the
 * frozen 960 px working size.
 */
class FrozenMatcherS3StillProcessor(
    private val role: Role,
    private val modelBytes: () -> ByteArray? = { null },
    /** Recipient only: also return the photographed card for the opening animation. */
    private val captureOpeningPostcard: Boolean = false,
    private val openLocalizer: (ByteArray) -> FrozenLocalizer.LocalizerRuntime = OrtLocalizerRuntime::open,
) : StillProcessor, LiveCardFinder, AutoCloseable {
    enum class Role { SENDER, RECIPIENT }

    private val pipeline = StillCapturePipeline()
    private var session: FrozenLocalizerSession? = null
    private var closed = false

    /** Releases the native ONNX localizer session when the owning ViewModel clears. */
    @Synchronized
    override fun close() {
        closed = true
        session?.close()
        session = null
    }

    /** Loads the localizer ahead of the first capture (model read + ONNX session). */
    @Synchronized
    fun warmUp() {
        if (closed || session != null) return
        val started = System.nanoTime()
        session = openSession()
        log("warm-up ${(System.nanoTime() - started) / 1_000_000} ms, ready=${session != null}")
    }

    /** The live viewfinder's card, seen by the same network as the capture. */
    @Synchronized
    override fun findCard(argb: IntArray, width: Int, height: Int): List<PointD>? {
        val bgr = bgrBytes(argb, width, height)
        try {
            val mask = localize(bgr, width, height) ?: return null
            return FrozenMatcherS3.cardQuad(mask, width, height)
        } finally {
            bgr.fill(0)
        }
    }

    /** Describes an upright camera frame exactly like a delivered still. The caller keeps and wipes [argb]. */
    @Synchronized
    fun processFrame(argb: IntArray, width: Int, height: Int): ProcessedStill = describe(argb, width, height)

    @Synchronized
    override fun process(jpegBytes: ByteArray): ProcessedStill {
        val started = System.nanoTime()
        try {
            return processTimed(jpegBytes)
        } finally {
            log("$role capture ${(System.nanoTime() - started) / 1_000_000} ms")
        }
    }

    private fun processTimed(jpegBytes: ByteArray): ProcessedStill {
        val working = try {
            pipeline.process(jpegBytes)
        } catch (_: IllegalArgumentException) {
            return ProcessedStill.Rejected(setOf(QualityReason.CROP_UNCERTAIN))
        }
        return working.use { capture ->
            describe(capture.copyArgbPixels(), capture.width, capture.height)
        }
    }

    private fun describe(pixels: IntArray, width: Int, height: Int): ProcessedStill {
        val image = toBgr960(pixels, width, height)
        try {
            return when (role) {
                Role.SENDER -> sender(image)
                Role.RECIPIENT -> recipient(image, pixels, width, height)
            }
        } finally {
            image.release()
        }
    }

    private fun sender(image: Mat): ProcessedStill {
        val features = FrozenMatcherS3.senderFeatures(image, localize(image))
            ?: return ProcessedStill.Rejected(setOf(QualityReason.CROP_UNCERTAIN))
        // The frozen index build refuses references with fewer than 12 features.
        if (features.count < MIN_SENDER_FEATURES) {
            return ProcessedStill.Rejected(setOf(QualityReason.FEATURES_INSUFFICIENT))
        }
        return accepted(FrozenMatcherS3Fingerprint.toFingerprint(features), null)
    }

    private fun recipient(image: Mat, pixels: IntArray, width: Int, height: Int): ProcessedStill {
        val bounds = FrameGeometry.bounds(image.cols(), image.rows())
        val roi = Mat(image, Rect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0))
        val frame = try {
            roi.clone()
        } finally {
            roi.release()
        }
        try {
            val mask = localize(frame)
            // No card found: the table must never be described instead.
            val (features, quality) = FrozenMatcherS3.recipientFeatures(frame, mask)
                ?: return ProcessedStill.Rejected(setOf(QualityReason.CROP_UNCERTAIN))
            if (features.count < 1) return ProcessedStill.Rejected(setOf(QualityReason.FEATURES_INSUFFICIENT))
            val query = FrozenMatcherS3Fingerprint.QueryFrame(
                features.originX, features.originY, features.frameWidth, features.frameHeight, quality.components,
            )
            val opening = if (captureOpeningPostcard && mask != null) {
                openingPostcard(mask, frame.cols(), frame.rows(), bounds, image, pixels, width, height)
            } else {
                null
            }
            return accepted(FrozenMatcherS3Fingerprint.toFingerprint(features, query), opening)
        } finally {
            frame.release()
        }
    }

    private fun accepted(fingerprint: dev.hryshyn.remanence.core.model.SiftRootSiftFingerprint, opening: CapturedPostcard?): ProcessedStill {
        val bytes = try {
            FrozenMatcherS3FingerprintCodec.serialize(fingerprint)
        } finally {
            fingerprint.wipe()
        }
        return ProcessedStill.Accepted(
            profileId = FrozenMatcherS3FingerprintCodec.PROFILE_ID,
            serializedBytes = bytes,
            openingPostcard = opening,
        )
    }

    private fun openSession(): FrozenLocalizerSession? =
        modelBytes()?.let { bytes -> runCatching { FrozenLocalizerSession(openLocalizer(bytes)) }.getOrNull() }

    private fun localize(frame: Mat): ByteArray? {
        val bgr = ByteArray(3 * frame.cols() * frame.rows())
        frame.get(0, 0, bgr)
        return localize(bgr, frame.cols(), frame.rows())
    }

    private fun localize(bgr: ByteArray, width: Int, height: Int): ByteArray? {
        if (closed) return null
        val active = session ?: openSession()?.also { session = it } ?: return null
        return when (val result = active.localize(bgr, width, height)) {
            is FrozenLocalizer.LocalizerResult.Proposal -> result.mask
            is FrozenLocalizer.LocalizerResult.Unknown -> null
        }
    }

    /**
     * The card outline for the opening animation: a perspective quad from the
     * localizer mask (reference `mask_to_quad`), pulled in slightly so mask
     * bleed never shows the table. A card running past the 2:3 frame is
     * re-localized on the whole photo. Null unless the card itself, its tilt
     * undone, has postcard proportions.
     */
    private fun openingPostcard(
        mask: ByteArray,
        frameW: Int,
        frameH: Int,
        bounds: FrameGeometry.Bounds,
        image: Mat,
        pixels: IntArray,
        width: Int,
        height: Int,
    ): CapturedPostcard? = runCatching {
        var quad = MaskQuad.fromMask(mask, frameW, frameH)?.map { Point(it.x + bounds.x0, it.y + bounds.y0) }
            ?: return null
        val touchesFrame = quad.any { p ->
            p.x <= bounds.x0 + EDGE_PX || p.x >= bounds.x1 - EDGE_PX || p.y <= bounds.y0 + EDGE_PX || p.y >= bounds.y1 - EDGE_PX
        }
        if (touchesFrame) {
            localize(image)?.let { whole -> MaskQuad.fromMask(whole, image.cols(), image.rows()) }?.let { quad = it }
        }
        val toPhoto = width.toDouble() / image.cols()
        val ordered = OpeningQuad.order(MaskQuad.inset(quad, INSET).map { PointD(it.x * toPhoto, it.y * toPhoto) })
        val aspect = OpeningQuad.postcardAspect(ordered, width, height) ?: return null
        val scale = minOf(1.0, OPENING_PHOTO_EDGE_PX / max(width, height))
        val full = Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)
        val photo = if (scale < 1.0) {
            Bitmap.createScaledBitmap(full, (width * scale).roundToInt(), (height * scale).roundToInt(), true).also { full.recycle() }
        } else {
            full
        }
        CapturedPostcard(photo, ordered.map { PointD(it.x * scale, it.y * scale) }, aspect)
    }.getOrNull()

    private fun bgrBytes(argb: IntArray, width: Int, height: Int): ByteArray {
        val bgr = ByteArray(width * height * 3)
        for (i in 0 until width * height) {
            val c = argb[i]
            bgr[3 * i] = c.toByte()
            bgr[3 * i + 1] = (c shr 8).toByte()
            bgr[3 * i + 2] = (c shr 16).toByte()
        }
        return bgr
    }

    private fun toBgr960(argb: IntArray, width: Int, height: Int): Mat {
        val bgr = bgrBytes(argb, width, height)
        val full = Mat(height, width, CvType.CV_8UC3).apply { put(0, 0, bgr) }
        val scale = FrozenMatcherS3.DECODE_MAX_SIDE.toDouble() / max(width, height)
        if (scale >= 1.0) return full
        val out = Mat()
        try {
            Imgproc.resize(full, out, Size((width * scale).roundToInt().toDouble(), (height * scale).roundToInt().toDouble()), 0.0, 0.0, Imgproc.INTER_AREA)
            return out
        } catch (t: Throwable) {
            out.release()
            throw t
        } finally {
            full.release()
        }
    }

    private fun log(message: String) {
        runCatching { android.util.Log.i("RemanenceS3", message) }
    }

    private companion object {
        const val MIN_SENDER_FEATURES = 12
        const val EDGE_PX = 3
        const val INSET = 0.015
        const val OPENING_PHOTO_EDGE_PX = 1280.0
    }
}
