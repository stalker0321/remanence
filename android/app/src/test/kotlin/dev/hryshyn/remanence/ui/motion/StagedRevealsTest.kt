package dev.hryshyn.remanence.ui.motion

import android.graphics.Matrix
import android.graphics.RenderNode
import androidx.compose.ui.geometry.Rect
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

/** The coin, the swing and the leaf. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
class StagedRevealsTest {
    private val staged = listOf(PostcardRevealStyle.COIN_SPIN, PostcardRevealStyle.TOP_SWING, PostcardRevealStyle.LEAF_FLOAT)

    private fun pose(style: PostcardRevealStyle, u: Float, room: CornerRoom = CornerRoom()) =
        PostcardRevealChoreography.pose(style, u, room = room)

    private fun frames(style: PostcardRevealStyle) = (0..3000).map { pose(style, it / 3000f) }

    private fun RevealPose.side() = if (backAlpha == 1f) "card" else if (showingPaperBack) "paper" else "face"

    private class Sample(val style: PostcardRevealStyle, val u: Float, val side: String, vararg val numbers: Float)

    /** The same table as STAGED_SAMPLES in the site's android-parity.test.ts. */
    private val samples = listOf(
        Sample(PostcardRevealStyle.COIN_SPIN, 0.08f, "face", -11.9730f, -2.0293f, -0.4784f, 0.0000f, -0.0166f, 0.6976f, 0.0564f, 0.1200f, -0.0853f, 0.7879f),
        Sample(PostcardRevealStyle.COIN_SPIN, 0.2f, "paper", 152.4148f, 26.4920f, 147.7952f, 0.0135f, 0.0173f, 0.5520f, 0.1202f, 0.5550f, -0.5653f, -0.2026f),
        Sample(PostcardRevealStyle.COIN_SPIN, 0.4f, "card", -18.7587f, -62.5675f, -28.1223f, -0.0162f, 0.0207f, 0.6120f, 0.1020f, 0.6141f, 0.0444f, 0.1217f),
        Sample(PostcardRevealStyle.COIN_SPIN, 0.7f, "card", -21.0548f, -6.0995f, -2.8874f, 0.0213f, -0.0162f, 0.6469f, 0.1184f, 0.4070f, -0.1359f, 0.1013f),
        Sample(PostcardRevealStyle.COIN_SPIN, 0.85f, "card", -2.1399f, 1.9486f, 0.0369f, 0.0000f, -0.0000f, 1.0088f, 0.0100f, 0.0152f, -0.0138f, 1.5788f),
        Sample(PostcardRevealStyle.TOP_SWING, 0.1f, "face", 32.7145f, 0.0000f, 0.0000f, 0.0000f, 0.2266f, 0.8183f, 0.2626f, 0.4719f, 0.1374f, 1.2278f),
        Sample(PostcardRevealStyle.TOP_SWING, 0.3f, "paper", -160.2433f, 0.0000f, -2.1969f, 0.0000f, 0.6407f, 0.7000f, 0.2349f, 0.0909f, -0.0321f, -1.0334f),
        Sample(PostcardRevealStyle.TOP_SWING, 0.36f, "paper", -230.2216f, 0.0000f, -1.4750f, 0.0000f, 0.5957f, 0.7000f, 0.3432f, 0.3415f, 0.1844f, -0.3881f),
        Sample(PostcardRevealStyle.TOP_SWING, 0.45f, "card", -389.2247f, 0.0000f, 0.9357f, 0.0000f, 0.3695f, 0.7000f, 0.1924f, 0.5266f, -0.1171f, 0.7061f),
        Sample(PostcardRevealStyle.TOP_SWING, 0.8f, "card", -361.2932f, 0.0000f, -0.8185f, 0.0000f, 0.0148f, 0.9874f, 0.1562f, 0.1981f, 0.0144f, 1.4947f),
        Sample(PostcardRevealStyle.LEAF_FLOAT, 0.1f, "face", 8.9884f, 35.3042f, 5.4256f, 0.0000f, -0.0256f, 1.0759f, 0.1509f, 0.2088f, -0.0585f, 1.5509f),
        Sample(PostcardRevealStyle.LEAF_FLOAT, 0.25f, "paper", -170.9854f, 20.0942f, 171.0196f, -0.0834f, -0.1351f, 0.8127f, 0.1842f, 0.4643f, -0.1795f, 0.9572f),
        Sample(PostcardRevealStyle.LEAF_FLOAT, 0.45f, "paper", -153.7331f, -72.3223f, -174.1833f, 0.0205f, -0.1171f, 0.8014f, 0.2415f, 0.4294f, 0.0616f, 1.0514f),
        Sample(PostcardRevealStyle.LEAF_FLOAT, 0.6f, "card", 3.2021f, -4.6258f, -9.1506f, 0.0839f, -0.0776f, 0.8175f, 0.2095f, 0.2302f, 0.1582f, 1.0736f),
        Sample(PostcardRevealStyle.LEAF_FLOAT, 0.9f, "card", 0.3463f, 0.7216f, 1.3501f, -0.0008f, 0.0082f, 1.0097f, 0.0097f, 0.0289f, -0.0356f, 1.6028f),
    )

    @Test fun posesAreTheSameAsOnTheSite() {
        val room = CornerRoom(aspect = 0.625f, side = 0.6f, above = 0.1f, below = 0.2f)
        for (sample in samples) {
            val pose = pose(sample.style, sample.u, room)
            val ground = pose.ground!!
            val actual = listOf(
                pose.rotationX, pose.rotationY, pose.rotationZ, pose.translationX, pose.translationY, pose.scale,
                ground.x, ground.y, ground.downX, ground.downY,
            )
            // u is a Float here: a fast spin is off by a few thousandths of a degree.
            actual.forEachIndexed { i, value -> assertEquals("${sample.style} ${sample.u} #$i", sample.numbers[i], value, if (i < 3) 0.02f else 0.001f) }
            assertEquals("${sample.style} ${sample.u}", sample.side, pose.side())
        }
    }

    @Test fun theRealBackGoesByOnEveryTurnAndThePhotoNeverComesBack() {
        fun order(style: PostcardRevealStyle) =
            frames(style).map { it.side() }.fold(emptyList<String>()) { seen, side -> if (seen.lastOrNull() == side) seen else seen + side }
        assertEquals(listOf("face", "paper", "card", "paper", "card", "paper", "card"), order(PostcardRevealStyle.COIN_SPIN))
        assertEquals(listOf("face", "paper", "card"), order(PostcardRevealStyle.TOP_SWING))
        assertEquals(listOf("face", "paper", "card"), order(PostcardRevealStyle.LEAF_FLOAT))
        for (style in staged) assertTrue(style.showsPaperBack)
        // The print is mirrored about the axis it comes round.
        assertEquals(listOf(false, true, false), staged.map { it.turnsOverTop })
    }

    @Test fun paperShowsExactlyWhileTheCardFacesAway() {
        for (style in staged) for (pose in frames(style)) {
            val facing = cos(pose.rotationX * PI / 180) * cos(pose.rotationY * PI / 180)
            assertEquals("$style", facing < 0, pose.showingPaperBack)
        }
    }

    @Test fun theBackIsUprightAboveTheBarAtTheTopOfTheSwing() {
        val top = frames(PostcardRevealStyle.TOP_SWING).minBy { abs(it.rotationX + 180f) }
        assertTrue(top.showingPaperBack)
        assertEquals(0f, top.pivotY, 0f)
        assertTrue(top.translationY > 0.5f)
    }

    @Test fun theyMoveWithoutAJumpAndLandFlatWithTheShadowBackUnderTheCard() {
        for (style in staged) {
            for ((a, b) in frames(style).zipWithNext()) {
                assertEquals("$style", a.translationX, b.translationX, 0.012f)
                assertEquals("$style", a.translationY, b.translationY, 0.012f)
                assertEquals("$style", a.scale, b.scale, 0.012f)
                val from = a.ground ?: continue
                val to = b.ground ?: continue
                assertTrue("$style", hypot(from.x - to.x, from.y - to.y) < 0.03f)
            }
            val rect = Rect(100f, 100f, 460f, 740f)
            val landed = pose(style, 0.9999f)
            assertNotNull(landed.ground)
            val resting = shadowOutline(rect, RevealPose.Finished)
            shadowOutline(rect, landed).forEachIndexed { i, value -> assertEquals("$style", resting[i], value, 1f) }
            assertEquals(RevealPose.Finished, pose(style, 1f))
        }
    }

    @Test fun aHigherCardHasASofterFainterShadow() {
        val low = cardShadow(1f, 1f)
        val high = cardShadow(1f, 1f, height = 1f)
        assertTrue(high.blur > low.blur)
        assertTrue(high.alpha < low.alpha)
        val drift = frames(PostcardRevealStyle.LEAF_FLOAT).mapNotNull { it.ground }
        assertTrue(drift.maxOf { it.height } > 0.95f)
        assertTrue(drift.last().height < 0.01f)
    }

    @Test fun reducedMotionThrowsNoTravellingShadow() {
        for (style in staged) for (u in listOf(0.1f, 0.5f, 0.9f)) {
            val pose = PostcardRevealChoreography.pose(style, u, reducedMotion = true)
            assertEquals(RevealPose(backAlpha = pose.backAlpha), pose)
            assertNull(pose.ground)
        }
    }

    /** These poses turn about all three axes at once, so the platform has to compose them as CSS does: Z, then Y, then X. */
    @Test fun theLayerComposesTheAnglesAsTheSiteDoes() {
        val far = 1_000_000f
        for (style in staged) for (i in 1..40) {
            val pose = pose(style, i / 41f)
            val node = RenderNode("card").apply {
                setPosition(0, 0, 360, 640)
                setPivotX(180f)
                setPivotY(320f)
                setRotationX(pose.rotationX)
                setRotationY(pose.rotationY)
                setRotationZ(pose.rotationZ)
                setCameraDistance(far)
            }
            val points = floatArrayOf(360f, 320f, 180f, 640f)
            Matrix().also { node.getMatrix(it) }.mapPoints(points)
            val x = pose.rotationX * PI / 180
            val y = pose.rotationY * PI / 180
            val z = pose.rotationZ * PI / 180
            val expected = listOf(
                180 + 180 * cos(z) * cos(y),
                320 + 180 * (sin(z) * cos(x) + cos(z) * sin(y) * sin(x)),
                180 - 320 * sin(z) * cos(y),
                320 + 320 * (cos(z) * cos(x) - sin(z) * sin(y) * sin(x)),
            )
            expected.forEachIndexed { p, value -> assertEquals("$style $i #$p", value, points[p].toDouble(), 0.5) }
        }
    }
}
