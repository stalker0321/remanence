package dev.hryshyn.remanence.ui.collage

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.ImageShader
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalFontFamilyResolver
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.dp
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Compose-backed text measurement for the collage contract. Built at
 * [Density] 1 so measured units equal sealed reference-canvas pixels, and the
 * exact same instance can be handed to [CollageRenderer.prepare] (as a
 * [CollageRenderer.TextMeasurer]) and used here to draw — the layout that was
 * accepted is the layout that is drawn. Faces resolve only through
 * [FontRegistry]; there is no fallback font.
 */
class CollageTextMeasurer(
    private val measurer: TextMeasurer,
) : CollageRenderer.TextMeasurer {

    fun layout(request: CollageRenderer.TextMeasureRequest): TextLayoutResult {
        val resourceId = FontRegistry.resourceFor(request.family, request.weight, request.italic)
            ?: error("unbundled collage face ${request.family}/${request.weight}/${request.italic}")
        val weight = FontWeight(request.weight)
        val fontStyle = if (request.italic) FontStyle.Italic else FontStyle.Normal
        val style = TextStyle(
            fontFamily = FontFamily(Font(resourceId, weight, fontStyle)),
            fontSize = request.size.sp,
            fontWeight = weight,
            fontStyle = fontStyle,
            lineHeight = request.line.sp,
            letterSpacing = (request.tracking * request.size).sp,
            textAlign = when (request.align) {
                dev.hryshyn.remanence.core.model.GeneratorExpression.MarkAlign.LEFT -> TextAlign.Unspecified
                dev.hryshyn.remanence.core.model.GeneratorExpression.MarkAlign.CENTER -> TextAlign.Center
                dev.hryshyn.remanence.core.model.GeneratorExpression.MarkAlign.RIGHT -> TextAlign.Right
            },
        )
        return measurer.measure(
            text = AnnotatedString(request.text),
            style = style,
            overflow = TextOverflow.Clip,
            softWrap = request.softWrap,
            maxLines = if (request.softWrap) Int.MAX_VALUE else 1,
            constraints = Constraints(maxWidth = request.maxWidth, maxHeight = request.maxHeight),
        )
    }

    /** One song-band run, unwrapped, in its own face. */
    fun layoutRun(run: SongBand.Run): TextLayoutResult = layout(
        CollageRenderer.TextMeasureRequest(
            text = run.text,
            family = run.face.family,
            size = run.face.size,
            weight = run.face.weight,
            italic = run.face.italic,
            line = run.face.line,
            maxWidth = Int.MAX_VALUE,
            maxHeight = Int.MAX_VALUE,
            softWrap = false,
        ),
    )

    override fun measure(request: CollageRenderer.TextMeasureRequest): CollageRenderer.TextMeasurement {
        val layout = layout(request)
        return CollageRenderer.TextMeasurement(
            width = layout.size.width,
            height = layout.size.height,
            hasVisualOverflow = layout.hasVisualOverflow,
        )
    }

    /**
     * The two nowrap spine runs measured exactly like
     * [CollageRenderer.prepare] measures them: the label at the sealed
     * music face and the artist at the frozen 11px track face, each one
     * line inside the shared spine budgets. Null only for a blank field
     * ([dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1] requires
     * both fields, so production scenes always carry both).
     */
    data class SpineCopyLayouts(
        val title: TextLayoutResult?,
        val artist: TextLayoutResult?,
    )

    /**
     * Layout for a vertical spine music copy: two separate nowrap runs
     * (`.g6 .music-spine .music-label{white-space:nowrap}` plus the
     * `.music .track` node), reading down the band
     * (`.music-copy{writing-mode:vertical-rl}`), constrained by the same
     * budgets [CollageRenderer.spineCopyFit] gates with — never the joined
     * two-line run that always overflowed the one-line cap.
     */
    fun layoutSpine(music: CollageRenderer.SceneMusic, grammar: String): SpineCopyLayouts {
        val band = V5Decor.bandLayout(grammar, "spine", music.region.height)
        val reading = CollageRenderer.spineReadingBudget(music.region, band).coerceAtLeast(0)
        val cross = CollageRenderer.spineCrossBudget(music.region, band).coerceAtLeast(0)
        return SpineCopyLayouts(
            title = music.title.takeIf { it.isNotBlank() }?.let {
                measureSpineRun(
                    text = it,
                    family = music.family,
                    size = music.size,
                    weight = music.weight,
                    italic = music.italic,
                    line = music.line,
                    fontResourceId = music.fontResourceId,
                    reading = reading,
                    cross = cross,
                )
            },
            artist = music.artist.takeIf { it.isNotBlank() }?.let {
                measureSpineRun(
                    text = it,
                    family = CollageRenderer.SPINE_ARTIST_FAMILY,
                    size = CollageRenderer.SPINE_ARTIST_SIZE,
                    weight = CollageRenderer.SPINE_ARTIST_WEIGHT,
                    italic = CollageRenderer.SPINE_ARTIST_ITALIC,
                    line = CollageRenderer.SPINE_ARTIST_LINE,
                    fontResourceId = FontRegistry.resourceFor(
                        CollageRenderer.SPINE_ARTIST_FAMILY,
                        CollageRenderer.SPINE_ARTIST_WEIGHT,
                        CollageRenderer.SPINE_ARTIST_ITALIC,
                    ) ?: error(
                        "unbundled collage face " +
                            "${CollageRenderer.SPINE_ARTIST_FAMILY}/" +
                            "${CollageRenderer.SPINE_ARTIST_WEIGHT}/false",
                    ),
                    reading = reading,
                    cross = cross,
                )
            },
        )
    }

    private fun measureSpineRun(
        text: String,
        family: String,
        size: Int,
        weight: Int,
        italic: Boolean,
        line: Int,
        fontResourceId: Int,
        reading: Int,
        cross: Int,
    ): TextLayoutResult {
        val fontWeight = FontWeight(weight)
        val fontStyle = if (italic) FontStyle.Italic else FontStyle.Normal
        val style = TextStyle(
            fontFamily = FontFamily(Font(fontResourceId, fontWeight, fontStyle)),
            fontSize = size.sp,
            fontWeight = fontWeight,
            fontStyle = fontStyle,
            lineHeight = line.sp,
            textAlign = TextAlign.Start,
        )
        return measurer.measure(
            text = AnnotatedString(text),
            style = style,
            overflow = TextOverflow.Clip,
            softWrap = false,
            maxLines = 1,
            constraints = Constraints(maxWidth = reading, maxHeight = cross),
        )
    }

    /**
     * Layout for one authored provenance mark: the sealed face with brand
     * tracking (`tracking * size` sp; sender 0). Constraints are the long
     * side (reading direction) by the short side, matching
     * [CollageRenderer.prepare].
     */
    fun layoutProvenance(mark: CollageRenderer.SceneProvenance): TextLayoutResult {
        val weight = FontWeight(mark.weight)
        val fontStyle = if (mark.italic) FontStyle.Italic else FontStyle.Normal
        val horizontal = mark.orientation ==
            dev.hryshyn.remanence.core.model.GeneratorExpression.MarkOrientation.HORIZONTAL
        val align = when (mark.align) {
            dev.hryshyn.remanence.core.model.GeneratorExpression.MarkAlign.CENTER -> TextAlign.Center
            dev.hryshyn.remanence.core.model.GeneratorExpression.MarkAlign.RIGHT -> TextAlign.Right
            else -> TextAlign.Left
        }
        val style = TextStyle(
            fontFamily = FontFamily(
                Font(mark.fontResourceId, weight, fontStyle),
            ),
            fontSize = mark.size.sp,
            fontWeight = weight,
            fontStyle = fontStyle,
            lineHeight = mark.line.sp,
            letterSpacing = (mark.tracking * mark.size).sp,
            textAlign = align,
        )
        return measurer.measure(
            text = AnnotatedString(mark.text),
            style = style,
            overflow = TextOverflow.Clip,
            softWrap = false,
            maxLines = 1,
            constraints = Constraints(
                maxWidth = if (mark.setting != null) Constraints.Infinity else if (horizontal) mark.region.width else mark.region.height,
                maxHeight = if (mark.setting != null) Constraints.Infinity else if (horizontal) mark.region.height else mark.region.width,
            ),
        )
    }
}

