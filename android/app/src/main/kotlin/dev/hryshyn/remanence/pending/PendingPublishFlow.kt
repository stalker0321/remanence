package dev.hryshyn.remanence.pending

import dev.hryshyn.remanence.core.data.network.PendingArtifactDeclaration
import dev.hryshyn.remanence.core.data.network.PendingBlobResult
import dev.hryshyn.remanence.core.data.network.PendingDraftResult
import dev.hryshyn.remanence.core.data.network.PendingFinalizeResult
import dev.hryshyn.remanence.core.data.network.PendingPublishFailure
import java.security.MessageDigest
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * T186 M11: v2 sender publication flow (frozen R1 → R3 → R4 → R5).
 *
 * Consumes the durable [PendingSendRouteFlow.FrozenIdentity.Pending]
 * end-to-end (route/target/normalized/channel/deadline/service-key/
 * expiry — never route-id + mode only) and publishes sealed artifacts
 * through the real R3/R4/R5 ports: R3 draft → R4 blob uploads → R5
 * finalize → handwritten 5-char locator code result.
 *
 * Transport orchestration only: sealed ciphertext, canonical S +
 * signature, and escrow arrive via [MaterialPort] (built with
 * `core:crypto` `PendingPublishCrypto`; inner payloads unchanged).
 * Route freeze is enforced (PENDING_V2 only — no v1→pending fallback;
 * known-v1 takes the separate R2 path). One held transaction: the
 * ORIGINAL owner + lease (incarnation pinned) is captured at entry and
 * rechecked after EVERY await — including the local material await —
 * and BEFORE every network side effect; bearers are re-read for the
 * same live lease per call, never substituted. An optional
 * [txnLease] pins the ORIGINAL lease across a caller boundary (owner
 * AND incarnation must match a fresh capture).
 */
