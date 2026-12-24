package dev.hryshyn.remanence.ui.collage

import android.util.Log
import dev.hryshyn.remanence.BuildConfig
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.GeneratorExpression
import java.security.MessageDigest

/**
 * Pure deterministic prepare step for the shared V5 collage renderer.
 *
 * [prepare] consumes an already resolved contract-V3 or contract-V4 expression, the manifest
 * note string, the optional sealed track snapshot, decoded source-photo
 * metadata, and an injected [TextMeasurer]. It returns an immutable integer
 * draw [Scene] or a typed [SceneResult.Rejected]; it never draws, never
 * fetches, never re-plans geometry, and never falls back to another renderer.
 *
 * Geometry is fixed to the reference canvas 360 x 640. The host applies its
 * own viewport scale and draws. Colour roles are authoritative: [Scene.paper]
 * is the paper fill, [Scene.ink] is the note (ordinary ink), the music region
 * carries [SceneMusic.background] (`sound`) and [SceneMusic.color]
 * (`soundInk`). A sealed `mode == "thumbnail"` region with verified artwork
 * instead carries [SceneArtwork]; a missing or mismatched cover degrades to the
 * text/no-art layout, never a placeholder. Text is measured only through
 * [TextMeasurer]; a measured block that overflows its sealed rectangle rejects
 * the whole scene, with no implicit shrink, reflow, or line dropping.
 *
 * Contract V4 (full frozen V5) additionally carries authored provenance
 * marks, decor planes, per-photo aperture shapes, and the nine frozen
 * music modes. The V3 path has no V4 layers; both versions show music controls
 * from the existing sealed region without adding serialized fields.
 * V4 provenance colour resolves to the style `ink` role, except brand
 * marks in grammars 23/24 which resolve to `soundInk` (`styles.css`); V4
 * music bands render the `sound` background except the two CSS-traced
 * transparent bands (grammar 5 `blue-letter`, grammar 27 `porcelain`).
 *
 * This file deliberately has no UI-toolkit, image, or planner dependency:
 * only core model types, [StyleRegistry], and [FontRegistry]. The one
 * platform touch is a bounded `BuildConfig.DEBUG`-only, reason/numeric
 * music-fit log (`runCatching`, never affecting a verdict).
 */
object CollageRenderer {

    /** Reference canvas in frozen units. */
    const val CANVAS_WIDTH = 360
    const val CANVAS_HEIGHT = 640

    /** Frozen slice-1 palette registry contract version (STYD01 v1). */
    const val PALETTE_REGISTRY_VERSION = 1

    private const val CROP_MAX = 10_000L

    /** Integer rectangle in canvas units. */
    data class RectI(val x: Int, val y: Int, val width: Int, val height: Int)

    /** Decoded upright source-photo metadata (no pixels held here). */
    data class SourcePhoto(val width: Int, val height: Int)

    /** One photo draw item: sealed placement cell plus its source pixel rect. */
    data class ScenePhoto(
        val contentId: String,
        val destination: RectI,
        val source: RectI,
        /** Aperture shape (v4 only; v3 scenes are always RECT). */
        val shape: GeneratorExpression.PhotoShape = GeneratorExpression.PhotoShape.RECT,
        /** Pack 5: the photo's convex outline, 0 to 1 across [destination]. */
        val clip: List<Double>? = null,
        /** Pack 5: the clockwise turn about the middle of [destination]. */
        val rotationDeg: Double = 0.0,
        /** Printed in black and white. */
        val mono: Boolean = false,
    )

    /** Note/ordinary-ink text layer. */
    data class SceneText(
        val text: String,
        val region: RectI,
        val family: String,
        val size: Int,
        val weight: Int,
        val italic: Boolean,
        val line: Int,
        val fontResourceId: Int,
        val color: Int,
        /** Pack 5: how the layout sets the note; null keeps it at the region's top left. */
        val setting: CardArt.NoteSetting? = null,
    )

    /** Music layer: title then artist, on the sound/soundInk roles. */
    data class SceneMusic(
        val title: String,
        val artist: String,
        val text: String,
        val region: RectI,
        val family: String,
        val size: Int,
        val weight: Int,
        val italic: Boolean,
        val line: Int,
        val fontResourceId: Int,
        val background: Int,
        val color: Int,
        /**
         * True only for the two CSS-traced transparent bands (v4 grammar 5
         * `blue-letter`, grammar 27 `porcelain`): no background fill, the
         * `ink` foreground, and a top border. Always false on v3.
         */
        val transparentBackground: Boolean = false,
        /** Sealed frozen mode (v4 only; v3 scenes carry "text"/"thumbnail"). */
        val mode: String = "text",
        /**
         * True only for the spine band: the copy reads vertically
         * (`.g6 .music-spine .music-copy{writing-mode:vertical-rl}`),
         * measured with swapped axes. Always false on v3.
         */
        val vertical: Boolean = false,
        /** Copy and play share the exact geometry admitted by prepare. */
        val copyRegion: RectI = region,
        val playRegion: RectI? = null,
        /** The 9 November 2026 band (plate, caption, card); null for the frozen modes. */
        val band: SongBand.Layout? = null,
    )

    /**
     * Verified cover-art layer for a sealed music region with a verified
     * descriptor. On v3 it is emitted only for `mode == "thumbnail"` and
     * carries the cover alone (legacy behavior, preserved); on v4 it is
     * emitted for every frozen cover mode with verified artwork and the
     * scene additionally carries the [Scene.music] text layer
     * (cover + text composition). The region is the sealed music
     * rectangle and [background] is the `sound` role. The bitmap itself
     * is owned by the host and never enters the scene.
     */
    data class SceneArtwork(val region: RectI, val background: Int)

