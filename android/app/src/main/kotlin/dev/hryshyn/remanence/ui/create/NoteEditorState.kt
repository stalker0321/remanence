package dev.hryshyn.remanence.ui.create

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * Optional capsule note with the v1 limit of 1000 UTF-8 bytes. Input that
 * does not fit is REJECTED whole — the state never silently truncates, and
 * malformed surrogate input is refused outright.
 *
 * FIX-STATE-06: text and the limit flag are Compose-observable so typed
 * input and the visible limit error always recompose.
 */
/**
 * @param maxChars the most characters the sender may write (the letter's 600,
 * owner 13 December 2026), counted as the reader sees them (code points).
 */
class NoteEditorState(val maxBytes: Int = MAX_NOTE_BYTES, val maxChars: Int = Int.MAX_VALUE) {

    /**
     * C2 invalidation hook: invoked when an [onChange] candidate is
     * ACCEPTED as the new note text only — rejected input changes nothing
     * and never fires, and teardown ([reset]) never fires. Null by default
     * (no behavior change).
     */
    var onEdit: (() -> Unit)? = null

    var text: String by mutableStateOf("")
        private set

    /** True after the most recent [onChange] was rejected for size. */
    var limitReached: Boolean by mutableStateOf(false)
        private set

    val isEmpty: Boolean get() = text.isEmpty()

    /** Characters written, as the reader counts them. */
    val chars: Int get() = text.codePointCount(0, text.length)

    /** How many more characters fit, or null when only the byte bound applies. */
    val charsLeft: Int? get() = if (maxChars == Int.MAX_VALUE) null else (maxChars - chars).coerceAtLeast(0)

    val canIncludeInCapsule: Boolean get() = utf8ByteCount(text) <= maxBytes

    /** @return true when the candidate was accepted as the new note text. */
    fun onChange(candidate: String): Boolean {
        if (containsUnpairedSurrogate(candidate)) {
            limitReached = false
            return false
        }
        if (utf8ByteCount(candidate) > maxBytes || candidate.codePointCount(0, candidate.length) > maxChars) {
            limitReached = true
            return false
        }
        text = candidate
        limitReached = false
        onEdit?.invoke()
        return true
    }

    /** FIX-REVIEW-02: clears the note and any limit flag for a fresh session. */
    fun reset() {
        text = ""
        limitReached = false
    }

    companion object {
        const val MAX_NOTE_BYTES: Int = 1000

        fun utf8ByteCount(value: String): Int = value.toByteArray(Charsets.UTF_8).size

        /** Valid surrogate pairs are legitimate supplementary code points; lone ones are malformed. */
        internal fun containsUnpairedSurrogate(value: String): Boolean {
            var index = 0
            while (index < value.length) {
                val high = value[index]
                when {
                    Character.isHighSurrogate(high) -> {
                        if (index + 1 >= value.length || !Character.isLowSurrogate(value[index + 1])) return true
                        index += 2
                    }
                    Character.isLowSurrogate(high) -> return true
                    else -> index += 1
                }
            }
            return false
        }
    }
}
