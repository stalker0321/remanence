package dev.hryshyn.remanence.core.crypto

import com.google.protobuf.ByteString
import dev.hryshyn.remanence.core.model.CapsuleId
import dev.hryshyn.remanence.core.model.GeneratorEditorialRows
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.core.model.GeneratorExpressionProjection
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import dev.hryshyn.remanence.protocol.v1.ContentManifest
import dev.hryshyn.remanence.protocol.v1.PhotoEntry
import java.nio.ByteBuffer
import java.security.GeneralSecurityException
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

/**
 * Field 11 (`PostcardBackStamp`) in the content manifest: round-trips on v2,
 * writes zero bytes when null or empty (every golden stays byte-identical),
 * and fails closed on a v1 frame or a malformed record.
 */
class ContentManifestCodecBackStampTest {

    private val codec = ContentManifestCodec()
    private val capsuleUuid = UUID.fromString("1f0a1234-5678-4abc-9def-aabbccdd2001")
    private val capsule = CapsuleId(capsuleUuid)
    private val contentIds = listOf("c0", "c1", "c2")
    private val blobUuids = listOf(
        UUID.fromString("af0a1234-5678-4abc-9def-aabbccdd0001"),
        UUID.fromString("af0a1234-5678-4abc-9def-aabbccdd0002"),
        UUID.fromString("af0a1234-5678-4abc-9def-aabbccdd0003"),
    )

    private fun uuidBytes(uuid: UUID): ByteArray =
        ByteBuffer.allocate(16).putLong(uuid.mostSignificantBits).putLong(uuid.leastSignificantBits).array()

    private fun photos() = blobUuids.mapIndexed { index, id -> ManifestPhoto(id, index, 1000, 1000) }

    private fun blobMap(): Map<String, ByteArray> = contentIds.mapIndexed { i, id -> id to uuidBytes(blobUuids[i]) }.toMap()

    private fun ber1(): GeneratorExpression.ResolvedExpression {
        val input = GeneratorExpression.GeneratorInput(
            ownerId = "owner-1", epoch = 7L,
            photos = contentIds.mapIndexed { index, id ->
                GeneratorExpression.PhotoRef(id, index, 1000, 1000, ('a' + index).toString().repeat(64))
            },
            note = null, music = null,
        )
        return (GeneratorEditorialRows.plan(input) as GeneratorEditorialRows.PlanResult.Planned).expression
    }

    private fun v2(stamp: PostcardBackStamp?, letter: String? = null): ByteArray {
        val expression = ber1()
        val hash = GeneratorExpressionProjection.hash(expression, "cand-1", blobMap())
        return codec.buildPlaintext(
            capsule, photos(), null, Triple("cand-1", hash, expression), blobMap(),
            letter = letter, backStamp = stamp,
        )
    }

    private fun parse(bytes: ByteArray) = codec.parseAndValidate(bytes, uuidBytes(capsuleUuid))

    @Test
    fun nullOrEmptyStampKeepsTheManifestByteIdentical() {
        val legacy = run {
            val expression = ber1()
            val hash = GeneratorExpressionProjection.hash(expression, "cand-1", blobMap())
            codec.buildPlaintext(capsule, photos(), null, Triple("cand-1", hash, expression), blobMap())
        }
        assertContentEquals(legacy, v2(null))
        assertContentEquals(legacy, v2(PostcardBackStamp.EMPTY))
        assertContentEquals(legacy, v2(PostcardBackStamp(variant = 0)))
        assertNull(parse(legacy).backStamp)
        // v1 is untouched as well.
        val v1 = codec.buildPlaintext(capsule, photos(), "hi", null, null)
        assertContentEquals(v1, codec.buildPlaintext(capsule, photos(), "hi", null, null, backStamp = PostcardBackStamp.EMPTY))
    }

    @Test
    fun stampRoundTripsAndIsAppendedAsField11() {
        val plain = v2(null, letter = "a whole letter")
        listOf(
            PostcardBackStamp(cityId = "rome", dateIso = "2026-06-13", variant = 2),
            PostcardBackStamp(place = "Arnhem", dateIso = "2026-12-12"),
            PostcardBackStamp(variant = 3),
        ).forEach { stamp ->
            val bytes = v2(stamp, letter = "a whole letter")
            assertContentEquals(plain + PostcardBackStamp.field(stamp), bytes)
            val content = parse(bytes)
            assertEquals(stamp, content.backStamp)
            assertEquals("a whole letter", content.letter)
        }
    }

    @Test
    fun stampRidesTheSealedRoundTrip() {
        TinkPrimitives.ensureRegistered()
        val keyset = CapsuleKeysetGenerator().generate()
        val routing = RecognitionManifestCodec.RoutingContext(
            capsuleId = capsule,
            blobId = dev.hryshyn.remanence.core.model.BlobId(UUID.fromString("6f0a1234-5678-4abc-9def-aabbccdd6007")),
            senderUserId = dev.hryshyn.remanence.core.model.UserId(UUID.fromString("3f0a1234-5678-4abc-9def-aabbccdd3003")),
            recipientUserId = dev.hryshyn.remanence.core.model.UserId(UUID.fromString("4f0a1234-5678-4abc-9def-aabbccdd4004")),
        )
        val stamp = PostcardBackStamp(cityId = "kyoto", dateIso = "2026-04-01", variant = 1)
        val sealed = codec.buildAndEncryptV2(
            keyset, routing, photos(), null, "cand-1", ber1(), blobMap(), null, backStamp = stamp,
        )
        assertEquals(stamp, codec.decryptAndParse(keyset, routing, sealed).backStamp)
    }

    @Test
    fun stampNeedsTheV2FrameAndValidValues() {
        assertFailsWith<IllegalArgumentException> {
            codec.buildPlaintext(capsule, photos(), null, null, null, backStamp = PostcardBackStamp(cityId = "rome"))
        }
        assertFailsWith<IllegalArgumentException> { v2(PostcardBackStamp(place = " Arnhem")) }
        assertFailsWith<IllegalArgumentException> { v2(PostcardBackStamp(dateIso = "2026-13-01")) }
    }

    @Test
    fun v1FrameCarryingField11FailsClosed() {
        val v1 = ContentManifest.newBuilder()
            .setProtocolVersion(1)
            .setCapsuleId(ByteString.copyFrom(uuidBytes(capsuleUuid)))
            .apply {
                blobUuids.forEachIndexed { index, id ->
                    addPhotos(PhotoEntry.newBuilder().setBlobId(ByteString.copyFrom(uuidBytes(id))).setOrdinal(index)
                        .setMediaType("image/jpeg").setWidth(1000).setHeight(1000))
                }
            }.build().toByteArray()
        parse(v1) // the plain v1 frame is fine
        assertFailsWith<GeneralSecurityException> { parse(v1 + PostcardBackStamp.field(PostcardBackStamp(cityId = "rome"))) }
    }

    @Test
    fun malformedOrRepeatedField11FailsClosed() {
        val plain = v2(null)
        val record = PostcardBackStamp.field(PostcardBackStamp(cityId = "rome"))
        assertFailsWith<GeneralSecurityException> { parse(plain + record + record) }
        assertFailsWith<GeneralSecurityException> { parse(plain + byteArrayOf(0x5a, 0x02, 0x20, 0x07)) } // variant 7
        assertFailsWith<GeneralSecurityException> { parse(plain + byteArrayOf(0x5a, 0x00)) } // empty record
        assertFailsWith<GeneralSecurityException> { parse(plain + byteArrayOf(0x58, 0x01)) } // wrong wire type
    }
}
