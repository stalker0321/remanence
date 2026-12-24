package dev.hryshyn.remanence.ui.capsule

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.Density
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.capsule.music.StreamingService
import dev.hryshyn.remanence.ui.capsule.music.TrackServicePicker
import dev.hryshyn.remanence.ui.capsule.music.rememberTrackServiceAction
import dev.hryshyn.remanence.ui.create.GeneratorBer1Preview
import dev.hryshyn.remanence.ui.create.GeneratorBer1Renderer
import dev.hryshyn.remanence.ui.hold.HoldButton
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldSpace
import dev.hryshyn.remanence.ui.hold.HoldTextButton

/** Decodes one decrypted photo page into a bitmap (host-testable seam). */
fun interface Ber1PhotoDecoder {
    fun decode(jpegBytes: ByteArray): ImageBitmap?
}

/** Production decoder: one bounded decode of an already-budgeted artifact. */
val DefaultBer1PhotoDecoder = Ber1PhotoDecoder { jpegBytes ->
    android.graphics.BitmapFactory.decodeByteArray(jpegBytes, 0, jpegBytes.size)?.asImageBitmap()
}

/**
 * ADR-018 receiver presentation state: owns the decrypted BER1 composition for
 * one open capsule. The whole frozen layout needs every authored photo at
 * once, so all pages are decrypted and decoded once, keyed by the authored
 * content id. [close] drops every decoded reference; each transient decrypted
 * page buffer is zeroized immediately after decode.
 */
class Ber1PresentationState(
    val expression: GeneratorExpression.ResolvedExpression,
    private val loadPhoto: suspend (ordinal: Int) -> ByteArray,
    private val decoder: Ber1PhotoDecoder = DefaultBer1PhotoDecoder,
    /**
     * S2b-receiver: the sealed v2-only track snapshot, or null when the
     * manifest carries none. Null renders exactly the pre-S2 layout.
     */
    val track: CapsuleTrackSnapshotV1? = null,
) : AutoCloseable {

    var bitmaps: Map<String, ImageBitmap> by mutableStateOf(emptyMap())
        private set

    var isOpen: Boolean by mutableStateOf(false)
        private set

    /** Decrypts + decodes every authored source; fails closed on any miss. */
    suspend fun load() {
        check(!isOpen) { "presentation already open" }
        val decoded = LinkedHashMap<String, ImageBitmap>(expression.input.photos.size)
        for (photo in expression.input.photos) {
            val bytes = loadPhoto(photo.ordinal)
            try {
                val bitmap = decoder.decode(bytes)
                    ?: throw IllegalStateException("a capsule photo could not be decoded")
                decoded[photo.contentId] = bitmap
            } finally {
                bytes.fill(0)
            }
        }
        bitmaps = decoded
        isOpen = true
    }

    override fun close() {
        bitmaps = emptyMap()
        isOpen = false
    }
}

/**
 * Renders the sealed exact BER1 expression with the shared renderer seam.
 * Nothing is drawn unless the renderer admits the complete layout; a
 * non-ready layout renders only a typed notice, never a partial postcard.
 */
