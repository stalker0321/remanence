package dev.hryshyn.remanence.ui.capsule

import android.graphics.Bitmap
import android.graphics.SurfaceTexture
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaDataSource
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLExt
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLUtils
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.view.Surface
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext

/** The size of every picture and film that leaves the app: a phone's whole screen, as stories take it. */
internal const val STORY_WIDTH = 1080
internal const val STORY_HEIGHT = 1920

/**
 * Where the video square sits in the 1080×1920 story. The site's `storySlot`
 * is the same rule (`protocol/fixtures/story-slot-v1.json`).
 */
internal data class StorySlot(
    /** The square's frame in story pixels, before its turn. */
    val frame: Box,
    /** The clockwise turn about the frame's middle. */
    val rotationDeg: Double,
    /** The visible part of the film's square, 0 to 1: the poster's own crop and zoom. */
    val window: Box,
    /** The layout prints in black and white, so its film does too. */
    val mono: Boolean = false,
) {
    data class Box(val x: Double, val y: Double, val width: Double, val height: Double)

    /**
     * Four corners (top left, top right, bottom left, bottom right) as story
     * x, y and film u, v, both from the top left. A pixel wider than the frame,
     * so its smoothed edge never shows what is behind the film. The poster is
     * the middle square of a film [filmWidth] by [filmHeight].
     */
    fun corners(filmWidth: Int, filmHeight: Int): FloatArray {
        val side = min(filmWidth, filmHeight).toDouble()
        val angle = Math.toRadians(rotationDeg)
        val cx = frame.x + frame.width / 2
        val cy = frame.y + frame.height / 2
        val out = FloatArray(16)
        for (i in 0 until 4) {
            val x = if (i % 2 == 0) frame.x - 1 else frame.x + frame.width + 1
            val y = if (i < 2) frame.y - 1 else frame.y + frame.height + 1
            val u = window.x + (x - frame.x) / frame.width * window.width
            val v = window.y + (y - frame.y) / frame.height * window.height
            out[i * 4] = (cx + (x - cx) * cos(angle) - (y - cy) * sin(angle)).toFloat()
            out[i * 4 + 1] = (cy + (x - cx) * sin(angle) + (y - cy) * cos(angle)).toFloat()
            out[i * 4 + 2] = (((filmWidth - side) / 2 + u * side) / filmWidth).toFloat()
            out[i * 4 + 3] = (((filmHeight - side) / 2 + v * side) / filmHeight).toFloat()
        }
        return out
    }

    companion object {
        /** Null when the card has no such photo. [posterSide] is the poster's side in its own pixels. */
        fun of(scene: CollageRenderer.Scene, posterContentId: String, posterSide: Int): StorySlot? {
            val photo = scene.photos.firstOrNull { it.contentId == posterContentId } ?: return null
            if (posterSide < 1) return null
            val scale = STORY_WIDTH.toDouble() / scene.canvasWidth
            val tile = photo.destination
            val side = posterSide.toDouble()
            return StorySlot(
                frame = Box(tile.x * scale, tile.y * scale, tile.width * scale, tile.height * scale),
                rotationDeg = photo.rotationDeg,
                window = photo.source.let { Box(it.x / side, it.y / side, it.width / side, it.height / side) },
                mono = photo.mono,
            )
        }
    }
}

/** How many times the film plays: a take under 3 s is repeated up to about 6 (the site's `storyPasses`). */
internal fun storyPasses(durationMs: Int): Int =
    if (durationMs >= 3_000) 1 else ceil(6_000.0 / durationMs.coerceAtLeast(1)).toInt()

/**
 * From a point of the upright film (u, v from its top left) to the decoder's
 * own picture in GL's bottom-up coordinates, for a film stored [rotation]
 * degrees off. Column-major, as GL takes it.
 */
internal fun uprightToStored(rotation: Int): FloatArray = when (((rotation % 360) + 360) % 360) {
    90 -> floatArrayOf(0f, 1f, 0f, 0f, 1f, 0f, 0f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 0f, 1f)
    180 -> floatArrayOf(-1f, 0f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 0f, 1f, 0f, 1f, 0f, 0f, 1f)
    270 -> floatArrayOf(0f, -1f, 0f, 0f, -1f, 0f, 0f, 0f, 0f, 0f, 1f, 0f, 1f, 1f, 0f, 1f)
    else -> floatArrayOf(1f, 0f, 0f, 0f, 0f, -1f, 0f, 0f, 0f, 0f, 1f, 0f, 0f, 1f, 0f, 1f)
}

