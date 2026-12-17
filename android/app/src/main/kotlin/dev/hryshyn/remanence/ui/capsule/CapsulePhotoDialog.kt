package dev.hryshyn.remanence.ui.capsule

import android.graphics.SurfaceTexture
import android.media.MediaDataSource
import android.media.MediaPlayer
import android.view.Surface
import android.view.TextureView
import android.view.ViewGroup
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.input.key.*
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.compose.ui.window.SecureFlagPolicy
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldIconButton
import dev.hryshyn.remanence.ui.motion.*
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Full-window originals over the still-mounted capsule. These images belong to
 * its live presentation: no decode, pixel copy or saved-state cache. Revocation
 * removes this immediately, including paging. Dismissal never extends authority
 * with an exit animation; the undisturbed capsule is immediately underneath.
 */
@Composable
internal fun CapsulePhotoDialog(
    photoIds: List<String>, images: Map<String, ImageBitmap>, initialPhotoId: String,
    validateAccess: () -> Unit, onAccessLost: () -> Unit, onDismiss: () -> Unit,
    motion: AstraMotionSpec.Resolved = rememberAstraMotion(),
    videoPosterId: String? = null,
    videoDurationMs: Int = 0,
    videoFilm: VoiceSound? = null,
    cardSound: CardSound? = null,
) {
    if (photoIds.isEmpty() || photoIds.any { images[it] == null }) return
    key(initialPhotoId, photoIds) {
        OriginalPhotoWindow(
            photoIds, images, initialPhotoId, validateAccess, onAccessLost, onDismiss, motion,
            videoPosterId, videoDurationMs, videoFilm, cardSound,
        )
    }
}

@Composable
private fun OriginalPhotoWindow(
    photoIds: List<String>, images: Map<String, ImageBitmap>, initialPhotoId: String,
    validateAccess: () -> Unit, onAccessLost: () -> Unit, onDismiss: () -> Unit,
    motion: AstraMotionSpec.Resolved,
    videoPosterId: String?,
    videoDurationMs: Int,
    videoFilm: VoiceSound?,
    cardSound: CardSound?,
) {
    val pager = rememberPagerState(initialPage = photoIds.indexOf(initialPhotoId).coerceAtLeast(0)) { photoIds.size }
    val validate by rememberUpdatedState(validateAccess)
    val lost by rememberUpdatedState(onAccessLost)
    val scope = rememberCoroutineScope()
    val closeFocus = remember { FocusRequester() }
    var pagingJob by remember { mutableStateOf<Job?>(null) }
    var requestedPage by remember { mutableStateOf<Int?>(null) }
    var requestSerial by remember { mutableIntStateOf(0) }
    var dismissed by remember { mutableStateOf(false) }
    fun dismiss() { if (!dismissed) { dismissed = true; onDismiss() } }
    fun move(delta: Int) {
        val next = ((requestedPage ?: pager.targetPage) + delta).coerceIn(photoIds.indices)
        try { validate() } catch (_: Exception) { lost(); return }
        val serial = ++requestSerial
        requestedPage = next
        pagingJob?.cancel()
        pagingJob = scope.launch {
            try {
                if (motion == AstraMotionSpec.Resolved.FULL) pager.animateScrollToPage(next,
                    animationSpec = astraTween(AstraMotionSpec.PHOTO_PAGE_MS, AstraGentleEasing))
                else pager.scrollToPage(next)
            } finally {
                // A cancelled older request must not erase the latest intent.
                if (requestSerial == serial) requestedPage = null
            }
        }
    }
    LaunchedEffect(pager.currentPage) {
        try { validate() } catch (_: Exception) { lost() }
    }
    LaunchedEffect(motion) {
        if (motion != AstraMotionSpec.Resolved.FULL) {
            val target = requestedPage ?: pager.targetPage
            pagingJob?.cancel()
            pager.scrollToPage(target)
            requestedPage = null
        }
    }
    val arrival = remember { Animatable(if (motion == AstraMotionSpec.Resolved.FULL) 0f else 1f) }
    LaunchedEffect(motion) {
        if (motion == AstraMotionSpec.Resolved.FULL) arrival.animateTo(1f,
            astraTween(AstraMotionSpec.PHOTO_ENTER_MS, AstraGentleEasing))
        else arrival.snapTo(1f)
    }
    Dialog(onDismissRequest = ::dismiss, properties = DialogProperties(
        usePlatformDefaultWidth = false, decorFitsSystemWindows = false,
        securePolicy = SecureFlagPolicy.SecureOn,
    )) {
        // Compose owns the sole entrance; no stacked platform window fade.
        val view = LocalView.current
        DisposableEffect(view) {
            val window = (view.parent as? DialogWindowProvider)?.window
            val previous = window?.attributes?.windowAnimations
            window?.setWindowAnimations(0)
            // The viewer fills the screen from its first frame. Left wrap-content, Compose
            // measures it one pixel taller than the window to see that it overflows, then
            // makes the window full height: the stage stood one pixel off until the next layout.
            window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            onDispose { if (previous != null) window?.setWindowAnimations(previous) }
        }
        val inputMode = LocalInputModeManager.current.inputMode
        LaunchedEffect(inputMode) { closeFocus.requestFocus() }
        val previousLabel = stringResource(R.string.media_photo_previous)
        val nextLabel = stringResource(R.string.media_photo_next)
        val positionLabel = stringResource(R.string.media_photo_position, pager.settledPage + 1, photoIds.size)
        val destination = requestedPage ?: pager.targetPage
        Column(Modifier.fillMaxSize().background(HoldColors.Ink).safeDrawingPadding()
            .onPreviewKeyEvent {
                if (it.type != KeyEventType.KeyDown) false else when (it.key) {
                    Key.DirectionLeft -> { move(-1); true }
                    Key.DirectionRight -> { move(1); true }
                    Key.Escape -> { dismiss(); true }
                    else -> false
                }
            }.testTag("capsule_photo_dialog"), horizontalAlignment = Alignment.CenterHorizontally) {
            Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 12.dp),
                horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
                HoldIconButton(R.drawable.ic_close, stringResource(R.string.hold_close), ::dismiss,
                    Modifier.focusRequester(closeFocus).focusProperties { canFocus = true }.testTag("capsule_photo_close"),
                    tint = HoldColors.Paper)
            }
            // Whole available stage, no percentage constraint. Chrome never
            // covers an edge of the original, including tall images/landscape.
            HorizontalPager(state = pager, modifier = Modifier.fillMaxWidth().weight(1f)
                .testTag("capsule_photo_pager").graphicsLayer {
                    val progress = if (motion == AstraMotionSpec.Resolved.FULL) arrival.value else 1f
                    alpha = .9f + .1f * progress
                    scaleX = .987f + .013f * progress
                    scaleY = scaleX
                }, key = { photoIds[it] }) { index ->
                val photoId = photoIds[index]
                if (videoPosterId != null && videoFilm != null && photoId == videoPosterId) {
                    CarouselVideoPage(
                        poster = images.getValue(photoId),
                        film = videoFilm,
                        durationMs = videoDurationMs,
                        active = pager.currentPage == index,
                        cardSound = cardSound,
                        index = index,
                    )
                } else {
                    Image(images.getValue(photoId),
                        contentDescription = stringResource(R.string.create_photo_selection_label, index + 1, photoIds.size),
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize().testTag("capsule_original_photo_$index"))
                }
            }
            Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 12.dp),
                horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                HoldIconButton(R.drawable.ic_previous, previousLabel, { move(-1) }, Modifier.testTag("capsule_photo_previous"),
                    enabled = destination > 0, tint = HoldColors.Paper)
                Text("${pager.settledPage + 1} / ${photoIds.size}", color = HoldColors.Paper,
                    modifier = Modifier.testTag("capsule_photo_page_count").semantics { contentDescription = positionLabel })
                HoldIconButton(R.drawable.ic_next, nextLabel, { move(1) }, Modifier.testTag("capsule_photo_next"),
                    enabled = destination < photoIds.lastIndex, tint = HoldColors.Paper)
            }
        }
    }
}

