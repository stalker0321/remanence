package dev.hryshyn.remanence.ui.collage

import dev.hryshyn.remanence.core.model.GeneratorExpression.MarkAlign
import dev.hryshyn.remanence.ui.collage.CardArt.Ink
import dev.hryshyn.remanence.ui.collage.CardArt.Shape
import dev.hryshyn.remanence.ui.collage.CardArt.Stand
import dev.hryshyn.remanence.ui.collage.CardArt.Syllable
import dev.hryshyn.remanence.ui.collage.CardArt.Turns
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Mark
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Music
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Note
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Plan
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Rect
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Tile
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/**
 * Postcard pack 5 (22 December 2026), the site's `pack5.ts` line for line:
 * five grammars drawn by hand on the 360 × 640 canvas for three or four media,
 * note and sound optional.
 *
 * g46 leporello: a folded paper strip whose faces are the photos.
 * g47 slant: every cut, the word, the note and the band lie at 14°.
 * g48 syllables: Re-ma-nen-ce set in the photo rows; the video sits beside "nen".
 * g49 slides: mounted slides on a light table; the video is the 6 × 6 hero.
 * g50 pinwheel: four blades around a square; the video is the axis.
 *
 * g46 and g47 have no square, so they never seat video. A branch name fixes
 * its geometry for good: recipients look the drawing up by that name.
 */
internal object Pack5 {

    /** One layout before the content decides which of its regions it keeps; [Pack6] draws on it too. */
    class Sheet(
        val slug: String,
        val tiles: List<Tile>,
        val brand: Rect,
        val sender: Rect,
        val note: Rect,
        val band: Rect,
        val senderAlign: String,
        val art: CardArt,
        val brandAxis: String = "horizontal",
        val brandAlign: String = "center",
        val senderAxis: String = "horizontal",
    )

    fun plan(gid: Int, n: Int, hasNote: Boolean, hasSound: Boolean, video: Boolean): Plan? {
        if ((n != 3 && n != 4) || (video && gid < 48)) return null
        val four = n == 4
        val sheet = when (gid) {
            46 -> leporello(four, hasNote, hasSound)
            47 -> slant(four, hasNote, hasSound)
            48 -> syllables(four, hasNote, hasSound, video)
            49 -> slides(four, hasNote, hasSound)
            50 -> pinwheel(four, hasNote, hasSound)
            else -> return null
        }
        return sheetPlan(sheet, n, hasNote, hasSound, video)
    }

    /** The plan of a sheet; its branch names the content shape, and with it the drawing. */
    fun sheetPlan(sheet: Sheet, n: Int, hasNote: Boolean, hasSound: Boolean, video: Boolean): Plan =
        Plan(
            branch = "${sheet.slug}-$n" + (if (hasNote) "-note" else "") + (if (hasSound) "-band" else "") + (if (video) "-video" else ""),
            tiles = sheet.tiles.mapIndexed { index, tile -> tile.copy(photoId = "$index") },
            note = if (hasNote) Note(sheet.note, "short") else null,
            music = if (hasSound) Music(sheet.band, "plate") else null,
            provenance = listOf(
                Mark("Remanence", sheet.brand, 26.0, sheet.brandAxis, sheet.brandAlign, false, 700, "StudySans"),
                Mark("sender", sheet.sender, 14.0, sheet.senderAxis, sheet.senderAlign, false, 400, "StudySans"),
            ),
            decor = emptyList(),
            art = sheet.art,
        )

    fun r(x: Double, y: Double, w: Double, h: Double) = Rect(x, y, w, h)

    fun r(x: Int, y: Int, w: Int, h: Int) = Rect(x.toDouble(), y.toDouble(), w.toDouble(), h.toDouble())

    private fun round(value: Double): Double = Math.round(value).toDouble()

    fun box(x: Double, y: Double, w: Double, h: Double) = Tile("", r(x, y, w, h), "rect", listOf(1.0))

    /** A photo cut to a polygon: its whole-unit bounding box and the outline inside it. */
    private fun cutTile(points: List<Double>): Tile {
        val xs = points.filterIndexed { i, _ -> i % 2 == 0 }
        val ys = points.filterIndexed { i, _ -> i % 2 == 1 }
        val x = floor(xs.min())
        val y = floor(ys.min())
        val w = ceil(xs.max()) - x
        val h = ceil(ys.max()) - y
        return Tile("", r(x, y, w, h), "rect", listOf(1.0), clip = points.mapIndexed { i, v -> if (i % 2 == 0) (v - x) / w else (v - y) / h })
    }

