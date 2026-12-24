package dev.hryshyn.remanence.pending

import com.google.crypto.tink.KeysetHandle
import dev.hryshyn.remanence.core.crypto.CapsuleKeysetGenerator
import dev.hryshyn.remanence.core.crypto.PendingCapsulePublisher
import dev.hryshyn.remanence.core.data.network.SessionRequestLease
import java.security.SecureRandom
import kotlin.coroutines.cancellation.CancellationException

/**
 * T186 M12d: shared pending-publication runner (T189 map §4). One held
 * transaction over the whole R3→R4→R5 sequence: the ORIGINAL owner +
 * lease (incarnation pinned) is rechecked after the caller's local
 * awaits and BEFORE every network side effect; bearers are re-read for
 * the same live lease per call, never substituted. Both the sender
 * sheet VM and the Create publish boundary drive this runner, so the
 * fence discipline is identical in both callers.
 *
 * Payload modes: [Authored.manifests] null ⇒ photos-only publication
 * (sheet path with retained originals); non-null ⇒ full
 * recognition+content+photos publication with byte-identical inner
 * bytes (Create boundary path). Declarations always feed S sorted
 * `(kind, ordinal, blob_id)`.
 */
object PendingBoundaryPublish {

    data class PhotoBytes(
        val jpeg: ByteArray,
        val widthPx: Int,
        val heightPx: Int,
    )

    data class ManifestInputs(
        val senderHandleSnapshot: String,
        val frontFingerprintBytes: ByteArray,
        val noteUtf8: String?,
        val expression: PendingCapsulePublisher.ExpressionInput?,
    )

    data class Authored(
        val capsuleId: String,
        val photos: List<PhotoBytes>,
        val manifests: ManifestInputs?,
        val claimExpiresAt: Long,
        val createdAtEpochSeconds: Long,
    )

    data class SenderKeys(
        val userId: String,
        val bundleId: String,
        val signingHandle: KeysetHandle,
        val capsuleKeyset: KeysetHandle,
        val salt32: ByteArray,
    )

    enum class Reason {
        SEND_LIMIT_REACHED,
        SEND_ACCESS_UNAVAILABLE,
        FINALIZE_UNKNOWN,
        NETWORK,
        SESSION_CHANGED,
        CONFLICT,
        BLOCKED,
        RECOVERY_REQUIRED,
        SERVICE_UNAVAILABLE,
        VALIDATION,
        GENERIC,
    }

    sealed interface Result {
        data class Published(
            val deliveryId: String,
            val locatorCode: String,
            val hint: String,
        ) : Result

        data class Failed(val reason: Reason) : Result
    }

    /**
     * One sealed gift with its request keys and how far it got, held in memory
     * by the caller. The server keeps the first draft's sealed bytes, so sealing
     * again could never finish it: a retry goes through [resume] with this.
     */
    class Attempt internal constructor(
        internal val frozen: PendingSendRouteFlow.FrozenIdentity.Pending,
        val capsuleId: String,
        internal val publication: PendingCapsulePublisher.Publication,
        internal val lease: SessionRequestLease,
    ) {
        internal val draftKey = java.util.UUID.randomUUID().toString()
        internal val finalizeKey = java.util.UUID.randomUUID().toString()
        internal val progress = PendingPublishFlow.Progress()
        val finalizeStarted: Boolean get() = progress.finalizeStarted
    }

    private data class Txn(
        val lease: SessionRequestLease,
        val ownerId: String,
    )

