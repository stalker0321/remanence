package dev.hryshyn.remanence.ui.scan

import dev.hryshyn.remanence.core.data.db.IncomingCapsuleDao
import dev.hryshyn.remanence.core.data.db.IncomingSenderIndexCandidate
import dev.hryshyn.remanence.core.model.ProtocolV1Limits
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.core.recognition.IndexedCandidate
import dev.hryshyn.remanence.core.model.SiftRootSiftFingerprint
import dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec
import dev.hryshyn.remanence.index.SenderIndexBundleReadRequest
import dev.hryshyn.remanence.index.SenderIndexBundleReadResult
import dev.hryshyn.remanence.index.SenderIndexBundleInspectionSnapshot
import dev.hryshyn.remanence.index.SenderIndexBundleReader
import dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource
import kotlin.coroutines.cancellation.CancellationException

/** The only ephemeral chooser material retained for one scan generation. */
internal data class ScanChooserHint(
    val candidateId: String,
    val senderHandleSnapshot: String,
    val createdAtEpochSeconds: Long,
    val placeLabel: String?,
    /**
     * IP-01: authenticated directory handle cached for the verified sender, or
     * null. [senderHandleSnapshot] is only ever the sender's claim.
     */
    val trustedSenderHandle: String? = null,
) {
    override fun toString(): String = "ScanChooserHint(<redacted>)"
}

/** Bounded, redacted accounting for one local index load. */
internal data class ScanCandidateLoadDiagnostics(
    val rawCandidateCount: Int = 0,
    val validCandidateCount: Int = 0,
    val profileSkippedCandidateCount: Int = 0,
    val invalidCandidateCount: Int = 0,
) {
    init {
        require(rawCandidateCount >= 0)
        require(validCandidateCount >= 0)
        require(profileSkippedCandidateCount >= 0)
        require(invalidCandidateCount >= 0)
    }

    operator fun plus(other: ScanCandidateLoadDiagnostics): ScanCandidateLoadDiagnostics =
        ScanCandidateLoadDiagnostics(
            rawCandidateCount = rawCandidateCount + other.rawCandidateCount,
            validCandidateCount = validCandidateCount + other.validCandidateCount,
            profileSkippedCandidateCount =
                profileSkippedCandidateCount + other.profileSkippedCandidateCount,
            invalidCandidateCount = invalidCandidateCount + other.invalidCandidateCount,
        )
}

/** Sender-index candidates and their scan-scoped, already-decrypted hints. */
internal data class ScanCandidateIndex(
    val candidates: List<IndexedCandidate>,
    val chooserHints: Map<String, ScanChooserHint> = emptyMap(),
    /** Ephemeral presentation-plane binding, independent of CandidateOrigin. */
    val presentationSources: Map<java.util.UUID, CapsulePresentationSource> = emptyMap(),
    /** Postcards the owner sent to themselves; the chooser says so instead of naming a sender. */
    val ownCapsules: Set<java.util.UUID> = emptySet(),
    val diagnostics: ScanCandidateLoadDiagnostics = ScanCandidateLoadDiagnostics(
        rawCandidateCount = candidates.size,
        validCandidateCount = candidates.size,
    ),
) {
    /** Matching owns these parsed models only for this scan invocation. */
    fun wipeFingerprints() {
        candidates.forEach { it.front.wipe() }
    }

    override fun toString(): String = "ScanCandidateIndex(<redacted>)"

    companion object {
        val EMPTY = ScanCandidateIndex(emptyList())
    }
}

/**
 * T186 M14d-scan: joins the v1 incoming half with the pending
 * admitted-row half (staged kind-1 FRONTs). Element ownership moves
 * into the merged list — neither input is wiped (their models are
 * live exactly once, in the result).
 */
internal operator fun ScanCandidateIndex.plus(other: ScanCandidateIndex): ScanCandidateIndex {
    if (other.candidates.isEmpty() && other.chooserHints.isEmpty() &&
        other.presentationSources.isEmpty()
    ) {
        return this
    }
    if (candidates.isEmpty() && chooserHints.isEmpty() && presentationSources.isEmpty()) {
        return other
    }
    return ScanCandidateIndex(
        candidates = candidates + other.candidates,
        chooserHints = chooserHints + other.chooserHints,
        presentationSources = presentationSources + other.presentationSources,
        ownCapsules = ownCapsules + other.ownCapsules,
        diagnostics = diagnostics + other.diagnostics,
    )
}

/**
 * Hard bound on the dual-plane self-proof batch, tied to the protocol
 * incoming page max: the server never pages more than this per sync, so a
 * larger local dual set is pathological and fails closed instead of proving
 * a subset. Every DAO page on the scan proof path uses this same bound, so
 * no unbounded ID set is ever loaded for proof work.
 */
