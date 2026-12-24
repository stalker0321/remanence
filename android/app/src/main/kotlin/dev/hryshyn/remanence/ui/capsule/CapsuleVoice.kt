package dev.hryshyn.remanence.ui.capsule

import android.media.MediaDataSource
import android.media.MediaPlayer
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.collage.SongBand
import dev.hryshyn.remanence.ui.collage.bandDress
import kotlinx.coroutines.delay
import kotlin.math.min

/**
 * A received voice note's decrypted MP4 (ADR-021). It lives in memory only:
 * the player reads it through a [MediaDataSource], nothing is written to
 * disk, and [wipe] zeroes it when the card closes.
 */
class VoiceSound(bytes: ByteArray) {
    private val lock = Any()
    private val held = bytes
    private var wiped = false

    internal val size: Int
        get() = synchronized(lock) { if (wiped) 0 else held.size }

    internal fun read(position: Long, buffer: ByteArray, offset: Int, size: Int): Int = synchronized(lock) {
        if (wiped || position < 0L || position >= held.size || size < 0) return@synchronized -1
        val count = min(size.toLong(), held.size - position).toInt()
        System.arraycopy(held, position.toInt(), buffer, offset, count)
        count
    }

    /** An owned copy, for the whole-postcard archive. */
    internal fun copy(): ByteArray = synchronized(lock) {
        if (wiped) ByteArray(0) else held.copyOf()
    }

    fun wipe() = synchronized(lock) {
        wiped = true
        held.fill(0)
    }

    override fun toString(): String = "VoiceSound(<redacted>)"
}

/** Plays and pauses one voice note; [playing] and [progress] drive the band. */
interface VoicePlayer {
    val playing: Boolean
    val progress: Float get() = 0f

    fun toggle()

    fun pause() {}

    fun release()
}

/**
 * The platform player over the in-memory sound; prepared on the first press.
 * Starting it claims the card's sound, so the video square goes quiet.
 */
internal class MediaVoicePlayer(
    private val sound: VoiceSound,
    private val card: CardSound = CardSound(),
    private val fallbackDurationMs: Int = 0,
) : VoicePlayer {
    override var playing by mutableStateOf(false)
        private set
    override var progress by mutableFloatStateOf(0f)
        private set

    private var player: MediaPlayer? = null
    private var prepared = false

    fun tick() {
        val current = player ?: return
        if (!prepared || !playing) return
        val total = runCatching { current.duration }.getOrDefault(0).takeIf { it > 0 } ?: fallbackDurationMs
        if (total <= 0) return
        val pos = runCatching { current.currentPosition }.getOrDefault(0).coerceAtLeast(0)
        progress = (pos.toFloat() / total.toFloat()).coerceIn(0f, 1f)
    }

    override fun toggle() {
        val current = player ?: run {
            if (sound.size <= 0) return
            val created = MediaPlayer()
            try {
                created.setDataSource(object : MediaDataSource() {
                    override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int =
                        sound.read(position, buffer, offset, size)

                    override fun getSize(): Long = sound.size.toLong()

                    override fun close() = Unit
                })
                created.setOnPreparedListener {
                    prepared = true
                    card.claim(this) { pause() }
                    runCatching {
                        it.start()
                        playing = true
                    }.onFailure {
                        playing = false
                        card.release(this)
                    }
                }
                created.setOnCompletionListener {
                    runCatching { it.seekTo(0) }
                    card.release(this)
                    playing = false
                    progress = 0f
                }
                created.setOnErrorListener { _, _, _ ->
                    // A failed player never recovers: drop it, so the next press starts afresh.
                    release()
                    true
                }
                player = created
                created.prepareAsync()
            } catch (_: Exception) {
                runCatching { created.release() }
                player = null
                prepared = false
                playing = false
                card.release(this)
            }
            return
        }
        if (!prepared) return
        if (runCatching { current.isPlaying }.getOrDefault(false)) {
            pause()
        } else {
            card.claim(this) { pause() }
            runCatching {
                current.start()
                playing = true
            }.onFailure {
                playing = false
                card.release(this)
            }
        }
    }

    override fun pause() {
        runCatching { player?.takeIf { it.isPlaying }?.pause() }
        card.release(this)
        playing = false
    }

    override fun release() {
        card.release(this)
        runCatching { player?.release() }
        player = null
        prepared = false
        playing = false
        progress = 0f
    }
}

