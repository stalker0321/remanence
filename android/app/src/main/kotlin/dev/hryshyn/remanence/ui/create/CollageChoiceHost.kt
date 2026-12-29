package dev.hryshyn.remanence.ui.create

import android.graphics.BitmapFactory
import android.util.Log
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.selection.selectable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import dev.hryshyn.remanence.ui.capsule.PostcardBack
import dev.hryshyn.remanence.ui.capsule.FLIP_ARROW_EDGE
import dev.hryshyn.remanence.ui.capsule.FLIP_ARROW_FACE
import dev.hryshyn.remanence.ui.capsule.PostcardFlipArrow
import dev.hryshyn.remanence.ui.capsule.PostcardFlipButton
import dev.hryshyn.remanence.ui.capsule.PostcardPlacePill
import dev.hryshyn.remanence.ui.capsule.CardSides
import dev.hryshyn.remanence.ui.capsule.LetterMark
import dev.hryshyn.remanence.ui.hold.HoldColors
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.collage.*
import dev.hryshyn.remanence.ui.hold.HoldButton
import dev.hryshyn.remanence.ui.hold.HoldTextButton
import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.rememberRemanenceHaptics
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext

/** Identity of the actual content validated by the shared renderer. */
internal data class PrepareInputs(
    val note: String?,
    val trackId: String?,
    val artworkSize: String?,
    val artwork: GeneratorExpression.ArtworkRef? = null,
    /** SHA-256 of the recorded voice note, or null. */
    val voice: String? = null,
    /** SHA-256 of the recorded video square, or null. */
    val video: String? = null,
)

/**
 * In-memory identity of the cohort's inputs. A fresh host may retain authored
 * geometry only for this exact draft/content/source lifetime. Font/layout
 * readiness is deliberately NOT retained: every host runs renderer prepare.
 */
internal data class CollagePreparationInputs(
    val input: GeneratorExpression.GeneratorInput,
    val sources: List<GeneratorPreviewSource>,
    val note: String?,
    val track: CapsuleTrackSnapshotV1?,
    val cropSource: CollageCropSource,
    val artwork: GeneratorExpression.ArtworkRef?,
    val artworkBitmap: ImageBitmap?,
    val voice: dev.hryshyn.remanence.ui.collage.SongBand.VoiceWords? = null,
)

/**
 * Kept mounted while editing content and browsing. All candidates pass the
 * recipient's real text/layout prepare before entering the browse list. The
 * content screen can withhold the parcels while this work is in progress.
 */