internal const val MAX_SELF_PROOF_DUAL_IDS = ProtocolV1Limits.INCOMING_PAGE_MAX

/**
 * Bounds the self-proof input to [MAX_SELF_PROOF_DUAL_IDS]. Overflow yields
 * an empty proof (fail closed) rather than an arbitrary subset, which also
 * guarantees the batch DAO below is never called with an oversized list.
 */
internal fun boundDualProofIds(incomingClaimed: List<java.util.UUID>): List<java.util.UUID> =
    if (incomingClaimed.size > MAX_SELF_PROOF_DUAL_IDS) emptyList() else incomingClaimed

/**
 * Binds storage origin only from explicit owner-scoped membership facts. A
 * dual incoming/outbox identity is intentionally ambiguous and is rejected,
 * EXCEPT for provably self-routed capsules ([selfRoutedCapsuleIds]) whose
 * sender == recipient == current owner and whose incoming fingerprint was
 * actually read: those prefer INCOMING so a self-send keeps opening after
 * sync through incoming preparation, first-open admission, and tombstone
 * handling. Recognition preference never supplies a missing source, and an
 * incoming read failure must never be masked (callers pass only IDs with a
 * valid incoming candidate).
 */
internal fun resolvePresentationSources(
    candidateIds: Iterable<java.util.UUID>,
    incomingSources: Map<java.util.UUID, CapsulePresentationSource>,
    roomSources: Map<java.util.UUID, CapsulePresentationSource>,
    selfRoutedCapsuleIds: Set<java.util.UUID> = emptySet(),
): Map<java.util.UUID, CapsulePresentationSource> {
    val resolved = LinkedHashMap<java.util.UUID, CapsulePresentationSource>()
    for (candidateId in candidateIds) {
        val incoming = incomingSources[candidateId]
        val room = roomSources[candidateId]
        // Membership is a provenance fact, not an enum value supplied by the
        // caller. Two non-null planes are ambiguous even if their labels
        // happen to be equal, so never publish either binding - unless this
        // exact capsule was proven self-routed by the caller, in which case
        // the recipient plane wins and the outbox copy stays out of the
        // presentation path. Crypto acceptance still runs downstream.
        if (incoming != null && room != null) {
            if (candidateId in selfRoutedCapsuleIds && incoming == CapsulePresentationSource.INCOMING) {
                resolved[candidateId] = CapsulePresentationSource.INCOMING
            }
            continue
        }
        (incoming ?: room)?.let { resolved[candidateId] = it }
    }
    return resolved
}

/**
 * Debug-only, redacted accounting for dual-plane presentation binding.
 * Counts only - capsule IDs, users, handles, and key material never enter
 * any log line, in any build type.
 */
internal object ScanPresentationSourceDiagnostics {
    private const val TAG = "RemanenceScanSources"

    fun reportDualPlane(dualTotal: Int, selfResolved: Int) {
        if (!dev.hryshyn.remanence.BuildConfig.DEBUG) return
        android.util.Log.d(
            TAG,
            "dual-plane presentation binding: dual=$dualTotal " +
                "selfResolved=$selfResolved rejected=${dualTotal - selfResolved}",
        )
    }
}

/**
 * Production bridge from accepted incoming Room identities to A12's sealed
 * sender-index files. It never exposes a path or stores decrypted index data.
 */
