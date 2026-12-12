package dev.hryshyn.remanence.core.crypto

import com.google.crypto.tink.InsecureSecretKeyAccess
import com.google.crypto.tink.KeysetHandle
import com.google.crypto.tink.TinkProtoKeysetFormat
import com.google.protobuf.ByteString
import dev.hryshyn.remanence.core.model.BlobId
import dev.hryshyn.remanence.core.model.CapsuleId
import dev.hryshyn.remanence.core.model.CapsulePhotoIdentity
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.core.model.GeneratorExpressionProjection
import dev.hryshyn.remanence.protocol.delivery_v2.CardSealAadV1
import java.security.MessageDigest

/**
 * T186 M12: sender-side v2 sealed publication (frozen T185
 * `crypto-contract.md` §1–§3). Photo JPEGs in, sealed v2 delivery
 * material out — real Tink/canonical protobuf throughout.
 *
 * Photo-only v2 delivery: each JPEG is sealed under the fresh capsule
 * keyset with the delivery-target-bound v2 AAD
 * (`PendingArtifactCryptor`, kind 3 = PHOTO, ordinal = index,
 * deterministic `CapsulePhotoIdentity` blob ids); D/KC/S/signature/
 * escrow via `PendingPublishCrypto`. The content-manifest/note binding
 * is explicitly NOT faked here — it arrives with the v2
 * content-manifest milestone; recipients open photos through the
 * R12/manifest/blob refs + `PendingArtifactCryptor.decrypt`.
 *
 * Inner payloads are untouched (caller-supplied JPEG bytes are sealed
 * as-is); secrets never log (redacted `toString` on request types is
 * the caller's duty — this object holds no state).
 */
object PendingCapsulePublisher {

    /** Photo count bounds (mirror the v1 pipeline: 1..5 authored photos). */
    const val MIN_PHOTOS: Int = 1
    const val MAX_PHOTOS: Int = 5

    /** Per-photo plaintext ceiling (same as the v1 photo encryptor). */
    const val MAX_PHOTO_BYTES: Int = 8 * 1024 * 1024

    data class SealedArtifact(
        val blobId: String,
        val kind: Int,
        val ordinal: Int,
        val ciphertext: ByteArray,
        val ciphertextSha256: ByteArray,
    )

    /** Authored photo input (JPEG bytes + authored dimensions). */
    data class PhotoInput(
        val jpeg: ByteArray,
        val widthPx: Int,
        val heightPx: Int,
    )

    /**
     * Optional authored expression frame (mirrors the v1
     * `CapsulePublishRequest.expression` + `trackSnapshot` inputs, in
     * crypto-level types). Null = plain content manifest (v1 shape).
     */
    data class ExpressionInput(
        val candidateId: String,
        val expression: GeneratorExpression.ResolvedExpression,
        /** Authored-order content ids, one per photo (required). */
        val contentIds: List<String>,
        val trackSnapshot: CapsuleTrackSnapshotV1?,
        /** Long note read beside the sheet (manifest field 8). */
        val letter: String? = null,
        /** ADR-021: the voice note, sealed as the MEDIA artifact (kind 4). */
        val voice: MediaInput? = null,
        /** ADR-021: the video square, sealed as the VIDEO artifact (kind 5). */
        val video: MediaInput? = null,
        /** Place, date and stamp on the white back (manifest field 11); null or empty writes nothing. */
        val backStamp: dev.hryshyn.remanence.core.model.PostcardBackStamp? = null,
    )

    /**
     * A voice note or a video square: its MP4 and the manifest entry fields.
     * [peaks] is a voice note's; [size] and [posterContentId] a video's.
     */
    class MediaInput(
        val mp4: ByteArray,
        val durationMs: Int,
        val peaks: ByteArray? = null,
        val size: Int = 0,
        val posterContentId: String? = null,
    )