    @Suppress("LongParameterList")
    suspend fun run(
        frozen: PendingSendRouteFlow.FrozenIdentity.Pending,
        authored: Authored,
        identity: PendingSenderIdentity,
        pin: PendingServicePin,
        sessionGate: PendingRetirementSessionGate,
        accountProvider: suspend () -> ProofAccount?,
        draftPort: PendingPublishFlow.DraftPort,
        blobPort: PendingPublishFlow.BlobPort,
        finalizePort: PendingPublishFlow.FinalizePort,
        expectedLease: dev.hryshyn.remanence.core.data.network.SessionRequestLease? = null,
        onFinalizeStarted: () -> Unit = {},
        onSealed: (Attempt) -> Unit = {},
    ): Result {
        if (!PendingServicePinConfig.usable(pin)) return Result.Failed(Reason.SERVICE_UNAVAILABLE)
        if (identity.userId.isBlank() || identity.bundleId.isBlank()) {
            return Result.Failed(Reason.RECOVERY_REQUIRED)
        }
        if (authored.photos.isEmpty()) return Result.Failed(Reason.BLOCKED)
        val txn = beginTxn(sessionGate, expectedLease) ?: return Result.Failed(Reason.SESSION_CHANGED)
        if (!checkTxn(sessionGate, accountProvider, txn)) return Result.Failed(Reason.SESSION_CHANGED)
        if (identity.userId != txn.ownerId) return Result.Failed(Reason.SESSION_CHANGED)
        val keys = try {
            SenderKeys(
                identity.userId, identity.bundleId, identity.signingHandle,
                CapsuleKeysetGenerator().generate(),
                ByteArray(32).also { SecureRandom().nextBytes(it) },
            )
        } catch (_: Exception) {
            return Result.Failed(Reason.GENERIC)
        }
        val publication = try {
            if (authored.manifests == null) {
                PendingCapsulePublisher.publish(
                    capsuleId = authored.capsuleId,
                    senderUserId = keys.userId,
                    senderKeyBundleId = keys.bundleId,
                    deliveryTargetId = frozen.deliveryTargetId,
                    serviceKeyId = pin.deploymentUuid,
                    channel = channelOf(frozen) ?: return Result.Failed(Reason.BLOCKED),
                    normalizedDestination = frozen.normalizedDestination,
                    salt32 = keys.salt32,
                    claimExpiresAt = authored.claimExpiresAt,
                    createdAtEpochSeconds = authored.createdAtEpochSeconds,
                    signingHandle = keys.signingHandle,
                    capsuleKeyset = keys.capsuleKeyset,
                    photos = authored.photos.map { it.jpeg },
                    cardSenderPublic = identity.cardPublicHandle.takeIf { frozen.channel == "sms" },
                )
            } else {
                PendingCapsulePublisher.publishFull(
                    capsuleId = authored.capsuleId,
                    senderUserId = keys.userId,
                    senderKeyBundleId = keys.bundleId,
                    deliveryTargetId = frozen.deliveryTargetId,
                    serviceKeyId = pin.deploymentUuid,
                    channel = channelOf(frozen) ?: return Result.Failed(Reason.BLOCKED),
                    normalizedDestination = frozen.normalizedDestination,
                    salt32 = keys.salt32,
                    claimExpiresAt = authored.claimExpiresAt,
                    createdAtEpochSeconds = authored.createdAtEpochSeconds,
                    signingHandle = keys.signingHandle,
                    capsuleKeyset = keys.capsuleKeyset,
                    senderHandleSnapshot = authored.manifests.senderHandleSnapshot,
                    frontFingerprintBytes = authored.manifests.frontFingerprintBytes,
                    photos = authored.photos.map {
                        PendingCapsulePublisher.PhotoInput(it.jpeg, it.widthPx, it.heightPx)
                    },
                    noteUtf8 = authored.manifests.noteUtf8,
                    expression = authored.manifests.expression,
                    cardSenderPublic = identity.cardPublicHandle.takeIf { frozen.channel == "sms" },
                )
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: IllegalArgumentException) {
            return Result.Failed(Reason.VALIDATION)
        } catch (_: Exception) {
            return Result.Failed(Reason.GENERIC)
        }
        // Crypto framing is local work past an await boundary: recheck
        // BEFORE the flow's first network side effect.
        if (!checkTxn(sessionGate, accountProvider, txn)) return Result.Failed(Reason.SESSION_CHANGED)
        val attempt = Attempt(frozen, authored.capsuleId, publication, txn.lease)
        onSealed(attempt)
        return resume(attempt, sessionGate, accountProvider, draftPort, blobPort, finalizePort, onFinalizeStarted)
    }

    /** Sends [attempt], or continues it after a failure: same bytes, same keys, same session. */
    @Suppress("LongParameterList")
    suspend fun resume(
        attempt: Attempt,
        sessionGate: PendingRetirementSessionGate,
        accountProvider: suspend () -> ProofAccount?,
        draftPort: PendingPublishFlow.DraftPort,
        blobPort: PendingPublishFlow.BlobPort,
        finalizePort: PendingPublishFlow.FinalizePort,
        onFinalizeStarted: () -> Unit = {},
    ): Result {
        val publication = attempt.publication
        val flow = PendingPublishFlow(
            draftPort = draftPort,
            blobPort = blobPort,
            finalizePort = finalizePort,
            materialPort = PendingPublishFlow.MaterialPort {
                PendingPublishFlow.PublishMaterial(
                    salt32 = publication.salt32,
                    claimExpiresAt = publication.claimExpiresAt,
                    artifacts = publication.artifacts.map {
                        PendingPublishFlow.ArtifactMaterial(
                            it.blobId, it.kind, it.ordinal, it.ciphertext,
                        )
                    },
                    statementB64 = java.util.Base64.getEncoder()
                        .encodeToString(publication.statement),
                    statementSignature69B64 = java.util.Base64.getEncoder()
                        .encodeToString(publication.signature),
                    escrowPayloadB64 = java.util.Base64.getEncoder()
                        .encodeToString(publication.escrow),
                    cardSealB64 = publication.card?.let { java.util.Base64.getEncoder().encodeToString(it.seal) },
                    senderCodeSealedB64 = publication.card?.let {
                        java.util.Base64.getEncoder().encodeToString(it.senderCodeSealed)
                    },
                    cardCode = publication.card?.code,
                )
            },
            sessionGate = sessionGate,
            accountProvider = accountProvider,
            scope = null,
        )
        return when (
            val published = flow.publish(
                attempt.frozen, attempt.capsuleId, attempt.draftKey, attempt.finalizeKey,
                txnLease = attempt.lease,
                onFinalizeStarted = onFinalizeStarted,
                progress = attempt.progress,
            )
        ) {
            is PendingPublishFlow.State.Published ->
                Result.Published(published.deliveryId, published.locatorCode, published.hint)
            is PendingPublishFlow.State.Failed -> Result.Failed(
                when (published.reason) {
                    PendingPublishFlow.Reason.SEND_LIMIT_REACHED -> Reason.SEND_LIMIT_REACHED
                    PendingPublishFlow.Reason.SEND_ACCESS_UNAVAILABLE -> Reason.SEND_ACCESS_UNAVAILABLE
                    PendingPublishFlow.Reason.FINALIZE_UNKNOWN -> Reason.FINALIZE_UNKNOWN
                    PendingPublishFlow.Reason.NETWORK -> Reason.NETWORK
                    PendingPublishFlow.Reason.SESSION_CHANGED -> Reason.SESSION_CHANGED
                    PendingPublishFlow.Reason.CONFLICT -> Reason.CONFLICT
                    PendingPublishFlow.Reason.BLOCKED -> Reason.BLOCKED
                    else -> Reason.GENERIC
                },
            )
            else -> Result.Failed(Reason.GENERIC)
        }
    }

    private fun channelOf(frozen: PendingSendRouteFlow.FrozenIdentity.Pending): Int? = when (frozen.channel) {
        "email" -> dev.hryshyn.remanence.core.crypto.PendingPublishCrypto.CHANNEL_EMAIL
        "sms" -> dev.hryshyn.remanence.core.crypto.PendingPublishCrypto.CHANNEL_SMS
        else -> null
    }

    private fun beginTxn(
        sessionGate: PendingRetirementSessionGate,
        expectedLease: dev.hryshyn.remanence.core.data.network.SessionRequestLease?,
    ): Txn? {
        val lease = try {
            sessionGate.capture()
        } catch (_: Exception) {
            return null
        } ?: return null
        val ownerId = lease.ownerUserId.toRestString()
        if (ownerId.isBlank()) return null
        // T186 M12e (T188 B4): pin owner AND incarnation to the caller's
        // ORIGINAL capture — same-owner relogin fails closed here.
        if (expectedLease != null &&
            (lease.ownerUserId != expectedLease.ownerUserId ||
                lease.incarnation != expectedLease.incarnation)
        ) {
            return null
        }
        return Txn(lease, ownerId)
    }

    private suspend fun checkTxn(
        sessionGate: PendingRetirementSessionGate,
        accountProvider: suspend () -> ProofAccount?,
        txn: Txn,
    ): Boolean {
        val live = try {
            sessionGate.isLive(txn.lease)
        } catch (_: Exception) {
            return false
        }
        if (!live) return false
        val account = try {
            accountProvider()
        } catch (_: Exception) {
            return false
        }
        // T186 M12e (T188 B3): re-read liveness AFTER the account await —
        // the lease may have died while it was in flight.
        val stillLive = try {
            sessionGate.isLive(txn.lease)
        } catch (_: Exception) {
            return false
        }
        if (!stillLive) return false
        return account != null && !account.userId.isBlank() && account.userId == txn.ownerId
    }
}

/**
 * T186 M12e-boundary: container-assembled ports for the Create publish
 * boundary (real frozen clients + session gate + account + selected
 * pin). Null (legacy/test fixtures) keeps the v1-only path exactly.
 */
data class PendingBoundaryPorts(
    val draft: PendingPublishFlow.DraftPort,
    val blob: PendingPublishFlow.BlobPort,
    val finalize: PendingPublishFlow.FinalizePort,
    val gate: PendingRetirementSessionGate,
    val account: suspend () -> ProofAccount?,
    val pin: () -> PendingServicePin?,
)
