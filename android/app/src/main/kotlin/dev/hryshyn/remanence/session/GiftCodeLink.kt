package dev.hryshyn.remanence.session

import dev.hryshyn.remanence.core.crypto.PendingCardSeal
import java.net.URI
import java.util.Locale

/**
 * `https://remanence.to/c` and `/c/<code>`: the short address written next to a
 * postcard's code. It only opens the code step and may fill the code in; it
 * signs nobody in and opens nothing by itself.
 */
object GiftCodeLink {
    /** What people read and type. */
    const val PRINTED = "remanence.to/c"
    private const val HOST = "remanence.to"

    /** The nine symbols of the code, "" when the link carries none, null when this is another link. */
    fun parse(link: String?): String? {
        val uri = try { URI(link ?: return null) } catch (_: java.net.URISyntaxException) { return null }
        if (!"https".equals(uri.scheme, ignoreCase = true) || !HOST.equals(uri.host, ignoreCase = true)) return null
        val path = uri.path.orEmpty()
        if (path != "/c" && !path.startsWith("/c/")) return null
        val typed = path.removePrefix("/c").trim('/')
        // An unreadable code still opens an empty code step, never an error.
        if (PendingCardSeal.parseCode(typed) == null) return ""
        return typed.uppercase(Locale.ROOT).filter { it.isLetterOrDigit() && it.code < 128 }
    }
}
