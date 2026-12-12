package dev.hryshyn.remanence.ui.capsule

import org.junit.Assert.assertEquals
import org.junit.Test

class CapsuleExportSummaryTest {
    private val label = { item: CapsuleExportItem ->
        when (item) {
            CapsuleExportItem.PICTURE -> "picture"
            CapsuleExportItem.LETTER -> "letter"
            CapsuleExportItem.VOICE -> "voice"
            CapsuleExportItem.VIDEO -> "video"
        }
    }
    private val and = { head: String, last: String -> "$head and $last" }

    private fun summary(vararg entries: String) =
        capsuleExportSummary(capsuleExportItems(entries.toList()), label, and)

    @Test fun photosOnlyNamesOnlyThePicture() = assertEquals("picture", summary())

    @Test fun photosAndLetter() = assertEquals("picture and letter", summary("letter.txt"))

    @Test fun photosVideoAndVoiceSkipTheLetter() =
        assertEquals("picture, voice and video", summary("video.mp4", "voice.m4a"))

    @Test fun everythingIsListedInFixedOrder() =
        assertEquals(
            "picture, letter, voice and video",
            summary("video.mp4", "voice.m4a", "letter.txt"),
        )

    @Test fun unknownEntriesAreNeverClaimed() = assertEquals("picture", summary("notes.bin"))
}