    /**
     * Authored provenance text layer (v4 only): brand or sender text with
     * its frozen box, resolved face, orientation, and alignment. [color]
     * is the style `ink` role, except brand marks in grammars 23/24
     * (`soundInk`). [tracking] is the style tracking for brand marks and
     * 0 for sender marks (`expression.js`).
     */
    data class SceneProvenance(
        val kind: GeneratorExpression.ProvenanceKind,
        val text: String,
        val region: RectI,
        val family: String,
        val size: Int,
        val weight: Int,
        val italic: Boolean,
        val line: Int,
        val orientation: GeneratorExpression.MarkOrientation,
        val align: GeneratorExpression.MarkAlign,
        val fontResourceId: Int,
        val color: Int,
        val tracking: Double,
        /** Pack 5: the baseline across the box and the box's turn. A word in syllables is one mark per syllable. */
        val setting: CardArt.MarkSetting? = null,
    )

    /**
     * Authored decor plane (v4 only): kind plus its frozen region with
     * resolved fill colours. Fills follow the explicitly provisional
     * kind-to-role map (R1): carrier → surface + edge border, acid-ribbon
     * → sound, print-plane → surface.
     */
    data class SceneDecor(
        val kind: GeneratorExpression.DecorKind,
        val region: RectI,
        val background: Int,
        val border: Int?,
        /**
         * Print-plane soft shadow (v4 only; `styles.css` 2/4/8px
         * `#151f2330`). False for the g25 edge-surface variant, which
         * renders the 1px edge border instead.
         */
        val shadow: Boolean = false,
        /** Border stroke width in canvas px (carrier: 2 on edge styles). */
        val borderWidth: Int = 1,
    )

    /** Immutable integer draw plan derived only from a validated expression. */
    data class Scene(
        val canvasWidth: Int,
        val canvasHeight: Int,
        val styleId: String,
        /** Sealed grammar id (`"g23"` form); drives grammar-exact paint rules. */
        val grammarId: String = "",
        val paper: Int,
        val ink: Int,
        val sound: Int,
        val soundInk: Int,
        val photos: List<ScenePhoto>,
        val note: SceneText?,
        val music: SceneMusic?,
        /** Verified thumbnail cover, or null for the text/no-art layout. */
        val artwork: SceneArtwork? = null,
        /** Authored provenance marks (v4 only; v3 scenes carry none). */
        val provenance: List<SceneProvenance> = emptyList(),
        /** Authored decor planes (v4 only; v3 scenes carry none). */
        val decor: List<SceneDecor> = emptyList(),
        /** Packs 5 and 6 only. */
        val art: CardArt.SceneArt? = null,
    )

    /** Typed prepare outcome; never a fabricated success. */
    sealed interface SceneResult {
        data class Ready(val scene: Scene) : SceneResult
        data class Rejected(val reason: String) : SceneResult
    }

    /** One text layout request in reference-canvas integer units. */
    data class TextMeasureRequest(
        val text: String,
        val family: String,
        val size: Int,
        val weight: Int,
        val italic: Boolean,
        val line: Int,
        val maxWidth: Int,
        val maxHeight: Int,
        /**
         * `true` (default) wraps like `.text-measure`/note layout. `false`
         * is the nowrap single-line run the frozen copy uses
         * (`.g6 .music-spine .music-label{white-space:nowrap}`): the run
         * either fits the given box or reports visual overflow.
         */
        val softWrap: Boolean = true,
        /** Letter spacing in em, as drawn. */
        val tracking: Double = 0.0,
        /** Alignment of wrapped rows; pack 5 sets some notes centred or right. */
        val align: GeneratorExpression.MarkAlign = GeneratorExpression.MarkAlign.LEFT,
    )

    /** Measured layout metrics. Units are reference-canvas pixels. */
    data class TextMeasurement(
        val width: Int,
        val height: Int,
        val hasVisualOverflow: Boolean,
    )

    /**
     * Pure injected text measurement. The host must measure exactly the
     * request it later draws; [prepare] treats a non-fitting measurement as a
     * whole-scene rejection.
     */
    fun interface TextMeasurer {
        fun measure(request: TextMeasureRequest): TextMeasurement
    }

    /** One unwrapped run's width through the host's measurer, for [SongBand]. */
    fun runWidth(measurer: TextMeasurer): SongBand.RunWidth = SongBand.RunWidth { text, face ->
        measurer.measure(
            TextMeasureRequest(
                text = text,
                family = face.family,
                size = face.size,
                weight = face.weight,
                italic = face.italic,
                line = face.line,
                maxWidth = Int.MAX_VALUE,
                maxHeight = Int.MAX_VALUE,
                softWrap = false,
            ),
        ).width
    }

    /**
     * Whether a provenance mark fits its sealed box as [shown] with [tracking].
     * Prepare and the sender's seal-time type fitting share this one check.
     */
    fun markFits(
        measurer: TextMeasurer,
        mark: GeneratorExpression.ProvenanceMark,
        shown: String,
        tracking: Double,
    ): Boolean {
        val horizontal = mark.orientation == GeneratorExpression.MarkOrientation.HORIZONTAL
        val maxWidth = if (horizontal) mark.width else mark.height
        val maxHeight = if (horizontal) mark.height else mark.width
        val measurement = measurer.measure(
            TextMeasureRequest(
                text = shown,
                family = mark.family,
                size = mark.size,
                weight = mark.weight,
                italic = mark.italic,
                line = mark.line,
                maxWidth = maxWidth,
                maxHeight = maxHeight,
                tracking = tracking,
            ),
        )
        // The canvas draws a mark as one unwrapped row, so a word that only fits
        // by breaking into rows does not fit (the site measures the same way).
        val oneRow = measurement.height < mark.size + mark.line
        return !measurement.hasVisualOverflow && oneRow &&
            measurement.width >= 1 && measurement.height >= 1 &&
            measurement.width <= maxWidth && measurement.height <= maxHeight
    }

