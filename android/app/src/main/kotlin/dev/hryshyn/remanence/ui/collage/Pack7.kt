package dev.hryshyn.remanence.ui.collage

import dev.hryshyn.remanence.core.model.GeneratorExpression.MarkAlign
import dev.hryshyn.remanence.ui.collage.CardArt.Ink
import dev.hryshyn.remanence.ui.collage.CardArt.Shape
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Plan
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Tile
import dev.hryshyn.remanence.ui.collage.Pack5.Sheet
import dev.hryshyn.remanence.ui.collage.Pack5.box
import dev.hryshyn.remanence.ui.collage.Pack5.plane
import dev.hryshyn.remanence.ui.collage.Pack5.r
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.sin

/**
 * Postcard pack 7 (29 December 2026), the site's `pack7.ts` line for line: seven
 * grammars for three or four media, note and sound optional, the video square
 * always in tile 0 of a `-video` branch.
 *
 * g53 alfama: a belt of azulejo tiles under the main frame.
 * g54 gracht: canal houses side by side, each photo under its gable.
 * g55 vltava: an opera programme, the word on top and a fine check under it.
 * g56 koto: rice paper, the word top to bottom with one red dot after it.
 * g57 marmo: two arches and a thin line of marble lozenges.
 * g58 matinee: wide screens with the title between the scenes.
 * g59 pause: a quiet magazine page whose photos never touch the edge.
 *
 * The front never names a city or a date; those live on the back. `surface` is
 * the word's colour, `edge` the second colour, `accent0` the tile. Every frame
 * is in whole units, and a branch name fixes its geometry for good, as in pack 5.
 */
internal object Pack7 {

    fun plan(gid: Int, n: Int, hasNote: Boolean, hasSound: Boolean, video: Boolean): Plan? {
        if (n != 3 && n != 4) return null
        val content = Content(n == 4, hasNote, video, if (hasSound) 576.0 else 640.0, !hasSound)
        val sheet = when (gid) {
            53 -> alfama(content)
            54 -> gracht(content)
            55 -> vltava(content)
            56 -> koto(content)
            57 -> marmo(content)
            58 -> matinee(content)
            59 -> pause(content)
            else -> return null
        }
        return Pack5.sheetPlan(sheet, n, hasNote, hasSound, video)
    }

    /** What the layout has to hold; [end] is where the photos' part of the card stops. */
    private data class Content(val four: Boolean, val note: Boolean, val video: Boolean, val end: Double, val silent: Boolean)

    private val BAND = r(0, 576, 360, 64)

    private fun cents(value: Double): Double = Math.round(value * 100) / 100.0

    private fun polygon(points: List<Double>, fill: Ink, alpha: Double = 1.0) = Shape.Polygon(points.map(::cents), fill, alpha)

    private fun disc(x: Double, y: Double, radius: Double, fill: Ink) =
        Shape.Slab(listOf(cents(x - radius), cents(y - radius), cents(2 * radius), cents(2 * radius)), cents(radius), 0.0, listOf(0.0, 0.0), fill, 1.0)

    /** Three frames across the card with 4 units between them. */
    private fun three(y: Double, h: Double): List<Tile> = listOf(box(0.0, y, 117.0, h), box(121.0, y, 118.0, h), box(243.0, y, 117.0, h))

    // ------------------------------------------------------------------ g53

    private const val TILE = 24.0

    /** Half a disc hanging from the belt's top edge ([side] 1) or standing on its bottom edge (-1). */
    private fun halfDisc(x: Double, y: Double, radius: Double, side: Int, fill: Ink): Shape =
        polygon((0..8).flatMap { i ->
            val angle = PI * i / 8
            listOf(x + radius * cos(angle), y + side * radius * sin(angle))
        }, fill)

    private val PETAL = listOf(0.0 to 0.0, 1.7 to -2.7, 2.3 to -5.4, 1.7 to -8.0, 0.0 to -10.5, -1.7 to -8.0, -2.3 to -5.4, -1.7 to -2.7)

    /** One row of azulejo tiles: rosettes at the corners, four petals in the middle. */
    private fun azulejo(y: Double): List<Shape> = buildList {
        add(plane(0.0, y, 360.0, TILE, Ink.ACCENT0))
        for (i in 0..15) for (side in listOf(1, -1)) {
            val edge = if (side == 1) y else y + TILE
            add(halfDisc(i * TILE, edge, 8.8, side, Ink.SURFACE))
            add(halfDisc(i * TILE, edge, 6.6, side, Ink.ACCENT0))
            add(halfDisc(i * TILE, edge, 3.4, side, Ink.EDGE))
        }
        for (i in 0 until 15) {
            val cx = i * TILE + TILE / 2
            val cy = y + TILE / 2
            for (turn in 0 until 4) {
                add(polygon(PETAL.flatMap { (px, py) ->
                    val (dx, dy) = when (turn) {
                        0 -> px to py
                        1 -> -py to px
                        2 -> -px to -py
                        else -> py to -px
                    }
                    listOf(cx + dx, cy + dy)
                }, Ink.SURFACE))
            }
            add(disc(cx, cy, 1.8, Ink.ACCENT0))
        }
    }

