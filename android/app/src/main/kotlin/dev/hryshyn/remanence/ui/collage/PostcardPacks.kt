package dev.hryshyn.remanence.ui.collage

import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Decor
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.GrammarDef
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Input
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Mark
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Music
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Note
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Plan
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Rect
import dev.hryshyn.remanence.ui.collage.FrozenGrammarPlans.Tile
import kotlin.math.floor
import kotlin.math.min

/**
 * The founder-approved postcard packs (12 December 2026, the fifth 22 December), each layout at
 * fixed print coordinates on the 360 × 640 canvas. The site's
 * `postcardPacks.ts` is this file line for line; both are checked against
 * `postcard_packs_reference.json`, generated from the founder's own specs.
 *
 * Pack 1 (g28–g32) — contact sheet, passe-partout, diptych with a song spine,
 * affiche, diary. 3–5 photos (g28: 3–4), note and sound optional, the video
 * square in tile 0. Its typographic marks (frame indices, crop crosses, folio,
 * date) have no wire form and are not drawn; its planes are decor. A layout is
 * offered only where it passes [FrozenResolve.validate]; the passe-partout's
 * wide mats keep a 33% photo floor instead of 42%. The diary's side frame is
 * 84 px wide (82 in the spec) to reach the readability floor.
 *
 * Pack 2 (g33–g37) — film strip, video stage, cover duet, salon, after rain.
 * Specialist layouts: a note is required and each grammar asks for its own
 * photo shapes, sound and video. g34 needs the video square; g36 can seat it
 * (top right of three, bottom left of four) in its own `-video` branches, and
 * otherwise keeps the pack's verified geometry.
 *
 * Pack 3 (g38–g42) — monolith, pillars, steps, disc cover, contact proof.
 * Bold specialists at the spec's fixed coordinates: a note is required, each
 * grammar asks for its own photo shapes, and only the spec's production
 * layouts of three or four media are offered (its one- and two-photo studies
 * of g38 and g41 are not). g38 and g41 need the video square and sound; g39
 * is silent or scored and never seats video; g40 and g42 are silent and can
 * seat the video square (g42 only among four).
 *
 * Pack 4 (g43–g45) — headland, corner light, twin lens. Only three or four
 * media; note and sound optional (a band, or the photos take its 64 px). g44
 * needs the video square in its 258 × 258 top-right tile; g43 and g45 never
 * seat video. g45's two upper frames are ellipses.
 *
 * Pack 5 (g46–g50) — leporello, slant, syllables, slides, pinwheel, in
 * [Pack5]. Three or four media; note and sound optional. Photos may be cut to
 * polygons or turned, and [cardLayout] finds that drawing again from a sealed
 * card. g48, g49 and g50 can seat the video square; the slide floor is 38%
 * (its mounts take the rest).
 *
 * Pack 6 (g51–g52) — signs, trail, in [Pack6]. Three or four media, note and
 * sound optional, the video square in tile 0; drawn as pack 5 is. The trail's
 * floor is 38% too (its card sheets take the rest).
 *
 * Pack 7 (g53–g59) — alfama, gracht, vltava, koto, marmo, matinee, pause, in
 * [Pack7]. Three or four media, note and sound optional, the video square in
 * its own `-video` branches. The matinee asks for lying photos and the
 * four-photo gracht for an upright one; the pause keeps margins, so its floor is 36%.
 *
 * Old receivers cannot open these styles; senders see them where [enabled]
 * (every build since the packs went live). Grammar ids stay free strings on
 * the wire, so no codec, schema or frozen family changes.
 */
internal object PostcardPacks {

    /** On in every build (debug, beta, release): the packs are live for senders. */
    val enabled: Boolean get() = true

    val PACK1_GRAMMAR_IDS: List<Int> = listOf(28, 29, 30, 31, 32)
    val PACK2_GRAMMAR_IDS: List<Int> = listOf(33, 34, 35, 36, 37)
    val PACK3_GRAMMAR_IDS: List<Int> = listOf(38, 39, 40, 41, 42)
    val PACK4_GRAMMAR_IDS: List<Int> = listOf(43, 44, 45)
    val PACK5_GRAMMAR_IDS: List<Int> = listOf(46, 47, 48, 49, 50)
    val PACK6_GRAMMAR_IDS: List<Int> = listOf(51, 52)
    val PACK7_GRAMMAR_IDS: List<Int> = listOf(53, 54, 55, 56, 57, 58, 59)

