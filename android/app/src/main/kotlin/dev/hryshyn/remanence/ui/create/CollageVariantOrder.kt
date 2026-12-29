package dev.hryshyn.remanence.ui.create

import dev.hryshyn.remanence.ui.collage.CollageCandidate
import dev.hryshyn.remanence.ui.collage.StyleMood
import dev.hryshyn.remanence.ui.collage.StylePicker
import java.security.MessageDigest

/** A style applied to a grammar is one choice, regardless of its photo assignment. */
internal data class CollageVariantKey(val grammarId: String, val styleId: String)

internal fun CollageCandidate.variantKey(): CollageVariantKey = CollageVariantKey(
    expression.grammarId,
    expression.style?.styleId ?: styleId,
)

/**
 * A draft's random capsule UUID seeds the order. Styles of one grammar differ mostly
 * by palette, so the chooser shows layouts first: one card per grammar in a seeded
 * style, then the remaining styles, grammar by grammar in the same order.
 *
 * Which grammars come first, and in what company, is [StylePicker]'s decision: five
 * different families at a time, the ones the photos call for first. The seeded rank
 * still takes part, so two drafts of the same photos differ, while content edits
 * inside one draft keep its order. Branches, photo permutations and crop
 * corrections never affect the rank.
 *
 * With a mood a grammar opens with the palette that suits the photos.
 */
internal class CollageVariantOrder(private val draftSeed: String) {
    /** Must receive only candidates that passed the recipient's real prepare. */
    fun arrangePrepared(candidates: List<CollageCandidate>, signals: StylePicker.Signals): List<CollageCandidate> {
        val fit = signals.mood?.let(StyleMood::fit)
        fun key(style: String, rank: Long) = if (fit == null) 0.0 else StyleMood.orderKey(fit[style], chance(rank))
        val byGrammar = candidates.distinctBy { it.variantKey() }
            .groupBy { it.variantKey().grammarId }
            .mapValues { (grammar, styles) ->
                styles.sortedWith(compareBy({ key(it.variantKey().styleId, rank(grammar, it.variantKey().styleId)) },
                    { rank(grammar, it.variantKey().styleId) }, { it.variantKey().styleId }))
            }
        // A grammar is as fitting as the style it opens with; its own seeded place still counts.
        val grammars = StylePicker.order(byGrammar.map { (grammar, styles) ->
            StylePicker.Entry(grammar, fit?.get(styles.first().variantKey().styleId) ?: 0.5, chance(rank(grammar, null)))
        }, signals)
        val depth = byGrammar.values.maxOfOrNull { it.size } ?: 0
        return (0 until depth).flatMap { round -> grammars.mapNotNull { byGrammar.getValue(it).getOrNull(round) } }
    }

    private fun rank(grammarId: String, styleId: String?): Long {
        val key = if (styleId == null) "$draftSeed\u0000$grammarId" else "$draftSeed\u0000$grammarId\u0000$styleId"
        val digest = MessageDigest.getInstance("SHA-256").digest(key.toByteArray(Charsets.UTF_8))
        return digest.take(Long.SIZE_BYTES).fold(0L) { value, byte ->
            (value shl 8) or (byte.toLong() and 0xffL)
        }
    }

    /** The rank as a place in 0…1. */
    private fun chance(rank: Long): Double = (rank ushr 11).toDouble() / (1L shl 53)
}
