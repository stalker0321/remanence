package dev.hryshyn.remanence.ui.auth

import dev.hryshyn.remanence.core.model.NormalizedHandle

/** Early handle feedback (3–30 ASCII after normalization); the server stays authoritative. */
object HandleFieldValidator {
    fun isValid(handle: String): Boolean {
        if (handle.isEmpty()) return false
        return try {
            NormalizedHandle.parse(handle)
            true
        } catch (_: IllegalArgumentException) {
            false
        }
    }
}
