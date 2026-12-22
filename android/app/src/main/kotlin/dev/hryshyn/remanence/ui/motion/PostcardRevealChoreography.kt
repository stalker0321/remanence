package dev.hryshyn.remanence.ui.motion

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.pow
import kotlin.math.sin

/**
 * The pool of physical reveals of the recipient's postcard. Each style is a
 * pure function from progress to a [RevealPose]; at progress 0 and 1 every
 * pose is exactly the resting one (no rotation, no offset, scale 1).
 *
 * [durationMs] is the whole opening (turn, expand to full screen, develop).
 */
enum class PostcardRevealStyle(val label: String, val durationMs: Int) {
    WARM_DEVELOP("01 · Тёплое проявление", 1250),
    MAGNETIC_TURN("02 · Магнитный сдвиг", 1200),
    HAND_HELD_LIFT("03 · Живой предмет в руке", 1300),
    PITCH_LIFT_X("04 · Поворот по оси X", 1320),
    // Opus direction 01 (1.30 s), slowed down 1.2x.
    DIAGONAL_TWIRL("05 · Вертушка на двух пальцах", 1560),
    // 1700 ms of motion, then the card opens out: the motion is POSE_END (0.8) of the whole.
    CORNER_HANG("06 · За уголок", 2125),
    ;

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
    /** True while a 360-degree twirl is facing backwards (90..270°): flash clean white cardstock instead of mirrored capsule. */
    val showingPaperBack: Boolean = false,
    /** Strength 0..1 of the card's cast shadow; gone while it is edge-on. */
    val shadow: Float = 1f,
) {
    val showingBack: Boolean get() = backAlpha >= 0.5f

    /** The same pose eased towards rest by [k] (1 = as is, 0 = at rest). */
    fun damped(k: Float): RevealPose = when {
        k >= 1f -> this
        k <= 0f -> copy(
            rotationX = 0f, rotationY = 0f, rotationZ = 0f, translationX = 0f,
            translationY = 0f, scale = 1f, lift = 0f, sheen = 0f, showingPaperBack = false, shadow = 1f,
        )
        else -> copy(
            rotationX = rotationX * k, rotationY = rotationY * k, rotationZ = rotationZ * k,
            translationX = translationX * k, translationY = translationY * k,
            scale = 1f + (scale - 1f) * k, lift = lift * k, sheen = sheen * k,
            shadow = 1f + (shadow - 1f) * k,
        )
    }

    companion object {
        val Rest = RevealPose()
        val Finished = RevealPose(backAlpha = 1f)
    }
}

/**
 * The free space around the resting card, which `CORNER_HANG` has to stay
 * inside: [side] from the card's centre to the nearer screen edge in card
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
            PostcardRevealStyle.WARM_DEVELOP -> warmDevelop(u)
            PostcardRevealStyle.MAGNETIC_TURN -> magneticTurn(u)
            PostcardRevealStyle.HAND_HELD_LIFT -> handHeld(u)
            PostcardRevealStyle.PITCH_LIFT_X -> pitchLift(u)
            PostcardRevealStyle.DIAGONAL_TWIRL -> diagonalTwirl(u)
            PostcardRevealStyle.CORNER_HANG -> cornerHang(u, room)
        }
        val sheen = if (u in SHEEN_FROM..SHEEN_TO) {
            0.02f + 0.96f * phase(u, SHEEN_FROM, SHEEN_TO)
        } else {
            0f
        }
        return raw.copy(sheen = sheen)
    }

    private fun warmDevelop(u: Float): RevealPose {
        val lift = sin(PI.toFloat() * u)
        // The tilt belongs to the lift only and is gone by the half.
        val tilt = sin(PI.toFloat() * phase(u, 0f, 0.5f))
        return RevealPose(
            rotationX = -3f * tilt,
            rotationZ = 0.8f * tilt,
            scale = 1f + 0.03f * lift,
            lift = lift,
            backAlpha = smooth(phase(u, 0.3f, 0.8f)),
        )
    }

    private fun magneticTurn(u: Float): RevealPose {
        val v = phase(u, 0.8f, 1f)
        // Crisp snap past the mark, then a short spring back to flat.
        val angle = 180f * FastOutSlowInEasing.transform(u) + 4f * sin(PI.toFloat() * v) * (1f - v)
        val back = angle >= 90f
        return RevealPose(
            rotationY = if (back) angle - 180f else angle,
            lift = 0.6f * sin(PI.toFloat() * u),
            backAlpha = if (back) 1f else 0f,
        )
    }

    private fun handHeld(u: Float): RevealPose {
        val arc = sin(PI.toFloat() * u)
        val v = phase(u, 0.72f, 1f)
        val spring = exp(-7f * v) * sin(2f * PI.toFloat() * 2f * v) * (1f - v)
        return RevealPose(
            rotationX = -6f * arc + 1.4f * spring,
            rotationY = 9f * sin(2f * PI.toFloat() * u) * arc,
            rotationZ = 2.5f * sin(1.5f * PI.toFloat() * u) * arc - 0.9f * spring,
            translationX = 0.018f * sin(2f * PI.toFloat() * u) * arc,
            translationY = -0.03f * arc,
            scale = 1f + 0.035f * arc,
            lift = arc,
            backAlpha = smooth(phase(u, 0.35f, 0.7f)),
        )
    }

    private fun pitchLift(u: Float): RevealPose {
        // Tip up from the bottom edge, toward the viewer's eyes, and lay back.
        val rise = FastOutSlowInEasing.transform(phase(u, 0f, 0.5f))
        val fall = smooth(phase(u, 0.5f, 0.9f))
        val v = phase(u, 0.88f, 1f)
        val settle = exp(-6f * v) * sin(2f * PI.toFloat() * 1.5f * v) * (1f - v)
        return RevealPose(
            rotationX = -62f * (rise - fall) + 1.8f * settle,
            scale = 1f + 0.04f * sin(PI.toFloat() * u),
            lift = sin(PI.toFloat() * u),
            pivotY = 1f,
            backAlpha = smooth(phase(u, 0.4f, 0.6f)),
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
            scale = 1f + 0.05f * lift,
            lift = lift,
            // 0..90°: physical front; 90..270°: clean white cardstock flash; 270..360°: upright living capsule.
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
            shadow = abs(cos(theta * PI.toFloat() / 180f)).pow(24),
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