/** Canvas-scale measurer shared by prepare and paint (density 1, canvas units). */
@Composable
fun rememberCollageTextMeasurer(): CollageTextMeasurer {
    val fontFamilyResolver = LocalFontFamilyResolver.current
    val layoutDirection = LocalLayoutDirection.current
    return remember(fontFamilyResolver, layoutDirection) {
        CollageTextMeasurer(TextMeasurer(fontFamilyResolver, Density(1f, 1f), layoutDirection, 8))
    }
}

/**
 * Paints an already-[CollageRenderer.Scene]-Ready collage with caller-owned
 * in-memory decoded images, on the fixed reference canvas uniformly scaled and
 * centered in [Modifier]'s bounds.
 *
 * Fail-closed: missing/mismatched image ids, a non-positive transform, or a
 * text layout that does not fit its sealed region draw **no** content at all —
 * never a partial sheet, shrink, reflow, or dropped line. Draw order is
 * [CollagePainter.LAYER_ORDER]: paper, decor (provisional kind-to-role
 * fills), photos (sealed source/destination rects with aperture clips:
 * round is a 12%-radius rounded rect per `crop.js` `maskPoint`, ellipse is
 * the inscribed ellipse), note clipped to its region, then music
 * background + title/artist (or the verified cover, or the v4 cover + text
 * composition), closed by the authored provenance marks with exact
 * vertical rotation and alignment.
 *
 * The composition exposes [contentDescription] and [Role.Image]. A supplied
 * music action adds one button covering the sealed music region; paint layers
 * remain decorative.
 */
@Composable
fun CollageCanvas(
    scene: CollageRenderer.Scene,
    images: Map<String, ImageBitmap>,
    contentDescription: String,
    modifier: Modifier = Modifier,
    textMeasurer: CollageTextMeasurer = rememberCollageTextMeasurer(),
    /**
     * Verified thumbnail cover bitmap, or null. When the scene carries a
     * [CollageRenderer.SceneArtwork] this must be present; the canvas draws
     * nothing otherwise (fail-closed, never a placeholder).
     */
    artwork: ImageBitmap? = null,
    onMusicClick: (() -> Unit)? = null,
    musicActionLabel: String? = null,
    onPhotoClick: ((String) -> Unit)? = null,
    photoActionLabel: String? = null,
) {
    val imageSizes = remember(images) {
        images.mapValues { CollageRenderer.SourcePhoto(it.value.width, it.value.height) }
    }
    val drawOps = remember(scene, imageSizes) { CollagePainter.drawList(scene, imageSizes) }
    val note = scene.note
    val music = scene.music
    val noteLayout = note?.let { remember(it, textMeasurer) { textMeasurer.layout(it.toMeasureRequest()) } }
    val musicLayout = music?.takeIf { !it.vertical && it.band == null }?.let {
        remember(it, textMeasurer) { textMeasurer.layout(it.toMeasureRequest()) }
    }
    val spineLayouts = music?.takeIf { it.vertical && it.band == null }?.let {
        remember(it, textMeasurer) { textMeasurer.layoutSpine(it, scene.grammarId) }
    }
    val bandLayouts = music?.band?.let { band ->
        remember(band, textMeasurer) { band.runs.map { textMeasurer.layoutRun(it) } }
    }
    val provenanceLayouts = remember(scene.provenance, textMeasurer) {
        scene.provenance.map { textMeasurer.layoutProvenance(it) }
    }

    val drawable = drawOps != null && fitsScene(scene, noteLayout, musicLayout, spineLayouts, provenanceLayouts, artwork)

    Box(
        modifier = modifier
            .fillMaxSize()
            .testTag("collage_canvas")
            .semantics(mergeDescendants = onMusicClick == null && onPhotoClick == null) {
                this.contentDescription = contentDescription
                role = Role.Image
            },
    ) {
        if (drawable) {
            val renderOps = drawOps
            Canvas(
                modifier = Modifier
                    .fillMaxSize()
                    .testTag("collage_canvas_content"),
            ) {
                paintCollageScene(scene, images, renderOps, artwork, noteLayout, musicLayout, spineLayouts, bandLayouts, provenanceLayouts)
            }
            val region = scene.music?.region ?: scene.artwork?.region
            val cue = renderOps.filterIsInstance<CollagePainter.Op.MusicPlay>().firstOrNull()?.region
            if (region != null || onPhotoClick != null) BoxWithConstraints(Modifier.fillMaxSize()) {
                val scale = min(maxWidth.value / scene.canvasWidth, maxHeight.value / scene.canvasHeight)
                val dx = (maxWidth.value - scene.canvasWidth * scale) / 2f
                val dy = (maxHeight.value - scene.canvasHeight * scale) / 2f
                if (onPhotoClick != null) scene.photos.forEachIndexed { index, photo ->
                    val rect = photo.destination
                    Box(Modifier
                        .absoluteOffset((dx + rect.x * scale).dp, (dy + rect.y * scale).dp)
                        .size((rect.width * scale).dp, (rect.height * scale).dp)
                        .photoDress(photo)
                        .clickable(role = Role.Button, onClickLabel = photoActionLabel,
                            onClick = { onPhotoClick(photo.contentId) })
                        .semantics { photoActionLabel?.let { this.contentDescription = it } }
                        .testTag("capsule_photo_region_$index"))
                }
                if (cue != null) Box(Modifier
                    .absoluteOffset((dx + cue.x * scale).dp, (dy + cue.y * scale).dp)
                    .size((cue.width * scale).dp, (cue.height * scale).dp)
                    .testTag("collage_music_play_cue"))
                if (onMusicClick != null && region != null) Box(Modifier
                    .absoluteOffset((dx + region.x * scale).dp, (dy + region.y * scale).dp)
                    .size((region.width * scale).dp, (region.height * scale).dp)
                    .bandDress(scene)
                    .clickable(role = Role.Button, onClickLabel = musicActionLabel, onClick = onMusicClick)
                    .semantics { musicActionLabel?.let { this.contentDescription = it } }
                    .testTag("capsule_music_region"))
            }
        }
    }
}