    private fun alfama(c: Content): Sheet {
        val low = if (c.video) { if (c.silent && !c.note) 184.0 else 172.0 } else if (c.silent) 200.0 else 174.0
        val floor = c.end - (if (c.note) 64 else 26)
        val y = floor - low
        val hero = y - 106
        val tiles = mutableListOf(box(0.0, 0.0, 360.0, hero))
        if (c.video) {
            tiles.add(0, box(0.0, y, low, low))
            val x = low + 4
            val half = (low - 4) / 2
            if (c.four) {
                tiles += box(x, y, 360 - x, half)
                tiles += box(x, y + half + 4, 360 - x, half)
            } else {
                tiles += box(x, y, 360 - x, low)
            }
        } else if (c.four) {
            tiles += three(y, low)
        } else {
            tiles += box(0.0, y, 178.0, low)
            tiles += box(182.0, y, 178.0, low)
        }
        return Sheet(
            slug = "alfama",
            tiles = tiles,
            brand = r(11.0, hero + 24, 338.0, 81.0),
            sender = r(16.0, c.end - 20, 328.0, 14.0),
            note = r(16.0, floor + 3, 328.0, 41.0),
            band = BAND,
            senderAlign = "left",
            art = CardArt(under = azulejo(hero)),
        )
    }

    // ------------------------------------------------------------------ g54

    /** A photo under a gable: [pitch] units of slope, the ridge [flat] of the width to each side of the middle. */
    private fun house(x: Double, y: Double, w: Double, h: Double, pitch: Double, flat: Double): Tile {
        val eave = pitch / h
        return box(x, y, w, h).copy(clip = listOf(0.0, 1.0, 0.0, eave, 0.5 - flat, 0.0, 0.5 + flat, 0.0, 1.0, eave, 1.0, 1.0))
    }

    private fun gracht(c: Content): Sheet {
        val quay = (if (c.silent) 350.0 else 292.0) - (if (c.video && !c.note) 40 else 0)
        val y = quay + 74
        val houses = if (c.four) {
            listOf(house(14.0, 48.0, 106.0, quay - 48, 30.0, 0.16), house(126.0, 16.0, 108.0, quay - 16, 30.0, 0.06), house(240.0, 34.0, 106.0, quay - 34, 30.0, 0.2))
        } else {
            listOf(house(14.0, 46.0, 163.0, quay - 46, 40.0, 0.16), house(183.0, 16.0, 163.0, quay - 16, 40.0, 0.06))
        }
        val square = c.end - y
        val floor = c.end - (if (c.note) 62 else 26)
        return Sheet(
            slug = "gracht",
            tiles = if (c.video) listOf(box(0.0, y, square, square)) + houses else houses + box(0.0, y, 360.0, floor - y),
            brand = r(14.0, quay + 3, 332.0, 68.0),
            sender = if (c.video) r(square + 14, c.end - 22, 332 - square, 14.0) else r(14.0, c.end - 20, 332.0, 14.0),
            note = if (c.video) r(square + 14, y, 332 - square, square - 30) else r(14.0, floor + 2, 332.0, 40.0),
            band = BAND,
            senderAlign = "left",
            art = CardArt(noteStand = if (c.video) CardArt.Stand.TOP else CardArt.Stand.MIDDLE),
        )
    }

    // ------------------------------------------------------------------ g55

    private fun vltava(c: Content): Sheet {
        val y = if (c.note) 148.0 else 110.0
        val tall = (if (c.video) 224.0 else if (c.silent) 336.0 else 296.0) + (if (c.note) 0 else 20)
        val wide = if (c.video) tall else 218.0
        val x = wide + 4
        val half = (tall - 4) / 2
        val row = y + tall + 4
        val beside = if (c.four) {
            listOf(box(x, y, 360 - x, half), box(x, y + half + 4, 360 - x, half))
        } else {
            listOf(box(x, y, 360 - x, tall))
        }
        return Sheet(
            slug = "vltava",
            tiles = listOf(box(0.0, y, wide, tall)) + beside + box(0.0, row, 360.0, c.end - row),
            brand = r(14, 0, 332, 75),
            sender = r(14.0, y - 18, 332.0, 14.0),
            note = r(14, 88, 332, 41),
            band = BAND,
            senderAlign = "left",
            art = CardArt(under = List(83) { i -> plane(14.0 + i * 4, 78.0 + i % 2 * 4, 4.0, 4.0, Ink.SURFACE) }),
        )
    }

