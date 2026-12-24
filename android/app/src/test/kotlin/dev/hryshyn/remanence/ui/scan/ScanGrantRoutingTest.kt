package dev.hryshyn.remanence.ui.scan

import android.content.Context
import androidx.lifecycle.viewModelScope
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.hryshyn.remanence.AppContainer
import dev.hryshyn.remanence.auth.SoftwareKekBoundary
import dev.hryshyn.remanence.capture.CaptureAttemptPhase
import dev.hryshyn.remanence.capture.CapturePermissionStep
import dev.hryshyn.remanence.capture.ProcessedStill
import dev.hryshyn.remanence.capture.StillProcessor
import dev.hryshyn.remanence.create.CapsulePublisher
import dev.hryshyn.remanence.create.CapsulePublishRequest
import dev.hryshyn.remanence.identity.DirectorySenderKeyStore
import dev.hryshyn.remanence.session.RootViewModel
import dev.hryshyn.remanence.session.SessionState
import dev.hryshyn.remanence.session.SessionStateResolver
import dev.hryshyn.remanence.ui.create.SenderIdentitySnapshot
import dev.hryshyn.remanence.ui.navigation.AppDestination
import dev.hryshyn.remanence.wiring.KekBoundSecretSealer
import dev.hryshyn.remanence.wiring.RemanenceViewModelFactory
import com.google.crypto.tink.TinkProtoKeysetFormat
import java.io.File
import dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.yield
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import dev.hryshyn.remanence.core.crypto.AccountIdentityGenerator
import dev.hryshyn.remanence.core.crypto.SenderRetryKeysetWrapper
import dev.hryshyn.remanence.core.data.db.FingerprintOrigin
import dev.hryshyn.remanence.core.data.db.RemanenceLocalDatabase
import dev.hryshyn.remanence.core.data.fingerprints.EncryptedFingerprintStore
import dev.hryshyn.remanence.core.data.outbox.CapsuleOutboxStager
import dev.hryshyn.remanence.core.model.CapsuleId
import dev.hryshyn.remanence.core.model.KeyBundleId
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.core.recognition.RecognitionProfile
import dev.hryshyn.remanence.core.recognition.ScanGrantManager
import dev.hryshyn.remanence.scan.ScanSessionState
import dev.hryshyn.remanence.core.data.storage.SenderRetryMaterialStore
import dev.hryshyn.remanence.core.recognition.CandidateOrigin
import dev.hryshyn.remanence.identity.TrustedSenderKeyStore
import dev.hryshyn.remanence.identity.SenderKeyResolution
import dev.hryshyn.remanence.ui.capsule.PresentationGrantAuthority

