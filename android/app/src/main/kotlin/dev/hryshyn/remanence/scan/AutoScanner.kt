package dev.hryshyn.remanence.scan

import dev.hryshyn.remanence.capture.LiveFrameReader
import dev.hryshyn.remanence.core.recognition.ConsecutiveMatchGate

/** What one camera frame matched. Equal [answer]s mean the same postcard. */
class AutoMatch<F>(val answer: String, val found: F)

/**
 * Recognises the postcard while the person aims, without the shutter.
 *
 * Opening is irreversible and tells the sender, so only two pictures in a row
 * with the same answer ([ConsecutiveMatchGate]) are [confirmed]. [stop] is
 * final for everything under way: a late answer after the shutter, the
 * background or a locked session opens nothing. Every match that is not
 * confirmed is given to [discard].
 *
 * Frames come from one analysis thread; [start] and [stop] from any.
 */
class AutoScanner<F>(
    /** Postcards are ready to be matched against. */
    private val ready: () -> Boolean,
    /** Matches one upright frame strictly; null when it matched nothing. Runs on the analysis thread. */
    private val recognise: (argb: IntArray, width: Int, height: Int) -> AutoMatch<F>?,
    /** Called once per [start] at most, on the analysis thread. */
    private val confirmed: (F) -> Unit,
    private val discard: (F) -> Unit,
    private val clockMillis: () -> Long = android.os.SystemClock::elapsedRealtime,
) : LiveFrameReader {
    private val gate = ConsecutiveMatchGate()
    private var run = 0
    private var running = false
    private var last: F? = null
    private var tries = 0
    private var nextTry = Long.MIN_VALUE

    @Synchronized
    fun start() {
        if (running) return
        running = true
        run++
        forget()
        nextTry = Long.MIN_VALUE
    }

    @Synchronized
    fun stop() {
        running = false
        run++
        forget()
    }

    @get:Synchronized
    val isRunning: Boolean get() = running

    override fun wantsFrame(): Boolean {
        synchronized(this) { if (!running || tries >= MAX_TRIES || clockMillis() < nextTry) return false }
        return ready()
    }

    override fun read(argb: IntArray, width: Int, height: Int) {
        val mine = synchronized(this) { if (running) run else return }
        val takenAt = clockMillis()
        // A frame that could not be read is just no answer.
        val match = runCatching { recognise(argb, width, height) }.getOrNull()
        val open = synchronized(this) {
            if (!running || run != mine) {
                match?.let { discard(it.found) }
                return
            }
            last?.let(discard)
            last = match?.found
            if (match == null) {
                tries++
                nextTry = clockMillis() + RETRY_MILLIS
            } else {
                // A first answer is checked at once, a miss waits for a better picture.
                nextTry = takenAt + ConsecutiveMatchGate.MIN_APART_MILLIS
            }
            if (!gate.offer(match?.answer, takenAt)) return
            last = null
            running = false
            run++
            checkNotNull(match).found
        }
        confirmed(open)
    }

    @Synchronized
    override fun cardLost() = forget()

    private fun forget() {
        gate.reset()
        tries = 0
        last?.let(discard)
        last = null
    }

    companion object {
        const val RETRY_MILLIS = 700L

        /** A card that keeps failing is left to the shutter until another one, or a new look at it, appears. */
        const val MAX_TRIES = 6
    }
}
