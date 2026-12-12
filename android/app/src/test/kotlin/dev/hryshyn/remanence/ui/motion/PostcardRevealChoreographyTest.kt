package dev.hryshyn.remanence.ui.motion

import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PostcardRevealChoreographyTest {
    private val styles = PostcardRevealStyle.entries
    private val steps = (0..200).map { it / 200f }

    private fun RevealPose.assertFinite() {
        listOf(rotationX, rotationY, rotationZ, translationX, translationY, scale, lift, sheen, pivotY, backAlpha)
            .forEach { assertTrue(it.isFinite()) }
    }

    @Test fun poolHasFiveStylesAllReachableBySeed() {
        assertEquals(5, styles.size)
        val reached = (0 until 200).map { PostcardRevealStyle.forSeed("capsule-$it") }.toSet()
        assertEquals(styles.toSet(), reached)
        assertEquals(styles.toSet(), (-10L..10L).map { PostcardRevealStyle.forIndex(it) }.toSet())
    }

    @Test fun selectionIsDeterministicAndDefaultsGracefully() {
        assertEquals(PostcardRevealStyle.forSeed("abc"), PostcardRevealStyle.forSeed("abc"))
        assertEquals(PostcardRevealStyle.MAGNETIC_TURN, PostcardRevealStyle.forSeed(null))
    }

    @Test fun everyStyleRestsDeadFlatAtBothEnds() {
        for (style in styles) for (reduced in listOf(false, true)) for (p in listOf(0f, 1f)) {
            val pose = PostcardRevealChoreography.pose(style, p, reduced)
            assertEquals(0f, pose.rotationX, 0f)
            assertEquals(0f, pose.rotationY, 0f)
            assertEquals(0f, pose.rotationZ, 0f)
            assertEquals(0f, pose.translationX, 0f)
            assertEquals(0f, pose.translationY, 0f)
            assertEquals(1f, pose.scale, 0f)
            assertEquals(0f, pose.sheen, 0f)
            pose.assertFinite()
        }
    }

    @Test fun cardStartsOnFaceAndEndsOnCapsule() {
        for (style in styles) {
            assertEquals(0f, PostcardRevealChoreography.pose(style, 0f).backAlpha, 0f)
            assertEquals(1f, PostcardRevealChoreography.pose(style, 1f).backAlpha, 0f)
        }
    }

    @Test fun poseStaysFiniteAndMoves() {
        for (style in styles) {
            var moved = false
            for (p in steps) {
                val pose = PostcardRevealChoreography.pose(style, p)
                pose.assertFinite()
                if (pose.rotationX != 0f || pose.rotationY != 0f) moved = true
            }
            assertTrue("$style never moves", moved)
        }
    }

    @Test fun sheenOnlyWhileMoving() {
        for (style in styles) for (p in steps) {
            val sheen = PostcardRevealChoreography.pose(style, p).sheen
            if (p < 0.05f || p > 0.95f) assertEquals(0f, sheen, 0f) else assertTrue(sheen > 0f)
        }
    }

    @Test fun twirlIsSlowedDownByOnePointTwo() {
        assertEquals(1560, PostcardRevealStyle.DIAGONAL_TWIRL.durationMs)
        assertEquals(1300 * 1.2, PostcardRevealStyle.DIAGONAL_TWIRL.durationMs.toDouble(), 1.0)
    }

    @Test fun twirlBreathesAtMinusFiveThenOvershootsSix() {
        val breath = PostcardRevealChoreography.pose(PostcardRevealStyle.DIAGONAL_TWIRL, 228f / 1560f)
        assertEquals(-5f, breath.rotationX, 0.01f)
        val over = (0..1000).map { 1224f / 1560f + it / 1000f * (1f - 1224f / 1560f) }
            .maxOf { PostcardRevealChoreography.pose(PostcardRevealStyle.DIAGONAL_TWIRL, it).rotationX }
        assertTrue(over in 365f..367f)
        val peak = (0..1000).maxOf { PostcardRevealChoreography.pose(PostcardRevealStyle.DIAGONAL_TWIRL, it / 1000f).rotationX }
        assertTrue(peak >= 360f)
    }

    @Test fun pitchTipsUpFromTheBottomEdge() {
        val mid = PostcardRevealChoreography.pose(PostcardRevealStyle.PITCH_LIFT_X, 0.5f)
        assertTrue(mid.rotationX < -30f)
        assertEquals(1f, mid.pivotY, 0f)
    }

    @Test fun reducedMotionNeverRotatesOrTravels() {
        for (style in styles) for (p in steps) {
            val pose = PostcardRevealChoreography.pose(style, p, reducedMotion = true)
            assertEquals(0f, pose.rotationX, 0f)
            assertEquals(0f, pose.rotationY, 0f)
            assertEquals(0f, pose.rotationZ, 0f)
            assertEquals(0f, pose.translationX, 0f)
            assertEquals(0f, pose.translationY, 0f)
            assertEquals(1f, pose.scale, 0f)
            assertTrue(pose.backAlpha in 0f..1f)
        }
    }

    @Test fun flipFrameCarriesPoseAndSettlesFlat() {
        val screen = Size(1080f, 2200f)
        val card = OpeningRect(240f, 600f, 840f, 1020f)
        for (style in styles) {
            val end = flipFrame(1f, card, Rect(0f, 0f, 1080f, 2200f), screen, style)
            assertEquals(0f, end.pose.rotationX, 0f)
            assertEquals(0f, end.pose.rotationY, 0f)
            assertEquals(0f, end.pose.rotationZ, 0f)
            assertEquals(1f, end.pose.scale, 0f)
            assertEquals(1f, end.pose.backAlpha, 0f)
            val start = flipFrame(0f, card, Rect(0f, 0f, 1080f, 2200f), screen, style)
            assertEquals(0f, start.pose.rotationX, 0f)
            assertEquals(0f, start.pose.backAlpha, 0f)
        }
    }
}
