package dev.hryshyn.remanence.ui.motion

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.asin
import kotlin.math.atan
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.tanh

/**
 * `COIN_SPIN`, `TOP_SWING` and `LEAF_FLOAT`, staged in a small world as in the
 * approved study: the table is the plane z = 0, the card is 1 wide, x points
 * right, y up and z at the viewer. The card is rigid. The numbers are those of
 * the site's `reveal.ts`; both are pinned to the same sampled poses by tests.
 */
internal object StagedReveals {
    const val COIN_MS = 2500.0
    const val SWING_MS = 2450.0
    const val LEAF_MS = 3000.0

    private const val DEG = PI / 180

    /** Viewer's distance at rest, in card widths. */
    private const val VIEW_DISTANCE = 5.2

    /** How far a point one card width above the table throws its shadow to the right and down. */
    private const val LIGHT_X = 0.21
    private const val LIGHT_Y = 0.32

    /** Half the coin's width and height while it stands, against its diagonal. */
    private const val COIN_WIDE = 0.92
    private const val COIN_TALL = 0.4

    /** Let go here, wound up [SWING_BACK] degrees towards the viewer. */
    private const val SWING_FROM = 430.0
    private const val SWING_BACK = 52.0

    /** The card's size on the bar, how much its near end grows on the screen, and half its width there. */
    private const val SWING_SCALE = 0.7
    private const val SWING_NEAR = 1.09
    private const val SWING_WIDE = 0.64

    /** Half the room the card needs in flight, in card widths and heights. */
    private const val LEAF_WIDE = 0.58
    private const val LEAF_TALL = 0.56

    /** A rotation, row by row. */
    private class Turn(private val m: DoubleArray) {
        operator fun get(i: Int) = m[i]

        /** This turn after [b]. */
        infix fun after(b: Turn): Turn = Turn(
            DoubleArray(9) { i ->
                val row = i / 3 * 3
                val column = i % 3
                m[row] * b.m[column] + m[row + 1] * b.m[3 + column] + m[row + 2] * b.m[6 + column]
            },
        )
    }

    private fun turnX(degrees: Double): Turn {
        val c = cos(degrees * DEG)
        val s = sin(degrees * DEG)
        return Turn(doubleArrayOf(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c))
    }

    private fun turnY(degrees: Double): Turn {
        val c = cos(degrees * DEG)
        val s = sin(degrees * DEG)
        return Turn(doubleArrayOf(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c))
    }

    private fun turnZ(degrees: Double): Turn {
        val c = cos(degrees * DEG)
        val s = sin(degrees * DEG)
        return Turn(doubleArrayOf(c, -s, 0.0, s, c, 0.0, 0.0, 0.0, 1.0))
    }

    /** Smooth keyframes: a monotone cubic through time, value pairs, at rest at both ends. */
    private class Keyframes(vararg pairs: Double) {
        private val times = DoubleArray(pairs.size / 2) { pairs[it * 2] }
        private val values = DoubleArray(pairs.size / 2) { pairs[it * 2 + 1] }
        private val slopes = DoubleArray(times.size) { i ->
            if (i == 0 || i == times.lastIndex) return@DoubleArray 0.0
            val a = (values[i] - values[i - 1]) / (times[i] - times[i - 1])
            val b = (values[i + 1] - values[i]) / (times[i + 1] - times[i])
            if (a * b <= 0) 0.0 else 2 * a * b / (a + b)
        }

        operator fun invoke(t: Double): Double {
            if (t <= times[0]) return values[0]
            for (i in 1..times.lastIndex) {
                if (t > times[i]) continue
                val h = times[i] - times[i - 1]
                val x = (t - times[i - 1]) / h
                val q = x * x
                val c = q * x
                return (2 * c - 3 * q + 1) * values[i - 1] + (c - 2 * q + x) * h * slopes[i - 1] +
                    (3 * q - 2 * c) * values[i] + (c - q) * h * slopes[i]
            }
            return values.last()
        }
    }

    /** The viewer: bent over the table by [pitch] degrees, [distance] times as far as at rest, looking at (0, y, z). */
    private class Viewer(val pitch: Double, val distance: Double, val y: Double, val z: Double)

    private class Point(val x: Double, val y: Double, val scale: Double)