/**
 * Full-screen video square page inside the original-photo carousel: shows the
 * first frame with a quiet play mark, plays the in-memory MP4 with sound only
 * after a tap, pauses (and frees audio focus) when swiped away, supports
 * tap-to-pause/resume and a clean scrub slider underneath. Never wipes [film]
 * because the capsule presentation owns its lifetime.
 */
@Composable
private fun CarouselVideoPage(
    poster: ImageBitmap,
    film: VoiceSound,
    durationMs: Int,
    active: Boolean,
    cardSound: CardSound?,
    index: Int,
) {
    val soundOwner = remember(film) { Any() }
    var player by remember(film) { mutableStateOf<MediaPlayer?>(null) }
    var activeSurface by remember(film) { mutableStateOf<Surface?>(null) }
    var prepared by remember(film) { mutableStateOf(false) }
    var showing by remember(film) { mutableStateOf(false) }
    var playing by remember(film) { mutableStateOf(false) }
    var totalMs by remember(film, durationMs) { mutableIntStateOf(durationMs.coerceAtLeast(1)) }
    var positionMs by remember(film) { mutableIntStateOf(0) }
    var scrubbing by remember(film) { mutableStateOf(false) }
    var scrubMs by remember(film) { mutableFloatStateOf(0f) }

    fun pausePlayback() {
        runCatching {
            player?.takeIf { it.isPlaying }?.pause()
            player?.let { if (prepared) positionMs = it.currentPosition.coerceAtLeast(0) }
        }
        cardSound?.release(soundOwner)
        playing = false
    }

    fun startPlayback() {
        val current = player ?: return
        if (!prepared) return
        cardSound?.claim(soundOwner) { pausePlayback() }
        runCatching {
            current.setVolume(1f, 1f)
            current.start()
            playing = true
        }.onFailure {
            playing = false
            cardSound?.release(soundOwner)
        }
    }

    fun attachSurface(surface: Surface) {
        activeSurface?.release()
        activeSurface = surface
        val existing = player
        if (existing != null) {
            runCatching { existing.setSurface(surface) }
            return
        }
        if (film.size <= 0) return
        val created = MediaPlayer()
        player = created
        runCatching {
            created.setDataSource(object : MediaDataSource() {
                override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int =
                    film.read(position, buffer, offset, size)

                override fun getSize(): Long = film.size.toLong()

                override fun close() = Unit
            })
            created.setSurface(surface)
            created.setVolume(1f, 1f)
            created.isLooping = true
            created.setOnInfoListener { _, what, _ ->
                if (what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) showing = true
                false
            }
            created.setOnPreparedListener { mp ->
                prepared = true
                val measured = runCatching { mp.duration }.getOrDefault(0)
                if (measured > 0) totalMs = measured
                // Never autoplay: the poster stays until the viewer taps.
            }
            created.setOnErrorListener { _, _, _ ->
                playing = false
                cardSound?.release(soundOwner)
                true
            }
            created.prepareAsync()
        }.onFailure {
            runCatching { created.release() }
            if (player === created) player = null
        }
    }

    // Playback starts only on a tap; swiping away always pauses and frees audio focus.
    LaunchedEffect(active, prepared) {
        if (!active) pausePlayback()
    }

    LaunchedEffect(player, playing, scrubbing) {
        while (playing && !scrubbing) {
            val current = player ?: break
            positionMs = runCatching { current.currentPosition }.getOrDefault(positionMs).coerceIn(0, totalMs)
            delay(60)
        }
    }

    DisposableEffect(film) {
        onDispose {
            cardSound?.release(soundOwner)
            runCatching { player?.release() }
            player = null
            runCatching { activeSurface?.release() }
            activeSurface = null
        }
    }

    val toggleLabel = stringResource(when {
        playing -> R.string.capsule_video_pause
        positionMs > 0 -> R.string.capsule_video_resume
        else -> R.string.capsule_video_watch
    })
    val shownMs = if (scrubbing) scrubMs.toInt() else positionMs
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp)
            .testTag("capsule_original_video_$index"),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1f)
                .clip(RoundedCornerShape(10.dp))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    role = Role.Button,
                    onClickLabel = toggleLabel,
                ) {
                    if (playing) pausePlayback() else startPlayback()
                }
                .semantics { contentDescription = toggleLabel }
                .testTag("capsule_carousel_video_surface"),
        ) {
            Image(
                bitmap = poster,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
            AndroidView(
                factory = { context ->
                    TextureView(context).apply {
                        surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                            override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
                                attachSurface(Surface(texture))
                            }

                            override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) = Unit

                            override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
                                runCatching { player?.setSurface(null) }
                                activeSurface?.release()
                                activeSurface = null
                                return true
                            }

                            override fun onSurfaceTextureUpdated(texture: SurfaceTexture) = Unit
                        }
                    }
                },
                modifier = Modifier.fillMaxSize().alpha(if (showing) 1f else 0f),
            )
            if (!playing) {
                Canvas(Modifier.fillMaxSize()) {
                    val cx = size.width / 2f
                    val cy = size.height / 2f
                    val r = 28.dp.toPx()
                    drawCircle(Color(0x99000000), radius = r, center = Offset(cx, cy))
                    val tri = Path().apply {
                        moveTo(cx - r * .28f, cy - r * .42f)
                        lineTo(cx + r * .46f, cy)
                        lineTo(cx - r * .28f, cy + r * .42f)
                        close()
                    }
                    drawPath(tri, Color.White)
                }
            }
        }
        Spacer(Modifier.height(14.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            val timeStyle = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 12.sp, color = HoldColors.Paper)
            Text(formatClock(shownMs), style = timeStyle)
            Slider(
                value = shownMs.toFloat().coerceIn(0f, totalMs.toFloat()),
                onValueChange = { next ->
                    scrubbing = true
                    scrubMs = next
                },
                onValueChangeFinished = {
                    val target = scrubMs.toInt().coerceIn(0, totalMs)
                    positionMs = target
                    runCatching { if (prepared) player?.seekTo(target) }
                    scrubbing = false
                },
                valueRange = 0f..totalMs.toFloat(),
                colors = SliderDefaults.colors(
                    thumbColor = HoldColors.Paper,
                    activeTrackColor = HoldColors.Paper,
                    inactiveTrackColor = HoldColors.Paper.copy(alpha = 0.28f),
                ),
                modifier = Modifier.weight(1f).testTag("capsule_carousel_video_slider"),
            )
            Text(formatClock(totalMs), style = timeStyle)
        }
    }
}

private fun formatClock(ms: Int): String {
    val s = (ms.coerceAtLeast(0)) / 1000
    return "%d:%02d".format(s / 60, s % 60)
}
