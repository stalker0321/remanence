package dev.hryshyn.remanence.pending

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.crypto.tink.KeysetHandle
import dev.hryshyn.remanence.core.crypto.CapsuleKeysetGenerator
import dev.hryshyn.remanence.core.crypto.PendingCapsulePublisher
import dev.hryshyn.remanence.core.crypto.PendingPublishCrypto
import dev.hryshyn.remanence.core.data.network.SendRouteFailure
import java.security.SecureRandom
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** Authenticated sender identity + ARK-ready keys for one publication. */
data class PendingSenderIdentity(
    val userId: String,
    val bundleId: String,
    val signingHandle: KeysetHandle,
    /** ADR-020: the sender's own HPKE public key, for reading the code back. */
    val cardPublicHandle: KeysetHandle? = null,
)

/** Raw sender content for one pending gift (photo JPEGs as authored). */
data class PendingSenderContent(
    val photoJpegs: List<ByteArray>,
)

fun interface PendingSenderContentPort {
    suspend fun content(capsuleId: String): PendingSenderContent?
}

fun interface PendingSenderIdentityPort {
    suspend fun identity(): PendingSenderIdentity?
}

/**
 * T186 M12e: resolves a frozen v1 route to the existing directory
 * snapshot (userId + key-bundle match, ACTIVE bundle). Null when the
 * directory cannot prove the pair — the frozen route alone never
 * substitutes for directory ownership.
 */
fun interface PendingV1ResolvePort {
    suspend fun resolve(userId: String, bundleId: String, token: String): dev.hryshyn.remanence.core.data.network.ResolvedHandleSnapshot?
}

/**
 * T186 M12: actual v2 sender caller (isolated EMAIL/PHONE destination →
 * existing R1 freeze → real R3/R4/R5 publication → displayed 5-char
 * code). Owns the `PendingSendRouteFlow` freeze and drives a caller-built
 * `PendingPublishFlow`; crypto framing via `PendingCapsulePublisher`
 * (photo-only v2; manifest/note binding follows, never faked).
 *
 * Branch discipline: `EXISTING_USER_V1` hands the frozen v1 identity out
 * for the existing zero-escrow pipeline (no pending material, no
 * escrow, no fallback ever); `PENDING_V2` requires the out-of-band
 * service pin (null ⇒ BLOCKED, never an invented UUID), ARK-ready
 * identity (null ⇒ recovery BLOCKED) and content. When authored
 * content is present the sheet publishes immediately; when the sheet
 * has no content yet the frozen route is handed out for the normal
 * publish boundary instead (`DeferredForAuthoring` — never a fake
 * empty publication). One held transaction (T188 C3): the ORIGINAL R1
 * owner + lease is rechecked after the identity/content awaits and
 * before every side effect, and pinned across the publish-flow
 * boundary; bearers are re-read for the same live lease per call,
 * never substituted.
 */
