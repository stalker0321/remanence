package dev.hryshyn.remanence.ui.create

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.SurfaceTexture
import android.media.MediaDataSource
import android.media.MediaPlayer
import android.view.Surface
import android.view.TextureView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface as ComposeSurface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.core.content.ContextCompat
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.crypto.ManifestVideo
import dev.hryshyn.remanence.ui.capsule.VoiceSound
import dev.hryshyn.remanence.ui.collage.SongBand
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.rememberRemanenceHaptics
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * The video square in the photo step (ADR-021, the owner's look of 23
 * November): it takes one photo's place. "Record a video" opens the front
 * camera in a square viewfinder; tap to start, tap to stop, at most 30 s; the
 * first frame joins the photos. Never a file from the gallery.
 */
@Composable
internal fun VideoDraft(
    video: RecordedVideo?,
    onVideo: (RecordedVideo?) -> Unit,
    photosFull: Boolean,
    enabled: Boolean,
    previewRequested: Boolean = false,
    onPreviewDismissed: () -> Unit = {},
    /** Sits beside "+ video" in the tray's action row; hidden while the camera is open. */
    leading: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit = {},
    /** Draws "record a video" in the caller's look; the default is the outlined button. */
    recordButton: (@Composable androidx.compose.foundation.layout.RowScope.(open: () -> Unit, enabled: Boolean) -> Unit)? = null,
    /** False keeps the dialogs and camera mounted but draws no action row (a full tray). */
    actionsVisible: Boolean = true,
) {
    val context = LocalContext.current
    var shooting by remember { mutableStateOf(false) }
    var previewing by remember { mutableStateOf(false) }
    var failure by rememberSaveable { mutableStateOf<Int?>(null) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        if (granted.values.all { it }) shooting = true else failure = R.string.video_denied
    }
    val open = {
        failure = null
        previewing = false
        onPreviewDismissed()
        val needed = arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO)
        if (needed.all { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }) {
            shooting = true
        } else {
            permission.launch(needed)
        }
    }

    if (video != null && (previewing || previewRequested)) {
        VideoPreviewDialog(
            video = video,
            onDismiss = {
                previewing = false
                onPreviewDismissed()
            },
            onRerecord = open,
            onDelete = {
                previewing = false
                onPreviewDismissed()
                onVideo(null)
            },
        )
    }

    // The square is shot in its own sheet, like the text and the sound (owner, 15 December 2026).
    if (shooting) {
        androidx.compose.ui.window.Dialog(
            onDismissRequest = { shooting = false },
            properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
        ) {
            // The sheet brings its own scrim.
            (androidx.compose.ui.platform.LocalView.current.parent as? androidx.compose.ui.window.DialogWindowProvider)
                ?.window?.setDimAmount(0f)
            ContentSheet(onDismiss = { shooting = false }, tag = "video_sheet") {
                Row(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(stringResource(R.string.content_record_video), style = MaterialTheme.typography.headlineSmall,
                        color = HoldColors.Ink, modifier = Modifier.weight(1f))
                    dev.hryshyn.remanence.ui.hold.HoldIconButton(R.drawable.ic_close, stringResource(R.string.hold_close),
                        { shooting = false }, Modifier.testTag("video_sheet_close"))
                }
                VideoCamera(
                    onVideo = { taken ->
                        shooting = false
                        onVideo(taken)
                    },
                    onFailure = { reason ->
                        shooting = false
                        failure = reason
                    },
                    onCancel = { shooting = false },
                )
                Spacer(Modifier.height(8.dp))
            }
        }
    }
    Column(Modifier.fillMaxWidth().testTag("video_draft")) {
        when {
            // The tile in the media tray carries preview and explicit remove.
            !actionsVisible -> Unit
            video != null -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { leading() }
            recordButton != null -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                leading()
                recordButton(open, enabled && !photosFull)
            }
            else -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                leading()
                OutlinedButton(onClick = open, enabled = enabled && !photosFull,
                    modifier = Modifier.weight(1f).testTag("video_record")) {
                    Box(Modifier.size(10.dp).clip(CircleShape).background(RecordRed))
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.content_add_video))
                }
            }
        }
        run {
            val hint = failure ?: if (photosFull && video == null && actionsVisible) R.string.video_photos_full else null
            if (hint != null) Spacer(Modifier.height(6.dp))
            if (hint != null) Text(
                stringResource(hint),
                color = if (failure != null) MaterialTheme.colorScheme.error else HoldColors.Muted,
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.testTag(if (failure != null) "video_failure" else "video_hint"),
            )
        }
    }
}

