package dev.hryshyn.remanence.core.model

import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Field 11 framing, pinned to the same bytes as the site's `postcard-back-stamp.test.ts`. */
class PostcardBackStampTest {
    private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }
    private fun hexOf(text: String) = hex(text.toByteArray(Charsets.UTF_8))

    @Test
    fun emptyOrNullStampWritesZeroBytes() {
        assertNull(PostcardBackStamp.encode(null))
        assertNull(PostcardBackStamp.encode(PostcardBackStamp.EMPTY))
        assertEquals(0, PostcardBackStamp.field(null).size)
        assertEquals(0, PostcardBackStamp.field(PostcardBackStamp()).size)
        assertTrue(PostcardBackStamp().isEmpty)
    }

    @Test
    fun recordMatchesTheSiteBytes() {
        val stamp = PostcardBackStamp(cityId = "rome", dateIso = "2026-06-13", variant = 2)
        val field = PostcardBackStamp.field(stamp)
        assertEquals("5a14" + "0a04" + hexOf("rome") + "1a0a" + hexOf("2026-06-13") + "2002", hex(field))
        assertEquals(stamp, PostcardBackStamp.fromManifest(field))
    }

    @Test
    fun ownPlaceRoundTripsAndVariantZeroIsOmitted() {
        val stamp = PostcardBackStamp(place = "Дача у озера", dateIso = "2026-08-18")
        val payload = requireNotNull(PostcardBackStamp.encode(stamp))
        val place = "Дача у озера".toByteArray(Charsets.UTF_8)
        assertEquals("12" + "%02x".format(place.size) + hex(place) + "1a0a" + hexOf("2026-08-18"), hex(payload))
        assertEquals(stamp, PostcardBackStamp.parse(payload))
    }

    @Test
    fun strictParseRefusesForgedRecords() {
        assertFailsWith<IllegalArgumentException> { PostcardBackStamp.parse(byteArrayOf(0x20, 0x07)) } // variant 7
        assertFailsWith<IllegalArgumentException> { PostcardBackStamp.parse(byteArrayOf(0x2a, 0x01, 0x41)) } // field 5
        assertFailsWith<IllegalArgumentException> { PostcardBackStamp.parse(byteArrayOf(0x12, 0x02, 0xc3.toByte(), 0x28)) } // bad UTF-8
        assertFailsWith<IllegalArgumentException> { PostcardBackStamp.parse(ByteArray(0)) } // empty record
        val twice = PostcardBackStamp.field(PostcardBackStamp(cityId = "rome"))
        assertFailsWith<IllegalArgumentException> { PostcardBackStamp.fromManifest(twice + twice) }
        assertFailsWith<IllegalArgumentException> {
            PostcardBackStamp.encode(PostcardBackStamp(place = " padded ", dateIso = "2026-02-30"))
        }
    }

    @Test
    fun postmarkDatePrintsDayMonthYear() {
        assertEquals("13.06.2026", PostcardBackStamp.postmarkDate("2026-06-13"))
        assertEquals("", PostcardBackStamp.postmarkDate(null))
        assertContentEquals(ByteArray(0), PostcardBackStamp.field(null))
    }
}
