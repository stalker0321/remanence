package dev.hryshyn.remanence.ui.capsule

import dev.hryshyn.remanence.protocol.v1.RecipientEnvelopePlaintext
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import dev.hryshyn.remanence.core.crypto.CapsuleArtifactCryptor
import dev.hryshyn.remanence.core.crypto.CapsuleKeysetParser
import dev.hryshyn.remanence.core.crypto.ContentManifestCodec
import dev.hryshyn.remanence.core.crypto.ContentManifestContent
import dev.hryshyn.remanence.core.crypto.ExpressionReceiverAdmission
import dev.hryshyn.remanence.core.crypto.RecipientEnvelopeCryptor
import dev.hryshyn.remanence.core.data.db.RemanenceLocalDatabase
import dev.hryshyn.remanence.core.data.outbox.OutboxArtifactKind
import dev.hryshyn.remanence.core.model.ArtifactAadInput
import dev.hryshyn.remanence.core.model.BlobId
import dev.hryshyn.remanence.core.model.CapsuleArtifactKind
import dev.hryshyn.remanence.core.model.CapsuleId
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.KeyBundleId
import dev.hryshyn.remanence.core.model.RecipientEnvelopeContextInput
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.ui.collage.BundledCollageRenderCapability

/**
 * FIX-M1-007-13 / FIX-REVIEW-04 / FIX-REVIEW2-01: the REAL capsule content
 * source behind the presentation. Every photo is decrypted on demand from its
 * ciphertext file under the exact artifact AAD built from the SEPARATE
 * strictly-parsed persisted sender and recipient identities; the note comes
 * from the decrypted content manifest. Malformed non-null identity material
 * fails closed - nothing decrypts, nothing falls back to the authenticated
 * account. Nothing is written to disk in plaintext (docs/security.md 12).
 *
 * M2-P03: every outbox lookup/list carries the owning local account resolved
 * by [ownerUserIdProvider]; another login can neither resolve nor decrypt any
 * prior account's presentation material.
 */