@Composable
internal fun Ber1PresentationHost(
    state: Ber1PresentationState,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    validateExport: () -> Unit = {},
    openTrackUrl: ((String) -> Boolean)? = null,
    exportFactory: @Composable (() -> Unit) -> CapsuleImageExport = { rememberCapsuleImageExport(it) },
    replyStamp: ReplyStampBehind? = null,
) {
    if (!state.isOpen) return
    var exportReady by remember(state) { mutableStateOf(false) }
    var originalPhoto by remember(state) { mutableStateOf<String?>(null) }
    val photoLabel = stringResource(R.string.capsule_view_original)
    val export = exportFactory { check(state.isOpen && exportReady); validateExport() }
    val musicAction = rememberTrackServiceAction(state.track, openTrackUrl)
    CapsuleSheetFrame(export, enabled = state.isOpen && exportReady, ratio = 360f / 640f,
        onClose = { state.close(); onClose() }, modifier = modifier, closeTag = "capsule_ber1_close", replyStamp = replyStamp,
        actions = { if (exportReady) CapsuleListenAction(state.track, musicAction) }) { sheetModifier ->
        BoxWithConstraints(sheetModifier) {
            val captionScale = maxWidth.value / 360f
            val density = LocalDensity.current.density
            Column(Modifier.fillMaxSize()) {
                Box(Modifier.fillMaxWidth().weight(1f)) {
                    val result = GeneratorBer1Preview(
                        expression = state.expression,
                        sources = state.bitmaps,
                        modifier = Modifier.fillMaxSize().testTag("capsule_ber1_canvas"),
                    )
                    SideEffect { exportReady = result is GeneratorBer1Renderer.SceneResult.Ready }
                    if (result is GeneratorBer1Renderer.SceneResult.Ready) BoxWithConstraints(Modifier.fillMaxSize()) {
                        val scene = result.scene
                        val scale = minOf(maxWidth.value / scene.canvasWidth, maxHeight.value / scene.canvasHeight)
                        val dx = (maxWidth.value - scene.canvasWidth * scale) / 2f
                        val dy = (maxHeight.value - scene.canvasHeight * scale) / 2f
                        scene.photos.forEachIndexed { index, photo ->
                            val rect = photo.contentRect
                            Box(Modifier.absoluteOffset((dx + rect.x * scale).dp, (dy + rect.y * scale).dp)
                                .size((rect.width * scale).dp, (rect.height * scale).dp)
                                .clickable(role = Role.Button, onClickLabel = photoLabel) {
                                    try { check(state.isOpen && exportReady); validateExport(); originalPhoto = photo.contentId }
                                    catch (_: Exception) { state.close(); onClose() }
                                }.semantics { contentDescription = photoLabel }.testTag("capsule_photo_region_$index"))
                        }
                    }
                    if (result !is GeneratorBer1Renderer.SceneResult.Ready) {
                        Text(
                            text = stringResource(R.string.capsule_route_failure),
                            modifier = Modifier.align(Alignment.Center).testTag("capsule_ber1_blocked"),
                        )
                    }
                }
                // Supplemental exported metadata scales with the reference sheet,
                // just like its photos. The separate Listen action keeps the full
                // accessible label and follows the user's system font size.
                state.track?.takeIf { exportReady }?.let { track ->
                    CompositionLocalProvider(LocalDensity provides Density(density, captionScale)) {
                        TrackSnapshotCard(track = track,
                            modifier = Modifier.fillMaxWidth().padding((16 * captionScale).dp))
                    }
                }
            }
        }
    }
    originalPhoto?.let { id ->
        CapsulePhotoDialog(state.expression.input.photos.sortedBy { it.ordinal }.map { it.contentId }, state.bitmaps, id,
            validateAccess = { check(state.isOpen && exportReady); validateExport() },
            onAccessLost = { originalPhoto = null; state.close(); onClose() }, onDismiss = { originalPhoto = null })
    }
}

/**
 * S2b-receiver: compact offline card for the sealed track snapshot.
 * Pure text from the already-decrypted manifest — no network, no links,
 * no streaming (S3 later). Hidden entirely when the manifest carries no
 * snapshot.
 */
@Composable
internal fun TrackSnapshotCard(
    track: CapsuleTrackSnapshotV1,
    modifier: Modifier = Modifier,
    /**
     * S3: null hides the Listen action (pre-S3 card shape). Non-null opens
     * the service picker; the boolean result reports whether an external
     * handler was found.
     */
    onOpenService: ((StreamingService) -> Boolean)? = null,
) {
    var pickerOpen by remember { mutableStateOf(false) }
    var noHandler by remember { mutableStateOf(false) }
    Column(modifier = modifier.testTag("capsule_track_card")) {
        Text(
            text = track.title,
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.testTag("capsule_track_title"),
        )
        Text(
            text = track.artistDisplay,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.testTag("capsule_track_artist"),
        )
        track.version?.let { version ->
            Text(
                text = version,
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.testTag("capsule_track_version"),
            )
        }
        if (onOpenService != null) {
            HoldTextButton(
                onClick = { pickerOpen = true; noHandler = false },
                modifier = Modifier.testTag("capsule_track_open"),
            ) { Text(stringResource(R.string.track_open_action, track.title, track.artistDisplay)) }
        }
        if (noHandler) {
            Text(
                text = stringResource(R.string.track_no_handler),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.testTag("capsule_track_no_browser"),
            )
        }
    }
    if (pickerOpen && onOpenService != null) {
        TrackServicePicker(
            onDismiss = { pickerOpen = false },
            onOpenService = onOpenService,
            onResult = { opened -> pickerOpen = false; noHandler = !opened },
        )
    }
}