    /**
     * A pose of the staged world: the card turned by [turn], its centre over
     * ([x], [y]) and its lowest corner [gap] above the table, seen by [viewer];
     * [fit] holds the whole picture smaller in a tight viewport.
     */
    private fun staged(
        turn: Turn,
        x: Double,
        y: Double,
        gap: Double,
        viewer: Viewer,
        fit: Double,
        aspect: Double,
        /** How far the shadow is from the card, 0..1. */
        height: Double,
        lift: Double,
        sheen: Double,
    ): RevealPose {
        val h = 1 / aspect
        val z = gap + (abs(turn[6]) + abs(turn[7]) * h) / 2
        val c = cos(viewer.pitch * DEG)
        val s = sin(viewer.pitch * DEG)
        fun project(px: Double, py: Double, pz: Double): Point {
            val qy = py - viewer.y
            val qz = pz - viewer.z
            val k = fit * VIEW_DISTANCE / (VIEW_DISTANCE * viewer.distance + s * qy - c * qz)
            return Point(px * k, -(c * qy + s * qz) * k, k)
        }
        val centre = project(x, y, z)
        val fall = project(x + LIGHT_X * z, y - LIGHT_Y * z, 0.0)
        // The same turn as the X, Y, Z angles of Compose and CSS, whose y points down.
        val seen = turnX(-viewer.pitch) after turn
        return RevealPose(
            rotationX = (atan2(seen[5], seen[8]) / DEG).toFloat(),
            rotationY = (asin(seen[2].coerceIn(-1.0, 1.0)) / DEG).toFloat(),
            rotationZ = (atan2(seen[1], seen[0]) / DEG).toFloat(),
            translationX = centre.x.toFloat(),
            translationY = (centre.y * aspect).toFloat(),
            scale = centre.scale.toFloat(),
            lift = lift.toFloat(),
            sheen = sheen.toFloat(),
            ground = GroundShadow(
                x = fall.x.toFloat(),
                y = fall.y.toFloat(),
                rightX = ((turn[0] + LIGHT_X * turn[6]) * fall.scale).toFloat(),
                rightY = (-c * (turn[3] - LIGHT_Y * turn[6]) * fall.scale).toFloat(),
                downX = (-(turn[1] + LIGHT_X * turn[7]) * h * fall.scale).toFloat(),
                downY = (c * (turn[4] - LIGHT_Y * turn[7]) * h * fall.scale).toFloat(),
                height = height.toFloat(),
            ),
        )
    }

    /** Which side the pose shows: the paper whenever it faces away, the capsule once [turned] has gone past half a turn. */
    private fun RevealPose.sided(turned: Double): RevealPose {
        val away = cos(rotationX * DEG) * cos(rotationY * DEG) < 0
        return copy(showingPaperBack = away, backAlpha = if (!away && turned > 180) 1f else 0f)
    }

    /** The sheen crosses the card once each time a side comes round, and is off it at rest. */
    private fun sheenAt(turned: Double, whole: Double): Double = when {
        turned <= 90 -> (turned / 90).coerceAtLeast(0.0)
        turned >= whole - 90 -> ((turned - whole + 90) / 90).coerceAtMost(1.0)
        else -> ((turned - 90) % 180) / 180
    }

    /** Half the viewport, in card heights, that the card may use around its resting centre. */
    private fun CornerRoom.half(): Double = 0.5 + minOf(above, below).coerceAtLeast(0f)

    private fun phase(t: Double, from: Double, to: Double): Double = ((t - from) / (to - from)).coerceIn(0.0, 1.0)

    /** Zero speed and zero acceleration at both ends. */
    private fun move(t: Double, from: Double, to: Double): Double {
        val x = phase(t, from, to)
        return x * x * x * (x * (6 * x - 15) + 10)
    }

    private val coinTurn = Keyframes(
        0.0, 0.0, 170.0, -7.0, 420.0, 95.0, 760.0, 420.0, 1100.0, 745.0, 1420.0, 965.0, 1660.0, 1061.0, 1860.0, 1080.0,
        COIN_MS, 1080.0,
    )

