package dev.hryshyn.remanence.ui.capsule

import android.graphics.Bitmap
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.data.network.ArtworkCache
import dev.hryshyn.remanence.core.data.network.ArtworkFetchResult
import dev.hryshyn.remanence.core.data.network.ArtworkFetcher
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.collage.CollageCanvas
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.collage.CollageTextMeasurer
import dev.hryshyn.remanence.ui.collage.SongBand
import dev.hryshyn.remanence.ui.collage.rememberCollageTextMeasurer
import dev.hryshyn.remanence.ui.collage.renderCollageBitmap
import dev.hryshyn.remanence.ui.capsule.music.rememberTrackServiceAction
import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.rememberRemanenceHaptics
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Direct-testable recipient presentation for one already-parsed contract-V3
 * collage. It owns the decoded bitmaps for exactly the sealed content ids and
 * nothing else: the caller keeps the grant/material and hands one owned JPEG
 * buffer per content id in [loadPhoto], which is zeroized immediately after
 * decode. [Status] is exactly Loading -> Ready | MediaFailed | Unsupported.
 *
 * Fail-closed: a decode miss or failure releases every decoded reference and
 * becomes [Status.MediaFailed], which can be tried again and never asks for an
 * update; [Status.Unsupported] is only a sheet this version cannot draw. The host never paints a partial sheet, a v1
 * pager, or a track card. Cancellation releases the partial decode and
 * rethrows. [close] is idempotent and drops every owned reference.
 *
 * Resource-release limitation: decoded image pixels are native/handed out and
 * cannot be securely scrubbed in place, so release is reference-drop (the same
 * convention as [Ber1PresentationState]); only the owned JPEG buffers are
 * zeroized (in a `finally`, on every path).
 */