    /**
     * Brand tracking counts toward the fit only for character styles; older
     * styles keep the measure their sent capsules were prepared with.
     */
    fun markFitTracking(style: StyleRegistry.Style, kind: GeneratorExpression.ProvenanceKind): Double =
        if (kind == GeneratorExpression.ProvenanceKind.BRAND && style.wordmark != null) style.tracking else 0.0

    /** [markFits] on the mark's box, or on its layout's syllables. */
    private fun markFits(measurer: TextMeasurer, art: CardArt?, mark: GeneratorExpression.ProvenanceMark, shown: String, tracking: Double): Boolean =
        CardArt.fitParts(art, mark, shown).all { (part, text) -> markFits(measurer, part, text, tracking) }

    /**
     * The note's fit in its region. Pack 5 stands its rows on their capitals,
     * so the first takes its type size and each further one a line, as on the site.
     */
    private fun noteFits(measurer: TextMeasurer, type: GeneratorExpression.TextType, region: RectI, text: String, setting: CardArt.NoteSetting?): Boolean {
        val measurement = measurer.measure(
            TextMeasureRequest(
                text = text, family = type.family, size = type.size, weight = type.weight,
                italic = type.italic, line = type.line, maxWidth = region.width,
                maxHeight = if (setting == null) region.height else Int.MAX_VALUE,
                align = setting?.align ?: GeneratorExpression.MarkAlign.LEFT,
            ),
        )
        return if (setting == null) fits(measurement, region) else settingFits(measurement, region, type.size, type.line)
    }

    /** The rows of a set note: Compose may trim the first line's leading, so a part of a line counts as one. */
    internal fun settingFits(measurement: TextMeasurement, region: RectI, size: Int, line: Int): Boolean {
        val rows = (measurement.height + line - 1) / line
        return !measurement.hasVisualOverflow && measurement.width in 1..region.width &&
            rows >= 1 && size + (rows - 1) * line <= region.height
    }

    private fun fits(measurement: TextMeasurement, region: RectI): Boolean =
        !measurement.hasVisualOverflow &&
            measurement.width in 1..region.width &&
            measurement.height in 1..region.height

    // ------------------------------------------------------------------
    // Frozen V4 spine copy (v4.css line 16): `.g6 .music-spine` is a
    // column with `padding:8px 3px; gap:10px` (`.music-compact` 3/5, gap 7
    // below 65px), a 34px play button, then `.music-copy` — a `vertical-rl`
    // flex row with `gap:6px` holding TWO nowrap nodes: `.music-label` at
    // the sealed music face and `.music .track` at its own 11px face
    // (`font-size:11px`, `line-height:1.15`). Duration is
    // `display:none`. The single shared budget/placement math below gates
    // prepare, the canvas drawable check, and the Canvas draw — never a
    // prepare-only or draw-only patch.
    // ------------------------------------------------------------------

    /** `.g6 .music-spine .play{width:34px;height:34px}` (compact line 20 too). */
    const val SPINE_PLAY = 34

    /** `.g6 .music-spine .music-copy{gap:6px}` — label→track copy gap. */
    const val SPINE_COPY_GAP = 6

    /** `.music .track{line-height:1.15}` at the spine override's 11px. */
    const val SPINE_ARTIST_FAMILY = "StudySans"
    const val SPINE_ARTIST_SIZE = 11
    const val SPINE_ARTIST_WEIGHT = 400
    const val SPINE_ARTIST_ITALIC = false
    const val SPINE_ARTIST_LINE = 13 // ceil(11 * 1.15)

    /** Verdict + numeric budgets of one spine copy fit (diagnostics-friendly). */
    data class SpineCopyFit(
        val fits: Boolean,
        val readingBudget: Int,
        val crossBudget: Int,
        val usedReading: Int,
    )

    /** Reading-axis budget: copy box after both pads, play, and band gap. */
    fun spineReadingBudget(region: RectI, band: V5Decor.BandLayout): Int =
        region.height - band.padTop - band.padBottom - SPINE_PLAY - band.gap

    /** Cross-axis budget: band width after the 3px side padding each edge. */
    fun spineCrossBudget(region: RectI, band: V5Decor.BandLayout): Int =
        region.width - 2 * band.padSide

    /**
     * The one spine fit decision. A present run must be a nowrap single
     * line inside the cross budget with an advance of at least 1px; the
     * reading axis must hold every advance plus the 6px copy gap. A blank
     * field contributes no run and never fabricates an empty line; with no
     * run at all the fit fails closed. Both prepare and the canvas gate
     * call this with their own measurement of the same runs.
     */
    fun spineCopyFit(
        region: RectI,
        band: V5Decor.BandLayout,
        title: TextMeasurement?,
        artist: TextMeasurement?,
    ): SpineCopyFit {
        val reading = spineReadingBudget(region, band)
        val cross = spineCrossBudget(region, band)
        if (reading < 1 || cross < 1 || (title == null && artist == null)) {
            return SpineCopyFit(fits = false, readingBudget = reading, crossBudget = cross, usedReading = 0)
        }
        var used = if (title != null && artist != null) SPINE_COPY_GAP else 0
        for (run in listOfNotNull(title, artist)) {
            used += run.width
            if (run.hasVisualOverflow || run.width < 1 || run.height < 1 || run.height > cross) {
                return SpineCopyFit(fits = false, readingBudget = reading, crossBudget = cross, usedReading = used)
            }
        }
        return SpineCopyFit(fits = used <= reading, readingBudget = reading, crossBudget = cross, usedReading = used)
    }

    /** One run's paint anchor: absolute canvas x of the line box's right edge. */
    data class SpineRunPlacement(val right: Int, val top: Int)

    /** Both spine runs' paint anchors on the reference canvas. */
    data class SpineCopyPlacements(val title: SpineRunPlacement, val artist: SpineRunPlacement)

