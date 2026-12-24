package dev.hryshyn.remanence.ui.collage

import dev.hryshyn.remanence.ui.collage.CardArt.Ink
import dev.hryshyn.remanence.ui.collage.CardArt.Shape
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Plan
import dev.hryshyn.remanence.ui.collage.Pack5.Sheet
import dev.hryshyn.remanence.ui.collage.Pack5.box
import dev.hryshyn.remanence.ui.collage.Pack5.plane
import dev.hryshyn.remanence.ui.collage.Pack5.r
import kotlin.math.min

/**
 * Postcard pack 6 (24 December 2026), the site's `pack6.ts` line for line: two
 * night grammars for three or four media, note and sound optional, the video
 * square always in tile 0.
 *
 * g51 signs («Вывески»): lit boxes hung on both sides of a mast that carries the word.
 * g52 trail («Шлейф»): five sheets of coloured card fanned out behind the hero.
 *
 * Nothing here is ever drawn over a photo: every shape lies under them, and
 * the trail's sheets are plain card, not copies of the picture. A branch name
 * fixes its geometry for good, as in pack 5.
 */
internal object Pack6 {

    fun plan(gid: Int, n: Int, hasNote: Boolean, hasSound: Boolean, video: Boolean): Plan? {
        if (n != 3 && n != 4) return null
        val sheet = when (gid) {
            51 -> signs(n == 4, hasNote, hasSound)
            52 -> trail(n == 4, hasNote, hasSound)
            else -> return null
        }
        return Pack5.sheetPlan(sheet, n, hasNote, hasSound, video)
    }

    private fun round(value: Double): Double = Math.round(value).toDouble()

    private fun slab(x: Double, y: Double, w: Double, h: Double, radius: Double, fill: Ink, alpha: Double = 1.0) =
        Shape.Slab(listOf(x, y, w, h), radius, 0.0, listOf(0.0, 0.0), fill, alpha)

    // ------------------------------------------------------------------ g51

    private const val MAST = 121.0
    private const val MAST_WIDTH = 54.0
    private const val SIGN_GAP = 11.0

    /** Soft light or shade around a box, in eight translucent steps. */
    private fun halo(x: Double, y: Double, w: Double, h: Double, radius: Double, fill: Ink, top: Double, reach: Double): List<Shape> =
        List(8) { i ->
            val g = reach * (1 - i / 8.0)
            slab(x - g, y - g, w + 2 * g, h + 2 * g, radius + g, fill, round(top * (i + 1) * 1000 / 28) / 1000)
        }