    fun plane(x: Double, y: Double, w: Double, h: Double, fill: Ink, alpha: Double = 1.0) =
        Shape.Polygon(listOf(x, y, x + w, y, x + w, y + h, x, y + h), fill, alpha)

    // ------------------------------------------------------------------ g46

    private const val HEAD = 104.0

    private fun leporello(four: Boolean, hasNote: Boolean, hasSound: Boolean): Sheet {
        val end = (if (hasSound) 576.0 else 640.0) - 14
        val tail = end - (if (hasNote) 92 else 50)
        val run = tail - HEAD
        // Four photos share three faces: the middle one is split.
        val second = HEAD + round(run * (if (four) 0.35 else 0.38))
        val third = HEAD + round(run * (if (four) 0.68 else 0.66))
        val folds = listOf(-30.0, HEAD, second, third, tail, end)

        /** Fold [i] as left x, left y, right x, right y: the strip leans one way, then the other. */
        fun fold(i: Int): List<Double> =
            if (i % 2 == 1) listOf(8.0, folds[i] + 10, 352.0, folds[i] - 10) else listOf(42.0, folds[i] - 9, 322.0, folds[i] + 9)

        fun face(i: Int): List<Double> {
            val a = fold(i)
            val b = fold(i + 1)
            return listOf(a[0], a[1], a[2], a[3], b[2], b[3], b[0], b[1])
        }

        /** The strip's outline, grown by [k] and moved: also its soft shadow, in steps. */
        fun strip(k: Double, dx: Double, dy: Double): List<Double> {
            val left = ArrayList<List<Double>>()
            val right = ArrayList<List<Double>>()
            for (i in 0..5) {
                val (lx, ly, rx, ry) = fold(i)
                val low = if (i == 5) k else 0.0
                left += listOf(lx - k + dx, ly + dy + low)
                right.add(0, listOf(rx + k + dx, ry + dy + low))
            }
            return (left + right).flatten()
        }
        val under = listOf(12.0, 9.0, 6.0, 3.0, 0.0).map { Shape.Polygon(strip(it, 7.0, 9.0), Ink.BLACK, 0.08) } +
            Shape.Polygon(strip(0.0, 0.0, 0.0), Ink.SURFACE, 1.0)
        val middle = face(2)
        val tiles = ArrayList<Tile>()
        tiles += cutTile(face(1))
        if (four) {
            val top = (middle[1] + middle[3]) / 2
            val bottom = (middle[5] + middle[7]) / 2
            tiles += cutTile(listOf(middle[0], middle[1], 177.0, top, 177.0, bottom, middle[6], middle[7]))
            tiles += cutTile(listOf(183.0, top, middle[2], middle[3], middle[4], middle[5], 183.0, bottom))
        } else {
            tiles += cutTile(middle)
        }
        tiles += cutTile(face(3))
        val over = ArrayList<Shape>()
        for (i in 1..3) over += Shape.Fold(face(i), lit = i % 2 == 1)
        for (i in 1..4) {
            val (lx, ly, rx, ry) = fold(i)
            val line = listOf(lx, ly - 0.6, rx, ry - 0.6, rx, ry + 0.6, lx, ly + 0.6)
            over += if (i % 2 == 1) Shape.Polygon(line, Ink.WHITE, 0.55) else Shape.Polygon(line, Ink.BLACK, 0.4)
        }
        val mid = (tail + end) / 2
        return Sheet(
            slug = "leporello",
            tiles = tiles,
            brand = r(34, 13, 292, 84),
            sender = r(60.0, if (hasNote) mid + 15 else mid - 10, 240.0, 18.0),
            note = r(46.0, mid - 37, 268.0, 46.0),
            band = r(0, 576, 360, 64),
            senderAlign = "center",
            art = CardArt(under = under, over = over, turns = Turns(brand = -3.3), noteAlign = MarkAlign.CENTER, noteGround = Ink.SURFACE),
        )
    }

    // ------------------------------------------------------------------ g47

    /** Every line of the sheet is y = c − x / 4. */
    private const val SLOPE = 0.25
    private const val SLANT = -14.036

