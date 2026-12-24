package dev.hryshyn.remanence.ui.collage

import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Plan
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Rect
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * What the postcard packs 5 and 6 (g46–g52) draw beyond the sealed rectangles:
 * polygon-cut and turned photos, folds, slide mounts, colour planes, turned
 * text and a wordmark set in syllables. The site's `cardArt.ts` and
 * `cardScene.ts` line for line.
 *
 * None of it is on the wire. A sealed card names its grammar and branch, and
 * [PostcardPacks.cardLayout] finds the same drawn layout again, so a shipped
 * branch must keep its geometry: a changed drawing takes a new branch name.
 * Every other grammar has no art and paints exactly as before.
 *
 * Polygons are flat `[x0, y0, x1, y1, …]` lists and always convex; degrees
 * turn clockwise, as on both platforms' canvases.
 */
data class CardArt(
    /** Over the paper, under the photos. */
    val under: List<Shape> = emptyList(),
    /** Over the photos. */
    val over: List<Shape> = emptyList(),
    /** Each region's turn about its own centre, in degrees. */
    val turns: Turns = Turns(),
    val noteAlign: GeneratorExpression.MarkAlign = GeneratorExpression.MarkAlign.LEFT,
    val noteStand: Stand = Stand.MIDDLE,
    /** A mark's colour when it is not the style's own. */
    val brandInk: Ink? = null,
    val senderInk: Ink? = null,
    /** What the note is written on; null is the paper. */
    val noteGround: Ink? = null,
    val syllables: List<Syllable> = emptyList(),
    val bandRadius: Double = 0.0,
) {
    /** A palette role, a style accent, or plain light and shade. */
    enum class Ink { INK, SOUND, SURFACE, EDGE, ACCENT0, ACCENT1, ACCENT2, ACCENT3, WHITE, BLACK }

    enum class Stand { TOP, MIDDLE }

    data class Turns(val brand: Double = 0.0, val sender: Double = 0.0, val note: Double = 0.0, val music: Double = 0.0)

    sealed interface Shape {
        data class Polygon(val points: List<Double>, val fill: Ink, val alpha: Double) : Shape

        /** A rounded box `[x, y, width, height]` turned about [pivot]. */
        data class Slab(
            val box: List<Double>,
            val radius: Double,
            val turn: Double,
            val pivot: List<Double>,
            val fill: Ink,
            val alpha: Double,
        ) : Shape

        /** Light falling on a folded face: [lit] faces catch it, the others lose it. */
        data class Fold(val points: List<Double>, val lit: Boolean) : Shape

        /** The light table's glow, over the whole card. */
        data class Glow(val fill: Ink) : Shape
    }

    /** Letters [from] until [to] of the word, set on the bottom of [rect]. */
    data class Syllable(
        val from: Int,
        val to: Int,
        val rect: Rect,
        val align: GeneratorExpression.MarkAlign,
        /** The style's accent of this number, when it has accents. */
        val accent: Int,
    )

    /** The art in a style's colours, as a scene carries it. */
    data class SceneArt(
        val under: List<Shape>,
        val over: List<Shape>,
        val turns: Turns,
        val bandRadius: Double,
        val inks: Map<Ink, Int>,
        /** The plane the note is written on; null is the paper. */
        val noteGround: Int?,
        /** The back's own inks, when the style names them. */
        val back: StyleRegistry.BackTones? = null,
    )

    /** How a note is set: aligned, standing on its capitals, turned with its region. */
    data class NoteSetting(
        val align: GeneratorExpression.MarkAlign,
        val stand: Stand,
        /** Capital height in canvas px. */
        val cap: Double,
        /** Clockwise degrees about the region's centre. */
        val turn: Double,
    )

    /** A mark's baseline across its box, and the box's turn about its centre. */
    data class MarkSetting(val turn: Double, val baseline: Double)

    /** A region of a plan as the validators compare them. */
    data class Region(val rect: Rect, val clip: List<Double>?, val turn: Double)

    companion object {
        /** Capital height over size for the bundled faces; marks of pack 5 are centred on their capitals. */
        fun capRatio(family: String, weight: Int, italic: Boolean): Double = when (family) {
            "Narrow" -> 0.719
            "Gothic" -> 0.75
            "StudyMono" -> 0.579
            "StudySerif" -> if (italic) 0.657 else if (weight == 700) 0.688 else 0.672
            else -> 0.735
        }

        /** The first baseline of [count] rows in a box of [height], from its top. */
        fun noteBaseline(stand: Stand, height: Double, cap: Double, line: Double, count: Int): Double =
            if (stand == Stand.TOP) cap else (height - cap - (count - 1) * line) / 2 + cap

        fun share(align: GeneratorExpression.MarkAlign): Float = when (align) {
            GeneratorExpression.MarkAlign.RIGHT -> 1f
            GeneratorExpression.MarkAlign.CENTER -> 0.5f
            GeneratorExpression.MarkAlign.LEFT -> 0f
        }

        // ------------------------------------------------------------ colours

        fun color(style: StyleRegistry.Style, ink: Ink): Int = when (ink) {
            Ink.INK -> parse(style.palette.ink)
            Ink.SOUND -> parse(style.palette.sound)
            Ink.SURFACE -> parse(style.palette.surface)
            Ink.EDGE -> parse(style.palette.edge)
            Ink.WHITE -> 0xFFFFFFFF.toInt()
            Ink.BLACK -> 0xFF000000.toInt()
            else -> parse(style.accents.getOrNull(ink.ordinal - Ink.ACCENT0.ordinal) ?: style.palette.ink)
        }

        private fun parse(hex: String): Int = 0xFF000000.toInt() or hex.substring(1).toInt(16)

        fun sceneArt(art: CardArt, style: StyleRegistry.Style): SceneArt = SceneArt(
            under = art.under,
            over = art.over,
            turns = art.turns,
            bandRadius = art.bandRadius,
            inks = Ink.entries.associateWith { color(style, it) },
            noteGround = art.noteGround?.let { color(style, it) },
            back = style.back,
        )

        fun noteSetting(art: CardArt, type: GeneratorExpression.TextType): NoteSetting = NoteSetting(
            align = art.noteAlign,
            stand = art.noteStand,
            cap = capRatio(type.family, type.weight, type.italic) * type.size,
            turn = art.turns.note,
        )

        /**
         * A mark as pack 5 sets it: centred on its capitals across its box and
         * turned with it, or split into syllables that stand on the bottom of
         * their own boxes.
         */
        fun dressMark(art: CardArt, style: StyleRegistry.Style, mark: CollageRenderer.SceneProvenance): List<CollageRenderer.SceneProvenance> {
            val brand = mark.kind == GeneratorExpression.ProvenanceKind.BRAND
            val color = (if (brand) art.brandInk else art.senderInk)?.let { color(style, it) } ?: mark.color
            if (brand && art.syllables.isNotEmpty()) {
                return art.syllables.map { part ->
                    mark.copy(
                        text = mark.text.substring(part.from, part.to),
                        region = CollageRenderer.RectI(part.rect.x.toInt(), part.rect.y.toInt(), part.rect.w.toInt(), part.rect.h.toInt()),
                        align = part.align,
                        color = if (style.accents.isEmpty()) color else color(style, Ink.entries[Ink.ACCENT0.ordinal + part.accent]),
                        setting = MarkSetting(0.0, part.rect.h - 1),
                    )
                }
            }
            val across = if (mark.orientation == GeneratorExpression.MarkOrientation.HORIZONTAL) mark.region.height else mark.region.width
            val cap = capRatio(mark.family, mark.weight, mark.italic) * mark.size
            return listOf(mark.copy(color = color, setting = MarkSetting(if (brand) art.turns.brand else art.turns.sender, (across + cap) / 2)))
        }

        /**
         * The boxes and letters a mark's fit is checked on: its own, or its
         * layout's syllables. Each syllable has its own column and stands on the
         * row's bottom, so only its width is bounded.
         */
        fun fitParts(art: CardArt?, mark: GeneratorExpression.ProvenanceMark, shown: String): List<Pair<GeneratorExpression.ProvenanceMark, String>> =
            if (art == null || art.syllables.isEmpty() || mark.kind != GeneratorExpression.ProvenanceKind.BRAND) {
                listOf(mark to shown)
            } else {
                art.syllables.map { part ->
                    mark.copy(width = part.rect.w.toInt(), height = mark.line, orientation = GeneratorExpression.MarkOrientation.HORIZONTAL) to
                        shown.substring(part.from, part.to)
                }
            }

        // ----------------------------------------------------------- polygons

        fun turnPoint(x: Double, y: Double, pivotX: Double, pivotY: Double, degrees: Double): Pair<Double, Double> {
            val angle = degrees * Math.PI / 180
            val dx = x - pivotX
            val dy = y - pivotY
            return Pair(pivotX + dx * cos(angle) - dy * sin(angle), pivotY + dx * sin(angle) + dy * cos(angle))
        }

        private val WHOLE = listOf(0.0, 0.0, 1.0, 0.0, 1.0, 1.0, 0.0, 1.0)

        /** A rectangle as a polygon: its normalized [clip] when it has one, turned about its centre. */
        fun outline(rect: Rect, clip: List<Double>?, degrees: Double): List<Double> {
            val unit = clip ?: WHOLE
            val out = ArrayList<Double>(unit.size)
            for (i in unit.indices step 2) {
                val x = rect.x + unit[i] * rect.w
                val y = rect.y + unit[i + 1] * rect.h
                val (tx, ty) = if (degrees == 0.0) Pair(x, y) else turnPoint(x, y, rect.x + rect.w / 2, rect.y + rect.h / 2, degrees)
                out += tx
                out += ty
            }
            return out
        }

        fun polygonArea(points: List<Double>): Double {
            var twice = 0.0
            for (i in points.indices step 2) {
                val j = (i + 2) % points.size
                twice += points[i] * points[j + 1] - points[j] * points[i + 1]
            }
            return abs(twice) / 2
        }

        /** Whether two convex polygons run into each other by more than [tolerance] in every direction. */
        fun polygonsOverlap(a: List<Double>, b: List<Double>, tolerance: Double): Boolean {
            for (shape in listOf(a, b)) {
                for (i in shape.indices step 2) {
                    val j = (i + 2) % shape.size
                    val nx = shape[j + 1] - shape[i + 1]
                    val ny = shape[i] - shape[j]
                    val length = sqrt(nx * nx + ny * ny)
                    if (length < 1e-6) continue
                    val (aMin, aMax) = span(a, nx / length, ny / length)
                    val (bMin, bMax) = span(b, nx / length, ny / length)
                    if (min(aMax, bMax) - max(aMin, bMin) <= tolerance) return false
                }
            }
            return true
        }

        private fun span(points: List<Double>, nx: Double, ny: Double): Pair<Double, Double> {
            var low = Double.POSITIVE_INFINITY
            var high = Double.NEGATIVE_INFINITY
            for (i in points.indices step 2) {
                val at = points[i] * nx + points[i + 1] * ny
                low = min(low, at)
                high = max(high, at)
            }
            return Pair(low, high)
        }

        /** Whether a point of the unit square is inside a normalized convex polygon. */
        fun insideClip(x: Double, y: Double, clip: List<Double>): Boolean {
            var sign = 0
            for (i in clip.indices step 2) {
                val j = (i + 2) % clip.size
                val cross = (clip[j] - clip[i]) * (y - clip[i + 1]) - (clip[j + 1] - clip[i + 1]) * (x - clip[i])
                if (abs(cross) <= 1e-5) continue
                val side = if (cross > 0) 1 else -1
                if (sign == 0) sign = side else if (side != sign) return false
            }
            return true
        }

        /** The frozen 0.8 px rule, on the drawn outlines when either region is cut or turned. */
        fun collide(a: Region, b: Region): Boolean {
            if (a.clip == null && b.clip == null && a.turn == 0.0 && b.turn == 0.0) {
                return min(a.rect.x + a.rect.w, b.rect.x + b.rect.w) - max(a.rect.x, b.rect.x) > 0.8 &&
                    min(a.rect.y + a.rect.h, b.rect.y + b.rect.h) - max(a.rect.y, b.rect.y) > 0.8
            }
            return polygonsOverlap(outline(a.rect, a.clip, a.turn), outline(b.rect, b.clip, b.turn), 0.8)
        }

        fun regions(plan: Plan): List<Region> {
            val turns = plan.art?.turns ?: Turns()
            return plan.tiles.map { Region(it.rect, it.clip, it.rotationDeg) } +
                listOfNotNull(plan.note?.let { Region(it.rect, null, turns.note) }, plan.music?.let { Region(it.rect, null, turns.music) }) +
                plan.provenance.map { Region(it.rect, null, if (it.role == "sender") turns.sender else turns.brand) }
        }
    }
}