    /**
     * Flicked up onto its corner, the card spins three times like a coin, loses
     * way, falls over and rattles flat, the rim rolling faster as it dies away.
     */
    fun coinSpin(u: Float, room: CornerRoom): RevealPose {
        val t = u * COIN_MS
        val aspect = room.aspect.toDouble()
        val h = 1 / aspect
        val diagonal = hypot(1.0, h)
        val plumb = atan(aspect) / DEG
        val up = move(t, 60.0, 430.0)
        val fall = phase(t, 1500.0, 1965.0).pow(2.6)
        val spun = coinTurn(t)
        val onCorner = move(t, 90.0, 470.0) * (1 - move(t, 1420.0, 1900.0))
        val rattle = phase(t, 1900.0, 2480.0)
        val tilt = if (rattle > 0 && rattle < 1) 6.4 * (1 - rattle).pow(1.6) * move(rattle, 0.0, 0.2) else 0.0
        val rim = 150 + 960 * (1 - (1 - rattle).pow(0.62))
        val wobble = 7 * sin(2 * PI * 2.4 * phase(t, 420.0, 1560.0)) * move(t, 420.0, 700.0) * (1 - move(t, 1300.0, 1560.0))
        val lean = 90 * up * (1 - fall) - 0.55 * wobble - 9 * move(t, 1250.0, 1560.0) * (1 - fall)
        val seen = move(t, 40.0, 520.0) * (1 - move(t, 1490.0, 2150.0))
        val rolled = turnZ(rim) after (turnX(tilt) after turnZ(-rim))
        val turn = rolled after (turnZ(spun) after (turnX(lean) after turnZ(plumb * onCorner + 0.5 * wobble)))
        // Standing on its corner the card is as wide as its two other corners are apart.
        val fit = minOf(1.0, room.side / (COIN_WIDE * h / diagonal), room.half() * h / (COIN_TALL * diagonal))
        return staged(
            turn,
            x = 0.05 * sin(2 * PI * 1.3 * phase(t, 420.0, 1700.0)) * seen,
            y = -0.46 * seen,
            gap = 0.05 * sin(PI * phase(t, 70.0, 330.0)),
            viewer = Viewer(
                pitch = 63 * seen,
                distance = 1 + 0.26 * seen + 0.22 * sin(PI * phase(t, 60.0, 620.0)) + 0.1 * sin(PI * phase(t, 1350.0, 2000.0)),
                y = -0.42 * seen,
                z = 0.98 * seen,
            ),
            fit = 1 - (1 - fit) * move(t, 0.0, 300.0) * (1 - move(t, 1560.0, 2150.0)),
            aspect = aspect,
            height = 0.3 * seen,
            lift = seen,
            sheen = sheenAt(spun, 1080.0),
        ).sided(spun)
    }

    /** A real pendulum pushed over its bar, integrated once: degrees for every ms after it is let go. */
    private val swingAngle: DoubleArray by lazy {
        var angle = -SWING_BACK * DEG
        var speed = 0.0
        DoubleArray(2101) { ms ->
            if (ms < 105) speed += 0.142
            speed += (-62 * sin(angle) - speed * (if (angle > PI * 1.7) 6.0 else 0.25)) * 0.001
            angle += speed * 0.001
            angle / DEG
        }
    }

    /** Hung by its top edge: wound up, once right round over the bar, then swinging to rest. */
    fun topSwing(u: Float, room: CornerRoom): RevealPose {
        val t = u * SWING_MS
        val h = 1.0 / room.aspect
        val angle = if (t < SWING_FROM) {
            -SWING_BACK * move(t, 0.0, SWING_FROM)
        } else {
            val at = ((t - SWING_FROM) * 1.02).coerceAtMost(swingAngle.size - 1.001)
            val i = at.toInt()
            val free = swingAngle[i] + (swingAngle[i + 1] - swingAngle[i]) * (at - i)
            // Past the bar the swing dies away around the whole turn.
            360 + (free - 360) * (1 - move(t, 1750.0, 2420.0))
        }
        val off = move(t, 0.0, SWING_FROM) * (1 - move(t, 1400.0, 2400.0))
        val away = move(t, 0.0, 440.0) * (1 - move(t, 1080.0, 2150.0))
        // The bar gives way a little to the card, more in a tight viewport, so that the whole loop is seen.
        val half = room.half()
        val give = (2 * (1 - half / (SWING_SCALE * SWING_NEAR))).coerceIn(0.3, 0.6)
        val held = minOf(SWING_SCALE, half / ((1 - give / 2) * SWING_NEAR), room.side / SWING_WIDE)
        val scale = 1 - (1 - held) * away
        val sway = -2.2 * sin(2 * PI * 1.5 * phase(t, SWING_FROM, 2200.0)) * off
        val c = cos(angle * DEG)
        val s = -sin(angle * DEG)
        val cz = cos(sway * DEG)
        val sz = sin(sway * DEG)
        val bar = -0.5 * (1 - away) - away * give * held * c / 2
        // Below the bar and in front of it is positive here, as on the screen.
        val table = scale * (1 - 0.12 * off)
        val downX = (-sz + LIGHT_X * s * cz) * h * table
        val downY = (c * cz + LIGHT_Y * s * cz) * h * table
        return RevealPose(
            // Bottom edge first towards the viewer, then down, away and up over the bar.
            rotationX = -angle.toFloat(),
            rotationZ = sway.toFloat(),
            translationY = (bar + 0.5).toFloat(),
            scale = scale.toFloat(),
            lift = off.toFloat(),
            pivotY = 0f,
            sheen = sheenAt(angle, 360.0).toFloat(),
            ground = GroundShadow(
                x = (LIGHT_X * 1.94 * off * table + downX / 2).toFloat(),
                y = (LIGHT_Y * 1.94 * off * table + bar * h + downY / 2).toFloat(),
                rightX = ((cz + LIGHT_X * s * sz) * table).toFloat(),
                rightY = ((c * sz + LIGHT_Y * s * sz) * table).toFloat(),
                downX = downX.toFloat(),
                downY = downY.toFloat(),
                height = (0.8 * off).toFloat(),
            ),
        ).sided(angle)
    }