class PendingSenderViewModel(
    private val freezePort: PendingSendRouteFlow.SendRoutePort,
    private val publishFlowFactory: (PendingPublishFlow.MaterialPort) -> PendingPublishFlow,
    private val contentPort: PendingSenderContentPort,
    private val identityPort: PendingSenderIdentityPort,
    private val servicePinProvider: () -> PendingServicePin?,
    private val sessionGate: PendingRetirementSessionGate,
    private val accountProvider: suspend () -> ProofAccount?,
    private val clockSeconds: () -> Long = { System.currentTimeMillis() / 1000L },
    /**
     * T186 M12d: frozen-route handoff. Invoked with the frozen identity
     * as soon as R1 freezes (BOTH modes), so the caller can bind it for
     * the normal publish boundary (session store) even when this sheet
     * defers publication. Defaults to no-op (unit surfaces).
     */
    private val onFrozenRoute: (PendingSendRouteFlow.FrozenIdentity) -> Unit = {},
    /**
     * T186 M12e: existing-pipeline handoff for a frozen v1 route.
     * Invoked with the directory-proven snapshot (user + bundle match,
     * ACTIVE) so the caller can run the ordinary confirm→publish path
     * with zero escrow. Never invoked on mismatch (fail closed, still
     * `KnownV1` display).
     */
    private val onResolvedHandle: (dev.hryshyn.remanence.core.data.network.ResolvedHandleSnapshot) -> Unit = {},
    /**
     * T186 M12e: directory ownership proof for frozen v1 routes. Null
     * keeps the frozen display without the existing-pipeline handoff.
     */
    private val v1ResolvePort: PendingV1ResolvePort? = null,
    /**
     * T186 M12e-gap2: the capsule id is supplied by the actual Create
     * caller (the session capsule), so the R1-frozen
     * `route.capsule_id` is the SAME uuid the boundary later publishes
     * under R3 (the server requires equality). Defaults to a random
     * uuid (unit surfaces).
     */
    private val capsuleIdProvider: () -> String = run {
        val id = java.util.UUID.randomUUID().toString();
        { id }
    },
    scope: CoroutineScope? = null,
) : ViewModel() {

    sealed interface State {
        data object Idle : State
        data object Freezing : State

        /**
         * Known bound v1 route: hand this frozen identity to the existing
         * zero-escrow pipeline. Nothing pending was built — no escrow, no
         * code, no fallback in either direction.
         */
        data class KnownV1(
            val identity: PendingSendRouteFlow.FrozenIdentity.V1,
        ) : State

        /**
         * T186 M12d: frozen PENDING_V2 route with no authored content at
         * the sheet — publication is deferred to the normal publish
         * boundary (which seals the authored payload), never faked
         * empty here. The identity is already handed out via
         * [onFrozenRoute].
         */
        data class DeferredForAuthoring(
            val identity: PendingSendRouteFlow.FrozenIdentity.Pending,
        ) : State

        data object Publishing : State
        data class Published(
            val deliveryId: String,
            val locatorCode: String,
            val hint: String,
        ) : State

        data class Failed(val message: Message) : State
    }

    enum class Message {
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
        /** Known account, but the directory re-check did not confirm it: back to the number step. */
        RECIPIENT_UNVERIFIED,
        GENERIC,
    }

    private val launchScope: CoroutineScope = scope ?: viewModelScope
    private var finalizedAttempt: Pair<String, String>? = null
    private var finalizationMessage = Message.FINALIZE_UNKNOWN

    private val _state = MutableStateFlow<State>(State.Idle)
    val state: StateFlow<State> = _state.asStateFlow()

    private val _destination = MutableStateFlow("")
    val destination: StateFlow<String> = _destination.asStateFlow()

    private val _kind = MutableStateFlow("phone")
    val kind: StateFlow<String> = _kind.asStateFlow()

    fun onDestinationChange(value: String) {
        _destination.value = value
    }

    fun onKindChange(kind: String) {
        if (kind == "email" || kind == "phone") _kind.value = kind
    }

    /**
     * T186 M12b (T188 C3): one held sender transaction — the ORIGINAL
     * owner + lease (incarnation pinned). Rechecked after EVERY await
     * (identity, content, R1) and BEFORE every side effect; the same
     * owner + lease is pinned across the publish-flow boundary via
 * [Txn.lease] (owner AND incarnation must match a fresh capture).
     */
    private data class Txn(
        val lease: dev.hryshyn.remanence.core.data.network.SessionRequestLease,
        val ownerId: String,
    )

    private fun beginTxn(): Txn? {
        val lease = try {
            sessionGate.capture()
        } catch (_: Exception) {
            return null
        } ?: return null
        val ownerId = lease.ownerUserId.toRestString()
        if (ownerId.isBlank()) return null
        return Txn(lease, ownerId)
    }

    private fun txnLive(txn: Txn): Boolean = try {
        sessionGate.isLive(txn.lease)
    } catch (_: Exception) {
        false
    }

    private fun txnBearer(txn: Txn): String? {
        if (!txnLive(txn)) return null
        return try {
            sessionGate.accessTokenFor(txn.lease).takeIf { !it.isNullOrBlank() }
        } catch (_: Exception) {
            null
        }
    }

    private suspend fun checkTxn(txn: Txn): Boolean {
        if (!txnLive(txn)) return false
        val account = try {
            accountProvider()
        } catch (_: Exception) {
            return false
        }
        // T186 M12e (T188 B3): re-read liveness AFTER the account await —
        // the lease may have died while it was in flight.
        if (!txnLive(txn)) return false
        return account != null && !account.userId.isBlank() && account.userId == txn.ownerId
    }

    fun send() {
        if (_state.value !is State.Idle && _state.value !is State.Failed) return
        val rawDestination = _destination.value.trim()
        val kind = _kind.value
        if (rawDestination.isBlank() || (kind != "email" && kind != "phone")) {
            _state.value = State.Failed(Message.VALIDATION)
            return
        }
        _state.value = State.Freezing
        launchScope.launch {
            _state.value = try {
                sendFlow(rawDestination, kind)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                State.Failed(Message.GENERIC)
            }
        }
    }

    fun reset() {
        _state.value = State.Idle
    }

    private suspend fun sendFlow(rawDestination: String, kind: String): State {
        val txn = beginTxn() ?: return State.Failed(Message.SESSION_CHANGED)
        if (!checkTxn(txn)) return State.Failed(Message.SESSION_CHANGED)
        val capsuleId = capsuleIdProvider()
        if (finalizedAttempt == (txn.ownerId to capsuleId)) return State.Failed(finalizationMessage)
        val draftKey = java.util.UUID.randomUUID().toString()
        val freezeToken = txnBearer(txn) ?: return State.Failed(Message.SESSION_CHANGED)
        val routeFlow = PendingSendRouteFlow(freezePort)
        val frozen = try {
            routeFlow.freeze(capsuleId, kind, rawDestination, draftKey, freezeToken)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            return State.Failed(Message.NETWORK)
        }
        if (!checkTxn(txn)) return State.Failed(Message.SESSION_CHANGED)
        return when (frozen) {
            is PendingSendRouteFlow.State.Frozen -> {
                // The route is frozen: hand it out for the normal publish
                // boundary regardless of what this sheet does next.
                try {
                    onFrozenRoute(frozen.identity)
                } catch (_: Exception) {
                    return State.Failed(Message.GENERIC)
                }
                when (val identity = frozen.identity) {
                    is PendingSendRouteFlow.FrozenIdentity.V1 -> {
                        if (resolveV1ForExistingPipeline(txn, identity)) State.KnownV1(identity)
                        else State.Failed(Message.RECIPIENT_UNVERIFIED)
                    }
                    is PendingSendRouteFlow.FrozenIdentity.Pending ->
                        publishPending(txn, identity, capsuleId)
                }
            }
            is PendingSendRouteFlow.State.Failed -> State.Failed(mapRouteFailure(frozen.reason))
            else -> State.Failed(Message.GENERIC)
        }
    }

    /**
     * T186 M12e: proves a frozen v1 route against the directory (same
     * transaction fences) and hands the proven snapshot to the existing
     * pipeline. Mismatch/unknown/failure ⇒ no callback (fail closed);
     * the frozen display still stands.
     */
    private suspend fun resolveV1ForExistingPipeline(
        txn: Txn,
        identity: PendingSendRouteFlow.FrozenIdentity.V1,
    ): Boolean {
        val port = v1ResolvePort ?: return true
        if (!checkTxn(txn)) return false
        val token = txnBearer(txn) ?: return false
        val snapshot = try {
            port.resolve(identity.userId, identity.keyBundleId, token)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            null
        } ?: return false
        if (!checkTxn(txn)) return false
        if (snapshot.keyBundleStatus != "ACTIVE") return false
        if (snapshot.userId.toRestString() != identity.userId) return false
        if (snapshot.keyBundleId.toRestString() != identity.keyBundleId) return false
        return try {
            onResolvedHandle(snapshot)
            true
        } catch (_: Exception) {
            // The handoff did not land: the caller must not show a dead success.
            false
        }
    }

    private suspend fun publishPending(
        txn: Txn,
        frozen: PendingSendRouteFlow.FrozenIdentity.Pending,
        capsuleId: String,
    ): State {
        // Out-of-band pin usability (not blankness): a malformed
        // configured pin BLOCKS publication instead of minting S under
        // a key that can never verify.
        val pin = try {
            servicePinProvider()
        } catch (_: Exception) {
            null
        }
        if (!PendingServicePinConfig.usable(pin)) {
            return State.Failed(Message.SERVICE_UNAVAILABLE)
        }
        val serviceKeyId = pin!!.deploymentUuid
        // ARK-readiness: signing keys must unwrap (recovery otherwise).
        // Both awaits are fenced against the ORIGINAL transaction owner.
        val identity = try {
            identityPort.identity()
        } catch (_: Exception) {
            null
        } ?: return State.Failed(Message.RECOVERY_REQUIRED)
        if (!checkTxn(txn)) return State.Failed(Message.SESSION_CHANGED)
        if (identity.userId.isBlank() || identity.bundleId.isBlank()) {
            return State.Failed(Message.RECOVERY_REQUIRED)
        }
        if (identity.userId != txn.ownerId) {
            // Identity drifted from the ORIGINAL transaction owner.
            return State.Failed(Message.SESSION_CHANGED)
        }
        val content = try {
            contentPort.content(capsuleId)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            null
        }
        if (!checkTxn(txn)) return State.Failed(Message.SESSION_CHANGED)
        val photos = content?.photoJpegs
        if (photos.isNullOrEmpty()) {
            // No authored content at the sheet: defer to the normal
            // publish boundary (already handed out above) — never a
            // fake empty publication here.
            return State.DeferredForAuthoring(frozen)
        }
        val channel = when (frozen.channel) {
            "email" -> PendingPublishCrypto.CHANNEL_EMAIL
            "sms" -> PendingPublishCrypto.CHANNEL_SMS
            else -> return State.Failed(Message.BLOCKED)
        }
        val capsuleKeyset = try {
            CapsuleKeysetGenerator().generate()
        } catch (_: Exception) {
            return State.Failed(Message.GENERIC)
        }
        val salt = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val finalizeKey = java.util.UUID.randomUUID().toString()
        val publication = try {
            PendingCapsulePublisher.publish(
                capsuleId = capsuleId,
                senderUserId = identity.userId,
                senderKeyBundleId = identity.bundleId,
                deliveryTargetId = frozen.deliveryTargetId,
                serviceKeyId = serviceKeyId,
                channel = channel,
                normalizedDestination = frozen.normalizedDestination,
                salt32 = salt,
                claimExpiresAt = frozen.claimDeadline,
                createdAtEpochSeconds = clockSeconds(),
                signingHandle = identity.signingHandle,
                capsuleKeyset = capsuleKeyset,
                photos = photos,
            )
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: IllegalArgumentException) {
            return State.Failed(Message.VALIDATION)
        } catch (_: Exception) {
            return State.Failed(Message.GENERIC)
        }
        _state.value = State.Publishing
        // Pin the ORIGINAL R1 transaction owner across the flow
        // boundary: a switch since freeze fails closed inside.
        if (!checkTxn(txn)) return State.Failed(Message.SESSION_CHANGED)
        val flow = publishFlowFactory(
            PendingPublishFlow.MaterialPort {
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
                )
            },
        )
        return when (
            val published = flow.publish(
                frozen, capsuleId,
                java.util.UUID.randomUUID().toString(), finalizeKey,
                txnLease = txn.lease,
                onFinalizeStarted = {
                    finalizedAttempt = txn.ownerId to capsuleId
                    finalizationMessage = Message.FINALIZE_UNKNOWN
                },
            )
        ) {
            is PendingPublishFlow.State.Published ->
                State.Published(published.deliveryId, published.locatorCode, published.hint)
            is PendingPublishFlow.State.Failed -> {
                val message = if (finalizedAttempt == (txn.ownerId to capsuleId) &&
                    published.reason !in setOf(PendingPublishFlow.Reason.SEND_LIMIT_REACHED,
                        PendingPublishFlow.Reason.SEND_ACCESS_UNAVAILABLE)) Message.FINALIZE_UNKNOWN
                    else mapPublishReason(published.reason)
                if (finalizedAttempt == (txn.ownerId to capsuleId)) finalizationMessage = message
                State.Failed(message)
            }
            else -> State.Failed(Message.GENERIC)
        }
    }

    private fun mapRouteFailure(reason: SendRouteFailure): Message = when (reason) {
        SendRouteFailure.NETWORK,
        SendRouteFailure.RATE_LIMITED,
        -> Message.NETWORK
        SendRouteFailure.AUTH_INVALID -> Message.SESSION_CHANGED
        SendRouteFailure.HANDLE_REQUIRED_FOR_SEND,
        SendRouteFailure.ADDRESS_UNAVAILABLE,
        SendRouteFailure.VALIDATION_FAILED,
        -> Message.VALIDATION
        else -> Message.GENERIC
    }

    private fun mapPublishReason(reason: PendingPublishFlow.Reason): Message = when (reason) {
        PendingPublishFlow.Reason.SEND_LIMIT_REACHED -> Message.SEND_LIMIT_REACHED
        PendingPublishFlow.Reason.SEND_ACCESS_UNAVAILABLE -> Message.SEND_ACCESS_UNAVAILABLE
        PendingPublishFlow.Reason.FINALIZE_UNKNOWN -> Message.FINALIZE_UNKNOWN
        PendingPublishFlow.Reason.NETWORK -> Message.NETWORK
        PendingPublishFlow.Reason.SESSION_CHANGED -> Message.SESSION_CHANGED
        PendingPublishFlow.Reason.CONFLICT -> Message.CONFLICT
        PendingPublishFlow.Reason.BLOCKED -> Message.BLOCKED
        else -> Message.GENERIC
    }
}