    // ------------------------------------------------------------------ g56

    /** Advance of the whole word in `StudySerif` 400 with the styles' tracking, per unit of size. */
    private const val KOTO_ADVANCE = 4.73
    private const val KOTO_SIZE = 64.0

    private fun koto(c: Content): Sheet {
        val hero = (if (c.video) { if (c.silent) 342.0 else 298.0 } else if (c.silent) 372.0 else 330.0) + (if (c.note) 0 else 44)
        val y = hero + 4
        val low = if (c.video) 188.0 else if (c.silent) 160.0 else 150.0
        val tiles = mutableListOf(box(0.0, 0.0, 276.0, hero))
        if (c.video) {
            tiles.add(0, box(172.0, y, 188.0, 188.0))
            if (c.four) {
                tiles += box(0.0, y, 168.0, 92.0)
                tiles += box(0.0, y + 96, 168.0, 92.0)
            } else {
                tiles += box(0.0, y, 168.0, 188.0)
            }
        } else if (c.four) {
            tiles += three(y, low)
        } else {
            tiles += box(0.0, y, 150.0, low)
            tiles += box(154.0, y, 206.0, low)
        }
        val foot = y + low
        val reach = hero - 46
        val size = min(KOTO_SIZE, floor(reach / KOTO_ADVANCE))
        return Sheet(
            slug = "koto",
            tiles = tiles,
            brand = r(286.0, 16.0, 66.0, reach),
            sender = r(20.0, if (c.note) foot + 58 else foot + 14, 320.0, 14.0),
            note = r(20.0, foot + 12, 320.0, 42.0),
            band = BAND,
            brandAxis = "vertical-down",
            brandAlign = "left",
            senderAlign = "left",
            art = CardArt(under = listOf(disc(304.0, 16.0 + Math.round(size * KOTO_ADVANCE) + 13, 5.0, Ink.EDGE)) +
                if (c.silent) emptyList() else listOf(plane(20.0, c.end - 1, 320.0, 1.0, Ink.INK))),
        )
    }

    // ------------------------------------------------------------------ g57

    /** The half circle over an arch as unit steps, left springing to right. */
    private const val ARCH_STEPS = 16

    /** A photo under a round arch. */
    private fun arch(x: Double, y: Double, w: Double, h: Double): Tile = box(x, y, w, h).copy(clip = buildList {
        add(0.0)
        add(1.0)
        for (i in 0..ARCH_STEPS) {
            val angle = PI * i / ARCH_STEPS
            add(0.5 - 0.5 * cos(angle))
            add(w / 2 * (1 - sin(angle)) / h)
        }
        add(1.0)
        add(1.0)
    })

    /** A thread of stone one unit wide, 4 units outside the arch. */
    private fun thread(x: Double, y: Double, w: Double, h: Double): List<Shape> {
        val inner = 3.6
        val outer = 4.4
        val springing = y + w / 2
        val base = y + h
        fun at(i: Int, grow: Double): List<Double> {
            val angle = PI * i / ARCH_STEPS
            return listOf(x + w / 2 - (w / 2 + grow) * cos(angle), springing - (w / 2 + grow) * sin(angle))
        }
        return listOf(
            plane(x - outer, springing, outer - inner, base + outer - springing, Ink.SURFACE, 0.7),
            plane(x + w + inner, springing, outer - inner, base + outer - springing, Ink.SURFACE, 0.7),
            plane(x - inner, base + inner, w + 2 * inner, outer - inner, Ink.SURFACE, 0.7),
        ) + List(ARCH_STEPS) { i -> polygon(at(i, outer) + at(i + 1, outer) + at(i + 1, inner) + at(i, inner), Ink.SURFACE, 0.7) }
    }

    private fun marmo(c: Content): Sheet {
        val y = 104.0
        val floor = c.end - (if (c.note) 62 else 28)
        val under = ArrayList<Shape>()
        // Lozenges of two marbles in one fine line.
        for (i in 0 until 18) {
            val x = 18.0 + i * 18
            under += polygon(listOf(x, 86.5, x + 9, 83.0, x + 18, 86.5, x + 9, 90.0), if (i % 2 == 0) Ink.SURFACE else Ink.EDGE)
        }
        val tiles = ArrayList<Tile>()
        if (c.video) {
            val square = if (c.silent) 214.0 else 200.0
            val row = y + square + 12
            val x = 18 + square + 11
            val w = 324 - square - 16
            tiles += box(18.0, y, square, square)
            tiles += arch(x, y, w, square)
            under += thread(x, y, w, square)
            if (c.four) {
                tiles += box(18.0, row, 160.0, floor - row)
                tiles += box(182.0, row, 160.0, floor - row)
            } else {
                tiles += box(18.0, row, 324.0, floor - row)
            }
        } else {
            val tall = (if (c.silent) 270.0 else 226.0) + (if (c.note) 0 else 14)
            val row = y + tall + 12
            tiles += arch(23.0, y, 150.0, tall)
            tiles += arch(187.0, y, 150.0, tall)
            under += thread(23.0, y, 150.0, tall)
            under += thread(187.0, y, 150.0, tall)
            if (c.four) {
                tiles += box(18.0, row, 122.0, floor - row)
                tiles += box(144.0, row, 198.0, floor - row)
            } else {
                tiles += box(18.0, row, 324.0, floor - row)
            }
        }
        return Sheet(
            slug = "marmo",
            tiles = tiles,
            brand = r(18, 2, 324, 74),
            sender = r(18.0, c.end - 20, 324.0, 14.0),
            note = r(18.0, floor + 2, 324.0, 40.0),
            band = BAND,
            senderAlign = "left",
            art = CardArt(under = under),
        )
    }