/** One player per open sound, paused when backgrounded and released when the card leaves the screen. */
@Composable
internal fun rememberVoicePlayer(
    sound: VoiceSound,
    card: CardSound = remember { CardSound() },
    durationMs: Int = 0,
    create: (VoiceSound) -> VoicePlayer = { MediaVoicePlayer(it, card, durationMs) },
): VoicePlayer {
    val player = remember(sound) { create(sound) }
    val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    DisposableEffect(player, lifecycleOwner) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_PAUSE || event == androidx.lifecycle.Lifecycle.Event.ON_STOP) {
                player.pause()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            player.release()
        }
    }
    LaunchedEffect(player, player.playing) {
        while (player.playing) {
            (player as? MediaVoicePlayer)?.tick()
            delay(60)
        }
    }
    return player
}

/**
 * The whole band is the button (ADR-021 §5), the way the whole note turns the
 * card. The card draws the play glyph; while the sound plays, a pause glyph in
 * the same form covers it. The site's `VoiceBand` is the same rule.
 */
@Composable
internal fun VoiceBand(scene: CollageRenderer.Scene, player: VoicePlayer) {
    val music = scene.music ?: return
    val band = music.band ?: return
    val label = stringResource(if (player.playing) R.string.capsule_voice_pause else R.string.capsule_voice_listen)
    val ink = Color(music.color)
    val ground = Color(music.background)
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val scale = maxWidth.value / scene.canvasWidth
        val r = music.region
        Box(
            Modifier
                .absoluteOffset((r.x * scale).dp, (r.y * scale).dp)
                .size((r.width * scale).dp, (r.height * scale).dp)
                .bandDress(scene)
                .clipToBounds()
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    role = Role.Button,
                    onClickLabel = label,
                    onClick = player::toggle,
                )
                .semantics {
                    contentDescription = label
                    selected = player.playing
                }
                .testTag("capsule_voice_band"),
        ) {
            if ((player.playing || player.progress > 0f) && band.bars.isNotEmpty()) {
                val fillGround = if (ground.alpha < 0.99f) Color(scene.paper) else ground
                val progress = player.progress.coerceIn(0f, 1f)
                Canvas(
                    Modifier
                        .fillMaxSize()
                        .testTag("capsule_voice_progress"),
                ) {
                    val sx = size.width / r.width
                    val sy = size.height / r.height
                    val padX = 1.5f * sx
                    val padY = 1.5f * sy
                    val minX = band.bars.minOf { it.x - r.x } * sx - padX
                    val minY = band.bars.minOf { it.y - r.y } * sy - padY
                    val maxX = band.bars.maxOf { it.x + it.width - r.x } * sx + padX
                    val maxY = band.bars.maxOf { it.y + it.height - r.y } * sy + padY
                    drawRect(
                        color = fillGround,
                        topLeft = Offset(minX, minY),
                        size = Size((maxX - minX).coerceAtLeast(0f), (maxY - minY).coerceAtLeast(0f)),
                    )
                    val total = band.bars.size
                    band.bars.forEachIndexed { index, bar ->
                        val bx = (bar.x - r.x) * sx
                        val by = (bar.y - r.y) * sy
                        val bw = bar.width * sx
                        val bh = bar.height * sy
                        val filled = (progress * total - index).coerceIn(0f, 1f)
                        val barColor = ink.copy(alpha = 0.28f + 0.72f * filled)
                        drawRoundRect(
                            color = barColor,
                            topLeft = Offset(bx, by),
                            size = Size(bw, bh),
                            cornerRadius = CornerRadius(min(bw, bh) / 2f),
                        )
                    }
                }
            }
            if (player.playing) {
                val play = band.play
                Canvas(
                    Modifier
                        .absoluteOffset(((play.x - r.x) * scale).dp, ((play.y - r.y) * scale).dp)
                        .size((play.width * scale).dp, (play.height * scale).dp)
                        .testTag("capsule_voice_pause"),
                ) {
                    val center = Offset(size.width / 2f, size.height / 2f)
                    val radius = min(size.width, size.height) / 2f
                    when (band.playStyle) {
                        SongBand.PlayStyle.CIRCLE -> {
                            drawCircle(ink, radius, center)
                            pauseBars(radius * .75f, ground)
                        }
                        SongBand.PlayStyle.RING -> {
                            drawCircle(ground, radius, center)
                            drawCircle(ink, radius - scale, center, style = Stroke(width = 2f * scale))
                            pauseBars(radius * .75f, ink)
                        }
                        SongBand.PlayStyle.GLYPH -> {
                            drawRect(ground)
                            pauseBars(min(size.width, size.height), ink)
                        }
                    }
                }
            }
        }
    }
}

/** Two bars in a centred square of [side] px. */
private fun DrawScope.pauseBars(side: Float, color: Color) {
    val top = size.height / 2f - side / 2f
    val bar = side * .3f
    val corner = CornerRadius(bar * .25f)
    drawRoundRect(color, Offset(size.width / 2f - side * .4f, top), Size(bar, side), corner)
    drawRoundRect(color, Offset(size.width / 2f + side * .1f, top), Size(bar, side), corner)
}