/**
 * Renders NOTHING of an unadmittable capsule: a calm notice with a blank
 * postcard, what to do, and the way back. [reason] is an internal English
 * token and is never shown.
 */
@Composable
internal fun Ber1UnsupportedPresentation(
    @Suppress("UNUSED_PARAMETER") reason: String,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    BoxWithConstraints(modifier.fillMaxSize().background(HoldColors.Paper)) {
        Column(
            // Centred while it fits, scrollable at a large type size or on a short screen.
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).heightIn(min = maxHeight)
                .padding(horizontal = HoldSpace.pageGutter(), vertical = HoldSpace.Section),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            BlankPostcard(Modifier.size(width = 176.dp, height = 132.dp))
            Spacer(Modifier.height(HoldSpace.Section))
            Text(
                stringResource(R.string.capsule_audit_unsupported),
                style = MaterialTheme.typography.headlineSmall,
                color = HoldColors.Ink,
                textAlign = TextAlign.Center,
                modifier = Modifier.widthIn(max = 320.dp).semantics { heading() }.testTag("capsule_unsupported_notice"),
            )
            Spacer(Modifier.height(HoldSpace.Related))
            Text(
                stringResource(R.string.capsule_audit_unsupported_detail),
                style = MaterialTheme.typography.bodyLarge,
                color = HoldColors.Muted,
                textAlign = TextAlign.Center,
                modifier = Modifier.widthIn(max = 320.dp).testTag("capsule_unsupported_reason"),
            )
            Spacer(Modifier.height(HoldSpace.Section))
            HoldButton(onClick = onClose, modifier = Modifier.widthIn(max = 320.dp).fillMaxWidth()
                .testTag("capsule_unsupported_close")) {
                Text(stringResource(R.string.hold_close))
            }
        }
    }
}

/** The back of a postcard nobody has written on: a stamp's outline and three address lines. */
@Composable
private fun BlankPostcard(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        rotate(-4f) {
            val card = Size(size.width * 0.9f, size.height * 0.84f)
            val left = (size.width - card.width) / 2f
            val top = (size.height - card.height) / 2f
            val corner = CornerRadius(8.dp.toPx())
            val hair = Stroke(1.dp.toPx())
            // A soft edge under the card, then the warm sheet itself.
            drawRoundRect(HoldColors.SandEdge.copy(alpha = 0.45f), Offset(left, top + 4.dp.toPx()), card, corner)
            drawRoundRect(HoldColors.OnAccent, Offset(left, top), card, corner)
            drawRoundRect(HoldColors.SandEdge, Offset(left, top), card, corner, style = hair)
            val inset = card.height * 0.13f
            val stamp = Size(card.height * 0.27f, card.height * 0.33f)
            val stampAt = Offset(left + card.width - inset - stamp.width, top + inset)
            drawRoundRect(HoldColors.Lilac, stampAt, stamp, CornerRadius(2.dp.toPx()))
            drawRoundRect(HoldColors.LilacEdge, stampAt, stamp, CornerRadius(2.dp.toPx()), style = hair)
            val middle = left + card.width / 2f
            drawLine(HoldColors.SandEdge, Offset(middle, top + inset), Offset(middle, top + card.height - inset), 1.dp.toPx())
            for (line in 0 until 3) {
                val y = top + card.height * (0.62f + 0.125f * line)
                drawLine(HoldColors.SandEdge, Offset(middle + inset, y),
                    Offset(left + card.width - inset - if (line == 2) card.width * 0.12f else 0f, y),
                    1.5.dp.toPx(), StrokeCap.Round)
            }
        }
    }
}
