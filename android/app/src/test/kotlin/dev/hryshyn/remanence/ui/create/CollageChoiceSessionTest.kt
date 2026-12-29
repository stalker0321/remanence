package dev.hryshyn.remanence.ui.create

import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.collage.CollageCandidate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Chooser state: display cursor visible without freezing, explicit-only
 * selection, prev/next move the cursor and invalidate selection without
 * rebuilding, and invalidation on edit.
 */
class CollageChoiceSessionTest {

    private fun candidate(id: String, grammar: String = "g-$id") = CollageCandidate(
        candidateId = id,
        styleId = id,
        branchId = "editorial-1+2-equal",
        expression = GeneratorExpression.ResolvedExpression(
            canvasVersion = 1,
            grammarId = grammar,
            grammarVersion = 1,
            branchId = "editorial-1+2-equal",
            input = GeneratorExpression.GeneratorInput(
                ownerId = "owner-1", epoch = 1L,
                photos = listOf(
                    GeneratorExpression.PhotoRef("p0", 0, 1000, 1000, "a".repeat(64)),
                ),
                note = null, music = null,
            ),
            placements = emptyList(),
            noteTreatment = "regular-region",
            diagnostics = emptyList(),
            fontVersion = 1,
            paletteVersion = 1,
            expressionContractVersion = GeneratorExpression.EXPRESSION_CONTRACT_V3,
        ),
    )

    private fun built() = listOf(candidate("press"), candidate("blue-letter"), candidate("poster"))

    @Test
    fun setCandidatesRequiresExplicitSelection() {
        val session = CollageChoiceSession()
        session.replaceCandidates(built())
        assertNull(session.selectedIndex)
        assertFalse(session.hasSelection)

        assertTrue(session.select(1))
        assertEquals("blue-letter", session.selected?.styleId)
        assertFalse(session.select(-1))
        assertFalse(session.select(99))
        assertEquals("blue-letter", session.selected?.styleId)
    }

    @Test
    fun firstCandidateIsDisplayedWithoutFreeze() {
        val session = CollageChoiceSession()
        session.replaceCandidates(built())
        assertEquals(0, session.displayIndex)
        assertEquals("press", session.displayed?.styleId)
        assertNull(session.selectedIndex)
        assertFalse(session.hasSelection)
    }

    @Test
    fun showingAnotherLayoutMovesDisplayWithoutRebuilding() {
        val session = CollageChoiceSession()
        val list = listOf(candidate("press", "g5"), candidate("signal", "g6"), candidate("blue-letter", "g17"))
        session.replaceCandidates(list)
        session.select(0)

        assertTrue(session.showLayout("g17"))
        assertEquals(2, session.displayIndex)
        assertNull(session.selectedIndex)
        assertTrue(session.showLayout("g6"))
        assertEquals(1, session.displayIndex)
        assertFalse(session.showLayout("g99"))
        assertEquals(1, session.displayIndex)
        assertEquals(list, session.candidates)
    }

    @Test
    fun moreAlwaysBringsUnseenLayoutsUntilAllWereShown() {
        val session = CollageChoiceSession()
        session.replaceCandidates((1..12).map { candidate("press", "g$it") })
        val pages = (0 until session.pageCount).map { session.pageLayouts.also { session.showMore() } }
        assertEquals(listOf(5, 5, 2), pages.map { it.size })
        assertEquals(session.layouts, pages.flatten())
        // After the last ones the first return, and each page opens on its first layout.
        assertEquals(0, session.page)
        assertEquals(0, session.displayIndex)
        session.showMore()
        assertEquals(5, session.displayIndex)
    }

    @Test
    fun aCityBringsItsLayoutWithoutTakingTheShownOneAway() {
        fun session() = CollageChoiceSession().apply {
            beginDraft("city")
            val all = dev.hryshyn.remanence.ui.collage.StyleRegistry.ids.map {
                candidate(it, "g${dev.hryshyn.remanence.ui.collage.StyleRegistry.style(it)!!.grammar}") }
            replaceCandidates(arrangePreparedCandidates(all, dev.hryshyn.remanence.ui.collage.StylePicker.Signals(media = 4)))
        }
        val hidden = session()
        assertTrue(hidden.pageLayouts.none(dev.hryshyn.remanence.ui.collage.StylePicker::isCountry))
        assertTrue(hidden.pageLayouts.none { it == "g6" || it == "g51" })
        val built = hidden.buildGeneration
        hidden.arrangeForCountry("g53", keepPlace = false)
        assertTrue(hidden.pageLayouts.indexOf("g53") in 0..2)
        assertEquals(1, hidden.pageLayouts.count(dev.hryshyn.remanence.ui.collage.StylePicker::isCountry))
        assertEquals(0, hidden.displayIndex)
        assertEquals(built, hidden.buildGeneration)

        val open = session()
        open.showMore()
        val shown = open.displayed
        open.select(open.displayIndex)
        open.arrangeForCountry("g56", keepPlace = true)
        assertEquals(shown, open.displayed)
        assertEquals(shown, open.selected)
        assertTrue(shown!!.variantKey().grammarId in open.pageLayouts)
        // The city is taken back: no country layout leads any more.
        open.arrangeForCountry(null, keepPlace = false)
        assertTrue(open.layouts.take(5).none(dev.hryshyn.remanence.ui.collage.StylePicker::isCountry))
    }