/** A card's film for sharing: writes the MP4 into the file it is given, or throws. */
internal fun interface CapsuleStory {
    suspend fun write(target: File, onProgress: (Float) -> Unit)
}

/**
 * The shared story of a card with a video square: the card stands still and
 * only its square plays. The phone's own H.264 encoder draws every film frame
 * and lays the card, painted once with the square's frame left clear, over it;
 * the film's AAC sound is copied as it is. No sound but the film's is in it.
 */
internal object CapsuleStoryVideo {
    private const val MIME = "video/avc"
    private const val FPS = 30
    /** Enough for the small print to stay sharp. */
    private const val BITRATE = 10_000_000
    /** A film faster than about 30 a second loses the frames between. */
    private const val MIN_FRAME_US = 28_000L
    private const val WAIT_US = 5_000L
    /** No codec stays silent this long unless it is stuck. */
    private const val STUCK_MS = 10_000L

    /** [front] is the 1080×1920 card with the film's frame clear. Stops within a frame when cancelled. */
    suspend fun write(film: ByteArray, front: Bitmap, slot: StorySlot, durationMs: Int, target: File, onProgress: (Float) -> Unit) =
        withContext(Dispatchers.IO) {
            require(film.isNotEmpty() && durationMs > 0)
            require(front.width == STORY_WIDTH && front.height == STORY_HEIGHT)
            val context = coroutineContext
            Take(film, front, slot, durationMs, target, { context.ensureActive() }, onProgress).run()
        }

    private class FilmSource(private val bytes: ByteArray) : MediaDataSource() {
        override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
            if (position < 0 || position >= bytes.size) return -1
            val count = min(size.toLong(), bytes.size - position).toInt()
            System.arraycopy(bytes, position.toInt(), buffer, offset, count)
            return count
        }

