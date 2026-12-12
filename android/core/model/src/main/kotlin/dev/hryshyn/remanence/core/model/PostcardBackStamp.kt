package dev.hryshyn.remanence.core.model

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.CodingErrorAction
import java.time.DateTimeException
import java.time.LocalDate

/**
 * The postage on the white back of the card: where and when the sender says it
 * comes from, and which of the city's stamps they tapped to. ContentManifest
 * field 11 (`PostcardBackStamp`), v2 only, inside the authenticated manifest
 * like the letter. The site's `postcardBackStamp.ts` is the same record.
 *
 * Nothing is written when nothing was chosen, so a manifest without a stamp is
 * byte-for-byte what older builds wrote, and older builds skip the record when
 * it is there (protobuf-lite keeps it as an unknown field).
 *
 * ```
 * message PostcardBackStamp {
 *   optional string city_id = 1;  // curated city slug, e.g. "rome"
 *   optional string place = 2;    // free place label, 1..48 characters
 *   optional string date_iso = 3; // YYYY-MM-DD
 *   uint32 variant = 4;           // 0..3, omitted when 0
 * }
 * ```
 *
 * The record is framed by hand so the canonical `.proto` descriptor (and the
 * server's generated classes, which never read the encrypted manifest) stay
 * unchanged.
 */
