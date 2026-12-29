package dev.hryshyn.remanence.ui.scan

import android.graphics.Bitmap
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.hryshyn.remanence.capture.CaptureAttemptController
import dev.hryshyn.remanence.capture.CaptureDisplayDecoder
import dev.hryshyn.remanence.capture.LiveCardFinder
import dev.hryshyn.remanence.capture.LiveScanPorts
import dev.hryshyn.remanence.capture.PhotoPlace
import dev.hryshyn.remanence.capture.ProcessedStill
import dev.hryshyn.remanence.capture.clearCaptureDisplayStill
import dev.hryshyn.remanence.create.FrozenMatcherS3StillProcessor
import dev.hryshyn.remanence.create.RealStillFingerprintProcessor
import dev.hryshyn.remanence.scan.AutoMatch
import dev.hryshyn.remanence.scan.AutoScanner
import dev.hryshyn.remanence.scan.ScanCaptureSession
import dev.hryshyn.remanence.scan.ScannedSide
import dev.hryshyn.remanence.scan.ScanSideExtractor
import dev.hryshyn.remanence.ui.create.SenderIdentitySnapshot
import java.io.File
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import dev.hryshyn.remanence.core.crypto.CapsuleAcceptanceGate
import dev.hryshyn.remanence.core.crypto.CapsuleAcceptanceInput
import dev.hryshyn.remanence.core.crypto.CapsuleAcceptanceResult
import dev.hryshyn.remanence.core.crypto.CapsuleKeysetParser
import dev.hryshyn.remanence.core.crypto.RecipientEnvelopeCryptor
import dev.hryshyn.remanence.core.data.db.FingerprintOrigin
import dev.hryshyn.remanence.core.data.db.IncomingCapsuleEntity
import dev.hryshyn.remanence.core.data.db.OutboxCapsuleEntity
import dev.hryshyn.remanence.core.data.db.RemanenceLocalDatabase
import dev.hryshyn.remanence.core.data.fingerprints.ReceivedFrontCapture
import dev.hryshyn.remanence.core.data.fingerprints.RecipientBaselineCreator
import dev.hryshyn.remanence.core.data.fingerprints.SealedFingerprintPersistence
import dev.hryshyn.remanence.core.data.outbox.OutboxArtifactKind
import dev.hryshyn.remanence.core.model.BlobId
import dev.hryshyn.remanence.core.model.CapsuleId
import dev.hryshyn.remanence.core.model.LocalMaterialState
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.core.recognition.CandidateOrigin
import dev.hryshyn.remanence.core.recognition.FingerprintSide
import dev.hryshyn.remanence.core.recognition.IndexedCandidate
import dev.hryshyn.remanence.core.recognition.LocalMatchEngine
import dev.hryshyn.remanence.core.recognition.MatchDiagnosticEvent
import dev.hryshyn.remanence.core.recognition.MatchDiagnosticOutcome
import dev.hryshyn.remanence.core.recognition.MatchDiagnosticPhase
import dev.hryshyn.remanence.core.recognition.RecognitionProfile
import dev.hryshyn.remanence.core.recognition.ScanFlowResult
import dev.hryshyn.remanence.core.model.SiftRootSiftFingerprint
import dev.hryshyn.remanence.core.recognition.SiftRootSiftMatcher
import dev.hryshyn.remanence.core.recognition.SiftRootSiftMatcherPort
import dev.hryshyn.remanence.core.recognition.VisualScanResult
import dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource
import dev.hryshyn.remanence.ui.capsule.IncomingPresentationPreparation
import dev.hryshyn.remanence.ui.capsule.IncomingPresentationPreparationRejection
import dev.hryshyn.remanence.ui.capsule.IncomingOpenAdmission
import dev.hryshyn.remanence.ui.capsule.IncomingPresentationPreparationResult
import dev.hryshyn.remanence.ui.capsule.PresentationGrantAuthority
import dev.hryshyn.remanence.session.SessionBoundary
import dev.hryshyn.remanence.sync.IncomingAcceptanceDiagnostics
import dev.hryshyn.remanence.sync.IncomingSyncSchedulingOutcome
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import dev.hryshyn.remanence.scan.matcher.MatcherShadowInput
import dev.hryshyn.remanence.scan.matcher.MatcherShadowRunner

/**
 * One chooser row carrying ONLY locally decrypted minimal hints plus score
 * (docs/product.md section 11): no thumbnails, notes, or counts.
 */
data class ChooserRow(
    val candidateId: String,
    val compositeScore: Double,
    /** Sender-supplied claim from the recognition manifest; never trusted. */
    val senderHandleSnapshot: String? = null,
    /**
     * IP-01: authenticated directory handle cached for the verified sender, or
     * null. Only this value may render as a trusted sender identity.
     */
    val trustedSenderHandle: String? = null,
    val createdAtEpochSeconds: Long? = null,
    val placeLabel: String? = null,
    /** The owner sent this one to themselves. */
    val own: Boolean = false,
)

/**
 * Builds readiness only inside the IO ownership boundary. The caller gets a
 * Boolean, never a decrypted candidate index; wiping therefore happens before
 * cancellation or dispatcher return can strand the temporary models.
 */
internal suspend fun loadIndexReadiness(
    ioDispatcher: kotlinx.coroutines.CoroutineDispatcher,
    build: suspend () -> ScanCandidateIndex,
    afterIndexBuilt: suspend () -> Unit = {},
): Boolean = withContext(ioDispatcher) {
    var ownedIndex: ScanCandidateIndex? = null
    try {
        ownedIndex = build()
        afterIndexBuilt()
        ownedIndex.candidates.isNotEmpty()
    } finally {
        ownedIndex?.wipeFingerprints()
    }
}

/** Terminal scan-flow state handed to navigation and presentation. */
sealed interface ScanTerminalState {
    data object Idle : ScanTerminalState

    /** Grant issued after REAL crypto verification; carries both IDs. */
    data class Granted(
        val grantId: String,
        val capsuleId: String,
        val viaSenderFallback: Boolean,
    ) : ScanTerminalState
}

/**
 * FIX-M1-007-12 / FIX-REVIEW-01 / M2-F0-07: the production Scan flow.
 * Entry is an honest FRONT-only capture state - one FRONT still through the
 * real SIFT pipeline, then matching runs immediately against the encrypted
 * local index (docs/recognition.md section 3). The candidate index is
 * built from locally sealed fingerprint rows only; stills run through the SIFT
 * processor; [LocalMatchEngine] classifies the hierarchy; and every path to
 * a grant - automatic or manually chosen - passes the existing verification
 * boundary first. Incoming sender-index candidates are joined in memory with
 * the sealed Room recipient baselines; neither decrypted index is persisted.
 */