        override fun getSize(): Long = bytes.size.toLong()
        override fun close() = Unit
    }

    /** One run on one thread. Everything opened is closed on every way out, last opened first. */
    private class Take(
        private val film: ByteArray,
        private val front: Bitmap,
        private val slot: StorySlot,
        durationMs: Int,
        private val target: File,
        private val checkActive: () -> Unit,
        private val onProgress: (Float) -> Unit,
    ) {
        private val opened = ArrayDeque<() -> Unit>()
        private val passes = storyPasses(durationMs)
        private val passUs = durationMs * 1000L
        private val info = MediaCodec.BufferInfo()
        private lateinit var encoder: MediaCodec
        private lateinit var muxer: MediaMuxer
        private var sound: SoundCopy? = null
        private var videoTrack = -1
        private var lastWrittenUs = -1L
        private var movedAt = SystemClock.elapsedRealtime()

        fun run() {
            try {
                encode()
            } finally {
                while (opened.isNotEmpty()) runCatching(opened.removeLast())
            }
        }

        private fun encode() {
            val extractor = MediaExtractor().also { opened += it::release }
            extractor.setDataSource(FilmSource(film))
            val source = checkNotNull(extractor.select("video/")) { "no picture in the film" }
            val rotation = source.int(MediaFormat.KEY_ROTATION, 0)
            // Turned here, so every phone's decoder gives the same stored picture.
            source.setInteger(MediaFormat.KEY_ROTATION, 0)
            val stored = source.getInteger(MediaFormat.KEY_WIDTH) to source.getInteger(MediaFormat.KEY_HEIGHT)
            val (width, height) = if (rotation % 180 == 0) stored else stored.second to stored.first

            val format = MediaFormat.createVideoFormat(MIME, STORY_WIDTH, STORY_HEIGHT).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                setInteger(MediaFormat.KEY_BIT_RATE, BITRATE)
                setInteger(MediaFormat.KEY_FRAME_RATE, FPS)
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
            }
            val name = checkNotNull(MediaCodecList(MediaCodecList.REGULAR_CODECS).findEncoderForFormat(format)) { "no encoder for 1080x1920" }
            encoder = MediaCodec.createByCodecName(name).also { opened += it::release }
            encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            val input = encoder.createInputSurface().also { opened += it::release }
            encoder.start()
            opened += encoder::stop

            muxer = MediaMuxer(target.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4).also { opened += it::release }
            sound = SoundCopy.open(film, passes, passUs)?.also { opened += it::release }

            val stage = Stage(input, front, slot.corners(width, height), uprightToStored(rotation), slot.mono)
            opened += stage::release
            stage.open()
            val decoder = MediaCodec.createDecoderByType(checkNotNull(source.getString(MediaFormat.KEY_MIME))).also { opened += it::release }
            decoder.configure(source, stage.filmSurface, null, 0)
            decoder.start()
            opened += decoder::stop

            var drawnUs = Long.MIN_VALUE / 2
            for (pass in 0 until passes) {
                if (pass > 0) {
                    extractor.seekTo(0, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
                    decoder.flush()
                }
                var fed = false
                var done = false
                while (!done) {
                    checkMoving()
                    if (!fed) {
                        val index = decoder.dequeueInputBuffer(WAIT_US)
                        if (index >= 0) {
                            val size = extractor.readSampleData(checkNotNull(decoder.getInputBuffer(index)), 0)
                            if (size < 0) {
                                decoder.queueInputBuffer(index, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                                fed = true
                            } else {
                                decoder.queueInputBuffer(index, 0, size, extractor.sampleTime, 0)
                                extractor.advance()
                            }
                        }
                    }
                    val index = decoder.dequeueOutputBuffer(info, WAIT_US)
                    if (index >= 0) {
                        moved()
                        done = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
                        val at = pass * passUs + info.presentationTimeUs
                        val show = info.size > 0 && at - drawnUs >= MIN_FRAME_US
                        decoder.releaseOutputBuffer(index, show)
                        if (show) {
                            stage.draw(at)
                            drawnUs = at
                            onProgress((at.toFloat() / (passes * passUs)).coerceIn(0f, .99f))
                        }
                    }
                    drain(toEnd = false)
                }
            }
            check(drawnUs >= 0) { "no frame came out of the film" }
            encoder.signalEndOfInputStream()
            drain(toEnd = true)
            check(videoTrack >= 0) { "the encoder gave nothing" }
            sound?.copyUpTo(muxer, Long.MAX_VALUE)
            muxer.stop() // writes the index; a file without it does not open
            onProgress(1f)
        }

        /** Hands what the encoder has ready to the file, with the sound up to the same moment. */
        private fun drain(toEnd: Boolean) {
            while (true) {
                val index = encoder.dequeueOutputBuffer(info, if (toEnd) WAIT_US else 0)
                when {
                    index == MediaCodec.INFO_TRY_AGAIN_LATER -> if (toEnd) checkMoving() else return
                    index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                        check(videoTrack < 0) { "the encoder changed its format" }
                        videoTrack = muxer.addTrack(encoder.outputFormat)
                        // A sound this phone cannot put in an MP4 is left out; the film is still shared.
                        if (sound?.join(muxer) == false) sound = null
                        muxer.start()
                        moved()
                    }
                    index >= 0 -> {
                        moved()
                        val config = info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0
                        if (!config && info.size > 0 && info.presentationTimeUs > lastWrittenUs) {
                            check(videoTrack >= 0)
                            muxer.writeSampleData(videoTrack, checkNotNull(encoder.getOutputBuffer(index)), info)
                            lastWrittenUs = info.presentationTimeUs
                            sound?.copyUpTo(muxer, lastWrittenUs)
                        }
                        val end = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
                        encoder.releaseOutputBuffer(index, false)
                        if (end) return
                    }
                }
            }
        }

        private fun moved() { movedAt = SystemClock.elapsedRealtime() }

        private fun checkMoving() {
            checkActive()
            check(SystemClock.elapsedRealtime() - movedAt < STUCK_MS) { "a codec is stuck" }
        }
    }

    /** The film's AAC track, copied sample by sample, once per pass. */
    private class SoundCopy(private val extractor: MediaExtractor, private val format: MediaFormat, private val passes: Int, private val passUs: Long) {
        private val buffer = ByteBuffer.allocateDirect(format.int(MediaFormat.KEY_MAX_INPUT_SIZE, 0).coerceIn(64 * 1024, 1024 * 1024))
        private val info = MediaCodec.BufferInfo()
        private var track = -1
        private var pass = 0
        private var lastUs = -1L

        fun join(muxer: MediaMuxer): Boolean = runCatching { track = muxer.addTrack(format) }.isSuccess

        fun copyUpTo(muxer: MediaMuxer, untilUs: Long) {
            while (pass < passes) {
                val sampleUs = extractor.sampleTime
                if (sampleUs < 0 || (sampleUs >= passUs && pass < passes - 1)) {
                    pass += 1
                    extractor.seekTo(0, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
                    continue
                }
                val at = pass * passUs + sampleUs
                if (at > untilUs) return
                val size = extractor.readSampleData(buffer, 0)
                if (size > 0 && at > lastUs) {
                    info.set(0, size, at, MediaCodec.BUFFER_FLAG_KEY_FRAME)
                    muxer.writeSampleData(track, buffer, info)
                    lastUs = at
                }
                extractor.advance()
            }
        }

        fun release() = extractor.release()

        companion object {
            /** Null when the film is silent or its sound is not AAC. */
            fun open(film: ByteArray, passes: Int, passUs: Long): SoundCopy? {
                val extractor = MediaExtractor()
                return runCatching {
                    extractor.setDataSource(FilmSource(film))
                    extractor.select(MediaFormat.MIMETYPE_AUDIO_AAC)?.let { SoundCopy(extractor, it, passes, passUs) }
                }.getOrNull().also { if (it == null) extractor.release() }
            }
        }
    }

    /** The encoder's surface: the film's frame below, the card with the clear frame above. */
    private class Stage(
        private val output: Surface,
        private val front: Bitmap,
        corners: FloatArray,
        private val upright: FloatArray,
        private val mono: Boolean,
    ) {
        private var display = EGL14.EGL_NO_DISPLAY
        private var context = EGL14.EGL_NO_CONTEXT
        private var surface = EGL14.EGL_NO_SURFACE
        private var thread: HandlerThread? = null
        private var texture: SurfaceTexture? = null
        private val arrived = Semaphore(0)
        private val textures = IntArray(2)
        private val transform = FloatArray(16)
        private val filmCorners = clip(corners)
        private val cardCorners = clip(
            floatArrayOf(
                0f, 0f, 0f, 0f, STORY_WIDTH.toFloat(), 0f, 1f, 0f,
                0f, STORY_HEIGHT.toFloat(), 0f, 1f, STORY_WIDTH.toFloat(), STORY_HEIGHT.toFloat(), 1f, 1f,
            ),
        )
        private var filmProgram = 0
        private var cardProgram = 0

        lateinit var filmSurface: Surface
            private set

        fun open() {
            display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
            check(display != EGL14.EGL_NO_DISPLAY && EGL14.eglInitialize(display, IntArray(1), 0, IntArray(1), 0)) { "no EGL" }
            val configs = arrayOfNulls<EGLConfig>(1)
            val wanted = intArrayOf(
                EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
                EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGL_RECORDABLE_ANDROID, 1, EGL14.EGL_NONE,
            )
            check(EGL14.eglChooseConfig(display, wanted, 0, configs, 0, 1, IntArray(1), 0) && configs[0] != null) { "no EGL config" }
            context = EGL14.eglCreateContext(display, configs[0], EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
            check(context != EGL14.EGL_NO_CONTEXT) { "no EGL context" }
            surface = EGL14.eglCreateWindowSurface(display, configs[0], output, intArrayOf(EGL14.EGL_NONE), 0)
            check(surface != EGL14.EGL_NO_SURFACE && EGL14.eglMakeCurrent(display, surface, surface, context)) { "no EGL surface" }

            filmProgram = program(FILM_FRAGMENT)
            cardProgram = program(CARD_FRAGMENT)
            GLES20.glGenTextures(2, textures, 0)
            bind(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, textures[0], GLES20.GL_LINEAR)
            bind(GLES20.GL_TEXTURE_2D, textures[1], GLES20.GL_NEAREST) // pixel for pixel
            GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, front, 0)
            check(GLES20.glGetError() == GLES20.GL_NO_ERROR) { "the card did not load" }

            val frames = HandlerThread("story-film").also { it.start(); thread = it }
            val made = SurfaceTexture(textures[0]).also { texture = it }
            made.setOnFrameAvailableListener({ arrived.release() }, Handler(frames.looper))
            filmSurface = Surface(made)
        }

        /** Takes the frame the decoder just gave and sends the story's frame at [atUs]. */
        fun draw(atUs: Long) {
            val film = checkNotNull(texture)
            check(arrived.tryAcquire(2_500, TimeUnit.MILLISECONDS)) { "the film's frame never came" }
            film.updateTexImage()
            film.getTransformMatrix(transform)

            GLES20.glViewport(0, 0, STORY_WIDTH, STORY_HEIGHT)
            GLES20.glClearColor(0f, 0f, 0f, 1f)
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
            GLES20.glDisable(GLES20.GL_BLEND)
            GLES20.glUseProgram(filmProgram)
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, textures[0])
            GLES20.glUniformMatrix4fv(GLES20.glGetUniformLocation(filmProgram, "upright"), 1, false, upright, 0)
            GLES20.glUniformMatrix4fv(GLES20.glGetUniformLocation(filmProgram, "stored"), 1, false, transform, 0)
            GLES20.glUniform1f(GLES20.glGetUniformLocation(filmProgram, "mono"), if (mono) 1f else 0f)
            quad(filmProgram, filmCorners)

            // Android bitmaps carry premultiplied colour.
            GLES20.glEnable(GLES20.GL_BLEND)
            GLES20.glBlendFunc(GLES20.GL_ONE, GLES20.GL_ONE_MINUS_SRC_ALPHA)
            GLES20.glUseProgram(cardProgram)
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, textures[1])
            quad(cardProgram, cardCorners)

            check(GLES20.glGetError() == GLES20.GL_NO_ERROR) { "the frame was not drawn" }
            EGLExt.eglPresentationTimeANDROID(display, surface, atUs * 1000)
            check(EGL14.eglSwapBuffers(display, surface)) { "the encoder took no frame" }
        }

        fun release() {
            if (::filmSurface.isInitialized) filmSurface.release()
            texture?.release()
            thread?.quitSafely()
            if (display == EGL14.EGL_NO_DISPLAY) return
            EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
            if (surface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, surface)
            if (context != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display, context)
            // The display itself is shared with the app's own drawing: never terminated here.
            EGL14.eglReleaseThread()
        }

        private fun bind(target: Int, texture: Int, filter: Int) {
            GLES20.glBindTexture(target, texture)
            GLES20.glTexParameteri(target, GLES20.GL_TEXTURE_MIN_FILTER, filter)
            GLES20.glTexParameteri(target, GLES20.GL_TEXTURE_MAG_FILTER, filter)
            GLES20.glTexParameteri(target, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
            GLES20.glTexParameteri(target, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        }

        private fun quad(program: Int, corners: FloatBuffer) {
            for ((name, offset) in listOf("place" to 0, "point" to 2)) {
                val at = GLES20.glGetAttribLocation(program, name)
                corners.position(offset)
                GLES20.glEnableVertexAttribArray(at)
                GLES20.glVertexAttribPointer(at, 2, GLES20.GL_FLOAT, false, 16, corners)
            }
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        }

        private fun program(fragment: String): Int {
            val program = GLES20.glCreateProgram()
            for ((type, text) in listOf(GLES20.GL_VERTEX_SHADER to VERTEX, GLES20.GL_FRAGMENT_SHADER to fragment)) {
                val shader = GLES20.glCreateShader(type)
                GLES20.glShaderSource(shader, text)
                GLES20.glCompileShader(shader)
                GLES20.glAttachShader(program, shader)
                GLES20.glDeleteShader(shader)
            }
            GLES20.glLinkProgram(program)
            val linked = IntArray(1)
            GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, linked, 0)
            check(linked[0] == GLES20.GL_TRUE) { "a shader did not build" }
            return program
        }

        /** Story pixels to GL's clip space; film points stay as they are. */
        private fun clip(corners: FloatArray): FloatBuffer =
            ByteBuffer.allocateDirect(corners.size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer().apply {
                corners.forEachIndexed { i, value ->
                    put(when (i % 4) { 0 -> value / STORY_WIDTH * 2 - 1; 1 -> 1 - value / STORY_HEIGHT * 2; else -> value })
                }
            }
    }

    private const val EGL_RECORDABLE_ANDROID = 0x3142

    private const val VERTEX = """
        attribute vec2 place; attribute vec2 point; varying vec2 at;
        void main() { gl_Position = vec4(place, 0.0, 1.0); at = point; }
    """

    // The mono weights are the card's own (`MONO_FILTER`).
    private const val FILM_FRAGMENT = """#extension GL_OES_EGL_image_external : require
        precision highp float;
        varying vec2 at; uniform mat4 upright; uniform mat4 stored; uniform float mono; uniform samplerExternalOES film;
        void main() {
            vec4 color = texture2D(film, (stored * upright * vec4(clamp(at, 0.0, 1.0), 0.0, 1.0)).xy);
            vec3 grey = vec3(min(1.0, dot(color.rgb, vec3(0.324, 0.637, 0.119))));
            gl_FragColor = vec4(mix(color.rgb, grey, mono), 1.0);
        }
    """

    private const val CARD_FRAGMENT = """
        precision highp float;
        varying vec2 at; uniform sampler2D card;
        void main() { gl_FragColor = texture2D(card, at); }
    """

    /** Selects the first track whose type starts with [mime] and gives its format. */
    private fun MediaExtractor.select(mime: String): MediaFormat? {
        for (index in 0 until trackCount) {
            val format = getTrackFormat(index)
            if (format.getString(MediaFormat.KEY_MIME)?.startsWith(mime) == true) {
                selectTrack(index)
                return format
            }
        }
        return null
    }

    private fun MediaFormat.int(key: String, otherwise: Int): Int = if (containsKey(key)) getInteger(key) else otherwise
}
