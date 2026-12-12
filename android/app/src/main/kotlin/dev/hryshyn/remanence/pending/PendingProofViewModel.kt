package dev.hryshyn.remanence.pending

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.crypto.tink.KeysetHandle
import dev.hryshyn.remanence.core.crypto.PendingClaimChallenge
import dev.hryshyn.remanence.core.crypto.PendingClaimIntent
import dev.hryshyn.remanence.core.crypto.PendingPublishVerifier
import dev.hryshyn.remanence.core.data.network.ClaimOptionsResult
import dev.hryshyn.remanence.core.data.network.ContinueResult
import dev.hryshyn.remanence.core.data.network.GiftLookupFailure
import dev.hryshyn.remanence.core.data.network.VerificationResult
import dev.hryshyn.remanence.protocol.delivery_v2.ClaimBindingV1
import dev.hryshyn.remanence.protocol.delivery_v2.PendingPublishStatementV2
import java.security.GeneralSecurityException
import java.util.Base64
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Narrow seams with real callers (container adapters wrap the frozen clients). */
fun interface ProofContinuePort {
    suspend fun continueFrom(reference: String, token: String): ContinueResult
}

/** Two-method seam: request an attempt, then check the code. Plain interface. */
interface ProofVerifyPort {
    suspend fun request(
        deliveryId: String,
        destination: String,
        smsConsent: Boolean,
        nowSeconds: Long,
        idempotencyKey: String,
        token: String,
    ): VerificationResult

    suspend fun check(deliveryId: String, attemptId: String, code: String, token: String): VerificationResult
}

fun interface ProofOptionsPort {
    suspend fun options(deliveryId: String, token: String): ClaimOptionsResult
}

fun interface ProofClaimPort {
    suspend fun submit(
        deliveryId: String,
        intentB64: String,
        intentSignature69B64: String,
        idempotencyKey: String,
        token: String,
        envelopeB64: String?,
        cardProofB64: String?,
    ): dev.hryshyn.remanence.core.data.network.ClaimSubmitResult
}

/** ADR-020: find first gifts by a proven phone number. */
interface PhoneProofPort {
    suspend fun start(phoneE164: String, token: String): dev.hryshyn.remanence.core.data.network.PhoneProofStart
    suspend fun check(proofId: String, code: String, token: String): dev.hryshyn.remanence.core.data.network.PhoneProofCheck
}

/** Authenticated account material for the proof/claim flow. */
data class ProofAccount(
    val userId: String,
    val bundleId: String,
)

/**
 * T186 M7c: receiving proof + claim flow (frozen R7/R8/R9/R10/R11, exact §8).
 *
 * lookup → R7 continue → S signature verified with the directory-backed
 * sender key → R8 attempt → R9 code → VERIFIED → R10 options → open
 * challenge nonce → build + sign intent → R11 submit → trusted envelope
 * acceptance (partial until the service key is distributed — typed,
 * never promoted, never admission). Nothing is faked, nothing is
 * auto-opened; the gift opens later through ordinary sync/scan.
 */
