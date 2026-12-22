package dev.hryshyn.remanence.create

import android.graphics.Bitmap
import dev.hryshyn.remanence.capture.ProcessedStill
import dev.hryshyn.remanence.core.model.FrozenMatcherS3FingerprintCodec
import dev.hryshyn.remanence.core.recognition.FrozenLocalizer
import dev.hryshyn.remanence.core.recognition.QualityReason
import java.io.ByteArrayOutputStream
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Sender captures describe the localized card or nothing at all, never the whole frame. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class FrozenMatcherS3SenderCaptureTest {

    @Before
    fun loadNative() {
        runCatching { System.loadLibrary("opencv_java4100") }
            .onFailure { error ->
                val alreadyLoaded = error is UnsatisfiedLinkError && error.message?.contains("already loaded") == true
                assumeTrue("desktop OpenCV natives unavailable: $error", alreadyLoaded)
            }
    }

    private fun requireCompatibleOpenCv() {
        val ok = runCatching {
            val src = org.opencv.core.Mat(4, 4, org.opencv.core.CvType.CV_8UC3)
            val dst = org.opencv.core.Mat()
            try {
                org.opencv.imgproc.Imgproc.cvtColor(src, dst, org.opencv.imgproc.Imgproc.COLOR_BGR2GRAY)
                true
            } finally {
                src.release()
                dst.release()
            }
        }.getOrDefault(false)
        assumeTrue("desktop OpenCV JNI mismatches app 4.12.0 AAR (covered by :core:recognition FrozenMatcherS3SenderCardTest)", ok)
    }

    /** Says "card" for the 320 px canvas cells [card] accepts. */
    private class FakeLocalizer(private val card: (Int, Int) -> Boolean) : FrozenLocalizer.LocalizerRuntime {
        var closed = 0
        override fun infer(chw320: FloatArray) =
            FrozenLocalizer.MaskLogits(FloatArray(320 * 320) { if (card(it % 320, it / 320)) 8f else -8f }, 320, 320)

        override fun close() {
            closed++
        }
    }

    private fun sender(localizer: FrozenLocalizer.LocalizerRuntime, opened: () -> Unit = {}) = FrozenMatcherS3StillProcessor(
        role = FrozenMatcherS3StillProcessor.Role.SENDER,
        modelBytes = { ByteArray(1) },
        openLocalizer = { opened(); localizer },
    )

    @Test
    fun aTexturedTableWithoutACardIsRejected() {
        val rejected = sender(FakeLocalizer { _, _ -> false }).use { it.process(texturedJpeg()) }
        assertEquals(setOf(QualityReason.CROP_UNCERTAIN), (rejected as ProcessedStill.Rejected).reasons)
    }

    @Test
    fun aMissingLocalizerIsRejectedInsteadOfDescribingTheFrame() {
        val rejected = FrozenMatcherS3StillProcessor(FrozenMatcherS3StillProcessor.Role.SENDER).use { it.process(texturedJpeg()) }
        assertEquals(setOf(QualityReason.CROP_UNCERTAIN), (rejected as ProcessedStill.Rejected).reasons)
    }

    @Test
    fun theFingerprintCoversTheInsetCardOnly() {
        requireCompatibleOpenCv()
        // 600x900 letterboxes to 213x320 at x=53: a centred card of 300x450 px.
        val localizer = FakeLocalizer { x, y -> x in 107 until 213 && y in 80 until 240 }
        val accepted = sender(localizer).use { it.process(texturedJpeg()) } as ProcessedStill.Accepted
        try {
            val fingerprint = FrozenMatcherS3FingerprintCodec.parse(accepted.serializedBytes)
            assertTrue("width ${fingerprint.canonicalWidthPx}", fingerprint.canonicalWidthPx in 265..300)
            assertTrue("height ${fingerprint.canonicalHeightPx}", fingerprint.canonicalHeightPx in 415..450)
            assertTrue(fingerprint.keypoints.size >= 12)
            fingerprint.wipe()
        } finally {
            accepted.serializedBytes.fill(0)
        }
    }

    @Test
    fun warmUpOpensTheSenderLocalizerOnceAndCloseReleasesIt() {
        var opened = 0
        val localizer = FakeLocalizer { _, _ -> false }
        val processor = sender(localizer) { opened++ }
        processor.warmUp()
        processor.warmUp()
        processor.process(texturedJpeg())
        assertEquals(1, opened)
        processor.close()
        assertEquals(1, localizer.closed)
    }

    private fun texturedJpeg(width: Int = 600, height: Int = 900): ByteArray {
        val random = Random(3)
        val cells = IntArray(200 * 200) { random.nextInt(256) }
        val pixels = IntArray(width * height) { i ->
            val v = cells[(i / width / 7) * 200 + (i % width) / 7]
            (0xFF shl 24) or (v shl 16) or (v shl 8) or v
        }
        val bitmap = Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)
        return ByteArrayOutputStream().use { out ->
            bitmap.compress(Bitmap.CompressFormat.JPEG, 95, out)
            bitmap.recycle()
            out.toByteArray()
        }
    }
}