    data class Publication(
        val salt32: ByteArray,
        val claimExpiresAt: Long,
        val artifacts: List<SealedArtifact>,
        val statement: ByteArray,
        val signature: ByteArray,
        /** Empty for a card gift, which leaves no key with the service. */
        val escrow: ByteArray,
        val card: CardMaterial? = null,
    )

    /** ADR-020. [code] stays on this device and on the card; never sent in clear. */
    data class CardMaterial(
        val code: String,
        val seal: ByteArray,
        val senderCodeSealed: ByteArray,
    )

    @Suppress("LongParameterList")
    fun publish(
        capsuleId: String,
        senderUserId: String,
        senderKeyBundleId: String,
        deliveryTargetId: String,
        serviceKeyId: String,
        channel: Int,
        normalizedDestination: String,
        salt32: ByteArray,
        claimExpiresAt: Long,
        createdAtEpochSeconds: Long,
        signingHandle: KeysetHandle,
        capsuleKeyset: KeysetHandle,
        photos: List<ByteArray>,
        cardSenderPublic: KeysetHandle? = null,
    ): Publication {
        require(photos.size in MIN_PHOTOS..MAX_PHOTOS) {
            "pending publication requires 1..5 photos"
        }
        require(salt32.size == 32) { "pending address salt must be 32 bytes" }
        for (photo in photos) {
            require(photo.isNotEmpty() && photo.size <= MAX_PHOTO_BYTES) {
                "pending photo bytes out of budget"
            }
        }
        val capsule = CapsuleId.parseRest(capsuleId)
        val opening = PendingPublishCrypto.addressOpening(channel, normalizedDestination, salt32)
        val commitment = PendingPublishCrypto.addressCommitment(opening)
        val keyBytes = TinkProtoKeysetFormat.serializeKeyset(
            capsuleKeyset, InsecureSecretKeyAccess.get(),
        )
        val keyCommitment = PendingPublishCrypto.keyCommitment(capsuleId, deliveryTargetId, keyBytes)
        val sealed = photos.mapIndexed { index, jpeg ->
            sealPhoto(
                capsuleKeyset, capsuleId, capsule, senderUserId, deliveryTargetId,
                index, jpeg,
            )
        }
        return finalizePublication(
            capsuleId = capsuleId,
            senderUserId = senderUserId,
            senderKeyBundleId = senderKeyBundleId,
            deliveryTargetId = deliveryTargetId,
            serviceKeyId = serviceKeyId,
            claimExpiresAt = claimExpiresAt,
            createdAtEpochSeconds = createdAtEpochSeconds,
            signingHandle = signingHandle,
            commitment = commitment,
            keyCommitment = keyCommitment,
            keyBytes = keyBytes,
            opening = opening,
            salt32 = salt32,
            sealed = sealed,
            normalizedDestination = normalizedDestination,
            cardSenderPublic = cardSenderPublic,
        )
    }

