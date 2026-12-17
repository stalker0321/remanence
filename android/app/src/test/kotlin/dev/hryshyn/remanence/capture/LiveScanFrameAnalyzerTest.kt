package dev.hryshyn.remanence.capture

import org.junit.Assert.assertEquals
import org.junit.Test

class LiveScanFrameAnalyzerTest {

    @Test fun visibleWindowIsTheViewportCropInBufferCoordinates() {
        // 4:3 sensor buffer, 16:9-ish viewport crop: framing is read on what the preview shows.
        assertEquals(
            PixelWindow(0, 60, 640, 360),
            liveScanVisibleWindow(PixelWindow(0, 60, 640, 360), 640, 480),
        )
    }

    @Test fun visibleWindowIsClampedToTheBuffer() {
        assertEquals(
            PixelWindow(0, 0, 600, 480),
            liveScanVisibleWindow(PixelWindow(-10, -5, 610, 600), 640, 480),
        )
    }

    @Test fun anEmptyOrOutsideCropFallsBackToTheWholeBuffer() {
        assertEquals(PixelWindow(0, 0, 640, 480), liveScanVisibleWindow(PixelWindow(0, 0, 0, 0), 640, 480))
        assertEquals(PixelWindow(0, 0, 640, 480), liveScanVisibleWindow(PixelWindow(700, 500, 10, 10), 640, 480))
    }

    @Test fun downscaleBringsTheLongEdgeToTheAnalysisSizeAndNeverUpscales() {
        assertEquals(0.25f, liveScanDownscale(1280, 720), 1e-6f)
        assertEquals(0.25f, liveScanDownscale(720, 1280), 1e-6f)
        assertEquals(1f, liveScanDownscale(200, 100), 0f)
        assertEquals(1f, liveScanDownscale(0, 0), 0f)
    }

    @Test fun sharpnessSquareSitsInTheCentreOfTheVisibleWindow() {
        assertEquals(PixelWindow(250, 210, 180, 180), liveScanCentreSquare(PixelWindow(0, 120, 680, 360)))
        assertEquals(PixelWindow(0, 0, 1, 1), liveScanCentreSquare(PixelWindow(0, 0, 1, 1)))
    }
}