data class PostcardBackStamp(
    val cityId: String? = null,
    val place: String? = null,
    val dateIso: String? = null,
    val variant: Int = 0,
) {
    val isEmpty: Boolean get() = cityId == null && place == null && dateIso == null && variant == 0

    val isValid: Boolean
        get() = (cityId == null || CITY_ID.matches(cityId)) &&
            (place == null || placeValid(place)) &&
            (dateIso == null || dateIsoValid(dateIso)) &&
            variant in 0 until VARIANTS

    companion object {
        const val FIELD = 11
        const val PLACE_MAX_CHARS = 48
        const val VARIANTS = 4
        val EMPTY = PostcardBackStamp()

        private val CITY_ID = Regex("^[a-z][a-z0-9-]{1,31}$")
        private val DATE_ISO = Regex("^(\\d{4})-(\\d{2})-(\\d{2})$")
        private val CONTROL = Regex("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]")

        fun placeValid(value: String): Boolean {
            val chars = value.codePointCount(0, value.length)
            return value.trim() == value && chars in 1..PLACE_MAX_CHARS && !CONTROL.containsMatchIn(value)
        }

        fun dateIsoValid(value: String): Boolean {
            val match = DATE_ISO.matchEntire(value) ?: return false
            val (year, month, day) = match.destructured
            if (year.toInt() !in 1900..2199) return false
            return try {
                LocalDate.of(year.toInt(), month.toInt(), day.toInt()); true
            } catch (_: DateTimeException) {
                false
            }
        }

        /** `2026-06-13` → `13.06.2026`, as the postmark and the place line print it. */
        fun postmarkDate(dateIso: String?): String {
            val match = dateIso?.let { DATE_ISO.matchEntire(it) } ?: return ""
            val (year, month, day) = match.destructured
            return "$day.$month.$year"
        }

        /** The record's payload, or null when the sender chose nothing (zero bytes on the wire). */
        fun encode(stamp: PostcardBackStamp?): ByteArray? {
            if (stamp == null || stamp.isEmpty) return null
            require(stamp.isValid) { "postcard back stamp is out of bounds" }
            val out = ByteArrayOutputStream()
            stamp.cityId?.let { out.field(1, it.toByteArray(Charsets.UTF_8)) }
            stamp.place?.let { out.field(2, it.toByteArray(Charsets.UTF_8)) }
            stamp.dateIso?.let { out.field(3, it.toByteArray(Charsets.UTF_8)) }
            if (stamp.variant != 0) { out.varint(4 shl 3); out.varint(stamp.variant) }
            return out.toByteArray()
        }

        /** Field 11 of the manifest root, framed; empty when there is no stamp. */
        fun field(stamp: PostcardBackStamp?): ByteArray {
            val payload = encode(stamp) ?: return ByteArray(0)
            return ByteArrayOutputStream().apply { field(FIELD, payload) }.toByteArray()
        }

        /**
         * Strict, like the site: unknown or repeated fields, bad UTF-8, an empty
         * record or values out of bounds refuse the card.
         */
        fun parse(bytes: ByteArray): PostcardBackStamp {
            val reader = Reader(bytes)
            val seen = HashSet<Int>()
            var cityId: String? = null
            var place: String? = null
            var dateIso: String? = null
            var variant = 0
            while (!reader.done) {
                val tag = reader.varint()
                val field = (tag ushr 3).toInt()
                val wire = (tag and 7L).toInt()
                if (field !in 1..4 || !seen.add(field)) throw IllegalArgumentException("postcard back stamp field $field")
                when (field) {
                    4 -> {
                        if (wire != 0) throw IllegalArgumentException("postcard back stamp variant wire type")
                        val value = reader.varint()
                        if (value !in 0L until VARIANTS.toLong()) throw IllegalArgumentException("postcard back stamp variant")
                        variant = value.toInt()
                    }
                    else -> {
                        if (wire != 2) throw IllegalArgumentException("postcard back stamp text wire type")
                        val text = utf8(reader.bytes())
                        when (field) { 1 -> cityId = text; 2 -> place = text; else -> dateIso = text }
                    }
                }
            }
            val stamp = PostcardBackStamp(cityId, place, dateIso, variant)
            if (stamp.isEmpty || !stamp.isValid) throw IllegalArgumentException("postcard back stamp is out of bounds")
            return stamp
        }

        /**
         * The one field-11 record of a manifest root, or null; throws on a
         * repeated or malformed record. Other fields are skipped untouched.
         */
        fun fromManifest(manifest: ByteArray): PostcardBackStamp? {
            val reader = Reader(manifest)
            var found: ByteArray? = null
            while (!reader.done) {
                val tag = reader.varint()
                val field = (tag ushr 3).toInt()
                when (val wire = (tag and 7L).toInt()) {
                    0 -> reader.varint()
                    1 -> reader.skip(8)
                    2 -> {
                        val payload = reader.bytes()
                        if (field == FIELD) {
                            if (found != null) throw IllegalArgumentException("repeated postcard back stamp")
                            found = payload
                        }
                    }
                    5 -> reader.skip(4)
                    else -> throw IllegalArgumentException("unsupported wire type $wire")
                }
                if (field == FIELD && (tag and 7L) != 2L) throw IllegalArgumentException("postcard back stamp wire type")
            }
            return found?.let(::parse)
        }

        private fun utf8(bytes: ByteArray): String = try {
            Charsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(bytes)).toString()
        } catch (failure: CharacterCodingException) {
            throw IllegalArgumentException("postcard back stamp text is not UTF-8", failure)
        }

        private fun ByteArrayOutputStream.varint(value: Int) {
            var rest = value
            while (rest and 0x7f.inv() != 0) { write((rest and 0x7f) or 0x80); rest = rest ushr 7 }
            write(rest)
        }

        private fun ByteArrayOutputStream.field(number: Int, payload: ByteArray) {
            varint((number shl 3) or 2); varint(payload.size); write(payload)
        }
    }

    private class Reader(private val bytes: ByteArray) {
        private var position = 0
        val done: Boolean get() = position >= bytes.size

        fun varint(): Long {
            var value = 0L
            var shift = 0
            while (shift < 64) {
                if (position >= bytes.size) throw IllegalArgumentException("truncated varint")
                val piece = bytes[position++].toInt() and 0xff
                value = value or ((piece and 0x7f).toLong() shl shift)
                if (piece and 0x80 == 0) return value
                shift += 7
            }
            throw IllegalArgumentException("varint too long")
        }

        fun bytes(): ByteArray {
            val length = varint()
            if (length < 0 || length > bytes.size - position) throw IllegalArgumentException("truncated field")
            val out = bytes.copyOfRange(position, position + length.toInt())
            position += length.toInt()
            return out
        }

        fun skip(count: Int) {
            if (count > bytes.size - position) throw IllegalArgumentException("truncated field")
            position += count
        }
    }
}