/**
 * The [CollageCanvas] paint pass on any [DrawScope]: the scene uniformly
 * scaled and centred in [DrawScope.size]. Shared by the on-screen canvas and
 * [renderCollageBitmap], so an off-screen render is the same pixels.
 */
internal fun DrawScope.paintCollageScene(
    scene: CollageRenderer.Scene,
    images: Map<String, ImageBitmap>,
    renderOps: List<CollagePainter.Op>,
    artwork: ImageBitmap?,
    noteLayout: TextLayoutResult?,
    musicLayout: TextLayoutResult?,
    spineLayouts: CollageTextMeasurer.SpineCopyLayouts?,
    bandLayouts: List<TextLayoutResult>?,
    provenanceLayouts: List<TextLayoutResult>,
    clearPhoto: String? = null,
) {
    val transform = CollagePainter.transform(
        viewportWidth = size.width,
        viewportHeight = size.height,
        canvasWidth = scene.canvasWidth,
        canvasHeight = scene.canvasHeight,
    ) ?: return
    withTransform({
        translate(transform.dx, transform.dy)
        scale(transform.scale, transform.scale, pivot = Offset.Zero)
    }) {
        val paintAll: DrawScope.() -> Unit = {
            renderOps.forEach { op ->
                if (op is CollagePainter.Op.Photo && op.contentId == clearPhoto) {
                    rotate(op.rotationDeg.toFloat(), op.destination.centre()) {
                        drawPath(photoFramePath(scene.grammarId, op.destination, op.shape, op.clip), Color.Black, blendMode = BlendMode.DstOut)
                    }
                } else inBand(scene, op) {
                    paintOp(op, scene, images, artwork, noteLayout, musicLayout, spineLayouts, bandLayouts, provenanceLayouts)
                }
            }
        }
        // Pack 5's planes and shadows run past the card's edge.
        if (scene.art == null) paintAll() else clipRect(0f, 0f, scene.canvasWidth.toFloat(), scene.canvasHeight.toFloat()) { paintAll() }
    }
}

/** Pack 5 turns the whole band and may round it; [paint] runs inside that turn. */
private fun DrawScope.inBand(scene: CollageRenderer.Scene, op: CollagePainter.Op, paint: DrawScope.() -> Unit) {
    val turn = scene.art?.turns?.music?.toFloat() ?: 0f
    val region = scene.music?.region
    val music = op is CollagePainter.Op.MusicBackground || op is CollagePainter.Op.MusicArtwork ||
        op is CollagePainter.Op.MusicText || op is CollagePainter.Op.MusicPlay
    if (turn == 0f || region == null || !music) paint() else rotate(turn, region.centre()) { paint() }
}