@Composable
private fun VideoCamera(onVideo: (RecordedVideo) -> Unit, onFailure: (Int) -> Unit, onCancel: () -> Unit) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    val haptics = rememberRemanenceHaptics()
    val recorder = remember { VideoSquareRecorder(context) }
    val view = remember { PreviewView(context).apply { scaleType = PreviewView.ScaleType.FILL_CENTER } }
    var ready by remember { mutableStateOf(false) }
    var recording by remember { mutableStateOf(false) }
    var measuring by remember { mutableStateOf(false) }
    var elapsed by remember { mutableLongStateOf(0L) }
    var facing by remember { mutableStateOf(CameraFacing.Front) }
    var canFlip by remember { mutableStateOf(false) }

    fun stop() {
        if (!recording) return
        recording = false
        measuring = true
        scope.launch {
            try {
                onVideo(recorder.finish())
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: VideoSquareRecorder.VideoTooLarge) {
                onFailure(R.string.video_too_large)
            } catch (_: VideoSquareRecorder.VideoTooShort) {
                onFailure(R.string.video_too_short)
            } catch (_: Exception) {
                onFailure(R.string.video_failed)
            } finally {
                measuring = false
            }
        }
        haptics.perform(HapticCue.Shutter)
    }

    LaunchedEffect(Unit) {
        try {
            recorder.open(owner, view.surfaceProvider, VideoSquareRecorder.rotationOf(context))
            facing = recorder.facing
            canFlip = recorder.canFlip
            ready = true
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            onFailure(R.string.video_failed)
        }
    }
    LaunchedEffect(recording) {
        while (recording) {
            elapsed = recorder.elapsedMs
            delay(250)
        }
    }
    // Leaving the step drops a take in progress and frees the camera.
    DisposableEffect(Unit) { onDispose { recorder.close() } }

    Column(Modifier.fillMaxWidth().testTag("video_camera"), horizontalAlignment = Alignment.CenterHorizontally) {
        // The viewfinder takes what the controls leave: on a short or landscape screen it shrinks.
        Box(Modifier.weight(1f, fill = false).fillMaxWidth(.82f), contentAlignment = Alignment.Center) {
            Box(Modifier.aspectRatio(1f).clip(RoundedCornerShape(8.dp)).background(Color(0xFF1E2130))) {
                AndroidView(factory = { view }, modifier = Modifier.fillMaxSize())
                Canvas(Modifier.fillMaxSize()) { viewfinder(if (recording) RecordRed else Color.White) }
                if (flipVisible(ready, canFlip, recording, measuring)) {
                    FlipCameraButton(
                        facing = facing,
                        onClick = {
                            try {
                                facing = recorder.flip()
                                haptics.perform(HapticCue.Tick)
                            } catch (_: Exception) {
                                onFailure(R.string.video_failed)
                            }
                        },
                        modifier = Modifier.align(Alignment.TopEnd).padding(6.dp),
                    )
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (recording) {
                Button(onClick = ::stop, modifier = Modifier.testTag("video_stop")) {
                    Box(Modifier.size(10.dp).clip(RoundedCornerShape(2.dp)).background(HoldColors.OnAccent))
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.video_stop))
                }
            } else {
                Button(
                    onClick = {
                        // Before the take starts, so the click is not on its sound.
                        haptics.perform(HapticCue.Shutter)
                        try {
                            recorder.record(onLimit = { stop() })
                            elapsed = 0L
                            recording = true
                        } catch (_: Exception) {
                            onFailure(R.string.video_failed)
                        }
                    },
                    enabled = ready && !measuring,
                    modifier = Modifier.testTag("video_start"),
                ) {
                    Box(Modifier.size(10.dp).clip(CircleShape).background(RecordRed))
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.video_start))
                }
            }
            Text(
                stringResource(R.string.voice_elapsed, clock(elapsed), SongBand.voiceLength(ManifestVideo.MAX_MS)),
                style = MaterialTheme.typography.bodyMedium, color = HoldColors.Ink, modifier = Modifier.testTag("video_elapsed"),
            )
            if (!recording && !measuring) {
                TextButton(onClick = onCancel, modifier = Modifier.testTag("video_cancel")) {
                    Text(stringResource(R.string.video_cancel))
                }
            }
        }
    }
}