/**
 * Physical-device regression for the verified-grant handoff: a REAL verified
 * scan (real publisher, real outbox, real identity, real acceptance gate)
 * must publish a terminal [ScanTerminalState.Granted] whose `grantId` is THE
 * exact UUID string issued into THE authoritative shared [ScanGrantManager] -
 * not an object rendering - so `RootViewModel.openCapsuleWithGrant` parses it,
 * resolves it through the SAME manager instance, and reaches
 * [AppDestination.Capsule]. Previously the data-class `toString()` leaked into
 * navigation and the root silently refused, stranding the flow on
 * "Verified. Opening the capsule...".
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ScanGrantRoutingTest {

    private val testDispatcher = UnconfinedTestDispatcher()

    private lateinit var context: Context
    private lateinit var database: RemanenceLocalDatabase
    private lateinit var filesRoot: File
    private lateinit var roots: AccountScopedFileRoots
    private lateinit var outboxDir: File

    private val identity = AccountIdentityGenerator().generate()
    private val capsuleUuid = UUID.fromString("5f111111-2222-4333-8444-555555555555")
    private val userUuid = UUID.fromString("5f222222-3333-4444-8555-666666666666")
    private val bundleUuid = UUID.fromString("5f333333-4444-4555-8666-777777777777")
    private val testKekBoundary = SoftwareKekBoundary()
    private val testAlias = "test-sender-retry-${java.util.UUID.randomUUID()}"
    private lateinit var testWrapper: SenderRetryKeysetWrapper

    private var now = 1_000L

    @Before
    fun setUp() {
        testKekBoundary.createAes256GcmKey(testAlias)
        testWrapper = SenderRetryKeysetWrapper(testKekBoundary)
        Dispatchers.setMain(testDispatcher)
        context = ApplicationProvider.getApplicationContext()
        database = Room.inMemoryDatabaseBuilder(context, RemanenceLocalDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        filesRoot = File(context.filesDir, "grant-routing-artifacts").apply { mkdirs() }
        roots = AccountScopedFileRoots(filesRoot)
        outboxDir = File(filesRoot, "outbox").apply { mkdirs() }
        now = 1_000L
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
        if (::database.isInitialized) database.close()
        filesRoot.deleteRecursively()
    }

    private class NoopResolver : SessionStateResolver {
        override suspend fun bootstrap(): SessionState =
            SessionState.Active("5f222222-3333-4444-8555-666666666666", "mykola", true, true)

        override suspend fun logout(): SessionState = SessionState.SignedOut
    }

    private class PausingTrustedSenderKeyStore(
        private val delegate: TrustedSenderKeyStore,
        private val entered: CompletableDeferred<Unit>,
        private val release: CompletableDeferred<Unit>,
        val finished: CompletableDeferred<Unit>,
    ) : TrustedSenderKeyStore {
        override suspend fun senderVerifyingKeyset(
            senderUserId: UserId,
            senderKeyBundleId: KeyBundleId,
        ): SenderKeyResolution {
            entered.complete(Unit)
            return try {
                release.await()
                delegate.senderVerifyingKeyset(senderUserId, senderKeyBundleId)
            } finally {
                finished.complete(Unit)
            }
        }
    }

    private class CountingTrustedSenderKeyStore(
        private val delegate: TrustedSenderKeyStore,
    ) : TrustedSenderKeyStore {
        var calls: Int = 0

        override suspend fun senderVerifyingKeyset(
            senderUserId: UserId,
            senderKeyBundleId: KeyBundleId,
        ): SenderKeyResolution {
            calls++
            return delegate.senderVerifyingKeyset(senderUserId, senderKeyBundleId)
        }
    }

    /**
     * Accepts the seeded FRONT fingerprint. Each delivery transfers a fresh
     * copy: the scan flow takes ownership of accepted bytes and zeroizes
     * them on reset/consume, so a shared buffer could never serve two scans.
     */
    private class FixedProcessor(
        private val serializedBytes: ByteArray,
    ) : StillProcessor {
        private val profile = RecognitionProfile.postcardSiftRootSiftV1()
        var lastDelivered: ByteArray? = null

        override fun process(jpegBytes: ByteArray): ProcessedStill {
            val delivered = serializedBytes.copyOf()
            lastDelivered = delivered
            return ProcessedStill.Accepted(profile.profileId, delivered)
        }
    }

    private fun store() = EncryptedFingerprintStore(
        roots,
        KekBoundSecretSealer(
            SoftwareKekBoundary(),
            KekBoundSecretSealer.FINGERPRINT_SEALING_ALIAS,
        ),
        database.recognitionFingerprintDao(),
        ownerUserIdProvider = { userUuid.toString() },
    )

    private fun syntheticFingerprint(seed: Int): ByteArray {
        val profile = RecognitionProfile.postcardSiftRootSiftV1()
        val keypoints = List(64) {
            dev.hryshyn.remanence.core.model.SiftRootSiftKeypoint(
                xMicro = Math.rint((it % 8) / 8.0 * dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.MICRO_UNITS).toInt(),
                yMicro = Math.rint((it / 8) / 8.0 * dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.MICRO_UNITS).toInt(),
                scaleMicro = dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.MICRO_UNITS,
                angleCentiDegrees = 0,
                responseQuantized = it,
                octave = 0,
            )
        }
        val fp = dev.hryshyn.remanence.core.model.SiftRootSiftFingerprint(
            profileId = profile.profileId,
            canonicalWidthPx = profile.capture.canonicalLongEdgePx,
            canonicalHeightPx = 1000,
            coarseHash64 = seed.toLong(),
            keypoints = keypoints,
            quantizedSiftDescriptors = List(64) { i ->
                ByteArray(dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.DESCRIPTOR_BYTES) {
                    ((it * 7 + i * 13 + seed * 29).coerceIn(1, 255)).toByte()
                }
            },
        )
        return try {
            dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.serialize(fp)
        } finally {
            fp.wipe()
        }
    }

    /** Publishes one real self-send capsule whose fingerprints match the scan. */
    private suspend fun stagePublishedCapsule() {
        val front = syntheticFingerprint(11)
        store().persist(
            capsuleUuid.toString(), FingerprintOrigin.SENDER,
            RecognitionProfile.postcardSiftRootSiftV1().profileId, front,
        )
        val retryStore = SenderRetryMaterialStore(roots)
        CapsuleOutboxStager(database, roots, retryStore).stage(
            CapsulePublisher(testWrapper, testAlias).publish(
                CapsulePublishRequest(
                    capsuleId = CapsuleId(capsuleUuid),
                    senderUserId = UserId(userUuid),
                    recipientUserId = UserId(userUuid),
                    senderKeyBundleId = KeyBundleId(bundleUuid),
                    recipientKeyBundleId = KeyBundleId(bundleUuid),
                    ownerUserId = userUuid.toString(),
                    senderHandleSnapshot = "mykola",
                    createdAtEpochSeconds = 1_700_000_000L,
                    photoJpegs = (0 until 3).map { "grant-routing-photo-$it".toByteArray() },
                    photoWidthsPx = listOf(800, 800, 800),
                    photoHeightsPx = listOf(600, 600, 600),
                    noteUtf8 = null,
                    frontFingerprintBytes = front,
                    signingKeyset = identity.signingPrivateHandle,
                    recipientEncryptionPublicKeyset =
                        TinkProtoKeysetFormat.parseKeysetWithoutSecret(identity.encryptionPublicKeyset),
                ),
            ),
        )
    }

    private suspend fun seedRecipientBaseline(capsuleId: UUID) {
        store().persist(
            capsuleId.toString(), FingerprintOrigin.RECIPIENT,
            RecognitionProfile.postcardSiftRootSiftV1().profileId,
            syntheticFingerprint(11),
        )
        store().setPreferredOrigin(capsuleId.toString(), FingerprintOrigin.RECIPIENT)
    }

    /**
     * A second self-send with the same FRONT. A recipient baseline alone is not
     * a capsule: the scan index admits it only with a storage row of its own.
     */
    private suspend fun stageDuplicateOf(original: UUID, duplicate: UUID) {
        val row = database.outboxCapsuleDao().getByCapsuleIdAndOwner(
            original.toString(),
            userUuid.toString(),
        ) ?: error("staged outbox row is missing")
        database.outboxCapsuleDao().insertOrAbort(
            userUuid.toString(),
            row.copy(capsuleId = duplicate.toString(), idempotencyKey = UUID.randomUUID().toString()),
        )
        seedRecipientBaseline(duplicate)
    }

    /**
     * Retargets the staged self-send outbox row at a FOREIGN recipient so the
     * dual-plane rejection below exercises the ordinary non-self ambiguity
     * rule. Both IDs stay valid typed UUIDs, so routing parses cleanly as
     * sender == owner != recipient instead of failing closed as corrupt.
     */
    private suspend fun retargetOutboxRecipientToForeign() {
        val row = database.outboxCapsuleDao().getByCapsuleIdAndOwner(
            capsuleUuid.toString(),
            userUuid.toString(),
        ) ?: error("staged outbox row is missing")
        database.openHelper.writableDatabase.execSQL(
            "DELETE FROM outbox_capsule WHERE capsule_id = ? AND owner_user_id = ?",
            arrayOf(row.capsuleId, userUuid.toString()),
        )
        database.outboxCapsuleDao().insertOrAbort(
            userUuid.toString(),
            row.copy(
                recipientUserId = "6f111111-2222-4333-8444-555555555555",
                recipientKeyBundleId = "6f333333-4444-4555-8666-777777777777",
            ),
        )
    }

    /**
     * Production-shaped ScanViewModel: same construction surface as
     * PostmarkViewModelFactory, with fakes only at the camera/still seam and
     * THE given manager injected exactly once.
     */
    private fun scanViewModel(
        grantsManager: ScanGrantManager,
        presentationGrants: PresentationGrantAuthority = PresentationGrantAuthority(grantsManager),
        trustedSenderKeys: TrustedSenderKeyStore = DirectorySenderKeyStore(
            directoryFetch = { error("self-send must resolve through the own account") },
            ownAccount = {
                DirectorySenderKeyStore.OwnAccount(
                    userId = UserId(userUuid),
                    activeKeyBundleId = KeyBundleId(bundleUuid),
                    publicSigningExportB64Url = com.google.crypto.tink.subtle.Base64.urlSafeEncode(
                        identity.signingPublicKeyset,
                    ),
                )
            },
        ),
        candidateIndexProvider: suspend (UserId) -> ScanCandidateIndex = { ScanCandidateIndex.EMPTY },
        identityProvider: suspend () -> SenderIdentitySnapshot = { identitySnapshot() },
        pendingVerifyCapsule: (suspend (String, UUID) -> Boolean)? = null,
        frontProcessor: StillProcessor = FixedProcessor(syntheticFingerprint(11)),
        persistence: dev.hryshyn.remanence.core.data.fingerprints.SealedFingerprintPersistence = store(),
        matcher: dev.hryshyn.remanence.core.recognition.SiftRootSiftMatcherPort = deterministicMatcher(),
    ): ScanViewModel =
        ScanViewModel(
            persistence = persistence,
            database = database,
            profile = RecognitionProfile.postcardSiftRootSiftV1(),
            identityProvider = identityProvider,
            trustedSenderKeys = trustedSenderKeys,
            presentationGrants = presentationGrants,
            candidateIndexProvider = candidateIndexProvider,
            incomingPresentationPreparation = null,
            frontProcessor = frontProcessor,
            matcher = matcher,
            cpuDispatcher = testDispatcher,
            ioDispatcher = testDispatcher,
            pendingVerifyCapsule = pendingVerifyCapsule,
        )

    /** Routing tests exercise grant/crypto boundaries, not native OpenCV. */
    private fun deterministicMatcher() = dev.hryshyn.remanence.core.recognition.SiftRootSiftMatcherPort {
            query, reference ->
        val queryUsable = query.quantizedSiftDescriptors.count { row -> row.any { it.toInt() != 0 } }
        val referenceUsable = reference.quantizedSiftDescriptors.count { row -> row.any { it.toInt() != 0 } }
        val count = if (query.coarseHash64 == reference.coarseHash64) minOf(queryUsable, referenceUsable) else 0
        val pairs = (0 until count).map { index ->
            dev.hryshyn.remanence.core.recognition.SiftRootSiftMatchPair(index, index, 0.1)
        }
        dev.hryshyn.remanence.core.recognition.SiftRootSiftMatchResult(
            matches = pairs,
            inlierMatchIndices = pairs.indices.toList(),
            homographyRowMajor = if (count >= 6) doubleArrayOf(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0) else null,
            diagnostics = dev.hryshyn.remanence.core.recognition.SiftRootSiftMatchDiagnostics(
                rawQueryRows = query.quantizedSiftDescriptors.size,
                rawReferenceRows = reference.quantizedSiftDescriptors.size,
                usableQueryRows = queryUsable,
                usableReferenceRows = referenceUsable,
                forwardRatioMatches = count,
                reverseRatioMatches = count,
                reciprocalMatches = count,
                uniqueMatches = count,
                geometryAttempted = count >= 6,
                geometryFound = count >= 6,
                geometryAccepted = count >= 6,
                inliers = count,
                inlierRatio = if (count == 0) 0.0 else 1.0,
                medianInlierReprojectionErrorPx = if (count == 0) -1.0 else 1.0,
                referenceConvexHullCoverage = if (count == 0) -1.0 else 1.0,
                supportAreaPx2 = if (count == 0) 0.0 else 400.0,
                supportEdgeRatio = if (count == 0) 0.0 else 1.0,
                failure = if (count >= 6) dev.hryshyn.remanence.core.recognition.SiftRootSiftMatchFailure.NONE
                else if (count == 0) dev.hryshyn.remanence.core.recognition.SiftRootSiftMatchFailure.NO_RATIO_MATCHES
                else dev.hryshyn.remanence.core.recognition.SiftRootSiftMatchFailure.INSUFFICIENT_UNIQUE_PAIRS,
            ),
        )
    }

    /** Drives THE authoritative capture controller exactly as the surface does. */
    private fun readyCameras(vm: ScanViewModel) {
        val controller = vm.frontAttempt
        if (controller.permission != CapturePermissionStep.Granted) {
            controller.onPermissionResult(granted = true, canAskAgain = false)
        }
        assertEquals(CaptureAttemptPhase.Binding, controller.phase)
        controller.onPreviewBound()
        assertEquals(CapturePermissionStep.Granted, controller.permission)
    }

    private fun captureMatchingPair(vm: ScanViewModel) {
        readyCameras(vm)
        assertTrue(vm.beginFrontCapture())
        vm.deliverFrontJpeg("jpeg-front".toByteArray())
    }

    private fun ownTrustedSenderKeys(): TrustedSenderKeyStore = DirectorySenderKeyStore(
        directoryFetch = { error("self-send must resolve through the own account") },
        ownAccount = {
            DirectorySenderKeyStore.OwnAccount(
                userId = UserId(userUuid),
                activeKeyBundleId = KeyBundleId(bundleUuid),
                publicSigningExportB64Url = com.google.crypto.tink.subtle.Base64.urlSafeEncode(
                    identity.signingPublicKeyset,
                ),
            )
        },
    )

    private fun identitySnapshot(
        userId: UUID = userUuid,
        activeKeyBundleId: UUID = bundleUuid,
    ): SenderIdentitySnapshot = SenderIdentitySnapshot(
        userId = userId.toString(),
        handle = "mykola",
        activeKeyBundleId = activeKeyBundleId.toString(),
        encryptionPrivateHandle = identity.encryptionPrivateHandle,
        signingPrivateHandle = identity.signingPrivateHandle,
    )

    @Test
    fun incomingRepeatBaselineRetainsIncomingPresentationBinding() {
        val capsule = UUID.fromString("5fb11111-2222-4333-8444-555555555555")

        // A recipient-preferred Room baseline is only recognition provenance;
        // an exact incoming membership fact keeps the repeat on INCOMING.
        assertEquals(
            dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.INCOMING,
            resolvePresentationSources(
                candidateIds = listOf(capsule),
                incomingSources = mapOf(
                    capsule to dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.INCOMING,
                ),
                roomSources = emptyMap(),
            )[capsule],
        )
        assertNull(
            resolvePresentationSources(
                candidateIds = listOf(capsule),
                incomingSources = mapOf(
                    capsule to dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.INCOMING,
                ),
                roomSources = mapOf(
                    capsule to dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.OUTBOX,
                ),
            )[capsule],
        )
        assertNull(
            "dual membership is ambiguous even when labels match",
            resolvePresentationSources(
                candidateIds = listOf(capsule),
                incomingSources = mapOf(
                    capsule to dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.INCOMING,
                ),
                roomSources = mapOf(
                    capsule to dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.INCOMING,
                ),
            )[capsule],
        )
        assertTrue(
            "missing membership must not get an inferred source",
            resolvePresentationSources(
                candidateIds = listOf(capsule),
                incomingSources = emptyMap(),
                roomSources = emptyMap(),
            ).isEmpty(),
        )
    }

    @Test
    fun verifiedTerminalGrantCarriesTheActiveManagerGrantAndNavigatesToCapsule() = runBlocking {
        // THE single manager instance both production VMs receive.
        val grantsManager = ScanGrantManager({ now })
        val presentationGrants = PresentationGrantAuthority(grantsManager)
        val processor = FixedProcessor(syntheticFingerprint(11))
        val scanVm = scanViewModel(
            grantsManager,
            presentationGrants = presentationGrants,
            frontProcessor = processor,
        )
        val rootVm = RootViewModel(
            NoopResolver(),
            presentationGrants = presentationGrants,
        )

        try {
            stagePublishedCapsule()
            readyCameras(scanVm)
            assertTrue(scanVm.beginFrontCapture())
            scanVm.deliverFrontJpeg("jpeg-front".toByteArray())

            // Matching hops through the real index/DAO executors; await THE
            // verified terminal outcome instead of racing it.
            val granted = withTimeout(10_000) {
                scanVm.terminal
                    .filterIsInstance<ScanTerminalState.Granted>()
                    .first()
            }
            assertEquals(capsuleUuid.toString(), granted.capsuleId)

            // THE defect regression: the terminal value must BE the manager's
            // active grant id - parseable and resolving to the scanned capsule.
            val parsed = runCatching { UUID.fromString(granted.grantId) }.getOrNull()
            assertNotNull("terminal grant id must parse as a UUID", parsed)
            assertEquals(capsuleUuid, grantsManager.resolveCapsuleId(parsed!!))
            withTimeout(10_000) {
                while (scanVm.captureSession.front != null) yield()
            }
            assertNull("accepted scan must consume its in-memory query", scanVm.captureSession.front)
            assertTrue(
                "accepted scan must zeroize the processor delivery",
                processor.lastDelivered!!.all { it == 0.toByte() },
            )

            // The production navigation effect runs with EXACTLY this value.
            assertTrue(
                rootVm.openCapsuleWithGrant(granted.grantId) {
                    scanVm.resetSession()
                },
            )
            assertEquals(AppDestination.Capsule(granted.grantId), rootVm.destination.value)
            assertEquals(capsuleUuid.toString(), rootVm.capsuleIdFor(granted.grantId))

            // Fail-closed navigation is unchanged: after close, the same exact
            // string can never reopen anything.
            rootVm.closeCapsule()
            assertEquals(ScanSessionState.AWAITING_FRONT, scanVm.captureSession.state)
            assertEquals(ScanTerminalState.Idle, scanVm.terminal.value)
            rootVm.openCapsuleWithGrant(granted.grantId)
            assertEquals(AppDestination.Home, rootVm.destination.value)
        } finally {
            scanVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
            rootVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
        }
    }

    @Test
    fun selfSendRepeatUsesOutboxBindingAfterRecipientBaselineIsPersisted() = runBlocking {
        val grantsManager = ScanGrantManager({ now })
        val presentationGrants = PresentationGrantAuthority(grantsManager)
        val scanVm = scanViewModel(grantsManager, presentationGrants = presentationGrants)

        try {
            stagePublishedCapsule()
            captureMatchingPair(scanVm)
            val first = withTimeout(10_000) {
                scanVm.terminal
                    .filterIsInstance<ScanTerminalState.Granted>()
                    .first()
            }
            assertEquals(capsuleUuid.toString(), first.capsuleId)

            // The first verified scan stores the recipient-preferred
            // baseline. The second scan must prove OUTBOX storage from its
            // capsule row; recognition preference is not a source binding.
            scanVm.resetSession()
            captureMatchingPair(scanVm)
            val second = withTimeout(10_000) {
                scanVm.terminal
                    .filterIsInstance<ScanTerminalState.Granted>()
                    .first()
            }
            assertEquals(capsuleUuid.toString(), second.capsuleId)
            assertEquals(
                dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.OUTBOX,
                presentationGrants.activeForTests()?.source,
            )
        } finally {
            val job = scanVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]
            job?.cancel()
            job?.join()
        }
    }

    /**
     * T186 M14d-scan: a PENDING candidate (staged admitted-row FRONT)
     * flows through the REAL engine + verifier + grant arms — terminal
     * Granted bound to the PENDING source, never INCOMING/OUTBOX.
     */
    @Test
    fun pendingCandidateVerifiesAndGrantsWithPendingSource() = runBlocking {
        val grantsManager = ScanGrantManager({ now })
        val presentationGrants = PresentationGrantAuthority(grantsManager)
        var verified = 0
        val scanVm = scanViewModel(
            grantsManager,
            presentationGrants = presentationGrants,
            candidateIndexProvider = {
                ScanCandidateIndex(
                    candidates = listOf(
                        dev.hryshyn.remanence.core.recognition.IndexedCandidate(
                            capsuleId = capsuleUuid,
                            front = dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.parse(
                                syntheticFingerprint(11),
                            ),
                            recipientPreferred = false,
                        ),
                    ),
                    presentationSources = mapOf(
                        capsuleUuid to dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.PENDING,
                    ),
                )
            },
            pendingVerifyCapsule = { userId, id ->
                verified += 1
                assertEquals(userUuid.toString(), userId)
                assertEquals(capsuleUuid, id)
                true
            },
        )

        try {
            captureMatchingPair(scanVm)
            val granted = withTimeout(10_000) {
                scanVm.terminal
                    .filterIsInstance<ScanTerminalState.Granted>()
                    .first()
            }
            assertEquals(capsuleUuid.toString(), granted.capsuleId)
            assertEquals(
                dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.PENDING,
                presentationGrants.activeForTests()?.source,
            )
            assertTrue("the pending grant re-admits before issue", verified >= 1)
        } finally {
            val job = scanVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]
            job?.cancel()
            job?.join()
        }
    }

    /**
     * T186 M14d-scan: a PENDING candidate that fails re-admission
     * issues no grant and leaves the terminal idle — selection and
     * matching alone never mint state.
     */
    @Test
    fun pendingCandidateDeniedWithoutVerificationIssuesNoGrant() = runBlocking {
        val grantsManager = ScanGrantManager({ now })
        val presentationGrants = PresentationGrantAuthority(grantsManager)
        val scanVm = scanViewModel(
            grantsManager,
            presentationGrants = presentationGrants,
            candidateIndexProvider = {
                ScanCandidateIndex(
                    candidates = listOf(
                        dev.hryshyn.remanence.core.recognition.IndexedCandidate(
                            capsuleId = capsuleUuid,
                            front = dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.parse(
                                syntheticFingerprint(11),
                            ),
                            recipientPreferred = false,
                        ),
                    ),
                    presentationSources = mapOf(
                        capsuleUuid to dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.PENDING,
                    ),
                )
            },
            pendingVerifyCapsule = { _, _ -> false },
        )

        try {
            captureMatchingPair(scanVm)
            withTimeout(10_000) { scanVm.matchState.first { it !is ScanMatchUiState.Matching } }
            assertNull("denied pending verification must issue no grant", presentationGrants.activeForTests())
            assertEquals(ScanTerminalState.Idle, scanVm.terminal.value)
        } finally {
            val job = scanVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]
            job?.cancel()
            job?.join()
        }
    }

    @Test
    fun outboxMembershipWithoutRoomRecognitionCandidateRejectsIncomingBinding() = runBlocking {
        val grantsManager = ScanGrantManager({ now })
        val presentationGrants = PresentationGrantAuthority(grantsManager)
        val scanVm = scanViewModel(
            grantsManager,
            presentationGrants = presentationGrants,
            candidateIndexProvider = {
                ScanCandidateIndex(
                    candidates = listOf(
                        dev.hryshyn.remanence.core.recognition.IndexedCandidate(
                            capsuleId = capsuleUuid,
                            front = dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.parse(
                                syntheticFingerprint(11),
                            ),
                            recipientPreferred = false,
                        ),
                    ),
                    presentationSources = mapOf(
                        capsuleUuid to dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.INCOMING,
                    ),
                )
            },
        )

        try {
            // Keep the real owner-scoped OUTBOX row, but remove the Room
            // recognition row. The incoming candidate below must therefore
            // be rejected as a dual storage membership, not rebound to
            // INCOMING merely because it is the only valid recognition row.
            // The row is retargeted to a FOREIGN recipient so this pins the
            // ordinary (non-self) ambiguity rule: a self-routed dual now
            // resolves to INCOMING (see SelfSendDualPlaneTest) and must not
            // be covered by this rejection.
            stagePublishedCapsule()
            assertEquals(
                1,
                database.recognitionFingerprintDao().deleteByCapsuleIdAndOwner(
                    capsuleUuid.toString(),
                    userUuid.toString(),
                ),
            )
            retargetOutboxRecipientToForeign()
            assertNotNull(
                database.outboxCapsuleDao().getByCapsuleIdAndOwner(
                    capsuleUuid.toString(),
                    userUuid.toString(),
                ),
            )

            val merged = scanVm.buildCandidateIndexForTests()
            assertTrue(merged.candidates.any { it.capsuleId == capsuleUuid })
            assertTrue(
                "an OUTBOX row without a valid Room candidate must not bind an incoming candidate",
                merged.presentationSources.isEmpty(),
            )

            captureMatchingPair(scanVm)
            withTimeout(10_000) { scanVm.matchState.first { it !is ScanMatchUiState.Matching } }
            assertNull("ambiguous storage membership must issue no grant", presentationGrants.activeForTests())
            assertEquals(ScanTerminalState.Idle, scanVm.terminal.value)
        } finally {
            val job = scanVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]
            job?.cancel()
            job?.join()
        }
    }

    @Test
    fun resetDuringAutomaticVerificationCannotLeaveAHiddenGrant() = runBlocking {
        stagePublishedCapsule()
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val verifier = PausingTrustedSenderKeyStore(
            delegate = ownTrustedSenderKeys(),
            entered = entered,
            release = release,
            finished = CompletableDeferred(),
        )
        val issuedGrantId = UUID.fromString("5f555555-6666-4777-8888-999999999999")
        val grantsManager = ScanGrantManager({ now }, idGenerator = { issuedGrantId })
        val scanVm = scanViewModel(grantsManager, trustedSenderKeys = verifier)

        try {
            captureMatchingPair(scanVm)
            withTimeout(10_000) { entered.await() }

            scanVm.resetSession()
            release.complete(Unit)
            withTimeout(10_000) { verifier.finished.await() }

            assertEquals(ScanMatchUiState.AwaitingCapture, scanVm.matchState.value)
            assertEquals(ScanTerminalState.Idle, scanVm.terminal.value)
            assertNull(grantsManager.resolveCapsuleId(issuedGrantId))
        } finally {
            scanVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
        }
    }

    @Test
    fun capsuleSentToSomeoneElseIsNotAScanCandidate() = runBlocking {
        val grantsManager = ScanGrantManager({ now })
        val presentationGrants = PresentationGrantAuthority(grantsManager)
        val scanVm = scanViewModel(grantsManager, presentationGrants = presentationGrants)

        try {
            stagePublishedCapsule()
            retargetOutboxRecipientToForeign()

            val merged = scanVm.buildCandidateIndexForTests()
            assertTrue("the recipient opens it, not the sender", merged.candidates.none { it.capsuleId == capsuleUuid })

            captureMatchingPair(scanVm)
            val settled = withTimeout(10_000) { scanVm.matchState.first { it !is ScanMatchUiState.Matching } }
            assertTrue(settled !is ScanMatchUiState.Chooser)
            assertNull(presentationGrants.activeForTests())
            assertEquals(ScanTerminalState.Idle, scanVm.terminal.value)
        } finally {
            val job = scanVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]
            job?.cancel()
            job?.join()
        }
    }

    @Test
    fun verifiedSenderHintSurvivesTheRecipientsOwnBaseline() = runBlocking {
        val scanVm = scanViewModel(
            ScanGrantManager({ now }),
            candidateIndexProvider = {
                ScanCandidateIndex(
                    candidates = listOf(
                        dev.hryshyn.remanence.core.recognition.IndexedCandidate(
                            capsuleId = capsuleUuid,
                            front = dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.parse(
                                syntheticFingerprint(11),
                            ),
                            recipientPreferred = false,
                        ),
                    ),
                    chooserHints = mapOf(
                        capsuleUuid.toString() to ScanChooserHint(
                            candidateId = capsuleUuid.toString(),
                            senderHandleSnapshot = "mykola",
                            createdAtEpochSeconds = 1_700_000_000L,
                            placeLabel = null,
                            trustedSenderHandle = "mykola",
                        ),
                    ),
                    presentationSources = mapOf(
                        capsuleUuid to dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.INCOMING,
                    ),
                )
            },
        )

        try {
            // A first open stores the recipient's own FRONT, which then wins
            // recognition; the chooser still shows who verifiably sent it.
            seedRecipientBaseline(capsuleUuid)
            val merged = scanVm.buildCandidateIndexForTests()
            assertTrue(merged.candidates.any { it.capsuleId == capsuleUuid && it.recipientPreferred })
            assertEquals("mykola", merged.chooserHints[capsuleUuid.toString()]?.trustedSenderHandle)
        } finally {
            val job = scanVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]
            job?.cancel()
            job?.join()
        }
    }

    @Test
    fun resetDuringIncomingCandidateProviderCannotPublishStaleChooserHints() = runBlocking {
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val finished = CompletableDeferred<Unit>()
        val front = dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.parse(
            syntheticFingerprint(11),
        )
        val duplicateCapsule = UUID.fromString("5f777777-8888-4999-aaaa-bbbbbbbbbbbb")
        val index = ScanCandidateIndex(
            candidates = listOf(
                dev.hryshyn.remanence.core.recognition.IndexedCandidate(
                    capsuleId = capsuleUuid,
                    front = front,
                    recipientPreferred = true,
                ),
                dev.hryshyn.remanence.core.recognition.IndexedCandidate(
                    capsuleId = duplicateCapsule,
                    front = front,
                    recipientPreferred = true,
                ),
            ),
            chooserHints = mapOf(
                capsuleUuid.toString() to ScanChooserHint(
                    candidateId = capsuleUuid.toString(),
                    senderHandleSnapshot = "stale-hint",
                    createdAtEpochSeconds = 1_700_000_000L,
                    placeLabel = "stale-place",
                ),
            ),
        )
        val issuedGrantId = UUID.fromString("5f888888-9999-4aaa-bbbb-cccccccccccc")
        val grantsManager = ScanGrantManager({ now }, idGenerator = { issuedGrantId })
        val scanVm = scanViewModel(
            grantsManager,
            candidateIndexProvider = {
                entered.complete(Unit)
                try {
                    release.await()
                    index
                } finally {
                    finished.complete(Unit)
                }
            },
        )

        try {
            captureMatchingPair(scanVm)
            withTimeout(10_000) { entered.await() }

            scanVm.resetSession()
            release.complete(Unit)
            withTimeout(10_000) { finished.await() }

            assertEquals(ScanMatchUiState.AwaitingCapture, scanVm.matchState.value)
            assertEquals(ScanTerminalState.Idle, scanVm.terminal.value)
            assertNull(grantsManager.resolveCapsuleId(issuedGrantId))
        } finally {
            scanVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
        }
    }

    @Test
    fun accountSwitchWhileIncomingProviderIsSuspendedDiscardsRoomCandidates() = runBlocking {
        stagePublishedCapsule()
        val duplicateCapsule = UUID.fromString("5f999999-aaaa-4bbb-8ccc-dddddddddddd")
        seedRecipientBaseline(capsuleUuid)
        seedRecipientBaseline(duplicateCapsule)

        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val providerFinished = CompletableDeferred<Unit>()
        var switchedToOtherAccount = false
        var identityReads = 0
        val accountB = UUID.fromString("5faaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee")
        val aIdentity = identitySnapshot()
        val countingKeys = CountingTrustedSenderKeyStore(ownTrustedSenderKeys())
        var matcherCalls = 0
        val grantsManager = ScanGrantManager({ now })
        val scanVm = scanViewModel(
            grantsManager,
            trustedSenderKeys = countingKeys,
            matcher = dev.hryshyn.remanence.core.recognition.SiftRootSiftMatcherPort { query, reference ->
                matcherCalls++
                deterministicMatcher().match(query, reference)
            },
            identityProvider = {
                if (identityReads++ == 0) aIdentity
                else identitySnapshot(accountB)
            },
            candidateIndexProvider = {
                switchedToOtherAccount = true
                entered.complete(Unit)
                try {
                    release.await()
                    ScanCandidateIndex.EMPTY
                } finally {
                    providerFinished.complete(Unit)
                }
            },
        )

        try {
            captureMatchingPair(scanVm)
            withTimeout(10_000) { entered.await() }
            assertTrue(switchedToOtherAccount)

            release.complete(Unit)
            withTimeout(10_000) { providerFinished.await() }
            val settled = withTimeout(10_000) {
                scanVm.matchState.first { it !is ScanMatchUiState.Matching }
            }

            assertTrue(settled is ScanMatchUiState.IndexUnavailable)
            assertTrue(settled !is ScanMatchUiState.Chooser)
            assertEquals(0, matcherCalls)
            assertEquals(0, countingKeys.calls)
            assertEquals(ScanTerminalState.Idle, scanVm.terminal.value)
        } finally {
            scanVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
        }
    }

    @Test
    fun resetDuringManualVerificationCannotLeaveAHiddenGrantOrChooserContext() = runBlocking {
        stagePublishedCapsule()
        val duplicateCapsule = UUID.fromString("5f444444-5555-4666-8777-888888888888")
        seedRecipientBaseline(capsuleUuid)
        stageDuplicateOf(capsuleUuid, duplicateCapsule)
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()
        val verifier = PausingTrustedSenderKeyStore(
            delegate = ownTrustedSenderKeys(),
            entered = entered,
            release = release,
            finished = CompletableDeferred(),
        )
        val issuedGrantId = UUID.fromString("5f666666-7777-4888-9999-aaaaaaaaaaaa")
        val grantsManager = ScanGrantManager({ now }, idGenerator = { issuedGrantId })
        val scanVm = scanViewModel(
            grantsManager,
            trustedSenderKeys = verifier,
        )

        try {
            captureMatchingPair(scanVm)
            val settled = withTimeout(10_000) {
                scanVm.matchState.first { it !is ScanMatchUiState.Matching }
            }
            assertTrue(settled is ScanMatchUiState.Chooser)
            val chooser = settled as ScanMatchUiState.Chooser
            assertEquals(CandidateOrigin.RECIPIENT_PREFERRED, chooser.origin)
            assertEquals("mykola", chooser.rows.first { it.candidateId == capsuleUuid.toString() }.senderHandleSnapshot)

            scanVm.onChooserSelected(capsuleUuid.toString())
            withTimeout(10_000) { entered.await() }

            scanVm.resetSession()
            release.complete(Unit)
            withTimeout(10_000) { verifier.finished.await() }

            assertEquals(ScanMatchUiState.AwaitingCapture, scanVm.matchState.value)
            assertEquals(ScanTerminalState.Idle, scanVm.terminal.value)
            assertNull(grantsManager.resolveCapsuleId(issuedGrantId))
        } finally {
            scanVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
        }
    }

    /**
     * Wiring proof at the factory boundary: RootViewModel and ScanViewModel
     * built by THE production factory share AppContainer's presentation
     * authority - a grant
     * issued through the root's manager is live for the scan VM.
     */
    @Test
    fun factoryWiringGivesBothViewModelsTheContainerGrantManager() = runBlocking {
        val container = AppContainer(context, kekBoundaryOverride = SoftwareKekBoundary())
        val factory = RemanenceViewModelFactory(container)
        val rootVm = factory.create(RootViewModel::class.java)
        val scanVm = factory.create(ScanViewModel::class.java)

        try {
            val capsule = UUID.randomUUID()
            val owner = UserId.parseRest("0198f0a0-0000-7000-8000-00000000c701")
            val issued = container.presentationGrants.issue(
                ownerUserId = owner,
                capsuleId = capsule,
                source = dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource.OUTBOX,
                scanGeneration = 0,
            )
            assertEquals(
                capsule.toString(),
                scanVm.liveGrantCapsuleId(issued.grantId.toString(), owner),
            )
            assertNull(scanVm.liveGrantCapsuleId(UUID.randomUUID().toString(), owner))
        } finally {
            rootVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
            scanVm.viewModelScope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
        }
    }
}