class PendingPublishFlow(
    private val draftPort: DraftPort,
    private val blobPort: BlobPort,
    private val finalizePort: FinalizePort,
    private val materialPort: MaterialPort,
    private val sessionGate: PendingRetirementSessionGate,
    private val accountProvider: suspend () -> ProofAccount?,
    private val clockSeconds: () -> Long = { System.currentTimeMillis() / 1000L },
    scope: CoroutineScope? = null,
) {

    fun interface DraftPort {
        suspend fun draft(
            routeId: String,
            capsuleId: String,
            deliveryTargetId: String,
            channel: String,
            destination: String,
            salt32: ByteArray,
            claimExpiresAt: Long,
            artifacts: List<PendingArtifactDeclaration>,
            idempotencyKey: String,
            token: String,
        ): PendingDraftResult
    }

    fun interface BlobPort {
        suspend fun upload(
            deliveryId: String,
            blobId: String,
            ciphertext: ByteArray,
            declaredSize: Long,
            declaredSha256Hex: String,
            token: String,
        ): PendingBlobResult
    }

    fun interface FinalizePort {
        suspend fun finalize(
            deliveryId: String,
            publishStatementB64: String,
            publishSignature69B64: String,
            escrowPayloadB64: String,
            idempotencyKey: String,
            token: String,
            cardSealB64: String?,
            senderCodeSealedB64: String?,
        ): PendingFinalizeResult
    }

    /** Sealed publication material (frozen crypto, caller-built). */
    data class ArtifactMaterial(
        val blobId: String,
        val kind: Int,
        val ordinal: Int,
        val ciphertext: ByteArray,
    )

    data class PublishMaterial(
        val salt32: ByteArray,
        val claimExpiresAt: Long,
        val artifacts: List<ArtifactMaterial>,
        val statementB64: String,
        val statementSignature69B64: String,
        val escrowPayloadB64: String,
        /** ADR-020: set for a card gift; the code never reaches the server. */
        val cardSealB64: String? = null,
        val senderCodeSealedB64: String? = null,
        val cardCode: String? = null,
    )

    /**
     * How far one sealed publication got. Passing the same object with the same
     * material and keys continues it; the server's delivery is never made twice.
     */
    class Progress {
        internal var deliveryId: String? = null
        internal val uploaded = mutableSetOf<String>()

        /** The finalize request was made: the gift may already be published. */
        var finalizeStarted: Boolean = false
            internal set
    }

    fun interface MaterialPort {
        suspend fun material(
            frozen: PendingSendRouteFlow.FrozenIdentity.Pending,
        ): PublishMaterial?
    }

    sealed interface State {
        data object Idle : State
        data object Drafting : State
        data class Uploading(val uploaded: Int, val total: Int) : State
        data object Finalizing : State

        /** Handwritten 5-char code result (server-masked hint beside it). */
        data class Published(
            val deliveryId: String,
            val locatorCode: String,
            val hint: String,
        ) : State

        data class Failed(val reason: Reason) : State
    }

    enum class Reason {
        SEND_LIMIT_REACHED,
        SEND_ACCESS_UNAVAILABLE,
        FINALIZE_UNKNOWN,
        NETWORK,
        SESSION_CHANGED,
        CONFLICT,
        BLOCKED,
        GENERIC,
    }

    private val launchScope: CoroutineScope? = scope

    private val _state = MutableStateFlow<State>(State.Idle)
    val state: StateFlow<State> = _state.asStateFlow()

    /**
     * T186 M12b (T188 C3): one held transaction — the ORIGINAL owner +
     * lease (owner AND incarnation pinned in the captured lease object).
     * After EVERY await (local material/identity/content work and every
     * network call) and BEFORE every side effect, [checkTxn] requires
     * the SAME lease still live and the current account still the
     * ORIGINAL owner. Bearers are re-read for the same live lease per
     * call (ordinary rotation never bumps the incarnation, so same-owner
     * refresh keeps working); a NEW lease is never substituted, so an
     * A→B switch cannot continue B-side work for A's frozen route.
     */
    private data class Txn(
        val lease: dev.hryshyn.remanence.core.data.network.SessionRequestLease,
        val ownerId: String,
    )

    private fun beginTxn(expectedLease: dev.hryshyn.remanence.core.data.network.SessionRequestLease? = null): Txn? {
        val lease = try {
            sessionGate.capture()
        } catch (_: Exception) {
            return null
        } ?: return null
        val ownerId = lease.ownerUserId.toRestString()
        if (ownerId.isBlank()) return null
        // T186 M12e (T188 B4): pin owner AND incarnation to the caller's
        // ORIGINAL capture. A same-owner logout/relogin mints a new
        // incarnation and fails closed here; an ordinary bearer rotation
        // keeps both values and passes.
        if (expectedLease != null &&
            (lease.ownerUserId != expectedLease.ownerUserId ||
                lease.incarnation != expectedLease.incarnation)
        ) {
            return null
        }
        return Txn(lease, ownerId)
    }

    private fun txnLive(txn: Txn): Boolean = try {
        sessionGate.isLive(txn.lease)
    } catch (_: Exception) {
        false
    }

    /** Fresh bearer for the SAME live lease (null when dead/rotated-out). */
    private fun txnBearer(txn: Txn): String? {
        if (!txnLive(txn)) return null
        return try {
            sessionGate.accessTokenFor(txn.lease).takeIf { !it.isNullOrBlank() }
        } catch (_: Exception) {
            null
        }
    }

    /** Owner fence against the ORIGINAL transaction owner (not a new lease). */
    private suspend fun checkTxn(txn: Txn): Boolean {
        if (!txnLive(txn)) return false
        val account = try {
            accountProvider()
        } catch (_: Exception) {
            return false
        }
        // T186 M12e (T188 B3): re-read liveness AFTER the account await —
        // the lease may have died while it was in flight. One read before
        // the await is not a fence.
        if (!txnLive(txn)) return false
        return account != null && !account.userId.isBlank() && account.userId == txn.ownerId
    }

    /**
     * Publishes one frozen pending route. Suspends (no owned scope kept;
     * callers launch). Idempotency keys are caller-supplied per stage so
     * retries replay canonically. [txnLease] pins the ORIGINAL
     * transaction lease across a caller boundary (owner AND incarnation
     * must match a fresh capture, else fail-closed before R3).
     */
    suspend fun publish(
        frozen: PendingSendRouteFlow.FrozenIdentity.Pending,
        capsuleId: String,
        draftIdempotencyKey: String,
        finalizeIdempotencyKey: String,
        txnLease: dev.hryshyn.remanence.core.data.network.SessionRequestLease? = null,
        onFinalizeStarted: () -> Unit = {},
        progress: Progress = Progress(),
    ): State {
        _state.value = State.Drafting
        return try {
            publishFlow(frozen, capsuleId, draftIdempotencyKey, finalizeIdempotencyKey, txnLease, progress) {
                progress.finalizeStarted = true
                onFinalizeStarted()
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            State.Failed(if (progress.finalizeStarted) Reason.FINALIZE_UNKNOWN else Reason.GENERIC).also { _state.value = it }
        }.also { _state.value = it }
    }

    /** Fire-and-forget entry when a scope is provided. */
    fun publishAsync(
        frozen: PendingSendRouteFlow.FrozenIdentity.Pending,
        capsuleId: String,
        draftIdempotencyKey: String,
        finalizeIdempotencyKey: String,
        txnLease: dev.hryshyn.remanence.core.data.network.SessionRequestLease? = null,
    ) {
        val scope = launchScope ?: return
        scope.launch {
            publish(frozen, capsuleId, draftIdempotencyKey, finalizeIdempotencyKey, txnLease)
        }
    }

    private suspend fun publishFlow(
        frozen: PendingSendRouteFlow.FrozenIdentity.Pending,
        capsuleId: String,
        draftKey: String,
        finalizeKey: String,
        txnLease: dev.hryshyn.remanence.core.data.network.SessionRequestLease?,
        progress: Progress,
        onFinalizeStarted: () -> Unit,
    ): State {
        val txn = beginTxn(txnLease) ?: return State.Failed(Reason.SESSION_CHANGED)
        if (!checkTxn(txn)) return State.Failed(Reason.SESSION_CHANGED)
        val material = try {
            materialPort.material(frozen)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            null
        } ?: return State.Failed(Reason.BLOCKED)
        if (material.salt32.size != 32 || material.artifacts.isEmpty()) {
            return State.Failed(Reason.BLOCKED)
        }
        // The material await may have outlived the lease: recheck BEFORE
        // the first network side effect (R3), with a fresh bearer.
        if (!checkTxn(txn)) return State.Failed(Reason.SESSION_CHANGED)
        val draftToken = txnBearer(txn) ?: return State.Failed(Reason.SESSION_CHANGED)
        val declarations = material.artifacts.map { artifact ->
            PendingArtifactDeclaration(
                blobId = artifact.blobId,
                kind = artifact.kind,
                ordinal = artifact.ordinal,
                ciphertextSize = artifact.ciphertext.size.toLong(),
                ciphertextSha256Hex = shaHex(artifact.ciphertext),
            )
        }
        _state.value = State.Drafting
        val deliveryId = progress.deliveryId ?: run {
            val draft = try {
                draftPort.draft(
                    frozen.routeId, capsuleId, frozen.deliveryTargetId,
                    frozen.channel, frozen.normalizedDestination,
                    material.salt32, material.claimExpiresAt,
                    declarations, draftKey, draftToken,
                )
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                return State.Failed(Reason.NETWORK)
            }
            if (!checkTxn(txn)) return State.Failed(Reason.SESSION_CHANGED)
            when (draft) {
                is PendingDraftResult.Draft -> draft.deliveryId.also { progress.deliveryId = it }
                is PendingDraftResult.Failure -> return State.Failed(mapFailure(draft.reason, draft.retryable))
            }
        }
        var uploaded = 0
        for (artifact in material.artifacts) {
            // Once finalize was asked for, the server takes no more blobs and needs none.
            if (progress.finalizeStarted || artifact.blobId in progress.uploaded) {
                uploaded += 1
                continue
            }
            _state.value = State.Uploading(uploaded, material.artifacts.size)
            // Same transaction owner/incarnation for every blob stage —
            // never a substituted lease — with a fresh bearer per call.
            if (!checkTxn(txn)) return State.Failed(Reason.SESSION_CHANGED)
            val blobToken = txnBearer(txn) ?: return State.Failed(Reason.SESSION_CHANGED)
            val declaration = declarations[uploaded]
            val uploadedResult = try {
                blobPort.upload(
                    deliveryId, artifact.blobId, artifact.ciphertext,
                    declaration.ciphertextSize, declaration.ciphertextSha256Hex,
                    blobToken,
                )
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                return State.Failed(Reason.NETWORK)
            }
            if (!checkTxn(txn)) return State.Failed(Reason.SESSION_CHANGED)
            when (uploadedResult) {
                is PendingBlobResult.Uploaded -> {
                    progress.uploaded += artifact.blobId
                    uploaded += 1
                }
                is PendingBlobResult.Failure ->
                    return State.Failed(mapFailure(uploadedResult.reason, uploadedResult.retryable))
            }
        }
        _state.value = State.Finalizing
        if (!checkTxn(txn)) return State.Failed(Reason.SESSION_CHANGED)
        val finalToken = txnBearer(txn) ?: return State.Failed(Reason.SESSION_CHANGED)
        onFinalizeStarted()
        val finalized = try {
            finalizePort.finalize(
                deliveryId, material.statementB64, material.statementSignature69B64,
                material.escrowPayloadB64, finalizeKey, finalToken,
                material.cardSealB64, material.senderCodeSealedB64,
            )
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            return State.Failed(Reason.FINALIZE_UNKNOWN)
        }
        if (!checkTxn(txn)) return State.Failed(Reason.SESSION_CHANGED)
        return when (finalized) {
            is PendingFinalizeResult.Finalized ->
                State.Published(finalized.deliveryId, material.cardCode ?: finalized.locatorCode, finalized.hint)
            is PendingFinalizeResult.Failure -> State.Failed(when (finalized.reason) {
                PendingPublishFailure.SEND_LIMIT_REACHED -> Reason.SEND_LIMIT_REACHED
                PendingPublishFailure.SEND_ACCESS_UNAVAILABLE -> Reason.SEND_ACCESS_UNAVAILABLE
                PendingPublishFailure.IDEMPOTENCY_CONFLICT -> Reason.CONFLICT
                else -> Reason.FINALIZE_UNKNOWN
            })
        }
    }

    private fun shaHex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes)
            .joinToString("") { "%02x".format(it) }

    private fun mapFailure(reason: PendingPublishFailure, retryable: Boolean): Reason = when (reason) {
        PendingPublishFailure.NETWORK,
        PendingPublishFailure.RATE_LIMITED,
        -> Reason.NETWORK
        PendingPublishFailure.AUTH_INVALID -> Reason.SESSION_CHANGED
        PendingPublishFailure.ROUTE_STALE,
        PendingPublishFailure.PROTOCOL_UNSUPPORTED,
        -> Reason.BLOCKED
        PendingPublishFailure.IDEMPOTENCY_CONFLICT -> Reason.CONFLICT
        // A gateway or server outage passes like a lost connection does.
        else -> if (retryable) Reason.NETWORK else Reason.GENERIC
    }
}
