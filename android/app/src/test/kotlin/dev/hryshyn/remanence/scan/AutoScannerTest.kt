package dev.hryshyn.remanence.scan

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Opening is irreversible: only two answers in a row, from two moments, may do it without the shutter. */
class AutoScannerTest {
    private var now = 0L
    private var ready = true
    private var during: () -> Unit = {}
    private val answers = ArrayDeque<String?>()
    private val opened = mutableListOf<String>()
    private val discarded = mutableListOf<String>()
    private var frames = 0

    private val scanner = AutoScanner(
        ready = { ready },
        recognise = { _, _, _ ->
            frames++
            during()
            answers.removeFirst()?.let { AutoMatch(it, "$it#$frames") }
        },
        confirmed = { opened += it },
        discard = { discarded += it },
        clockMillis = { now },
    )

    /** One look per 250 ms, like the viewfinder. */
    private fun look(vararg matched: String?) = matched.forEach {
        if (scanner.wantsFrame()) {
            answers += it
            scanner.read(IntArray(1), 1, 1)
        }
        now += 250
    }

    @Test fun twoIdenticalAnswersInARowOpenOnce() {
        scanner.start()
        look("a")
        assertTrue(opened.isEmpty())
        look("a", "a", "a")
        assertEquals(listOf("a#2"), opened)
        assertEquals("the unused first find is wiped", listOf("a#1"), discarded)
        assertFalse(scanner.isRunning)
        assertEquals(2, frames)
    }

    @Test fun oneOrAlternatingOrInterruptedAnswersNeverOpen() {
        scanner.start()
        look("a", "b", "a", "b")
        now += 1_000
        look("a", null)
        now += 1_000
        look("a")
        assertTrue(opened.isEmpty())
        scanner.stop()
        assertEquals("every find is wiped", 6, discarded.size)
    }

    @Test fun twoPicturesOfTheSameInstantAreOneAnswer() {
        scanner.start()
        answers += listOf("a", "a", "a")
        scanner.read(IntArray(1), 1, 1)
        now += 199
        assertFalse(scanner.wantsFrame())
        scanner.read(IntArray(1), 1, 1)
        assertTrue(opened.isEmpty())
        now += 1
        scanner.read(IntArray(1), 1, 1)
        assertEquals(listOf("a#3"), opened)
    }

    @Test fun aStopWhileRecognisingOpensNothing() {
        // The shutter, the background and the lock all end in stop().
        scanner.start()
        look("a")
        during = { scanner.stop() }
        look("a")
        assertTrue(opened.isEmpty())
        assertEquals(listOf("a#1", "a#2"), discarded)
        assertFalse(scanner.wantsFrame())
    }

    @Test fun aRestartWhileRecognisingDoesNotInheritTheAnswer() {
        scanner.start()
        look("a")
        during = { scanner.stop(); scanner.start() }
        look("a")
        during = {}
        look("a")
        assertTrue("a new look needs its own two answers", opened.isEmpty())
        look("a")
        assertEquals(1, opened.size)
    }

    @Test fun anotherCardStartsOver() {
        scanner.start()
        look("a")
        scanner.cardLost()
        look("a")
        assertTrue(opened.isEmpty())
        look("a")
        assertEquals(1, opened.size)
    }

    @Test fun aCardThatNeverMatchesIsLeftToTheShutter() {
        scanner.start()
        repeat(100) { look(null) }
        assertEquals(AutoScanner.MAX_TRIES, frames)
        assertTrue(scanner.isRunning)
        scanner.cardLost()
        look(null)
        assertEquals("another card is tried again", AutoScanner.MAX_TRIES + 1, frames)
    }

    @Test fun itAsksForNothingUntilStartedAndReady() {
        assertFalse(scanner.wantsFrame())
        scanner.start()
        ready = false
        assertFalse(scanner.wantsFrame())
        ready = true
        assertTrue(scanner.wantsFrame())
    }

    @Test fun aFrameThatFailsIsNoAnswer() {
        scanner.start()
        look("a")
        during = { error("bad frame") }
        look("a")
        during = {}
        now += 1_000
        answers.clear()
        look("a")
        assertTrue(opened.isEmpty())
    }
}