@Composable
internal fun CollageChoiceHost(
    session: CollageChoiceSession,
    input: GeneratorExpression.GeneratorInput,
    sources: List<GeneratorPreviewSource>,
    note: String?,
    track: CapsuleTrackSnapshotV1?,
    cropSource: CollageCropSource,
    modifier: Modifier = Modifier,
    artwork: GeneratorExpression.ArtworkRef? = null,
    artworkBitmap: ImageBitmap? = null,
    frozenCandidateId: () -> String? = { null },
    onSelect: (Int) -> Unit = {},
    onNavigate: () -> Unit = {},
    onMeasured: (GeneratorExpression.ResolvedExpression) -> Unit = {},
    onPrepared: (String, Boolean, PrepareInputs) -> Unit = { _, _, _ -> },
    prepareInputs: PrepareInputs? = null,
    /** The sender moved a photo inside its frame; null shows the card without the hand's layer. */
    onSlotFraming: ((String, Framing) -> Unit)? = null,
    onSlotSwap: (Int, Int) -> Unit = { _, _ -> },
    onSlotHint: (SlotHint) -> Unit = {},
    /** Counts the taps beside the card: each lets go of the photo being framed. */
    slotDismiss: Int = 0,
    /** A layout with the photos moved by hand, for its thumbnail. */
    arranged: (CollageCandidate) -> GeneratorExpression.ResolvedExpression = { it.expression },
    /** The country layout of the city on the back, see [StylePicker.countryGrammar]. */
    country: String? = null,
    /** The sender is looking at the layouts: a new city must not take the shown one away. */
    choosing: Boolean = false,
    /** Told before the layouts are built. */
    onMood: (PhotoMood) -> Unit = {},
    pickSignals: (PhotoMood?) -> StylePicker.Signals = { StylePicker.Signals(media = sources.size, mood = it, country = country) },
    onMusicClick: (() -> Unit)? = null,
    musicActionLabel: String? = null,
    candidateBuilder: (suspend (CollageTextMeasurer) -> List<CollageCandidate>?)? = null,
    showSelectInNavigation: Boolean = true,
    onShown: (Int) -> Unit = {},
    /** The whole text when the note is only its start: the preview then turns over like the opened card. */
    letter: String? = null,
    /**
     * The sender's whole text when the letter can be sent: a layout that
     * prints only its start (`LetterSplit.fitFront`) turns over to it.
     */
    wholeText: String? = null,
    /** The recorded voice note the `voice-` bands draw (ADR-021). */
    voice: dev.hryshyn.remanence.ui.collage.SongBand.VoiceWords? = null,
    /** Video square poster content id + length so preview draws the same viewfinder marks as the opened card. */
    videoPosterContentId: String? = null,
    videoDurationMs: Int? = null,
    /** Place, date and stamp drawn on the white back. */
    backStamp: dev.hryshyn.remanence.core.model.PostcardBackStamp? = null,
    /** A card to oneself: the back has no sender line. */
    selfAddressed: Boolean = false,
    /** Show the flip (and, with [onPlaceDate], "Place & date") as quiet chrome under the card. */
    backChrome: Boolean = false,
    /** A tap on the stamp on the back: the next print. */
    onStampTap: (() -> Unit)? = null,
    /** "Place & date" (the chrome button or a tap on the postmark). */
    onPlaceDate: (() -> Unit)? = null,
    /** Bumped to show the back, e.g. after the place and date were chosen. */
    showBack: Int = 0,
    contentWrapper: @Composable (CanvasParcel, NavParcel) -> Unit = { canvas, nav ->
        nav()
        canvas()
    },
) {
    val measurer = rememberCollageTextMeasurer()
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val currentOnShown by rememberUpdatedState(onShown)
    var images by remember(sources) { mutableStateOf<Map<String, ImageBitmap>>(emptyMap()) }
    val noFitCopy = stringResource(R.string.create_no_fitting_expression)
    val preparingCopy = stringResource(R.string.create_preparing_expressions)
    val noteArg = note?.takeIf { it.isNotBlank() }
    val currentOnPrepared by rememberUpdatedState(onPrepared)
    val currentSignals by rememberUpdatedState(pickSignals)
    val preparationInputs = CollagePreparationInputs(input, sources, note, track, cropSource, artwork, artworkBitmap, voice)
    val host = remember(session) { Any() }
    // Held here, not in the canvas parcel: the parcel leaves composition for Crop,
    // and coming back must not replay a [showBack] that was already honoured.
    var handledShowBack by remember { mutableIntStateOf(showBack) }
    DisposableEffect(session, preparationInputs, measurer) {
        session.attachHost(host)
        onDispose { session.detachHost(host) }
    }

    LaunchedEffect(session, session.draftGeneration, input, sources, note, track, cropSource, artwork, artworkBitmap, voice, measurer) {
        val retained = session.retainedCandidates(preparationInputs)
        val generation = session.beginPreparing(retainCandidates = retained != null)
        try {
            val decoded = images.ifEmpty { withContext(Dispatchers.Default) { decodeSources(sources) } }
            images = decoded
            // Palettes that suit the photos are offered and come earlier.
            val mood = if (retained != null) null else withContext(Dispatchers.Default) {
                PhotoMood.ofBitmaps(decoded.values.map { it.asAndroidBitmap() })
            }?.also(onMood)
            val sealed = retained ?: candidateBuilder?.invoke(measurer)
            val candidates = if (!sealed.isNullOrEmpty()) sealed else {
                when (val result = CollageCandidateProvider(cropSource, measurer)
                    .candidates(input, note, track, artwork)) {
                    is CollageProviderResult.Candidates -> result.candidates
                    else -> {
                        Log.i("CollagePreparation", "provider=${result::class.simpleName}")
                        emptyList()
                    }
                }
            }
            val sizes = decoded.mapValues { CollageRenderer.SourcePhoto(it.value.width, it.value.height) }
            val cover = artworkBitmap?.let { CollageRenderer.SourcePhoto(it.width, it.height) }
            val rejections = LinkedHashMap<String, Int>()
            val drawable = candidates.filter { candidate ->
                kotlinx.coroutines.yield()
                // Each layout carries its own front: the note, or as much of the text as its region holds.
                val result = CollageRenderer.prepare(candidate.expression, frontOf(candidate, noteArg), track, sizes, measurer, artwork = cover, voice = voice)
                if (result is CollageRenderer.SceneResult.Rejected) {
                    rejections[result.reason] = (rejections[result.reason] ?: 0) + 1
                }
                result is CollageRenderer.SceneResult.Ready
            }
            if (rejections.isNotEmpty()) Log.d("CollagePreparation", "renderer rejections=$rejections")
            Log.i("CollagePreparation", "built=${candidates.size} drawable=${drawable.size} decoded=${decoded.size}")
            ensureActive()
            if (!session.isCurrentHost(host) || !session.isCurrentPreparation(generation)) return@LaunchedEffect
            if (drawable.isEmpty()) {
                session.showNotice(noFitCopy)
            } else {
                // A rejected permutation cannot consume its grammar/style's
                // single slot: deduplicate only after actual renderer prepare.
                // Layouts that show the whole text come first; those that send part of it to the back follow.
                val variants = if (retained != null && drawable.size == retained.size) retained
                    else session.arrangePreparedCandidates(drawable, currentSignals(mood)) { frontOf(it, noteArg) == noteArg }
                Log.i("CollagePreparation", "uniqueVariants=${variants.size}")
                // Revalidation of unchanged inputs must not replace the
                // cohort: that would erase its cursor, selection and crops.
                if (variants !== retained) session.replaceCandidates(variants)
                session.finishPreparing(preparationInputs)
                // Replacement invalidates prior proofs. Report the new proofs
                // afterwards, in the same uninterrupted main turn.
                prepareInputs?.let { proof ->
                    variants.forEach { currentOnPrepared(it.candidateId, true, proof) }
                }
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            Log.i("CollagePreparation", "failure=${error::class.simpleName}")
            if (session.isCurrentHost(host) && session.isCurrentPreparation(generation)) session.showNotice(noFitCopy)
        }
    }

    LaunchedEffect(country, session.buildGeneration) { session.arrangeForCountry(country, keepPlace = choosing) }

    // Crop edits replace one expression without rebuilding the candidate set.
    val displayed = session.displayed
    val prepared = remember(displayed, images, noteArg, track, artworkBitmap, voice, measurer) {
        displayed?.let {
            CollageRenderer.prepare(
                it.expression, frontOf(it, noteArg), track,
                images.mapValues { image -> CollageRenderer.SourcePhoto(image.value.width, image.value.height) },
                measurer,
                artwork = artworkBitmap?.let { image -> CollageRenderer.SourcePhoto(image.width, image.height) },
                voice = voice,
            )
        }
    }
    LaunchedEffect(displayed, prepared, prepareInputs, session.buildGeneration, session.isPreparing) {
        // Empty images during remount are not a renderer rejection of the
        // authored sheet. Wait for this host's complete validation pass.
        if (displayed != null && prepareInputs != null &&
            session.isCurrentHost(host) && session.isPreparedFor(preparationInputs)) {
            currentOnPrepared(displayed.candidateId, prepared is CollageRenderer.SceneResult.Ready, prepareInputs)
        }
    }

    Column(modifier.fillMaxWidth()) {
        if (input.note?.isNotEmpty() == true) Ber1NoteMeasureReporter(input, onMeasured)
        contentWrapper(
            {
                val result = prepared
                if (displayed != null && result is CollageRenderer.SceneResult.Ready) {
                    val renderedIndex = session.displayIndex
                    val renderedBuild = session.buildGeneration
                    var inWindow by remember(renderedBuild, renderedIndex) { mutableStateOf(false) }
                    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        val ratio = CollageRenderer.CANVAS_WIDTH.toFloat() / CollageRenderer.CANVAS_HEIGHT
                        // The letter: the text's own, or the whole text when this layout prints only its start.
                        val cut = frontOf(displayed, noteArg) != noteArg
                        val back = (letter ?: wholeText.takeIf { cut })?.takeIf { it.isNotBlank() && result.scene.note != null }
                        // Every card has a white back; the flip is chrome under the card, never on it.
                        val chrome = backChrome || back != null
                        val chromeHeight = if (backChrome) ROW_GAP + FLIP_ARROW_FACE + FLIP_ARROW_EDGE else if (chrome) 56.dp else 0.dp
                        // The zoom slider stands beside the card, never on it and never off the screen.
                        val room = if (onSlotFraming == null) maxWidth else (maxWidth - SLOT_ZOOM_WIDTH * 2).coerceAtLeast(0.dp)
                        val width = if (maxHeight != Dp.Infinity) minOf(room, (maxHeight - chromeHeight).coerceAtLeast(0.dp) * ratio) else room
                        var turns by remember { mutableIntStateOf(0) }
                        // The controls take the screen's width: on a short phone the card is much narrower than its words need.
                        val rowWidth = maxOf(width, minOf(maxWidth, ROW_MAX))
                        val canvas = Modifier.size(width, width / ratio).onGloballyPositioned { coordinates ->
                            val bounds = coordinates.boundsInWindow()
                            inWindow = coordinates.isAttached && bounds.width > 0 && bounds.height > 0
                        }.drawWithContent {
                            drawContent()
                            if (lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) &&
                                inWindow && size.width > 0 && size.height > 0 && session.buildGeneration == renderedBuild &&
                                session.displayIndex == renderedIndex && session.displayed?.candidateId == displayed.candidateId) {
                                runCatching { currentOnShown(renderedIndex) }
                            }
                        }
                        val front: @Composable () -> Unit = {
                            Box(Modifier.size(width, width / ratio)) {
                                CollageCanvas(result.scene, images, stringResource(R.string.media_collage_description), canvas, measurer, artworkBitmap,
                                    onMusicClick = onMusicClick, musicActionLabel = musicActionLabel)
                                if (videoPosterContentId != null && videoDurationMs != null) {
                                    dev.hryshyn.remanence.ui.capsule.VideoSquarePreviewOverlay(
                                        result.scene, videoPosterContentId, videoDurationMs,
                                    )
                                }
                                if (onSlotFraming != null) {
                                    val sizes = remember(displayed) {
                                        displayed.expression.input.photos.associate { it.contentId to SlotFraming.Size(it.widthPx, it.heightPx) }
                                    }
                                    val framings = remember(displayed) {
                                        displayed.expression.placements.mapNotNull { slot ->
                                            val size = sizes[slot.contentId] ?: return@mapNotNull null
                                            slot.crop?.let { SlotFraming.of(size, SlotFraming.Size(slot.width, slot.height), it) }?.let { slot.contentId to it }
                                        }.toMap()
                                    }
                                    SlotEditorCanvas(result.scene, images, sizes, framings,
                                        video = result.scene.photos.indexOfFirst { it.contentId == videoPosterContentId }.takeIf { it >= 0 },
                                        onFraming = onSlotFraming, onSwap = onSlotSwap, onHint = onSlotHint, dismiss = slotDismiss + turns)
                                }
                            }
                        }
                        if (!chrome) {
                            front()
                        } else {
                            // Another layout, another crop or style is another front: it is shown first.
                            var turned by remember(renderedBuild, displayed) { mutableStateOf(false) }
                            val haptics = rememberRemanenceHaptics()
                            val turnTo: (Boolean) -> Unit = { side ->
                                if (side != turned) {
                                    turned = side
                                    turns++
                                    haptics.perform(HapticCue.CardFlip)
                                }
                            }
                            LaunchedEffect(showBack) {
                                if (showBack > handledShowBack) turnTo(true)
                                handledShowBack = showBack
                            }
                            // Back on the white back turns the preview to its front first.
                            dev.hryshyn.remanence.ui.capsule.LetterBackHandler(turned = turned && chrome, onTurnBack = { turnTo(false) })
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                CardSides(turned, Modifier.size(width, width / ratio), front = {
                                    front()
                                    // The arrow is part of the front and turns with it.
                                    if (back != null) Box(Modifier.fillMaxSize()) {
                                        LetterMark(result.scene, measurer, onTurn = { turnTo(true) })
                                    }
                                }, back = {
                                    PostcardBack(result.scene, back, backStamp, onStampTap = onStampTap, onPostmarkTap = onPlaceDate,
                                        selfAddressed = selfAddressed)
                                }, onSwipe = { turnTo(!turned) })
                                if (backChrome) {
                                    // The place takes the row; the flip is its arrow alone, under the right thumb.
                                    Row(Modifier.width(rowWidth).height(chromeHeight).padding(top = ROW_GAP),
                                        horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                        if (onPlaceDate != null) PostcardPlacePill(result.scene, backStamp, onPlaceDate, Modifier.weight(1f))
                                        else Spacer(Modifier.weight(1f))
                                        PostcardFlipArrow(turned, onFlip = { turnTo(!turned) })
                                    }
                                } else {
                                    Box(Modifier.width(width).height(chromeHeight), contentAlignment = Alignment.Center) {
                                        PostcardFlipButton(turned, onFlip = { turnTo(!turned) }, tag = "create_flip", continued = back != null)
                                    }
                                }
                            }
                        }
                    }
                } else {
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        // Admission diagnostics remain in session state only;
                        // never expose internal English reasons as UI copy.
                        Text(if (session.isPreparing) preparingCopy else noFitCopy,
                            modifier = Modifier.testTag("collage_notice"))
                    }
                }
            },
            {
                if (session.candidates.isNotEmpty()) {
                    CollageBrowseNav(session, onSelect, onNavigate,
                        prepared is CollageRenderer.SceneResult.Ready,
                        showSelect = showSelectInNavigation) { candidate ->
                        val expression = arranged(candidate)
                        val small = remember(expression, images, noteArg, track, artworkBitmap, voice, measurer) {
                            CollageRenderer.prepare(expression, frontOf(candidate, noteArg), track,
                                images.mapValues { CollageRenderer.SourcePhoto(it.value.width, it.value.height) }, measurer,
                                artwork = artworkBitmap?.let { CollageRenderer.SourcePhoto(it.width, it.height) }, voice = voice)
                        }
                        if (small is CollageRenderer.SceneResult.Ready) CollageCanvas(small.scene, images, "", Modifier.fillMaxSize(), measurer, artworkBitmap)
                    }
                }
            },
        )
        if (frozenCandidateId() != null) Box(Modifier.testTag("collage_frozen").size(0.dp))
    }
}