class PendingProofViewModel(
    private val continuePort: ProofContinuePort,
    private val verifyPort: ProofVerifyPort,
    private val optionsPort: ProofOptionsPort,
    private val claimPort: ProofClaimPort? = null,
    /**
     * T186 M10: held lease gate — EVERY network call captures a fresh
     * lease, sends with its token, and rechecks owner/incarnation
     * liveness after the await. No bare token strings cross calls.
     */
    private val sessionGate: PendingRetirementSessionGate,
    private val accountProvider: suspend () -> ProofAccount?,
    private val signingKeyProvider: suspend () -> KeysetHandle?,
    private val hpkeKeyProvider: suspend () -> KeysetHandle?,
    /**
     * Sender signing public keyset bytes by the immutable pair
     * (sender_user_id, bundle_id), directory-backed — the server holds
     * no monopoly. The provider must refuse when the directory bundle
     * owner differs from the statement sender (OWNER_MISMATCH, fail
     * closed). Null/unfetchable fails S verification closed; the flow
     * never proceeds on structure alone.
     */
    private val senderKeyProvider: suspend (senderUserId: String, bundleId: String) -> ByteArray? = { _, _ -> null },
    /**
     * Own bundle public keyset bytes (directory-fetched — the exact stored
     * bytes the server hashed for the recipient digest check). Null fails
     * envelope acceptance closed.
     */
    private val ownBundleKeyProvider: suspend () -> ByteArray? = { null },
    /**
     * Auth session id for the intent (fenced holder in production, null
     * until a live owner-bound session exists). Null keeps the flow at a
     * verified, signed, ready intent (BLOCKED state) instead of inventing
     * an id.
     */
    private val sessionIdProvider: suspend () -> String? = { null },
    /**
     * T186 M12b: root-selected service pin (SAME out-of-band pair the
     * sender uses for S — never an R-carried key). When present AND its
     * keyset parses, the service signature is verified AND the pin is
     * required for `Accepted`; otherwise the typed `PartiallyAccepted`
     * path stands (production today: null ⇒ always partial, never
     * admission). A malformed pin fails closed to partial, never to
     * `Accepted`.
     */
    private val servicePinProvider: () -> PendingServicePin? = { null },
    /**
     * T186 M14d-claim: admitted-row sink, written on `Accepted` only.
     * Null keeps the pre-row behavior (unit surfaces); production
     * passes the durable admitted store. A failed persist does NOT
     * fail the claim (the server holds the durable truth and the
     * feed sync re-admits the same row) — Claimed stays truthful.
     */
    private val admittedStore: PendingAdmittedGiftStore? = null,
    /**
     * T186 M14d-scan: kind-1 fetch for reception-time FRONT staging
     * (best-effort — null skips staging and the row still admits).
     * Production passes the owned-material blob fetch.
     */
    private val recognitionBlobPort: PendingRecognitionStage.BlobFetchPort? = null,
    private val clockSeconds: () -> Long = { System.currentTimeMillis() / 1000L },
    scope: CoroutineScope? = null,
    private val phoneProofPort: PhoneProofPort? = null,
) : ViewModel() {

    sealed interface ProofState {
        data object Idle : ProofState
        data object Continuing : ProofState
        data class SyncReady(val capsuleId: String) : ProofState

        /** ADR-020: the code from the card is in; next the full phone number. */
        data class PhoneRequired(val hintDigits: String) : ProofState

        /** ADR-020: SMS passed but the code from the card does not fit. Retyping needs no SMS. */
        data object WrongCardCode : ProofState
        data class ProofRequired(
            val deliveryId: String,
            val channel: String,
            val claimExpiresAt: Long,
            val statementB64: String,
        ) : ProofState

        data object RequestingAttempt : ProofState

        data class CodeRequired(
            val deliveryId: String,
            val attemptId: String,
            val cooldownSeconds: Long?,
        ) : ProofState

        data object CheckingCode : ProofState
        data object LoadingOptions : ProofState

        data class IntentReady(
            val deliveryId: String,
            val nonceB64: String,
        ) : ProofState

        data object Claiming : ProofState

        data class Claimed(
            val deliveryId: String,
            /** False until the service key is distributed (partial path). */
            val serviceVerified: Boolean,
        ) : ProofState

        data class Failed(val message: PendingProofMessage) : ProofState
    }

    enum class PendingProofMessage {
        NETWORK,
        NOT_FOUND,
        SESSION_CHANGED,
        EXPIRED,
        CONFLICT,
        BLOCKED,
        GENERIC,
    }

    private val launchScope: CoroutineScope = scope ?: viewModelScope

    private val _state = MutableStateFlow<ProofState>(ProofState.Idle)
    val state: StateFlow<ProofState> = _state.asStateFlow()

    private val _destination = MutableStateFlow("")
    val destination: StateFlow<String> = _destination.asStateFlow()

    private val _code = MutableStateFlow("")
    val code: StateFlow<String> = _code.asStateFlow()

    /**
     * T186 M10: explicit affirmative SMS consent (phone channels only).
     * Never derived from the channel — the user toggles it, timestamped
     * at request time. Email flows always send no consent.
     */
    private val _smsConsent = MutableStateFlow(false)
    val smsConsent: StateFlow<Boolean> = _smsConsent.asStateFlow()

    fun onSmsConsentChange(affirmed: Boolean) {
        _smsConsent.value = affirmed
    }

    /**
     * T186 alias-bind: explicit opt-in to save the verified address to
     * this account for future postcards. Default unchecked, never
     * derived, never implied by (or implying) SMS consent. Editable
     * ONLY while the flow sits at [ProofState.ProofRequired] — every
     * midflight/frozen call is ignored, even programmatic. The frozen
     * copy taken at `requestAttempt` entry is what the signed intent
     * carries; editing the destination clears both.
     */
    private val _aliasConsent = MutableStateFlow(false)
    val aliasConsent: StateFlow<Boolean> = _aliasConsent.asStateFlow()

    /**
     * T186 alias-bind: the ORIGINAL consent context, captured where
     * consent is GIVEN (tap time, never inside a later coroutine from
     * fresh credentials) — owner + incarnation + gift + address. The
     * frozen bit may only be consumed while the live context still
     * matches — a switch never rescues old consent with a fresh
     * context; it fails closed instead. Presence means affirmed-true.
     */
    private data class AliasGrant(
        val ownerId: String,
        val incarnation: Long,
        val deliveryId: String,
        val destination: String,
    )

    private var aliasGrant: AliasGrant? = null

    fun onAliasConsentChange(affirmed: Boolean) {
        if (_state.value !is ProofState.ProofRequired) return
        if (!affirmed) {
            _aliasConsent.value = false
            aliasGrant = null
            return
        }
        // Capture the consent origin NOW (lease only — no bearer is
        // extracted, so no token budget is consumed): a tap under A
        // must never be inherited by a later B context. No session or
        // malformed owner fails the tap closed.
        val origin = try {
            sessionGate.capture()
        } catch (_: Exception) {
            null
        } ?: return
        val owner = try {
            origin.ownerUserId.toRestString()
        } catch (_: Exception) {
            return
        }
        if (owner.isBlank()) return
        val gift = proof ?: return
        val address = _destination.value.trim()
        if (address.isBlank()) return
        aliasGrant = AliasGrant(
            ownerId = owner,
            incarnation = origin.incarnation,
            deliveryId = gift.deliveryId,
            destination = address,
        )
        _aliasConsent.value = true
    }

    /**
     * T186 M10: retry after a wrong code / network failure WITHOUT losing
     * the gift or the attempt — restores the previous step in place.
     */
    fun retry() {
        if (_state.value !is ProofState.Failed) return
        if (cardSecret != null && proof == null) {
            if ((_state.value as ProofState.Failed).message == PendingProofMessage.NOT_FOUND) {
                // "No gift for this number": the number may carry a typo. Back to
                // the number step with the card code kept; the old SMS attempt is void.
                attempt = null
                cardGifts = emptyList()
                _code.value = ""
                _state.value = ProofState.PhoneRequired(cardHintDigits)
                return
            }
            // A wrong SMS code keeps the same proof; anything else asks again.
            _state.value = attempt?.let { ProofState.CodeRequired("", it, null) }
                ?: ProofState.PhoneRequired(cardHintDigits)
            return
        }
        val currentProof = proof ?: return
        val currentAttempt = attempt
        _state.value = if (currentAttempt != null) {
            ProofState.CodeRequired(currentProof.deliveryId, currentAttempt, null)
        } else {
            ProofState.ProofRequired(
                currentProof.deliveryId, currentProof.channel,
                currentProof.claimExpiresAt, currentProof.publishStatementB64,
            )
        }
    }

    fun onDestinationChange(value: String) {
        // Frozen-setter guard (brief#3): destination edits are accepted
        // before request only — a midflight/frozen update is rejected so
        // neither the displayed alias nor the frozen bit can mutate while
        // an old signed intent survives.
        if (_state.value !is ProofState.ProofRequired) return
        _destination.value = value
        // A new destination needs fresh explicit consent: the frozen
        // grant belongs to the previous address.
        _aliasConsent.value = false
        aliasGrant = null
    }

    fun onCodeChange(value: String) {
        _code.value = value
    }

    // ADR-020 card flow. The secret and the opened key live only in this memory.
    private var cardSecret: String? = null
    private var cardGifts: List<dev.hryshyn.remanence.core.data.network.CardGift> = emptyList()
    private var cardOpened: dev.hryshyn.remanence.core.crypto.PendingCardSeal.Opened? = null
    private var cardBindingB64: String? = null
    private var cardHintDigits: String = ""

    /** Code from the card, already parsed. Nothing leaves the device here. */
    fun startCard(parsed: dev.hryshyn.remanence.core.crypto.PendingCardSeal.ParsedCode) {
        val state = _state.value
        cardSecret = parsed.secret
        cardHintDigits = parsed.hintDigits
        if (state is ProofState.WrongCardCode) {
            launchScope.launch { _state.value = guarded { openCardGifts() } }
        } else if (state is ProofState.Idle || state is ProofState.PhoneRequired) {
            _state.value = ProofState.PhoneRequired(parsed.hintDigits)
        }
    }

    fun requestPhoneCode(phoneE164: String) {
        val port = phoneProofPort ?: return
        if (_state.value !is ProofState.PhoneRequired || phoneE164.isBlank()) return
        _state.value = ProofState.RequestingAttempt
        launchScope.launch {
            _state.value = guarded {
                val creds = creds() ?: return@guarded failedSessionChanged()
                val started = port.start(phoneE164, creds.token)
                if (!credsLive(creds)) return@guarded failedSessionChanged()
                when (started) {
                    is dev.hryshyn.remanence.core.data.network.PhoneProofStart.Started -> {
                        attempt = started.proofId
                        _code.value = ""
                        ProofState.CodeRequired("", started.proofId, null)
                    }
                    is dev.hryshyn.remanence.core.data.network.PhoneProofStart.Failed ->
                        ProofState.Failed(mapPhoneFailure(started.reason))
                }
            }
        }
    }

    private fun checkPhoneCode() {
        val port = phoneProofPort ?: return
        val proofId = attempt ?: return
        val typed = _code.value.trim()
        if (typed.isBlank()) return
        _state.value = ProofState.CheckingCode
        launchScope.launch {
            _state.value = guarded {
                val creds = creds() ?: return@guarded failedSessionChanged()
                val checked = port.check(proofId, typed, creds.token)
                if (!credsLive(creds)) return@guarded failedSessionChanged()
                when (checked) {
                    is dev.hryshyn.remanence.core.data.network.PhoneProofCheck.Gifts -> {
                        cardGifts = checked.gifts
                        openCardGifts()
                    }
                    is dev.hryshyn.remanence.core.data.network.PhoneProofCheck.Failed ->
                        ProofState.Failed(mapPhoneFailure(checked.reason))
                }
            }
        }
    }

    /**
     * Tries the code on every gift of the proven number. Runs Argon2 per gift,
     * so it stays off the main thread. The server never learns which card this was.
     */
    private suspend fun openCardGifts(): ProofState {
        val secret = cardSecret ?: return generic("g15")
        if (cardGifts.isEmpty()) return ProofState.Failed(PendingProofMessage.NOT_FOUND)
        _state.value = ProofState.CheckingCode
        for (gift in cardGifts) {
            val seal = dev.hryshyn.remanence.protocol.delivery_v2.PendingCardSealV1.parseFrom(
                Base64.getDecoder().decode(gift.cardSealB64),
            )
            val opened = withContext(Dispatchers.Default) {
                dev.hryshyn.remanence.core.crypto.PendingCardSeal.open(secret, seal)
            } ?: continue
            val sBytes = Base64.getDecoder().decode(gift.publishStatementB64)
            val senderSig = Base64.getDecoder().decode(gift.publishSignature69B64)
            val statement = PendingPublishVerifier.verifyStructure(sBytes)
            val senderKeyBytes = senderKeyProvider(
                uuidRest(statement.senderUserId), uuidRest(statement.senderKeyBundleId),
            ) ?: return generic("g16")
            PendingPublishVerifier.verifyPublish(senderKeyBytes, sBytes, senderSig)
            // What the sender signed must commit to exactly what the code opened.
            val keyCommitment = dev.hryshyn.remanence.core.crypto.PendingPublishCrypto.keyCommitment(
                gift.capsuleId, gift.deliveryTargetId, opened.capsuleAeadKeyset,
            )
            if (!keyCommitment.contentEquals(statement.keyCommitment.toByteArray())) {
                return generic("g17")
            }
            proof = ContinueResult.Proof(
                "", gift.deliveryId, gift.capsuleId, gift.deliveryTargetId, "sms",
                gift.claimExpiresAt, gift.publishStatementB64, gift.publishSignature69B64,
            )
            statementBytes = sBytes
            senderKeyBytesStored = senderKeyBytes
            senderSigStored = senderSig
            cardOpened = opened
            val ready = verifiedState(gift.deliveryId, gift.proofId)
            if (ready !is ProofState.IntentReady) return ready
            val intent = builtIntent ?: return generic("g18")
            val intentSig = builtIntentSig ?: return generic("g19")
            val opId = builtOpId ?: return generic("g20")
            _state.value = ProofState.Claiming
            return submitClaimFlow(proof!!, intent, intentSig, opId)
        }
        return ProofState.WrongCardCode
    }

    private inline fun guarded(block: () -> ProofState): ProofState = try {
        block()
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (e: Exception) {
        generic("g1", e)
    }

    /**
     * Every dead end of the claim logs where it stopped, so a tester's
     * "that didn't work" can be traced. Stage and exception type only:
     * never codes, numbers, keys or tokens.
     */
    private fun generic(stage: String, error: Throwable? = null): ProofState.Failed {
        runCatching {
            android.util.Log.w("RemanenceGift", "claim stopped at $stage" +
                (error?.let { ": ${it.javaClass.simpleName}: ${it.message?.take(120)}" } ?: ""))
        }
        return ProofState.Failed(PendingProofMessage.GENERIC)
    }

    private fun refused(reason: dev.hryshyn.remanence.core.data.network.ClaimFailure): ProofState.Failed {
        runCatching { android.util.Log.w("RemanenceGift", "server refused: $reason") }
        return ProofState.Failed(mapClaimFailure(reason))
    }

    private fun mapPhoneFailure(reason: dev.hryshyn.remanence.core.data.network.PhoneProofFailure): PendingProofMessage =
        when (reason) {
            dev.hryshyn.remanence.core.data.network.PhoneProofFailure.NETWORK,
            dev.hryshyn.remanence.core.data.network.PhoneProofFailure.RATE_LIMITED,
            -> PendingProofMessage.NETWORK
            dev.hryshyn.remanence.core.data.network.PhoneProofFailure.WRONG_CODE -> PendingProofMessage.EXPIRED
            dev.hryshyn.remanence.core.data.network.PhoneProofFailure.SIGN_IN -> PendingProofMessage.SESSION_CHANGED
            else -> PendingProofMessage.GENERIC
        }

    private var proof: ContinueResult.Proof? = null
    private var attempt: String? = null
    private var statementBytes: ByteArray? = null
    private var senderKeyBytesStored: ByteArray? = null
    private var senderSigStored: ByteArray? = null
    private var builtIntent: ByteArray? = null
    private var builtIntentSig: ByteArray? = null
    private var builtOpId: String? = null
    private var builtNonce: ByteArray? = null
    private var builtChallengeId: String? = null

    private fun uuidRest(bytes: com.google.protobuf.ByteString): String {
        val raw = bytes.toByteArray()
        require(raw.size == 16) { "uuid must be 16 bytes" }
        val buffer = java.nio.ByteBuffer.wrap(raw)
        return java.util.UUID(buffer.long, buffer.long).toString()
    }

    fun start(reference: String) {
        if (_state.value !is ProofState.Idle) return
        // New lookup, new gift: no stale consent crosses over.
        _aliasConsent.value = false
        aliasGrant = null
        _state.value = ProofState.Continuing
        launchScope.launch {
            _state.value = try {
                continueFlow(reference)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                generic("g2", e)
            }
        }
    }

    /** Captures a fresh lease + token + owner for exactly one call. */
    private fun creds(): ProofCreds? {
        val lease = try {
            sessionGate.capture()
        } catch (_: Exception) {
            return null
        } ?: return null
        val token = try {
            sessionGate.accessTokenFor(lease)
        } catch (_: Exception) {
            return null
        }
        if (token.isNullOrBlank()) return null
        return ProofCreds(lease, token, lease.ownerUserId.toRestString())
    }

    /** Post-await fence: same owner AND live incarnation, or the call dies. */
    private fun credsLive(creds: ProofCreds): Boolean = try {
        sessionGate.isLive(creds.lease) &&
            creds.lease.ownerUserId.toRestString() == creds.ownerId
    } catch (_: Exception) {
        false
    }

    /**
     * T186 alias-bind: definitive scope/session invalidation. The live
     * opt-in and any frozen pair die with the session — a later request
     * needs fresh explicit consent even for the same gift/address.
     * Non-session failures never touch the frozen choice (retry keeps
     * it on the same gift/address/live owner).
     */
    private fun failedSessionChanged(): ProofState.Failed {
        _aliasConsent.value = false
        aliasGrant = null
        return ProofState.Failed(PendingProofMessage.SESSION_CHANGED)
    }

    private data class ProofCreds(
        val lease: dev.hryshyn.remanence.core.data.network.SessionRequestLease,
        val token: String,
        val ownerId: String,
    )

    private suspend fun continueFlow(reference: String): ProofState {
        val creds = creds() ?: return failedSessionChanged()
        val result = try {
            continuePort.continueFrom(reference, creds.token)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            runCatching { android.util.Log.w("RemanenceGift", "call n1 failed: ${e.javaClass.simpleName}") }
            return ProofState.Failed(PendingProofMessage.NETWORK)
        }
        if (!credsLive(creds)) return failedSessionChanged()
        return when (result) {
            is ContinueResult.Sync -> ProofState.SyncReady(result.capsuleId)
            is ContinueResult.Proof -> {
                // Full S verification with the REAL sender key from the
                // directory (no server monopoly): structure + canonical +
                // Ed25519 over the frozen domain input. Anything missing
                // fails closed — never structure-only acceptance.
                val sBytes = try {
                    Base64.getDecoder().decode(result.publishStatementB64)
                } catch (_: IllegalArgumentException) {
                    null
                } ?: return generic("g21")
                val statement = try {
                    PendingPublishVerifier.verifyStructure(sBytes)
                } catch (e: GeneralSecurityException) {
                    return generic("g3", e)
                } catch (e: Exception) {
                    return generic("g4", e)
                }
                val senderKeyBytes = try {
                    senderKeyProvider(
                        uuidRest(statement.senderUserId),
                        uuidRest(statement.senderKeyBundleId),
                    )
                } catch (_: Exception) {
                    null
                } ?: return generic("g22")
                val senderSig = try {
                    Base64.getDecoder().decode(result.publishSignature69B64)
                } catch (_: IllegalArgumentException) {
                    null
                } ?: return generic("g23")
                try {
                    PendingPublishVerifier.verifyPublish(senderKeyBytes, sBytes, senderSig)
                } catch (e: GeneralSecurityException) {
                    return generic("g5", e)
                } catch (e: Exception) {
                    return generic("g6", e)
                }
                proof = result
                statementBytes = sBytes
                senderKeyBytesStored = senderKeyBytes
                senderSigStored = senderSig
                ProofState.ProofRequired(result.deliveryId, result.channel, result.claimExpiresAt, result.publishStatementB64)
            }
            is ContinueResult.Failure -> ProofState.Failed(mapLookupFailure(result.reason))
        }
    }

    /**
     * True when no frozen consent exists, or the held credentials
     * still match its tap-time origin (owner + incarnation + gift +
     * address). Pure comparison against the ORIGINAL capture — no
     * fresh capture, no bearer, no rescue of stale consent.
     */
    private fun aliasGrantHonored(
        creds: ProofCreds,
        deliveryId: String,
        destination: String,
    ): Boolean {
        val grant = aliasGrant ?: return true
        return creds.ownerId == grant.ownerId &&
            creds.lease.incarnation == grant.incarnation &&
            deliveryId == grant.deliveryId &&
            destination == grant.destination
    }

    fun requestAttempt() {
        val current = proof ?: return
        if (_state.value !is ProofState.ProofRequired) return
        if (_destination.value.isBlank()) return
        // Freeze the (destination, alias) pair at entry, before any
        // async work: the signed intent later carries exactly this.
        val frozenDestination = _destination.value.trim()
        _state.value = ProofState.RequestingAttempt
        launchScope.launch {
            _state.value = try {
                val creds = creds()
                if (creds == null) {
                    failedSessionChanged()
                } else {
                    // Entry owner fence (same as R10/R11): the local
                    // account must be the lease owner before any R8 work.
                    val account = try {
                        accountProvider()
                    } catch (_: Exception) {
                        null
                    }
                    if (account == null || account.userId.isBlank() ||
                        account.userId != creds.ownerId
                    ) {
                        failedSessionChanged()
                    } else if (!aliasGrantHonored(creds, current.deliveryId, frozenDestination)) {
                        // Tap-time origin mismatch: stale consent under a
                        // new context. Fails BEFORE any R8 effect — zero
                        // R8 calls on a switched scope.
                        failedSessionChanged()
                    } else if (!credsLive(creds)) {
                        // The held R8 credentials may have died across the
                        // account await above (same-owner rotation reads
                        // dead here); re-probe liveness immediately before
                        // the effect. The post-await fence stays as is.
                        failedSessionChanged()
                    } else {
                        val result = verifyPort.request(
                            current.deliveryId, frozenDestination, _smsConsent.value,
                            clockSeconds(), java.util.UUID.randomUUID().toString(), creds.token,
                        )
                        if (!credsLive(creds)) {
                            failedSessionChanged()
                        } else when (result) {
                            is VerificationResult.Attempt -> {
                                attempt = result.attemptId
                                ProofState.CodeRequired(current.deliveryId, result.attemptId, result.resendCooldownSeconds)
                            }
                            is VerificationResult.Verified -> verifiedState(current.deliveryId, result.attemptId)
                            is VerificationResult.Failure -> ProofState.Failed(mapLookupFailure(result.reason))
                        }
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                generic("g7", e)
            }
        }
    }

    fun checkCode() {
        if (cardSecret != null) {
            checkPhoneCode()
            return
        }
        val current = proof ?: return
        val attemptId = attempt ?: return
        if (_code.value.isBlank()) return
        _state.value = ProofState.CheckingCode
        launchScope.launch {
            _state.value = try {
                val creds = creds()
                if (creds == null) {
                    failedSessionChanged()
                } else {
                    // Entry owner fence (same as R10/R11): the local
                    // account must be the lease owner before any R9 work.
                    val account = try {
                        accountProvider()
                    } catch (_: Exception) {
                        null
                    }
                    if (account == null || account.userId.isBlank() ||
                        account.userId != creds.ownerId
                    ) {
                        failedSessionChanged()
                    } else {
                        val result = verifyPort.check(current.deliveryId, attemptId, _code.value.trim(), creds.token)
                        if (!credsLive(creds)) {
                            failedSessionChanged()
                        } else when (result) {
                            is VerificationResult.Verified -> verifiedState(current.deliveryId, result.attemptId)
                            is VerificationResult.Attempt -> {
                                attempt = result.attemptId
                                ProofState.CodeRequired(current.deliveryId, result.attemptId, result.resendCooldownSeconds)
                            }
                            is VerificationResult.Failure -> ProofState.Failed(mapLookupFailure(result.reason))
                        }
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                generic("g8", e)
            }
        }
    }

    /**
     * Submits the built claim intent (R11) and runs trusted envelope
     * acceptance. The service signature is still undistributed, so success
     * lands explicitly PARTIAL (never production `Accepted`, never
     * admission, never auto-open — the gift opens later via sync/scan).
     */
    fun submitClaim() {
        val intent = builtIntent
        val intentSig = builtIntentSig
        val opId = builtOpId
        val current = proof
        if (_state.value !is ProofState.IntentReady || intent == null ||
            intentSig == null || opId == null || current == null
        ) {
            return
        }
        _state.value = ProofState.Claiming
        launchScope.launch {
            _state.value = try {
                submitClaimFlow(current, intent, intentSig, opId)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                generic("g9", e)
            }
        }
    }

    private suspend fun submitClaimFlow(
        current: ContinueResult.Proof,
        intent: ByteArray,
        intentSig: ByteArray,
        opId: String,
    ): ProofState {
        val port = claimPort
            ?: return ProofState.Failed(PendingProofMessage.BLOCKED)
        val creds = creds() ?: return failedSessionChanged()
        val account = try {
            accountProvider()
        } catch (_: Exception) {
            null
        } ?: return failedSessionChanged()
        if (account.userId.isBlank() || account.bundleId.isBlank() ||
            account.userId != creds.ownerId
        ) {
            // Owner fence at entry: the account must be the lease owner.
            return failedSessionChanged()
        }
        var envelopeForClaim: String? = null
        var proofForClaim: String? = null
        cardOpened?.let { opened ->
            val binding = cardBindingB64 ?: return generic("g24")
            val sBytes = statementBytes ?: return generic("g25")
            val own = hpkeKeyProvider() ?: return failedSessionChanged()
            envelopeForClaim = Base64.getEncoder().encodeToString(
                dev.hryshyn.remanence.core.crypto.PendingCardSeal.sealEnvelopeToSelf(
                    opened, sBytes, Base64.getDecoder().decode(binding), own.publicKeysetHandle,
                ),
            )
            proofForClaim = Base64.getEncoder().encodeToString(opened.proof)
        }
        val submitted = try {
            port.submit(
                current.deliveryId,
                Base64.getEncoder().encodeToString(intent),
                Base64.getEncoder().encodeToString(intentSig),
                opId, creds.token,
                envelopeForClaim, proofForClaim,
            )
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            runCatching { android.util.Log.w("RemanenceGift", "call n2 failed: ${e.javaClass.simpleName}") }
            return ProofState.Failed(PendingProofMessage.NETWORK)
        }
        if (!credsLive(creds)) return failedSessionChanged()
        if (submitted !is dev.hryshyn.remanence.core.data.network.ClaimSubmitResult.Claimed) {
            val failure = submitted as dev.hryshyn.remanence.core.data.network.ClaimSubmitResult.Failure
            return refused(failure.reason)
        }
        // Trusted acceptance of the server response. The SAME
        // out-of-band selected pin the sender uses for S is the only
        // trust root here (never an R-carried key): both the handle and
        // the authorized UUID come from that one configured pair, so a
        // handle that fails to parse can never yield `Accepted`.
        // Null/malformed pin ⇒ typed `PartiallyAccepted` (never
        // production `Accepted`, never admission).
        val sBytes = statementBytes
            ?: return generic("g26")
        val senderKeyBytes = senderKeyBytesStored
            ?: return generic("g27")
        val hpke = try {
            hpkeKeyProvider()
        } catch (_: Exception) {
            null
        } ?: return failedSessionChanged()
        val ownPublic = try {
            ownBundleKeyProvider()
        } catch (_: Exception) {
            null
        } ?: return generic("g28")
        val selectedPin = try {
            servicePinProvider()
        } catch (_: Exception) {
            null
        }
        val serviceVerify = selectedPin?.let { pin ->
            try {
                val keysetBytes = Base64.getDecoder().decode(pin.publicKeysetB64)
                com.google.crypto.tink.TinkProtoKeysetFormat.parseKeysetWithoutSecret(keysetBytes)
            } catch (_: Exception) {
                null
            }
        }
        // Held-lease fence AFTER the key-provider awaits: an
        // owner/incarnation death across hpke/own-bundle fetch must not
        // admit, persist, or promote below (same SESSION_CHANGED wall as
        // every R-call await).
        if (!credsLive(creds)) return failedSessionChanged()
        return try {
            val binding = Base64.getDecoder().decode(submitted.claimBindingB64)
            val envelope = Base64.getDecoder().decode(submitted.envelopeB64)
            val envelopeSha = unhexStrict(submitted.envelopeSha256Hex)
            val claimSig = Base64.getDecoder().decode(submitted.claimSignature69B64)
            val senderVerify = com.google.crypto.tink.TinkProtoKeysetFormat
                .parseKeysetWithoutSecret(senderKeyBytes)
            val senderSig = senderSigStored
                ?: return generic("g29")
            // Caller-owned secret copies from accept() are dropped here
            // (no grant/persist on this path — Partial never yields a
            // grant; opening depends on future sync/scan admission).
            // Zero them in finally; Java/protobuf immutable internals
            // are out of scope for this caller-copy contract.
            val acceptance = dev.hryshyn.remanence.core.crypto.PendingClaimedEnvelope.accept(
                sealedEnvelope = envelope,
                expectedEnvelopeSha256 = envelopeSha,
                statementBytes = sBytes,
                claimBytes = binding,
                senderSignature = senderSig,
                claimSignature = claimSig,
                recipientPrivateHandle = hpke,
                senderVerifyHandle = senderVerify,
                serviceVerifyHandle = serviceVerify,
                expected = dev.hryshyn.remanence.core.crypto.PendingClaimedEnvelope.LocalExpectation(
                    recipientUserId = account.userId,
                    recipientKeyBundleId = account.bundleId,
                    recipientPublicKeyset = ownPublic,
                    nowEpochSeconds = clockSeconds(),
                    // Bound to the SAME selected pin the handle parsed
                    // from; null (or an unparsable pin) stays partial.
                    authorizedServiceKeyId = serviceVerify?.let { selectedPin?.deploymentUuid },
                ),
            )
            try {
                when (acceptance) {
                    is dev.hryshyn.remanence.core.crypto.PendingClaimedEnvelope.EnvelopeAcceptance.Accepted -> {
                        // T186 M14d-claim: trust is established — persist
                        // the admitted row NOW (metadata + sealed bytes
                        // only) so the gift survives without depending on
                        // a later feed sync. Partial never writes.
                        //
                        // Row ids come from the VERIFIED S/R bytes (never
                        // the unsigned Continue/submit echoes): S.capsule/
                        // target and R.claim must name this exact gift.
                        // accept() only proves S/R internally consistent,
                        // so an otherwise-valid response for a sibling gift
                        // (consistent with its own signed pair) would
                        // otherwise poison this row. Same substitution
                        // negative as the ingest gate.
                        val verified = try {
                            verifiedRowIds(sBytes, binding)
                        } catch (e: Exception) {
                            return generic("g10", e)
                        }
                        if (verified.capsuleId != current.capsuleId ||
                            verified.deliveryTargetId != current.deliveryTargetId ||
                            verified.claimId != submitted.claimId
                        ) {
                            return generic("g30")
                        }
                        // Reception-time FRONT staging (best-effort): the
                        // kind-1 ciphertext rides the row so scan
                        // enumeration stays offline. "" on any failure —
                        // the claim stays truthful either way.
                        val recognitionB64 = stageRecognition(
                            creds = creds,
                            deliveryId = current.deliveryId,
                            statementBytes = sBytes,
                        )
                        persistAdmittedRow(
                            creds = creds,
                            accountUserId = account.userId,
                            recipientKeyBundleId = account.bundleId,
                            capsuleId = verified.capsuleId,
                            deliveryId = current.deliveryId,
                            deliveryTargetId = verified.deliveryTargetId,
                            claimId = verified.claimId,
                            recognitionCiphertextB64 = recognitionB64,
                            submitted = submitted,
                            statementBytes = sBytes,
                            senderSignature = senderSig,
                        )
                        // Fence before promotion: a session death across
                        // the suspend upsert must not yield Claimed.
                        if (!credsLive(creds)) {
                            return failedSessionChanged()
                        }
                        wipeCard()
                        ProofState.Claimed(current.deliveryId, serviceVerified = true)
                    }
                    is dev.hryshyn.remanence.core.crypto.PendingClaimedEnvelope.EnvelopeAcceptance.PartiallyAccepted ->
                        ProofState.Claimed(current.deliveryId, serviceVerified = false)
                }
            } finally {
                when (acceptance) {
                    is dev.hryshyn.remanence.core.crypto.PendingClaimedEnvelope.EnvelopeAcceptance.Accepted ->
                        acceptance.capsuleAeadKeyset.fill(0)
                    is dev.hryshyn.remanence.core.crypto.PendingClaimedEnvelope.EnvelopeAcceptance.PartiallyAccepted ->
                        acceptance.capsuleAeadKeyset.fill(0)
                }
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: GeneralSecurityException) {
            generic("g11", e)
        } catch (e: Exception) {
            generic("g12", e)
        }
    }

    /**
     * Durable row ids parsed from the VERIFIED S/R bytes (canonical
     * 16-byte network order, same layout the verifiers check). The
     * caller compares them against the unsigned Continue/submit echoes
     * and builds the row from these — never from echo strings.
     */
    private data class VerifiedRowIds(
        val capsuleId: String,
        val deliveryTargetId: String,
        val claimId: String,
    )

    private fun verifiedRowIds(statementBytes: ByteArray, claimBytes: ByteArray): VerifiedRowIds {
        val statement = try {
            PendingPublishStatementV2.parseFrom(statementBytes)
        } catch (_: Exception) {
            throw IllegalStateException("pending publish statement malformed")
        }
        val claim = try {
            ClaimBindingV1.parseFrom(claimBytes)
        } catch (_: Exception) {
            throw IllegalStateException("pending claim binding malformed")
        }
        return VerifiedRowIds(
            uuidRest(statement.capsuleId),
            uuidRest(statement.deliveryTargetId),
            uuidRest(claim.claimId),
        )
    }

    /**
     * T186 M14d-scan: best-effort kind-1 staging for the admitted row.
     * Runs on the held R11 lease (fenced before the network and after —
     * a mid-await death stages nothing). "" when the publication carries
     * no FRONT, the port is absent, or the fetch fails verification.
     * Cancellation propagates (the caller's catch rethrows).
     */
    private suspend fun stageRecognition(
        creds: ProofCreds,
        deliveryId: String,
        statementBytes: ByteArray,
    ): String {
        val port = recognitionBlobPort ?: return ""
        val binding = PendingRecognitionStage.selectKind1(statementBytes) ?: return ""
        if (!credsLive(creds)) return ""
        val bytes = try {
            PendingRecognitionStage.fetchVerified(deliveryId, creds.token, binding, port)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            null
        } ?: return ""
        if (!credsLive(creds)) return ""
        return try {
            Base64.getEncoder().encodeToString(bytes)
        } catch (_: Exception) {
            ""
        }
    }

    /**
     * T186 M14d-claim: builds the durable admitted row from
     * already-verified claim material (metadata + sealed opaque
     * bytes only — no keys, no plaintext). Best-effort: false means
     * the feed sync will admit the same row later; the claim itself
     * stays truthful either way.
     */
    private suspend fun persistAdmittedRow(
        creds: ProofCreds,
        accountUserId: String,
        recipientKeyBundleId: String,
        capsuleId: String,
        deliveryId: String,
        deliveryTargetId: String,
        claimId: String,
        recognitionCiphertextB64: String,
        submitted: dev.hryshyn.remanence.core.data.network.ClaimSubmitResult.Claimed,
        statementBytes: ByteArray,
        senderSignature: ByteArray,
    ): Boolean {
        val store = admittedStore ?: return false
        if (accountUserId.isBlank() || capsuleId.isBlank() || deliveryId.isBlank() ||
            deliveryTargetId.isBlank() || claimId.isBlank()
        ) {
            return false
        }
        val statementShaHex = try {
            java.security.MessageDigest.getInstance("SHA-256").digest(statementBytes)
                .joinToString("") { "%02x".format(it) }
        } catch (_: Exception) {
            return false
        }
        // No-blank-overwrite rule: a failed claim-time fetch ("") must
        // not clobber a good durable cipher (e.g. staged earlier by
        // sync) — keep it only while it still verifies against this S.
        val prior = try {
            store.get(accountUserId, capsuleId)?.recognitionCiphertextB64 ?: ""
        } catch (_: Exception) {
            ""
        }
        val staged = if (recognitionCiphertextB64.isNotBlank()) {
            recognitionCiphertextB64
        } else {
            PendingRecognitionStage.keepVerifiedPrior(prior, statementBytes)
        }
        return try {
            // Held-lease fences around the suspend upsert: the lease that
            // submitted R11 must still own this incarnation immediately
            // before AND after the write — a mid-await death writes no row
            // (and the caller additionally refuses Claimed below).
            if (!credsLive(creds)) return false
            val durable = store.upsert(
                PendingAdmittedGiftStore.AdmittedGift(
                    ownerUserId = accountUserId,
                    capsuleId = capsuleId,
                    deliveryId = deliveryId,
                    deliveryTargetId = deliveryTargetId,
                    claimId = claimId,
                    availableAt = clockSeconds(),
                    envelopeB64 = submitted.envelopeB64,
                    envelopeSha256Hex = submitted.envelopeSha256Hex,
                    statementB64 = Base64.getEncoder().encodeToString(statementBytes),
                    statementSha256Hex = statementShaHex,
                    publishSignature69B64 = Base64.getEncoder()
                        .encodeToString(senderSignature),
                    claimBindingB64 = submitted.claimBindingB64,
                    claimSignature69B64 = submitted.claimSignature69B64,
                    recipientKeyBundleId = recipientKeyBundleId,
                    recognitionCiphertextB64 = staged,
                    envelopeRef = "/v2/pending-deliveries/$deliveryId/claim",
                    manifestRef = "/v2/pending-deliveries/$deliveryId/manifest",
                    blobRefs = emptyList(),
                    completedAt = null,
                    admittedAtMillis = System.currentTimeMillis(),
                ),
            )
            if (!credsLive(creds)) return false
            durable
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
    }

    private fun wipeCard() {
        cardOpened?.capsuleAeadKeyset?.fill(0)
        cardOpened?.proof?.fill(0)
        cardOpened = null
        cardSecret = null
        cardGifts = emptyList()
    }

    private fun unhexStrict(hex: String): ByteArray {
        require(hex.length == 64 && hex.all { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' }) {
            "digest must be 64 hex"
        }
        return ByteArray(32) { i -> hex.substring(i * 2, i * 2 + 2).toInt(16).toByte() }
    }

    private suspend fun verifiedState(deliveryId: String, attemptId: String): ProofState {
        attempt = attemptId
        _state.value = ProofState.LoadingOptions
        val creds = creds() ?: return failedSessionChanged()
        val account = try {
            accountProvider()
        } catch (_: Exception) {
            null
        } ?: return failedSessionChanged()
        if (account.userId.isBlank() || account.bundleId.isBlank() ||
            account.userId != creds.ownerId
        ) {
            return failedSessionChanged()
        }
        val options = try {
            optionsPort.options(deliveryId, creds.token)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            runCatching { android.util.Log.w("RemanenceGift", "call n3 failed: ${e.javaClass.simpleName}") }
            return ProofState.Failed(PendingProofMessage.NETWORK)
        }
        if (!credsLive(creds)) return failedSessionChanged()
        if (options !is ClaimOptionsResult.Options) {
            val failure = options as ClaimOptionsResult.Failure
            return refused(failure.reason)
        }
        val hpke = try {
            hpkeKeyProvider()
        } catch (_: Exception) {
            null
        } ?: return failedSessionChanged()
        val challengeRaw = try {
            Base64.getDecoder().decode(options.claimChallengeB64)
        } catch (_: IllegalArgumentException) {
            null
        } ?: return generic("g31")
        cardBindingB64 = options.claimBindingB64
        val sealed = try {
            Base64.getDecoder().decode(options.hpkeChallengeB64)
        } catch (_: IllegalArgumentException) {
            null
        } ?: return generic("g32")
        // The challenge was issued for this very bearer, so it names the
        // session. The id remembered at sign-in can be gone after a process
        // restart or belong to an earlier session after a token replacement;
        // either way the intent would never match.
        val sessionId = try {
            PendingClaimChallenge.sessionIdOf(challengeRaw)
        } catch (_: Exception) {
            null
        }
        if (sessionId.isNullOrBlank()) {
            return ProofState.Failed(PendingProofMessage.BLOCKED)
        }
        return try {
            val nonce = PendingClaimChallenge.openNonce(
                challengeRaw, sealed,
                PendingClaimChallenge.Expectation(
                    capsuleId = proof?.capsuleId ?: "",
                    deliveryTargetId = proof?.deliveryTargetId ?: "",
                    recipientUserId = account.userId,
                    recipientKeyBundleId = account.bundleId,
                    sessionId = sessionId,
                    nowEpochSeconds = clockSeconds(),
                ),
                hpke,
            )
            // Build + sign the intent now (real crypto); the SUBMIT waits.
            val sBytes = statementBytes ?: return generic("g33")
            val h = java.security.MessageDigest.getInstance("SHA-256").digest(sBytes)
            val signing = try {
                signingKeyProvider()
            } catch (_: Exception) {
                null
            } ?: return failedSessionChanged()
            // Consume the frozen consent ONLY under its ORIGINAL
            // tap-time context (owner + incarnation + gift + address),
            // re-checked here against the held R10 lease, its liveness,
            // and a fresh (bearer-free) account read. Any drift since
            // the tap — account switch, re-login, new lookup, edited
            // destination — fails closed instead of rescuing old consent
            // with a fresh context. No new bearer is captured for this.
            val grant = aliasGrant
            if (grant != null) {
                val freshAccount = try {
                    accountProvider()
                } catch (_: Exception) {
                    null
                }
                if (!credsLive(creds) ||
                    creds.ownerId != grant.ownerId ||
                    creds.lease.incarnation != grant.incarnation ||
                    freshAccount?.userId != grant.ownerId ||
                    proof?.deliveryId != grant.deliveryId ||
                    _destination.value.trim() != grant.destination
                ) {
                    return failedSessionChanged()
                }
            }
            val opId = java.util.UUID.randomUUID().toString()
            val intent = PendingClaimIntent.buildCanonical(
                PendingClaimIntent.Fields(
                    operationId = opId,
                    capsuleId = proof?.capsuleId ?: "",
                    deliveryTargetId = proof?.deliveryTargetId ?: "",
                    publishStatementSha256 = h,
                    proofId = attemptId,
                    challengeId = options.challengeId,
                    recipientUserId = account.userId,
                    recipientKeyBundleId = account.bundleId,
                    sessionId = sessionId,
                    nonce = nonce,
                    // Frozen bit from the validated grant — presence
                    // means affirmed-true at tap under this context.
                    // ADR-020: proving the number links it, so later cards to it
                    // skip all of this and arrive end to end encrypted.
                    bindAlias = grant != null || cardSecret != null,
                ),
            )
            val intentSig = PendingClaimIntent.signIntent(signing, intent)
            builtIntent = intent
            builtIntentSig = intentSig
            builtOpId = opId
            builtNonce = nonce
            builtChallengeId = options.challengeId
            ProofState.IntentReady(deliveryId, Base64.getEncoder().encodeToString(nonce))
        } catch (e: GeneralSecurityException) {
            generic("g13", e)
        } catch (e: Exception) {
            generic("g14", e)
        }
    }

    private fun mapLookupFailure(reason: GiftLookupFailure): PendingProofMessage = when (reason) {
        GiftLookupFailure.NETWORK,
        GiftLookupFailure.RATE_LIMITED,
        -> PendingProofMessage.NETWORK
        GiftLookupFailure.GIFT_UNAVAILABLE -> PendingProofMessage.NOT_FOUND
        GiftLookupFailure.ADDRESS_PROOF_REQUIRED,
        GiftLookupFailure.SESSION_CHANGED,
        GiftLookupFailure.AUTH_INVALID,
        GiftLookupFailure.RECOVERY_REQUIRED,
        -> PendingProofMessage.SESSION_CHANGED
        GiftLookupFailure.PROOF_EXPIRED -> PendingProofMessage.EXPIRED
        else -> PendingProofMessage.GENERIC
    }

    private fun mapClaimFailure(reason: dev.hryshyn.remanence.core.data.network.ClaimFailure): PendingProofMessage =
        when (reason) {
            dev.hryshyn.remanence.core.data.network.ClaimFailure.NETWORK,
            dev.hryshyn.remanence.core.data.network.ClaimFailure.RATE_LIMITED,
            -> PendingProofMessage.NETWORK
            dev.hryshyn.remanence.core.data.network.ClaimFailure.ADDRESS_PROOF_REQUIRED,
            dev.hryshyn.remanence.core.data.network.ClaimFailure.AUTH_INVALID,
            -> PendingProofMessage.SESSION_CHANGED
            dev.hryshyn.remanence.core.data.network.ClaimFailure.CLAIM_CONFLICT,
            dev.hryshyn.remanence.core.data.network.ClaimFailure.IDEMPOTENCY_CONFLICT,
            -> PendingProofMessage.CONFLICT
            dev.hryshyn.remanence.core.data.network.ClaimFailure.CARD_PROOF_REQUIRED -> PendingProofMessage.GENERIC
            else -> PendingProofMessage.GENERIC
        }
}