class ScanViewModel internal constructor(
    private val persistence: SealedFingerprintPersistence,
    private val database: RemanenceLocalDatabase,
    private val profile: RecognitionProfile,
    private val identityProvider: suspend () -> SenderIdentitySnapshot?,
    /**
     * FIX-REVIEW2-04: THE trusted sender-key boundary. The acceptance gate's
     * verifier comes ONLY from here - directory-proven material for other
     * senders, the provably own export only for an exact self-account match.
     * A keyset stored next to the capsule row never decides trust, so M2 can
     * not accidentally grow on storage adjacency.
     */
    private val trustedSenderKeys: dev.hryshyn.remanence.identity.TrustedSenderKeyStore,
    /**
     * FIX-REVIEW-03: THE one authoritative memory-only grant lifecycle, shared
     * with the root navigation. Grants exist only after the full crypto gate
     * passes; resolve/consume/expiry all go through this same instance.
     */
    private val presentationGrants: PresentationGrantAuthority,
    frontProcessor: dev.hryshyn.remanence.capture.StillProcessor =
        RealStillFingerprintProcessor(profile, FingerprintSide.FRONT, captureOpeningPostcard = true),
    /**
     * Capture-once display frame: decodes a bounded in-memory still for the
     * Processing surface. The recognition pipeline keeps using the delivered
     * JPEG bytes; this frame never enters it, storage, logs, or payloads.
     */
    private val captureDisplayDecoder: CaptureDisplayDecoder =
        CaptureDisplayDecoder { bytes ->
            dev.hryshyn.remanence.capture.decodeCaptureDisplayStill(bytes)
        },
    private val matcher: SiftRootSiftMatcherPort = SiftRootSiftMatcherPort { query, reference ->
        SiftRootSiftMatcher().match(query, reference)
    },
    private val candidateIndexProvider: suspend (UserId) -> ScanCandidateIndex,
    /** Room readiness hints; matching still validates the complete index. */
    private val observeIncomingIndexReadiness: ((UserId) -> Flow<Int>)? = null,
    /** The production factory supplies the real local incoming preparation gate. */
    private val incomingPresentationPreparation: IncomingPresentationPreparation?,
    private val incomingPrepareOverride:
        (suspend (UserId, CapsuleId) -> IncomingPresentationPreparationResult)? = null,
    /**
     * Existing owner-scoped incoming KEEP chain (sync + prefetch + ack).
     * Scan never enqueues a second worker type.
     */
    private val scheduleIncomingSync:
        suspend (UserId) -> IncomingSyncSchedulingOutcome = {
            IncomingSyncSchedulingOutcome.EnqueueFailed
        },
    /** Live connectivity for pending-material copy; WorkManager still owns backoff. */
    private val networkConnected: () -> Boolean = { true },
    /** Immediate account-boundary fence shared with RootViewModel. */
    private val sessionBoundary: SessionBoundary? = null,
    private val cpuDispatcher: kotlinx.coroutines.CoroutineDispatcher = kotlinx.coroutines.Dispatchers.Default,
    private val ioDispatcher: kotlinx.coroutines.CoroutineDispatcher = kotlinx.coroutines.Dispatchers.IO,
    /**
     * T118 telemetry-only frozen matcher S1-S4 shadow (T081/T116 approved).
     * When null or disabled the scan flow does nothing extra - no byte copy,
     * no job, byte-for-byte v1 behavior. When enabled the accepted S1->S4
     * path runs BESIDE the v1 chain behind this local injectable switch,
     * records only bounded scalar diagnostics, and every shadow decision is
     * discarded before it can reach state, grants, chooser, or recapture.
     */
    private val matcherShadow: MatcherShadowRunner? = null,
    /**
     * Frozen matcher (S3) vocabulary. When present, S3 queries are decided by
     * [dev.hryshyn.remanence.core.recognition.FrozenMatcherS3VisualEngine];
     * crypto verification and grants stay with the local engine.
     */
    private val s3Vocabulary: () -> dev.hryshyn.remanence.core.recognition.FrozenMatcherS3.Vocabulary? = { null },
    /**
     * T186 M14d-scan: re-admission verifier for PENDING candidates
     * (admitted-row gate on live keys — no bearer; directory/bundle
     * lookups travel the bridge ports). Null
     * disables the pending plane: PENDING candidates never verify and
     * never grant. Production passes the admitted-row bridge. The scan
     * resolves its own fresh identity per call and passes it in (same
     * pattern as the outbox verifier) — the factory dual-pins it
     * against the current account instead of trusting a caller string.
     */
    private val pendingVerifyCapsule: (suspend (String, UUID) -> Boolean)? = null,
    private val clockMillis: () -> Long = { System.nanoTime() / 1_000_000 },
) : ViewModel() {

    val captureSession = ScanCaptureSession(ScanSideExtractor {
        requireNotNull(queuedStill.getAndSet(null)) { "no processed still queued for FRONT" }
    })

    /**
     * FIX-STATE-01: THE authoritative capture attempt. Rejections,
     * failures, processing, and retakes all render from this controller.
     */
    val frontAttempt = CaptureAttemptController()

    /**
     * Capture-once display frame: a bounded downsampled copy of the
     * delivered JPEG, shown while the pipeline runs so the user sees their
     * still and knows the phone may move. Published only for the current
     * delivery while its attempt is Processing; cleared (pixels zeroed, never
     * recycled while composed) on every terminal, stale, cancel, retake,
     * reset, boundary, and teardown path — it never survives into
     * Matching/MaterialPending/Capsule, storage, or payloads.
     */
    private val _frontDisplayStill = MutableStateFlow<Bitmap?>(null)
    val frontDisplayStill: StateFlow<Bitmap?> = _frontDisplayStill.asStateFlow()

    /**
     * The recipient's own photo of the accepted card, staged for the capsule
     * opening. Lives from an accepted capture until the next capture, reset
     * or teardown; never stored or sent anywhere.
     */
    private val s3Engine by lazy {
        s3Vocabulary()?.let { dev.hryshyn.remanence.core.recognition.FrozenMatcherS3VisualEngine(it) }
    }

    /** Debug builds: where the time of the last scan went, shown under the status. */
    private val _scanTimings = MutableStateFlow<String?>(null)
    val scanTimings: StateFlow<String?> = _scanTimings.asStateFlow()
    private fun markTiming(label: String) {
        ScanTiming.mark(label)?.let { _scanTimings.value = it }
    }

    private val _openingPostcard = MutableStateFlow<dev.hryshyn.remanence.capture.CapturedPostcard?>(null)
    val openingPostcard: StateFlow<dev.hryshyn.remanence.capture.CapturedPostcard?> = _openingPostcard.asStateFlow()

    private val _matchState = MutableStateFlow<ScanMatchUiState>(ScanMatchUiState.AwaitingCapture)
    val matchState: StateFlow<ScanMatchUiState> = _matchState.asStateFlow()

    /**
     * Only meaningful beside [ScanMatchUiState.IndexUnavailable]: the phone is
     * online and nothing was ever delivered to this account, so there is
     * nothing to connect or repair.
     */
    private val _nothingReceived = MutableStateFlow(false)
    val nothingReceived: StateFlow<Boolean> = _nothingReceived.asStateFlow()

    private val _terminal = MutableStateFlow<ScanTerminalState>(ScanTerminalState.Idle)
    val terminal: StateFlow<ScanTerminalState> = _terminal.asStateFlow()

    /**
     * Published only after [beginSession] has reset the retained controllers.
     * The root surface gates camera composition on this value so a new epoch
     * cannot bind against the previous epoch's permission/binding state.
     */
    private val _initializedEpoch = MutableStateFlow<Long?>(null)
    val initializedEpoch: StateFlow<Long?> = _initializedEpoch.asStateFlow()

    // ------------------------------------------------------------------
    // While aiming: the index read ahead, and recognition without the shutter.
    // ------------------------------------------------------------------

    /** A postcard two frames in a row agreed on, with the last of them. */
    internal class AutoFound(val still: ProcessedStill.Accepted, val result: VisualScanResult) {
        fun wipe() {
            still.serializedBytes.fill(0)
            still.openingPostcard?.clear()
        }
    }

    private val prepared = AtomicReference<PreparedScanIndex?>()
    private var preparing: Job? = null
    private var preparedTryAt = Long.MIN_VALUE

    private val autoScanner = AutoScanner(
        ready = ::preparedForLive,
        recognise = ::recogniseFrame,
        confirmed = { found -> viewModelScope.launch { openConfirmed(found) }.invokeOnCompletion { if (it != null) found.wipe() } },
        discard = AutoFound::wipe,
        clockMillis = clockMillis,
    )

    private var photoPlace: PhotoPlace? = null

    /** The capture's own card finder and, with the frozen matcher, the reader of live frames. */
    val livePorts: LiveScanPorts = LiveScanPorts(
        finder = frontProcessor as? LiveCardFinder,
        reader = autoScanner.takeIf { frontProcessor is FrozenMatcherS3StillProcessor },
    )

    fun onPhotoPlace(place: PhotoPlace) {
        photoPlace = place
    }

    /** The camera shows a picture and nothing is captured yet. */
    fun onViewfinderLive() {
        if (captureSession.state != dev.hryshyn.remanence.scan.ScanSessionState.AWAITING_FRONT) return
        prepareIndex()
        if (livePorts.reader != null) autoScanner.start()
    }

    /** The shutter always wins: whatever a live frame is still finding out opens nothing. */
    fun stopAutoScan() = autoScanner.stop()

    /** The screen went to the background: nothing decrypted waits there. */
    fun onViewfinderHidden() {
        stopAutoScan()
        dropPrepared()
    }

    internal val autoScanRunning: Boolean get() = autoScanner.isRunning
    internal val indexPrepared: Boolean get() = prepared.get() != null

    /** Main thread. Reads the index ahead of the shutter unless a fresh one is there or on its way. */
    private fun prepareIndex() {
        if (preparing?.isActive == true) return
        prepared.get()?.let { if (clockMillis() - it.atMillis <= PREPARED_MAX_AGE_MILLIS) return }
        dropPrepared()
        preparedTryAt = clockMillis()
        val job = viewModelScope.launch(start = CoroutineStart.LAZY) {
            try {
                val mine = currentCoroutineContext()[Job]
                withContext(ioDispatcher) {
                    val built = PreparedScanIndex(buildCandidateIndex(), clockMillis())
                    // An empty answer is never kept: a postcard may be arriving right now.
                    if (built.index.candidates.isEmpty()) { built.close(); return@withContext }
                    prepared.getAndSet(built)?.close()
                    // Cancelled in between: whoever cancelled has already looked.
                    if (mine?.isActive == false && prepared.compareAndSet(built, null)) built.close()
                }
                warmHistograms()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // The match after the shutter reads the index itself and reports.
            }
        }
        preparing = job
        job.start()
    }

    private suspend fun warmHistograms() = withContext(cpuDispatcher) {
        val engine = s3Engine ?: return@withContext
        val held = prepared.get()?.takeIf { it.acquire() } ?: return@withContext
        try {
            for (candidate in held.index.candidates) {
                if (held.closed) break
                currentCoroutineContext().ensureActive()
                engine.warm(candidate, held.histograms)
            }
        } finally {
            held.release()
        }
    }

    private fun dropPrepared() {
        preparing?.cancel()
        preparing = null
        prepared.getAndSet(null)?.close()
    }

    /** Analysis thread. True with a fresh index; asks for a new one when it is missing or old. */
    private fun preparedForLive(): Boolean {
        val held = prepared.get()
        if (held != null && clockMillis() - held.atMillis <= PREPARED_MAX_AGE_MILLIS) return true
        viewModelScope.launch {
            if (autoScanner.isRunning && clockMillis() - preparedTryAt >= PREPARE_RETRY_MILLIS) prepareIndex()
        }
        return false
    }

    /** Analysis thread: one frame, matched under the full strict gate only. */
    private fun recogniseFrame(argb: IntArray, width: Int, height: Int): AutoMatch<AutoFound>? {
        val engine = s3Engine ?: return null
        val processor = frontProcessor as? FrozenMatcherS3StillProcessor ?: return null
        val held = prepared.get()?.takeIf { it.acquire() } ?: return null
        var still: ProcessedStill.Accepted? = null
        var kept = false
        try {
            still = processor.processFrame(argb, width, height) as? ProcessedStill.Accepted ?: return null
            val query = dev.hryshyn.remanence.core.model.FrontFingerprintCodecs.parse(still.serializedBytes)
            val result = try {
                engine.evaluate(query, held.index.candidates, held.histograms, strict = true)
            } finally {
                query.wipe()
            }
            val answer = autoAnswer(result) ?: return null
            if (held.closed) return null
            kept = true
            return AutoMatch(answer, AutoFound(still, result))
        } finally {
            if (!kept) still?.let { it.serializedBytes.fill(0); it.openingPostcard?.clear() }
            held.release()
        }
    }

    /** Two frames agreed: the last one goes the way of a delivered still, its match already made. */
    internal fun openConfirmed(found: AutoFound) {
        if (frontAttempt.phase !is dev.hryshyn.remanence.capture.CaptureAttemptPhase.Ready || !beginFrontCapture()) {
            found.wipe()
            return
        }
        frontAttempt.markProcessing()
        queuedStill.set(ScannedSide(found.still.profileId, found.still.serializedBytes))
        try {
            captureSession.captureFront()
        } catch (failure: Exception) {
            clearQueuedStill()
            found.wipe()
            frontAttempt.fail(failure.message ?: "capture failed")
            return
        }
        frontAttempt.accept()
        setOpeningPostcard(found.still.openingPostcard, photoPlace)
        markTiming("автоскан")
        evaluateMatch(settled = found.result)
    }

    private val queuedStill = AtomicReference<ScannedSide?>()
    private val frontProcessor = frontProcessor

    init {
        // The frozen matcher's localizer and vocabulary take seconds to load;
        // do it while the camera opens instead of on the first capture.
        val s3Processor = frontProcessor as? dev.hryshyn.remanence.create.FrozenMatcherS3StillProcessor
        if (s3Processor != null) {
            viewModelScope.launch(cpuDispatcher) {
                runCatching { s3Processor.warmUp() }
                runCatching { s3Engine }
            }
        }
    }
    /**
     * FIX-REVIEW-01: generation guard so a stale asynchronous match result can
     * never overwrite a newer capture flow started by reset/re-entry.
     */
    private var matchGeneration: Int = 0

    /** Hints are retained only while the matching generation owns a chooser. */
    private var chooserContext: ChooserContext? = null

    private data class ChooserContext(
        val generation: Int,
        val origin: CandidateOrigin,
        val hints: Map<String, ScanChooserHint>,
        val presentationSources: Map<UUID, CapsulePresentationSource>,
    )

    /**
     * FIX-STATE-10: monotonic guard for DELIVERED-STILL continuations.
     * resetSession()/beginSession() bump it; a processing result whose
     * generation no longer matches is fully inert - it may neither touch
     * queuedStill, nor captureSession, nor match state, nor the controllers.
     */
    private var deliveryGeneration: Long = 0L

    /**
     * FIX-REVIEW-02: epoch of the scan session this ViewModel currently holds.
     * beginSession(epoch) fully resets when [epoch] differs - captures, match
     * state, terminal grant, and any live grant are consumed so re-entry is
     * always a fresh FRONT-first flow and an old Granted can never be
     * reopened without a new scan. Same epoch is a no-op (rotation safety).
     */
    private var begunEpoch: Long? = null

    /**
     * Recognized incoming capsule waiting on MATERIAL_CACHED. Cleared by
     * beginSession/reset and by a successful grant. Generation-fenced.
     */
    private var pendingIncoming: PendingIncoming? = null
    private var unconfirmedOpen: UnconfirmedOpen? = null

    private var pendingWatcherJob: Job? = null
    private var watchedPending: PendingIncoming? = null
    private var incomingSyncScheduleJob: Job? = null
    /** Monotonic nonce invalidating cancelled-but-uncancellable scheduler attempts. */
    private var incomingSyncScheduleAttemptNonce: Long = 0L
    private var incomingIndexReadinessJob: Job? = null
    private var incomingIndexReadinessAttempt: Long? = null
    /** The owning job for CPU/native matching; cancellation waits for its finally. */
    private var matchingJob: Job? = null
    /** The owning job for the telemetry-only matcher shadow; never authoritative. */
    private var matcherShadowJob: Job? = null
    private var sessionBoundaryEpoch: Long = sessionBoundary?.currentEpoch() ?: 0L
    private val unregisterSessionBoundary: (() -> Unit)? = sessionBoundary?.register {
        invalidateForAccountBoundary()
    }

    private data class PendingIncoming(
        val owner: UserId,
        val capsuleId: UUID,
        val origin: CandidateOrigin,
        val generation: Int,
        val sessionBoundaryEpoch: Long,
    )

    /** A recognized incoming postcard whose first opening got no answer. */
    private data class UnconfirmedOpen(
        val capsuleId: UUID,
        val origin: CandidateOrigin,
        val generation: Int,
        val sessionBoundaryEpoch: Long,
    )

    /**
     * Authenticated Scan entry starts a fresh FRONT-only session and
     * schedules the existing owner-scoped KEEP incoming chain. Same-epoch
     * rotation is a no-op and does not re-enqueue.
     */
    fun beginSession(epoch: Long) {
        if (begunEpoch == epoch) return
        begunEpoch = epoch
        stopAutoScan()
        dropPrepared()
        cancelPendingWatcher()
        cancelIncomingSyncSchedule()
        sessionBoundaryEpoch = sessionBoundary?.currentEpoch() ?: sessionBoundaryEpoch
        matchGeneration++
        cancelMatchingJob()
        cancelMatcherShadow()
        chooserContext = null
        pendingIncoming = null
        unconfirmedOpen = null
        deliveryGeneration++
        captureSession.reset()
        presentationGrants.clearAll()
        frontAttempt.reset()
        clearQueuedStill()
        clearDisplayStill()
        _matchState.value = ScanMatchUiState.AwaitingCapture
        _terminal.value = ScanTerminalState.Idle
        _initializedEpoch.value = epoch
        scheduleOwnerIncomingSync(matchGeneration)
    }

    // ------------------------------------------------------------------
    // Capture.
    // ------------------------------------------------------------------

    /** Shutter press for the FRONT; legal only while the session awaits FRONT. */
    fun beginFrontCapture(): Boolean {
        if (captureSession.state != dev.hryshyn.remanence.scan.ScanSessionState.AWAITING_FRONT) return false
        return try {
            frontAttempt.beginAttempt()
            stopAutoScan()
            // Timed from the touch: focusing and the exposure are part of the wait.
            ScanTiming.start()
            true
        } catch (_: IllegalStateException) {
            false
        }
    }

    /** Camera bytes for the FRONT; stale deliveries are wiped and inert. */
    fun deliverFrontJpeg(jpegBytes: ByteArray) {
        if (captureSession.state != dev.hryshyn.remanence.scan.ScanSessionState.AWAITING_FRONT) {
            jpegBytes.fill(0)
            return
        }
        // T118: bounded shadow snapshot taken BEFORE v1 processing touches the
        // bytes; null while the local switch is off, so v1 ownership below is
        // untouched either way. Ownership of the copy transfers to the shadow
        // job (run path) or is wiped here (reject/stale path).
        val shadowInput = matcherShadow?.snapshot(jpegBytes)
        val generation = deliveryGeneration
        // The viewfinder is about to leave; this is where it showed the picture.
        val place = photoPlace
        viewModelScope.launch {
            markTiming("кадр")
            val accepted = acceptProcessed(jpegBytes, frontProcessor, generation, place)
            markTiming("снимок")
            if (accepted && captureSession.readyForMatching) {
                evaluateMatch()
                startMatcherShadow(generation, shadowInput)
            } else {
                shadowInput?.wipe()
            }
        }
    }

    /**
     * FIX-STATE-10: the ONLY authority for whether a resumed pipeline result
     * may mutate anything. Checked BEFORE every mutation - a stale outcome is
     * dropped on the floor without touching queuedStill, the session, the
     * attempt controller, or match state.
     */
    private fun deliveryIsCurrent(
        generation: Long,
    ): Boolean {
        if (generation != deliveryGeneration) return false
        if (captureSession.state != dev.hryshyn.remanence.scan.ScanSessionState.AWAITING_FRONT) return false
        return frontAttempt.hasActiveAttempt
    }

    /**
     * FIX-STATE-01: a delivered still ALWAYS terminates its attempt -
     * Accepted, Rejected, or Failed - even when the SIFT processor throws;
     * cancellation completes the lifecycle without publishing any result.
     * M2-F0-07: delivery transfers the temporary JPEG to this flow; it is
     * zeroized on every path (stale, rejected, success, exception,
     * cancellation). A stale accepted fingerprint is zeroized instead of
     * leaking; a current one is owned by the session handoff afterwards.
     */
    private suspend fun acceptProcessed(
        jpegBytes: ByteArray,
        processor: dev.hryshyn.remanence.capture.StillProcessor,
        generation: Long,
        place: PhotoPlace?,
    ): Boolean {
        val attempt = frontAttempt
        if (!attempt.markProcessing()) {
            jpegBytes.fill(0)
            return false
        }
        // M2-F0-07: ownership of an accepted fingerprint between the worker
        // producing it and this delivery handing it to the session. Published
        // INSIDE the cancellable boundary: a cancel landing on the resume
        // discards the worker result before the caller sees it, so without
        // this holder those bytes would leak. Cleared (never wiped) the
        // moment the session handoff owns the buffer.
        var untransferredAccepted: ByteArray? = null
        return try {
            var displayStill: Bitmap? = null
            val processed =
                withContext(cpuDispatcher) {
                    // Bounded display frame from the same bytes, published
                    // BEFORE processing begins so it is visible while the
                    // pipeline runs (not after it ends). Decode stays here
                    // so Main never janks; undecodable input simply yields
                    // no still. Current-only: a reset race drops the frame
                    // unpublished instead of showing a stale capture.
                    displayStill = captureDisplayDecoder.decode(jpegBytes)
                    if (deliveryIsCurrent(generation)) {
                        clearDisplayStill()
                        _frontDisplayStill.value = displayStill
                        // Recheck: a reset/account-boundary may have landed
                        // between the check and the set on another thread.
                        // Retract only our own frame (compare-and-set) so a
                        // newer delivery's frame is never touched; our pixels
                        // are erased either way. The post-block stale path
                        // below is the second net for the same race.
                        if (!deliveryIsCurrent(generation)) {
                            _frontDisplayStill.compareAndSet(displayStill, null)
                            displayStill?.let { clearCaptureDisplayStill(it) }
                            displayStill = null
                        }
                    } else {
                        displayStill?.let { clearCaptureDisplayStill(it) }
                        displayStill = null
                    }
                    when (val result = processor.process(jpegBytes)) {
                        is ProcessedStill.Rejected -> result
                        is ProcessedStill.Accepted -> {
                            untransferredAccepted = result.serializedBytes
                            result
                        }
                    }
                }

            // FIX-STATE-10: BEFORE ANY MUTATION - a reset/new session during
            // processing makes this whole outcome disappear without a trace.
            if (!deliveryIsCurrent(generation)) {
                untransferredAccepted?.fill(0)
                untransferredAccepted = null
                (processed as? ProcessedStill.Accepted)?.openingPostcard?.clear()
                // Our frame only (compare-and-set): a newer delivery may
                // have published since — never wipe its frame, only erase
                // our own superseded pixels.
                val mine = displayStill
                if (mine != null) {
                    _frontDisplayStill.compareAndSet(mine, null)
                    clearCaptureDisplayStill(mine)
                }
                return false
            }

            when (processed) {
                is ProcessedStill.Rejected -> {
                    attempt.reject(processed.reasons, processed.diagnostic)
                    clearDisplayStill()
                    false
                }
                is ProcessedStill.Accepted -> {
                    queuedStill.set(
                        ScannedSide(processed.profileId, processed.serializedBytes),
                    )
                    // Ownership now with the session handoff: never wipe after this.
                    untransferredAccepted = null
                    try {
                        captureSession.captureFront()
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (failure: Exception) {
                        // The handoff already drained queuedStill on validation
                        // failure (the session zeroized the same buffer); an
                        // order violation leaves it staged, so drain-and-wipe.
                        clearQueuedStill()
                        throw failure
                    }
                    attempt.accept()
                    // The attempt is terminal: the display frame must not
                    // survive into Matching/MaterialPending/Capsule.
                    clearDisplayStill()
                    setOpeningPostcard(processed.openingPostcard, place)
                    true
                }
            }
        } catch (cancelled: CancellationException) {
            // Cancellation boundary: the worker may have returned Accepted
            // without the continuation ever resuming, so wipe whatever this
            // delivery still owns. A transferred buffer is already null here.
            untransferredAccepted?.fill(0)
            untransferredAccepted = null
            // Teardown touches state only while this delivery still owns it.
            if (deliveryIsCurrent(generation)) {
                clearQueuedStill()
                clearDisplayStill()
                attempt.cancelActiveAttempt()
            }
            throw cancelled
        } catch (failure: Exception) {
            if (deliveryIsCurrent(generation)) {
                clearQueuedStill()
                clearDisplayStill()
                attempt.fail(failure.message ?: "capture failed")
            }
            false
        } catch (failure: Error) {
            untransferredAccepted?.fill(0)
            untransferredAccepted = null
            if (deliveryIsCurrent(generation)) {
                clearQueuedStill()
                clearDisplayStill()
                attempt.fail(failure.message ?: "capture failed")
            }
            throw failure
        } finally {
            jpegBytes.fill(0)
        }
    }

    /** Zeroizes and releases any staged FRONT fingerprint (tests/teardown). */
    private fun clearQueuedStill() {
        queuedStill.getAndSet(null)?.serializedBytes?.fill(0)
    }

    /**
     * Drops the capture-once display frame, zeroing its pixels first. Never
     * recycles (see [clearCaptureDisplayStill]): the frame may still be
     * composed while its terminal transition lands.
     */
    private fun setOpeningPostcard(next: dev.hryshyn.remanence.capture.CapturedPostcard?, place: PhotoPlace? = null) {
        next?.place = place
        val previous = _openingPostcard.value
        _openingPostcard.value = next
        if (previous !== next) previous?.clear()
    }

    private fun clearDisplayStill() {
        val still = _frontDisplayStill.value
        _frontDisplayStill.value = null
        clearCaptureDisplayStill(still)
    }

    /** Module-internal view of THE delivery generation (tests only). */
    internal fun deliveryGenerationForDiagnostics(): Long = deliveryGeneration

    /** Explicit Retake after Rejected/Failed on the FRONT. */
    fun retakeFront() {
        // A fresh viewfinder must never show the previous attempt's frame.
        clearDisplayStill()
        runCatchingRetake(frontAttempt)
    }

    private fun runCatchingRetake(attempt: CaptureAttemptController) {
        runCatching { attempt.startRetake() }
    }

    /**
     * FIX-REVIEW-01: the explicit user restart returns the WHOLE flow to the
     * FRONT capture state; any in-flight evaluation is discarded so a stale
     * result can never overwrite the fresh capture sequence.
     */
    fun resetSession() {
        stopAutoScan()
        dropPrepared()
        setOpeningPostcard(null)
        cancelPendingWatcher()
        cancelIncomingSyncSchedule()
        matchGeneration++
        cancelMatchingJob()
        cancelMatcherShadow()
        chooserContext = null
        pendingIncoming = null
        unconfirmedOpen = null
        deliveryGeneration++
        presentationGrants.clearAll()
        // FIX-STATE-05: an in-flight delivery/match can never write into the
        // fresh flow - active attempts are cancelled cleanly and stale
        // terminal callbacks are structurally inert afterwards.
        frontAttempt.restartCapture()
        clearQueuedStill()
        clearDisplayStill()
        captureSession.reset()
        _matchState.value = ScanMatchUiState.AwaitingCapture
        _terminal.value = ScanTerminalState.Idle
    }

    /** Restarts capture and explicitly re-enqueues the existing sync chain. */
    fun retryIndexSync() {
        if (_matchState.value !is ScanMatchUiState.IndexUnavailable) return
        val generation = matchGeneration
        scheduleOwnerIncomingSync(generation) { owner, outcome, attempt ->
            if (outcome is IncomingSyncSchedulingOutcome.Queued ||
                outcome is IncomingSyncSchedulingOutcome.AlreadyWaiting
            ) {
                watchIncomingIndexReadiness(owner, generation, attempt)
            }
        }
    }

    // ------------------------------------------------------------------
    // Matching over the encrypted local index.
    // ------------------------------------------------------------------

    /**
     * M2-P03: the Room half of the scan index is the owning account's sealed
     * fingerprint rows only. Incoming sender-index candidates are joined by
     * [buildCandidateIndex] for this scan invocation.
     */
    private suspend fun buildRoomCandidateIndex(
        identity: SenderIdentitySnapshot,
    ): ScanCandidateIndex {
        val rows = database.recognitionFingerprintDao().getAllForOwner(identity.userId)
        val candidates = ArrayList<IndexedCandidate>()
        var rawCandidateCount = 0
        var profileSkippedCandidateCount = 0
        var invalidCandidateCount = 0
        try {
            for ((capsuleId, capsuleRows) in rows.groupBy { it.capsuleId }.toSortedMap()) {
                for (origin in listOf(FingerprintOrigin.RECIPIENT, FingerprintOrigin.SENDER)) {
                    val originRows = capsuleRows.filter { it.origin == origin }
                    val frontRow = originRows.singleOrNull() ?: continue
                    rawCandidateCount++
                    if (frontRow.fingerprintProfileId !in dev.hryshyn.remanence.core.model.FrontFingerprintCodecs.SUPPORTED_PROFILES) {
                        profileSkippedCandidateCount++
                        continue
                    }
                    val frontBytes = try {
                        persistence.decrypt(frontRow.fingerprintId)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (_: Exception) {
                        null
                    }
                    if (frontBytes == null) {
                        invalidCandidateCount++
                        continue
                    }
                    try {
                        var parsedFront: SiftRootSiftFingerprint? = null
                        val candidate = try {
                            val parsed = dev.hryshyn.remanence.core.model.FrontFingerprintCodecs.parse(frontBytes)
                            parsedFront = parsed
                            val parsedCandidate = IndexedCandidate(
                                capsuleId = UUID.fromString(capsuleId),
                                front = parsed,
                                // Keep each complete origin available to the
                                // engine; it searches recipient and sender
                                // FRONTs as separate universes.
                                recipientPreferred = origin == FingerprintOrigin.RECIPIENT &&
                                    originRows.any { it.preferred },
                            )
                            parsedFront = null
                            parsedCandidate
                        } catch (_: Exception) {
                            parsedFront?.wipe()
                            null
                        } catch (failure: Error) {
                            parsedFront?.wipe()
                            throw failure
                        }
                        if (candidate != null) {
                            try {
                                candidates += candidate
                            } catch (failure: Throwable) {
                                // The parsed value is not owned by the
                                // collection when insertion fails.
                                candidate.front.wipe()
                                throw failure
                            }
                        } else {
                            invalidCandidateCount++
                        }
                    } finally {
                        frontBytes.fill(0)
                    }
                }
            }
            return ScanCandidateIndex(
                candidates = candidates,
                diagnostics = ScanCandidateLoadDiagnostics(
                    rawCandidateCount = rawCandidateCount,
                    validCandidateCount = candidates.size,
                    profileSkippedCandidateCount = profileSkippedCandidateCount,
                    invalidCandidateCount = invalidCandidateCount,
                ),
            )
        } catch (failure: Throwable) {
            candidates.forEach { it.front.wipe() }
            throw failure
        }
    }

    private suspend fun buildCandidateIndex(): ScanCandidateIndex {
        var room: ScanCandidateIndex? = null
        var incoming: ScanCandidateIndex? = null
        fun discard(): ScanCandidateIndex {
            incoming?.wipeFingerprints()
            room?.wipeFingerprints()
            return ScanCandidateIndex.EMPTY
        }
        try {
            val identity = identityProvider() ?: return discard()
            val owner = try {
                UserId.parseRest(identity.userId)
            } catch (_: Exception) {
                return discard()
            }
            val loadedRoom = buildRoomCandidateIndex(identity)
            room = loadedRoom
            val loadedIncoming = candidateIndexProvider(owner)
            incoming = loadedIncoming
            val merged = ArrayList<IndexedCandidate>(loadedIncoming.candidates.size + loadedRoom.candidates.size)
            val mergedReferences = HashSet<Pair<UUID, Boolean>>()
            fun retain(candidate: IndexedCandidate) {
                // Incoming and Room sender rows are the same sender reference
                // for one capsule. Keep the incoming copy when available,
                // while never collapsing a recipient candidate into it.
                if (mergedReferences.add(candidate.capsuleId to candidate.recipientPreferred)) {
                    merged += candidate
                } else if (merged.none { it.front === candidate.front }) {
                    // The duplicate is a distinct decoded owner and must not
                    // remain live after the preferred copy wins.
                    candidate.front.wipe()
                }
            }
            val indexedIds = (loadedIncoming.candidates + loadedRoom.candidates).map { it.capsuleId }.distinct()
            // Incoming-claimed candidates only, bounded by the shared proof
            // cap (fail-closed overflow inside). Only this bounded set feeds
            // any proof work below.
            val proofIds = boundDualProofIds(
                indexedIds.filter { loadedIncoming.presentationSources[it] != null },
            ).toHashSet()
            // Storage membership is independent of recognition validity. Probe
            // the owner-scoped OUTBOX plane in explicit bounded pages - never
            // an unbounded per-ID loop - reusing one batch query per page.
            // Existence results are identical to the former point lookups.
            // Rows for proof candidates are retained for the self proof.
            val outboxSources = LinkedHashMap<UUID, CapsulePresentationSource>()
            val outboxRows = LinkedHashMap<UUID, OutboxCapsuleEntity>()
            val addressedOutbox = HashSet<UUID>()
            val incomingMembership = HashSet<UUID>()
            val ownCapsules = HashSet<UUID>()
            for (page in indexedIds.chunked(MAX_SELF_PROOF_DUAL_IDS)) {
                // Admission asks whether a durable row exists, not whether it
                // appears in the narrower READY/index-cached scan projection.
                // This never supplies a presentation source or a grant.
                database.incomingCapsuleDao().getByCapsuleIdsAndOwner(
                    page.map { it.toString() }, owner.toRestString(),
                ).forEach { row ->
                    val id = runCatching { UUID.fromString(row.capsuleId) }.getOrNull()
                    if (row.ownerUserId == owner.toRestString() && id in page) {
                        incomingMembership += requireNotNull(id)
                        if (row.senderUserId == row.ownerUserId) ownCapsules += id
                    }
                }
                val rowsById = database.outboxCapsuleDao().getByCapsuleIdsAndOwner(
                    page.map { it.toString() },
                    owner.toRestString(),
                ).associateBy { it.capsuleId }
                for (candidateId in page) {
                    val row = rowsById[candidateId.toString()] ?: continue
                    if (row.ownerUserId != owner.toRestString() ||
                        row.capsuleId != candidateId.toString()
                    ) {
                        continue
                    }
                    outboxSources[candidateId] = CapsulePresentationSource.OUTBOX
                    // A scan opens what is addressed to this account. A capsule
                    // sent to someone else is theirs to open: its membership
                    // still counts for dual-plane rejection, but it never
                    // becomes a candidate competing with the owner's postcards.
                    val routing = dev.hryshyn.remanence.identity.CapsuleRoutingPolicy.resolve(row)
                    if (routing !is dev.hryshyn.remanence.identity.CapsuleRoutingResolution.Resolved ||
                        routing.recipientUserId == owner
                    ) {
                        addressedOutbox += candidateId
                    }
                    if (routing is dev.hryshyn.remanence.identity.CapsuleRoutingResolution.Resolved &&
                        routing.senderUserId == owner && routing.recipientUserId == owner
                    ) {
                        ownCapsules += candidateId
                    }
                    if (candidateId in proofIds) outboxRows[candidateId] = row
                }
            }
            // A captured FRONT is durable before CONTENT/design/sealing. It is
            // not itself a capsule. Admit Room baselines only with owner-bound
            // storage membership, never on hint/UNKNOWN/READY/readability.
            // Incoming membership includes unreadable bundles and pending
            // entries. Ambiguous duals remain candidates and fail closed later.
            val incomingIds = incomingMembership + loadedIncoming.presentationSources.keys + loadedIncoming.candidates.map { it.capsuleId }
            val admittedRoom = loadedRoom.candidates.filter { it.capsuleId in addressedOutbox || it.capsuleId in incomingIds }
            // Transfer ownership before wiping excluded decoded values: a later
            // load failure must not wipe an excluded model a second time.
            room = loadedRoom.copy(candidates = admittedRoom)
            loadedRoom.candidates.filterNot { it.capsuleId in addressedOutbox || it.capsuleId in incomingIds }
                .forEach { it.front.wipe() }
            loadedIncoming.candidates.forEach(::retain)
            admittedRoom.forEach(::retain)
            val distinctIds = merged.map { it.capsuleId }.distinct()
            val dualIds = distinctIds.filter { it in proofIds && outboxSources[it] != null }
            // One owner-scoped batch for the incoming side of the proof;
            // never per-ID, never unscoped, never on empty input.
            val incomingRows: Map<String, IncomingCapsuleEntity> = if (dualIds.isEmpty()) {
                emptyMap()
            } else {
                try {
                    database.incomingCapsuleDao().getByCapsuleIdsAndOwner(
                        dualIds.map { it.toString() },
                        owner.toRestString(),
                    ).associateBy { it.capsuleId }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    emptyMap()
                }
            }
            // Re-read the authenticated owner after all Room/provider loads,
            // including that probe, before returning any candidate material.
            val finalIdentity = identityProvider() ?: return discard()
            val finalOwner = try {
                UserId.parseRest(finalIdentity.userId)
            } catch (_: Exception) {
                return discard()
            }
            if (finalOwner != owner) return discard()
            // The accepted sender index carries the verified sender handle,
            // whichever FRONT (sender's or the recipient's own baseline) wins
            // recognition.
            val hints = loadedIncoming.chooserHints
            // Source is a storage-plane fact, not recognition provenance.
            // A self-send legitimately lives in both planes after sync, so
            // self-routed dual identities resolve to INCOMING - but only on
            // complete two-plane proof (below): anything else dual stays
            // ambiguous and fail-closed; a corrupt row, a disagreeing
            // incoming row, or an unread incoming bundle never resolves.
            val selfRouted = collectSelfRoutedDualCapsules(
                dualIds = dualIds,
                incomingCandidates = loadedIncoming.candidates,
                outboxRows = outboxRows,
                incomingRows = incomingRows,
                owner = owner,
            )
            val presentationSources = resolvePresentationSources(
                candidateIds = distinctIds,
                incomingSources = loadedIncoming.presentationSources,
                roomSources = outboxSources,
                selfRoutedCapsuleIds = selfRouted,
            )
            ScanPresentationSourceDiagnostics.reportDualPlane(
                dualTotal = distinctIds.count { id ->
                    loadedIncoming.presentationSources[id] != null && outboxSources[id] != null
                },
                selfResolved = selfRouted.count { presentationSources[it] != null },
            )
            val sourceDiagnostics = loadedRoom.diagnostics + loadedIncoming.diagnostics
            return ScanCandidateIndex(
                candidates = merged,
                chooserHints = hints,
                presentationSources = presentationSources,
                ownCapsules = ownCapsules,
                diagnostics = sourceDiagnostics.copy(validCandidateCount = merged.size),
            )
        } catch (failure: Throwable) {
            discard()
            throw failure
        }
    }

    /** Online, signed in, and not one postcard was ever delivered here. Any doubt answers false. */
    private suspend fun nothingEverReceived(): Boolean {
        if (!networkConnected()) return false
        return try {
            val owner = identityProvider()?.userId ?: return false
            withContext(ioDispatcher) { database.incomingCapsuleDao().countForOwner(owner) } == 0
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
    }

    /** Test-only view of the same merged, owner-bound scan index. */
    internal suspend fun buildCandidateIndexForTests(): ScanCandidateIndex = buildCandidateIndex()

    /**
     * Proves the self-send exception to the dual-plane ambiguity rule for one
     * scan invocation, over rows already loaded by the caller - this performs
     * no database work itself. A capsule qualifies only when ALL of these
     * hold, so the proof never rests on one plane's attacker-writable fields
     * alone:
     * - it is claimed by BOTH the incoming and outbox planes ([dualIds]);
     * - its incoming fingerprint was actually read (a membership fact alone
     *   never suffices, so an incoming read failure is never masked by the
     *   sender's copy);
     * - its retained owner-scoped outbox row parses through the strict
     *   routing policy with sender == recipient == current owner (corrupt
     *   rows stay corrupt);
     * - its batch-loaded owner-scoped incoming row independently agrees with
     *   sender == recipient == current owner (a single tampered plane, or
     *   disagreeing planes, never prove self).
     * Bundle trust and statement/signature/envelope acceptance still run
     * downstream in incoming preparation; this only selects the plane.
     */
    private fun collectSelfRoutedDualCapsules(
        dualIds: List<UUID>,
        incomingCandidates: List<IndexedCandidate>,
        outboxRows: Map<UUID, OutboxCapsuleEntity>,
        incomingRows: Map<String, IncomingCapsuleEntity>,
        owner: UserId,
    ): Set<UUID> {
        val ownerString = owner.toRestString()
        val readableIncoming = incomingCandidates.map { it.capsuleId }.toHashSet()
        val selfRouted = HashSet<UUID>()
        for (candidateId in dualIds) {
            if (candidateId !in readableIncoming) continue
            val outboxRow = outboxRows[candidateId] ?: continue
            val routing = when (
                val resolution = dev.hryshyn.remanence.identity.CapsuleRoutingPolicy.resolve(outboxRow)
            ) {
                is dev.hryshyn.remanence.identity.CapsuleRoutingResolution.Resolved -> resolution
                is dev.hryshyn.remanence.identity.CapsuleRoutingResolution.Corrupt -> continue
            }
            if (routing.senderUserId != owner || routing.recipientUserId != owner) continue
            val incomingRow = incomingRows[candidateId.toString()] ?: continue
            if (incomingRow.ownerUserId != ownerString) continue
            val incomingSender = runCatching { UUID.fromString(incomingRow.senderUserId) }.getOrNull()
                ?: continue
            val incomingRecipient = runCatching { UUID.fromString(incomingRow.recipientUserId) }.getOrNull()
                ?: continue
            if (incomingSender != owner.value || incomingRecipient != owner.value) continue
            selfRouted += candidateId
        }
        return selfRouted
    }

    /** [settled]: live frames have already matched the captured FRONT; it is verified and opened as it is. */
    private fun evaluateMatch(settled: VisualScanResult? = null) {
        val sessionFront = captureSession.front ?: return
        // Snapshot before launching work: resetSession()/consume() owns and
        // wipes the session buffer, while this matching generation owns the
        // independent copy until its finally block completes.
        val queryBytes = sessionFront.serializedBytes.copyOf()
        // M2-F0-07 FRONT-only: one FRONT fingerprint drives candidate
        // matching immediately; missing/multiple matches stay fail-closed.
        _matchState.value = ScanMatchUiState.Matching
        // A replacement capture owns the next matching job. Cancellation is
        // deliberately cooperative: if native matching is already inside a
        // synchronous call, its finally block retains cleanup ownership until
        // that call returns; reset never wipes those objects concurrently.
        matchingJob?.cancel()
        val generation = ++matchGeneration
        val ownedIndex = AtomicReference<PreparedScanIndex?>()
        val ownedQuery = AtomicReference<SiftRootSiftFingerprint?>()
        var indexLoadComplete = false
        val job = viewModelScope.launch(start = CoroutineStart.LAZY) {
            try {
                // Room/provider loading is off Main; the loaded collection is
                // published to an owner slot before the cancellable context
                // can return, so cancellation cannot strand parsed rows.
                // Usually it was read while the person aimed.
                preparing?.join()
                val early = prepared.getAndSet(null)
                    ?.also { ownedIndex.set(it) }
                    ?.takeIf { clockMillis() - it.atMillis <= PREPARED_MAX_AGE_MILLIS }
                if (early == null) readIndexInto(ownedIndex)
                indexLoadComplete = true
                var held = ownedIndex.get() ?: return@launch
                var candidateIndex = held.index
                RecognitionDiagnostics.report(
                    MatchDiagnosticEvent(
                        phase = MatchDiagnosticPhase.INDEX,
                        outcome = MatchDiagnosticOutcome.INDEX_UNAVAILABLE
                            .takeIf { candidateIndex.candidates.isEmpty() },
                        candidateCount = candidateIndex.candidates.size,
                        rawCandidateCount = candidateIndex.diagnostics.rawCandidateCount,
                        validCandidateCount = candidateIndex.diagnostics.validCandidateCount,
                        profileSkippedCandidateCount =
                            candidateIndex.diagnostics.profileSkippedCandidateCount,
                        invalidCandidateCount = candidateIndex.diagnostics.invalidCandidateCount,
                    ),
                )
                if (candidateIndex.candidates.isEmpty()) {
                    val nothing = candidateIndex.diagnostics.rawCandidateCount == 0 && nothingEverReceived()
                    if (generation == matchGeneration) {
                        _nothingReceived.value = nothing
                        _matchState.value = ScanMatchUiState.IndexUnavailable
                        // A postcard sent a moment ago opens by itself once it arrives.
                        if (nothing) retryIndexSync()
                    }
                    return@launch
                }
                fun engineFor(candidateIndex: ScanCandidateIndex) = LocalMatchEngine(
                    profile = profile,
                    verifier = { capsuleId ->
                        when (candidateIndex.presentationSources[capsuleId]) {
                            CapsulePresentationSource.INCOMING -> true
                            CapsulePresentationSource.OUTBOX -> verifyCapsuleCrypto(capsuleId)
                            CapsulePresentationSource.PENDING -> verifyPendingCapsule(capsuleId)
                            null -> false
                        }
                    },
                    grantIssuer = { capsuleId ->
                        if (generation == matchGeneration) {
                            candidateIndex.presentationSources[capsuleId]?.let { source ->
                                issueVerifiedGrant(
                                    capsuleId = capsuleId,
                                    source = source,
                                    generation = generation,
                                    originHint = null,
                                )
                            }
                        } else {
                            null
                        }
                    },
                    matcher = matcher,
                    diagnosticObserver = RecognitionDiagnostics::report,
                )
                suspend fun look(held: PreparedScanIndex): VisualScanResult = withContext(cpuDispatcher) {
                    val candidateIndex = held.index
                    // The slot is populated immediately after parse and before
                    // the next suspend point, retaining ownership through any
                    // cancellation at the dispatcher boundary.
                    val parsedQuery = dev.hryshyn.remanence.core.model.FrontFingerprintCodecs.parse(queryBytes)
                    ownedQuery.getAndSet(parsedQuery)?.wipe()
                    val s3 = s3Engine
                    if (s3 != null && dev.hryshyn.remanence.core.recognition.FrozenMatcherS3Fingerprint.isS3(parsedQuery)) {
                        // Frozen matcher: S3 query against the S3 candidates.
                        val started = System.nanoTime()
                        s3.evaluate(parsedQuery, candidateIndex.candidates, held.histograms).also {
                            runCatching {
                                android.util.Log.i(
                                    "RemanenceS3",
                                    "match ${candidateIndex.candidates.size} candidates ${(System.nanoTime() - started) / 1_000_000} ms",
                                )
                            }
                        }
                    } else {
                        engineFor(candidateIndex).evaluateVisual(
                            queryFront = parsedQuery,
                            candidates = candidateIndex.candidates,
                            cancellationCheck = { currentCoroutineContext().ensureActive() },
                        )
                    }
                }
                var visualResult = settled ?: look(held)
                if (generation != matchGeneration) return@launch
                if (early != null && settled == null && visualResult is VisualScanResult.RecaptureRequired) {
                    // The postcard may have arrived after the index was read ahead.
                    readIndexInto(ownedIndex)
                    if (generation != matchGeneration) return@launch
                    held = ownedIndex.get() ?: return@launch
                    candidateIndex = held.index
                    if (candidateIndex.candidates.isNotEmpty()) visualResult = look(held)
                    if (generation != matchGeneration) return@launch
                }
                val engine = engineFor(candidateIndex)

                // This resumes on the ViewModel's owner/UI context. Crypto,
                // grant publication, and UI state therefore remain outside
                // the CPU-only visual evaluation boundary.
                markTiming("поиск")
                val result = engine.completeVisual(visualResult)
                markTiming("проверка")
                if (generation == matchGeneration) {
                    applyResult(
                        result = result,
                        candidateHints = candidateIndex.chooserHints,
                        presentationSources = candidateIndex.presentationSources,
                        ownCapsules = candidateIndex.ownCapsules,
                        generation = generation,
                    )
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: dev.hryshyn.remanence.core.recognition.OpenCvUnavailableException) {
                if (generation == matchGeneration) {
                    _matchState.value = ScanMatchUiState.RecaptureGuidance(failedAttempts = 1)
                }
            } catch (_: Exception) {
                if (generation == matchGeneration) {
                    _matchState.value = if (indexLoadComplete) {
                        ScanMatchUiState.RecaptureGuidance(failedAttempts = 1)
                    } else {
                        _nothingReceived.value = false
                        ScanMatchUiState.IndexUnavailable
                    }
                }
            }
            finally {
                ownedQuery.getAndSet(null)?.wipe()
                ownedIndex.getAndSet(null)?.close()
                queryBytes.fill(0)
            }
        }
        matchingJob = job
        // If lifecycle cancellation wins before the coroutine body starts,
        // its finally block cannot run; completion is the owner of the
        // already-snapshotted query in that case. This is idempotent with the
        // in-body wipe and runs only after the job has settled.
        job.invokeOnCompletion {
            queryBytes.fill(0)
            if (matchingJob === job) matchingJob = null
        }
        job.start()
    }

    /** Replaces the slot's index with one read now; the old one is wiped. */
    private suspend fun readIndexInto(slot: AtomicReference<PreparedScanIndex?>) = withContext(ioDispatcher) {
        slot.getAndSet(PreparedScanIndex(buildCandidateIndex(), clockMillis()))?.close()
    }

    private suspend fun applyResult(
        result: ScanFlowResult,
        candidateHints: Map<String, ScanChooserHint>,
        presentationSources: Map<UUID, CapsulePresentationSource>,
        ownCapsules: Set<UUID> = emptySet(),
        generation: Int,
    ) {
        if (generation != matchGeneration) return
        when (result) {
            is ScanFlowResult.Granted -> {
                chooserContext = null
                    onVerifiedGrant(result, generation)
            }

            is ScanFlowResult.Ambiguous -> {
                if (result.rows.size < 2) {
                    // SINGLE_CANDIDATE_RECAPTURE (or any degenerate row set)
                    // is guided recapture, never a picker: only true N>1
                    // ambiguity may reach the chooser.
                    chooserContext = null
                    if (generation != matchGeneration) return
                    _matchState.value = ScanMatchUiState.RecaptureGuidance(failedAttempts = 1)
                    return
                }
                val hints: Map<String, ScanChooserHint> = result.rows.mapNotNull { (id, _) ->
                    val candidateId = id.toString()
                    val hint = candidateHints[candidateId] ?: loadLegacyHint(candidateId)
                    hint?.let { candidateId to it }
                }.toMap()
                if (generation != matchGeneration) return
                chooserContext = ChooserContext(
                    generation = generation,
                    origin = result.origin,
                    hints = hints,
                    presentationSources = presentationSources,
                )
                _matchState.value = ScanMatchUiState.Chooser(
                    rows = result.rows.map { (id, score) ->
                        val hint = hints[id.toString()]
                        ChooserRow(
                            candidateId = id.toString(),
                            compositeScore = score,
                            senderHandleSnapshot = hint?.senderHandleSnapshot,
                            trustedSenderHandle = hint?.trustedSenderHandle,
                            createdAtEpochSeconds = hint?.createdAtEpochSeconds,
                            placeLabel = hint?.placeLabel,
                            own = id in ownCapsules,
                        )
                    },
                    origin = result.origin,
                    generation = generation,
                )
            }

            ScanFlowResult.RecaptureRequired -> {
                chooserContext = null
                if (!publishHeldOpen(generation, origin = null)) {
                    _matchState.value = ScanMatchUiState.RecaptureGuidance(failedAttempts = 1)
                }
            }
        }
    }

    /**
     * Manual choice from the ambiguity chooser STILL verifies the full crypto
     * chain before any grant exists - selection is not stronger evidence.
     * FIX-REVIEW-01: selection is accepted ONLY while the matching chooser
     * with exactly this row is live, so an out-of-flow call can never mint
     * state or grants.
     */
    fun onChooserSelected(candidateId: String) {
        val chooser = _matchState.value as? ScanMatchUiState.Chooser ?: return
        val context = chooserContext ?: return
        if (chooser.generation != matchGeneration ||
            context.generation != chooser.generation ||
            context.origin != chooser.origin
        ) return
        if (chooser.rows.none { it.candidateId == candidateId }) return
        openRecognized(UUID.fromString(candidateId), chooser.origin, context.presentationSources)
    }

    /**
     * Asks again about a recognized postcard whose first opening got no
     * answer. The whole verification chain runs again; only the photo is kept.
     */
    fun retryOpen() {
        if (_matchState.value !is ScanMatchUiState.OpenUnconfirmed) return
        val held = unconfirmedOpen ?: return
        if (held.generation != matchGeneration || held.sessionBoundaryEpoch != sessionBoundaryEpoch) return
        openRecognized(
            held.capsuleId,
            held.origin,
            mapOf(held.capsuleId to CapsulePresentationSource.INCOMING),
        )
    }

    private fun openRecognized(
        id: UUID,
        origin: CandidateOrigin,
        presentationSources: Map<UUID, CapsulePresentationSource>,
    ) {
        val generation = ++matchGeneration
        chooserContext = null
        unconfirmedOpen = null
        _matchState.value = ScanMatchUiState.Matching
        viewModelScope.launch {
            val source = presentationSources[id] ?: run {
                if (generation == matchGeneration) {
                    _matchState.value = ScanMatchUiState.RecaptureGuidance(failedAttempts = 2)
                }
                return@launch
            }
            val grantId = issueVerifiedGrant(
                capsuleId = id,
                source = source,
                generation = generation,
                originHint = origin,
            )
            if (grantId == null) {
                if (generation == matchGeneration) {
                    if (!publishHeldOpen(generation, origin)) {
                        _matchState.value = ScanMatchUiState.RecaptureGuidance(failedAttempts = 2)
                    }
                }
                return@launch
            }
            if (generation != matchGeneration) return@launch
            applyResult(
                ScanFlowResult.Granted(
                    capsuleId = id,
                    origin = origin,
                    grantId = grantId,
                    compositeScore = Double.NaN,
                ),
                candidateHints = emptyMap(),
                presentationSources = presentationSources,
                generation = generation,
            )
        }
    }

    private suspend fun onVerifiedGrant(result: ScanFlowResult.Granted, generation: Int) {
        try {
            if (generation != matchGeneration) {
                revokeIssuedGrant(result.grantId)
                return
            }
            if (!grantStillLive(result.grantId)) {
                revokeIssuedGrant(result.grantId)
                return
            }
            markTiming("грант")
            try {
                persistVerifiedRecipientBaseline(result.capsuleId.toString())
            } catch (cancelled: CancellationException) {
                revokeIssuedGrant(result.grantId)
                throw cancelled
            } catch (failure: Exception) {
                revokeIssuedGrant(result.grantId)
                throw failure
            } catch (failure: Error) {
                revokeIssuedGrant(result.grantId)
                throw failure
            }
            markTiming("сохранено")
            if (generation != matchGeneration || !grantStillLive(result.grantId)) {
                revokeIssuedGrant(result.grantId)
                return
            }
            pendingIncoming = null
            cancelPendingWatcher()
            markTiming("капсула")
            _terminal.value = ScanTerminalState.Granted(
                grantId = result.grantId,
                capsuleId = result.capsuleId.toString(),
                viaSenderFallback = result.origin == CandidateOrigin.SENDER_FALLBACK,
            )
            _matchState.value = ScanMatchUiState.Accepted(
                candidateId = result.capsuleId.toString(),
                viaSenderFallback = result.origin == CandidateOrigin.SENDER_FALLBACK,
            )
        } catch (cancelled: CancellationException) {
            revokeIssuedGrant(result.grantId)
            throw cancelled
        } catch (failure: Exception) {
            revokeIssuedGrant(result.grantId)
            throw failure
        } catch (failure: Error) {
            revokeIssuedGrant(result.grantId)
            throw failure
        } finally {
            // The query is needed through recipient-baseline persistence and
            // terminal publication, then must not survive the accepted scan.
            captureSession.consume()
        }
    }

    private fun revokeIssuedGrant(grantId: String) {
        runCatching { UUID.fromString(grantId) }
            .getOrNull()
            ?.let(presentationGrants::revoke)
    }

    private suspend fun issueVerifiedGrant(
        capsuleId: UUID,
        source: CapsulePresentationSource,
        generation: Int,
        originHint: CandidateOrigin?,
    ): String? {
        val boundary = sessionBoundaryEpoch
        if (generation != matchGeneration || !sessionBoundaryIsCurrent(boundary)) return null
        val presentationEpoch = presentationGrants.currentEpoch()
        val identity = try {
            identityProvider()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            return null
        } ?: return null
        val owner = runCatching { UserId.parseRest(identity.userId) }.getOrNull() ?: return null

        var prepared: dev.hryshyn.remanence.ui.capsule.PreparedIncomingPresentation? = null
        var issuedGrantId: UUID? = null
        try {
            if (source == CapsulePresentationSource.INCOMING) {
                val result = incomingPrepareOverride?.invoke(owner, CapsuleId(capsuleId))
                    ?: incomingPresentationPreparation?.prepare(owner, CapsuleId(capsuleId))
                    ?: return null
                when (result) {
                    is IncomingPresentationPreparationResult.Prepared ->
                        prepared = result.presentation
                    is IncomingPresentationPreparationResult.Rejected -> {
                        if (shouldHoldForIncomingMaterial(owner, capsuleId, result.reason)) {
                            rememberPendingIncoming(owner, capsuleId, generation, originHint)
                        }
                        return null
                    }
                    is IncomingPresentationPreparationResult.Unavailable -> return null
                    else -> return null
                }
            } else if (source == CapsulePresentationSource.PENDING) {
                // Pending plane: the engine already matched the staged
                // FRONT; the grant still re-admits the row on live keys
                // (no network) before any grant exists.
                if (!verifyPendingCapsule(capsuleId)) {
                    return null
                }
            } else if (!verifyCapsuleCrypto(capsuleId)) {
                return null
            }

            if (generation != matchGeneration || !sessionBoundaryIsCurrent(boundary)) return null
            val currentIdentity = try {
                identityProvider()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                return null
            } ?: return null
            val currentOwner = runCatching { UserId.parseRest(currentIdentity.userId) }.getOrNull()
            if (currentOwner != owner || !sessionBoundaryIsCurrent(boundary)) return null

            val grantId = if (source == CapsulePresentationSource.INCOMING) {
                val incoming = prepared ?: return null
                // The durable online admission happens before grant creation;
                // the route repeats it as an idempotent replay check.
                when (incoming.requestOpenAdmission()) {
                    IncomingOpenAdmission.ADMITTED -> Unit
                    IncomingOpenAdmission.DENIED -> return null
                    IncomingOpenAdmission.UNCONFIRMED -> {
                        if (generation == matchGeneration && sessionBoundaryIsCurrent(boundary)) {
                            unconfirmedOpen = UnconfirmedOpen(
                                capsuleId = capsuleId,
                                origin = originHint ?: CandidateOrigin.SENDER_FALLBACK,
                                generation = generation,
                                sessionBoundaryEpoch = boundary,
                            )
                        }
                        return null
                    }
                }
                val preparation = incomingPresentationPreparation
                if (preparation != null) {
                    preparation.admitPreparedForGrant(owner, CapsuleId(capsuleId), incoming) {
                        presentationGrants.issue(
                            ownerUserId = owner,
                            capsuleId = capsuleId,
                            source = source,
                            scanGeneration = generation,
                            expectedEpoch = presentationEpoch,
                            incomingPresentation = incoming,
                        ).grantId.toString()
                    } ?: return null
                } else if (incomingPrepareOverride != null) {
                    // Test-only override; production always supplies the
                    // boundary-owning preparation above.
                    presentationGrants.issue(
                        ownerUserId = owner,
                        capsuleId = capsuleId,
                        source = source,
                        scanGeneration = generation,
                        expectedEpoch = presentationEpoch,
                        incomingPresentation = incoming,
                    ).grantId.toString()
                } else {
                    return null
                }
            } else {
                presentationGrants.issue(
                    ownerUserId = owner,
                    capsuleId = capsuleId,
                    source = source,
                    scanGeneration = generation,
                    expectedEpoch = presentationEpoch,
                    incomingPresentation = null,
                ).grantId.toString()
            }
            issuedGrantId = UUID.fromString(grantId)
            // The authority now owns the exact prepared handle.
            prepared = null
            return grantId
        } catch (cancelled: CancellationException) {
            issuedGrantId?.let(presentationGrants::revoke)
            throw cancelled
        } catch (_: Exception) {
            issuedGrantId?.let(presentationGrants::revoke)
            return null
        } catch (failure: Error) {
            issuedGrantId?.let(presentationGrants::revoke)
            throw failure
        } finally {
            // This covers every failure after preparation, including a
            // provider exception while the final owner is reread. Once the
            // authority accepts the binding, ownership is cleared above.
            runCatching { prepared?.close() }
        }
    }

    private suspend fun grantStillLive(grantId: String): Boolean {
        ScanTiming.watch("ключи")
        val identity = try {
            identityProvider()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            return false
        } finally {
            ScanTiming.unwatch()
        } ?: return false
        markTiming("ключи")
        val owner = runCatching { UserId.parseRest(identity.userId) }.getOrNull() ?: return false
        val uuid = runCatching { UUID.fromString(grantId) }.getOrNull() ?: return false
        return presentationGrants.resolve(uuid, owner) != null
    }

    /** Module-internal test view through the complete owner-bound authority. */
    internal fun liveGrantCapsuleId(grantId: String, ownerUserId: UserId): String? {
        val uuid = runCatching { UUID.fromString(grantId) }.getOrNull() ?: return null
        return presentationGrants.resolve(uuid, ownerUserId)?.capsuleId?.toString()
    }

    // ------------------------------------------------------------------
    // THE verification gate: no grant without it, ever.
    // ------------------------------------------------------------------

    /**
     * T186 M14d-scan: pending-plane crypto verification — full row
     * re-admission on live keys via the admitted-row bridge. False when
     * the plane is disabled, the row is unknown/foreign, or admission
     * fails. Cancellation propagates (never converted to a verdict).
     * The owner comes from the scan's own fresh identity snapshot per
     * call (never a stored string); same-user rotation is caught by the
     * key-bundle digest inside re-admission, and the factory
     * dual-checks the current account.
     */
    private suspend fun verifyPendingCapsule(capsuleId: UUID): Boolean {
        val port = pendingVerifyCapsule ?: return false
        val identity = try {
            identityProvider()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            null
        } ?: return false
        if (identity.userId.isBlank()) return false
        return try {
            port(identity.userId, capsuleId)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
    }

    private suspend fun verifyCapsuleCrypto(capsuleId: UUID): Boolean {
        val identity = identityProvider() ?: return false
        // M2-P03: outbox lookups are account-scoped; a capsule owned by
        // another local account can never be verified, decrypted, or granted.
        val row =
            database.outboxCapsuleDao()
                .getByCapsuleIdAndOwner(capsuleId.toString(), identity.userId)
                ?: return false
        val blobs = database.outboxBlobDao()
            .getAllByCapsuleIdAndOwner(capsuleId.toString(), identity.userId)
        val statementPath = row.publishStatementPath ?: return false
        val signaturePath = row.publishStatementSignaturePath ?: return false
        val envelopePath = row.envelopePath ?: return false

        return try {
            val statementBytes = File(statementPath).readBytes()
            val signatureBytes = File(signaturePath).readBytes()
            val envelopeBytes = File(envelopePath).readBytes()
            val ownUser = UserId(UUID.fromString(identity.userId))

            // FIX-REVIEW2-01: THE one strict routing parser decides before any
            // crypto runs. Malformed non-null identity material fails closed;
            // only genuinely NULL v3 columns resolve through the documented
            // legacy self-send fallback.
            val routing = when (val resolution = dev.hryshyn.remanence.identity.CapsuleRoutingPolicy.resolve(row)) {
                is dev.hryshyn.remanence.identity.CapsuleRoutingResolution.Resolved -> resolution
                is dev.hryshyn.remanence.identity.CapsuleRoutingResolution.Corrupt -> return false
            }

            val openedEnvelope = RecipientEnvelopeCryptor().open(
                recipientEncryptionPrivateKeyset = identity.encryptionPrivateHandle,
                context = dev.hryshyn.remanence.core.model.RecipientEnvelopeContextInput(
                    CapsuleId(capsuleId),
                    routing.senderUserId,
                    routing.recipientUserId,
                    routing.recipientKeyBundleId,
                ),
                ciphertext = envelopeBytes,
            )

            // FIX-REVIEW2-04: the verifier comes ONLY from the trusted
            // sender-key boundary - directory-proven for other senders, the
            // provably own export only for an exact self-account match. The
            // row-carried keyset is a transport/cache candidate and never a
            // trust decision; any lookup refusal fails closed.
            val senderVerifyingKeyset =
                when (
                    val lookup = trustedSenderKeys.senderVerifyingKeyset(
                        routing.senderUserId,
                        routing.senderKeyBundleId,
                    )
                ) {
                    is dev.hryshyn.remanence.identity.SenderKeyResolution.Trusted -> lookup.verifyingKeyset
                    is dev.hryshyn.remanence.identity.SenderKeyResolution.Untrusted,
                    is dev.hryshyn.remanence.identity.SenderKeyResolution.Unavailable,
                    -> return false
                }

            val gateInput = CapsuleAcceptanceInput(
                expectedCapsuleId = CapsuleId(capsuleId),
                authenticatedUserId = ownUser,
                senderVerifyingKeyset = senderVerifyingKeyset,
                expectedSenderKeyBundleId = routing.senderKeyBundleId,
                expectedSenderUserId = routing.senderUserId,
                expectedRecipientKeyBundleId = routing.recipientKeyBundleId,
                envelopePlaintextBytes = openedEnvelope,
                statementBytes = statementBytes,
                signature = signatureBytes,
                deliveredBlobs = blobs.map { blob ->
                    val file = File(blob.localCiphertextPath)
                    dev.hryshyn.remanence.core.crypto.DeliveredBlob(
                        blobId = BlobId(UUID.fromString(blob.blobId)),
                        ciphertextSize = file.length(),
                        ciphertextSha256 =
                            MessageDigest.getInstance("SHA-256").digest(file.readBytes()),
                    )
                },
            )
            CapsuleAcceptanceGate().verify(gateInput) is CapsuleAcceptanceResult.Accepted
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
    }

    private suspend fun persistVerifiedRecipientBaseline(capsuleId: String) {
        val front = captureSession.front ?: return
        try {
            RecipientBaselineCreator(persistence).createAfterVerifiedReceipt(
                capsuleId = capsuleId,
                front = ReceivedFrontCapture(front.profileId, front.serializedBytes),
            )
        } catch (_: dev.hryshyn.remanence.core.data.fingerprints.ImmutableBaselineException) {
            // The initial recipient baseline is immutable; later scans keep it.
        }
    }

    // ------------------------------------------------------------------
    // Minimal decrypted hints for the ambiguity chooser.
    // ------------------------------------------------------------------

    private suspend fun loadLegacyHint(candidateId: String): ScanChooserHint? = try {
        decryptHint(candidateId)
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (_: Exception) {
        null
    }

    private suspend fun decryptHint(candidateId: String): ScanChooserHint {
        val identity = identityProvider() ?: throw IllegalStateException("no identity")
        val capsuleUuid = UUID.fromString(candidateId)
        // M2-P03: account-scoped outbox reads; chooser hints never resolve
        // another local account's capsule.
        val row = database.outboxCapsuleDao()
            .getByCapsuleIdAndOwner(candidateId, identity.userId)
            ?: throw IllegalStateException("unknown capsule")
        val blobs = database.outboxBlobDao()
            .getAllByCapsuleIdAndOwner(candidateId, identity.userId)
        val recognitionBlob = blobs.first { it.kind == OutboxArtifactKind.RECOGNITION_MANIFEST.name }
        val manifestCiphertext = File(recognitionBlob.localCiphertextPath).readBytes()
        val envelopeCiphertext = File(requireNotNull(row.envelopePath)).readBytes()

        // FIX-REVIEW2-01: strict routing parse; corrupt material refuses to
        // decrypt a hint (the chooser row simply loses its decrypted hints and
        // selection still fails the full gate).
        val routing = when (val resolution = dev.hryshyn.remanence.identity.CapsuleRoutingPolicy.resolve(row)) {
            is dev.hryshyn.remanence.identity.CapsuleRoutingResolution.Resolved -> resolution
            is dev.hryshyn.remanence.identity.CapsuleRoutingResolution.Corrupt ->
                throw IllegalStateException("corrupt capsule routing: ${resolution.field}")
        }
        val opened = RecipientEnvelopeCryptor().open(
            identity.encryptionPrivateHandle,
            dev.hryshyn.remanence.core.model.RecipientEnvelopeContextInput(
                CapsuleId(capsuleUuid),
                routing.senderUserId,
                routing.recipientUserId,
                routing.recipientKeyBundleId,
            ),
            envelopeCiphertext,
        )
        val capsuleKeyset = CapsuleKeysetParser().parseExactAes256GcmTink(
            dev.hryshyn.remanence.protocol.v1.RecipientEnvelopePlaintext.parseFrom(opened)
                .capsuleAeadKeyset.toByteArray(),
        )

        val content = dev.hryshyn.remanence.core.crypto.RecognitionManifestCodec().decryptAndParse(
            capsuleKeyset,
            dev.hryshyn.remanence.core.crypto.RecognitionManifestCodec.RoutingContext(
                CapsuleId(capsuleUuid),
                deriveRecognitionBlobId(capsuleUuid),
                routing.senderUserId,
                routing.recipientUserId,
            ),
            manifestCiphertext,
        )
        return ScanChooserHint(
            candidateId = candidateId,
            senderHandleSnapshot = content.senderHandleSnapshot,
            createdAtEpochSeconds = content.createdAtEpochSeconds,
            placeLabel = content.placeLabel,
        )
    }

    /** Mirrors CapsulePublisher's deterministic recognition blob id. */
    private fun deriveRecognitionBlobId(capsuleId: UUID): BlobId {
        val base = CapsuleId(capsuleId).toProtoBytes().toByteArray()
        base[0] = RECOGNITION_BLOB_BYTE.toByte()
        return BlobId.fromProtoBytes(com.google.protobuf.ByteString.copyFrom(base))
    }

    override fun onCleared() {
        stopAutoScan()
        dropPrepared()
        setOpeningPostcard(null)
        cancelPendingWatcher()
        cancelIncomingSyncSchedule()
        unregisterSessionBoundary?.invoke()
        clearQueuedStill()
        clearDisplayStill()
        captureSession.consume()
        runCatching { (frontProcessor as? AutoCloseable)?.close() }
        super.onCleared()
    }

    private fun scheduleOwnerIncomingSync(
        generation: Int,
        onAccepted: ((UserId, IncomingSyncSchedulingOutcome, Long) -> Unit)? = null,
    ) {
        cancelIncomingSyncSchedule()
        val attempt = ++incomingSyncScheduleAttemptNonce
        val boundary = sessionBoundaryEpoch
        incomingSyncScheduleJob = viewModelScope.launch {
            var reporter: IncomingAcceptanceDiagnostics.Reporter? = null
            var ownerForDiagnostic: UserId? = null
            try {
                val identity = identityProvider() ?: return@launch
                if (generation != matchGeneration || !sessionBoundaryIsCurrent(boundary)) return@launch
                val owner = runCatching { UserId.parseRest(identity.userId) }.getOrNull()
                    ?: return@launch
                ownerForDiagnostic = owner
                if (!sessionBoundaryIsCurrent(boundary)) return@launch
                reporter = IncomingAcceptanceDiagnostics.schedulingReporter {
                    generation == matchGeneration &&
                        attempt == incomingSyncScheduleAttemptNonce &&
                        boundary == sessionBoundaryEpoch &&
                        sessionBoundaryIsCurrent(boundary)
                }
                val outcome = scheduleIncomingSync(owner)
                if (!scheduleCompletionIsCurrent(owner, generation, boundary, attempt)) return@launch
                reporter.report(outcome)
                markTiming(when (outcome) {
                    IncomingSyncSchedulingOutcome.Queued -> "синхр запущена"
                    is IncomingSyncSchedulingOutcome.AlreadyWaiting -> "синхр уже ${outcome.state.safeName}"
                    else -> "синхр ${outcome.safeStatus}"
                })
                if (outcome is IncomingSyncSchedulingOutcome.Queued ||
                    outcome is IncomingSyncSchedulingOutcome.AlreadyWaiting
                ) {
                    onAccepted?.invoke(owner, outcome, attempt)
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                val owner = ownerForDiagnostic
                if (owner != null &&
                    reporter != null &&
                    scheduleCompletionIsCurrent(owner, generation, boundary, attempt)
                ) {
                    reporter.report(IncomingSyncSchedulingOutcome.EnqueueFailed)
                }
            } finally {
                reporter?.close()
            }
        }
    }

    private suspend fun scheduleCompletionIsCurrent(
        owner: UserId,
        generation: Int,
        boundary: Long,
        attempt: Long,
    ): Boolean {
        if (generation != matchGeneration ||
            attempt != incomingSyncScheduleAttemptNonce ||
            boundary != sessionBoundaryEpoch ||
            !sessionBoundaryIsCurrent(boundary)
        ) return false
        val identity = try {
            identityProvider()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            return false
        } ?: return false
        return runCatching { UserId.parseRest(identity.userId) }.getOrNull() == owner
    }

    /**
     * Waits for one owner-scoped Room readiness emission, then re-runs the
     * ordinary matcher over the FRONT already held by this generation. The
     * observer is deliberately bounded and event-driven: it never polls a
     * worker or opens a presentation without the normal matcher/crypto/grant
     * path succeeding.
     */
    private fun watchIncomingIndexReadiness(owner: UserId, generation: Int, attempt: Long) {
        val observer = observeIncomingIndexReadiness ?: return
        incomingIndexReadinessJob?.cancel()
        incomingIndexReadinessAttempt = attempt
        val boundary = sessionBoundaryEpoch
        incomingIndexReadinessJob = viewModelScope.launch {
            val progressReporter = IncomingAcceptanceDiagnostics.workerReporter {
                generation == matchGeneration &&
                    attempt == incomingSyncScheduleAttemptNonce &&
                    incomingIndexReadinessAttempt == attempt &&
                    boundary == sessionBoundaryEpoch &&
                    sessionBoundaryIsCurrent(boundary) &&
                    captureSession.front != null
            }
            try {
                val becameReady = withTimeoutOrNull(INDEX_READINESS_TIMEOUT_MS) {
                    observer(owner).first {
                        if (!indexRematchIsCurrent(owner, generation, boundary, attempt)) {
                            return@first false
                        }
                        loadIndexReadiness(
                            ioDispatcher = ioDispatcher,
                            build = { buildCandidateIndex() },
                        )
                    }
                }
                if (becameReady == null &&
                    indexRematchIsCurrent(owner, generation, boundary, attempt)
                ) {
                    markTiming("индекс таймаут")
                    progressReporter.report("sync readiness timeout")
                }
                if (becameReady != null) markTiming("индекс готов")
                if (becameReady != null &&
                    indexRematchIsCurrent(owner, generation, boundary, attempt)
                ) {
                    evaluateMatch()
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // The user can explicitly retry again; no unsafe rematch is
                // attempted after an observer or index-read failure.
            } finally {
                progressReporter.close()
                if (incomingIndexReadinessJob === coroutineContext[Job] &&
                    incomingIndexReadinessAttempt == attempt
                ) {
                    incomingIndexReadinessJob = null
                    incomingIndexReadinessAttempt = null
                }
            }
        }
    }

    private suspend fun indexRematchIsCurrent(
        owner: UserId,
        generation: Int,
        boundary: Long,
        attempt: Long,
    ): Boolean {
        if (generation != matchGeneration ||
            attempt != incomingSyncScheduleAttemptNonce ||
            incomingIndexReadinessAttempt != attempt ||
            boundary != sessionBoundaryEpoch ||
            !sessionBoundaryIsCurrent(boundary) ||
            captureSession.front == null ||
            _matchState.value !is ScanMatchUiState.IndexUnavailable
        ) return false
        val identity = try {
            identityProvider()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            return false
        } ?: return false
        val currentOwner = runCatching { UserId.parseRest(identity.userId) }.getOrNull()
        return currentOwner == owner
    }

    private suspend fun shouldHoldForIncomingMaterial(
        owner: UserId,
        capsuleId: UUID,
        reason: IncomingPresentationPreparationRejection,
    ): Boolean {
        if (reason != IncomingPresentationPreparationRejection.CAPSULE_STATE_INVALID &&
            reason != IncomingPresentationPreparationRejection.MATERIAL_MISSING
        ) {
            return false
        }
        val row = try {
            database.incomingCapsuleDao().getByCapsuleIdAndOwner(
                capsuleId.toString(),
                owner.toRestString(),
            )
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            return false
        } ?: return false
        return dev.hryshyn.remanence.ui.capsule.isMaterialPendingEligible(
            capsule = row,
            ownerUserId = owner,
            capsuleId = CapsuleId(capsuleId),
        )
    }

    private fun rememberPendingIncoming(
        owner: UserId,
        capsuleId: UUID,
        generation: Int,
        originHint: CandidateOrigin?,
    ) {
        if (generation != matchGeneration) return
        pendingIncoming = PendingIncoming(
            owner = owner,
            capsuleId = capsuleId,
            origin = originHint ?: CandidateOrigin.SENDER_FALLBACK,
            generation = generation,
            sessionBoundaryEpoch = sessionBoundaryEpoch,
        )
    }

    fun refreshPendingConnectivity() {
        val current = _matchState.value as? ScanMatchUiState.MaterialPending ?: return
        if (!sessionBoundaryIsCurrent()) return
        // Connectivity callbacks may race grant delivery: never write a pending
        // state over a newer Accepted/rejected state.
        _matchState.compareAndSet(current, current.copy(connected = networkConnected()))
    }

    /** A recognized postcard that did not open yet: unanswered, or still downloading. */
    private fun publishHeldOpen(generation: Int, origin: CandidateOrigin?): Boolean {
        val held = unconfirmedOpen?.takeIf {
            it.generation == generation && it.sessionBoundaryEpoch == sessionBoundaryEpoch
        } ?: return publishPendingIfRecognized(generation, origin)
        pendingIncoming = null
        _matchState.value = ScanMatchUiState.OpenUnconfirmed(held.capsuleId.toString())
        return true
    }

    private fun publishPendingIfRecognized(
        generation: Int,
        origin: CandidateOrigin?,
    ): Boolean {
        val pending = pendingIncoming ?: return false
        if (pending.generation != generation ||
            pending.sessionBoundaryEpoch != sessionBoundaryEpoch ||
            !sessionBoundaryIsCurrent()
        ) return false
        if (origin != null && pending.origin != origin) {
            pendingIncoming = pending.copy(origin = origin)
        }
        val published = pendingIncoming ?: return false
        _matchState.value = ScanMatchUiState.MaterialPending(
            capsuleId = published.capsuleId.toString(),
            connected = networkConnected(),
        )
        scheduleOwnerIncomingSync(generation)
        watchPendingIncoming(published)
        return true
    }

    private fun watchPendingIncoming(pending: PendingIncoming) {
        if (pendingWatcherJob?.isActive == true && watchedPending == pending) return
        cancelPendingWatcher()
        watchedPending = pending
        val boundary = pending.sessionBoundaryEpoch
        pendingWatcherJob = viewModelScope.launch {
            database.incomingCapsuleDao().observeMaterialStateByCapsuleIdAndOwner(
                pending.capsuleId.toString(),
                pending.owner.toRestString(),
            ).collect { state ->
                if (pending.generation != matchGeneration ||
                    boundary != sessionBoundaryEpoch ||
                    !sessionBoundaryIsCurrent(boundary)
                ) return@collect
                if (_matchState.value !is ScanMatchUiState.MaterialPending) return@collect
                if (state != LocalMaterialState.MATERIAL_CACHED &&
                    state != LocalMaterialState.FINGERPRINT_ACCEPTED
                ) {
                    return@collect
                }
                val identity = try {
                    identityProvider()
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    return@collect
                } ?: return@collect
                val currentOwner = runCatching { UserId.parseRest(identity.userId) }.getOrNull()
                if (currentOwner != pending.owner || !sessionBoundaryIsCurrent(boundary)) return@collect
                val grantId = issueVerifiedGrant(
                    capsuleId = pending.capsuleId,
                    source = CapsulePresentationSource.INCOMING,
                    generation = pending.generation,
                    originHint = pending.origin,
                )
                if (grantId == null) {
                    // A lost answer must not leave the screen on "downloading".
                    if (pending.generation == matchGeneration && unconfirmedOpen != null &&
                        _matchState.value is ScanMatchUiState.MaterialPending
                    ) publishHeldOpen(pending.generation, pending.origin)
                    return@collect
                }
                applyResult(
                    result = ScanFlowResult.Granted(
                        capsuleId = pending.capsuleId,
                        origin = pending.origin,
                        grantId = grantId,
                        compositeScore = Double.NaN,
                    ),
                    candidateHints = emptyMap(),
                    presentationSources = mapOf(
                        pending.capsuleId to CapsulePresentationSource.INCOMING,
                    ),
                    generation = pending.generation,
                )
            }
        }
    }

    private fun cancelPendingWatcher() {
        pendingWatcherJob?.cancel()
        pendingWatcherJob = null
        watchedPending = null
    }

    private fun cancelIncomingSyncSchedule() {
        incomingSyncScheduleAttemptNonce += 1
        incomingSyncScheduleJob?.cancel()
        incomingSyncScheduleJob = null
        incomingIndexReadinessJob?.cancel()
        incomingIndexReadinessJob = null
        incomingIndexReadinessAttempt = null
    }

    private fun cancelMatchingJob() {
        matchingJob?.cancel()
    }

    /**
     * T118: the telemetry-only S1-S4 shadow launched BESIDE the v1 chain for
     * one delivery. It writes nothing v1-visible: no match state, no terminal,
     * no grant, no chooser, no recapture, no diagnostics phase. The shadow
     * outcome is bounded scalar telemetry, and its owned input copy is wiped
     * on run, reject, stale drop, cancellation, and teardown.
     */
    private fun startMatcherShadow(deliveryGenerationAtLaunch: Long, input: MatcherShadowInput?) {
        val shadow = matcherShadow
        if (shadow == null || input == null) {
            input?.wipe()
            return
        }
        matcherShadowJob?.cancel()
        val job = viewModelScope.launch(start = CoroutineStart.LAZY) {
            try {
                // Stale deliveries are dropped on the floor exactly like v1
                // results (FIX-STATE-10): no telemetry, no work, no residue.
                if (deliveryGenerationAtLaunch == deliveryGeneration) {
                    withContext(cpuDispatcher) {
                        val shadowContext = currentCoroutineContext()
                        shadow.runOwned(input) { shadowContext.ensureActive() }
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Throwable) {
                // Bounded: a shadow failure never surfaces into the scan flow.
            } finally {
                input.wipe()
            }
        }
        matcherShadowJob = job
        // If lifecycle cancellation wins before the coroutine body starts,
        // its finally block cannot run; completion owns the snapshot then.
        // Idempotent with the in-body wipe (MatcherShadowInput.wipe).
        job.invokeOnCompletion {
            input.wipe()
            if (matcherShadowJob === job) matcherShadowJob = null
        }
        job.start()
    }

    private fun cancelMatcherShadow() {
        matcherShadowJob?.cancel()
    }

    private fun sessionBoundaryIsCurrent(
        expected: Long = sessionBoundaryEpoch,
    ): Boolean = sessionBoundary?.currentEpoch()?.let { it == expected } ?: true

    private fun invalidateForAccountBoundary() {
        sessionBoundaryEpoch = sessionBoundary?.currentEpoch() ?: (sessionBoundaryEpoch + 1L)
        IncomingAcceptanceDiagnostics.reset()
        resetSession()
        begunEpoch = null
    }

    companion object {
        const val RECOGNITION_BLOB_BYTE = 0x01
        private const val INDEX_READINESS_TIMEOUT_MS = 30_000L

        /** An older index is read again: a postcard may have arrived meanwhile. */
        internal const val PREPARED_MAX_AGE_MILLIS = 60_000L
        private const val PREPARE_RETRY_MILLIS = 10_000L

        /** Names what a live frame matched; null when it proves nothing. */
        internal fun autoAnswer(result: VisualScanResult): String? = when (result) {
            is VisualScanResult.Accepted -> result.capsuleId.toString()
            is VisualScanResult.Ambiguous -> result.rows.map { it.first.toString() }.sorted().joinToString(" ")
            is VisualScanResult.RecaptureRequired -> null
        }
    }
}