/** The controls' distance from the card, and their width on a tablet. */
private val ROW_GAP = 14.dp
private val ROW_MAX = 420.dp

internal typealias CanvasParcel = @Composable () -> Unit
internal typealias NavParcel = @Composable () -> Unit

/**
 * Five layouts as small cards, then the shown layout's palettes and the way to
 * five more. The next five are always ones the sender has not seen yet.
 */
@Composable
internal fun CollageBrowseNav(
    session: CollageChoiceSession,
    onSelect: (Int) -> Unit,
    onNavigate: () -> Unit,
    preparedReady: Boolean,
    modifier: Modifier = Modifier,
    showSelect: Boolean = true,
    thumbnail: @Composable (CollageCandidate) -> Unit = {},
) {
    val haptics = rememberRemanenceHaptics()
    val layouts = session.layouts
    val shown = session.displayed?.variantKey()?.grammarId
    Column(modifier.fillMaxWidth().testTag("collage_nav"), horizontalAlignment = Alignment.CenterHorizontally) {
        Row(Modifier.widthIn(max = STRIP_MAX).fillMaxWidth().testTag("collage_strip"), horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally)) {
            session.pageLayouts.forEach { grammar ->
                val card = session.cardOf(grammar) ?: return@forEach
                val same = grammar == shown
                val label = stringResource(R.string.create_layout_option, layouts.indexOf(grammar) + 1, layouts.size)
                key(grammar) {
                    Box(
                        Modifier.weight(1f, fill = false).width(THUMB_WIDTH + 8.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .border(2.dp, if (same) HoldColors.Accent else Color.Transparent, RoundedCornerShape(8.dp))
                            .selectable(selected = same, role = Role.RadioButton) {
                                if (!same) {
                                    haptics.perform(HapticCue.Tick)
                                    session.showLayout(grammar)
                                    onNavigate()
                                }
                            }
                            .semantics { contentDescription = label }
                            .padding(4.dp)
                            .testTag("collage_thumb_$grammar"),
                    ) {
                        Box(Modifier.fillMaxWidth().aspectRatio(9f / 16f).clip(RoundedCornerShape(3.dp)).background(HoldColors.Field)
                            .clearAndSetSemantics {}) { thumbnail(card) }
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
            if (session.styleSiblings().size > 1) CollageStyleDots(session, onStyle = { if (session.showStyle(it)) onNavigate() },
                modifier = Modifier.weight(1f, fill = false), dot = 40.dp)
            if (session.pageCount > 1) HoldTextButton(
                onClick = { haptics.perform(HapticCue.Tick); session.showMore(); onNavigate() },
                modifier = Modifier.testTag("collage_more"),
            ) { Text(stringResource(R.string.create_more_layouts), maxLines = 1) }
        }
        if (showSelect) HoldButton(
            onClick = { onSelect(session.displayIndex) },
            enabled = session.displayed != null && preparedReady,
            modifier = Modifier.testTag("collage_select"),
        ) { Text(stringResource(R.string.create_this_one)) }
    }
}

/** A thumbnail's width on a phone, and the strip's on a tablet. */
private val THUMB_WIDTH = 42.dp
private val STRIP_MAX = 420.dp

/**
 * Every offered style of the shown grammar as a palette dot, paper
 * on one half and the music or text colour on the other. Fonts and corners
 * change too; the canvas above shows them as soon as a dot is tapped.
 */
@Composable
internal fun CollageStyleDots(
    session: CollageChoiceSession,
    onStyle: (Int) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    dot: Dp = 48.dp,
) {
    val siblings = session.styleSiblings()
    if (siblings.size < 2) return
    val haptics = rememberRemanenceHaptics()
    Row(modifier.horizontalScroll(rememberScrollState()).testTag("collage_style_dots"), horizontalArrangement = Arrangement.Center) {
        siblings.forEachIndexed { position, index ->
            val palette = StyleRegistry.style(session.candidates[index].variantKey().styleId)?.palette
            val paper = palette?.paper?.let(::styleColor) ?: HoldColors.Field
            val second = palette?.let { if (it.sound.equals(it.paper, ignoreCase = true)) it.ink else it.sound }
                ?.let(::styleColor) ?: HoldColors.Ink
            val chosen = index == session.displayIndex
            val label = stringResource(R.string.create_style_option, position + 1, siblings.size)
            Box(
                Modifier.size(dot, 48.dp)
                    .selectable(selected = chosen, enabled = enabled, role = Role.RadioButton) {
                        if (!chosen) haptics.perform(HapticCue.Tick)
                        onStyle(index)
                    }
                    .semantics { contentDescription = label }
                    .testTag("collage_style_$position"),
                contentAlignment = Alignment.Center,
            ) {
                Canvas(Modifier.size(28.dp)) {
                    drawArc(paper, 135f, 180f, useCenter = true)
                    drawArc(second, -45f, 180f, useCenter = true)
                    drawCircle(HoldColors.Ink.copy(alpha = 0.14f), style = Stroke(1.dp.toPx()))
                    if (chosen) drawCircle(HoldColors.Accent, radius = size.minDimension / 2 + 4.dp.toPx(),
                        style = Stroke(2.dp.toPx()))
                }
            }
        }
    }
}

private fun styleColor(hex: String): Color? =
    runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrNull()

private fun decodeSources(sources: List<GeneratorPreviewSource>): Map<String, ImageBitmap> =
    sources.mapNotNull { source ->
        BitmapFactory.decodeByteArray(source.jpegBytes, 0, source.jpegBytes.size)?.asImageBitmap()
            ?.let { source.contentId to it }
    }.toMap()

/** The front [candidate] prints: its sealed note, which differs from [note] when the layout holds only its start. */
internal fun frontOf(candidate: CollageCandidate, note: String?): String? =
    if (note == null) null else candidate.expression.input.note?.takeIf { it.isNotBlank() } ?: note