    private val leafHeight = Keyframes(
        0.0, 0.0, 120.0, 0.02, 760.0, 1.5, 1000.0, 1.56, 1420.0, 1.02, 1640.0, 1.04, 2060.0, 0.4, 2240.0, 0.33,
        2560.0, 0.075, LEAF_MS, 0.0,
    )
    private val leafTurn = Keyframes(
        0.0, 0.0, 160.0, 9.0, 520.0, 96.0, 800.0, 170.0, 1000.0, 190.0, 1230.0, 214.0, 1540.0, 322.0, 1720.0, 341.0,
        1960.0, 376.0, 2230.0, 368.0, 2480.0, 356.5, 2740.0, 361.0, LEAF_MS, 360.0,
    )
    private val leafX = Keyframes(
        0.0, 0.0, 260.0, -0.03, 760.0, -0.17, 1130.0, -0.13, 1600.0, 0.2, 1800.0, 0.21, 2200.0, -0.09, 2400.0, -0.1,
        2780.0, 0.012, LEAF_MS, 0.0,
    )
    private val leafY = Keyframes(0.0, 0.0, 700.0, 0.09, 1400.0, -0.02, 1900.0, 0.05, 2500.0, -0.02, LEAF_MS, 0.0)
    private val leafPitch = Keyframes(
        0.0, 0.0, 420.0, -13.0, 800.0, 8.0, 1200.0, -15.0, 1640.0, 12.0, 2060.0, -8.0, 2460.0, 3.4, 2760.0, -0.8, LEAF_MS, 0.0,
    )
    private val leafRoll = Keyframes(0.0, 0.0, 600.0, -9.0, 1150.0, -4.0, 1660.0, 10.0, 2150.0, 4.0, 2600.0, -1.6, LEAF_MS, 0.0)

    /** A draught lifts an edge and turns the card over; it glides down in two dips onto a cushion of air. */
    fun leafFloat(u: Float, room: CornerRoom): RevealPose {
        val t = u * LEAF_MS
        val aspect = room.aspect.toDouble()
        val turned = leafTurn(t)
        val height = leafHeight(t)
        val seen = move(t, 120.0, 780.0) * (1 - move(t, 1300.0, 2650.0))
        val fit = minOf(1.0, room.side / LEAF_WIDE, room.half() / LEAF_TALL)
        val pose = staged(
            turnZ(leafRoll(t)) after (turnX(leafPitch(t)) after turnY(turned)),
            x = leafX(t),
            y = leafY(t),
            gap = height,
            viewer = Viewer(pitch = 13 * seen, distance = 1 + 0.5 * seen, y = 0.0, z = 0.3 * seen),
            fit = 1 - (1 - fit) * move(t, 0.0, 240.0) * (1 - move(t, 2100.0, 2900.0)),
            aspect = aspect,
            height = height / 1.56,
            lift = height.coerceAtMost(1.0),
            sheen = sheenAt(turned, 360.0),
        )
        // The drift is as wide as the free space beside the card, so it never leaves the viewport.
        val roll = abs(pose.rotationZ).let { if (it > 90f) 180f - it else it }
        val lean = sin(roll * DEG)
        val x = within(pose.translationX.toDouble(), room.side - pose.scale * (1 + lean / aspect) / 2).toFloat()
        val y = within(pose.translationY.toDouble(), room.half() - pose.scale * (1 + lean * aspect) / 2).toFloat()
        val ground = pose.ground!!
        return pose.copy(
            translationX = x,
            translationY = y,
            ground = ground.copy(
                x = ground.x + x - pose.translationX,
                y = ground.y + (y - pose.translationY) / room.aspect,
            ),
        ).sided(turned)
    }

    /** [value] bent softly so that it never passes [limit] either way. */
    private fun within(value: Double, limit: Double): Double = when {
        limit <= 0 -> 0.0
        limit.isInfinite() -> value
        else -> limit * tanh(value / limit)
    }
}
