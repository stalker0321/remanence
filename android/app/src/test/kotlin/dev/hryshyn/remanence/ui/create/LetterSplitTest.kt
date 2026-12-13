package dev.hryshyn.remanence.ui.create

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same cases as the site's `letter-split.test.ts`: both sides split one text alike. */
class LetterSplitTest {

    @Test
    fun keepsAShortTextOnTheFrontAlone() {
        assertEquals(LetterSplit.Sides("с днём рождения, мам!", null), LetterSplit.split("  с днём рождения, мам!  "))
        assertEquals(LetterSplit.Sides("", null), LetterSplit.split("   "))
    }

    @Test
    fun putsALongTextWholeOnTheBackAndItsFirstSentencesOnTheFront() {
        val text = "Мам, привет. Мы наконец доехали до моря и я думал о тебе весь день. " + "Здесь очень тихо, и вода тёплая. ".repeat(12)
        val split = LetterSplit.split(text)
        assertEquals(text.trim(), split.letter)
        assertEquals(
            "Мам, привет. Мы наконец доехали до моря и я думал о тебе весь день. Здесь очень тихо, и вода тёплая. Здесь очень тихо, и вода тёплая.",
            split.front,
        )
    }

    @Test
    fun cutsAFirstSentenceLongerThanTheFrontAtAWordWithAnEllipsis() {
        val split = LetterSplit.split("слово ".repeat(60).trim())
        assertTrue(split.front.endsWith("слово…"))
        assertTrue(split.front.codePointCount(0, split.front.length) <= LetterSplit.FRONT_LEAD_CHARS)
    }

    @Test
    fun takesTheFrontOnlyFromTheFirstParagraph() {
        assertEquals("Привет!", LetterSplit.split("Привет!\n" + "второй абзац. ".repeat(30)).front)
    }

    @Test
    fun sendsATextOfManyShortLinesToTheBack() {
        assertEquals("a\nb\nc\nd\ne", LetterSplit.split("a\nb\nc\nd\ne").letter)
    }

    // ------------------------------------------------ fitFront (the site's fit-front.test.ts)

    private fun room(max: Int): (String) -> Boolean = { it.codePointCount(0, it.length) <= max }
    private val text = "Ещё один тоннель, и снова море. Мы ехали весь день. Завтра домой."

    @Test
    fun fitFrontKeepsTheWholeTextWhenItFits() {
        assertEquals(LetterSplit.Fitted(text, false), LetterSplit.fitFront(text, room(200)))
        assertEquals(LetterSplit.Fitted("Утро.", false), LetterSplit.fitFront("  Утро.  ", room(10)))
    }

    @Test
    fun fitFrontTakesWholeSentencesOfTheFirstParagraph() {
        assertEquals(LetterSplit.Fitted("Ещё один тоннель, и снова море. Мы ехали весь день.", true), LetterSplit.fitFront(text, room(52)))
        assertEquals(LetterSplit.Fitted("Ещё один тоннель, и снова море.", true), LetterSplit.fitFront(text, room(31)))
        assertEquals(LetterSplit.Fitted("Первый абзац.", true), LetterSplit.fitFront("Первый абзац.\nВторой абзац длиннее.", room(20)))
    }

    @Test
    fun fitFrontFallsBackToWholeWordsWithAnEllipsis() {
        assertEquals(LetterSplit.Fitted("Ещё один тоннель…", true), LetterSplit.fitFront(text, room(20)))
        // Ends on "тоннель", not on "и".
        assertEquals(LetterSplit.Fitted("Ещё один тоннель…", true), LetterSplit.fitFront(text, room(21)))
        assertNull(LetterSplit.fitFront(text, room(14)))
        assertEquals(3, LetterSplit.MIN_LEAD_WORDS)
        assertEquals(LetterSplit.Fitted("Мы шли, шли…", true), LetterSplit.fitFront("Мы шли, шли и шли по берегу без конца", room(12)))
        assertNull(LetterSplit.fitFront("   ", room(10)))
    }
}