    /**
     * T186 M12c: full-payload publication — recognition (kind 1, ord
     * -1) + content (kind 2, ord -1, note/music/expression preserved)
     * + photos (kind 3), all sealed under the delivery-target AAD with
     * byte-identical inner bytes to the v1 codecs (differential tests).
     * Declarations feed S sorted `(kind, ordinal, blob_id)` per the
     * frozen server validation. This is the payload the publish
     * boundary uses; [publish] stays for the photos-only unit path.
     */
    @Suppress("LongParameterList")
    fun publishFull(
        capsuleId: String,
        senderUserId: String,
        senderKeyBundleId: String,
        deliveryTargetId: String,
        serviceKeyId: String,
        channel: Int,
        normalizedDestination: String,
        salt32: ByteArray,
        claimExpiresAt: Long,
        createdAtEpochSeconds: Long,
        signingHandle: KeysetHandle,
        capsuleKeyset: KeysetHandle,
        senderHandleSnapshot: String,
        frontFingerprintBytes: ByteArray,
        photos: List<PhotoInput>,
        noteUtf8: String?,
        expression: ExpressionInput? = null,
        cardSenderPublic: KeysetHandle? = null,
    ): Publication {
        require(photos.size in MIN_PHOTOS..MAX_PHOTOS) {
            "pending publication requires 1..5 photos"
        }
        require(salt32.size == 32) { "pending address salt must be 32 bytes" }
        for (photo in photos) {
            require(photo.jpeg.isNotEmpty() && photo.jpeg.size <= MAX_PHOTO_BYTES) {
                "pending photo bytes out of budget"
            }
        }
        if (expression != null) {
            require(expression.candidateId.isNotBlank()) { "pending expression candidate id invalid" }
            require(expression.contentIds.size == photos.size) {
                "pending expression content ids must match the photo set"
            }
            require(
                GeneratorExpression.validateResolved(expression.expression) is
                    GeneratorExpression.InputValidation.Valid,
            ) { "pending expression must be structurally valid" }
        }
        val capsule = CapsuleId.parseRest(capsuleId)
        val opening = PendingPublishCrypto.addressOpening(channel, normalizedDestination, salt32)
        val commitment = PendingPublishCrypto.addressCommitment(opening)
        val keyBytes = TinkProtoKeysetFormat.serializeKeyset(
            capsuleKeyset, InsecureSecretKeyAccess.get(),
        )
        val keyCommitment = PendingPublishCrypto.keyCommitment(capsuleId, deliveryTargetId, keyBytes)
        // Recognition manifest: byte-identical inner plaintext to v1.
        val recognitionBlob = blobWithTag(capsule, RECOGNITION_BLOB_BYTE).toRestString()
        val recognitionPlaintext = RecognitionManifestCodec().buildPlaintext(
            capsule, senderHandleSnapshot, createdAtEpochSeconds, null, frontFingerprintBytes,
        )
        val recognitionCiphertext = PendingArtifactCryptor.encrypt(
            capsuleKeyset, capsuleId, recognitionBlob, 1, NON_PHOTO_ORDINAL,
            senderUserId, deliveryTargetId, recognitionPlaintext,
        )
        // Content manifest: byte-identical inner plaintext to v1
        // (plain or expression frame, track snapshot preserved).
        val manifestPhotos = photos.mapIndexed { index, photo ->
            ManifestPhoto(
                CapsulePhotoIdentity.photoBlobId(capsule, index).value,
                index, photo.widthPx, photo.heightPx,
            )
        }
        val contentBlob = blobWithTag(capsule, CONTENT_BLOB_BYTE).toRestString()
        val mediaBlob = blobWithTag(capsule, MEDIA_BLOB_BYTE)
        val videoBlob = blobWithTag(capsule, VIDEO_BLOB_BYTE)
        val manifestVoice = expression?.voice?.let {
            ManifestVoice(mediaBlob.value, it.durationMs, requireNotNull(it.peaks) { "a voice note needs its peaks" })
        }
        val manifestVideo = expression?.video?.let {
            ManifestVideo(videoBlob.value, it.durationMs, it.size, requireNotNull(it.posterContentId) { "a video needs its first frame" })
        }
        val contentPlaintext = if (expression == null) {
            ContentManifestCodec().buildPlaintext(
                capsule, manifestPhotos, noteUtf8, null, null, null,
            )
        } else {
            val blobIdByContentId = CapsulePhotoIdentity.blobIdByContentId(
                capsule, expression.contentIds,
            )
            val projectionHash = GeneratorExpressionProjection.hash(
                expression.expression, expression.candidateId, blobIdByContentId,
            )
            ContentManifestCodec().buildPlaintext(
                capsule, manifestPhotos, noteUtf8,
                Triple(expression.candidateId, projectionHash, expression.expression),
                blobIdByContentId, expression.trackSnapshot, expression.letter,
                manifestVoice, manifestVideo, expression.backStamp,
            )
        }
        val contentCiphertext = PendingArtifactCryptor.encrypt(
            capsuleKeyset, capsuleId, contentBlob, 2, NON_PHOTO_ORDINAL,
            senderUserId, deliveryTargetId, contentPlaintext,
        )
        val sealed = ArrayList<SealedArtifact>(2 + photos.size)
        sealed += SealedArtifact(
            recognitionBlob, 1, NON_PHOTO_ORDINAL, recognitionCiphertext,
            MessageDigest.getInstance("SHA-256").digest(recognitionCiphertext),
        )
        sealed += SealedArtifact(
            contentBlob, 2, NON_PHOTO_ORDINAL, contentCiphertext,
            MessageDigest.getInstance("SHA-256").digest(contentCiphertext),
        )
        photos.forEachIndexed { index, photo ->
            sealed += sealPhoto(
                capsuleKeyset, capsuleId, capsule, senderUserId, deliveryTargetId,
                index, photo.jpeg,
            )
        }
        // ADR-021: the voice note (kind 4) and the video square (kind 5), each MP4.
        for ((kind, blob, media) in listOf(
            Triple(MEDIA_KIND, mediaBlob, expression?.voice),
            Triple(VIDEO_KIND, videoBlob, expression?.video),
        )) {
            if (media == null) continue
            require(media.mp4.size >= 8 && String(media.mp4, 4, 4, Charsets.US_ASCII) == "ftyp") { "pending media must be an MP4" }
            val ciphertext = PendingArtifactCryptor.encrypt(
                capsuleKeyset, capsuleId, blob.toRestString(), kind, NON_PHOTO_ORDINAL,
                senderUserId, deliveryTargetId, media.mp4,
            )
            sealed += SealedArtifact(
                blob.toRestString(), kind, NON_PHOTO_ORDINAL, ciphertext,
                MessageDigest.getInstance("SHA-256").digest(ciphertext),
            )
        }
        // Server-frozen declaration order: (kind, ordinal, blob_id).
        sealed.sortWith(
            compareBy<SealedArtifact>({ it.kind }, { it.ordinal }, { it.blobId }),
        )
        return finalizePublication(
            capsuleId = capsuleId,
            senderUserId = senderUserId,
            senderKeyBundleId = senderKeyBundleId,
            deliveryTargetId = deliveryTargetId,
            serviceKeyId = serviceKeyId,
            claimExpiresAt = claimExpiresAt,
            createdAtEpochSeconds = createdAtEpochSeconds,
            signingHandle = signingHandle,
            commitment = commitment,
            keyCommitment = keyCommitment,
            keyBytes = keyBytes,
            opening = opening,
            salt32 = salt32,
            sealed = sealed,
            normalizedDestination = normalizedDestination,
            cardSenderPublic = cardSenderPublic,
        )
    }