    /** The part of a convex polygon where a·x + b·y ≤ c. */
    private fun cut(points: List<Double>, a: Double, b: Double, c: Double): List<Double> {
        val out = ArrayList<Double>()
        for (i in points.indices step 2) {
            val j = (i + 2) % points.size
            val x0 = points[i]
            val y0 = points[i + 1]
            val x1 = points[j]
            val y1 = points[j + 1]
            val d0 = a * x0 + b * y0 - c
            val d1 = a * x1 + b * y1 - c
            if (d0 <= 0) {
                out += x0
                out += y0
            }
            if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) {
                val t = d0 / (d0 - d1)
                out += x0 + t * (x1 - x0)
                out += y0 + t * (y1 - y0)
            }
        }
        return out
    }

    /** Hundredths of a unit: finer than any screen shows, and the same number everywhere. */
    private fun snap(points: List<Double>): List<Double> = points.map { round(it * 100) / 100 }

    private fun slant(four: Boolean, hasNote: Boolean, hasSound: Boolean): Sheet {
        val end = if (hasNote) 632.0 else if (hasSound) 642.0 else 662.0
        val low = if (hasSound) end - 69 else end
        val c1 = round((low - 100) * (if (four) 0.6 else 0.565))
        val c2 = c1 + 100
        val canvas = listOf(0.0, 0.0, 360.0, 0.0, 360.0, 640.0, 0.0, 640.0)
        fun zone(from: Double, to: Double) = cut(cut(canvas, -SLOPE, -1.0, -from), SLOPE, 1.0, to)

        /** Cuts a zone in two across the slant, 7 units apart, through ([x0], [y0]). */
        fun split(points: List<Double>, x0: Double, y0: Double): List<Tile> {
            val at = x0 - SLOPE * y0
            return listOf(cutTile(snap(cut(points, 1.0, -SLOPE, at - 3.5))), cutTile(snap(cut(points, -1.0, SLOPE, -(at + 3.5)))))
        }
        val top = zone(-200.0, c1 - 7)
        val under = ArrayList<Shape>()
        under += Shape.Polygon(snap(zone(c1, c2)), Ink.SURFACE, 1.0)
        if (hasSound) under += Shape.Polygon(snap(zone(end - 62, end)), Ink.SOUND, 1.0)
        return Sheet(
            slug = "slant",
            tiles = (if (four) split(top, 212.0, 120.0) else listOf(cutTile(snap(top)))) +
                split(zone(c2 + 7, low), if (four) 196.0 else 172.0, (c2 + low) / 2 - 45),
            brand = r(16.0, c1 - 41, 328.0, 92.0),
            sender = if (hasNote) r(193, 599, 150, 20) else r(213, 605, 130, 20),
            note = r(92, 584, 252, 22),
            band = r(0.0, end - 106, 360.0, 60.0),
            senderAlign = "right",
            art = CardArt(under = under, turns = Turns(SLANT, SLANT, SLANT, SLANT), noteAlign = MarkAlign.RIGHT),
        )
    }

    // ------------------------------------------------------------------ g48

    private fun syllables(four: Boolean, hasNote: Boolean, hasSound: Boolean, video: Boolean): Sheet {
        val height = if (hasSound) 568.0 else 626.0
        // The text column beside each photo: wide enough for the syllable in every style.
        val columns = if (four) listOf(122.0, 146.0, 160.0, 128.0) else listOf(228.0, 157.0, 128.0)
        val letters = if (four) listOf(0, 2, 4, 7, 9) else listOf(0, 4, 7, 9)
        val free = height - 8 * (columns.size - 1)
        val rows = if (four) {
            val lead = if (video) 172.0 else if (hasNote) 164.0 else floor(free / 4)
            val rest = floor((free - lead) / 3)
            listOf(rest, rest, free - 3 * rest, rest)
        } else {
            val lead = if (video) 203.0 else round(free * 0.34)
            val first = round((free - lead) * (if (hasNote) 0.54 else 0.47))
            listOf(first, lead, free - lead - first)
        }
        val tiles = ArrayList<Tile>()
        val parts = ArrayList<Syllable>()
        var note = r(0, 0, 1, 1)
        var sender = note
        var y = 0.0
        columns.forEachIndexed { i, column ->
            val h = rows[i]
            val left = i % 2 == 0
            val nen = i == columns.size - 2
            val width = if (video && nen) h else 360 - column
            tiles += box(if (left) 360 - width else 0.0, y, width, h)
            val x = if (left) 14.0 else 360 - column + 12
            parts += Syllable(letters[i], letters[i + 1], r(x, y + h - 74, column - 26, 74.0),
                if (left) MarkAlign.LEFT else MarkAlign.RIGHT, if (four || i == 0) i else i + 1)
            if (i == (if (four) 2 else 0)) {
                val pad = if (four) 4 else 16
                note = r(x, y + pad, column - 26, h - 74 - pad - 6)
            }
            if (i == columns.size - 1) sender = r(x, y + 3, column - 26, 18.0)
            y += h + 8
        }
        return Sheet(
            slug = "syllables",
            tiles = tiles,
            brand = parts[0].rect.copy(),
            sender = sender,
            note = note,
            band = r(0, 576, 360, 64),
            brandAlign = "left",
            senderAlign = if (four) "right" else "left",
            art = CardArt(noteStand = Stand.TOP, syllables = parts),
        )
    }

    // ------------------------------------------------------------------ g49

    private fun slides(four: Boolean, hasNote: Boolean, hasSound: Boolean): Sheet {
        val floorY = (if (hasSound) 562.0 else 628.0) - (if (hasNote) 46 else 0)
        val under = ArrayList<Shape>()
        under += Shape.Glow(Ink.ACCENT0)
        val tiles = ArrayList<Tile>()

        /**
         * One slide: the mount turned about its middle, its window [side] in
         * from the edges with [label] under it. The window lands on whole units
         * and the rest of the slide follows it. Returns where a box of the
         * unturned slide ends up.
         */
        fun mount(
            x: Double, y: Double, w: Double, h: Double,
            turn: Double, side: Double, label: Double, spot: Boolean, dash: Boolean,
        ): (Double, Double, Double, Double) -> Rect {
            val ww = w - 2 * side
            val wh = h - side - label
            val (cx, cy) = CardArt.turnPoint(x + side + ww / 2, y + side + wh / 2, x + w / 2, y + h / 2, turn)
            val window = r(round(cx - ww / 2), round(cy - wh / 2), ww, wh)
            val dx = window.x - x - side
            val dy = window.y - y - side
            val pivot = listOf(window.x + ww / 2, window.y + wh / 2)
            fun slab(bx: Double, by: Double, bw: Double, bh: Double, radius: Double, fill: Ink, alpha: Double = 1.0) {
                under += Shape.Slab(listOf(bx + dx, by + dy, bw, bh), radius, turn, pivot, fill, alpha)
            }
            for (k in listOf(10.0, 7.5, 5.0, 2.5, 0.0)) slab(x + 3 - k, y + 6 - k, w + 2 * k, h + 2 * k, 9 + k, Ink.BLACK, 0.1)
            slab(x, y, w, h, 9.0, Ink.EDGE)
            slab(x + 1.6, y + 1.6, w - 3.2, h - 3.2, 7.4, Ink.SURFACE)
            slab(x + side - 0.7, y + side - 0.7, ww + 1.4, wh + 1.4, 6.7, Ink.BLACK, 0.4)
            if (spot) slab(x + side + 0.6, y + h - label / 2 - 4.4, 8.8, 8.8, 4.4, Ink.ACCENT2)
            if (dash) slab(x + w - side - 26, y + h - label / 2 - 0.7, 26.0, 1.4, 0.0, Ink.ACCENT1, 0.55)
            tiles += Tile("", window, "round", listOf(1.0), rotationDeg = turn)
            return { bx, by, bw, bh ->
                val (mx, my) = CardArt.turnPoint(bx + dx + bw / 2, by + dy + bh / 2, pivot[0], pivot[1], turn)
                r(round(mx - bw / 2), round(my - bh / 2), bw, bh)
            }
        }
        val note = r(19.0, floorY + 5, 322.0, 40.0)
        val band = r(12, 568, 336, 60)
        if (!four) {
            val window = floor(min(286.0, max(238.0, (floorY - 16) * 0.6 - 56)))
            val w = window + 24
            val h = window + 56
            val x = round((360 - w) / 2 + (320 - w) * 0.3)
            val place = mount(x, 16.0, w, h, -2.2, 12.0, 44.0, spot = false, dash = false)
            val y = h + 34
            val rest = floorY - y - 6
            mount(16.0, y, 170.0, rest - 6, 2.6, 11.0, 20.0, spot = true, dash = true)
            mount(200.0, y + 8, 146.0, rest - 10, -2.4, 11.0, 20.0, spot = true, dash = true)
            return Sheet(
                slug = "slides", tiles = tiles,
                brand = place(x + 13, h - 26, window - 109, 40.0),
                sender = place(x + w - 113, h - 16, 100.0, 20.0),
                note = note, band = band, brandAlign = "left", senderAlign = "right",
                art = CardArt(under = under, turns = Turns(brand = -2.2, sender = -2.2), noteAlign = MarkAlign.CENTER,
                    brandInk = Ink.ACCENT1, senderInk = Ink.ACCENT1, bandRadius = 9.0),
            )
        }
        // Four slides: the word leaves the mount and runs across the glass.
        val room = floorY - (if (hasNote) 4 else 8) - 46 - 18 - 14 - 234
        val rest = min(232.0, room - 18)
        val gap = (room - rest) / 2
        val y1 = round(14 + gap * 0.35)
        val y2 = round(y1 + 234 + gap * 1.1)
        val place = mount(11.0, y1, 220.0, 234.0, -2.0, 12.0, 26.0, spot = true, dash = false)
        mount(243.0, y1 + 16, 106.0, 228.0, 2.4, 11.0, 20.0, spot = true, dash = true)
        mount(14.0, y2, 178.0, rest - 8, 2.0, 11.0, 20.0, spot = true, dash = true)
        mount(208.0, y2 + 12, 138.0, rest - 16, -2.6, 11.0, 20.0, spot = true, dash = true)
        return Sheet(
            slug = "slides", tiles = tiles,
            brand = r(17.0, floorY - 69, 326.0, 74.0),
            sender = place(56.0, y1 + 211, 161.0, 20.0),
            note = note, band = band, senderAlign = "right",
            art = CardArt(under = under, turns = Turns(sender = -2.0), noteAlign = MarkAlign.CENTER, senderInk = Ink.ACCENT1, bandRadius = 9.0),
        )
    }

    // ------------------------------------------------------------------ g50

    private fun pinwheel(four: Boolean, hasNote: Boolean, hasSound: Boolean): Sheet {
        val foot = if (!four) 0.0 else if (hasNote) 76.0 else 36.0
        val under = (if (foot > 0) foot + 8 else 0.0) + (if (hasSound) 72 else 0)
        val free = 640 - 174 - 16 - under
        val top = round(free * (if (four) 0.55 else 0.5))
        val axis = top + 8
        val low = axis + 182
        val drop = free - top
        // Without a note the colour blade stops beside the square and the last photo runs full width.
        val wide = !four && !hasNote
        val x = if (wide) 0.0 else 112.0
        val tiles = arrayListOf(box(112.0, axis, 174.0, 174.0), box(0.0, 0.0, 286.0, top), box(x, low, 360 - x, drop))
        if (four) tiles += box(0.0, axis, 104.0, 640 - axis)
        val footY = low + drop + 8
        return Sheet(
            slug = "pinwheel",
            tiles = tiles,
            brand = r(294.0, 12.0, 66.0, axis + 150),
            sender = if (four) r(126.0, if (hasNote) footY + 51 else footY + 8, 220.0, 20.0)
            else if (wide) r(12.0, axis + 146, 86.0, 20.0) else r(12, 610, 86, 20),
            note = if (four) r(126.0, footY + 7, 220.0, 40.0) else r(12.0, axis + 14, 86.0, 640 - axis - 58),
            band = r(x, 576.0, 360 - x, 64.0),
            brandAxis = "vertical-down",
            senderAlign = "left",
            art = CardArt(
                under = listOf(
                    plane(294.0, 0.0, 66.0, axis + 174, Ink.EDGE),
                    if (four) plane(112.0, footY, 248.0, foot, Ink.SURFACE)
                    else plane(0.0, axis, 104.0, if (wide) 174.0 else 640 - axis, Ink.SURFACE),
                ),
                noteStand = Stand.TOP,
                noteGround = Ink.SURFACE,
            ),
        )
    }
}
