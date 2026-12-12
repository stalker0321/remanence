package dev.hryshyn.remanence.ui.capsule

/** What a "save the whole postcard" archive actually contains. */
internal enum class CapsuleExportItem { PICTURE, LETTER, VOICE, VIDEO }

/** Items by archive entry name, in the fixed picture, letter, voice, video order. */
internal fun capsuleExportItems(extraEntryNames: Collection<String>): List<CapsuleExportItem> =
    buildList {
        add(CapsuleExportItem.PICTURE)
        if ("letter.txt" in extraEntryNames) add(CapsuleExportItem.LETTER)
        if ("voice.m4a" in extraEntryNames) add(CapsuleExportItem.VOICE)
        if ("video.mp4" in extraEntryNames) add(CapsuleExportItem.VIDEO)
    }

/**
 * Natural-language list of ONLY the present items: "picture", "picture and
 * letter", "picture, voice and video". [and] formats the last pair
 * ("%1$s and %2$s") in the viewer's language.
 */
internal fun capsuleExportSummary(
    items: List<CapsuleExportItem>,
    label: (CapsuleExportItem) -> String,
    and: (head: String, last: String) -> String,
): String {
    val labels = items.map(label)
    return when (labels.size) {
        0 -> ""
        1 -> labels[0]
        else -> and(labels.dropLast(1).joinToString(", "), labels.last())
    }
}
