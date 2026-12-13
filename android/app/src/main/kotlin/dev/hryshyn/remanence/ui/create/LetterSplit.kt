package dev.hryshyn.remanence.ui.create

/**
 * One text field, two sides (ADR-021 §2); the site's `splitLetter` rule for
 * rule. A short text is the note. A longer one goes whole to the back; the
 * front takes whole sentences from its start up to [FRONT_LEAD_CHARS], or
 * words with an ellipsis when the first sentence is longer than that.
 */
internal object LetterSplit {

    /** [front] is what the layout prints (the sealed note); [letter] the whole text for the back, or null. */
    data class Sides(val front: String, val letter: String?)

    /**
     * The most a sender writes when the text can turn over to the back (owner,
     * 13 December 2026): a real postcard's back is finite, and 600 characters
     * fill it at the smallest letter step. Receiving still accepts any valid letter.
     */
    const val LETTER_MAX_CHARS = 600
    /** The field shows how much is left from this many characters on. */
    const val LETTER_COUNT_FROM = 450

    /** A text this short, in at most this many lines, stays whole on the front. */
    const val FRONT_WHOLE_CHARS = 240
    private const val FRONT_WHOLE_LINES = 4
    /** The front's share of a longer text. */
    const val FRONT_LEAD_CHARS = 160

    // No (?U): Android's ICU regex refuses that flag (the create step crashed
    // on every device). [\\s\\p{Z}] is Unicode white space on the JVM and ICU alike.
    private val SENTENCE = Regex("[^.!?…]+(?:[.!?…]+[\"»”)]*|$)[\\s\\p{Z}]*")
    private val TRAILING = Regex("[\\s\\p{Z},;:—–-]+$")

    fun split(text: String): Sides {
        val whole = text.trim()
        if (whole.isEmpty()) return Sides("", null)
        if (chars(whole) <= FRONT_WHOLE_CHARS && whole.split('\n').size <= FRONT_WHOLE_LINES &&
            NoteEditorState.utf8ByteCount(whole) <= NoteEditorState.MAX_NOTE_BYTES
        ) {
            return Sides(whole, null)
        }
        return Sides(lead(whole), whole)
    }

    /** A front cut between words keeps at least this many of them, or the layout is not offered. */
    const val MIN_LEAD_WORDS = 3

    /** [front] is what one layout prints; [truncated] when the rest goes to the back as the letter. */
    data class Fitted(val front: String, val truncated: Boolean)

    /**
     * The most of [text] one layout's note region holds (owner, 13 December 2026).
     * The whole text when it fits; else whole sentences of the first paragraph;
     * else whole words with an ellipsis, at least [MIN_LEAD_WORDS] of them and
     * never ending on a one- or two-letter word. Null when even that does not
     * fit: the layout is not offered for this text. [fits] measures a candidate
     * front in the layout's region. The site's `fitFront` is the same rule.
     */
    fun fitFront(text: String, fits: (String) -> Boolean): Fitted? {
        val whole = text.trim()
        if (whole.isEmpty()) return null
        if (fits(whole)) return Fitted(whole, false)
        val paragraph = whole.split('\n').first().trim()
        val sentences = SENTENCE.findAll(paragraph).map { it.value }.toList().ifEmpty { listOf(paragraph) }
        var out = ""
        var best: String? = null
        for (sentence in sentences) {
            val next = (out + sentence).trimEnd()
            if (next == whole || !fits(next)) break
            best = next
            out += sentence
        }
        if (best != null) return Fitted(best, true)
        val words = paragraph.split(Regex("[\\s\\p{Z}]+")).filter { it.isNotEmpty() }
        var kept = ""
        for ((index, word) in words.withIndex()) {
            val next = if (kept.isEmpty()) word else "$kept $word"
            val candidate = next.replace(TRAILING, "") + "…"
            if (!fits(candidate)) break
            // Never end on a one- or two-letter word ("и…", "на…", "to…"): the cut reads as a slip.
            val last = word.filter { it.isLetterOrDigit() }
            if (index + 1 >= MIN_LEAD_WORDS && chars(last) > 2) best = candidate
            kept = next
        }
        return best?.let { Fitted(it, true) }
    }

    private fun chars(text: String): Int = text.codePointCount(0, text.length)

    private fun lead(whole: String): String {
        // The first paragraph is the most the front takes.
        val paragraph = whole.split('\n').first().trim()
        val sentences = SENTENCE.findAll(paragraph).map { it.value }.toList().ifEmpty { listOf(paragraph) }
        var out = ""
        for (sentence in sentences) {
            if (chars((out + sentence).trimEnd()) > FRONT_LEAD_CHARS) break
            out += sentence
        }
        out = out.trimEnd()
        if (out.isNotEmpty()) return out
        // The first sentence alone is too long: whole words, then an ellipsis.
        for (word in paragraph.split(Regex("[\\s\\p{Z}]+"))) {
            val next = if (out.isEmpty()) word else "$out $word"
            if (chars(next) > FRONT_LEAD_CHARS - 1) break
            out = next
        }
        if (out.isEmpty()) out = paragraph.substring(0, paragraph.offsetByCodePoints(0, FRONT_LEAD_CHARS - 1))
        return out.replace(TRAILING, "") + "…"
    }
}
