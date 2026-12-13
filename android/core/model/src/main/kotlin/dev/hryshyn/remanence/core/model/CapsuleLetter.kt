package dev.hryshyn.remanence.core.model

/**
 * The long note ("letter") a postcard can carry beside its sheet: content
 * manifest field 8, v2 only, read under the sheet rather than drawn on it.
 */
object CapsuleLetter {
    /**
     * At most 600 characters (owner, 13 December 2026: a postcard's back is
     * finite), so at most 2400 UTF-8 bytes; shared with the web client. There
     * are no older cards with longer letters to keep.
     */
    const val MAX_CHARS = 600
    const val MAX_UTF8_BYTES = 4 * MAX_CHARS

    fun valid(letter: String): Boolean =
        letter.isNotBlank() && letter.codePointCount(0, letter.length) <= MAX_CHARS &&
            letter.toByteArray(Charsets.UTF_8).size <= MAX_UTF8_BYTES
}
