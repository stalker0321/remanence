package dev.hryshyn.remanence.test

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import dev.hryshyn.remanence.core.recognition.FrozenLocalizer
import dev.hryshyn.remanence.core.recognition.PointD
import org.junit.Assume.assumeTrue
import java.io.ByteArrayOutputStream
import kotlin.random.Random

/**
 * A warm-tinted textured card lying on a grey textured table, and a localizer
 * that finds it by that tint: masks follow the pixels, so crops, rotations and
 * letterboxing are exercised for real. Needs `@GraphicsMode(NATIVE)`.
 */
object PhotographedCard {
    const val WIDTH = 900
    const val HEIGHT = 1200

    /** A postcard (1:1.42) lying straight in the middle. */
    val STRAIGHT = listOf(PointD(250.0, 316.0), PointD(650.0, 316.0), PointD(650.0, 884.0), PointD(250.0, 884.0))

    fun loadOpenCv() {
        runCatching { System.loadLibrary("opencv_java4100") }.onFailure { error ->
            val loaded = error is UnsatisfiedLinkError && error.message?.contains("already loaded") == true
            assumeTrue("desktop OpenCV natives unavailable: $error", loaded)
        }
    }

    /** [quad] null leaves the table empty. */
    fun bitmap(quad: List<PointD>? = STRAIGHT, cardSeed: Int = 1): Bitmap {
        val photo = Bitmap.createBitmap(texture(WIDTH, HEIGHT, 99) { grey(it / 2 + 60) }, WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
            .copy(Bitmap.Config.ARGB_8888, true)
        if (quad == null) return photo
        val w = 400
        val h = 568
        val card = Bitmap.createBitmap(
            texture(w, h, cardSeed) { v -> (0xFF shl 24) or (255 shl 16) or (v shl 8) or (v / 4) }, w, h, Bitmap.Config.ARGB_8888,
        )
        val matrix = Matrix()
        val to = FloatArray(8) { i -> quad[i / 2].let { if (i % 2 == 0) it.x else it.y }.toFloat() }
        matrix.setPolyToPoly(floatArrayOf(0f, 0f, 400f, 0f, 400f, 568f, 0f, 568f), 0, to, 0, 4)
        Canvas(photo).drawBitmap(card, matrix, Paint(Paint.FILTER_BITMAP_FLAG))
        card.recycle()
        return photo
    }

    fun argb(photo: Bitmap): IntArray =
        IntArray(photo.width * photo.height).also { photo.getPixels(it, 0, photo.width, 0, 0, photo.width, photo.height) }

    fun jpeg(photo: Bitmap): ByteArray = ByteArrayOutputStream().use {
        photo.compress(Bitmap.CompressFormat.JPEG, 95, it)
        it.toByteArray()
    }

    private fun grey(v: Int) = (0xFF shl 24) or (v shl 16) or (v shl 8) or v

    private fun texture(width: Int, height: Int, seed: Int, colour: (Int) -> Int): IntArray {
        val random = Random(seed)
        val cells = IntArray(200 * 200) { random.nextInt(256) }
        return IntArray(width * height) { colour(cells[(it / width / 9) * 200 + (it % width) / 9]) }
    }

    class TintLocalizer : FrozenLocalizer.LocalizerRuntime {
        override fun infer(chw320: FloatArray): FrozenLocalizer.MaskLogits {
            val plane = 320 * 320
            return FrozenLocalizer.MaskLogits(
                FloatArray(plane) { i ->
                    // The frozen network takes its planes in B, G, R order.
                    val blue = chw320[i] * 0.229f + 0.485f
                    val red = chw320[2 * plane + i] * 0.225f + 0.406f
                    if (red - blue > 0.4f) 8f else -8f
                },
                320, 320,
            )
        }

        override fun close() = Unit
    }
}
