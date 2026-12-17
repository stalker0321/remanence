package dev.hryshyn.remanence.ui.capsule

import dev.hryshyn.remanence.core.crypto.ExpressionReceiverAdmission
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.ui.collage.BundledCollageRenderCapability

/**
 * Reader over the exact snapshot retained by the incoming presentation
 * preparation gate. It performs no Room, filesystem, identity, or network
 * reread and does not own the handle; [PresentationGrantAuthority] does.
 */
internal class IncomingPresentationContentSource(
    private val prepared: PreparedIncomingPresentation,
) : CapsuleContentReader {
    override suspend fun photoCount(capsuleId: String): Int {
        require(capsuleId == prepared.capsuleId.toRestString()) { "capsule binding mismatch" }
        return prepared.photoCount
    }

    override suspend fun loadPhoto(capsuleId: String, ordinal: Int): DecryptedPhoto {
        require(capsuleId == prepared.capsuleId.toRestString()) { "capsule binding mismatch" }
        return DecryptedPhoto(ordinal, prepared.loadPhoto(ordinal))
    }

    override suspend fun noteText(capsuleId: String): String? {
        require(capsuleId == prepared.capsuleId.toRestString()) { "capsule binding mismatch" }
        return prepared.noteText()
    }

    override suspend fun trackSnapshot(capsuleId: String): CapsuleTrackSnapshotV1? {
        require(capsuleId == prepared.capsuleId.toRestString()) { "capsule binding mismatch" }
        return prepared.trackSnapshot()
    }

    override suspend fun letter(capsuleId: String): String? {
        require(capsuleId == prepared.capsuleId.toRestString()) { "capsule binding mismatch" }
        return prepared.letter()
    }

    override suspend fun backStamp(capsuleId: String): dev.hryshyn.remanence.core.model.PostcardBackStamp? {
        require(capsuleId == prepared.capsuleId.toRestString()) { "capsule binding mismatch" }
        return prepared.backStamp()
    }

    override suspend fun selfAddressed(capsuleId: String): Boolean {
        require(capsuleId == prepared.capsuleId.toRestString()) { "capsule binding mismatch" }
        return prepared.selfAddressed
    }

    override suspend fun voice(capsuleId: String): dev.hryshyn.remanence.core.crypto.ManifestVoice? {
        require(capsuleId == prepared.capsuleId.toRestString()) { "capsule binding mismatch" }
        return prepared.voice()
    }

    override suspend fun loadVoice(capsuleId: String): ByteArray? {
        require(capsuleId == prepared.capsuleId.toRestString()) { "capsule binding mismatch" }
        return prepared.loadVoice()
    }

    override suspend fun video(capsuleId: String): dev.hryshyn.remanence.core.crypto.ManifestVideo? {
        require(capsuleId == prepared.capsuleId.toRestString()) { "capsule binding mismatch" }
        return prepared.video()
    }

    override suspend fun loadVideo(capsuleId: String): ByteArray? {
        require(capsuleId == prepared.capsuleId.toRestString()) { "capsule binding mismatch" }
        return prepared.loadVideo()
    }

    override suspend fun presentationAdmission(capsuleId: String): CapsulePresentationAdmission {
        require(capsuleId == prepared.capsuleId.toRestString()) { "capsule binding mismatch" }
        if (prepared.protocolVersion == 1) return CapsulePresentationAdmission.LegacyV1
        return when (val admitted = prepared.expressionAdmission(BundledCollageRenderCapability)) {
            is ExpressionReceiverAdmission.Result.Supported ->
                CapsulePresentationAdmission.Ber1(admitted.expression)
            is ExpressionReceiverAdmission.Result.Unsupported ->
                CapsulePresentationAdmission.Unsupported(admitted.reason)
        }
    }
}