    /** The grammars that draw beyond their sealed rectangles. */
    private val ART_GRAMMAR_IDS: List<Int> = PACK7_GRAMMAR_IDS + PACK6_GRAMMAR_IDS + PACK5_GRAMMAR_IDS
    val GRAMMAR_IDS: List<Int> = PACK7_GRAMMAR_IDS + PACK6_GRAMMAR_IDS + PACK5_GRAMMAR_IDS + PACK4_GRAMMAR_IDS + PACK3_GRAMMAR_IDS + PACK2_GRAMMAR_IDS + PACK1_GRAMMAR_IDS

    val DEFS: List<GrammarDef> = listOf(
        GrammarDef(28, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(29, "optional", "optional", "optional", listOf(3, 4, 5)),
        GrammarDef(30, "optional", "optional", "optional", listOf(3, 4, 5)),
        GrammarDef(31, "optional", "optional", "optional", listOf(3, 4, 5)),
        GrammarDef(32, "optional", "optional", "optional", listOf(3, 4, 5)),
        GrammarDef(33, "optional", "optional", "optional", listOf(3)),
        GrammarDef(34, "unsupported", "ignored", "optional", listOf(3, 4)),
        GrammarDef(35, "required", "optional", "required", listOf(3)),
        GrammarDef(36, "unsupported", "ignored", "optional", listOf(3, 4)),
        GrammarDef(37, "unsupported", "ignored", "optional", listOf(3, 4)),
        GrammarDef(38, "required", "optional", "optional", listOf(3)),
        GrammarDef(39, "optional", "optional", "optional", listOf(3)),
        GrammarDef(40, "unsupported", "ignored", "optional", listOf(3)),
        GrammarDef(41, "required", "optional", "optional", listOf(3)),
        GrammarDef(42, "unsupported", "ignored", "optional", listOf(3, 4)),
        GrammarDef(43, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(44, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(45, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(46, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(47, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(48, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(49, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(50, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(51, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(52, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(53, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(54, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(55, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(56, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(57, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(58, "optional", "optional", "optional", listOf(3, 4)),
        GrammarDef(59, "optional", "optional", "optional", listOf(3, 4)),
    )

    fun def(id: Int): GrammarDef = DEFS.first { it.id == id }

    /** The photo floor each grammar's layouts must clear (frozen 42%, the passe-partout 33%, the slides and the trail 38%, the pause 36%). */
    fun minPhotoShare(gid: Int): Double = when (gid) {
        29 -> 0.33
        49, 52 -> 0.38
        59 -> 0.36
        else -> FrozenResolve.MIN_PHOTO_SHARE
    }

    /**
     * Grammars that apply to [d] with [posterId] as the video square's frame:
     * pack 7 (g53–g59), pack 6 (g51–g52), pack 5 (g46–g50), pack 4 (g43–g45), pack 3 (g38–g42), the pack-2 specialists (g33–g37), then pack 1.
     * Called with the producer's normalised note and combined song/voice flag.
     */
    fun eligible(d: Input, posterId: String?): List<Int> {
        if (!enabled) return emptyList()
        if (d.photos.any { it.width <= 0.0 || it.height <= 0.0 }) return emptyList()
        // The video square's frame: g34 and g36 seat it only when it is exactly square.
        val video = posterId != null && d.photos.any { it.id == posterId && it.width == it.height }
        val a = d.photos.filter { it.id != posterId }.map { it.width / it.height }
        // Pack 3 sorts the ratios for admission only; the solver still matches photos to tiles.
        val s = a.sorted()
        // Packs 3, 5, 6 and 7 seat a poster only when it is the exactly square video frame.
        val seat = posterId == null || video
        return GRAMMAR_IDS.filter { gid ->
            val g = def(gid)
            FrozenGrammarPlans.applicability(d, g).ok &&
                geometry(gid, d.photos.size, !d.note.isNullOrBlank(), d.music != null, posterId != null) != null &&
                when (gid) {
                    in PACK1_GRAMMAR_IDS -> true
                    // Pack 4: g44 seats the exactly square video frame, g43 and g45 never seat a poster.
                    44 -> video
                    43, 45 -> posterId == null
                    33 -> posterId == null && a.all { it in 1.5..2.8 }
                    34 -> video && a.count { it >= 1.5 } >= (if (a.size == 2) 2 else 1)
                    35 -> posterId == null && a.count { it in 0.45..1.05 } >= 2
                    36 -> if (posterId == null) a.any { it < 0.95 } && a.any { it > 1.05 } else video && a.any { it < 0.95 }
                    37 -> posterId == null && (a.size == 4 || a.any { it > 1.05 })
                    38 -> video && s[0] in 0.55..0.88 && s[1] in 0.9..1.5
                    39 -> posterId == null && a.all { it in 0.24..0.56 }
                    40 -> seat && a.all { it in 0.9..1.65 } && a.count { it >= 1.08 } >= 2
                    41 -> video && s[0] in 0.6..0.92 && s[1] in 0.94..1.25
                    42 -> seat && s[0] in 0.33..0.68 &&
                        s.drop(1).all { if (d.photos.size == 3) it in 0.4..0.88 else it in 0.58..1.3 }
                    // Wide screens: a lying photo for each, or one beside the video, or two among four.
                    58 -> seat && a.count { it >= 1.2 } >= (if (video) 1 else if (d.photos.size == 4) 2 else 3)
                    // Three narrow houses in a row want at least one photo that is not lying.
                    54 -> seat && (d.photos.size == 3 || s[0] <= 1.05)
                    in PACK7_GRAMMAR_IDS -> seat
                    46, 47 -> posterId == null
                    48, 52 -> seat
                    // The signs' left photo is always narrow; of three photos the right one is tall as well.
                    51 -> seat && s[0] <= 0.8 && (d.photos.size == 4 || s[1] <= 1.05)
                    // The four-photo slides and pinwheel each hold one narrow frame: without an upright photo it would cut a face or a subject.
                    49, 50 -> seat && (d.photos.size == 3 || s[0] <= 0.8)
                    else -> false
                } &&
                // A note is optional in g33–g42 (owner, 13 December 2026); g35 keeps it required in [DEFS].
                (gid in PACK1_GRAMMAR_IDS || gid in PACK4_GRAMMAR_IDS || gid in ART_GRAMMAR_IDS || d.sender.isNotBlank())
        }
    }

    /** The layout of [gid] for [d], its tiles in authored order; empty when the grammar does not apply. */
    fun plans(gid: Int, d: Input, posterId: String?): List<Plan> {
        if (gid !in eligible(d, posterId)) return emptyList()
        val plan = geometry(gid, d.photos.size, !d.note.isNullOrBlank(), d.music != null, posterId != null) ?: return emptyList()
        return listOf(plan.copy(tiles = plan.tiles.mapIndexed { i, tile -> tile.copy(photoId = d.photos[i].id) }))
    }

    /**
     * The verified layout of [gid] for one content shape, tiles named by their
     * index; null where the grammar has no readable layout for it. Pure
     * geometry: photo shapes and the poster's seat are left to [eligible] and
     * the crop matrix.
     */
    fun geometry(gid: Int, count: Int, hasNote: Boolean, hasSound: Boolean, video: Boolean): Plan? {
        val def = DEFS.firstOrNull { it.id == gid } ?: return null
        if (count !in def.counts) return null
        if (def.music == "required" && !hasSound || def.music == "unsupported" && hasSound) return null
        if (def.note == "required" && !hasNote) return null
        val plan = when (gid) {
            in PACK1_GRAMMAR_IDS -> pack1(gid, count, hasNote, hasSound)
            in PACK3_GRAMMAR_IDS -> pack3(gid, count, hasNote, hasSound, video)
            in PACK4_GRAMMAR_IDS -> pack4(gid, count, hasNote, hasSound, video)
            // A video layout holds exactly one video-square tile.
            in ART_GRAMMAR_IDS -> when (gid) {
                in PACK7_GRAMMAR_IDS -> Pack7.plan(gid, count, hasNote, hasSound, video)
                in PACK6_GRAMMAR_IDS -> Pack6.plan(gid, count, hasNote, hasSound, video)
                else -> Pack5.plan(gid, count, hasNote, hasSound, video)
            }
                ?.takeIf { !video || it.tiles.count { tile -> videoTile(tile.rect.w, tile.rect.h) } == 1 }
            else -> {
                if ((gid == 34) && !video || gid != 34 && gid != 36 && video) return null
                pack2(gid, count, hasNote, hasSound, video)
            }
        } ?: return null
        return plan.takeIf { FrozenResolve.validate(it, minPhotoShare(gid)) }
    }

    private val layouts: Map<String, Plan> by lazy {
        val flags = listOf(true, false)
        buildMap {
            for (gid in ART_GRAMMAR_IDS) for (count in 3..4) for (note in flags) for (sound in flags) for (video in flags) {
                geometry(gid, count, note, sound, video)?.let { put("g$gid/${it.branch}", it) }
            }
        }
    }

    /**
     * The drawn layout behind a sealed card of packs 5 to 7, by its grammar and branch
     * names; null for a branch this build does not know. The art of a card is
     * never on the wire, so this is where a recipient finds it.
     */
    fun cardLayout(grammarId: String, branch: String): Plan? = layouts["$grammarId/$branch"]

    /** Whether a grammar draws beyond its sealed rectangles, so its cards need [cardLayout]. */
    fun hasCardArt(grammarId: String): Boolean = grammarId.removePrefix("g").toIntOrNull() in ART_GRAMMAR_IDS

    // ------------------------------------------------------------------ pack 1

    private const val ROUND = "round"
    private const val ELLIPSE = "ellipse"

    private fun pack1(gid: Int, n: Int, hasNote: Boolean, hasSound: Boolean): Plan? {
        val tiles = ArrayList<Rect>()
        val shapes = ArrayList<String>()
        fun tile(x: Double, y: Double, w: Double, h: Double = w, shape: String = "rect") {
            tiles += Rect(x, y, w, h)
            shapes += shape
        }
        fun strip(x: Double, y: Double, width: Double, height: Double, count: Int, gap: Double) {
            val w = (width - gap * (count - 1)) / count
            for (i in 0 until count) tile(x + i * (w + gap), y, w, height)
        }
        val decor = ArrayList<Decor>()
        fun plane(kind: String, x: Double, y: Double, w: Double, h: Double) {
            decor += Decor(kind, Rect(x, y, w, h))
        }
        val spare = (if (hasNote) 0 else 64) + (if (hasSound) 0 else 74)
        val brand: Rect
        val sender: Rect
        val note: Rect
        val music: Rect
        var mode = "plate"
        var branch: String
        when (gid) {
            28 -> {
                branch = "contact-sheet"
                brand = r(18, 9, 174, 36)
                sender = r(198, 11, 144, 31)
                val y = 52.0 + Math.round(spare * .18)
                val h = (when (n) { 3 -> 96.0; 4 -> 92.0; else -> 88.0 }) + Math.round(spare * .38)
                tile(18.0, y, 324.0)
                strip(18.0, y + 330, 324.0, h, n - 1, 6.0)
                plane(ACID, 5.0, y + 46, 3.0, 18.0)
                note = r(18.0, 493.0 + (if (hasSound) 0 else 49), 324.0, 55.0)
                music = r(18, 558, 324, 64)
            }
            29 -> {
                branch = "passe-partout"
                plane(CARRIER, 12.0, 12.0, 336.0, 616.0)
                brand = r(34, 27, 166, 35)
                sender = r(208, 29, 118, 31)
                val y = 86.0 + floor(spare * .22)
                val dy = floor(spare * .22)
                tile(34.0, y, 190.0)
                tile(236.0, y + 57, 90.0, 133.0)
                val b = y + 202
                when (n) {
                    3 -> tile(122.0, b, 204.0, 141 + dy)
                    4 -> {
                        tile(57.0, b + 24, 111.0, 117 + dy)
                        tile(180.0, b, 146.0, 141 + dy)
                    }
                    else -> {
                        tile(34.0, b + 31, 84.0, 108 + dy)
                        tile(130.0, b, 94.0, 124 + dy)
                        tile(236.0, b + 13, 90.0, 126 + dy)
                    }
                }
                plane(PRINT, 27.0, y - 7, 204.0, 204.0)
                note = r(34.0, 451.0 + (if (hasSound) 0 else 46), 292.0, 76.0)
                music = r(34, 545, 292, 60)
                // Drawn with a caption band (Astra pack 1).
                mode = "caption"
            }
            30 -> {
                branch = "diptych-spine"
                val w = if (hasSound) 254.0 else 328.0
                val s = if (hasSound) 214.0 else 268.0
                val extra = if (hasSound && !hasNote && n < 5) 22.0 else 0.0
                val b = 26 + s + extra * 2
                brand = Rect(16.0, 18 + extra, 36.0, s)
                sender = Rect(16.0, 590.0, w, 32.0)
                tile(16 + w - s, 18 + extra, s)
                val bh = min((if (hasNote) 466.0 else 574.0) - b, if (extra != 0.0) 254.0 else 340.0)
                val lw = floor((w - 8) * .53)
                val rw = w - lw - 8
                when (n) {
                    3 -> {
                        tile(16.0, b, lw, bh)
                        tile(24 + lw, b + 34, rw, bh - 34)
                    }
                    4 -> {
                        tile(16.0, b, lw, bh)
                        for (i in 0..1) tile(24 + lw, b + i * (bh + 8) / 2, rw, (bh - 8) / 2)
                    }
                    else -> for (j in 0..1) strip(16.0, b + j * (bh + 8) / 2, w, (bh - 8) / 2, 2, 8.0)
                }
                note = Rect(16.0, 480.0, w, 97.0)
                music = r(282, 16, 62, 608)
                mode = "card"
                plane(ACID, 16.0, 584.0, w, 2.0)
            }
            31 -> {
                branch = "affiche"
                brand = r(18, 18, 201, 45)
                sender = r(225, 26, 117, 30)
                val y = 78.0 + Math.round(spare * (if (n == 5) .38 else .15))
                val b = y + 186
                val h = 184.0 + Math.round(spare * (if (n == 5) .1 else .49))
                tile(18.0, y, 178.0)
                tile(204.0, y, 138.0, 178.0, ELLIPSE)
                when (n) {
                    3 -> tile(18.0, b, 324.0, h, ROUND)
                    4 -> {
                        tile(18.0, b, 138.0, h, ELLIPSE)
                        tile(164.0, b, 178.0, h, ROUND)
                    }
                    else -> {
                        tile(18.0, b, 104.0, h, ROUND)
                        tile(130.0, b, 100.0, h)
                        tile(238.0, b, 104.0, h, ROUND)
                    }
                }
                plane(ACID, 18.0, 65.0, 324.0, 2.0)
                note = r(18.0, 466.0 + (if (hasSound) 0 else 56), 324.0, 70.0)
                music = r(18, 557, 324, 60)
                mode = "caption"
            }
            32 -> {
                branch = "diary"
                plane(CARRIER, 9.0, 9.0, 342.0, 622.0)
                brand = r(22, 16, 170, 34)
                sender = r(201, 16, 137, 34)
                val y = 72.0 + (if (hasSound) 0 else 16)
                val b = y + (if (hasNote) 308 else 240)
                val h = min(144.0 + (if (hasNote) 0 else 32) + (if (hasSound) 0 else 33), if (n == 5) 198.0 else 220.0)
                plane(PRINT, 104.0, y - 10, 230.0, if (hasNote) 287.0 else 224.0)
                plane(PRINT, 15.0, y + 35, 96.0, 153.0)
                plane(ACID, 148.0, y - 15, 71.0, 10.0)
                tile(115.0, y, 208.0)
                tile(20.0, y + 42, 84.0, 127.0)
                val bx = if (n == 3) 55.0 else 22.0
                val bw = if (n == 3) 250.0 else 316.0
                plane(PRINT, bx - 6, b - 7, bw + 12, h + 15)
                when (n) {
                    3 -> tile(bx, b, bw, h)
                    4 -> {
                        tile(22.0, b, 178.0, h)
                        tile(207.0, b, 131.0, h)
                    }
                    else -> strip(22.0, b, bw, h, 3, 8.0)
                }
                note = Rect(115.0, y + 214, 208.0, 59.0)
                music = r(19, 556, 322, 64)
            }
            else -> return null
        }
        branch += "-$n" + (if (hasNote) "-note" else "") + (if (hasSound) "-sound" else "")
        return Plan(
            branch = branch,
            tiles = tiles.mapIndexed { i, rect -> Tile("$i", rect, shapes[i], listOf(1.0)) },
            note = if (hasNote) Note(note, "short") else null,
            music = if (hasSound) Music(music, mode) else null,
            provenance = listOf(
                Mark("Remanence", brand, 24.0, if (gid == 30) "vertical-up" else "horizontal", "left", false, 700, "StudySans"),
                Mark("sender", sender, 14.0, "horizontal", "right", false, 400, "StudySans"),
            ),
            decor = decor,
        )
    }

    // ------------------------------------------------------------------ pack 2

    private fun pack2(gid: Int, n: Int, hasNote: Boolean, hasSound: Boolean, video: Boolean): Plan? {
        fun layout(
            branch: String, cells: List<Rect>, brand: Rect, sender: Rect,
            note: Rect, band: Rect?, align: String, signature: String, planes: List<Decor>,
        ) = Plan(
            branch = branch,
            tiles = cells.mapIndexed { i, rect -> Tile("$i", rect, "rect", listOf(1.0)) },
            note = if (hasNote) Note(note, "short") else null,
            music = band?.let { Music(it, "plate") },
            provenance = listOf(
                Mark("Remanence", brand, 26.0, "horizontal", align, false, 700, "StudySans"),
                Mark("sender", sender, 14.0, "horizontal", signature, false, 400, "StudySans"),
            ),
            decor = planes,
        )
        val coast = { y: Int -> listOf(8, 347).map { x -> Decor(ACID, r(x, y, 5, 12)) } }
        val stage = listOf(Decor(CARRIER, r(30, 168, 300, 300)), Decor(ACID, r(12, 292, 4, 52)), Decor(ACID, r(344, 292, 4, 52)))
        val salon = listOf(Decor(ACID, r(199, 114, 48, 3)), Decor(ACID, r(31, 601, 52, 2)))
        val rain = listOf(
            Decor(CARRIER, r(10, 15, 340, 226)), Decor(CARRIER, r(10, 313, 340, 232)),
            Decor(ACID, r(18, 601, 24, 7)), Decor(ACID, r(47, 601, 8, 7)), Decor(ACID, r(60, 601, 3, 7)),
        )
        return when {
            gid == 33 && hasSound -> layout(
                "coast-sound", listOf(r(22, 65, 316, 138), r(22, 214, 316, 138), r(22, 363, 316, 138)),
                r(21, 14, 205, 41), r(228, 25, 110, 24),
                r(22, 516, 316, 34), r(22, 556, 316, 64), "left", "right",
                coast(128) + coast(277) + coast(426),
            )
            gid == 33 -> layout(
                "coast-silent", listOf(r(22, 65, 316, 158), r(22, 234, 316, 158), r(22, 403, 316, 158)),
                r(21, 14, 205, 41), r(228, 25, 110, 24),
                r(22, 581, 316, 34), null, "left", "right",
                coast(138) + coast(307) + coast(476),
            )
            gid == 34 && n == 3 -> layout(
                "stage-duo", listOf(r(38, 176, 284, 284), r(0, 0, 360, 114), r(0, 518, 360, 122)),
                r(30, 128, 195, 39), r(228, 137, 102, 24),
                r(30, 480, 306, 30), null, "left", "right", stage,
            )
            gid == 34 && n == 4 -> layout(
                "stage-trio", listOf(r(38, 176, 284, 284), r(0, 0, 360, 114), r(0, 518, 176, 122), r(184, 518, 176, 122)),
                r(30, 128, 195, 39), r(228, 137, 102, 24),
                r(30, 480, 306, 30), null, "left", "right", stage,
            )
            gid == 35 -> layout(
                "cover-duet", listOf(r(0, 99, 176, 276), r(184, 99, 176, 276), r(216, 398, 126, 126)),
                r(6, 16, 348, 78), r(19, 523, 190, 33),
                r(18, 400, 187, 120), r(0, 576, 360, 64), "center", "left",
                listOf(Decor(ACID, r(18, 385, 40, 4)), Decor(ACID, r(216, 537, 126, 2))),
            )
            // The video square takes the top right of three: the right column widens to 140 and moves 6 px in.
            gid == 36 && n == 3 && video -> layout(
                "salon-three-video", listOf(r(31, 94, 150, 336), r(189, 130, 140, 140), r(189, 284, 140, 251)),
                r(30, 33, 288, 48), r(171, 588, 158, 26),
                r(31, 462, 150, 90), null, "left", "right", salon,
            )
            gid == 36 && n == 3 -> layout(
                "salon-three", listOf(r(31, 94, 150, 336), r(195, 130, 134, 116), r(195, 260, 134, 275)),
                r(30, 33, 288, 48), r(171, 588, 158, 26),
                r(31, 462, 150, 90), null, "left", "right", salon,
            )
            // The video square takes the bottom left of four, 7 px taller; nothing else moves.
            gid == 36 && n == 4 && video -> layout(
                "salon-four-video", listOf(r(31, 94, 152, 214), r(31, 322, 152, 150), r(197, 138, 130, 156), r(197, 308, 130, 220)),
                r(30, 33, 288, 48), r(171, 588, 158, 26),
                r(31, 549, 298, 34), null, "left", "right", salon,
            )
            gid == 36 && n == 4 -> layout(
                "salon-four", listOf(r(31, 94, 152, 214), r(31, 322, 152, 143), r(197, 138, 130, 156), r(197, 308, 130, 220)),
                r(30, 33, 288, 48), r(171, 588, 158, 26),
                r(31, 549, 298, 34), null, "left", "right", salon,
            )
            gid == 37 && n == 4 -> layout(
                "after-rain-four", listOf(r(17, 22, 159, 212), r(184, 22, 159, 212), r(17, 320, 159, 218), r(184, 320, 159, 218)),
                r(12, 246, 336, 69), r(166, 593, 177, 28),
                r(18, 557, 324, 30), null, "center", "right", rain,
            )
            gid == 37 && n == 3 -> layout(
                "after-rain-three", listOf(r(17, 22, 326, 212), r(17, 320, 159, 218), r(184, 320, 159, 218)),
                r(12, 246, 336, 69), r(166, 593, 177, 28),
                r(18, 557, 324, 30), null, "center", "right", rain,
            )
            else -> null
        }
    }

    // ------------------------------------------------------------------ pack 3

    /**
     * The spec's production layouts (`Pack3Plans.geometry`), branch names
     * unsuffixed. A video layout holds exactly one video-square tile.
     */
    private fun pack3(gid: Int, n: Int, hasNote: Boolean, hasSound: Boolean, video: Boolean): Plan? {
        fun layout(
            branch: String, cells: List<Rect>, brand: Rect, sender: Rect, note: Rect, band: Rect?,
            signature: String, brandAxis: String, senderAxis: String, planes: List<Decor>, ellipse: Int = -1,
        ) = Plan(
            branch = branch,
            tiles = cells.mapIndexed { i, rect -> Tile("$i", rect, if (i == ellipse) ELLIPSE else "rect", listOf(1.0)) },
            note = if (hasNote) Note(note, "short") else null,
            music = band?.let { Music(it, "plate") },
            provenance = listOf(
                Mark("Remanence", brand, 26.0, brandAxis, "left", false, 700, "StudySans"),
                Mark("sender", sender, 14.0, senderAxis, signature, false, 400, "StudySans"),
            ),
            decor = planes,
        )
        val pillars = { y: Int -> listOf(Decor(ACID, r(306, y, 39, 7)), Decor(ACID, r(297, y, 4, 7))) }
        val steps = listOf(Decor(ACID, r(232, 0, 54, 10)), Decor(ACID, r(318, 193, 42, 188)), Decor(ACID, r(0, 371, 37, 10)))
        val proof = listOf(
            Decor(CARRIER, r(8, 8, 344, 456)), Decor(CARRIER, r(14, 15, 332, 438)),
            Decor(ACID, r(23, 472, 48, 5)), Decor(ACID, r(76, 472, 12, 5)), Decor(ACID, r(93, 472, 7, 5)), Decor(ACID, r(328, 470, 9, 9)),
        )
        val plan = when {
            gid == 38 && n == 3 && video -> layout(
                "monolith-cut", listOf(r(0, 0, 278, 388), r(0, 400, 112, 100), r(124, 400, 156, 156)),
                r(282, 9, 77, 432), r(314, 452, 25, 109), r(12, 512, 108, 58), r(0, 576, 360, 64),
                "left", "vertical-down", "vertical-down", emptyList(),
            )
            gid == 39 && n == 3 && !video && hasSound -> layout(
                "pillars-score", listOf(r(0, 0, 112, 389), r(119, 0, 122, 389), r(248, 0, 112, 389)),
                r(11, 406, 338, 69), r(205, 490, 141, 31), r(15, 488, 186, 68), r(15, 559, 330, 64),
                "right", "horizontal", "horizontal", pillars(532),
            )
            gid == 39 && n == 3 && !video -> layout(
                "pillars-silent", listOf(r(0, 0, 112, 451), r(119, 0, 122, 451), r(248, 0, 112, 451)),
                r(11, 468, 338, 69), r(205, 552, 141, 31), r(15, 550, 186, 68), null,
                "right", "horizontal", "horizontal", pillars(594),
            )
            gid == 40 && n == 3 -> layout(
                if (video) "steps-motion" else "steps-still",
                listOf(r(0, 0, 222, 180), if (video) r(86, 193, 188, 188) else r(62, 193, 236, 188), r(138, 394, 222, 177)),
                r(13, 581, 334, 55), r(232, 27, 118, 27), r(15, 426, 112, 105), null,
                "left", "horizontal", "horizontal", steps,
            )
            gid == 41 && n == 3 && video -> layout(
                "disc-live", listOf(r(48, 10, 264, 244), r(0, 409, 186, 231), r(200, 409, 160, 160)),
                r(10, 262, 340, 66), r(13, 19, 23, 222), r(201, 581, 153, 57), r(0, 333, 360, 64),
                "left", "horizontal", "vertical-up",
                listOf(Decor(ACID, r(329, 18, 14, 147)), Decor(ACID, r(329, 169, 14, 13)), Decor(ACID, r(329, 186, 14, 6))),
                ellipse = 0,
            )
            gid == 42 && n == 3 && !video -> layout(
                "proof-pair", listOf(r(22, 24, 202, 419), r(234, 24, 104, 205), r(234, 238, 104, 205)),
                r(23, 490, 314, 65), r(195, 588, 139, 25), r(26, 563, 163, 60), null,
                "right", "horizontal", "horizontal", proof,
            )
            gid == 42 && n == 4 && !video -> layout(
                "proof-trio", listOf(r(22, 24, 202, 419), r(234, 24, 104, 133), r(234, 167, 104, 133), r(234, 310, 104, 133)),
                r(23, 490, 314, 65), r(195, 588, 139, 25), r(26, 563, 163, 60), null,
                "right", "horizontal", "horizontal", proof,
            )
            gid == 42 && n == 4 -> layout(
                "proof-motion", listOf(r(22, 24, 174, 419), r(204, 24, 140, 140), r(204, 173, 140, 132), r(204, 314, 140, 129)),
                r(23, 490, 314, 65), r(195, 588, 139, 25), r(26, 563, 163, 60), null,
                "right", "horizontal", "horizontal", proof,
            )
            else -> return null
        }
        return plan.takeIf { !video || it.tiles.count { tile -> videoTile(tile.rect.w, tile.rect.h) } == 1 }
    }

    // ------------------------------------------------------------------ pack 4

    /**
     * The spec's twelve layouts (`Pack4Plans.geometry`): three grammars, three or
     * four media, with a band or quiet. Quiet layouts give the band's 64 px to
     * the photos. The video square is tile 0 of g44.
     */
    private fun pack4(gid: Int, n: Int, hasNote: Boolean, hasSound: Boolean, video: Boolean): Plan? {
        if (n !in 3..4 || video != (gid == 44)) return null
        val four = n == 4
        val extra = if (hasSound) 0 else 64
        fun layout(
            slug: String, cells: List<Rect>, brand: Rect, sender: Rect, note: Rect, band: Rect,
            axis: String, signature: String, planes: List<Decor>,
        ) = Plan(
            branch = "$slug-$n-" + (if (hasSound) "band" else "quiet"),
            tiles = cells.mapIndexed { i, rect -> Tile("$i", rect, if (gid == 45 && i < 2) ELLIPSE else "rect", listOf(1.0)) },
            note = if (hasNote) Note(note, "short") else null,
            music = if (hasSound) Music(band, "plate") else null,
            provenance = listOf(
                Mark("Remanence", brand, 26.0, axis, "center", false, 700, "StudySans"),
                Mark("sender", sender, 14.0, "horizontal", signature, false, 400, "StudySans"),
            ),
            decor = planes,
        )
        val plan = when (gid) {
            43 -> {
                val y = 338 + extra
                layout(
                    "headland",
                    listOf(r(88, 0, 272, 332 + extra)) +
                        if (four) listOf(r(0, y, 139, 142), r(145, y, 105, 142), r(256, y, 104, 142)) else listOf(r(0, y, 204, 142), r(210, y, 150, 142)),
                    r(6, 10, 74, 312 + extra), r(20, 532 + extra, 318, 24), r(19, 490 + extra, 324, 38), r(0, 576, 360, 64),
                    "vertical-up", "left", listOf(Decor(ACID, r(303, 543 + extra, 36, 3))),
                )
            }
            44 -> {
                val h = 144 + extra
                layout(
                    "corner-light",
                    listOf(r(102, 0, 258, 258), r(0, 104, 96, 226)) +
                        if (four) listOf(r(0, 336, 202, h), r(208, 336, 152, h)) else listOf(r(0, 336, 360, h)),
                    r(10, 482 + extra, 340, 78), r(116, 301, 228, 22), r(115, 267, 238, 32), r(16, 562, 328, 64),
                    "horizontal", "left", (0 until 6).map { i -> Decor(ACID, r(20 + i * 11, 21 + 4 * i, 6, 56 - 4 * i)) },
                )
            }
            45 -> layout(
                "twin-lens",
                listOf(r(12, 88, 164, 230), r(184, 88, 164, 230)) +
                    if (four) listOf(r(12, 406 - extra, 206, 156 + extra), r(226, 406 - extra, 122, 156 + extra)) else listOf(r(12, 406 - extra, 336, 156 + extra)),
                r(12, 4, 336, 76), r(12, 604, 336, 24), r(12, 569, 336, 34), r(0, 330, 360, 64),
                "horizontal", "center", if (hasSound) emptyList() else listOf(Decor(ACID, r(12, 329, 336, 2))),
            )
            else -> return null
        }
        // Slot 0 is the video square; the quiet four's 202 × 208 lower tile also qualifies, and the site seats the largest.
        return plan.takeIf { !video || videoTile(it.tiles[0].rect.w, it.tiles[0].rect.h) }
    }

    private const val ACID = "acid-ribbon"
    private const val CARRIER = "carrier"
    private const val PRINT = "print-plane"

    private fun r(x: Int, y: Int, w: Int, h: Int) = Rect(x.toDouble(), y.toDouble(), w.toDouble(), h.toDouble())

    private fun r(x: Double, y: Double, w: Double, h: Double) = Rect(x, y, w, h)
}