private fun DrawScope.paintOp(
    op: CollagePainter.Op,
    scene: CollageRenderer.Scene,
    images: Map<String, ImageBitmap>,
    artwork: ImageBitmap?,
    noteLayout: TextLayoutResult?,
    musicLayout: TextLayoutResult?,
    spineLayouts: CollageTextMeasurer.SpineCopyLayouts?,
    bandLayouts: List<TextLayoutResult>?,
    provenanceLayouts: List<TextLayoutResult>,
) {
    when (op) {
        is CollagePainter.Op.Paper -> drawRect(
            color = Color(op.color),
            topLeft = Offset(op.rect.x.toFloat(), op.rect.y.toFloat()),
            size = Size(op.rect.width.toFloat(), op.rect.height.toFloat()),
        )

        is CollagePainter.Op.Decor -> {
            val decor = scene.decor[op.index]
            // NOTE: `decor.shadow` (exact 2/4/8px
            // `#151f2330` print-plane shadow) is carried
            // on the op but not painted here: the public
            // Compose `Canvas` in this BOM has no shadow
            // API (`nativeCanvas` is absent), and
            // framework shadow layers are ignored on
            // hardware canvases. Fill + edge border below
            // are exact.
            drawRect(
                color = Color(decor.background),
                topLeft = Offset(decor.region.x.toFloat(), decor.region.y.toFloat()),
                size = Size(decor.region.width.toFloat(), decor.region.height.toFloat()),
            )
            if (decor.border != null) {
                drawRect(
                    color = Color(decor.border),
                    topLeft = Offset(decor.region.x.toFloat(), decor.region.y.toFloat()),
                    size = Size(decor.region.width.toFloat(), decor.region.height.toFloat()),
                    style = Stroke(width = decor.borderWidth.toFloat()),
                )
            }
        }

        is CollagePainter.Op.Photo -> {
            val image = images.getValue(op.contentId)
            val dst = op.destination
            if (op.clip != null || op.rotationDeg != 0.0 || op.mono) paintDressedPhoto(scene.grammarId, op, image) else when (op.shape) {
                dev.hryshyn.remanence.core.model.GeneratorExpression.PhotoShape.RECT ->
                    drawImage(
                        image = image,
                        srcOffset = IntOffset(op.source.x, op.source.y),
                        srcSize = IntSize(op.source.width, op.source.height),
                        dstOffset = IntOffset(dst.x, dst.y),
                        dstSize = IntSize(dst.width, dst.height),
                        filterQuality = FilterQuality.High,
                    )
                dev.hryshyn.remanence.core.model.GeneratorExpression.PhotoShape.ROUND -> {
                    // g11 interlock uses the asymmetric
                    // 4/26/4/4 radii; every other grammar
                    // uses 12% per axis (== the frozen
                    // safety mask, so clip and crop agree).
                    val radii = V5Decor.roundRadiiPx(scene.grammarId, dst.width, dst.height)
                    val path = Path().apply {
                        addRoundRect(
                            RoundRect(
                                left = dst.x.toFloat(),
                                top = dst.y.toFloat(),
                                right = (dst.x + dst.width).toFloat(),
                                bottom = (dst.y + dst.height).toFloat(),
                                topLeftCornerRadius = CornerRadius(radii[0], radii[1]),
                                topRightCornerRadius = CornerRadius(radii[2], radii[3]),
                                bottomRightCornerRadius = CornerRadius(radii[4], radii[5]),
                                bottomLeftCornerRadius = CornerRadius(radii[6], radii[7]),
                            ),
                        )
                    }
                    clipPath(path) {
                        drawImage(
                            image = image,
                            srcOffset = IntOffset(op.source.x, op.source.y),
                            srcSize = IntSize(op.source.width, op.source.height),
                            dstOffset = IntOffset(dst.x, dst.y),
                            dstSize = IntSize(dst.width, dst.height),
                            filterQuality = FilterQuality.High,
                        )
                    }
                }
                dev.hryshyn.remanence.core.model.GeneratorExpression.PhotoShape.ELLIPSE -> {
                    val path = Path().apply {
                        addOval(
                            Rect(
                                left = dst.x.toFloat(),
                                top = dst.y.toFloat(),
                                right = (dst.x + dst.width).toFloat(),
                                bottom = (dst.y + dst.height).toFloat(),
                            ),
                        )
                    }
                    clipPath(path) {
                        drawImage(
                            image = image,
                            srcOffset = IntOffset(op.source.x, op.source.y),
                            srcSize = IntSize(op.source.width, op.source.height),
                            dstOffset = IntOffset(dst.x, dst.y),
                            dstSize = IntSize(dst.width, dst.height),
                            filterQuality = FilterQuality.High,
                        )
                    }
                }
            }
        }

        is CollagePainter.Op.Art -> scene.art?.let { art -> (if (op.over) art.over else art.under).forEach { paintArt(scene, art, it) } }

        is CollagePainter.Op.Note -> {
            val layout = noteLayout ?: return
            val setting = scene.note?.setting
            if (setting != null) {
                rotate(setting.turn.toFloat(), op.region.centre()) {
                    drawText(
                        textLayoutResult = layout,
                        color = Color(op.color),
                        topLeft = noteOrigin(op.region, setting, scene.note.line, layout),
                    )
                }
            } else clipRect(
                left = op.region.x.toFloat(),
                top = op.region.y.toFloat(),
                right = (op.region.x + op.region.width).toFloat(),
                bottom = (op.region.y + op.region.height).toFloat(),
            ) {
                drawText(
                    textLayoutResult = layout,
                    color = Color(op.color),
                    topLeft = Offset(op.region.x.toFloat(), op.region.y.toFloat()),
                )
            }
        }

        is CollagePainter.Op.MusicBackground -> if (op.transparent) {
            drawLine(
                color = Color(op.ink),
                start = Offset(op.region.x.toFloat(), op.region.y.toFloat()),
                end = Offset(
                    (op.region.x + op.region.width).toFloat(),
                    op.region.y.toFloat(),
                ),
                strokeWidth = 1f,
            )
        } else if (scene.art != null && scene.art.bandRadius > 0) {
            drawRoundRect(
                color = Color(op.color),
                topLeft = Offset(op.region.x.toFloat(), op.region.y.toFloat()),
                size = Size(op.region.width.toFloat(), op.region.height.toFloat()),
                cornerRadius = CornerRadius(scene.art.bandRadius.toFloat()),
            )
        } else {
            drawRect(
                color = Color(op.color),
                topLeft = Offset(op.region.x.toFloat(), op.region.y.toFloat()),
                size = Size(op.region.width.toFloat(), op.region.height.toFloat()),
            )
        }

        is CollagePainter.Op.MusicText -> {
            val track = scene.music
            val songBand = track?.band
            if (songBand != null) {
                val ink = Color(op.color)
                songBand.divider?.let {
                    drawRect(ink, Offset(it.x.toFloat(), it.y.toFloat()), Size(it.width.toFloat(), it.height.toFloat()))
                }
                songBand.runs.zip(bandLayouts.orEmpty()).forEach { (run, layout) ->
                    if (run.vertical) {
                        // Reads bottom to top: the line box spans x .. x + line, the run ends at y.
                        withTransform({
                            translate(run.x.toFloat(), run.y.toFloat())
                            rotate(-90f, pivot = Offset.Zero)
                        }) {
                            drawText(
                                textLayoutResult = layout,
                                color = Color(op.color),
                                topLeft = Offset.Zero,
                            )
                        }
                    } else {
                        drawText(
                            textLayoutResult = layout,
                            color = Color(op.color),
                            topLeft = Offset(run.x.toFloat(), run.y.toFloat()),
                        )
                    }
                }
                // A voice note: one bar per peak with fully rounded ends, the microphone beside the length.
                songBand.bars.forEach { bar ->
                    drawRoundRect(
                        ink,
                        Offset(bar.x.toFloat(), bar.y.toFloat()),
                        Size(bar.width.toFloat(), bar.height.toFloat()),
                        androidx.compose.ui.geometry.CornerRadius(min(bar.width, bar.height) / 2f),
                    )
                }
                songBand.mic?.let { box ->
                    // The app's microphone (24-unit grid) at the box's size.
                    val unit = box.width / 24f
                    fun at(x: Float, y: Float) = Offset(box.x + x * unit, box.y + y * unit)
                    val stroke = androidx.compose.ui.graphics.drawscope.Stroke(
                        width = maxOf(1f, 2.2f * unit),
                        cap = androidx.compose.ui.graphics.StrokeCap.Round,
                    )
                    drawRoundRect(
                        ink,
                        at(9f, 3f),
                        Size(6f * unit, 11f * unit),
                        androidx.compose.ui.geometry.CornerRadius(3f * unit),
                        style = stroke,
                    )
                    drawArc(ink, 0f, 180f, false, at(5f, 4f), Size(14f * unit, 14f * unit), style = stroke)
                    drawLine(ink, at(12f, 18f), at(12f, 21f), strokeWidth = stroke.width, cap = stroke.cap)
                }
                val play = songBand.play
                val center = Offset(play.x + play.width / 2f, play.y + play.height / 2f)
                val radius = min(play.width, play.height) / 2f
                fun triangle(size: Float, color: Color) = drawPath(
                    Path().apply {
                        moveTo(center.x - size * .36f, center.y - size * .5f)
                        lineTo(center.x + size * .5f, center.y)
                        lineTo(center.x - size * .36f, center.y + size * .5f)
                        close()
                    },
                    color,
                )
                when (songBand.playStyle) {
                    SongBand.PlayStyle.GLYPH -> triangle(min(play.width, play.height).toFloat(), ink)
                    SongBand.PlayStyle.RING -> {
                        drawCircle(ink, radius - 1f, center, style = androidx.compose.ui.graphics.drawscope.Stroke(width = 2f))
                        triangle(radius * .7f, ink)
                    }
                    SongBand.PlayStyle.CIRCLE -> {
                        drawCircle(ink, radius, center)
                        triangle(radius * .7f, Color(track.background))
                    }
                }
                return
            }
            if (track?.vertical == true) {
                // Spine copy reads vertically
                // (`.g6 .music-spine .music-copy{
                // writing-mode:vertical-rl}`): each
                // nowrap run gets its own +90° pass at
                // the shared [CollageRenderer.spineCopyPlacements]
                // anchors (title, 6px copy gap, artist),
                // so prepare, the canvas fit gate, and
                // these pixels use one geometry.
                val runs = spineLayouts ?: return
                val title = runs.title
                val artist = runs.artist
                if (title == null && artist == null) return
                val band = V5Decor.bandLayout(
                    scene.grammarId,
                    track.mode,
                    track.region.height,
                )
                val place = CollageRenderer.spineCopyPlacements(
                    region = track.region,
                    band = band,
                    titleAdvance = title?.size?.width ?: 0,
                    titleLineBox = title?.size?.height ?: 0,
                    artistLineBox = artist?.size?.height ?: 0,
                )
                for ((run, at) in listOfNotNull(
                    title?.let { it to place.title },
                    artist?.let { it to place.artist },
                )) {
                    val layout = run
                    withTransform({
                        translate(at.right.toFloat(), at.top.toFloat())
                        rotate(90f, pivot = Offset.Zero)
                    }) {
                        drawText(
                            textLayoutResult = layout,
                            color = Color(op.color),
                            topLeft = Offset.Zero,
                        )
                    }
                }
                return
            }
            val layout = musicLayout ?: return
            val text = scene.music?.copyRegion ?: op.region
            clipRect(
                left = text.x.toFloat(),
                top = text.y.toFloat(),
                right = (text.x + text.width).toFloat(),
                bottom = (text.y + text.height).toFloat(),
            ) {
                drawText(
                    textLayoutResult = layout,
                    color = Color(op.color),
                    topLeft = Offset(text.x.toFloat(), text.y.toFloat()),
                )
            }
        }

        is CollagePainter.Op.MusicArtwork -> {
            val coverRegion = op.region
            val track = scene.music
            if (track == null) {
                drawRect(
                    color = Color(op.background),
                    topLeft = Offset(coverRegion.x.toFloat(), coverRegion.y.toFloat()),
                    size = Size(coverRegion.width.toFloat(), coverRegion.height.toFloat()),
                )
                val image = artwork ?: return
                val scale = min(
                    coverRegion.width.toFloat() / image.width,
                    coverRegion.height.toFloat() / image.height,
                )
                val width = (image.width * scale).roundToInt()
                val height = (image.height * scale).roundToInt()
                if (width < 1 || height < 1) return
                drawImage(
                    image = image,
                    srcOffset = IntOffset.Zero,
                    srcSize = IntSize(image.width, image.height),
                    dstOffset = IntOffset(
                        coverRegion.x + (coverRegion.width - width) / 2,
                        coverRegion.y + (coverRegion.height - height) / 2,
                    ),
                    dstSize = IntSize(width, height),
                    filterQuality = FilterQuality.High,
                )
            } else if (track.band != null) {
                val image = artwork ?: return
                val box = track.band.cover ?: return
                val scale = maxOf(box.width.toFloat() / image.width, box.height.toFloat() / image.height)
                val srcW = (box.width / scale).roundToInt().coerceAtMost(image.width)
                val srcH = (box.height / scale).roundToInt().coerceAtMost(image.height)
                if (srcW < 1 || srcH < 1) return
                val drawCover: DrawScope.() -> Unit = {
                    drawImage(
                        image = image,
                        srcOffset = IntOffset((image.width - srcW) / 2, (image.height - srcH) / 2),
                        srcSize = IntSize(srcW, srcH),
                        dstOffset = IntOffset(box.x, box.y),
                        dstSize = IntSize(box.width, box.height),
                        filterQuality = FilterQuality.High,
                    )
                }
                val radius = scene.art?.bandRadius?.toFloat() ?: 0f
                if (radius == 0f) drawCover() else clipPath(
                    Path().apply { addRoundRect(RoundRect(track.region.bounds(), CornerRadius(radius))) },
                ) { drawCover() }
            } else {
                val image = artwork ?: return
                val placement = V5Decor.placeCover(
                    coverRegion.x, coverRegion.y,
                    coverRegion.width, coverRegion.height,
                    scene.grammarId, track.mode,
                ) ?: return
                val box = placement.cover
                if (placement.fit == V5Decor.CoverFit.COVER) {
                    val scale = maxOf(
                        box.width.toFloat() / image.width,
                        box.height.toFloat() / image.height,
                    )
                    val srcW = (box.width / scale).roundToInt().coerceAtMost(image.width)
                    val srcH = (box.height / scale).roundToInt().coerceAtMost(image.height)
                    if (srcW < 1 || srcH < 1) return
                    drawImage(
                        image = image,
                        srcOffset = IntOffset(
                            (image.width - srcW) / 2,
                            (image.height - srcH) / 2,
                        ),
                        srcSize = IntSize(srcW, srcH),
                        dstOffset = IntOffset(box.x, box.y),
                        dstSize = IntSize(box.width, box.height),
                        filterQuality = FilterQuality.High,
                    )
                } else {
                    val scale = min(
                        box.width.toFloat() / image.width,
                        box.height.toFloat() / image.height,
                    )
                    val width = (image.width * scale).roundToInt()
                    val height = (image.height * scale).roundToInt()
                    if (width < 1 || height < 1) return
                    drawImage(
                        image = image,
                        srcOffset = IntOffset.Zero,
                        srcSize = IntSize(image.width, image.height),
                        dstOffset = IntOffset(
                            box.x + (box.width - width) / 2,
                            box.y + (box.height - height) / 2,
                        ),
                        dstSize = IntSize(width, height),
                        filterQuality = FilterQuality.High,
                    )
                }
            }
        }

        is CollagePainter.Op.MusicPlay -> {
            val bounds = op.region
            val center = Offset(bounds.x + bounds.width / 2f, bounds.y + bounds.height / 2f)
            val radius = min(bounds.width, bounds.height) / 2f
            op.background?.let { drawCircle(Color(it), radius, center) }
            val triangle = Path().apply {
                moveTo(center.x - radius * .25f, center.y - radius * .43f)
                lineTo(center.x + radius * .47f, center.y)
                lineTo(center.x - radius * .25f, center.y + radius * .43f)
                close()
            }
            drawPath(triangle, Color(op.foreground))
        }

        is CollagePainter.Op.Provenance -> {
            val mark = scene.provenance[op.index]
            val layout = provenanceLayouts[op.index]
            // Pack 5 centres a mark on its capitals; the frozen marks start at their box's top.
            val top = mark.setting?.let { it.baseline.toFloat() - layout.firstBaseline } ?: 0f
            // Exact port of `grammars.js` render:
            // vertical-up lays (h × w) switched, origin
            // translated down by h, rotated -90°;
            // vertical-down lays switched, origin
            // translated right by w, rotated +90°.
            when (mark.orientation) {
                dev.hryshyn.remanence.core.model.GeneratorExpression.MarkOrientation.HORIZONTAL ->
                    if (mark.setting != null) rotate(mark.setting.turn.toFloat(), mark.region.centre()) {
                        drawText(
                            textLayoutResult = layout,
                            color = Color(mark.color),
                            topLeft = Offset(mark.region.x + markLead(mark, layout.size.width), mark.region.y + top),
                        )
                    } else clipRect(
                        left = mark.region.x.toFloat(),
                        top = mark.region.y.toFloat(),
                        right = (mark.region.x + mark.region.width).toFloat(),
                        bottom = (mark.region.y + mark.region.height).toFloat(),
                    ) {
                        drawText(
                            textLayoutResult = layout,
                            color = Color(mark.color),
                            topLeft = Offset(
                                mark.region.x + markLead(mark, layout.size.width),
                                mark.region.y.toFloat(),
                            ),
                        )
                    }
                dev.hryshyn.remanence.core.model.GeneratorExpression.MarkOrientation.VERTICAL_UP ->
                    withTransform({
                        translate(
                            mark.region.x.toFloat(),
                            (mark.region.y + mark.region.height).toFloat(),
                        )
                        rotate(-90f, pivot = Offset.Zero)
                    }) {
                        drawText(
                            textLayoutResult = layout,
                            color = Color(mark.color),
                            topLeft = Offset(markLead(mark, layout.size.width), top),
                        )
                    }
                dev.hryshyn.remanence.core.model.GeneratorExpression.MarkOrientation.VERTICAL_DOWN ->
                    withTransform({
                        translate(
                            (mark.region.x + mark.region.width).toFloat(),
                            mark.region.y.toFloat(),
                        )
                        rotate(90f, pivot = Offset.Zero)
                    }) {
                        drawText(
                            textLayoutResult = layout,
                            color = Color(mark.color),
                            topLeft = Offset(markLead(mark, layout.size.width), top),
                        )
                    }
            }
        }
    }
}

