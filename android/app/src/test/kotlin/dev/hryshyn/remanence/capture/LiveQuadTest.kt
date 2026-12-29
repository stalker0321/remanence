package dev.hryshyn.remanence.capture

import android.graphics.Bitmap
import android.graphics.Matrix
import dev.hryshyn.remanence.core.recognition.CardQuadGeometry
import dev.hryshyn.remanence.core.recognition.PointD
import dev.hryshyn.remanence.create.FrozenMatcherS3StillProcessor
import dev.hryshyn.remanence.test.PhotographedCard
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Camera buffer to brackets: the localizer's corners, upright, as shares of what the viewfinder shows. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class LiveQuadTest {
    private var now = 1_000L
    private val seen = mutableListOf<LiveScanFrameSignals>()
    private val offered = mutableListOf<Pair<Int, Int>>()
    private var offeredPixels = IntArray(0)
    private var lost = 0
    private val reader = object : LiveFrameReader {
        override fun wantsFrame() = true
        override fun read(argb: IntArray, width: Int, height: Int) {
            offered += width to height
            offeredPixels = argb
        }
        override fun cardLost() { lost++ }
    }
    private val processor = FrozenMatcherS3StillProcessor(
        FrozenMatcherS3StillProcessor.Role.RECIPIENT,
        modelBytes = { ByteArray(1) },
        openLocalizer = { PhotographedCard.TintLocalizer() },
    )

    @Before fun natives() = PhotographedCard.loadOpenCv()

    private fun analyzer() = LiveScanFrameAnalyzer(
        ports = LiveScanPorts(processor, reader), clockMillis = { now }, onSignals = { seen += it },
    )

    private fun LiveScanFrameAnalyzer.lookAt(buffer: Bitmap, visible: PixelWindow, rotation: Int, times: Int) = repeat(times) {
        look(buffer, visible, rotation)
        now += 250
    }

    /** What a phone's sensor delivers for an upright scene: lying on its side, turned upright by 90 degrees. */
    private fun sensorBuffer(upright: Bitmap): Bitmap =
        Bitmap.createBitmap(upright, 0, 0, upright.width, upright.height, Matrix().apply { postRotate(-90f) }, true)

    private fun assertCorners(expected: List<PointD>, actual: List<PointD>) =
        assertTrue("$actual", CardQuadGeometry.largestShift(expected, actual) < 0.015)

    @Test fun aRotatedAndCroppedBufferGivesUprightCornersInTheViewfinder() {
        val upright = PhotographedCard.bitmap()
        val buffer = sensorBuffer(upright)
        assertEquals(1200, buffer.width)
        // The viewfinder shows the upright picture without 100 px at its top and bottom: columns of the buffer.
        analyzer().lookAt(buffer, PixelWindow(100, 0, 1000, 900), rotation = 90, times = 2)
        val card = seen.last().card!!
        assertTrue(card.locked)
        assertCorners(PhotographedCard.STRAIGHT.map { PointD(it.x / 900, (it.y - 100) / 1000) }, card.quad)
        assertEquals(568.0 / 1000, seen.last().longSideRatio!!, 0.02)
        assertEquals(LiveScanGuidance.READY, classifyLiveScanFrame(seen.last(), LiveScanFrameAnalyzer.thresholds()))
    }

    @Test fun aSteadySharpCardIsOfferedWholeAndTheFrameIsWipedAfterwards() {
        val analyzer = analyzer()
        val buffer = sensorBuffer(PhotographedCard.bitmap())
        analyzer.lookAt(buffer, PixelWindow(0, 0, 1200, 900), 90, times = 1)
        assertTrue("one glance is never read", offered.isEmpty())
        analyzer.lookAt(buffer, PixelWindow(0, 0, 1200, 900), 90, times = 5)
        assertTrue(offered.isNotEmpty())
        assertEquals("full resolution, upright", 900 to 1200, offered.first())
        assertTrue(offeredPixels.all { it == 0 })
        assertEquals(0, lost)
    }

    @Test fun aTableWithoutACardIsNeverOffered() {
        analyzer().lookAt(sensorBuffer(PhotographedCard.bitmap(quad = null)), PixelWindow(0, 0, 1200, 900), 90, times = 8)
        assertTrue(offered.isEmpty())
        assertTrue(seen.all { it.card == null && it.detectedAreaRatio == null })
        assertTrue(lost > 0)
    }

    @Test fun aSlowPhoneShowsTheBracketsButLeavesReadingToTheShutter() {
        val slow = LiveScanFrameAnalyzer(
            ports = LiveScanPorts(
                { argb, w, h -> now += LiveScanPace.SLOWEST_AUTO_MILLIS + 1; processor.findCard(argb, w, h) }, reader,
            ),
            clockMillis = { now },
            onSignals = { seen += it },
        )
        slow.lookAt(PhotographedCard.bitmap(), PixelWindow(0, 0, 900, 1200), 0, times = 8)
        assertTrue(seen.last().card!!.steady)
        assertTrue(offered.isEmpty())
    }

    @Test fun bracketsGlideOntoTheCornersAndNeverJump() {
        val guide = listOf(PointD(.1, .1), PointD(.9, .1), PointD(.9, .9), PointD(.1, .9))
        val card = listOf(PointD(.3, .3), PointD(.7, .32), PointD(.72, .8), PointD(.28, .78))
        assertEquals("the first drawn frame has not moved", guide, glideBrackets(guide, card, 0.0))
        var at = guide
        var left = CardQuadGeometry.largestShift(at, card)
        repeat(40) {
            val next = glideBrackets(at, card, 16.0)
            assertTrue(CardQuadGeometry.largestShift(at, next) < 0.06)
            val remaining = CardQuadGeometry.largestShift(next, card)
            assertTrue(remaining < left)
            at = next
            left = remaining
        }
        assertTrue("settled within 640 ms: $left", left < 0.001)
    }

    @Test fun bracketArmsLieOnTheCardsOwnSides() {
        val tilted = listOf(PointD(100.0, 100.0), PointD(500.0, 140.0), PointD(460.0, 700.0), PointD(140.0, 660.0))
        val arms = bracketArms(tilted)
        assertEquals(tilted, arms.map { it.second })
        arms.forEachIndexed { i, (start, corner, end) ->
            for ((tip, to) in listOf(start to tilted[(i + 3) % 4], end to tilted[(i + 1) % 4])) {
                val cross = (tip.x - corner.x) * (to.y - corner.y) - (tip.y - corner.y) * (to.x - corner.x)
                assertEquals(0.0, cross, 1e-6)
                assertTrue(OpeningQuad.dist(tip, corner) in 1.0..0.2 * OpeningQuad.dist(to, corner))
            }
        }
    }

    @Test fun boundsAndPatchesStayInsideTheFrame() {
        val wide = listOf(PointD(-5.0, -5.0), PointD(90.0, 2.0), PointD(120.0, 70.0), PointD(3.0, 60.0))
        assertEquals(PixelWindow(0, 0, 100, 50), liveScanBounds(wide, 100, 50))
        assertEquals(1, liveScanBounds(List(4) { PointD(100.0, 50.0) }, 100, 50).width)
        assertEquals(PixelWindow(80, 0, 20, 20), liveScanPatch(PointD(99.0, 1.0), 20, 100, 50))
        assertEquals(PixelWindow(25, 0, 50, 50), liveScanPatch(PointD(50.0, 25.0), 400, 100, 50))
    }

    @Test fun theStillsCropTurnsUprightWithIt() {
        // 4000x3000 sensor still; the viewfinder shows columns 500..3500.
        fun turned(rotation: Int) = FrameWindow.upright(500, 0, 3500, 1500, 4000, 3000, rotation)
        assertEquals(FrameWindow(.125f, 0f, .875f, .5f), turned(0))
        assertEquals(FrameWindow(.5f, .125f, 1f, .875f), turned(90))
        assertEquals(FrameWindow(.125f, .5f, .875f, 1f), turned(180))
        assertEquals(FrameWindow(0f, .125f, .5f, .875f), turned(270))
        assertEquals(FrameWindow.WHOLE, FrameWindow.upright(0, 0, 0, 0, 4000, 3000, 90))
        assertEquals(FrameWindow.WHOLE, FrameWindow.upright(0, 0, 5000, 3000, 4000, 3000, 90))
    }

    @Test fun theCardFinderAnswersOnlyForACard() {
        val card = PhotographedCard.bitmap()
        assertCorners(
            PhotographedCard.STRAIGHT.map { PointD(it.x / 900, it.y / 1200) },
            processor.findCard(PhotographedCard.argb(card), 900, 1200)!!.map { PointD(it.x / 900, it.y / 1200) },
        )
        assertNull(processor.findCard(PhotographedCard.argb(PhotographedCard.bitmap(null)), 900, 1200))
        assertNull(
            "no localizer, no card",
            FrozenMatcherS3StillProcessor(FrozenMatcherS3StillProcessor.Role.RECIPIENT)
                .findCard(PhotographedCard.argb(card), 900, 1200),
        )
        assertNotNull(card)
        assertFalse(card.isRecycled)
    }
}
