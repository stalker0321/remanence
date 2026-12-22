package dev.hryshyn.remanence.ui.motion

import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PostcardFlipFrameTest {
    private val screen = Size(1080f, 2200f)
    private val card = OpeningRect(240f, 600f, 840f, 1020f)

    @Test fun startsOnTheCardFaceUp() {
        val frame = flipFrame(0f, card, Rect(0f, 0f, 1080f, 2200f), screen, arrive = 0f)
        assertEquals(RevealPose.Rest, frame.pose)
        assertEquals(240f, frame.rect.left, 0.5f)
        assertEquals(600f, frame.rect.top, 0.5f)
    }

    @Test fun turnsOverMidwayAndEndsFullScreenAndDeveloped() {
        val sides = (0..100).map { flipFrame(it / 100f, card, null, screen).pose.backAlpha }
        assertEquals(listOf(0f, 1f), sides.distinct())
        assertTrue(sides.indexOf(1f) in 25..50)
        val end = flipFrame(1f, card, null, screen)
        assertEquals(RevealPose.Finished, end.pose)
        assertEquals(Rect(0f, 0f, 1080f, 2200f), end.rect)
        assertEquals(1f, end.expand, 0f)
        assertEquals(1f, end.develop, 0f)
        assertEquals(1f, end.coverScale(screen), 0f)
    }

    @Test fun cardKeepsItsProportionsWhileTurning() {
        val mid = flipFrame(0.40f, card, null, screen)
        assertEquals(600f / 420f, mid.rect.width / mid.rect.height, 0.01f)
    }

    @Test fun cardIsMeasuredFromTheContainerOrigin() {
        val frame = flipFrame(0f, card, Rect(0f, 100f, 1080f, 2300f), screen, arrive = 0f)
        assertEquals(500f, frame.rect.top, 0.5f)
    }

    @Test fun aCardWithoutAPlaceInTheScanTurnsInTheMiddle() {
        for (arrive in listOf(0f, 1f)) {
            val frame = flipFrame(0f, null, null, screen, arrive = arrive, ratio = 0.75f)
            assertEquals(screen.width / 2f, frame.rect.center.x, 0.5f)
            assertEquals(screen.height / 2f, frame.rect.center.y, 0.5f)
            assertEquals(0.75f, frame.rect.width / frame.rect.height, 0.001f)
        }
    }

    @Test fun hapticBeatsFollowTheTurnInOrderForEveryStyle() {
        for (style in PostcardRevealStyle.entries) {
            val stages = (0..1000).map { openingHapticStage(it / 1000f, style) }
            assertEquals("$style", listOf(0, 1, 2, 3), stages.distinct())
            assertEquals("$style", stages, stages.sorted())
        }
    }
}