private fun CollageRenderer.RectI.centre() = Offset(x + width / 2f, y + height / 2f)

private fun CollageRenderer.RectI.bounds() = Rect(x.toFloat(), y.toFloat(), (x + width).toFloat(), (y + height).toFloat())

/** Where a set note's layout goes: its rows aligned in the region and stood on their capitals. */
internal fun noteOrigin(region: CollageRenderer.RectI, setting: CardArt.NoteSetting, line: Int, layout: TextLayoutResult): Offset = Offset(
    region.x + (region.width - layout.size.width) * CardArt.share(setting.align),
    region.y + CardArt.noteBaseline(setting.stand, region.height.toDouble(), setting.cap, line.toDouble(), layout.lineCount).toFloat() -
        layout.firstBaseline,
)

/** A flat `[x0, y0, …]` outline as a path; [region] scales a normalized one. */
internal fun polygonPath(points: List<Double>, region: Rect = Rect(0f, 0f, 1f, 1f)): Path = Path().apply {
    for (i in points.indices step 2) {
        val x = region.left + points[i].toFloat() * region.width
        val y = region.top + points[i + 1].toFloat() * region.height
        if (i == 0) moveTo(x, y) else lineTo(x, y)
    }
    close()
}

private fun roundPhotoPath(grammar: String, dst: CollageRenderer.RectI): Path {
    val radii = V5Decor.roundRadiiPx(grammar, dst.width, dst.height)
    return Path().apply {
        addRoundRect(
            RoundRect(
                rect = dst.bounds(),
                topLeft = CornerRadius(radii[0], radii[1]),
                topRight = CornerRadius(radii[2], radii[3]),
                bottomRight = CornerRadius(radii[4], radii[5]),
                bottomLeft = CornerRadius(radii[6], radii[7]),
            ),
        )
    }
}

