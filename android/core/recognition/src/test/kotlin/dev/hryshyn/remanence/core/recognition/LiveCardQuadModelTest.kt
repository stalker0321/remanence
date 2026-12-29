package dev.hryshyn.remanence.core.recognition

import java.io.File
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeEach
import org.opencv.core.Core
import org.opencv.core.CvType
import org.opencv.core.Mat
import org.opencv.core.MatOfPoint
import org.opencv.core.MatOfPoint2f
import org.opencv.core.Point
import org.opencv.core.Scalar
import org.opencv.core.Size
import org.opencv.imgproc.Imgproc

/** The shipped ONNX network, not a fake, on a drawn postcard: also on the pale table where contours gave up. */
class LiveCardQuadModelTest {
    private val width = 240
    private val height = 320
    private val card = listOf(PointD(62.0, 78.0), PointD(180.0, 72.0), PointD(188.0, 244.0), PointD(56.0, 238.0))

    @BeforeEach
    fun natives() {
        try {
            System.loadLibrary("opencv_java4100")
        } catch (error: UnsatisfiedLinkError) {
            assumeTrue(error.message?.contains("already loaded") == true) { "desktop OpenCV natives unavailable: $error" }
        }
    }

    private fun model(): ByteArray = generateSequence(File("").absoluteFile) { it.parentFile }
        .map { File(it, "app/src/main/assets/" + FrozenLocalizer.MODEL_ASSET_PATH) }.first { it.isFile }.readBytes()

    /** A landscape picture with a white border on a [table] of one tone, with a soft shadow and sensor noise. */
    private fun scene(table: Scalar, withCard: Boolean = true): ByteArray {
        val image = Mat(height, width, CvType.CV_8UC3, table)
        if (withCard) {
            val shadow = Mat(height, width, CvType.CV_8UC3, table)
            fill(shadow, card.map { Point(it.x + 3, it.y + 4) }, Scalar(table.`val`[0] * .6, table.`val`[1] * .6, table.`val`[2] * .6))
            Imgproc.GaussianBlur(shadow, image, Size(0.0, 0.0), 3.0)
            shadow.release()
            val print = Mat(480, 330, CvType.CV_8UC3, Scalar(246.0, 248.0, 248.0))
            for (y in 18 until 462) {
                val t = (y - 18) / 444.0
                val colour = if (t < .5) Scalar(225 - 60 * t, 170 + 90 * t, 90 + 200 * t) else Scalar(70 - 30 * t, 130 - 50 * t, 60 + 40 * t)
                Imgproc.line(print, Point(18.0, y.toDouble()), Point(311.0, y.toDouble()), colour)
            }
            Imgproc.circle(print, Point(230.0, 110.0), 32, Scalar(120.0, 220.0, 250.0), -1)
            fill(print, listOf(Point(18.0, 270.0), Point(110.0, 150.0), Point(190.0, 250.0), Point(250.0, 190.0), Point(311.0, 270.0)), Scalar(110.0, 90.0, 80.0))
            for (x in 40..280 step 40) Imgproc.rectangle(print, Point(x.toDouble(), 300.0 + x % 70), Point(x + 26.0, 380.0), Scalar(60.0 + x / 3, 90.0, 190.0), -1)
            val from = MatOfPoint2f(Point(0.0, 0.0), Point(330.0, 0.0), Point(330.0, 480.0), Point(0.0, 480.0))
            val to = MatOfPoint2f(*card.map { Point(it.x, it.y) }.toTypedArray())
            val h = Imgproc.getPerspectiveTransform(from, to)
            Imgproc.warpPerspective(print, image, h, image.size(), Imgproc.INTER_AREA, Core.BORDER_TRANSPARENT, Scalar(0.0))
            listOf(print, from, to, h).forEach { it.release() }
        }
        val bytes = ByteArray(width * height * 3)
        image.get(0, 0, bytes)
        image.release()
        val random = Random(4)
        for (i in bytes.indices) bytes[i] = ((bytes[i].toInt() and 255) + random.nextInt(-4, 5)).coerceIn(0, 255).toByte()
        return bytes
    }

    private fun fill(on: Mat, points: List<Point>, colour: Scalar) {
        val shape = MatOfPoint(*points.toTypedArray())
        Imgproc.fillConvexPoly(on, shape, colour, Imgproc.LINE_AA)
        shape.release()
    }

    private fun FrozenLocalizerSession.find(bgr: ByteArray): List<PointD>? =
        (localize(bgr, width, height) as? FrozenLocalizer.LocalizerResult.Proposal)
            ?.let { FrozenMatcherS3.cardQuad(it.mask, width, height) }

    @Test
    fun theShippedModelFindsTheFourCornersOnDarkAndPaleTables() {
        val session = FrozenLocalizerSession(OrtLocalizerRuntime.open(model()))
        try {
            for ((name, table) in listOf(
                "wood" to Scalar(60.0, 95.0, 140.0), "white" to Scalar(236.0, 238.0, 240.0), "beige" to Scalar(200.0, 216.0, 226.0),
            )) {
                val quad = assertNotNull(session.find(scene(table)), "no card on the $name table")
                val off = CardQuadGeometry.largestShift(card, CardQuadGeometry.alignTo(card, quad)) / CardQuadGeometry.longestSide(card)
                println("live quad on $name: ${"%.3f".format(off)} of the long side off")
                assertTrue(off < 0.05, "$name: corner off by $off")
                assertNull(session.find(scene(table, withCard = false)), "a bare $name table is no card")
            }
        } finally {
            session.close()
        }
    }
}