/** The flip is offered once the camera is open, with two cameras, before a take starts. */
internal fun flipVisible(ready: Boolean, canFlip: Boolean, recording: Boolean, measuring: Boolean): Boolean =
    ready && canFlip && !recording && !measuring

/** A small round button over the viewfinder's corner; it names the camera it switches to. */
@Composable
internal fun FlipCameraButton(facing: CameraFacing, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val label = stringResource(if (facing == CameraFacing.Front) R.string.video_flip_to_back else R.string.video_flip_to_front)
    Box(
        modifier
            .size(44.dp)
            .clip(CircleShape)
            .background(Color(0x66000000))
            .clickable(onClickLabel = label, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label }
            .testTag("video_flip"),
        contentAlignment = Alignment.Center,
    ) {
        Text("\u21C4", color = Color.White, style = MaterialTheme.typography.titleMedium)
    }
}

internal val RecordRed = Color(0xFFFF3B30)

/** Whole seconds elapsed, from 0:00 (the band's length rounds up to at least 0:01). */
private fun clock(ms: Long): String {
    val seconds = (ms / 1000).toInt()
    return "${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}"
}

/** The viewfinder corners the card draws over the video square. */
internal fun DrawScope.viewfinder(color: Color) {
    val stroke = 2.2.dp.toPx()
    val inset = size.width * .07f
    val arm = size.width * .12f
    listOf(
        Offset(inset, inset) to Offset(1f, 1f),
        Offset(size.width - inset, inset) to Offset(-1f, 1f),
        Offset(size.width - inset, size.height - inset) to Offset(-1f, -1f),
        Offset(inset, size.height - inset) to Offset(1f, -1f),
    ).forEach { (at, direction) ->
        val path = Path().apply {
            moveTo(at.x, at.y + direction.y * arm)
            lineTo(at.x, at.y)
            lineTo(at.x + direction.x * arm, at.y)
        }
        drawPath(path, Color(0x55000000), style = Stroke(stroke + 1.5f, cap = StrokeCap.Square))
        drawPath(path, color, style = Stroke(stroke, cap = StrokeCap.Square))
    }
}

/**
 * In-memory preview of the recorded video square before sealing. Plays with
 * sound inside a 1:1 viewfinder frame; tapping pauses or resumes playback;
 * the owned [VoiceSound] copy is wiped as soon as the dialog closes.
 */
