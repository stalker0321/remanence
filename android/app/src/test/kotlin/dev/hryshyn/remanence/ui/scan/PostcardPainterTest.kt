package dev.hryshyn.remanence.ui.scan

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import dev.hryshyn.remanence.capture.CapturedPostcard
import dev.hryshyn.remanence.capture.FrameWindow
import dev.hryshyn.remanence.capture.PhotoPlace
import dev.hryshyn.remanence.capture.ViewfinderBounds
import dev.hryshyn.remanence.core.recognition.PointD
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PostcardPainterTest {
    @Test
    fun coveringPhotoThatRoundsShortOfTheStageStillDraws() {
        // 1080x1440 scaled to cover 626x825 lands 6e-5 px short of the width.
        val photo = Bitmap.createBitmap(1080, 1440, Bitmap.Config.ARGB_8888)
        val postcard = CapturedPostcard(
            photo,
            listOf(PointD(140.0, 360.0), PointD(940.0, 360.0), PointD(940.0, 1000.0), PointD(140.0, 1000.0)),
        )
        val canvas = Canvas(Bitmap.createBitmap(626, 825, Bitmap.Config.ARGB_8888))
        val painter = PostcardPainter()
        for (lift in listOf(0f, 0.5f, 1f)) {
            painter.draw(canvas, Size(626f, 825f), postcard, lift, density = 2.75f)
        }
    }

    @Test
    fun theCardLiftsFromExactlyWhereTheViewfinderShowedIt() {
        val postcard = CapturedPostcard(
            Bitmap.createBitmap(900, 1200, Bitmap.Config.ARGB_8888),
            listOf(PointD(250.0, 316.0), PointD(650.0, 316.0), PointD(650.0, 884.0), PointD(250.0, 884.0)),
        )
        // The viewfinder showed the photo without its top and bottom twelfth, 1000 px wide at (40, 300).
        val bounds = ViewfinderBounds(40f, 300f, 1040f, 300f + 1000f * 1000 / 900, cornerPx = 60f)
        postcard.place = PhotoPlace(bounds, FrameWindow(0f, 100f / 1200, 1f, 1100f / 1200))
        val stageOrigin = Offset(70f, 520f)
        val laid = layPhoto(Size(900f, 825f), postcard, stageOrigin)
        assertEquals(bounds.left, stageOrigin.x + laid.x(0f), 0.01f)
        assertEquals(bounds.right, stageOrigin.x + laid.x(900f), 0.01f)
        assertEquals(bounds.top, stageOrigin.y + laid.y(100f), 0.01f)
        assertEquals(bounds.bottom, stageOrigin.y + laid.y(1100f), 0.01f)
        // A detected corner is where its bracket was: the same share of the viewfinder.
        assertEquals(bounds.top + (316f - 100f) / 1000f * bounds.height, stageOrigin.y + laid.y(316f), 0.01f)
        assertEquals(bounds.left + 250f / 900f * bounds.width, stageOrigin.x + laid.x(250f), 0.01f)
        val canvas = Canvas(Bitmap.createBitmap(900, 825, Bitmap.Config.ARGB_8888))
        for (lift in listOf(0f, 0.1f, 0.5f, 1f)) {
            PostcardPainter().draw(canvas, Size(900f, 825f), postcard, lift, density = 2.75f, stageOrigin = stageOrigin)
        }
    }
}