    /**
     * Where the canvas paints each run — the same geometry [spineCopyFit]
     * budgets. Reading starts after `padTop + play + band gap`; in
     * `vertical-rl` the copy is centered by `.g6 .music-spine` and each
     * item hugs the copy's block-start (right) edge, so both line boxes
     * end at the copy's right and the artist follows the title advance
     * plus the 6px copy gap.
     */
    fun spineCopyPlacements(
        region: RectI,
        band: V5Decor.BandLayout,
        titleAdvance: Int,
        titleLineBox: Int,
        artistLineBox: Int,
    ): SpineCopyPlacements {
        val readingTop = region.y + band.padTop + SPINE_PLAY + band.gap
        val contentWidth = spineCrossBudget(region, band)
        val copyCross = maxOf(titleLineBox, artistLineBox, 0)
        val copyLeft = region.x + band.padSide + (contentWidth - copyCross) / 2
        val copyRight = copyLeft + copyCross
        return SpineCopyPlacements(
            title = SpineRunPlacement(right = copyRight, top = readingTop),
            artist = SpineRunPlacement(
                right = copyRight,
                top = readingTop + titleAdvance + SPINE_COPY_GAP,
            ),
        )
    }

    /**
     * Bounded DEBUG music-fit rejection diagnostic: reason-only numbers so
     * the next QA run can name the rejecting arm without another
     * diagnostics build. Carries contract/grammar/branch/mode, the sealed
     * region, the sealed type, and the measured numbers — never note,
     * title, artist, image bytes, ids, or payload. Debug builds only, and
     * the log can never change a prepare verdict (local JVM tests have no
     * Android logger; see `IncomingAcceptanceDiagnostics` convention).
     */
    private fun reportMusicFit(
        arm: String,
        expression: GeneratorExpression.ResolvedExpression,
        region: GeneratorExpression.MusicRegion,
        measured: String,
    ) {
        if (!BuildConfig.DEBUG) return
        val type = region.type
        runCatching {
            Log.d(
                "CollageMusicFit",
                "reject arm=$arm " +
                    "contract=${expression.expressionContractVersion} " +
                    "grammar=${expression.grammarId} branch=${expression.branchId} " +
                    "mode=${region.mode} " +
                    "region=${region.x},${region.y},${region.width},${region.height} " +
                    "type=${type.family}/${type.size}/${type.weight}/" +
                    "${if (type.italic) "italic" else "roman"}/line${type.line} " +
                    "measured=$measured",
            )
        }
    }

    /** Convert a `#rrggbb` palette string to an opaque `0xFFRRGGBB` int. */
    private fun parseColor(hex: String): Int {
        require(hex.length == 7 && hex[0] == '#') { "palette colour must be #rrggbb, got $hex" }
        return 0xFF000000.toInt() or hex.substring(1).toInt(16)
    }

    /**
     * Normalized crop 0..10000 to a source pixel rectangle, with right/bottom
     * edge closure so `crop.x + crop.width == 10000` lands exactly on the
     * bitmap edge. Returns `null` for non-positive sources or a crop that
     * collapses below one pixel.
     */
    fun sourceRect(crop: GeneratorExpression.CropWindow, sourceWidth: Int, sourceHeight: Int): RectI? {
        if (sourceWidth <= 0 || sourceHeight <= 0) return null
        val left = crop.x.toLong() * sourceWidth / CROP_MAX
        val top = crop.y.toLong() * sourceHeight / CROP_MAX
        val right = (crop.x + crop.width).toLong() * sourceWidth / CROP_MAX
        val bottom = (crop.y + crop.height).toLong() * sourceHeight / CROP_MAX
        if (left < 0 || top < 0 || right > sourceWidth || bottom > sourceHeight) return null
        val width = (right - left).toInt()
        val height = (bottom - top).toInt()
        if (width < 1 || height < 1) return null
        return RectI(left.toInt(), top.toInt(), width, height)
    }

    private fun inCanvas(rect: RectI): Boolean =
        rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0 &&
            rect.x.toLong() + rect.width <= CANVAS_WIDTH &&
            rect.y.toLong() + rect.height <= CANVAS_HEIGHT

    /**
     * Validates and lays out one sealed collage. Rejection is ordered and
     * first-failure-wins; see the class KDoc for the contract.
     */
    /**
     * Whether [text] fits the sealed note region of [expression], measured
     * exactly as [prepare] measures the note. The creator asks it to fit a
     * front per layout (`LetterSplit.fitFront`).
     */
    fun noteFits(measurer: TextMeasurer, expression: GeneratorExpression.ResolvedExpression, text: String): Boolean {
        val region = expression.noteRegion ?: return false
        val noteType = expression.noteType ?: return false
        val art = PostcardPacks.cardLayout(expression.grammarId, expression.branchId)?.art
        return noteFits(
            measurer, noteType, RectI(region.x, region.y, region.width, region.height), text,
            art?.let { CardArt.noteSetting(it, noteType) },
        )
    }