@Composable
private fun VideoPreviewDialog(
    video: RecordedVideo,
    onDismiss: () -> Unit,
    onRerecord: () -> Unit,
    onDelete: () -> Unit,
) {
    val sound = remember(video.sha256Hex) { VoiceSound(video.film()) }
    var player by remember(sound) { mutableStateOf<MediaPlayer?>(null) }
    var activeSurface by remember(sound) { mutableStateOf<Surface?>(null) }
    var prepared by remember(sound) { mutableStateOf(false) }
    var playing by remember(sound) { mutableStateOf(false) }
    var elapsedMs by remember(sound) { mutableIntStateOf(0) }
    var failed by remember(sound) { mutableStateOf(false) }

    fun attachSurface(surface: Surface) {
        activeSurface?.release()
        activeSurface = surface
        val existing = player
        if (existing != null) {
            runCatching { existing.setSurface(surface) }
            return
        }
        val created = MediaPlayer()
        player = created
        runCatching {
            created.setDataSource(object : MediaDataSource() {
                override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int =
                    sound.read(position, buffer, offset, size)

                override fun getSize(): Long = sound.size.toLong()

                override fun close() = Unit
            })
            created.setSurface(surface)
            created.setVolume(1f, 1f)
            created.isLooping = true
            created.setOnPreparedListener {
                prepared = true
                runCatching {
                    it.start()
                    playing = true
                }.onFailure { failed = true }
            }
            created.setOnErrorListener { _, _, _ ->
                playing = false
                failed = true
                true
            }
            created.prepareAsync()
        }.onFailure {
            failed = true
            runCatching { created.release() }
            if (player === created) player = null
        }
    }

    fun togglePlayback() {
        val current = player ?: return
        if (!prepared) return
        runCatching {
            if (playing) {
                if (current.isPlaying) current.pause()
                elapsedMs = current.currentPosition
                playing = false
            } else {
                current.start()
                playing = true
            }
        }
    }

    LaunchedEffect(player, playing) {
        while (playing) {
            val current = player ?: break
            elapsedMs = runCatching { current.currentPosition }.getOrDefault(elapsedMs)
            delay(100)
        }
    }

    DisposableEffect(sound) {
        onDispose {
            runCatching { player?.release() }
            player = null
            runCatching { activeSurface?.release() }
            activeSurface = null
            sound.wipe()
        }
    }

    Dialog(onDismissRequest = onDismiss) {
        ComposeSurface(
            shape = RoundedCornerShape(16.dp),
            color = HoldColors.Paper,
            modifier = Modifier.fillMaxWidth().testTag("video_preview_dialog"),
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color(0xFF1E2130))
                        .clickable { togglePlayback() }
                        .testTag("video_preview_surface"),
                ) {
                    AndroidView(
                        factory = { context ->
                            TextureView(context).apply {
                                isOpaque = false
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
                        modifier = Modifier.fillMaxSize(),
                    )
                    Canvas(Modifier.fillMaxSize()) {
                        viewfinder(Color.White)
                        if (prepared && !playing) {
                            val center = Offset(size.width / 2f, size.height / 2f)
                            val radius = (size.minDimension * 0.14f).coerceIn(22.dp.toPx(), 34.dp.toPx())
                            drawCircle(Color(0x88000000), radius = radius, center = center)
                            val tri = radius * 0.45f
                            val playPath = Path().apply {
                                moveTo(center.x - tri * 0.55f, center.y - tri)
                                lineTo(center.x - tri * 0.55f, center.y + tri)
                                lineTo(center.x + tri, center.y)
                                close()
                            }
                            drawPath(playPath, Color.White)
                        }
                        if (video.durationMs > 0) {
                            val progress = (elapsedMs.toFloat() / video.durationMs.toFloat()).coerceIn(0f, 1f)
                            val barHeight = 3.dp.toPx()
                            drawRect(Color(0x44FFFFFF), Offset(0f, size.height - barHeight), Size(size.width, barHeight))
                            drawRect(Color.White, Offset(0f, size.height - barHeight), Size(size.width * progress, barHeight))
                        }
                    }
                    Row(
                        modifier = Modifier
                            .align(Alignment.TopStart)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box(Modifier.size(8.dp).clip(CircleShape).background(RecordRed))
                        Text(
                            text = if (elapsedMs > 0) clock(elapsedMs.toLong()) else SongBand.voiceLength(video.durationMs),
                            color = Color.White,
                            style = MaterialTheme.typography.labelMedium,
                        )
                    }
                }
                if (failed) {
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = stringResource(R.string.video_failed),
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                Spacer(Modifier.height(12.dp))
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
                ) {
                    OutlinedButton(onClick = onRerecord, modifier = Modifier.testTag("video_preview_rerecord")) {
                        Text(stringResource(R.string.video_rerecord))
                    }
                    TextButton(onClick = onDelete, modifier = Modifier.testTag("video_preview_delete")) {
                        Text(stringResource(R.string.video_delete))
                    }
                    Button(onClick = onDismiss, modifier = Modifier.testTag("video_preview_close")) {
                        Text(stringResource(R.string.video_close))
                    }
                }
            }
        }
    }
}
