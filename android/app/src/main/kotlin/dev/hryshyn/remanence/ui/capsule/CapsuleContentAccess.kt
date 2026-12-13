package dev.hryshyn.remanence.ui.capsule

import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.GeneratorExpression

/**
 * ADR-018 receiver presentation admission for one authenticated capsule:
 * - [LegacyV1] keeps the existing individual-photo path unchanged;
 * - [Ber1] renders the sealed exact BER1 expression;
 * - [Unsupported] renders NOTHING plus a typed notice (never a fallback
 *   photo layout over a v2-intended capsule).
 */
sealed interface CapsulePresentationAdmission {
    data object LegacyV1 : CapsulePresentationAdmission

    data class Ber1(
        val expression: GeneratorExpression.ResolvedExpression,
    ) : CapsulePresentationAdmission

    data class Unsupported(val reason: String) : CapsulePresentationAdmission
}

/**
 * FIX-REVIEW2-03: the UI-facing surface of on-demand capsule decryption.
 * Production routes may only reach [CapsuleContentSource] through
 * [GrantGuardedCapsuleContentSource], which revalidates the live memory-only
 * scan grant around every operation.
 */
interface CapsuleContentReader {
    suspend fun photoCount(capsuleId: String): Int

    suspend fun loadPhoto(capsuleId: String, ordinal: Int): DecryptedPhoto

    suspend fun noteText(capsuleId: String): String?

    /**
     * S2b-receiver: the sealed v2-only track snapshot, or null when the
     * manifest carries none.
     *
     * Default: a reader with no content-manifest view reports null, so
     * every existing reader/test is unchanged (mirrors the
     * [presentationAdmission] default below).
     */
    suspend fun trackSnapshot(capsuleId: String): CapsuleTrackSnapshotV1? = null

    /** The long note read beside the sheet (manifest field 8), or null. */
    suspend fun letter(capsuleId: String): String? = null

    /** Place, date and stamp on the white back (manifest field 11), or null. */
    suspend fun backStamp(capsuleId: String): dev.hryshyn.remanence.core.model.PostcardBackStamp? = null

    /** True when the sender sent this card to themselves: its back reads "to myself", not "from @me". */
    suspend fun selfAddressed(capsuleId: String): Boolean = false

    /** The voice note in the song band (manifest field 9), or null. */
    suspend fun voice(capsuleId: String): dev.hryshyn.remanence.core.crypto.ManifestVoice? = null

    /** The voice note's decrypted MP4, owned by the caller (zero it after use), or null. */
    suspend fun loadVoice(capsuleId: String): ByteArray? = null

    /** The video square over its poster's tile (manifest field 10), or null. */
    suspend fun video(capsuleId: String): dev.hryshyn.remanence.core.crypto.ManifestVideo? = null

    /** The video square's decrypted MP4, owned by the caller (zero it after use), or null. */
    suspend fun loadVideo(capsuleId: String): ByteArray? = null

    /**
     * Default: a reader that has no content-manifest view is treated as the
     * legacy v1 photo path, so every existing reader/test is unchanged.
     */
    suspend fun presentationAdmission(capsuleId: String): CapsulePresentationAdmission =
        CapsulePresentationAdmission.LegacyV1
}

/** Opaque route-local binding; navigation itself carries only a grant ID. */
internal class CapsuleContentBinding(
    val capsuleId: String,
    val reader: CapsuleContentReader,
) {
    override fun toString(): String = "CapsuleContentBinding(<redacted>)"
}

/**
 * FIX-REVIEW2-03 / FIX-REVIEW3-02: every on-demand decrypt/page load
 * revalidates the SAME grant through THE authoritative manager both BEFORE
 * and AFTER the suspended operation - one validator, no second source of
 * truth. An expired, consumed, or wrong grant decrypts nothing and never
 * yields plaintext: a photo that finished decrypting into a dead grant has
 * its bytes zeroed before the refusal propagates. (A note is an immutable
 * String and cannot be scrubbed; it is simply refused.)
 */
class GrantGuardedCapsuleContentSource(
    private val delegate: CapsuleContentReader,
    private val validateLiveGrant: () -> Unit,
) : CapsuleContentReader {

    override suspend fun photoCount(capsuleId: String): Int {
        validateLiveGrant()
        val count = delegate.photoCount(capsuleId)
        validateLiveGrant()
        return count
    }

    override suspend fun loadPhoto(capsuleId: String, ordinal: Int): DecryptedPhoto {
        validateLiveGrant()
        val photo = delegate.loadPhoto(capsuleId, ordinal)
        try {
            // The grant must still be alive now that plaintext exists.
            validateLiveGrant()
        } catch (refused: Exception) {
            photo.jpegBytes.fill(0)
            throw refused
        }
        return photo
    }

    override suspend fun noteText(capsuleId: String): String? {
        validateLiveGrant()
        val note = delegate.noteText(capsuleId)
        validateLiveGrant()
        return note
    }

    override suspend fun trackSnapshot(capsuleId: String): CapsuleTrackSnapshotV1? {
        validateLiveGrant()
        // Immutable validated data like the note: refused on a dead grant,
        // no scrub needed (no mutable plaintext bytes).
        val snapshot = delegate.trackSnapshot(capsuleId)
        validateLiveGrant()
        return snapshot
    }

    override suspend fun letter(capsuleId: String): String? {
        validateLiveGrant()
        val letter = delegate.letter(capsuleId)
        validateLiveGrant()
        return letter
    }

    override suspend fun backStamp(capsuleId: String): dev.hryshyn.remanence.core.model.PostcardBackStamp? {
        validateLiveGrant()
        val stamp = delegate.backStamp(capsuleId)
        validateLiveGrant()
        return stamp
    }

    override suspend fun selfAddressed(capsuleId: String): Boolean {
        validateLiveGrant()
        return delegate.selfAddressed(capsuleId)
    }

    override suspend fun voice(capsuleId: String): dev.hryshyn.remanence.core.crypto.ManifestVoice? {
        validateLiveGrant()
        val voice = delegate.voice(capsuleId)
        validateLiveGrant()
        return voice
    }

    override suspend fun loadVoice(capsuleId: String): ByteArray? {
        validateLiveGrant()
        val sound = delegate.loadVoice(capsuleId)
        try {
            validateLiveGrant()
        } catch (refused: Exception) {
            sound?.fill(0)
            throw refused
        }
        return sound
    }

    override suspend fun video(capsuleId: String): dev.hryshyn.remanence.core.crypto.ManifestVideo? {
        validateLiveGrant()
        val video = delegate.video(capsuleId)
        validateLiveGrant()
        return video
    }

    override suspend fun loadVideo(capsuleId: String): ByteArray? {
        validateLiveGrant()
        val film = delegate.loadVideo(capsuleId)
        try {
            validateLiveGrant()
        } catch (refused: Exception) {
            film?.fill(0)
            throw refused
        }
        return film
    }

    override suspend fun presentationAdmission(capsuleId: String): CapsulePresentationAdmission {
        validateLiveGrant()
        val admission = delegate.presentationAdmission(capsuleId)
        validateLiveGrant()
        return admission
    }
}