    fun prepare(
        expression: GeneratorExpression.ResolvedExpression,
        note: String?,
        trackSnapshot: CapsuleTrackSnapshotV1?,
        sources: Map<String, SourcePhoto>,
        measurer: TextMeasurer,
        /**
         * Decoded bounds of the fetched-and-verified cover, or null. Required
         * only for a sealed `mode == "thumbnail"` music region; when it is
         * absent or does not match the sealed descriptor size the renderer
         * degrades to the text/no-art layout and never draws a placeholder.
         */
        artwork: SourcePhoto? = null,
        /** The voice note a `voice-` band plays (ADR-021), or null. */
        voice: SongBand.VoiceWords? = null,
    ): SceneResult {
        if (expression.expressionContractVersion != GeneratorExpression.EXPRESSION_CONTRACT_V3 &&
            expression.expressionContractVersion != GeneratorExpression.EXPRESSION_CONTRACT_V4
        ) {
            return SceneResult.Rejected(
                "collage renderer requires a contract V3 or V4 expression, got " +
                    "${expression.expressionContractVersion}",
            )
        }
        if (GeneratorExpression.validateResolved(expression) !is GeneratorExpression.InputValidation.Valid) {
            return SceneResult.Rejected("expression artifact failed validation")
        }

        // Authenticity: the manifest note argument must be the sealed note,
        // normalized identically (blank => absent). Rejected before any scene
        // construction so a mismatched note can never paint, and note presence
        // must agree with noteRegion presence in both directions.
        val noteText = note?.takeIf { it.isNotBlank() }
        val sealedNote = expression.input.note?.takeIf { it.isNotBlank() }
        if (noteText != sealedNote) {
            return SceneResult.Rejected("manifest note does not match the sealed expression note")
        }
        if ((noteText != null) != (expression.noteRegion != null)) {
            return SceneResult.Rejected(
                if (noteText != null) {
                    "non-empty note requires a sealed note region"
                } else {
                    "sealed note region requires a non-empty note"
                },
            )
        }

        val styleBinding = expression.style
            ?: return SceneResult.Rejected("v3 expression is missing its style binding")
        val style = StyleRegistry.style(styleBinding.styleId)
            ?: return SceneResult.Rejected("style ${styleBinding.styleId} is not a bundled collage style")
        if (styleBinding.styleVersion != style.version) {
            return SceneResult.Rejected("style version does not match the bundled style record")
        }
        val expectedDigest = requireNotNull(StyleRegistry.digest(style.id))
        if (!MessageDigest.isEqual(styleBinding.digest, expectedDigest)) {
            return SceneResult.Rejected("style digest does not match the bundled style record")
        }
        if (expression.fontVersion != FontRegistry.VERSION) {
            return SceneResult.Rejected("unsupported fontVersion ${expression.fontVersion}")
        }
        if (expression.paletteVersion != PALETTE_REGISTRY_VERSION) {
            return SceneResult.Rejected("unsupported paletteVersion ${expression.paletteVersion}")
        }

        val noteType = expression.noteType
            ?: return SceneResult.Rejected("v3 expression is missing its note type")
        val noteFont = FontRegistry.resourceFor(noteType.family, noteType.weight, noteType.italic)
            ?: return SceneResult.Rejected(
                "font face ${noteType.family}/${noteType.weight}/${noteType.italic} is not bundled",
            )

        val musicRegion = expression.musicRegion
        val musicType = musicRegion?.type
        val musicFont = if (musicRegion != null && musicType != null) {
            FontRegistry.resourceFor(musicType.family, musicType.weight, musicType.italic)
                ?: return SceneResult.Rejected(
                    "font face ${musicType.family}/${musicType.weight}/${musicType.italic} is not bundled",
                )
        } else {
            null
        }

        val voiceBand = musicRegion != null && musicRegion.mode in GeneratorExpression.VOICE_BAND_MODES
        if (voiceBand) {
            if (voice == null || trackSnapshot != null) return SceneResult.Rejected("a voice band needs the voice note and no song")
        } else {
            if (voice != null) return SceneResult.Rejected("a voice note needs a voice band")
            if ((musicRegion != null) != (trackSnapshot != null)) {
                return SceneResult.Rejected("music region and track snapshot must match")
            }
        }

        val placements = expression.placements
        placements.forEachIndexed { index, placement ->
            if (placement.maskId != null) {
                return SceneResult.Rejected("placement $index carries a mask")
            }
            if (placement.contentRect != null) {
                return SceneResult.Rejected("placement $index carries a contentRect")
            }
            if (placement.crop == null) {
                return SceneResult.Rejected("placement $index is missing its crop")
            }
            if (!inCanvas(RectI(placement.x, placement.y, placement.width, placement.height))) {
                return SceneResult.Rejected("placement $index is outside the 360x640 canvas")
            }
        }
        expression.noteRegion?.let {
            if (!inCanvas(RectI(it.x, it.y, it.width, it.height))) {
                return SceneResult.Rejected("note region is outside the 360x640 canvas")
            }
        }
        musicRegion?.let {
            if (!inCanvas(RectI(it.x, it.y, it.width, it.height))) {
                return SceneResult.Rejected("music region is outside the 360x640 canvas")
            }
        }
        val isV4 = expression.expressionContractVersion == GeneratorExpression.EXPRESSION_CONTRACT_V4
        expression.provenance?.let { marks ->
            marks.forEachIndexed { index, mark ->
                if (!inCanvas(RectI(mark.x, mark.y, mark.width, mark.height))) {
                    return SceneResult.Rejected("provenance $index is outside the 360x640 canvas")
                }
            }
        }
        expression.decor?.let { planes ->
            planes.forEachIndexed { index, plane ->
                if (!inCanvas(RectI(plane.x, plane.y, plane.width, plane.height))) {
                    return SceneResult.Rejected("decor $index is outside the 360x640 canvas")
                }
            }
        }

        val authoredIds = expression.input.photos.map { it.contentId }
        if (sources.keys != authoredIds.toSet()) {
            return SceneResult.Rejected("source metadata does not match authored content")
        }

        val layout = PostcardPacks.cardLayout(expression.grammarId, expression.branchId)
        if (layout == null && PostcardPacks.hasCardArt(expression.grammarId)) {
            return SceneResult.Rejected("unknown layout ${expression.branchId}")
        }
        val art = layout?.art

        val photos = ArrayList<ScenePhoto>(authoredIds.size)
        placements.forEachIndexed { index, placement ->
            val source = sources.getValue(placement.contentId)
            if (source.width <= 0 || source.height <= 0) {
                return SceneResult.Rejected("invalid source dimensions for ${placement.contentId}")
            }
            val rect = sourceRect(requireNotNull(placement.crop), source.width, source.height)
                ?: return SceneResult.Rejected("placement $index crop is outside its source bitmap")
            // The sealed rectangle's own cut and turn, from its layout.
            val tile = layout?.tiles?.firstOrNull {
                it.rect.x.toInt() == placement.x && it.rect.y.toInt() == placement.y &&
                    it.rect.w.toInt() == placement.width && it.rect.h.toInt() == placement.height &&
                    it.shape.equals(placement.shape.name, ignoreCase = true)
            }
            if (layout != null && tile == null) return SceneResult.Rejected("placement $index is not in its layout")
            photos += ScenePhoto(
                contentId = placement.contentId,
                destination = RectI(placement.x, placement.y, placement.width, placement.height),
                source = rect,
                shape = placement.shape,
                clip = tile?.clip,
                rotationDeg = tile?.rotationDeg ?: 0.0,
                mono = tile != null && style.surfaceMode == "mono",
            )
        }
        if (photos.map { it.contentId } != authoredIds) {
            return SceneResult.Rejected("placements must match authored content order")
        }

        val noteScene = if (noteText == null) {
            null
        } else {
            val region = requireNotNull(expression.noteRegion)
            val regionRect = RectI(region.x, region.y, region.width, region.height)
            val setting = art?.let { CardArt.noteSetting(it, noteType) }
            if (!noteFits(measurer, noteType, regionRect, noteText, setting)) {
                return SceneResult.Rejected("note does not fit its sealed region")
            }
            SceneText(
                text = noteText,
                region = regionRect,
                family = noteType.family,
                size = noteType.size,
                weight = noteType.weight,
                italic = noteType.italic,
                line = noteType.line,
                fontResourceId = noteFont,
                color = parseColor(style.palette.ink),
                setting = setting,
            )
        }

        val musicScene: SceneMusic?
        val artworkScene: SceneArtwork?
        if (musicRegion == null || musicType == null) {
            musicScene = null
            artworkScene = null
        } else if (voice != null) {
            // A voice note: the song band of that form, bars instead of words.
            val regionRect = RectI(musicRegion.x, musicRegion.y, musicRegion.width, musicRegion.height)
            val type = SongBand.Face(musicType.family, musicType.size, musicType.weight, musicType.italic, musicType.line)
            val band = SongBand.voiceLayout(
                regionRect, SongBand.voiceBandShape(musicRegion.mode), type, voice.peaks, voice.durationMs, runWidth(measurer),
            )
            musicScene = SceneMusic(
                title = "",
                artist = "",
                text = "",
                region = regionRect,
                family = musicType.family,
                size = musicType.size,
                weight = musicType.weight,
                italic = musicType.italic,
                line = musicType.line,
                fontResourceId = requireNotNull(musicFont),
                background = parseColor(if (band.filled) style.palette.sound else style.palette.paper),
                color = parseColor(if (band.filled) style.palette.soundInk else style.palette.ink),
                transparentBackground = !band.filled,
                mode = band.mode,
                vertical = band.mode == "card",
                copyRegion = regionRect,
                playRegion = band.play,
                band = band,
            )
            artworkScene = null
        } else {
            val snapshot = requireNotNull(trackSnapshot)
            val regionRect = RectI(musicRegion.x, musicRegion.y, musicRegion.width, musicRegion.height)
            val descriptor = musicRegion.artwork
            val verified = descriptor != null &&
                artwork != null &&
                artwork.width == descriptor.width &&
                artwork.height == descriptor.height
            val transparentBand = isV4 &&
                V5Decor.isTransparentMusicBand(expression.grammarId, style.id)
            val bandBackground = if (transparentBand) {
                parseColor(style.palette.paper)
            } else {
                parseColor(style.palette.sound)
            }
            val bandColor = if (transparentBand) {
                parseColor(style.palette.ink)
            } else {
                parseColor(style.palette.soundInk)
            }
            if (isV4 && SongBand.isSongBandMode(musicRegion.mode)) {
                // The 9 November 2026 band: one shared layout; a caption whose
                // line does not fit these metrics is drawn as a plate.
                val type = SongBand.Face(musicType.family, musicType.size, musicType.weight, musicType.italic, musicType.line)
                val words = SongBand.Words(snapshot.title, snapshot.artistDisplay)
                val widths = runWidth(measurer)
                val cover = verified
                val band = SongBand.layout(regionRect, musicRegion.mode, type, words, widths, cover)
                    ?: (if (musicRegion.mode == "caption") SongBand.layout(regionRect, "plate", type, words, widths, cover) else null)
                    ?: return SceneResult.Rejected("music does not fit its sealed region")
                musicScene = SceneMusic(
                    title = snapshot.title,
                    artist = snapshot.artistDisplay,
                    text = "${snapshot.title}\n${snapshot.artistDisplay}",
                    region = regionRect,
                    family = musicType.family,
                    size = musicType.size,
                    weight = musicType.weight,
                    italic = musicType.italic,
                    line = musicType.line,
                    fontResourceId = requireNotNull(musicFont),
                    background = parseColor(if (band.filled) style.palette.sound else style.palette.paper),
                    color = parseColor(if (band.filled) style.palette.soundInk else style.palette.ink),
                    transparentBackground = !band.filled,
                    mode = band.mode,
                    vertical = band.mode == "card",
                    copyRegion = regionRect,
                    playRegion = band.play,
                    band = band,
                )
                artworkScene = band.cover?.let { SceneArtwork(it, parseColor(style.palette.sound)) }
            } else if (verified && !isV4) {
                // A1 guarantees `mode == "thumbnail"` whenever artwork is sealed.
                musicScene = null
                artworkScene = SceneArtwork(regionRect, parseColor(style.palette.sound))
            } else if (isV4 && verified && musicRegion.mode in V5Decor.COVER_IMAGE_MODES) {
                // Frozen cover + text composition (`musicNode` artwork gate):
                // the verified cover plus the sealed title/artist words in
                // the same region. `spine` is text-only in the frozen DOM
                // and never reaches this arm. A missing bitmap on a cover
                // mode keeps the fail-closed text behavior below. The copy
                // is measured in the exact remainder rect (cover, play, gaps,
                // and padding), matching the frozen
                // flex shrink; the same rect drives Canvas pixels.
                val placement = MusicBandGeometry.layout(
                    regionRect, expression.grammarId, musicRegion.mode, artwork = true,
                ) ?: return SceneResult.Rejected("music cover does not fit its sealed region")
                val text = snapshot.title + "\n" + snapshot.artistDisplay
                val measurement = measurer.measure(
                    TextMeasureRequest(
                        text = text,
                        family = musicType.family,
                        size = musicType.size,
                        weight = musicType.weight,
                        italic = musicType.italic,
                        line = musicType.line,
                        maxWidth = placement.copy.width,
                        maxHeight = placement.copy.height,
                    ),
                )
                if (!fits(measurement, placement.copy)) {
                    reportMusicFit(
                        arm = "cover-remainder",
                        expression = expression,
                        region = musicRegion,
                        measured = "joined=${measurement.width}x${measurement.height} " +
                            "box=${placement.copy.width}x${placement.copy.height}",
                    )
                    return SceneResult.Rejected("music does not fit its sealed region")
                }
                musicScene = SceneMusic(
                    title = snapshot.title,
                    artist = snapshot.artistDisplay,
                    text = text,
                    region = regionRect,
                    family = musicType.family,
                    size = musicType.size,
                    weight = musicType.weight,
                    italic = musicType.italic,
                    line = musicType.line,
                    fontResourceId = requireNotNull(musicFont),
                    background = bandBackground,
                    color = bandColor,
                    transparentBackground = transparentBand,
                    mode = musicRegion.mode,
                    copyRegion = placement.copy,
                    playRegion = placement.play,
                )
                artworkScene = SceneArtwork(regionRect, parseColor(style.palette.sound))
            } else if (isV4 && musicRegion.mode == "spine") {
                val placement = MusicBandGeometry.layout(regionRect, expression.grammarId, musicRegion.mode, false)
                    ?: return SceneResult.Rejected("music control does not fit its sealed region")
                // Spine copy reads vertically (`.g6 .music-spine
                // .music-copy{writing-mode:vertical-rl}`) as TWO nowrap
                // nodes stacked on the reading axis: the sealed label and
                // the 11px track — never one joined two-line run, whose
                // height always exceeded the one-line/cross budget and
                // rejected every normal track. The exact runs and budgets
                // shared with the canvas are [spineCopyFit] /
                // [spineCopyPlacements]; spine never carries artwork
                // (frozen DOM gate; validation forbids it).
                val band = V5Decor.bandLayout(expression.grammarId, "spine", musicRegion.height)
                val readingBudget = spineReadingBudget(regionRect, band).coerceAtLeast(0)
                val crossBudget = spineCrossBudget(regionRect, band).coerceAtLeast(0)
                val titleMeasurement = snapshot.title.takeIf { it.isNotBlank() }?.let {
                    measurer.measure(
                        TextMeasureRequest(
                            text = it,
                            family = musicType.family,
                            size = musicType.size,
                            weight = musicType.weight,
                            italic = musicType.italic,
                            line = musicType.line,
                            maxWidth = readingBudget,
                            maxHeight = crossBudget,
                            softWrap = false,
                        ),
                    )
                }
                val artistMeasurement = snapshot.artistDisplay.takeIf { it.isNotBlank() }?.let {
                    measurer.measure(
                        TextMeasureRequest(
                            text = it,
                            family = SPINE_ARTIST_FAMILY,
                            size = SPINE_ARTIST_SIZE,
                            weight = SPINE_ARTIST_WEIGHT,
                            italic = SPINE_ARTIST_ITALIC,
                            line = SPINE_ARTIST_LINE,
                            maxWidth = readingBudget,
                            maxHeight = crossBudget,
                            softWrap = false,
                        ),
                    )
                }
                val fit = spineCopyFit(regionRect, band, titleMeasurement, artistMeasurement)
                if (!fit.fits) {
                    reportMusicFit(
                        arm = "spine",
                        expression = expression,
                        region = musicRegion,
                        measured = "title=${titleMeasurement?.let { "${it.width}x${it.height}" } ?: "absent"} " +
                            "artist=${artistMeasurement?.let { "${it.width}x${it.height}" } ?: "absent"} " +
                            "budget=reading:${fit.readingBudget},cross:${fit.crossBudget} " +
                            "used=${fit.usedReading}",
                    )
                    return SceneResult.Rejected("music does not fit its sealed region")
                }
                // Scene record stays "title then artist"; the spine draw
                // paints the two runs separately via [spineCopyPlacements].
                val text = snapshot.title + "\n" + snapshot.artistDisplay
                musicScene = SceneMusic(
                    title = snapshot.title,
                    artist = snapshot.artistDisplay,
                    text = text,
                    region = regionRect,
                    family = musicType.family,
                    size = musicType.size,
                    weight = musicType.weight,
                    italic = musicType.italic,
                    line = musicType.line,
                    fontResourceId = requireNotNull(musicFont),
                    background = bandBackground,
                    color = bandColor,
                    transparentBackground = transparentBand,
                    mode = musicRegion.mode,
                    vertical = true,
                    playRegion = placement.play,
                )
                artworkScene = null
            } else {
                // `mode == "text"`, a text-only v4 band, or a cover mode
                // whose cover could not be fetched/verified: render the
                // sealed words (the no-art layout). Never a placeholder.
                val text = snapshot.title + "\n" + snapshot.artistDisplay
                val placement = MusicBandGeometry.layout(regionRect, expression.grammarId, musicRegion.mode, false)
                    ?: return SceneResult.Rejected("music control does not fit its sealed region")
                fun measureIn(box: RectI) = measurer.measure(
                    TextMeasureRequest(
                        text = text,
                        family = musicType.family,
                        size = musicType.size,
                        weight = musicType.weight,
                        italic = musicType.italic,
                        line = musicType.line,
                        maxWidth = box.width,
                        maxHeight = box.height,
                    ),
                )
                val measurement = measureIn(placement.copy)
                val besidePlay = fits(measurement, placement.copy)
                // A sealed cover that did not arrive only loses the image: words too
                // long beside the play control take the whole region instead of it.
                val whole = !besidePlay && descriptor != null && fits(measureIn(regionRect), regionRect)
                if (!besidePlay && !whole) {
                    reportMusicFit(
                        arm = "text-remainder",
                        expression = expression,
                        region = musicRegion,
                        measured = "joined=${measurement.width}x${measurement.height} " +
                            "box=${placement.copy.width}x${placement.copy.height}",
                    )
                    return SceneResult.Rejected("music does not fit its sealed region")
                }
                musicScene = SceneMusic(
                    title = snapshot.title,
                    artist = snapshot.artistDisplay,
                    text = text,
                    region = regionRect,
                    family = musicType.family,
                    size = musicType.size,
                    weight = musicType.weight,
                    italic = musicType.italic,
                    line = musicType.line,
                    fontResourceId = requireNotNull(musicFont),
                    background = bandBackground,
                    color = bandColor,
                    transparentBackground = transparentBand,
                    mode = musicRegion.mode,
                    copyRegion = if (whole) regionRect else placement.copy,
                    playRegion = placement.play.takeUnless { whole },
                )
                artworkScene = null
            }
        }

        val grammarNumber = expression.grammarId.removePrefix("g")
        val provenanceScenes = ArrayList<SceneProvenance>(
            expression.provenance?.size ?: 0,
        )
        expression.provenance?.forEachIndexed { index, mark ->
            val face = FontRegistry.resourceFor(mark.family, mark.weight, mark.italic)
                ?: return SceneResult.Rejected(
                    "font face ${mark.family}/${mark.weight}/${mark.italic} is not bundled",
                )
            val regionRect = RectI(mark.x, mark.y, mark.width, mark.height)
            val shown = if (mark.kind == GeneratorExpression.ProvenanceKind.BRAND) style.brandDisplay(mark.text) else mark.text
            if (!markFits(measurer, art, mark, shown, markFitTracking(style, mark.kind))) {
                return SceneResult.Rejected("provenance $index does not fit its sealed region")
            }
            // Frozen output carries no mark colour: marks resolve to the
            // style `ink` role, except brand marks in grammars 23/24 which
            // resolve to `soundInk` (`styles.css`).
            val brandOnSoundBand = mark.kind == GeneratorExpression.ProvenanceKind.BRAND &&
                (grammarNumber == "23" || grammarNumber == "24")
            val scene = SceneProvenance(
                kind = mark.kind,
                text = shown,
                region = regionRect,
                family = mark.family,
                size = mark.size,
                weight = mark.weight,
                italic = mark.italic,
                line = mark.line,
                orientation = mark.orientation,
                align = mark.align,
                fontResourceId = face,
                color = when {
                    mark.kind == GeneratorExpression.ProvenanceKind.BRAND && style.wordmark?.ink != null ->
                        parseColor(requireNotNull(style.wordmark.ink))
                    brandOnSoundBand -> parseColor(style.palette.soundInk)
                    else -> parseColor(style.palette.ink)
                },
                tracking = if (mark.kind == GeneratorExpression.ProvenanceKind.BRAND) {
                    style.tracking
                } else {
                    0.0
                },
            )
            if (art == null) provenanceScenes += scene else provenanceScenes += CardArt.dressMark(art, style, scene)
        }

        val decorScenes = ArrayList<SceneDecor>(
            expression.decor?.size ?: 0,
        )
        expression.decor?.forEach { plane ->
            val fill = V5Decor.fillFor(
                plane.kind.name.lowercase().replace('_', '-'),
            )
            // Print-plane shadow, except the g25 edge-surface variant
            // (shadow off, 1px edge border); carrier border is 2px on
            // edge-surface styles, else 1px.
            val printShadow = plane.kind == GeneratorExpression.DecorKind.PRINT_PLANE &&
                V5Decor.printPlaneShadow(expression.grammarId, style.surfaceMode)
            val edgeBorder = plane.kind == GeneratorExpression.DecorKind.PRINT_PLANE &&
                !printShadow
            decorScenes += SceneDecor(
                kind = plane.kind,
                region = RectI(plane.x, plane.y, plane.width, plane.height),
                background = when (fill.background) {
                    V5Decor.FillRole.SURFACE -> parseColor(style.palette.surface)
                    V5Decor.FillRole.SOUND -> parseColor(style.palette.sound)
                    V5Decor.FillRole.EDGE -> parseColor(style.palette.edge)
                },
                border = when {
                    edgeBorder -> parseColor(style.palette.edge)
                    else -> when (fill.border) {
                        null -> null
                        V5Decor.FillRole.SURFACE -> parseColor(style.palette.surface)
                        V5Decor.FillRole.SOUND -> parseColor(style.palette.sound)
                        V5Decor.FillRole.EDGE -> parseColor(style.palette.edge)
                    }
                },
                shadow = printShadow,
                borderWidth = if (plane.kind == GeneratorExpression.DecorKind.CARRIER) {
                    V5Decor.carrierBorderWidthPx(style.surfaceMode)
                } else {
                    1
                },
            )
        }

        return SceneResult.Ready(
            Scene(
                canvasWidth = CANVAS_WIDTH,
                canvasHeight = CANVAS_HEIGHT,
                styleId = style.id,
                grammarId = expression.grammarId,
                paper = parseColor(style.palette.paper),
                ink = parseColor(style.palette.ink),
                sound = parseColor(style.palette.sound),
                soundInk = parseColor(style.palette.soundInk),
                photos = photos,
                note = noteScene,
                music = musicScene,
                artwork = artworkScene,
                provenance = provenanceScenes,
                decor = decorScenes,
                art = art?.let { CardArt.sceneArt(it, style) },
            ),
        )
    }
}
