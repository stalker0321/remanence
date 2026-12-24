package dev.hryshyn.remanence.ui.motion

import androidx.compose.animation.core.CubicBezierEasing
import kotlin.math.PI
import kotlin.math.atan
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.sin

/**
 * The pool of physical reveals of the recipient's postcard. Every style turns
 * the card right over, through its edge, so any seed gives a real flip; plain
 * tilts with a crossfade do not belong here. Each is a pure function from
 * progress to a [RevealPose]; at progress 0 and 1 every pose is exactly the
 * resting one (no rotation, no offset, scale 1).
 *
 * [durationMs] is the whole opening: the turn takes the first 0.8 of it
 * (`POSE_END`), then the card opens out to the full screen. The site's
 * `reveal.ts` has the same pool in the same order.
 */
enum class PostcardRevealStyle(val label: String, val durationMs: Int) {
    // 1200 ms of turning.
    MAGNETIC_TURN("01 · Магнитный переворот", 1500),
    // 1320 ms of turning.
    PITCH_LIFT_X("02 · Переворот по оси X", 1650),
    // 1560 ms of turning: Opus direction 01 (1.30 s), slowed down 1.2x.
    DIAGONAL_TWIRL("03 · Вертушка на двух пальцах", 1950),
    // 1700 ms of turning.
    CORNER_HANG("04 · За уголок", 2125),
    // 2500 ms of turning.
    COIN_SPIN("05 · Монета", 3125),
    // 2450 ms of turning.
    TOP_SWING("06 · Солнышко", 3063),
    // 3000 ms of turning.
    LEAF_FLOAT("07 · Лист", 3750),
    ;

    /** A whole turn: the card's back goes by before the capsule comes round. */
    val showsPaperBack: Boolean get() = this != MAGNETIC_TURN && this != PITCH_LIFT_X

    /** Turns about the horizontal axis (over its top edge) rather than like a page. */
    val turnsOverTop: Boolean get() = this == PITCH_LIFT_X || this == DIAGONAL_TWIRL || this == TOP_SWING

    companion object {
        /** Deterministic pick; no seed keeps the classic magnetic turn. */
        fun forSeed(seed: String?): PostcardRevealStyle =
            if (seed == null) MAGNETIC_TURN else forIndex(seed.hashCode().toLong())

        /** Rotates cleanly across any integer sequence, negatives included. */
        fun forIndex(index: Long): PostcardRevealStyle {
            val n = entries.size
            return entries[(((index % n) + n) % n).toInt()]
        }
    }
}

/**
 * The card's shadow laid on the table by a light above and to the left, all in
 * card widths: the centre ([x], [y]) from the resting card's centre, and where
 * the card's top edge (`right`) and left edge (`down`) fall. [height] (0..1) is
 * how far the card is above the table, which softens and thins the shadow.
 */
data class GroundShadow(
    val x: Float,
    val y: Float,
    val rightX: Float,
    val rightY: Float,
    val downX: Float,
    val downY: Float,
    val height: Float,
)

/**
 * One instant of the card's pose. Angles in degrees; [translationX] and
 * [translationY] in card widths / heights. [backAlpha] is how much of the
 * capsule (the card's back) shows instead of the printed face.
 */
data class RevealPose(
    val rotationX: Float = 0f,
    val rotationY: Float = 0f,
    val rotationZ: Float = 0f,
    val translationX: Float = 0f,
    val translationY: Float = 0f,
    val scale: Float = 1f,
    /** 0..1 height above the table: drives the cast shadow. */
    val lift: Float = 0f,
    /** Position 0..1 of the diagonal sheen across the card; 0 = no sheen. */
    val sheen: Float = 0f,
    /** Horizontal pivot of the rotation, 0 = left edge, 1 = right edge. */
    val pivotX: Float = 0.5f,
    /** Vertical pivot of the rotation, 0 = top edge, 1 = bottom edge. */
    val pivotY: Float = 0.5f,
    val backAlpha: Float = 0f,
    /** True while a full turn is facing backwards (90..270°): the card's own printed back goes by. */
    val showingPaperBack: Boolean = false,
    /** Where the shadow falls when the card really leaves the table; null = right under the card. */
    val ground: GroundShadow? = null,
) {
    /** The printed face is towards the viewer. */
    val showingFace: Boolean get() = backAlpha <= 0f && !showingPaperBack

    companion object {
        val Rest = RevealPose()
        val Finished = RevealPose(backAlpha = 1f)
    }
}

/**
 * The free space around the resting card, which the styles that travel have
 * to stay inside: [side] from the card's centre to the nearer screen edge in card
 * widths, [above] / [below] past the card's edges in card heights.
 */