internal class IncomingSenderIndexCandidateProvider(
    private val incomingCapsuleDao: IncomingCapsuleDao,
    private val senderIndexBundleReader: SenderIndexBundleReader,
    private val currentOwner: suspend () -> UserId?,
) {
    private companion object {
        const val OPENED_SENDERS = 5
        /** Several postcards can come from one person; reading stops well before a whole archive. */
        const val OPENED_POSTCARDS_READ = 20
    }

    /** Loads only the authenticated owner's accepted sender-index candidates. */
    suspend fun load(ownerUserId: UserId): ScanCandidateIndex {
        if (currentOwner() != ownerUserId) return ScanCandidateIndex.EMPTY

        val selected = incomingCapsuleDao.selectSenderIndexCandidatesForOwner(ownerUserId)
        val candidates = ArrayList<IndexedCandidate>(selected.size)
        val hints = LinkedHashMap<String, ScanChooserHint>(selected.size)
        val presentationSources = LinkedHashMap<java.util.UUID, CapsulePresentationSource>(selected.size)
        try {
            for (candidate in selected) {
                // The incoming Room row proves the storage plane independently of
                // whether its encrypted index can be read. A recipient baseline
                // for the same capsule must still prepare from incoming storage.
                presentationSources[candidate.capsuleId.value] = CapsulePresentationSource.INCOMING
                if (currentOwner() != ownerUserId) {
                    candidates.forEach { it.front.wipe() }
                    return ScanCandidateIndex.EMPTY
                }
                val loaded = readCandidate(ownerUserId, candidate) ?: continue
                try {
                    candidates += loaded.first
                    hints[loaded.first.capsuleId.toString()] = loaded.second
                    presentationSources[loaded.first.capsuleId] = CapsulePresentationSource.INCOMING
                } catch (failure: Throwable) {
                    // The pair has transferred ownership from readCandidate,
                    // but the collection/map handoff did not finish.
                    loaded.first.front.wipe()
                    throw failure
                }
            }
            if (currentOwner() != ownerUserId) {
                candidates.forEach { it.front.wipe() }
                return ScanCandidateIndex.EMPTY
            }
            return ScanCandidateIndex(
                candidates = candidates,
                chooserHints = hints,
                presentationSources = presentationSources,
                diagnostics = ScanCandidateLoadDiagnostics(
                    rawCandidateCount = selected.size,
                    validCandidateCount = candidates.size,
                    invalidCandidateCount = selected.size - candidates.size,
                ),
            )
        } catch (failure: Throwable) {
            candidates.forEach { it.front.wipe() }
            throw failure
        }
    }

    /**
     * Directory handles of people whose postcards were really opened here,
     * freshest first, for the block/report picks in Settings. Only the
     * authenticated handle counts; a sender's own claim is never offered.
     */
    suspend fun openedSenders(ownerUserId: UserId, limit: Int = OPENED_SENDERS): List<String> {
        if (currentOwner() != ownerUserId) return emptyList()
        val handles = LinkedHashSet<String>()
        for (candidate in incomingCapsuleDao.selectOpenedCandidatesForOwner(ownerUserId, OPENED_POSTCARDS_READ)) {
            val (indexed, hint) = readCandidate(ownerUserId, candidate) ?: continue
            indexed.front.wipe()
            hint.trustedSenderHandle?.takeIf { it.isNotBlank() }?.let { handles += it }
            if (handles.size == limit) break
        }
        return if (currentOwner() == ownerUserId) handles.toList() else emptyList()
    }

    private suspend fun readCandidate(
        authenticatedOwner: UserId,
        candidate: IncomingSenderIndexCandidate,
    ): Pair<IndexedCandidate, ScanChooserHint>? {
        if (candidate.ownerUserId != authenticatedOwner) return null

        var snapshot: SenderIndexBundleInspectionSnapshot? = null
        var frontBytes: ByteArray? = null
        var parsedFront: SiftRootSiftFingerprint? = null
        var snapshotCloseAttempted = false
        var transferred = false
        var primaryFailure: Throwable? = null
        try {
            val result = senderIndexBundleReader.inspect(
                SenderIndexBundleReadRequest(
                    authenticatedOwnerUserId = authenticatedOwner,
                    ownerUserId = candidate.ownerUserId,
                    capsuleId = candidate.capsuleId,
                ),
            )
            if (result !is SenderIndexBundleReadResult.Available) return null
            snapshot = result.snapshot
            if (snapshot.capsuleId != candidate.capsuleId) return null

            frontBytes = snapshot.frontFingerprint
            val front = dev.hryshyn.remanence.core.model.FrontFingerprintCodecs.parse(frontBytes)
            parsedFront = front
            val capsuleId = candidate.capsuleId.toString()
            val indexed = IndexedCandidate(
                capsuleId = candidate.capsuleId.value,
                front = front,
                // These are the sender's fingerprints, not a recipient baseline.
                recipientPreferred = false,
            ) to ScanChooserHint(
                candidateId = capsuleId,
                senderHandleSnapshot = snapshot.senderHandleSnapshot,
                createdAtEpochSeconds = snapshot.createdAtEpochSeconds,
                placeLabel = snapshot.placeLabel,
                trustedSenderHandle = snapshot.trustedSenderHandle,
            )
            snapshotCloseAttempted = true
            closeSnapshot(requireNotNull(snapshot), primaryFailure)
            snapshot = null
            transferred = true
            return indexed
        } catch (failure: Exception) {
            primaryFailure = failure
            if (failure is CancellationException) throw failure
            return null
        } catch (failure: Error) {
            // Fatal VM/native errors are not an absent candidate. The finally
            // block still releases every owned snapshot/model before this is
            // allowed to escape the provider.
            primaryFailure = failure
            throw failure
        } finally {
            frontBytes?.fill(0)
            try {
                if (!snapshotCloseAttempted) snapshot?.let { closeSnapshot(it, primaryFailure) }
            } finally {
                if (!transferred) parsedFront?.wipe()
            }
        }
    }

    private fun closeSnapshot(
        snapshot: SenderIndexBundleInspectionSnapshot,
        primaryFailure: Throwable?,
    ) {
        try {
            snapshot.close()
        } catch (cleanupFailure: Throwable) {
            if (primaryFailure != null) {
                primaryFailure.addSuppressed(cleanupFailure)
            } else {
                throw cleanupFailure
            }
        }
    }
}