    private fun signs(four: Boolean, hasNote: Boolean, hasSound: Boolean): Sheet {
        val end = if (hasSound) 552.0 else 622.0
        val light = ArrayList<Shape>()
        val boxes = ArrayList<Shape>()

        /** A lit box and the two arms that hold it to the mast. */
        fun plate(x: Double, y: Double, w: Double, h: Double) {
            val left = x < MAST
            val from = if (left) x + w else MAST + MAST_WIDTH
            val arm = (if (left) MAST else x) - from
            light += halo(x, y, w, h, 5.0, Ink.EDGE, 0.42, 11.0)
            boxes += plane(from, y + 14, arm, 4.0, Ink.EDGE)
            boxes += plane(from, y + h - 18, arm, 4.0, Ink.EDGE)
            boxes += slab(x, y, w, h, 5.0, Ink.SURFACE)
        }
        fun sign(x: Double, y: Double, w: Double, h: Double): FrozenGrammarPlans.Tile {
            plate(x, y, w, h)
            return box(x + 4, y + 4, w - 8, h - 8)
        }
        val hero = sign(182.0, 18.0, 170.0, 170.0)
        val top = 18 + 170 + SIGN_GAP
        val rest = end - top
        // Without a note the left signs hang in the middle: a taller photo would be a slit.
        val noteHeight = if (hasSound) 148.0 else 188.0
        val tall = if (hasNote) end - 87 - SIGN_GAP - noteHeight else if (hasSound) 330.0 else 345.0
        val head = if (hasNote) 40.0 else round((end - 47 - tall) / 2)
        plate(8.0, head, 106.0, 36.0)
        val tiles = mutableListOf(hero, sign(8.0, head + 47, 106.0, tall))
        if (four) {
            val upper = round((rest - SIGN_GAP) * 0.55)
            tiles += sign(182.0, top, 170.0, upper)
            tiles += sign(182.0, top + upper + SIGN_GAP, 170.0, rest - upper - SIGN_GAP)
        } else {
            tiles += sign(182.0, top, 170.0, rest)
        }
        val noteTop = end - noteHeight
        if (hasNote) plate(8.0, noteTop, 106.0, noteHeight)
        if (hasSound) light += halo(10.0, 564.0, 340.0, 62.0, 7.0, Ink.SOUND, 0.42, 11.0)
        return Sheet(
            slug = "signs",
            tiles = tiles,
            brand = r(MAST, 20.0, MAST_WIDTH, end - 40),
            sender = r(10.0, head + 8, 102.0, 20.0),
            note = r(18.0, noteTop + 12, 90.0, noteHeight - 24),
            band = r(10, 564, 340, 62),
            brandAxis = "vertical-down",
            brandAlign = "left",
            senderAlign = "center",
            art = CardArt(
                under = light +
                    halo(MAST + 2, -20.0, MAST_WIDTH, 680.0, 0.0, Ink.BLACK, 0.3, 7.0) +
                    plane(MAST, 0.0, MAST_WIDTH, 640.0, Ink.EDGE) +
                    plane(MAST + 3, 0.0, 1.0, 640.0, Ink.ACCENT0, 0.35) +
                    plane(MAST + MAST_WIDTH - 4, 0.0, 1.0, 640.0, Ink.ACCENT0, 0.35) +
                    boxes,
                noteGround = Ink.SURFACE,
                bandRadius = 7.0,
            ),
        )
    }

    // ------------------------------------------------------------------ g52

    private const val HERO = 240.0
    private const val STEP = 16.0

    /** The sheets from the farthest to the nearest. */
    private val SHEETS = listOf(Ink.ACCENT3, Ink.ACCENT2, Ink.ACCENT1, Ink.ACCENT0, Ink.EDGE)

    private fun trail(four: Boolean, hasNote: Boolean, hasSound: Boolean): Sheet {
        val x = 14.0
        val y = 14 + SHEETS.size * STEP
        val under = ArrayList<Shape>()
        SHEETS.forEachIndexed { i, fill ->
            val k = (SHEETS.size - i) * STEP
            // Each sheet keeps a thin line of paper around it; the surface is the paper here.
            under += plane(x + k - 1.3, y - k - 1.3, HERO + 2.6, HERO + 2.6, Ink.SURFACE)
            under += plane(x + k + 1.3, y - k + 1.3, HERO - 2.6, HERO - 2.6, fill)
        }
        under += plane(x - 1.3, y - 1.3, HERO + 2.6, HERO + 2.6, Ink.SURFACE)
        val foot = y + HERO
        val end = if (hasSound) 560.0 else 626.0
        val row = foot + 78
        val tall = min((if (hasNote) end - 53 else end) - row, if (four) 205.0 else 214.0)
        val tiles = mutableListOf(box(x, y, HERO, HERO))
        if (four) {
            tiles += box(14.0, row, 105.0, tall)
            tiles += box(127.0, row, 106.0, tall)
            tiles += box(241.0, row, 105.0, tall)
        } else {
            tiles += box(14.0, row, 200.0, tall)
            tiles += box(222.0, row, 124.0, tall)
        }
        return Sheet(
            slug = "trail",
            tiles = tiles,
            brand = r(14.0, foot + 6, 332.0, 64.0),
            sender = r(335.0, y, 20.0, HERO),
            note = r(14.0, end - 41, 332.0, 41.0),
            band = r(0, 574, 360, 66),
            brandAlign = "left",
            senderAlign = "left",
            senderAxis = "vertical-up",
            art = CardArt(under = under),
        )
    }
}