/** The outline a photo is seen through, before its turn: its polygon, its rounded or oval shape, or the whole frame. */
internal fun photoFramePath(
    grammar: String, frame: CollageRenderer.RectI,
    shape: dev.hryshyn.remanence.core.model.GeneratorExpression.PhotoShape, clip: List<Double>?,
): Path = when {
    clip != null -> polygonPath(clip, frame.bounds())
    shape == dev.hryshyn.remanence.core.model.GeneratorExpression.PhotoShape.ROUND -> roundPhotoPath(grammar, frame)
    shape == dev.hryshyn.remanence.core.model.GeneratorExpression.PhotoShape.ELLIPSE -> Path().apply { addOval(frame.bounds()) }
    else -> Path().apply { addRect(frame.bounds()) }
}

/** Black and white, a touch brighter: the site's `monochrome` weights. */
internal val MONO_FILTER = ColorFilter.colorMatrix(
    ColorMatrix(
        FloatArray(20) { i ->
            when {
                i == 18 -> 1f
                i >= 15 -> 0f
                else -> when (i % 5) {
                    0 -> .324f
                    1 -> .637f
                    2 -> .119f
                    else -> 0f
                }
            }
        },
    ),
)

/**
 * A photo cut to a polygon, turned, or in black and white. The outline is
 * filled with the photo rather than clipped, so slanted edges are smooth on
 * a bitmap too.
 */
