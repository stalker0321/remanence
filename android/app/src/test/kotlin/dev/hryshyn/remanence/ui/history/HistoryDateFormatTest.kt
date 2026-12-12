package dev.hryshyn.remanence.ui.history

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneOffset
import java.util.Locale

class HistoryDateFormatTest {
    @Test fun timestampsShowDateAndMinutesButNoSeconds() {
        val text = formatHistoryDate("2026-11-05T14:07:53Z", Locale.US, ZoneOffset.UTC)
        assertTrue(text, text.contains("2:07"))
        assertFalse(text, text.contains("53"))
    }

    @Test fun unparsableValueIsShownAsIs() {
        assertEquals("soon", formatHistoryDate("soon", Locale.US, ZoneOffset.UTC))
    }
}