    // ------------------------------------------------------------------ g58

    /** The title's own strip between two scenes. */
    private const val TITLE = 72.0

    private fun matinee(c: Content): Sheet {
        val floor = c.end - (if (c.note) 62 else 24)
        val screens = floor - TITLE
        val first: Double
        val tiles: List<Tile>
        if (c.video) {
            val square = 212.0
            first = screens - square
            val y = first + TITLE
            tiles = listOf(box(0.0, y, square, square), box(0.0, 0.0, 360.0, first)) +
                if (c.four) listOf(box(216.0, y, 144.0, 104.0), box(216.0, y + 108, 144.0, 104.0)) else listOf(box(216.0, y, 144.0, square))
        } else if (c.four) {
            val pair = if (c.silent) 130.0 else 118.0
            first = floor((screens - 4 - pair) / 2)
            val y = first + TITLE
            val last = y + pair + 4
            tiles = listOf(box(0.0, 0.0, 360.0, first), box(0.0, y, 178.0, pair), box(182.0, y, 178.0, pair), box(0.0, last, 360.0, floor - last))
        } else {
            first = floor((screens - 4) / 3)
            val y = first + TITLE
            val last = y + first + 4
            tiles = listOf(box(0.0, 0.0, 360.0, first), box(0.0, y, 360.0, first), box(0.0, last, 360.0, floor - last))
        }
        return Sheet(
            slug = "matinee",
            tiles = tiles,
            brand = r(8.0, first + 2, 344.0, 69.0),
            sender = r(12.0, c.end - 19, 336.0, 14.0),
            note = r(12.0, floor + 2, 336.0, 40.0),
            band = BAND,
            senderAlign = "center",
            art = CardArt(noteAlign = MarkAlign.CENTER),
        )
    }

    // ------------------------------------------------------------------ g59

    private fun pause(c: Content): Sheet {
        val y = if (c.silent) 42.0 else 26.0
        val spare = if (c.note) 0.0 else 40.0
        val tiles: List<Tile>
        val foot: Double
        if (c.four && c.video) {
            val h = (if (c.silent) 204.0 else 158.0) + spare
            foot = y + 190 + h
            tiles = listOf(box(28.0, y, 186.0, 186.0), box(218.0, y, 114.0, 186.0), box(28.0, y + 190, 114.0, h), box(146.0, y + 190, 186.0, h))
        } else if (c.four) {
            val a = (if (c.silent) 230.0 else 200.0) + spare / 2
            val b = (if (c.silent) 190.0 else 166.0) + spare / 2
            foot = y + a + 4 + b
            tiles = listOf(box(28.0, y, 172.0, a), box(204.0, y, 128.0, a), box(28.0, y + a + 4, 128.0, b), box(160.0, y + a + 4, 172.0, b))
        } else {
            val hero = if (c.video) 240.0 else (if (c.silent) 290.0 else 256.0) + spare
            val low = if (c.video) (if (c.silent) 166.0 else 122.0) + spare else if (c.silent) 140.0 else 122.0
            foot = y + hero + 4 + low
            tiles = listOf(box(60.0, y, 240.0, hero), box(60.0, y + hero + 4, 118.0, low), box(182.0, y + hero + 4, 118.0, low))
        }
        val x = if (c.four) 28.0 else 60.0
        val w = 360 - 2 * x
        val word = foot + 4
        return Sheet(
            slug = "pause",
            tiles = tiles,
            brand = r(x, word, w, 66.0),
            sender = r(x, if (c.note) c.end - 28 else word + 72, w, 14.0),
            note = r(x, word + 68, w, c.end - 32 - word - 68),
            band = BAND,
            brandAlign = "left",
            senderAlign = "left",
            art = CardArt(
                noteStand = CardArt.Stand.TOP,
                under = if (c.silent) emptyList() else listOf(plane(20.0, c.end - 1, 320.0, 1.0, Ink.INK)),
            ),
        )
    }
}