private fun DrawScope.paintDressedPhoto(grammar: String, op: CollagePainter.Op.Photo, image: ImageBitmap) {
    val dst = op.destination
    val path = photoFramePath(grammar, dst, op.shape, op.clip)
    val photo = ImageShader(image).apply {
        val scaleX = dst.width.toFloat() / op.source.width
        val scaleY = dst.height.toFloat() / op.source.height
        setLocalMatrix(
            android.graphics.Matrix().apply {
                setScale(scaleX, scaleY)
                postTranslate(dst.x - op.source.x * scaleX, dst.y - op.source.y * scaleY)
            },
        )
    }
    rotate(op.rotationDeg.toFloat(), dst.centre()) {
        drawPath(path, ShaderBrush(photo), colorFilter = if (op.mono) MONO_FILTER else null)
    }
}

/** One shape of pack 5's drawing; the site's `paintArt`. */
private fun DrawScope.paintArt(scene: CollageRenderer.Scene, art: CardArt.SceneArt, shape: CardArt.Shape) {
    fun ink(ink: CardArt.Ink) = Color(art.inks.getValue(ink))
    when (shape) {
        is CardArt.Shape.Polygon -> drawPath(polygonPath(shape.points), ink(shape.fill), alpha = shape.alpha.toFloat())
        is CardArt.Shape.Slab -> {
            val (x, y, width, height) = shape.box.map { it.toFloat() }
            rotate(shape.turn.toFloat(), Offset(shape.pivot[0].toFloat(), shape.pivot[1].toFloat())) {
                drawRoundRect(ink(shape.fill), Offset(x, y), Size(width, height), CornerRadius(shape.radius.toFloat()), alpha = shape.alpha.toFloat())
            }
        }
        is CardArt.Shape.Fold -> {
            val ys = shape.points.filterIndexed { i, _ -> i % 2 == 1 }
            drawPath(
                polygonPath(shape.points),
                Brush.verticalGradient(*(if (shape.lit) LIT_FOLD else DARK_FOLD), startY = ys.min().toFloat(), endY = ys.max().toFloat()),
            )
        }
        is CardArt.Shape.Glow -> withTransform({
            translate(GLOW_X, GLOW_Y)
            scale(GLOW_RX, GLOW_RY, pivot = Offset.Zero)
        }) {
            drawRect(
                Brush.radialGradient(listOf(ink(shape.fill), ink(shape.fill).copy(alpha = 0f)), center = Offset.Zero, radius = 1f),
                topLeft = Offset(-GLOW_X / GLOW_RX, -GLOW_Y / GLOW_RY),
                size = Size(scene.canvasWidth / GLOW_RX, scene.canvasHeight / GLOW_RY),
            )
        }
    }
}

/** The light table's glow: an ellipse 78% of the card each way about 50%, 36%. */
private const val GLOW_X = 180f
private const val GLOW_Y = 230.4f
private const val GLOW_RX = 280.8f
private const val GLOW_RY = 499.2f

/** The clear stop is given in both colours, as on the site. */
private val LIT_FOLD = arrayOf(
    0f to Color.White.copy(alpha = .12f), .5f to Color.White.copy(alpha = 0f), .5f to Color.Black.copy(alpha = 0f), 1f to Color.Black.copy(alpha = .42f),
)
private val DARK_FOLD = arrayOf(
    0f to Color.Black.copy(alpha = .5f), .45f to Color.Black.copy(alpha = .12f), .8f to Color.Black.copy(alpha = 0f),
    .8f to Color.White.copy(alpha = 0f), 1f to Color.White.copy(alpha = .08f),
)

/** A pack-5 photo's outline and turn, for what lies over the canvas: tap targets and the film. */
internal fun Modifier.photoDress(photo: CollageRenderer.ScenePhoto): Modifier {
    if (photo.clip == null && photo.rotationDeg == 0.0) return this
    return graphicsLayer {
        rotationZ = photo.rotationDeg.toFloat()
        photo.clip?.let { outline ->
            shape = GenericShape { size, _ -> addPath(polygonPath(outline, Rect(Offset.Zero, size))) }
            clip = true
        }
    }
}

/** A pack-5 band's turn and corners, for what lies over it. */
internal fun Modifier.bandDress(scene: CollageRenderer.Scene): Modifier {
    val art = scene.art ?: return this
    val width = scene.music?.region?.width ?: return this
    return graphicsLayer {
        rotationZ = art.turns.music.toFloat()
        if (art.bandRadius > 0) {
            shape = RoundedCornerShape((art.bandRadius * size.width / width).toFloat())
            clip = true
        }
    }
}

