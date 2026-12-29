package dev.hryshyn.remanence.ui.create

import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.collage.CollageCandidate
import dev.hryshyn.remanence.ui.collage.PhotoMood
import dev.hryshyn.remanence.ui.collage.StylePicker
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class CollageVariantOrderTest {
    private fun candidate(grammar: String, style: String, branch: String = "first"): CollageCandidate {
        val expression = GeneratorExpression.ResolvedExpression(
            canvasVersion = 1, grammarId = grammar, grammarVersion = 1, branchId = branch,
            input = GeneratorExpression.GeneratorInput("owner", 1L, emptyList(), null, null),
            placements = emptyList(), noteTreatment = "regular-region", diagnostics = emptyList(),
            fontVersion = 1, paletteVersion = 1,
            expressionContractVersion = GeneratorExpression.EXPRESSION_CONTRACT_V4,
            style = GeneratorExpression.StyleBinding(style, "style-study-1", ByteArray(32)),
        )
        return CollageCandidate("$grammar-$style-$branch", style, branch, expression)
    }

    private fun signals(mood: PhotoMood? = null) = StylePicker.Signals(media = 3, mood = mood)
    private val plain = signals()

    private fun choices() = (1..12).map { candidate("g$it", "style-$it") }

    @Test
    fun branchesAndPhotoPermutationsAreOneGrammarStyleChoice() {
        val first = candidate("g5", "press", "first")
        val otherBranch = candidate("g5", "press", "second")
        val otherPhotos = first.copy(candidateId = "same-style-different-photo-order",
            expression = first.expression.copy(placements = listOf(
                GeneratorExpression.Placement("photo-2", 0, 0, 180, 320, null, null),
                GeneratorExpression.Placement("photo-1", 180, 0, 180, 320, null, null),
            )))

        val result = CollageVariantOrder("draft").arrangePrepared(listOf(first, otherBranch, otherPhotos), plain)

        assertEquals(1, result.size)
        assertSame(first, result.single())
    }

    @Test
    fun distinctGrammarOrSealedStyleRemainsASeparateChoice() {
        val candidates = listOf(candidate("g5", "press"), candidate("g5", "poster"),
            candidate("g6", "press"))
        // Display metadata cannot make two identical sealed variants distinct.
        val metadataAlias = candidates.first().copy(candidateId = "alias", styleId = "unsealed-alias")
        val result = CollageVariantOrder("draft").arrangePrepared(candidates + metadataAlias, plain)

        assertEquals(candidates.map { it.variantKey() }.toSet(), result.map { it.variantKey() }.toSet())
        assertEquals(3, result.size)
    }

    @Test
    fun sameDraftKeepsOrderWhenEnumerationOrAvailableSetChanges() {
        val order = CollageVariantOrder("a6a3e1c1-7b0b-42ee-b238-8cb7fe317abc")
        val all = choices()
        val first = order.arrangePrepared(all, plain)
        assertEquals(first, order.arrangePrepared(all.reversed(), plain))
        val remaining = all.filterIndexed { index, _ -> index % 3 != 0 }
        assertEquals(first.filter { it in remaining }, order.arrangePrepared(remaining, plain))
        assertEquals(first, order.arrangePrepared(remaining + all, plain))
    }

    @Test
    fun newDraftGetsNewOrderButReenteringSameDraftPreservesSelectionAndCrop() {
        val session = CollageChoiceSession()
        val input = choices()
        session.beginDraft("83de3184-024e-43fa-8eee-8fc76e1296d2")
        val first = session.arrangePreparedCandidates(input, plain)
        session.replaceCandidates(first)
        session.select(0)
        val cropped = first.first().copy(candidateId = "corrected-crop")
        session.replaceCandidate(0, cropped)
        val generation = session.draftGeneration

        session.beginDraft("83de3184-024e-43fa-8eee-8fc76e1296d2")
        assertEquals(generation, session.draftGeneration)
        assertSame(cropped, session.selected)
        assertEquals(first.drop(1), session.candidates.drop(1))

        session.beginDraft("b3285df5-b71a-413a-a0b7-118c9fbb4e70")
        assertTrue(session.candidates.isEmpty())
        assertFalse(session.hasSelection)
        assertNotEquals(first, session.arrangePreparedCandidates(input, plain))
    }

    @Test
    fun rebuildAndContentInvalidationKeepDraftOrder() {
        val session = CollageChoiceSession()
        session.beginDraft("draft-stable-across-edits")
        val input = choices()
        val first = session.arrangePreparedCandidates(input, plain)
        session.replaceCandidates(first)
        session.clear()
        assertEquals(first, session.arrangePreparedCandidates(input, plain))
        session.beginPreparing()
        assertEquals(first, session.arrangePreparedCandidates(input.reversed(), plain))
        session.showNotice("no fit")
        assertEquals(first, session.arrangePreparedCandidates(input, plain))
    }

    @Test
    fun everyLayoutAppearsOnceBeforeAnyPaletteRepeats() {
        val input = listOf(candidate("g5", "a"), candidate("g5", "b"), candidate("g5", "c"),
            candidate("g17", "a"), candidate("g17", "b"), candidate("g26", "a"), candidate("g26", "b"),
            candidate("g11", "a"))
        val result = CollageVariantOrder("4f0d8f3a-palettes").arrangePrepared(input, plain)

        assertEquals(input.size, result.size)
        val grammars = result.map { it.variantKey().grammarId }
        assertEquals(listOf("g5", "g17", "g26", "g11").sorted(), grammars.take(4).sorted())
        // Second styles follow in the same grammar order as the first pass, then the third.
        val firstPass = grammars.take(4)
        assertEquals(firstPass.filter { it != "g11" }, grammars.subList(4, 7))
        assertEquals(listOf("g5"), grammars.drop(7))
    }

    @Test
    fun theFirstFiveComeFromFiveFamiliesAndTheRestFollowUnseen() {
        val input = PostcardAndFrozen.map { candidate(it, "a") }
        val opened = (0 until 40).map { seed ->
            val order = CollageVariantOrder("seed-$seed").arrangePrepared(input, plain).map { it.variantKey().grammarId }
            assertEquals(input.size, order.toSet().size)
            assertEquals(5, order.take(5).map(StylePicker::family).toSet().size)
            assertTrue(order.take(5).none(StylePicker::isCountry))
            order.take(5).toSet()
        }
        // Not the same five for every draft.
        assertTrue(opened.toSet().size > 20)
    }

    @Test
    fun theFirstStyleShownIsSeededNotAlphabetical() {
        val input = listOf(candidate("g5", "a"), candidate("g5", "b"), candidate("g5", "c"))
        val firstStyles = (0 until 30).map { CollageVariantOrder("draft-$it").arrangePrepared(input, plain).first().variantKey().styleId }.toSet()
        assertEquals(setOf("a", "b", "c"), firstStyles)
    }

    @Test
    fun grammarOrderSurvivesLosingAStyle() {
        val order = CollageVariantOrder("0b5f9d36-edits")
        val input = listOf(candidate("g5", "a"), candidate("g5", "b"), candidate("g23", "a"),
            candidate("g23", "b"), candidate("g27", "a"), candidate("g17", "a"))
        val before = order.arrangePrepared(input, plain).map { it.variantKey().grammarId }.distinct()
        val lost = order.arrangePrepared(input.drop(1), plain).map { it.variantKey().grammarId }.distinct()
        assertEquals(before, lost)
    }

    @Test
    fun photoMoodMovesFittingPalettesForwardAndKeepsEveryChoice() {
        val all = dev.hryshyn.remanence.ui.collage.StyleRegistry.ids.map { id ->
            candidate("g${dev.hryshyn.remanence.ui.collage.StyleRegistry.style(id)!!.grammar}", id)
        }
        val grammars = all.map { it.variantKey().grammarId }.toSet()
        val night = PhotoMood(darkness = 0.95, vividness = 0.8, warmth = 0.4, contrast = 0.8)
        val noon = PhotoMood(darkness = 0.05, vividness = 0.4, warmth = 0.5, contrast = 0.5)
        fun paper(choice: CollageCandidate): Double {
            val color = dev.hryshyn.remanence.ui.collage.StyleRegistry.style(choice.variantKey().styleId)!!.palette.paper
                .removePrefix("#").toInt(16)
            return ((color shr 16) + ((color shr 8) and 255) + (color and 255)) / 765.0
        }
        for (draft in 0 until 20) {
            val order = CollageVariantOrder("mood-$draft")
            val dark = order.arrangePrepared(all, signals(night))
            val light = order.arrangePrepared(all, signals(noon))
            // Nothing is lost, a run repeats itself, and every grammar still opens once before any repeats.
            assertEquals(all.toSet(), dark.toSet())
            assertEquals(all.size, dark.size)
            assertEquals(dark, order.arrangePrepared(all.reversed(), signals(night)))
            assertEquals(grammars, dark.take(grammars.size).map { it.variantKey().grammarId }.toSet())
            // The after-dark layouts open a night set, and never a bright one.
            assertTrue(dark.take(5).any { it.variantKey().grammarId in setOf("g51", "g52") })
            assertTrue(light.take(5).none { it.variantKey().grammarId in setOf("g51", "g52") })
            assertTrue("draft $draft", dark.take(12).map(::paper).average() < light.take(12).map(::paper).average() - 0.2)
        }
        // The draft still decides between equals: two drafts of the same photos differ.
        assertTrue((0 until 20).map { CollageVariantOrder("mood-$it").arrangePrepared(all, signals(night)).take(6).map(CollageCandidate::variantKey) }.toSet().size > 5)
    }

    private companion object {
        val PostcardAndFrozen = dev.hryshyn.remanence.ui.collage.StyleRegistry.ids
            .map { "g${dev.hryshyn.remanence.ui.collage.StyleRegistry.style(it)!!.grammar}" }.distinct()
    }
}