class CapsuleContentSource(
    private val database: RemanenceLocalDatabase,
    private val encryptionPrivateHandle: com.google.crypto.tink.KeysetHandle,
    private val ownerUserIdProvider: suspend () -> String,
) : CapsuleContentReader {

    private suspend fun requireOwnerUserId(): String = ownerUserIdProvider()

    /** Separate routing identities resolved from the persisted capsule row. */
    private data class Routing(
        val senderUserId: UserId,
        val recipientUserId: UserId,
        val recipientKeyBundleId: KeyBundleId,
    )

    /**
     * FIX-REVIEW2-01: strict parse via THE shared routing policy. Corrupt
     * rows refuse every decryption; there is no own-account substitution.
     */
    private fun routing(row: dev.hryshyn.remanence.core.data.db.OutboxCapsuleEntity): Routing =
        when (val resolution = dev.hryshyn.remanence.identity.CapsuleRoutingPolicy.resolve(row)) {
            is dev.hryshyn.remanence.identity.CapsuleRoutingResolution.Resolved -> Routing(
                senderUserId = resolution.senderUserId,
                recipientUserId = resolution.recipientUserId,
                recipientKeyBundleId = resolution.recipientKeyBundleId,
            )
            is dev.hryshyn.remanence.identity.CapsuleRoutingResolution.Corrupt ->
                throw IllegalStateException("corrupt capsule routing: ${resolution.field}")
        }

    private suspend fun routing(capsuleId: String): Routing =
        routing(requireNotNull(
            database.outboxCapsuleDao()
                .getByCapsuleIdAndOwner(capsuleId, requireOwnerUserId()),
        ) {
            "unknown capsule"
        })

    /** Opens the envelope and returns the validated protocol-v1 keyset. */
    private suspend fun capsuleKeyset(capsuleId: String): com.google.crypto.tink.KeysetHandle =
        withContext(Dispatchers.IO) {
            val uuid = UUID.fromString(capsuleId)
            val row = requireNotNull(
                database.outboxCapsuleDao()
                    .getByCapsuleIdAndOwner(capsuleId, requireOwnerUserId()),
            ) {
                "unknown capsule"
            }
            val routing = routing(row)
            val envelopeBytes = java.io.File(requireNotNull(row.envelopePath)).readBytes()
            val opened = RecipientEnvelopeCryptor().open(
                encryptionPrivateHandle,
                RecipientEnvelopeContextInput(
                    CapsuleId(uuid),
                    routing.senderUserId,
                    routing.recipientUserId,
                    routing.recipientKeyBundleId,
                ),
                envelopeBytes,
            )
            CapsuleKeysetParser().parseExactAes256GcmTink(
                RecipientEnvelopePlaintext.parseFrom(opened).capsuleAeadKeyset.toByteArray(),
            )
        }

    private suspend fun photoRouting(capsuleUuid: UUID, blobId: BlobId, ordinal: Int): ArtifactAadInput {
        val routing = routing(capsuleUuid.toString())
        return ArtifactAadInput(
            capsuleId = CapsuleId(capsuleUuid),
            blobId = blobId,
            artifactKind = CapsuleArtifactKind.PHOTO,
            ordinal = ordinal,
            senderUserId = routing.senderUserId,
            recipientUserId = routing.recipientUserId,
        )
    }

    /** Number of encrypted photo blobs declared for this capsule. */
    override suspend fun photoCount(capsuleId: String): Int =
        database.outboxBlobDao()
            .getAllByCapsuleIdAndOwner(capsuleId, requireOwnerUserId())
            .count { it.kind == OutboxArtifactKind.PHOTO.name }

    /** Decrypts one photo page strictly on demand. */
    override suspend fun loadPhoto(capsuleId: String, ordinal: Int): DecryptedPhoto =
        withContext(Dispatchers.IO) {
            val uuid = UUID.fromString(capsuleId)
            val blobs = database.outboxBlobDao()
                .getAllByCapsuleIdAndOwner(capsuleId, requireOwnerUserId())
            val blobRow = blobs.first {
                it.kind == OutboxArtifactKind.PHOTO.name && it.ordinal == ordinal
            }
            val keyset = capsuleKeyset(capsuleId)
            val ciphertext = java.io.File(blobRow.localCiphertextPath).readBytes()
            val plaintext = CapsuleArtifactCryptor().decrypt(
                keyset,
                photoRouting(uuid, BlobId(UUID.fromString(blobRow.blobId)), ordinal),
                ciphertext,
            )
            DecryptedPhoto(ordinal = ordinal, jpegBytes = plaintext)
        }

    /** Decrypts the authenticated content manifest (v1 or v2), or null if absent. */
    private suspend fun decryptContent(capsuleId: String): ContentManifestContent? =
        withContext(Dispatchers.IO) {
            val uuid = UUID.fromString(capsuleId)
            val blobs = database.outboxBlobDao()
                .getAllByCapsuleIdAndOwner(capsuleId, requireOwnerUserId())
            val contentRow = blobs.firstOrNull { it.kind == OutboxArtifactKind.CONTENT_MANIFEST.name }
                ?: return@withContext null
            val keyset = capsuleKeyset(capsuleId)
            val ciphertext = java.io.File(contentRow.localCiphertextPath).readBytes()
            val manifestRouting = routing(capsuleId)
            ContentManifestCodec().decryptAndParse(
                keyset,
                dev.hryshyn.remanence.core.crypto.RecognitionManifestCodec.RoutingContext(
                    CapsuleId(uuid),
                    BlobId(UUID.fromString(contentRow.blobId)),
                    manifestRouting.senderUserId,
                    manifestRouting.recipientUserId,
                ),
                ciphertext,
            )
        }

    /** Decrypts the optional note from the content manifest. */
    override suspend fun noteText(capsuleId: String): String? = decryptContent(capsuleId)?.note

    /** Decrypts the optional sealed track snapshot (v2-only) from the content manifest. */
    override suspend fun trackSnapshot(capsuleId: String): CapsuleTrackSnapshotV1? =
        decryptContent(capsuleId)?.trackSnapshot

    override suspend fun letter(capsuleId: String): String? = decryptContent(capsuleId)?.letter

    override suspend fun backStamp(capsuleId: String): dev.hryshyn.remanence.core.model.PostcardBackStamp? =
        decryptContent(capsuleId)?.backStamp

    override suspend fun selfAddressed(capsuleId: String): Boolean = withContext(Dispatchers.IO) {
        val row = database.outboxCapsuleDao().getByCapsuleIdAndOwner(capsuleId, requireOwnerUserId())
            ?: return@withContext false
        val routing = routing(row)
        routing.senderUserId == routing.recipientUserId
    }

    override suspend fun voice(capsuleId: String): dev.hryshyn.remanence.core.crypto.ManifestVoice? =
        decryptContent(capsuleId)?.voice

    /** The sender's own voice note: the MEDIA blob the manifest names, decrypted on demand. */
    override suspend fun loadVoice(capsuleId: String): ByteArray? {
        val voice = voice(capsuleId) ?: return null
        return loadOwnMedia(capsuleId, voice.blobId, OutboxArtifactKind.MEDIA, CapsuleArtifactKind.MEDIA)
    }

    override suspend fun video(capsuleId: String): dev.hryshyn.remanence.core.crypto.ManifestVideo? =
        decryptContent(capsuleId)?.video

    /** The sender's own video square: the VIDEO blob the manifest names, decrypted on demand. */
    override suspend fun loadVideo(capsuleId: String): ByteArray? {
        val video = video(capsuleId) ?: return null
        return loadOwnMedia(capsuleId, video.blobId, OutboxArtifactKind.VIDEO, CapsuleArtifactKind.VIDEO)
    }

    private suspend fun loadOwnMedia(
        capsuleId: String,
        blobId: UUID,
        outboxKind: OutboxArtifactKind,
        kind: CapsuleArtifactKind,
    ): ByteArray = withContext(Dispatchers.IO) {
        val row = database.outboxBlobDao()
            .getAllByCapsuleIdAndOwner(capsuleId, requireOwnerUserId())
            .single { it.kind == outboxKind.name && UUID.fromString(it.blobId) == blobId }
        val routing = routing(capsuleId)
        CapsuleArtifactCryptor().decrypt(
            capsuleKeyset(capsuleId),
            ArtifactAadInput(
                capsuleId = CapsuleId(UUID.fromString(capsuleId)),
                blobId = BlobId(blobId),
                artifactKind = kind,
                ordinal = -1,
                senderUserId = routing.senderUserId,
                recipientUserId = routing.recipientUserId,
            ),
            java.io.File(row.localCiphertextPath).readBytes(),
        )
    }

    /**
     * ADR-018: a v2 outbox capsule (e.g. a self-send) renders its sealed
     * exact BER1 expression; v1 keeps the existing photo path; an
     * unadmittable v2 renders NOTHING.
     */
    override suspend fun presentationAdmission(capsuleId: String): CapsulePresentationAdmission {
        val content = decryptContent(capsuleId) ?: return CapsulePresentationAdmission.LegacyV1
        if (content.protocolVersion == 1) return CapsulePresentationAdmission.LegacyV1
        return when (val admitted = ExpressionReceiverAdmission.admit(content, BundledCollageRenderCapability)) {
            is ExpressionReceiverAdmission.Result.Supported ->
                CapsulePresentationAdmission.Ber1(admitted.expression)
            is ExpressionReceiverAdmission.Result.Unsupported ->
                CapsulePresentationAdmission.Unsupported(admitted.reason)
        }
    }
}
