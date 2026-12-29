package dev.hryshyn.remanence.ui.create

import dev.hryshyn.remanence.ui.collage.SlotFraming
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The site's `slot-gesture.test.ts` pins the same rules. */
class SlotGestureTest {
    @Test fun aTapOpensMovesOnOrLetsGoAndNeverSwaps() {
        assertEquals(SlotTap.OPEN, slotTap(-1, 1))
        assertEquals(SlotTap.OPEN, slotTap(1, 2))
        assertEquals(SlotTap.CLOSE, slotTap(1, 1))
        assertEquals(SlotTap.CLOSE, slotTap(1, -1))
        assertEquals(SlotTap.NONE, slotTap(-1, -1))
    }

    @Test fun onlyTwoPhotosTradeAndNeverTheVideo() {
        assertTrue(canSwap(0, 2, null))
        assertTrue(canSwap(0, 2, 1))
        assertFalse(canSwap(0, 1, 1))
        assertFalse(canSwap(1, 0, 1))
        assertFalse(canSwap(0, 0, null))
        assertFalse(canSwap(0, -1, null))
        // What the gesture allows is what the layout accepts.
        for (from in 0..2) for (to in 0..2) for (video in listOf(null, 0, 1, 2)) {
            assertEquals(SlotFraming.swapSeats(listOf(0, 1, 2), from, to, video) != null, canSwap(from, to, video))
        }
    }

    @Test fun aLiftedPhotoNeverHidesWhereItIsGoing() {
        assertEquals(1.05f, liftScale(117, 120), 0f)
        assertEquals(165f, liftScale(342, 248) * 342, 0.01f)
    }

    @Test fun theRailRunsFromOneToTheMostAFrameAllowsWithANotchAtOne() {
        assertEquals(listOf(0.0, 0.5, 1.0, 1.0), listOf(1.0, 2.0, SlotFraming.ZOOM_MAX, SlotFraming.ZOOM_SLACK).map(::railOfZoom))
        assertEquals(listOf(1.0, 1.0, 1.0, 2.0, SlotFraming.ZOOM_MAX), listOf(-1.0, 0.0, 0.02, 0.5, 4.0).map(::zoomOfRail))
        assertTrue(entersDetent(1.4, 1.0))
        assertFalse(entersDetent(1.0, 1.0))
        assertFalse(entersDetent(1.4, 1.2))
    }
}