class CollagePresentationState(
    val expression: GeneratorExpression.ResolvedExpression,
    private val loadPhoto: suspend (contentId: String) -> ByteArray,
    val note: String? = null,
    val track: CapsuleTrackSnapshotV1? = null,
    /** Long note read beside the sheet; never drawn on it. */
    val letter: String? = null,
    /** Place, date and stamp on the white back (manifest field 11); null draws the neutral back. */
    val backStamp: dev.hryshyn.remanence.core.model.PostcardBackStamp? = null,
    /** Sent to oneself: the back has no sender line. */
    val selfAddressed: Boolean = false,
    /** The voice note drawn in the song band (ADR-021). */
    val voice: dev.hryshyn.remanence.core.crypto.ManifestVoice? = null,
    /** Decrypts the voice note's MP4 (owned by this state once returned); called only when [voice] is set. */
    private val loadVoice: suspend () -> ByteArray? = { null },
    /** The video square over its poster's tile (ADR-021). */
    val video: dev.hryshyn.remanence.core.crypto.ManifestVideo? = null,
    /** Decrypts the video square's MP4 (owned by this state once returned); called only when [video] is set. */
    private val loadVideo: suspend () -> ByteArray? = { null },
    private val decoder: Ber1PhotoDecoder = DefaultBer1PhotoDecoder,
    /**
     * Direct client-only cover fetcher. Null (or a fetch failure) degrades a
     * sealed thumbnail to the text/no-art layout; it never blocks capsule open
     * and never paints unverified bytes.
     */
    private val artworkFetcher: ArtworkFetcher? = null,
    /** Optional bounded in-memory verified-artwork cache. */
    private val artworkCache: ArtworkCache? = null,
    /** Hard ceiling on the cover fetch; a slower provider degrades to no art. */
    private val artworkTimeoutMs: Long = DEFAULT_ARTWORK_TIMEOUT_MS,
) : AutoCloseable {

    sealed interface Status {
        data object Loading : Status
        data class Ready(
            val bitmaps: Map<String, ImageBitmap>,
            /** Verified cover bitmap for a sealed thumbnail, else null. */
            val artwork: ImageBitmap? = null,
            /** The voice note's MP4 while the card is open; zeroed by [close]. */
            val sound: VoiceSound? = null,
            /** The video square's MP4 while the card is open; zeroed by [close]. */
            val film: VoiceSound? = null,
        ) : Status

        /** The photos, voice or video did not load or decode this time. Not a version problem. */
        data object MediaFailed : Status

        /** The sheet itself is beyond this version of the app. */
        data class Unsupported(val reason: String) : Status
    }

    var status: Status by mutableStateOf(Status.Loading)
        private set

    /** Decoded bitmaps while [Status.Ready], otherwise empty. */
    val bitmaps: Map<String, ImageBitmap>
        get() = (status as? Status.Ready)?.bitmaps ?: emptyMap()

    /**
     * Single lock guarding [closed], the load-start/duplicate guard, every
     * iteration-start decision, terminal status publication, the
     * owned-resource swap/clear, and [close]. Never held across the suspending
     * [loadPhoto] or the decode.
     */
    private val lock = Any()
    private var closed = false
    private var started = false
    private var heldSound: VoiceSound? = null
    private var heldFilm: VoiceSound? = null

    /**
     * Decrypts (via [loadPhoto]) and decodes every sealed content id exactly
     * once. Never throws on decode failure: it releases the partial decode and
     * publishes [Status.MediaFailed]. Cancellation rethrows after release.
     *
     * If [close] wins while a load is in flight, the loader zeroizes its
     * current buffer, drops every local reference, invokes no further content
     * id, publishes nothing, and returns; after [close] returns, [status]
     * stays Loading.
     */
    suspend fun load() {
        synchronized(lock) {
            check(!closed) { "collage presentation is closed" }
            check(!started) { "collage presentation already loaded" }
            started = true
        }
        coroutineScope {
            val cover = async { loadArtwork() }
            try {
                loadSealed(cover)
            } finally {
                cover.cancel()
            }
        }
    }

    private suspend fun loadSealed(cover: Deferred<ImageBitmap?>) {
        val decoded = LinkedHashMap<String, ImageBitmap>(expression.input.photos.size)
        try {
            for (photo in expression.input.photos) {
                synchronized(lock) {
                    if (closed) {
                        decoded.clear()
                        return
                    }
                }
                val bytes = loadPhoto(photo.contentId)
                val bitmap: ImageBitmap?
                try {
                    bitmap = decoder.decode(bytes)
                } finally {
                    bytes.fill(0)
                }
                synchronized(lock) {
                    if (closed) {
                        decoded.clear()
                        return
                    }
                    if (bitmap == null) {
                        decoded.clear()
                        status = Status.MediaFailed
                        return
                    }
                    decoded[photo.contentId] = bitmap
                }
            }
            val artworkBitmap = cover.await()
            // On the GPU before the card turns, so the first frame of its back does not stall mid-flip.
            decoded.values.forEach { it.prepareToDraw() }
            artworkBitmap?.prepareToDraw()
            val sound = if (voice != null) {
                VoiceSound(loadVoice() ?: throw IllegalStateException("the voice note is missing"))
            } else {
                null
            }
            val film = try {
                if (video != null) VoiceSound(loadVideo() ?: throw IllegalStateException("the video is missing")) else null
            } catch (failure: Exception) {
                sound?.wipe()
                throw failure
            }
            synchronized(lock) {
                if (closed) {
                    decoded.clear()
                    sound?.wipe()
                    film?.wipe()
                    return
                }
                heldSound = sound
                heldFilm = film
                status = Status.Ready(decoded, artworkBitmap, sound, film)
            }
        } catch (cancelled: CancellationException) {
            synchronized(lock) { decoded.clear() }
            throw cancelled
        } catch (_: Exception) {
            synchronized(lock) {
                decoded.clear()
                if (!closed) status = Status.MediaFailed
            }
        }
    }

    /**
     * Fetches and decodes the sealed thumbnail cover while the photos decode,
     * so a slow provider costs the opening as little as possible. A cache hit by
     * the sealed digest skips the fetch. Any fetch/verify/decode failure
     * returns null so the host renders the text/no-art layout; the verified
     * bytes are zeroized on every path. Cancellation propagates and cancels the
     * fetcher's OkHttp call with this coroutine.
     */
    private suspend fun loadArtwork(): ImageBitmap? {
        val descriptor = expression.musicRegion?.artwork ?: return null
        val fetcher = artworkFetcher ?: return null
        val bytes = artworkCache?.get(descriptor.sha256) ?: run {
            val result = try {
                withTimeoutOrNull(artworkTimeoutMs) { fetcher.fetch(descriptor) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                null
            }
            when (result) {
                is ArtworkFetchResult.Verified -> result.bytes
                else -> return null
            }
        }
        return try {
            val bitmap = decoder.decode(bytes)
            if (bitmap != null) artworkCache?.put(descriptor.sha256, bytes)
            bitmap
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            null
        } finally {
            bytes.fill(0)
        }
    }

    /**
     * Whole-sheet refusal (e.g. a [CollageRenderer.prepare] rejection): drops
     * every decoded reference and publishes the reason. A no-op once closed, so
     * no publication can follow [close].
     */
    fun unsupported(reason: String) {
        synchronized(lock) {
            if (closed) return
            status = Status.Unsupported(reason)
        }
    }

    override fun close() {
        synchronized(lock) {
            if (closed) return
            closed = true
            status = Status.Loading
            heldSound?.wipe()
            heldSound = null
            heldFilm?.wipe()
            heldFilm = null
        }
    }

    companion object {
        /** Bounded cover-fetch budget; a slower provider degrades to no art. */
        const val DEFAULT_ARTWORK_TIMEOUT_MS = 3_000L
    }
}

/** What a collage card shares: the front at 1080×1920, and with a video square the film in which only it plays. */
internal fun collageExport(
    sealed: CapsuleImageExport,
    scene: CollageRenderer.Scene,
    images: Map<String, ImageBitmap>,
    measurer: CollageTextMeasurer,
    artwork: ImageBitmap?,
    film: VoiceSound?,
    video: dev.hryshyn.remanence.core.crypto.ManifestVideo?,
    posterSide: Int?,
): CapsuleImageExport {
    // One at a time: the measurer keeps a cache.
    val painting = Mutex()
    suspend fun paint(clearPhoto: String?): Bitmap? = withContext(Dispatchers.Default) {
        painting.withLock { renderCollageBitmap(scene, images, measurer, STORY_WIDTH, STORY_HEIGHT, artwork, clearPhoto)?.asAndroidBitmap() }
    }
    val slot = if (film == null || video == null || posterSide == null) null else StorySlot.of(scene, video.posterContentId, posterSide)
    val story = if (slot == null || film == null || video == null) null else CapsuleStory { target, onProgress ->
        val front = checkNotNull(paint(video.posterContentId)) { "the card was not drawn" }
        val copy = film.copy()
        try {
            CapsuleStoryVideo.write(copy, front, slot, video.durationMs, target, onProgress)
        } finally {
            copy.fill(0)
            front.recycle()
        }
    }
    return sealed.atStorySize({ paint(null) }, story)
}

/**
 * Renders the sealed collage for one open capsule. Uses the exact same
 * [rememberCollageTextMeasurer] instance for [CollageRenderer.prepare] and for
 * [CollageCanvas], so the layout that was accepted is the layout drawn.
 *
 * A decode failure ([CollagePresentationState.Status.MediaFailed]) renders only
 * the "could not load" notice, a prepare/painter prerequisite failure
 * ([CollageRenderer.SceneResult.Rejected]) only the shared unsupported one: no partial sheet, no v1 pager,
 * no track card. [contentDescription] is caller-supplied localized copy.
 */
@Composable
internal fun CollagePresentationHost(
    state: CollagePresentationState,
    contentDescription: String,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    openTrackUrl: ((String) -> Boolean)? = null,
    validateExport: () -> Unit = {},
    exportFactory: @Composable (() -> Unit) -> CapsuleImageExport = { rememberCapsuleImageExport(it) },
    replyStamp: ReplyStampBehind? = null,
    onRetry: (() -> Unit)? = null,
) {
    when (val status = state.status) {
        CollagePresentationState.Status.Loading -> Unit

        is CollagePresentationState.Status.Unsupported ->
            Ber1UnsupportedPresentation(status.reason, onClose, modifier, onRetry)

        CollagePresentationState.Status.MediaFailed ->
            CapsuleMediaFailedNotice(onRetry, onClose, modifier)

        is CollagePresentationState.Status.Ready -> {
            val measurer = rememberCollageTextMeasurer()
            val images = status.bitmaps
            val artwork = status.artwork
            val sizes = remember(images) {
                images.mapValues { CollageRenderer.SourcePhoto(it.value.width, it.value.height) }
            }
            val artworkSize = remember(artwork) {
                artwork?.let { CollageRenderer.SourcePhoto(it.width, it.height) }
            }
            val result = remember(state.expression, state.note, state.track, state.voice, sizes, measurer, artworkSize) {
                CollageRenderer.prepare(
                    state.expression, state.note, state.track, sizes, measurer, artworkSize,
                    state.voice?.let { SongBand.VoiceWords(it.peaks, it.durationMs) },
                )
            }
            LaunchedEffect(result) {
                if (result is CollageRenderer.SceneResult.Rejected) state.unsupported(result.reason)
            }
            when (result) {
                is CollageRenderer.SceneResult.Ready -> {
                    var originalPhoto by remember(state, images) { mutableStateOf<String?>(null) }
                    // The card turned over to its white back (with or without a letter);
                    // another card opens on its front.
                    var turned by remember(state, state.letter) { mutableStateOf(false) }
                    // The stamp on the back brought up to look at. Nothing on the card says it can be.
                    var stampUp by remember(state) { mutableStateOf(false) }
                    val haptics = rememberRemanenceHaptics()
                    val lookAtStamp: (Boolean) -> Unit = { up ->
                        if (up != stampUp) {
                            stampUp = up
                            haptics.perform(if (up) HapticCue.StampOut else HapticCue.StampBack)
                        }
                    }
                    val turnTo: (Boolean) -> Unit = { side ->
                        if (side != turned) {
                            turned = side
                            stampUp = false
                            haptics.perform(HapticCue.CardFlip)
                        }
                    }
                    val letter = state.letter?.takeIf { it.isNotBlank() }
                    val photoLabel = stringResource(R.string.capsule_view_original)
                    OfferBackToOpening(result.scene, state.backStamp, hasLetter = letter != null, selfAddressed = state.selfAddressed)
                    val musicAction = rememberTrackServiceAction(state.track, openTrackUrl)
                    val musicLabel = state.track?.let { stringResource(R.string.track_open_action, it.title, it.artistDisplay) }
                    // The voice note plays on while the card is turned; it stops when the card closes.
                    val cardSound = remember(state) { CardSound() }
                    val voicePlayer = status.sound?.let { rememberVoicePlayer(it, cardSound, durationMs = state.voice?.durationMs ?: 0) }
                    val video = state.video
                    val posterSide = video?.let { held -> state.expression.input.photos.firstOrNull { it.contentId == held.posterContentId }?.widthPx }
                    // The player cue is viewer furniture, not authored media.
                    // Keep every sealed photo/text/cover rect unchanged.
                    val contentScene = remember(result.scene) {
                        result.scene.copy(music = result.scene.music?.copy(playRegion = null))
                    }
                    val sealed = exportFactory(validateExport)
                    // Its own measurer: the export paints off the main thread.
                    val exportMeasurer = rememberCollageTextMeasurer()
                    val export = remember(sealed, contentScene, images, artwork, exportMeasurer, status.film, video, posterSide) {
                        collageExport(sealed, contentScene, images, exportMeasurer, artwork, status.film, video, posterSide)
                    }
                    CapsuleSheetFrame(export, modifier = if (!stampUp) modifier else modifier.pointerInput(Unit) { detectTapGestures { lookAtStamp(false) } },
                        enabled = state.status is CollagePresentationState.Status.Ready,
                        ratio = result.scene.canvasWidth.toFloat() / result.scene.canvasHeight, cardShadow = false,
                        onClose = { state.close(); onClose() }, closeTag = "capsule_collage_close", replyStamp = replyStamp,
                        extraNames = listOfNotNull(
                            letter?.let { "letter.txt" },
                            status.sound?.let { "voice.m4a" },
                            status.film?.let { "video.mp4" },
                        ),
                        extras = if (letter == null && status.sound == null && status.film == null) null else {
                            {
                                listOfNotNull(
                                    letter?.let { "letter.txt" to it.toByteArray(Charsets.UTF_8) },
                                    status.sound?.let { "voice.m4a" to it.copy() },
                                    status.film?.let { "video.mp4" to it.copy() },
                                )
                            }
                        },
                        actions = {
                            // Quiet chrome outside the card: every card turns over.
                            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                                PostcardFlipButton(turned, onFlip = { turnTo(!turned) }, continued = letter != null)
                            }
                            CapsuleListenAction(state.track, musicAction)
                        }) { sheetModifier ->
                    // System Back from the back turns the card to its front
                    // first; only the next Back leaves the postcard.
                    LetterBackHandler(turned = turned, onTurnBack = { turnTo(false) })
                    // Registered later, so it goes first: the stamp returns before the card turns.
                    LetterBackHandler(turned = stampUp, onTurnBack = { lookAtStamp(false) })
                    CardSides(turned, Modifier.fillMaxSize(), shadow = true, front = {
                    CollageCanvas(
                        scene = contentScene,
                        images = images,
                        contentDescription = contentDescription,
                        modifier = sheetModifier,
                        textMeasurer = measurer,
                        artwork = artwork,
                        onMusicClick = musicAction,
                        musicActionLabel = musicLabel,
                        onPhotoClick = { id ->
                            try {
                                check(state.status is CollagePresentationState.Status.Ready)
                                validateExport()
                                originalPhoto = id
                            } catch (_: Exception) { state.close(); onClose() }
                        },
                        photoActionLabel = photoLabel,
                    )
                    // Cues, the letter's arrow and the video square belong to the front: they turn with it.
                    Box(Modifier.fillMaxSize()) {
                        CapsuleMusicCue(result.scene, images)
                        if (letter != null) LetterMark(result.scene, measurer, onTurn = { turnTo(true) })
                        if (voicePlayer != null) VoiceBand(result.scene, voicePlayer)
                        val film = status.film
                        if (video != null && film != null && posterSide != null) {
                            val videoPlayer = rememberVideoPlayer(film, cardSound)
                            LaunchedEffect(videoPlayer, turned) { videoPlayer.setHidden(turned) }
                            VideoSquare(result.scene, video, posterSide, videoPlayer)
                        }
                    }
                    }, back = {
                        PostcardBack(result.scene, letter, state.backStamp, closeUp = StampCloseUp(stampUp, lookAtStamp), selfAddressed = state.selfAddressed)
                    }, onSwipe = { turnTo(!turned) })
                    }
                    originalPhoto?.let { id ->
                        CapsulePhotoDialog(
                            photoIds = state.expression.input.photos.sortedBy { it.ordinal }.map { it.contentId },
                            images = images, initialPhotoId = id,
                            validateAccess = { check(state.status is CollagePresentationState.Status.Ready); validateExport() },
                            onAccessLost = { originalPhoto = null; state.close(); onClose() },
                            onDismiss = { originalPhoto = null },
                            videoPosterId = video?.posterContentId,
                            videoDurationMs = video?.durationMs ?: 0,
                            videoFilm = status.film,
                            cardSound = cardSound,
                        )
                    }
                }

                is CollageRenderer.SceneResult.Rejected ->
                    Ber1UnsupportedPresentation(result.reason, onClose, modifier, onRetry)
            }
        }
    }
}
