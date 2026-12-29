package dev.hryshyn.remanence.core.recognition

import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.sqrt

/**
 * Plane geometry of a photographed card: the same rules as the site's
 * `scan/live/quad.ts`. Corners run clockwise from the top left: TL, TR, BR, BL.
 */
object CardQuadGeometry {
    /** A phone's main camera: focal length over the long side of its frame. */
    const val FOCAL_OVER_LONG_SIDE = 0.78

    /** Long side over short side that a real postcard can have, measurement error included. */
    const val MIN_ASPECT = 1.15
    const val MAX_ASPECT = 1.85

    private fun dist(a: PointD, b: PointD) = hypot(a.x - b.x, a.y - b.y)

    fun lerp(from: List<PointD>, to: List<PointD>, t: Double): List<PointD> =
        List(4) { PointD(from[it].x + (to[it].x - from[it].x) * t, from[it].y + (to[it].y - from[it].y) * t) }

    /** [next] renumbered so that each corner continues the nearest one of [previous]: "top left" may flip between frames. */
    fun alignTo(previous: List<PointD>, next: List<PointD>): List<PointD> =
        (0 until 4).map { shift -> List(4) { next[(it + shift) % 4] } }
            .minBy { turned -> (0 until 4).sumOf { dist(turned[it], previous[it]) } }

    fun largestShift(a: List<PointD>, b: List<PointD>): Double = (0 until 4).maxOf { dist(a[it], b[it]) }

    fun longestSide(quad: List<PointD>): Double = (0 until 4).maxOf { dist(quad[it], quad[(it + 1) % 4]) }

    fun centre(quad: List<PointD>) = PointD(quad.sumOf { it.x } / 4, quad.sumOf { it.y } / 4)

    fun area(quad: List<PointD>): Double =
        kotlin.math.abs((0 until 4).sumOf { quad[it].x * quad[(it + 1) % 4].y - quad[(it + 1) % 4].x * quad[it].y }) / 2

    /**
     * Width over height of the real card (Zhang and He), whatever its tilt: the
     * sides seen in the [width] x [height] picture are foreshortened and lie about it.
     */
    fun trueAspect(
        quad: List<PointD>,
        width: Double,
        height: Double,
        focal: Double = FOCAL_OVER_LONG_SIDE * max(width, height),
    ): Double {
        val (tl, tr, br, bl) = quad.map { doubleArrayOf(it.x - width / 2, it.y - height / 2, 1.0) }
        fun cross(a: DoubleArray, b: DoubleArray) =
            doubleArrayOf(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
        fun dot(a: DoubleArray, b: DoubleArray) = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
        val k2 = dot(cross(tl, br), bl) / dot(cross(tr, br), bl)
        val k3 = dot(cross(tl, br), tr) / dot(cross(bl, br), tr)
        fun length2(k: Double, p: DoubleArray): Double {
            val x = k * p[0] - tl[0]
            val y = k * p[1] - tl[1]
            return (x * x + y * y) / (focal * focal) + (k - 1) * (k - 1)
        }
        return sqrt(length2(k2, tr) / length2(k3, bl))
    }

    /** [aspect] either way up. */
    fun isPostcardAspect(aspect: Double): Boolean {
        val long = if (aspect >= 1) aspect else 1 / aspect
        return long.isFinite() && long in MIN_ASPECT..MAX_ASPECT
    }
}