/** The canvas fit gate: every text layout fits its sealed region and a sealed cover is present. */
private fun fitsScene(
    scene: CollageRenderer.Scene,
    noteLayout: TextLayoutResult?,
    musicLayout: TextLayoutResult?,
    spineLayouts: CollageTextMeasurer.SpineCopyLayouts?,
    provenanceLayouts: List<TextLayoutResult>,
    artwork: ImageBitmap?,
): Boolean {
    val note = scene.note
    val music = scene.music
    val musicFits = when {
        music == null -> true
        // Prepare already placed every run; long titles were cut to fit.
        music.band != null -> true
        music.vertical -> spineLayouts?.let { fitsSpine(music, scene.grammarId, it) } == true
        else -> musicLayout?.fitsRegion(music.copyRegion) == true
    }
    return (note == null || noteLayout?.fitsNote(note) == true) &&
        musicFits &&
        (scene.artwork == null || artwork != null) &&
        scene.provenance.zip(provenanceLayouts).all { (mark, layout) -> layout.fitsProvenance(mark) }
}

/**
 * Off-screen render of a Ready [scene] into a [widthPx] x [heightPx] bitmap,
 * through the same paint pass and the same fail-closed fit gate as
 * [CollageCanvas] (scene scaled uniformly and centred, transparent outside).
 * Null when the canvas would draw nothing.
 */
fun renderCollageBitmap(
    scene: CollageRenderer.Scene,
    images: Map<String, ImageBitmap>,
    textMeasurer: CollageTextMeasurer,
    widthPx: Int,
    heightPx: Int,
    artwork: ImageBitmap? = null,
    /** This photo's frame is left clear, in its exact turned and cut shape; whatever the card draws over it stays. */
    clearPhoto: String? = null,
): ImageBitmap? {
    if (widthPx < 1 || heightPx < 1) return null
    val sizes = images.mapValues { CollageRenderer.SourcePhoto(it.value.width, it.value.height) }
    val ops = CollagePainter.drawList(scene, sizes) ?: return null
    val music = scene.music
    val noteLayout = scene.note?.let { textMeasurer.layout(it.toMeasureRequest()) }
    val musicLayout = music?.takeIf { !it.vertical && it.band == null }?.let { textMeasurer.layout(it.toMeasureRequest()) }
    val spineLayouts = music?.takeIf { it.vertical && it.band == null }?.let { textMeasurer.layoutSpine(it, scene.grammarId) }
    val bandLayouts = music?.band?.let { band -> band.runs.map { textMeasurer.layoutRun(it) } }
    val provenanceLayouts = scene.provenance.map { textMeasurer.layoutProvenance(it) }
    if (!fitsScene(scene, noteLayout, musicLayout, spineLayouts, provenanceLayouts, artwork)) return null
    val bitmap = ImageBitmap(widthPx, heightPx)
    CanvasDrawScope().draw(Density(1f), LayoutDirection.Ltr, androidx.compose.ui.graphics.Canvas(bitmap),
        Size(widthPx.toFloat(), heightPx.toFloat())) {
        paintCollageScene(scene, images, ops, artwork, noteLayout, musicLayout, spineLayouts, bandLayouts, provenanceLayouts, clearPhoto)
    }
    return bitmap
}

private fun TextLayoutResult.fitsNote(note: CollageRenderer.SceneText): Boolean =
    if (note.setting == null) fitsRegion(note.region) else CollageRenderer.settingFits(asMeasurement(), note.region, note.size, note.line)

private fun TextLayoutResult.fitsRegion(region: CollageRenderer.RectI): Boolean =
    !hasVisualOverflow && size.width in 1..region.width && size.height in 1..region.height

/**
 * Where an unwrapped mark starts along its reading direction: its layout is
 * only as wide as its text, so `textAlign` alone moves nothing and the sealed
 * alignment places the layout in the box instead.
 */
internal fun markLead(mark: CollageRenderer.SceneProvenance, textWidth: Int): Float {
    val horizontal = mark.orientation ==
        dev.hryshyn.remanence.core.model.GeneratorExpression.MarkOrientation.HORIZONTAL
    val free = ((if (horizontal) mark.region.width else mark.region.height) - textWidth).coerceAtLeast(0)
    return free * when (mark.align) {
        dev.hryshyn.remanence.core.model.GeneratorExpression.MarkAlign.RIGHT -> 1f
        dev.hryshyn.remanence.core.model.GeneratorExpression.MarkAlign.CENTER -> 0.5f
        else -> 0f
    }
}

private fun TextLayoutResult.fitsProvenance(mark: CollageRenderer.SceneProvenance): Boolean {
    // Prepare measured a pack-5 mark; one that fills its box may run a fraction of a px wider unwrapped, and is not cut.
    if (mark.setting != null) return size.width >= 1 && size.height >= 1
    if (hasVisualOverflow) return false
    val horizontal = mark.orientation ==
        dev.hryshyn.remanence.core.model.GeneratorExpression.MarkOrientation.HORIZONTAL
    val maxWidth = if (horizontal) mark.region.width else mark.region.height
    val maxHeight = if (horizontal) mark.region.height else mark.region.width
    return size.width in 1..maxWidth && size.height in 1..maxHeight
}

private fun fitsSpine(
    music: CollageRenderer.SceneMusic,
    grammar: String,
    layouts: CollageTextMeasurer.SpineCopyLayouts,
): Boolean {
    // The canvas gate is the SAME decision as prepare: same runs, same
    // frozen budgets ([CollageRenderer.spineCopyFit]).
    val band = V5Decor.bandLayout(grammar, "spine", music.region.height)
    return CollageRenderer.spineCopyFit(
        region = music.region,
        band = band,
        title = layouts.title?.asMeasurement(),
        artist = layouts.artist?.asMeasurement(),
    ).fits
}

private fun TextLayoutResult.asMeasurement() = CollageRenderer.TextMeasurement(
    width = size.width,
    height = size.height,
    hasVisualOverflow = hasVisualOverflow,
)

internal fun CollageRenderer.SceneText.toMeasureRequest() = CollageRenderer.TextMeasureRequest(
    text = text,
    family = family,
    size = size,
    weight = weight,
    italic = italic,
    line = line,
    maxWidth = region.width,
    maxHeight = if (setting == null) region.height else Int.MAX_VALUE,
    align = setting?.align ?: dev.hryshyn.remanence.core.model.GeneratorExpression.MarkAlign.LEFT,
)

private fun CollageRenderer.SceneMusic.toMeasureRequest() = CollageRenderer.TextMeasureRequest(
    text = text,
    family = family,
    size = size,
    weight = weight,
    italic = italic,
    line = line,
    maxWidth = copyRegion.width,
    maxHeight = copyRegion.height,
)