    @Test
    fun browsingVisitsOneCardPerGrammarAndOffersItsStylesAfterSelection() {
        val session = CollageChoiceSession()
        // Arranged order: first styles of g5 and g6, then their second styles.
        session.replaceCandidates(listOf(candidate("press", "g5"), candidate("signal", "g6"),
            candidate("poster", "g5"), candidate("night-air", "g6")))
        assertEquals(2, session.layouts.size)
        assertEquals(listOf(0, 2), session.styleSiblings())

        assertTrue(session.showStyle(2))
        assertEquals("poster", session.displayed?.styleId)
        assertNull(session.selectedIndex)
        assertTrue(session.showLayout("g6"))
        assertEquals(1, session.displayIndex)
        assertEquals(listOf(1, 3), session.styleSiblings())

        assertFalse(session.selectStyle(2))
        assertTrue(session.selectStyle(3))
        assertEquals("night-air", session.selected?.styleId)
        assertEquals(1, session.shownLayout)
        // Browsing from a refined style moves on to the neighbouring grammar's card.
        session.showLayout("g5")
        assertEquals(0, session.displayIndex)
        assertNull(session.selectedIndex)
    }

    @Test
    fun browseInvalidatesExplicitSelection() {
        val session = CollageChoiceSession()
        session.replaceCandidates(built())
        session.select(1)
        assertEquals("blue-letter", session.selected?.styleId)
        session.showLayout("g-poster")
        assertNull(session.selectedIndex)
        assertFalse(session.hasSelection)
        assertEquals(2, session.displayIndex)
        assertEquals("poster", session.displayed?.styleId)
    }

    @Test
    fun clearDropsCandidatesAndSelection() {
        val session = CollageChoiceSession()
        session.replaceCandidates(built())
        session.select(2)
        session.clear()
        assertTrue(session.candidates.isEmpty())
        assertNull(session.selectedIndex)
        assertNull(session.notice)
    }

    @Test
    fun noticeReplacesCandidatesAndSelection() {
        val session = CollageChoiceSession()
        session.replaceCandidates(built())
        session.select(1)
        session.showNotice("authoritative grammar-5 crop analysis is not available on this build")
        assertTrue(session.candidates.isEmpty())
        assertNull(session.selectedIndex)
        assertTrue(session.notice!!.contains("not available"))
    }

    @Test
    fun retiredHostCannotInvalidateItsReplacementAndClearRetiresPreparation() {
        val session = CollageChoiceSession()
        var invalidations = 0
        session.onReadinessInvalidated = { invalidations++ }
        val first = Any()
        val second = Any()
        session.attachHost(first)
        val retiredPreparation = session.beginPreparing()
        session.replaceCandidates(built())
        session.select(1)
        session.attachHost(second)
        assertFalse(session.isCurrentPreparation(retiredPreparation))
        val beforeOldDispose = invalidations
        session.detachHost(first)
        assertEquals(beforeOldDispose, invalidations)
        assertTrue(session.isCurrentHost(second))
        assertEquals(1, session.selectedIndex)
        val livePreparation = session.beginPreparing(retainCandidates = true)
        session.clear()
        assertFalse(session.isCurrentPreparation(livePreparation))
        assertTrue(session.candidates.isEmpty())
        assertNull(session.selectedIndex)
        session.detachHost(second)
        assertFalse(session.isCurrentHost(second))
    }

    @Test
    fun freshBuildNeverAutoSelects() {
        val session = CollageChoiceSession()
        session.replaceCandidates(built())
        session.select(0)
        session.replaceCandidates(built())
        assertNull(session.selectedIndex)
    }
}