data class CornerRoom(
    /** Card width / height: sets the angle at which the diagonal hangs plumb. */
    val aspect: Float = 9f / 16f,
    val side: Float = Float.POSITIVE_INFINITY,
    val above: Float = Float.POSITIVE_INFINITY,
    val below: Float = Float.POSITIVE_INFINITY,
)

object PostcardRevealChoreography {
    internal const val CORNER_MS = 1700f

    /** The card's size while it hangs, with room to spare. */
    private const val HANG_SCALE = 0.865f
    private val twirlEase = CubicBezierEasing(.55f, 0f, .25f, 1f)
    private val pickEase = CubicBezierEasing(.2f, .8f, .3f, 1f)

    /** Sheen shows only while the card is really moving. */
    private const val SHEEN_FROM = 0.05f
    private const val SHEEN_TO = 0.95f

    /**
     * Pose of [style] at [progress] (0..1 of the turn). With [reducedMotion]
     * nothing rotates or travels: a short opacity crossfade only.
     */
    fun pose(
        style: PostcardRevealStyle,
        progress: Float,
        reducedMotion: Boolean = false,
        room: CornerRoom = CornerRoom(),
    ): RevealPose {
        val u = if (progress.isNaN()) 0f else progress.coerceIn(0f, 1f)
        if (u <= 0f) return RevealPose.Rest
        if (u >= 1f) return RevealPose.Finished
        if (reducedMotion) return RevealPose(backAlpha = smooth(phase(u, 0.2f, 0.8f)))
        val raw = when (style) {
            PostcardRevealStyle.MAGNETIC_TURN -> magneticTurn(u)
            PostcardRevealStyle.PITCH_LIFT_X -> pitchLift(u)
            PostcardRevealStyle.DIAGONAL_TWIRL -> diagonalTwirl(u)
            PostcardRevealStyle.CORNER_HANG -> cornerHang(u, room)
            PostcardRevealStyle.COIN_SPIN -> StagedReveals.coinSpin(u, room)
            PostcardRevealStyle.TOP_SWING -> StagedReveals.topSwing(u, room)
            PostcardRevealStyle.LEAF_FLOAT -> StagedReveals.leafFloat(u, room)
        }
        val sheen = if (u in SHEEN_FROM..SHEEN_TO) {
            // The styles that throw a real shadow catch the light by their own angle, the others sweep once.
            0.02f + 0.96f * if (raw.ground != null) raw.sheen else phase(u, SHEEN_FROM, SHEEN_TO)
        } else {
            0f
        }
        return raw.copy(sheen = sheen)
    }

    /**
     * Half a turn, 0..180 degrees: speeds up through the edge, clicks a few
     * degrees past flat and springs back.
     */
    private fun halfTurn(u: Float): Float =
        180f * twirlEase.transform(phase(u, 0.03f, 0.86f)) + 4f * sin(PI.toFloat() * phase(u, 0.8f, 1f)) * (1f - phase(u, 0.8f, 1f))

    /** Over like a page, about the vertical axis. */
    private fun magneticTurn(u: Float): RevealPose {
        val angle = halfTurn(u)
        val arc = sin(PI.toFloat() * u)
        val back = angle >= 90f
        return RevealPose(
            // The capsule is laid out upright, so past the edge it comes in from -90.
            rotationY = if (back) angle - 180f else angle,
            scale = 1f + 0.05f * arc,
            lift = arc,
            backAlpha = if (back) 1f else 0f,
        )
    }

    /** Over its top edge: the bottom comes up towards the viewer and goes on over. */
    private fun pitchLift(u: Float): RevealPose {
        val angle = halfTurn(u)
        val arc = sin(PI.toFloat() * u)
        val back = angle >= 90f
        return RevealPose(
            rotationX = if (back) angle - 180f else angle,
            rotationZ = -2f * arc,
            translationY = -0.05f * arc,
            // The near edge grows by a third in perspective: held smaller, it stays on the screen.
            scale = 1f - 0.08f * arc,
            lift = arc,
            backAlpha = if (back) 1f else 0f,
        )
    }

