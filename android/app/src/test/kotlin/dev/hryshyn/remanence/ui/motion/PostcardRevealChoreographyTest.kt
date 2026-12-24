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

    @Test fun poolHasSevenTurningStylesAllReachableBySeed() {
        // The site's REVEAL_STYLES: the same names in the same order, so a seed picks the same turn.
        assertEquals(
            listOf("MAGNETIC_TURN", "PITCH_LIFT_X", "DIAGONAL_TWIRL", "CORNER_HANG", "COIN_SPIN", "TOP_SWING", "LEAF_FLOAT"),
            styles.map { it.name },
        )
        assertEquals(listOf(1500, 1650, 1950, 2125, 3125, 3063, 3750), styles.map { it.durationMs })
        val reached = (0 until 200).map { PostcardRevealStyle.forSeed("capsule-$it") }.toSet()
        assertEquals(styles.toSet(), reached)
        assertEquals(styles.toSet(), (-10L..10L).map { PostcardRevealStyle.forIndex(it) }.toSet())
    }

    @Test fun selectionIsSpreadOverAll() {
        val counts = (0 until 6000).groupingBy { PostcardRevealStyle.forSeed("capsule-$it") }.eachCount()
        for (style in styles) assertTrue("$style ${counts[style]}", counts.getValue(style) in 650..1080)
    }

    private fun corner(ms: Float, room: CornerRoom = CornerRoom()) =
        PostcardRevealChoreography.pose(PostcardRevealStyle.CORNER_HANG, ms / 1700f, room = room)

    @Test fun cornerHangSwingsUntilTheDiagonalIsPlumb() {
        assertEquals(2125, PostcardRevealStyle.CORNER_HANG.durationMs)
        assertEquals(1f, corner(100f).pivotX, 0f)
        assertEquals(0f, corner(100f).pivotY, 0f)
        assertEquals(0f, corner(100f).rotationZ, 0f)
        assertTrue((200..700 step 5).minOf { corner(it.toFloat()).rotationZ } < -35f)
        // Still swinging a little around the plumb angle at 1000 ms.
        assertEquals(-29.36f, corner(1000f).rotationZ, 1f)
        assertEquals(-0.5f, corner(1000f).translationX, 0.001f)
        assertEquals(-0.085f, corner(1000f).translationY, 0.001f)
        assertEquals(0.865f, corner(1000f).scale, 0.001f)
        assertEquals(45f / 29.36f, corner(1000f, CornerRoom(aspect = 1f)).rotationZ / corner(1000f).rotationZ, 0.01f)
    }

    @Test fun cornerHangFlipsThroughThePaperBack() {
        for (ms in 1..1699) {
            val pose = corner(ms.toFloat())
            val angle = pose.rotationY
            assertEquals(angle >= 90f && angle < 270f, pose.showingPaperBack)
            assertEquals(if (angle >= 270f) 1f else 0f, pose.backAlpha, 0f)
        }
        assertTrue(corner(720f).showingPaperBack)
    }

    @Test fun cornerHangSettlesFlatWithoutAJump() {
        val end = corner(1699.9f)
        assertEquals(360f, end.rotationY, 0.01f)
        assertEquals(0f, end.rotationZ, 0.01f)
        assertEquals(0f, end.translationX, 0.001f)
        assertEquals(0f, end.translationY, 0.001f)
        assertEquals(1f, end.scale, 0.001f)
        assertEquals(RevealPose.Finished, corner(1700f))
    }

    /** How square the card stands to the viewer: 1 flat, 0 on its edge. */
    private fun RevealPose.facing(): Float {
        val rad = Math.PI / 180
        return kotlin.math.abs(kotlin.math.cos(rotationX * rad) * kotlin.math.cos(rotationY * rad)).toFloat()
    }

    @Test fun everyStyleTurnsTheCardOverThroughItsEdge() {
        fun RevealPose.side() = if (backAlpha == 1f) "capsule" else if (showingPaperBack) "paper" else "face"
        for (style in styles) {
            val poses = (0..2000).map { PostcardRevealChoreography.pose(style, it / 2000f) }
            assertTrue("$style crossfades", poses.all { it.backAlpha == 0f || it.backAlpha == 1f })
            val changes = poses.zipWithNext().filter { (a, b) -> a.side() != b.side() }
            assertTrue("$style never turns over", changes.isNotEmpty())
            for ((_, after) in changes) assertTrue("$style swaps sides at ${after.facing()}", after.facing() < 0.05f)
        }
    }

    @Test fun halfTurnsNeverUnwind() {
        for (style in listOf(PostcardRevealStyle.MAGNETIC_TURN, PostcardRevealStyle.PITCH_LIFT_X)) {
            var last = 0f
            for (i in 0..800) {
                val pose = PostcardRevealChoreography.pose(style, i / 1000f)
                val turned = if (style == PostcardRevealStyle.PITCH_LIFT_X) pose.rotationX else pose.rotationY
                val angle = if (pose.backAlpha == 1f) turned + 180f else turned
                assertTrue("$style leans back at $i", angle >= last - 0.001f)
                last = angle
            }
            assertTrue(last > 170f)
        }
    }

    @Test fun everyStyleOpensOutOnlyAfterLandingFlat() {
        val screen = Size(1080f, 2200f)
        val card = OpeningRect(240f, 600f, 840f, 1020f)
        val origin = Rect(0f, 0f, 1080f, 2200f)
        for (style in styles) {
            for (i in 0..1000) {
                val t = i / 1000f
                val frame = flipFrame(t, card, origin, screen, style)
                if (t <= POSE_END) assertEquals(0f, frame.expand, 0f)
                if (frame.expand > 0f) assertEquals("$style", RevealPose.Finished, frame.pose)
            }
            val end = flipFrame(1f, card, origin, screen, style)
            assertEquals(origin, end.rect)
            assertEquals(1f, end.develop, 0f)
        }
        // A narrow margin around the card holds it smaller than the 0.865 of an open table.
        val hung = flipFrame(1000f / 2125f, card, origin, screen, PostcardRevealStyle.CORNER_HANG)
        assertTrue(hung.pose.scale < 0.865f)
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
        assertEquals(1300 * 1.2, PostcardRevealStyle.DIAGONAL_TWIRL.durationMs * POSE_END.toDouble(), 1.0)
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