    private fun sealPhoto(
        capsuleKeyset: KeysetHandle,
        capsuleId: String,
        capsule: CapsuleId,
        senderUserId: String,
        deliveryTargetId: String,
        index: Int,
        jpeg: ByteArray,
    ): SealedArtifact {
        val blobId = CapsulePhotoIdentity.photoBlobId(capsule, index).toRestString()
        val ciphertext = PendingArtifactCryptor.encrypt(
            capsuleKeyset, capsuleId, blobId, 3, index,
            senderUserId, deliveryTargetId, jpeg,
        )
        return SealedArtifact(
            blobId, 3, index, ciphertext,
            MessageDigest.getInstance("SHA-256").digest(ciphertext),
        )
    }

    /** Deterministic non-photo blob id (v1 `0x01`/`0x02` tag layout). */
    private fun blobWithTag(capsule: CapsuleId, tag: Int): BlobId {
        val base = capsule.toProtoBytes().toByteArray()
        base[0] = tag.toByte()
        return BlobId.fromProtoBytes(com.google.protobuf.ByteString.copyFrom(base))
    }

    @Suppress("LongParameterList")
    private fun finalizePublication(
        capsuleId: String,
        senderUserId: String,
        senderKeyBundleId: String,
        deliveryTargetId: String,
        serviceKeyId: String,
        claimExpiresAt: Long,
        createdAtEpochSeconds: Long,
        signingHandle: KeysetHandle,
        commitment: ByteArray,
        keyCommitment: ByteArray,
        keyBytes: ByteArray,
        opening: ByteArray,
        salt32: ByteArray,
        sealed: List<SealedArtifact>,
        normalizedDestination: String,
        cardSenderPublic: KeysetHandle?,
    ): Publication {
        val statement = PendingPublishCrypto.buildStatement(
            capsuleId = capsuleId,
            senderUserId = senderUserId,
            senderKeyBundleId = senderKeyBundleId,
            deliveryTargetId = deliveryTargetId,
            addressCommitment = commitment,
            keyCommitment = keyCommitment,
            createdAtEpochSeconds = createdAtEpochSeconds,
            claimExpiresAtEpochSeconds = claimExpiresAt,
            serviceKeyId = serviceKeyId,
            artifacts = sealed.map {
                PendingPublishCrypto.ArtifactDeclaration(
                    it.blobId, it.kind, it.ordinal,
                    it.ciphertext.size.toLong(), it.ciphertextSha256,
                )
            },
        )
        val signature = PendingPublishCrypto.signStatement(signingHandle, statement)
        val statementSha = PendingPublishCrypto.statementSha256(statement)
        if (cardSenderPublic != null) {
            val secret = PendingCardSeal.generateSecret()
            val code = PendingCardSeal.formatCode(secret, normalizedDestination)
            val seal = PendingCardSeal.build(
                secret = secret,
                capsuleAeadKeyset = keyBytes,
                openingCanonical = opening,
                binding = CardSealAadV1.newBuilder()
                    .setVersion(1)
                    .setCapsuleId(ByteString.copyFrom(PendingUuid16.of(capsuleId, "capsule")))
                    .setDeliveryTargetId(ByteString.copyFrom(PendingUuid16.of(deliveryTargetId, "target")))
                    .setSenderUserId(ByteString.copyFrom(PendingUuid16.of(senderUserId, "sender")))
                    .setPublishStatementSha256(ByteString.copyFrom(statementSha))
                    .setAddressCommitment(ByteString.copyFrom(commitment))
                    .setKeyCommitment(ByteString.copyFrom(keyCommitment))
                    .setClaimExpiresAtEpochSeconds(claimExpiresAt)
                    .build(),
            )
            return Publication(
                salt32.copyOf(), claimExpiresAt, sealed, statement, signature, ByteArray(0),
                CardMaterial(
                    code, seal.toByteArray(),
                    PendingCardSeal.sealCodeToSelf(code, capsuleId, cardSenderPublic),
                ),
            )
        }
        val escrow = PendingPublishCrypto.buildEscrow(
            capsuleId = capsuleId,
            deliveryTargetId = deliveryTargetId,
            senderUserId = senderUserId,
            statementSha256 = statementSha,
            addressCommitment = commitment,
            keyCommitment = keyCommitment,
            claimExpiresAtEpochSeconds = claimExpiresAt,
            capsuleAeadKeyset = keyBytes,
            addressOpeningCanonical = opening,
        )
        return Publication(
            salt32.copyOf(), claimExpiresAt, sealed,
            statement, signature, escrow,
        )
    }

    private const val RECOGNITION_BLOB_BYTE: Int = 0x01
    private const val CONTENT_BLOB_BYTE: Int = 0x02
    private const val MEDIA_BLOB_BYTE: Int = 0x03
    private const val VIDEO_BLOB_BYTE: Int = 0x04
    private const val MEDIA_KIND: Int = 4
    private const val VIDEO_KIND: Int = 5
    private const val NON_PHOTO_ORDINAL: Int = -1
}