    /**
     * Opus direction 01 at 1.2x: pick-up with a -5 degree counter-turn
     * (0..192 ms of 1560), a 72 ms breath, one 371 degree turn about the
     * diagonal, then a +6 degree finger-damped overshoot.
     */
    private fun diagonalTwirl(u: Float): RevealPose {
        val pickEnd = 192f / 1560f
        val breathEnd = 264f / 1560f
        val turnEnd = 1224f / 1560f
        val theta = when {
            u < pickEnd -> -5f * pickEase.transform(phase(u, 0f, pickEnd))
            u < breathEnd -> -5f
            u < turnEnd -> -5f + 371f * twirlEase.transform(phase(u, breathEnd, turnEnd))
            else -> {
                val v = phase(u, turnEnd, 1f)
                360f + 6f * exp(-5f * v) * cos(2f * PI.toFloat() * 1.5f * v) * (1f - v)
            }
        }
        val turning = sin(PI.toFloat() * phase(u, breathEnd, turnEnd))
        val rad = theta * PI.toFloat() / 180f
        val lift = turning.coerceAtLeast(if (u < breathEnd) 0.3f * phase(u, 0f, pickEnd) else 0f)
        return RevealPose(
            rotationX = theta,
            // Half-angle wobble: zero at 0 and 360 so the sheet ends flat.
            rotationY = 16f * sin(rad / 2f),
            rotationZ = -9f * turning,
            // As in the pitch: the near edge must not leave the screen.
            scale = 1f - 0.08f * turning,
            lift = lift,
            // 0..90°: physical front; 90..270°: the printed back; 270..360°: upright living capsule.
            backAlpha = if (theta >= 270f) 1f else 0f,
            showingPaperBack = theta >= 90f && theta < 270f,
        )
    }

    /**
     * Held by the top right corner: the card swings until its diagonal hangs
     * plumb (atan(w / h), 29.4 degrees for 9:16), twirls once about the vertical
     * and is laid back flat. 620 ms pendulum, damping 0.3.
     */
    private fun cornerHang(u: Float, room: CornerRoom): RevealPose {
        val t = u * CORNER_MS
        val since = (t - 160f).coerceAtLeast(0f)
        val k = 0.0031f
        val w = 2f * PI.toFloat() / 620f
        val hang = 1f - exp(-k * since) * (cos(w * since) + k / w * sin(w * since))
        val carry = move(t, 10f, 420f) * (1f - move(t, 1060f, 1500f))
        val level = 1f - move(t, 1030f, 1470f)
        val plumb = atan(room.aspect) * 180f / PI.toFloat()
        // In a tight viewport the card is held smaller and lower, never cut off.
        val lift = room.above.coerceIn(0f, 0.085f)
        val fitSide = ((room.side - 0.155f) / 0.625f).coerceAtLeast(0f)
        // The swing dips below the plumb rest, so a short floor is given extra slack.
        val reach = (1f + lift + room.below.coerceAtLeast(0f)) / (HANG_SCALE * hypot(1f, room.aspect))
        val fitBelow = 1f - 1.5f * (1f - reach).coerceAtLeast(0f)
        val hung = HANG_SCALE * minOf(1f, fitSide, fitBelow)
        val theta = 360f * spin(t, 200f, 400f, 880f, 1330f) + 5f * ring(t, 1270f, 1700f, 3.4f, 1.25f)
        return RevealPose(
            rotationY = theta,
            rotationZ = -plumb * hang * level + 1.5f * ring(t, 1400f, 1700f, 2.6f, 1.25f),
            translationX = -0.5f * carry,
            translationY = -lift * carry + 0.004f * ring(t, 1430f, 1700f, 3f, 1f),
            scale = 1f - (1f - hung) * carry,
            lift = carry,
            pivotX = 1f,
            pivotY = 0f,
            backAlpha = if (theta >= 270f) 1f else 0f,
            showingPaperBack = theta >= 90f && theta < 270f,
        )
    }

    /** Zero speed and zero acceleration at both ends. */
    internal fun move(t: Float, from: Float, to: Float): Float {
        val x = phase(t, from, to)
        return x * x * x * (x * (6f * x - 15f) + 10f)
    }

    /** Torque, coast, brake: 0..1 with speed rising a..b, constant b..c, falling c..d. */
    private fun spin(t: Float, a: Float, b: Float, c: Float, d: Float): Float {
        if (t <= a) return 0f
        if (t >= d) return 1f
        val v = 2f / (c + d - a - b)
        return when {
            t < b -> v * (t - a) * (t - a) / (2f * (b - a))
            t < c -> v * ((b - a) / 2f + t - b)
            else -> 1f - v * (d - t) * (d - t) / (2f * (d - c))
        }
    }

    /** Damped rest: starts at 0, ends at exactly 0. */
    private fun ring(t: Float, from: Float, to: Float, decay: Float, waves: Float): Float {
        val v = phase(t, from, to)
        if (v <= 0f || v >= 1f) return 0f
        return exp(-decay * v) * sin(2f * PI.toFloat() * waves * v) * (1f - v)
    }

    private fun phase(t: Float, from: Float, to: Float): Float = ((t - from) / (to - from)).coerceIn(0f, 1f)

    private fun smooth(x: Float): Float = x * x * (3f - 2f * x)
}
