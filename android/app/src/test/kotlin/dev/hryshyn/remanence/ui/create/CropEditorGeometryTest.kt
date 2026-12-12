package dev.hryshyn.remanence.ui.create

import dev.hryshyn.remanence.ui.collage.CropTransform
import dev.hryshyn.remanence.ui.collage.NormalizedCrop
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CropEditorGeometryTest {
    private val base = NormalizedCrop(.2, .1, .4, .6)
    private val identity = CropTransform(1.0, 0.0, 0.0)

    @Test
    fun draggingWindowShiftsInGestureDirection() {
        val transform = requireNotNull(CropEditorGeometry.gesture(base, identity, .15, .1, 1.0, .4, .4))
        val window = requireNotNull(CropEditorGeometry.window(base, transform))
        assertEquals(.35, window.x, 1e-9)
        assertEquals(.2, window.y, 1e-9)
        assertEquals(.4, window.width, 1e-9)
        assertEquals(.6, window.height, 1e-9)
    }

    @Test
    fun dragCanReachBothSourceEdgesButCannotEscapeThem() {
        for (delta in listOf(-100.0, 100.0)) {
            val transform = requireNotNull(CropEditorGeometry.gesture(base, identity, delta, delta, 1.0, .4, .4))
            val window = requireNotNull(CropEditorGeometry.window(base, transform))
            assertEquals(if (delta < 0) 0.0 else .6, window.x, 1e-9)
            assertEquals(if (delta < 0) 0.0 else .4, window.y, 1e-9)
        }
    }

    @Test
    fun pinchPreservesTheSourcePointUnderTheCentroid() {
        val transform = requireNotNull(CropEditorGeometry.gesture(base, identity, 0.0, 0.0, 1.2, .3, .25))
        val window = requireNotNull(CropEditorGeometry.window(base, transform))
        // The point 25% along either crop axis must stay under the pinch centroid.
        assertEquals(.3, window.x + window.width * .25, 1e-9)
        assertEquals(.25, window.y + window.height * .25, 1e-9)
        assertEquals(base.width / base.height, window.width / window.height, 1e-9)
        assertEquals(base.width / 1.2, window.width, 1e-9)
    }

    @Test
    fun pinchInRecoversAreaOutsideInitialCropAndStopsAtSourceBounds() {
        val transform = requireNotNull(CropEditorGeometry.gesture(base, identity, 0.0, 0.0, .1, .4, .4))
        val window = requireNotNull(CropEditorGeometry.window(base, transform))
        assertEquals(.6, transform.z, 1e-9)
        assertEquals(1.0, window.height, 1e-9)
        assertEquals(0.0, window.y, 1e-9)
        assertTrue(window.width > base.width)
    }

    @Test
    fun repeatedGesturesAccumulateWithoutChangingAspect() {
        var transform = identity
        repeat(10) {
            transform = requireNotNull(CropEditorGeometry.gesture(base, transform, .01, .005, 1.01, .4, .4))
        }
        val window = requireNotNull(CropEditorGeometry.window(base, transform))
        assertEquals(Math.pow(1.01, 10.0), transform.z, 1e-9)
        assertTrue(window.x > base.x)
        assertEquals(base.width / base.height, window.width / window.height, 1e-9)
    }

    @Test
    fun invalidInputsAreRejectedAndExtremeFiniteValuesStayBounded() {
        assertNull(CropEditorGeometry.clamp(base, CropTransform(Double.NaN, 0.0, 0.0)))
        assertNull(CropEditorGeometry.gesture(base, identity, 0.0, 0.0, 0.0, .5, .5))
        assertNull(CropEditorGeometry.clamp(base.copy(width = -1.0), identity))
        val transform = requireNotNull(CropEditorGeometry.clamp(base, CropTransform(500.0, 1e6, -1e6)))
        val window = requireNotNull(CropEditorGeometry.window(base, transform))
        assertEquals(1.25, transform.z, 1e-9)
        assertTrue(window.x >= -1e-9 && window.y >= -1e-9)
        assertTrue(window.x + window.width <= 1.000000001)
        assertTrue(window.y + window.height <= 1.000000001)
    }

    private val frame = CropEditorGeometry.frameRect(300.0, 500.0, base.width / base.height, 20.0)

    @Test
    fun frameIsCenteredHasSlotAspectAndLeavesVisibleMargin() {
        assertEquals(base.width / base.height, frame.width / frame.height, 1e-9)
        assertEquals((300 - frame.width) / 2, frame.left, 1e-9)
        assertEquals((500 - frame.height) / 2, frame.top, 1e-9)
        assertTrue(frame.left >= 20.0 - 1e-9 && frame.top >= 20.0 - 1e-9)
        assertTrue(frame.width <= 300 * .84 + 1e-9)
    }

    @Test
    fun photoRectAlignsRetainedWindowPixelForPixelWithFrame() {
        val retained = requireNotNull(CropEditorGeometry.window(base,
            requireNotNull(CropEditorGeometry.clamp(base, CropTransform(1.2, 10.0, -5.0)))))
        val photo = CropEditorGeometry.photoRect(frame, retained)
        assertEquals(frame.left, photo.left + retained.x * photo.width, 1e-6)
        assertEquals(frame.top, photo.top + retained.y * photo.height, 1e-6)
        assertEquals(frame.width, retained.width * photo.width, 1e-6)
        assertEquals(frame.height, retained.height * photo.height, 1e-6)
    }

    @Test
    fun draggingFingerRightMovesPhotoRightAndWindowLeft() {
        val start = requireNotNull(CropEditorGeometry.clamp(base, CropTransform(1.0, 0.0, 0.0)))
        val before = requireNotNull(CropEditorGeometry.window(base, start))
        val photoBefore = CropEditorGeometry.photoRect(frame, before)
        val next = requireNotNull(CropEditorGeometry.panPhoto(base, start, 12.0, 20.0, frame))
        val after = requireNotNull(CropEditorGeometry.window(base, next))
        val photoAfter = CropEditorGeometry.photoRect(frame, after)
        assertEquals(before.x - 12.0 / photoBefore.width, after.x, 1e-9)
        assertEquals(before.y - 20.0 / photoBefore.height, after.y, 1e-9)
        assertEquals(photoBefore.left + 12.0, photoAfter.left, 1e-6)
        assertEquals(photoBefore.top + 20.0, photoAfter.top, 1e-6)
    }

    @Test
    fun photoNeverPullsInsideFrame() {
        for (pan in listOf(-1e5, 1e5)) {
            var t = requireNotNull(CropEditorGeometry.clamp(base, CropTransform(1.1, 0.0, 0.0)))
            t = requireNotNull(CropEditorGeometry.panPhoto(base, t, pan, pan, frame))
            val w = requireNotNull(CropEditorGeometry.window(base, t))
            val p = CropEditorGeometry.photoRect(frame, w)
            assertTrue(p.left <= frame.left + 1e-6 && p.top <= frame.top + 1e-6)
            assertTrue(p.left + p.width >= frame.left + frame.width - 1e-6)
            assertTrue(p.top + p.height >= frame.top + frame.height - 1e-6)
        }
    }

    @Test
    fun pinchKeepsPhotoPointUnderFingers() {
        val start = requireNotNull(CropEditorGeometry.clamp(base, CropTransform(1.0, 0.0, 0.0)))
        val w0 = requireNotNull(CropEditorGeometry.window(base, start))
        val p0 = CropEditorGeometry.photoRect(frame, w0)
        val cx = frame.left + frame.width * .3
        val cy = frame.top + frame.height * .6
        val srcX = (cx - p0.left) / p0.width
        val srcY = (cy - p0.top) / p0.height
        val next = requireNotNull(CropEditorGeometry.pinch(base, start, 1.2, Offset2(cx, cy), frame))
        val w1 = requireNotNull(CropEditorGeometry.window(base, next))
        val p1 = CropEditorGeometry.photoRect(frame, w1)
        assertEquals(1.2, next.z, 1e-9)
        assertEquals(cx, p1.left + srcX * p1.width, 1e-6)
        assertEquals(cy, p1.top + srcY * p1.height, 1e-6)
    }
}
