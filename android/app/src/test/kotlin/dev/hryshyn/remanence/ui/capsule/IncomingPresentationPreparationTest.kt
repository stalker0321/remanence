package dev.hryshyn.remanence.ui.capsule

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.lifecycle.viewModelScope
import com.google.crypto.tink.InsecureSecretKeyAccess
import com.google.crypto.tink.TinkProtoKeysetFormat
import com.google.protobuf.ByteString
import dev.hryshyn.remanence.core.crypto.AccountIdentityGenerator
import dev.hryshyn.remanence.core.crypto.CapsuleKeysetGenerator
import dev.hryshyn.remanence.core.crypto.ContentManifestCodec
import dev.hryshyn.remanence.core.crypto.ManifestPhoto
import dev.hryshyn.remanence.core.crypto.PhotoArtifactEncryptor
import dev.hryshyn.remanence.core.crypto.PresentationAcceptanceGate
import dev.hryshyn.remanence.core.crypto.RecognitionManifestCodec
import dev.hryshyn.remanence.core.crypto.RecipientEnvelopeCryptor
import dev.hryshyn.remanence.core.crypto.TinkPrimitives
import dev.hryshyn.remanence.core.crypto.RecognitionManifestContent
import dev.hryshyn.remanence.core.data.db.BlobCacheEntity
import dev.hryshyn.remanence.core.data.db.BlobCacheState
import dev.hryshyn.remanence.core.data.db.IncomingCapsuleEntity
import dev.hryshyn.remanence.core.data.db.IncomingEnvelopeEntity
import dev.hryshyn.remanence.core.data.db.RemanenceLocalDatabase
import dev.hryshyn.remanence.core.data.db.IncomingSyncSession
import dev.hryshyn.remanence.core.data.db.IncomingTombstoneSyncRepository
import dev.hryshyn.remanence.core.data.db.RecipientTombstonePresentationBoundary
import dev.hryshyn.remanence.core.data.network.IncomingTombstone
import dev.hryshyn.remanence.core.data.network.IncomingTombstoneFeed
import dev.hryshyn.remanence.core.data.network.IncomingTombstonePage
import dev.hryshyn.remanence.core.data.network.IncomingTombstoneResult
import dev.hryshyn.remanence.core.data.network.SessionRequestLease
import dev.hryshyn.remanence.core.data.fingerprints.SecretSealer
import dev.hryshyn.remanence.core.data.fingerprints.EncryptedFingerprintStore
import dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots
import dev.hryshyn.remanence.core.model.ArtifactSlot
import dev.hryshyn.remanence.core.model.BlobId
import dev.hryshyn.remanence.core.model.CapsuleArtifactKind
import dev.hryshyn.remanence.core.model.CapsuleId
import dev.hryshyn.remanence.core.model.KeyBundleId
import dev.hryshyn.remanence.core.model.LocalMaterialState
import dev.hryshyn.remanence.core.model.ProtocolV1Limits
import dev.hryshyn.remanence.core.model.PublishArtifact
import dev.hryshyn.remanence.core.model.PublishStatementBuildResult
import dev.hryshyn.remanence.core.model.PublishStatementBuilder
import dev.hryshyn.remanence.core.model.PublishStatementInput
import dev.hryshyn.remanence.core.model.RecipientEnvelopeContextInput
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.capture.CaptureAttemptPhase
import dev.hryshyn.remanence.capture.CapturePermissionStep
import dev.hryshyn.remanence.capture.ProcessedStill
import dev.hryshyn.remanence.capture.StillProcessor
import dev.hryshyn.remanence.core.recognition.RecognitionProfile
import dev.hryshyn.remanence.test.DeterministicSiftMatcher
import dev.hryshyn.remanence.core.recognition.ScanGrantManager
import dev.hryshyn.remanence.index.SenderIndexBundleAad
import dev.hryshyn.remanence.index.SenderIndexBundleCodec
import dev.hryshyn.remanence.index.SenderIndexBundlePlaintext
import dev.hryshyn.remanence.index.SenderIndexBundleReader
import dev.hryshyn.remanence.index.SenderIndexBundleSenderVerification
import dev.hryshyn.remanence.index.SenderIndexBundleStageRequest
import dev.hryshyn.remanence.index.SenderIndexBundleStageResult
import dev.hryshyn.remanence.index.SenderIndexBundleStager
import dev.hryshyn.remanence.protocol.v1.RecipientEnvelopePlaintext
import dev.hryshyn.remanence.sync.CurrentRecipientEncryptionIdentity
import dev.hryshyn.remanence.identity.SenderKeyResolution
import dev.hryshyn.remanence.identity.SenderKeyUnavailableReason
import dev.hryshyn.remanence.identity.TrustedSenderKeyStore
import dev.hryshyn.remanence.ui.create.SenderIdentitySnapshot
import dev.hryshyn.remanence.ui.scan.IncomingSenderIndexCandidateProvider
import dev.hryshyn.remanence.ui.scan.ScanTerminalState
import dev.hryshyn.remanence.ui.scan.ScanViewModel
import java.io.File
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.atomic.AtomicInteger
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.coroutines.cancellation.CancellationException
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class IncomingPresentationPreparationTest {

    private val testDispatcher = UnconfinedTestDispatcher()
    private lateinit var database: RemanenceLocalDatabase
    private lateinit var filesDir: File
    private lateinit var roots: AccountScopedFileRoots
    private lateinit var fixture: Fixture

    /** The fixture's sender; a self-addressed capsule rebuilds it as [OWNER]. */
    private var sender: UserId = SENDER

    @Before
    fun setUp() {
        TinkPrimitives.ensureRegistered()
        Dispatchers.setMain(testDispatcher)
        val context = ApplicationProvider.getApplicationContext<Context>()
        filesDir = File(context.cacheDir, "incoming-presentation-${System.nanoTime()}").apply {
            check(mkdirs())
        }
        roots = AccountScopedFileRoots(filesDir)
        database = Room.inMemoryDatabaseBuilder(context, RemanenceLocalDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        fixture = buildFixture()
        installFixture(fixture)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
        database.close()
        filesDir.deleteRecursively()
    }

    @Test
    fun validCachedMaterialPreparesAfterProcessStyleReconstructionAndClosesSnapshot() = runBlocking {
        val result = preparation().prepare(OWNER, CAPSULE)
        val prepared = requireType<IncomingPresentationPreparationResult.Prepared>(result).presentation
        assertEquals(3, prepared.photoCount)
        assertEquals("offline note", prepared.noteText())
        val photo = prepared.loadPhoto(1)
        try {
            assertArrayEquals(ByteArray(1024) { (37 + it).toByte() }, photo)
        } finally {
            photo.fill(0)
        }
        prepared.close()
        prepared.close()
        var closed = false
        try {
            prepared.loadPhoto(0)
        } catch (_: IllegalStateException) {
            closed = true
        }
        assertTrue(closed)
    }

    @Test
    fun capsuleFromSomeoneElseIsNotSelfAddressed() = runBlocking {
        requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation().prepare(OWNER, CAPSULE),
        ).presentation.use { prepared ->
            assertFalse(IncomingPresentationContentSource(prepared).selfAddressed(CAPSULE.toRestString()))
        }
    }

    @Test
    fun capsuleSentToOneselfIsSelfAddressedForTheBack() = runBlocking {
        database.clearAllTables()
        check(filesDir.deleteRecursively() && filesDir.mkdirs())
        sender = OWNER
        fixture = buildFixture()
        installFixture(fixture)
        requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation().prepare(OWNER, CAPSULE),
        ).presentation.use { prepared ->
            assertTrue(IncomingPresentationContentSource(prepared).selfAddressed(CAPSULE.toRestString()))
        }
    }

    @Test
    fun revocationRefusesFutureOfflineOpenButLeavesCurrentPresentationUntilClose() = runBlocking {
        val prepared = requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation().prepare(OWNER, CAPSULE),
        ).presentation
        val openPhoto = prepared.loadPhoto(0)
        try {
            database.openHelper.writableDatabase.execSQL(
                "UPDATE incoming_capsule SET server_status = 'REVOKED' " +
                    "WHERE capsule_id = ? AND owner_user_id = ?",
                arrayOf(CAPSULE.toRestString(), OWNER.toRestString()),
            )

            // The already-open, in-memory presentation remains usable until
            // its normal close boundary; the source file/database revoke does
            // not pretend it can erase an exported/decrypted copy.
            assertArrayEquals(ByteArray(1024) { (0 + it).toByte() }, openPhoto)
            val futureOpen = preparation().prepare(OWNER, CAPSULE)
            assertEquals(
                IncomingPresentationPreparationRejection.CAPSULE_STATE_INVALID,
                requireType<IncomingPresentationPreparationResult.Rejected>(futureOpen).reason,
            )
        } finally {
            openPhoto.fill(0)
            prepared.close()
        }
        assertTrue(runCatching { prepared.loadPhoto(0) }.isFailure)
    }

    @Test
    fun tombstoneCommittedAfterPreparationRefusesPreviouslyCachedButUnopenedMaterial() = runBlocking {
        val boundary = RecipientTombstonePresentationBoundary()
        val prepared = requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation(revocationBoundary = boundary).prepare(OWNER, CAPSULE),
        ).presentation

        val result = IncomingTombstoneSyncRepository(
            remote = IncomingTombstoneFeed { _, _, _, _ ->
                IncomingTombstoneResult.Success(
                    IncomingTombstonePage(
                        items = listOf(IncomingTombstone(CAPSULE, 124L)),
                        hasMore = false,
                        nextCursor = "r1",
                    ),
                    httpStatus = 200,
                )
            },
            database = database,
            roots = roots,
            currentSession = { IncomingSyncSession(OWNER, "access-token") },
            revocationBoundary = boundary,
            filePurger = { _, _ -> },
        ).syncNextPage()

        assertTrue(result is dev.hryshyn.remanence.core.data.db.IncomingTombstoneSyncResult.Committed)
        assertFalse(prepared.admitForOpen())
        assertTrue(runCatching { prepared.loadPhoto(0) }.isFailure)
        prepared.close()
    }

    @Test
    fun unknownFirstOpenFailsClosedWhenOfflineAndClosesPreparedMaterial() = runBlocking {
        val prepared = requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation(firstOpenClaim = { _, _, _ -> null }).prepare(OWNER, CAPSULE),
        ).presentation

        assertFalse(prepared.admitForOpen())
        assertTrue(runCatching { prepared.loadPhoto(0) }.isFailure)
    }

    @Test
    fun anUnansweredClaimIsToldFromADenialAndCanBeAskedAgain() = runBlocking {
        suspend fun prepared(claim: suspend () -> Long?) =
            requireType<IncomingPresentationPreparationResult.Prepared>(
                preparation(firstOpenClaim = { _, _, _ -> claim() }).prepare(OWNER, CAPSULE),
            ).presentation

        val lost = prepared { throw java.io.IOException("timeout") }
        assertEquals(IncomingOpenAdmission.UNCONFIRMED, lost.requestOpenAdmission())
        assertTrue(runCatching { lost.loadPhoto(0) }.isFailure)
        assertEquals(IncomingOpenAdmission.DENIED, prepared { null }.requestOpenAdmission())
        val again = prepared { 1_700_000_000_002L }
        assertEquals(IncomingOpenAdmission.ADMITTED, again.requestOpenAdmission())
        again.close()
    }

    @Test
    fun serverConfirmedClaimPersistsAndAllowsKnownReplayOffline() = runBlocking {
        val claimCalls = AtomicInteger(0)
        val prepared = requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation(
                firstOpenClaim = { _, _, _ ->
                    claimCalls.incrementAndGet()
                    1_700_000_000_002L
                },
            ).prepare(OWNER, CAPSULE),
        ).presentation

        assertTrue(prepared.admitForOpen())
        assertEquals(1, claimCalls.get())
        assertEquals(
            1_700_000_000_002L,
            database.incomingCapsuleDao().getByCapsuleIdAndOwner(
                CAPSULE.toRestString(),
                OWNER.toRestString(),
            )?.firstOpenClaimedAtEpochMs,
        )
        prepared.close()

        val replay = requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation(firstOpenClaim = { _, _, _ -> error("offline replay must not claim") })
                .prepare(OWNER, CAPSULE),
        ).presentation
        assertTrue(replay.admitForOpen())
        replay.close()
    }

    @Test
    fun staleA1PreparedMaterialCannotClaimUnderSameOwnerA2() = runBlocking {
        val a1 = currentIdentity()
        val a2 = CurrentRecipientEncryptionIdentity(
            ownerUserId = OWNER,
            activeKeyBundleId = RECIPIENT_BUNDLE,
            encryptionPrivateKeyset = fixture.recipientIdentity.encryptionPrivateHandle,
            sessionLease = SessionRequestLease(OWNER, 2L),
        )
        var identityCalls = 0
        var claimCalls = 0
        val prepared = requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation(
                identity = {
                    identityCalls += 1
                    when (identityCalls) {
                        1, 2 -> a1
                        else -> a2
                    }
                },
                firstOpenClaim = { _, _, _ ->
                    claimCalls += 1
                    1_700_000_000_003L
                },
            ).prepare(OWNER, CAPSULE),
        ).presentation

        assertFalse(prepared.admitForOpen())
        assertEquals(0, claimCalls)
        prepared.close()
    }

    @Test
    fun staleA1ClaimedMaterialCannotOpenUnderSameOwnerA2() = runBlocking {
        database.incomingCapsuleDao().markFirstOpenClaimedForOwner(
            capsuleId = CAPSULE.toRestString(),
            ownerUserId = OWNER.toRestString(),
            claimedAtEpochMs = 1_700_000_000_003L,
        )
        val a1 = currentIdentity()
        val a2 = CurrentRecipientEncryptionIdentity(
            ownerUserId = a1.ownerUserId,
            activeKeyBundleId = a1.activeKeyBundleId,
            encryptionPrivateKeyset = a1.encryptionPrivateKeyset,
            sessionLease = SessionRequestLease(OWNER, 2L),
        )
        var identityCalls = 0
        val prepared = requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation(
                identity = {
                    identityCalls += 1
                    if (identityCalls == 1) a1 else a2
                },
                firstOpenClaim = { _, _, _ -> error("claimed replay must not issue a server claim") },
            ).prepare(OWNER, CAPSULE),
        ).presentation

        assertFalse(prepared.admitForOpen())
        prepared.close()
    }

    @Test
    fun localPresentationFailureBeforeAdmissionLeavesClaimAndCancelAvailable() = runBlocking {
        var claimCalls = 0
        val missing = fixture.artifacts.last().path(roots)
        check(missing.delete())
        val result = preparation(
            firstOpenClaim = { _, _, _ ->
                claimCalls += 1
                1_700_000_000_004L
            },
        ).prepare(OWNER, CAPSULE)

        assertEquals(
            IncomingPresentationPreparationRejection.MATERIAL_INVALID,
            requireType<IncomingPresentationPreparationResult.Rejected>(result).reason,
        )
        assertEquals(0, claimCalls)
    }

    @Test
    fun localPresentationFailureAfterAdmissionDoesNotEraseCommittedClaim() = runBlocking {
        var claimCalls = 0
        val prepared = requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation(
                firstOpenClaim = { _, _, _ ->
                    claimCalls += 1
                    1_700_000_000_005L
                },
            ).prepare(OWNER, CAPSULE),
        ).presentation

        assertTrue(prepared.admitForOpen())
        // Preparation owns an in-memory verified snapshot.  A render-side
        // failure must therefore be exercised after admission, without
        // pretending that deleting the source cache can invalidate it.
        assertTrue(runCatching { prepared.loadPhoto(99) }.isFailure)
        assertEquals(1, claimCalls)
        assertEquals(
            1_700_000_000_005L,
            database.incomingCapsuleDao().getByCapsuleIdAndOwner(
                CAPSULE.toRestString(),
                OWNER.toRestString(),
            )?.firstOpenClaimedAtEpochMs,
        )
        prepared.close()
    }

    @Test
    fun tombstoneInvalidatesTheExactIncomingGrantAfterCommit() = runBlocking {
        val boundary = RecipientTombstonePresentationBoundary()
        val prepared = requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation(revocationBoundary = boundary).prepare(OWNER, CAPSULE),
        ).presentation
        val authority = PresentationGrantAuthority(
            dev.hryshyn.remanence.core.recognition.ScanGrantManager(clockMillis = { 1_000L }),
        )
        val grant = authority.issue(
            ownerUserId = OWNER,
            capsuleId = CAPSULE.value,
            source = CapsulePresentationSource.INCOMING,
            scanGeneration = 1,
            incomingPresentation = prepared,
        )

        val result = IncomingTombstoneSyncRepository(
            remote = IncomingTombstoneFeed { _, _, _, _ ->
                IncomingTombstoneResult.Success(
                    IncomingTombstonePage(
                        items = listOf(IncomingTombstone(CAPSULE, 126L)),
                        hasMore = false,
                        nextCursor = "r1",
                    ),
                    httpStatus = 200,
                )
            },
            database = database,
            roots = roots,
            currentSession = { IncomingSyncSession(OWNER, "access-token") },
            revocationBoundary = boundary,
            filePurger = { _, _ -> },
            onTombstonesCommitted = { owner, capsules ->
                capsules.forEach { capsule -> authority.revokeIncoming(owner, capsule) }
            },
        ).syncNextPage()

        assertTrue(result is dev.hryshyn.remanence.core.data.db.IncomingTombstoneSyncResult.Committed)
        assertNull(authority.resolve(grant.grantId, OWNER))
        assertTrue(runCatching { prepared.loadPhoto(0) }.isFailure)
    }

    @Test
    fun committedTombstoneBeforeGrantAdmissionIssuesNoGrantAndNoOpen() = runBlocking {
        val boundary = RecipientTombstonePresentationBoundary()
        val preparer = preparation(revocationBoundary = boundary)
        val prepared = requireType<IncomingPresentationPreparationResult.Prepared>(
            preparer.prepare(OWNER, CAPSULE),
        ).presentation
        val result = IncomingTombstoneSyncRepository(
            remote = IncomingTombstoneFeed { _, _, _, _ ->
                IncomingTombstoneResult.Success(
                    IncomingTombstonePage(
                        items = listOf(IncomingTombstone(CAPSULE, 127L)),
                        hasMore = false,
                        nextCursor = "r1",
                    ),
                    httpStatus = 200,
                )
            },
            database = database,
            roots = roots,
            currentSession = { IncomingSyncSession(OWNER, "access-token") },
            revocationBoundary = boundary,
            filePurger = { _, _ -> },
        ).syncNextPage()
        assertTrue(result is dev.hryshyn.remanence.core.data.db.IncomingTombstoneSyncResult.Committed)

        var issued = false
        val grantId = preparer.admitPreparedForGrant(OWNER, CAPSULE, prepared) {
            issued = true
            "must-not-be-issued"
        }
        assertNull(grantId)
        assertFalse(issued)
        assertTrue(runCatching { prepared.loadPhoto(0) }.isFailure)
    }

    @Test
    fun cancelCommitWinsBoundaryRaceBeforeFinalOpenAdmission() = runBlocking {
        val boundary = RecipientTombstonePresentationBoundary()
        val prepared = requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation(revocationBoundary = boundary).prepare(OWNER, CAPSULE),
        ).presentation
        val tombstoneEntered = CompletableDeferred<Unit>()
        val releaseTombstone = CompletableDeferred<Unit>()
        val sync = async {
            IncomingTombstoneSyncRepository(
                remote = IncomingTombstoneFeed { _, _, _, _ ->
                    IncomingTombstoneResult.Success(
                        IncomingTombstonePage(
                            items = listOf(IncomingTombstone(CAPSULE, 125L)),
                            hasMore = false,
                            nextCursor = "r1",
                        ),
                        httpStatus = 200,
                    )
                },
                database = database,
                roots = roots,
                currentSession = { IncomingSyncSession(OWNER, "access-token") },
                revocationBoundary = boundary,
                filePurger = { _, _ ->
                    tombstoneEntered.complete(Unit)
                    releaseTombstone.await()
                },
            ).syncNextPage()
        }
        tombstoneEntered.await()

        val admission = async { prepared.admitForOpen() }
        kotlinx.coroutines.yield()
        assertFalse(admission.isCompleted)
        releaseTombstone.complete(Unit)

        assertTrue(
            sync.await() is dev.hryshyn.remanence.core.data.db.IncomingTombstoneSyncResult.Committed,
        )
        assertFalse(admission.await())
        prepared.close()
    }

    @Test
    fun tombstoneCommittedBeforeHandoffRefusesInFlightPreparation() = runBlocking {
        val enteredDispatch = CompletableDeferred<Unit>()
        val allowDelivery = CompletableDeferred<Unit>()
        val boundary = RecipientTombstonePresentationBoundary()
        val preparation = preparation(
            revocationBoundary = boundary,
            beforePreparedResultDelivery = {
                enteredDispatch.complete(Unit)
                allowDelivery.await()
            },
        )
        val preparationResult = async { preparation.prepare(OWNER, CAPSULE) }
        enteredDispatch.await()

        val feed = IncomingTombstoneFeed { _, _, _, _ ->
            IncomingTombstoneResult.Success(
                IncomingTombstonePage(
                    items = listOf(IncomingTombstone(CAPSULE, 123L)),
                    hasMore = false,
                    nextCursor = "r1",
                ),
                httpStatus = 200,
            )
        }
        val syncResult = async {
            IncomingTombstoneSyncRepository(
                remote = feed,
                database = database,
                roots = roots,
                currentSession = { IncomingSyncSession(OWNER, "access-token") },
                revocationBoundary = boundary,
                filePurger = { _, _ -> },
            ).syncNextPage()
        }.await()
        assertTrue(syncResult is dev.hryshyn.remanence.core.data.db.IncomingTombstoneSyncResult.Committed)

        allowDelivery.complete(Unit)
        val rejected = requireType<IncomingPresentationPreparationResult.Rejected>(
            preparationResult.await(),
        )
        assertEquals(
            IncomingPresentationPreparationRejection.CAPSULE_STATE_INVALID,
            rejected.reason,
        )
    }

    @Test
    fun repeatScanUsesSenderFallbackAndOpensPreparedIncomingMaterialOffline() = runBlocking {
        val front = scanFingerprint(count = 64)
        val weakFront = scanFingerprint(count = 3)
        val fingerprintStore = EncryptedFingerprintStore(
            roots,
            fixture.sealer,
            database.recognitionFingerprintDao(),
            ownerUserIdProvider = { OWNER.toRestString() },
        )
        fingerprintStore.persist(
            CAPSULE.toRestString(),
            dev.hryshyn.remanence.core.data.db.FingerprintOrigin.RECIPIENT,
            RecognitionProfile.postcardSiftRootSiftV1().profileId,
            weakFront,
        )
        fingerprintStore.setPreferredOrigin(
            CAPSULE.toRestString(),
            dev.hryshyn.remanence.core.data.db.FingerprintOrigin.RECIPIENT,
        )

        val senderBundle = SenderIndexBundlePlaintext(
            localFormatVersion = SenderIndexBundleCodec.FORMAT_VERSION,
            capsuleId = CAPSULE,
            senderHandleSnapshot = fixture.recognition.senderHandleSnapshot,
            createdAtEpochSeconds = fixture.recognition.createdAtEpochSeconds,
            placeLabel = fixture.recognition.placeLabel,
            frontFingerprint = front,
            senderVerification = fixture.senderVerification,
        )
        val codec = SenderIndexBundleCodec()
        val encoded = codec.encode(senderBundle)
        val encrypted = fixture.sealer.seal(
            encoded,
            SenderIndexBundleAad.encode(OWNER, CAPSULE, SenderIndexBundleCodec.FORMAT_VERSION),
        )
        writeIndex(encrypted)
        encoded.fill(0)
        encrypted.fill(0)

        val provider = IncomingSenderIndexCandidateProvider(
            incomingCapsuleDao = database.incomingCapsuleDao(),
            senderIndexBundleReader = SenderIndexBundleReader(roots, fixture.sealer),
            currentOwner = { OWNER },
        )
        val grants = PresentationGrantAuthority(ScanGrantManager(clockMillis = { 1_000L }))
        val referenceSizes = mutableListOf<Int>()
        val scan = ScanViewModel(
            persistence = fingerprintStore,
            database = database,
            profile = RecognitionProfile.postcardSiftRootSiftV1(),
            identityProvider = {
                SenderIdentitySnapshot(
                    userId = OWNER.toRestString(),
                    handle = "recipient",
                    activeKeyBundleId = RECIPIENT_BUNDLE.toRestString(),
                    encryptionPrivateHandle = fixture.recipientIdentity.encryptionPrivateHandle,
                    signingPrivateHandle = fixture.recipientIdentity.signingPrivateHandle,
                )
            },
            trustedSenderKeys = object : TrustedSenderKeyStore {
                override suspend fun senderVerifyingKeyset(
                    senderUserId: UserId,
                    senderKeyBundleId: KeyBundleId,
                ): SenderKeyResolution = SenderKeyResolution.Unavailable(
                    SenderKeyUnavailableReason.NO_SESSION_OR_SOURCE,
                )
            },
            presentationGrants = grants,
            frontProcessor = FixedScanProcessor(front),
            matcher = recordingFallbackMatcher(referenceSizes),
            candidateIndexProvider = { provider.load(it) },
            incomingPresentationPreparation = preparation(),
            cpuDispatcher = testDispatcher,
            ioDispatcher = testDispatcher,
        )

        try {
            readyCameras(scan)
            check(scan.beginFrontCapture())
            scan.deliverFrontJpeg("front".toByteArray())

            val granted = awaitGranted(scan, referenceSizes)
            assertTrue(granted.viaSenderFallback)
            assertEquals(listOf(3, 64), referenceSizes)
            val binding = grants.activeForTests()
            assertEquals(CapsulePresentationSource.INCOMING, binding?.source)
            val prepared = requireNotNull(binding?.incomingPresentation)
            assertEquals(3, prepared.photoCount)
            assertEquals("offline note", prepared.noteText())
            val photo = prepared.loadPhoto(2)
            try {
                assertArrayEquals(ByteArray(1024) { (74 + it).toByte() }, photo)
            } finally {
                photo.fill(0)
            }
        } finally {
            scan.viewModelScope.coroutineContext[kotlinx.coroutines.Job]?.cancel()
            grants.clearAll()
        }
    }

    @Test
    fun authorityBindsPreparedIncomingMaterialAndWrongOwnerRevokesIt() = runBlocking {
        val prepared = requireType<IncomingPresentationPreparationResult.Prepared>(
            preparation().prepare(OWNER, CAPSULE),
        ).presentation
        val authority = PresentationGrantAuthority(
            dev.hryshyn.remanence.core.recognition.ScanGrantManager(clockMillis = { 1_000L }),
        )
        val grant = authority.issue(
            ownerUserId = OWNER,
            capsuleId = CAPSULE.value,
            source = CapsulePresentationSource.INCOMING,
            scanGeneration = 7,
            incomingPresentation = prepared,
        )

        assertEquals(CAPSULE.value, authority.resolve(grant.grantId, OWNER)?.capsuleId)
        assertNull(authority.resolve(grant.grantId, OTHER_OWNER))
        assertTrue(runCatching { prepared.loadPhoto(0) }.isFailure)
    }

    @Test
    fun missingCachedFileFailsClosedWithoutNetworkOrPlaintextFallback() = runBlocking {
        val missing = fixture.artifacts.last().path(roots)
        check(missing.delete())
        val result = preparation().prepare(OWNER, CAPSULE)
        assertEquals(
            IncomingPresentationPreparationRejection.MATERIAL_INVALID,
            requireType<IncomingPresentationPreparationResult.Rejected>(result).reason,
        )
    }

    @Test
    fun accountChangeBeforePublicationDropsPreparedMaterial() = runBlocking {
        var calls = 0
        val otherIdentity = CurrentRecipientEncryptionIdentity(
            ownerUserId = OTHER_OWNER,
            activeKeyBundleId = RECIPIENT_BUNDLE,
            encryptionPrivateKeyset = fixture.recipientIdentity.encryptionPrivateHandle,
        )
        val result = preparation(identity = {
            calls += 1
            if (calls == 1) currentIdentity() else otherIdentity
        }).prepare(OWNER, CAPSULE)
        assertEquals(
            IncomingPresentationPreparationRejection.ACCOUNT_CHANGED,
            requireType<IncomingPresentationPreparationResult.Rejected>(result).reason,
        )
        assertEquals(2, calls)
    }

    @Test
    fun cancellationAtContinuationDeliveryClosesPreparedMaterialExactlyOnce() = runBlocking {
        val enteredDelivery = CompletableDeferred<Unit>()
        val closeCount = AtomicInteger(0)
        val cancellation = CancellationException("handoff cancelled")
        var returned = false
        var cancellationObserved = false
        val job = launch {
            try {
                preparation(
                    beforePreparedDelivery = { continuation ->
                        enteredDelivery.complete(Unit)
                        continuation.cancel(cancellation)
                    },
                    onPreparedMaterialClosed = { closeCount.incrementAndGet() },
                ).prepare(OWNER, CAPSULE).also { returned = true }
            } catch (_: CancellationException) {
                cancellationObserved = true
            }
        }
        enteredDelivery.await()
        job.join()

        assertTrue(cancellationObserved)
        assertTrue(!returned)
        assertEquals(1, closeCount.get())
    }

    @Test
    fun cancellationWhileCompletedIoResultDispatchesBackClosesHolderExactlyOnce() = runBlocking {
        val enteredDispatch = CompletableDeferred<Unit>()
        val closeCount = AtomicInteger(0)
        val cancellation = CancellationException("dispatch cancelled")
        var returned = false
        var cancellationObserved = false
        val job = launch {
            try {
                preparation(
                    beforePreparedResultDelivery = {
                        enteredDispatch.complete(Unit)
                        awaitCancellation()
                    },
                    onPreparedMaterialClosed = { closeCount.incrementAndGet() },
                ).prepare(OWNER, CAPSULE).also { returned = true }
            } catch (_: CancellationException) {
                cancellationObserved = true
            }
        }
        enteredDispatch.await()
        job.cancel(cancellation)
        job.join()

        assertTrue(cancellationObserved)
        assertTrue(!returned)
        assertEquals(1, closeCount.get())
    }

    @Test
    fun wrongOwnerStopsBeforeOwnerScopedRoomRead() = runBlocking {
        val result = preparation().prepare(OTHER_OWNER, CAPSULE)
        assertEquals(
            IncomingPresentationPreparationRejection.OWNER_MISMATCH,
            requireType<IncomingPresentationPreparationResult.Rejected>(result).reason,
        )
    }

    private fun preparation(
        identity: suspend () -> CurrentRecipientEncryptionIdentity? = { currentIdentity() },
        firstOpenClaim: suspend (UserId, CapsuleId, SessionRequestLease?) -> Long? =
            { _, _, _ -> 1_700_000_000_002L },
        beforePreparedResultDelivery: suspend () -> Unit = {},
        beforePreparedDelivery: (kotlinx.coroutines.CancellableContinuation<PreparedIncomingPresentation>) -> Unit = {},
        onPreparedMaterialClosed: () -> Unit = {},
        revocationBoundary: RecipientTombstonePresentationBoundary =
            RecipientTombstonePresentationBoundary(),
    ) = IncomingPresentationPreparation(
        incomingCapsuleDao = database.incomingCapsuleDao(),
        incomingEnvelopeDao = database.incomingEnvelopeDao(),
        blobCacheDao = database.blobCacheDao(),
        recipientTombstoneDao = database.recipientTombstoneDao(),
        roots = roots,
        senderIndexBundleReader = SenderIndexBundleReader(roots, fixture.sealer),
        currentRecipientIdentity = identity,
        firstOpenClaim = firstOpenClaim,
        acceptanceGate = PresentationAcceptanceGate(),
        envelopeCryptor = RecipientEnvelopeCryptor(),
        revocationBoundary = revocationBoundary,
        beforePreparedResultDelivery = beforePreparedResultDelivery,
        beforePreparedDelivery = beforePreparedDelivery,
        onPreparedMaterialClosed = onPreparedMaterialClosed,
    )

    private fun currentIdentity() = CurrentRecipientEncryptionIdentity(
        ownerUserId = OWNER,
        activeKeyBundleId = RECIPIENT_BUNDLE,
        encryptionPrivateKeyset = fixture.recipientIdentity.encryptionPrivateHandle,
        sessionLease = SessionRequestLease(OWNER, 1L),
    )

    private class FixedScanProcessor(
        private val serializedBytes: ByteArray,
    ) : StillProcessor {
        override fun process(jpegBytes: ByteArray): ProcessedStill =
            ProcessedStill.Accepted(RecognitionProfile.postcardSiftRootSiftV1().profileId, serializedBytes)
    }

    private fun readyCameras(scan: ScanViewModel) {
        scan.frontAttempt.onPermissionResult(granted = true, canAskAgain = false)
        assertEquals(CaptureAttemptPhase.Binding, scan.frontAttempt.phase)
        scan.frontAttempt.onPreviewBound()
        assertEquals(CapturePermissionStep.Granted, scan.frontAttempt.permission)
    }

    private fun installFixture(fixture: Fixture) = runBlocking {
        SenderIndexBundleStager(roots, fixture.sealer).stage(
            SenderIndexBundleStageRequest(
                authenticatedOwnerUserId = OWNER,
                ownerUserId = OWNER,
                capsuleId = CAPSULE,
                verifiedRecognition = fixture.recognition,
                senderVerification = fixture.senderVerification,
            ),
        ) as SenderIndexBundleStageResult.Staged

        database.incomingCapsuleDao().upsertAllForOwner(
            OWNER.toRestString(),
            listOf(
                IncomingCapsuleEntity(
                    capsuleId = CAPSULE.toRestString(),
                    ownerUserId = OWNER.toRestString(),
                    senderUserId = sender.toRestString(),
                    recipientUserId = OWNER.toRestString(),
                    senderSigningKeyBundleId = SENDER_BUNDLE.toRestString(),
                    recipientEncryptionKeyBundleId = RECIPIENT_BUNDLE.toRestString(),
                    protocolVersion = ProtocolV1Limits.PROTOCOL_VERSION,
                    serverStatus = "READY",
                    readyAtEpochMs = 1_700_000_000_000,
                    signedStatementBytes = fixture.statementBytes,
                    signedStatementSha256 = sha256(fixture.statementBytes),
                    publishSignatureBytes = fixture.signature,
                    materialState = LocalMaterialState.DISCOVERED,
                ),
            ),
        )
        check(
            database.incomingCapsuleDao().transitionMaterialStateForOwner(
                OWNER.toRestString(), CAPSULE.toRestString(), LocalMaterialState.INDEX_CACHED,
            ) is dev.hryshyn.remanence.core.data.db.LocalMaterialTransitionResult.Accepted,
        )
        check(
            database.incomingCapsuleDao().transitionMaterialStateForOwner(
                OWNER.toRestString(), CAPSULE.toRestString(), LocalMaterialState.MATERIAL_CACHED,
            ) is dev.hryshyn.remanence.core.data.db.LocalMaterialTransitionResult.Accepted,
        )
        database.incomingEnvelopeDao().upsertForOwner(
            OWNER.toRestString(),
            IncomingEnvelopeEntity(
                capsuleId = CAPSULE.toRestString(),
                ownerUserId = OWNER.toRestString(),
                recipientKeyBundleId = RECIPIENT_BUNDLE.toRestString(),
                hpkeCiphertext = fixture.envelopeCiphertext,
                transportSha256 = sha256(fixture.envelopeCiphertext),
                receivedAtEpochMs = 1_700_000_000_001,
            ),
        )
        fixture.artifacts.forEach { artifact ->
            val path = artifact.path(roots)
            check(path.parentFile!!.mkdirs() || path.parentFile!!.isDirectory)
            path.writeBytes(artifact.ciphertext)
            database.blobCacheDao().upsertForOwner(
                OWNER.toRestString(),
                BlobCacheEntity(
                    blobId = artifact.blobId.toRestString(),
                    ownerUserId = OWNER.toRestString(),
                    capsuleId = CAPSULE.toRestString(),
                    kind = artifact.kind.name,
                    ordinal = artifact.ordinal,
                    expectedSizeBytes = artifact.ciphertext.size.toLong(),
                    expectedSha256 = sha256(artifact.ciphertext),
                    localPath = path.path,
                    cacheState = BlobCacheState.CACHED,
                ),
            )
        }
    }

    private fun buildFixture(): Fixture {
        val senderIdentity = AccountIdentityGenerator().generate()
        val recipientIdentity = AccountIdentityGenerator().generate()
        val capsuleKeyset = CapsuleKeysetGenerator().generate()
        val recognition = RecognitionManifestContent(
            manifestVersion = RecognitionManifestCodec.FORMAT_VERSION,
            capsuleIdRaw = CAPSULE.toProtoBytes().toByteArray(),
            senderHandleSnapshot = "sender_1",
            createdAtEpochSeconds = 1_700_000_000L,
            placeLabel = "Paris",
            frontFingerprint = fingerprint(),
        )
        val recognitionCiphertext = RecognitionManifestCodec().buildAndEncrypt(
            capsuleKeyset = capsuleKeyset,
            routingContext = RecognitionManifestCodec.RoutingContext(
                CAPSULE,
                RECOGNITION_BLOB,
                sender,
                OWNER,
            ),
            senderHandleSnapshot = recognition.senderHandleSnapshot,
            createdAtEpochSeconds = recognition.createdAtEpochSeconds,
            placeLabel = recognition.placeLabel,
            frontFingerprint = recognition.frontFingerprint,
        )
        val photoIds = listOf(PHOTO_0, PHOTO_1, PHOTO_2)
        val encryptedPhotos = photoIds.mapIndexed { ordinal, blobId ->
            PhotoArtifactEncryptor().encryptPhoto(
                capsuleKeyset = capsuleKeyset,
                routingContext = RecognitionManifestCodec.RoutingContext(
                    CAPSULE,
                    blobId,
                    sender,
                    OWNER,
                ),
                ordinal = ordinal,
                normalizedJpeg = ByteArray(1024) { (ordinal * 37 + it).toByte() },
            )
        }
        val contentCiphertext = ContentManifestCodec().buildAndEncrypt(
            capsuleKeyset = capsuleKeyset,
            routingContext = RecognitionManifestCodec.RoutingContext(
                CAPSULE,
                CONTENT_BLOB,
                sender,
                OWNER,
            ),
            photos = photoIds.mapIndexed { ordinal, blobId ->
                ManifestPhoto(blobId.value, ordinal, 2560, 1600)
            },
            note = "offline note",
        )
        val artifacts = listOf(
            Artifact(RECOGNITION_BLOB, CapsuleArtifactKind.RECOGNITION_MANIFEST, null, recognitionCiphertext),
            Artifact(CONTENT_BLOB, CapsuleArtifactKind.CONTENT_MANIFEST, null, contentCiphertext),
        ) + encryptedPhotos.mapIndexed { ordinal, encrypted ->
            Artifact(photoIds[ordinal], CapsuleArtifactKind.PHOTO, ordinal, encrypted.ciphertext)
        }
        val statement = PublishStatementBuilder.build(
            PublishStatementInput(
                capsuleId = CAPSULE,
                senderUserId = sender,
                recipientUserId = OWNER,
                senderKeyBundleId = SENDER_BUNDLE,
                recipientKeyBundleId = RECIPIENT_BUNDLE,
                createdAtEpochSeconds = 1_700_000_000L,
                artifacts = artifacts.map { artifact ->
                    PublishArtifact(
                        slot = ArtifactSlot(artifact.blobId, artifact.kind, artifact.ordinal ?: -1),
                        ciphertextSize = artifact.ciphertext.size.toLong(),
                        ciphertextSha256 = ByteString.copyFrom(sha256(artifact.ciphertext)),
                    )
                },
            ),
        ) as PublishStatementBuildResult.Success
        val statementBytes = statement.deterministicBytes.toByteArray()
        val envelopePlaintext = RecipientEnvelopePlaintext.newBuilder()
            .setProtocolVersion(ProtocolV1Limits.PROTOCOL_VERSION)
            .setCapsuleId(CAPSULE.toProtoBytes())
            .setSenderUserId(sender.toProtoBytes())
            .setRecipientUserId(OWNER.toProtoBytes())
            .setSenderKeyBundleId(SENDER_BUNDLE.toProtoBytes())
            .setRecipientKeyBundleId(RECIPIENT_BUNDLE.toProtoBytes())
            .setCapsuleAeadKeyset(
                ByteString.copyFrom(
                    TinkProtoKeysetFormat.serializeKeyset(
                        capsuleKeyset,
                        InsecureSecretKeyAccess.get(),
                    ),
                ),
            )
            .setPublishStatementSha256(ByteString.copyFrom(sha256(statementBytes)))
            .build()
            .toByteArray()
        val envelopeCiphertext = RecipientEnvelopeCryptor().seal(
            TinkProtoKeysetFormat.parseKeysetWithoutSecret(recipientIdentity.encryptionPublicKeyset),
            RecipientEnvelopeContextInput(CAPSULE, sender, OWNER, RECIPIENT_BUNDLE),
            envelopePlaintext,
        )
        envelopePlaintext.fill(0)
        return Fixture(
            senderIdentity = senderIdentity,
            recipientIdentity = recipientIdentity,
            sealer = AesGcmSealer(),
            recognition = recognition,
            senderVerification = SenderIndexBundleSenderVerification.fromTrusted(
                sender,
                SENDER_BUNDLE,
                TinkProtoKeysetFormat.parseKeysetWithoutSecret(senderIdentity.signingPublicKeyset),
            ),
            statementBytes = statementBytes,
            signature = dev.hryshyn.remanence.core.crypto.PublishStatementSigner()
                .sign(senderIdentity.signingPrivateHandle, statementBytes).signature,
            envelopeCiphertext = envelopeCiphertext,
            artifacts = artifacts,
        )
    }

    private fun writeIndex(bytes: ByteArray) {
        val path = File(
            roots.child(OWNER, AccountScopedFileRoots.ChildRoot.FINGERPRINTS),
            "capsules/${CAPSULE.toRestString()}.index.bundle",
        )
        check(path.parentFile!!.mkdirs() || path.parentFile!!.isDirectory)
        path.writeBytes(bytes)
    }

    private fun fingerprint(): ByteArray =
        dev.hryshyn.remanence.test.CanonicalSiftFingerprintFixture.bytes(
            seed = 17,
            keypointCount = 1,
            width = 1200,
            height = 800,
        )

    private fun scanFingerprint(count: Int): ByteArray =
        dev.hryshyn.remanence.test.CanonicalSiftFingerprintFixture.bytes(
            seed = 17,
            keypointCount = count,
            width = 1200,
            height = 800,
        )

    private fun recordingFallbackMatcher(referenceSizes: MutableList<Int>) =
        dev.hryshyn.remanence.core.recognition.SiftRootSiftMatcherPort { query, reference ->
            referenceSizes += reference.quantizedSiftDescriptors.size
            DeterministicSiftMatcher.port().match(query, reference)
        }

    private suspend fun awaitGranted(
        scan: ScanViewModel,
        referenceSizes: List<Int>,
    ): ScanTerminalState.Granted = try {
        withTimeout(10_000) {
            scan.terminal
                .filterIsInstance<ScanTerminalState.Granted>()
                .first()
        }
    } catch (timeout: TimeoutCancellationException) {
        throw AssertionError(
            "timed out waiting for sender-fallback grant: " +
                "terminal=${scan.terminal.value}; " +
                "match=${scan.matchState.value}; " +
                "referenceSizes=$referenceSizes",
            timeout,
        )
    }

    private fun sha256(bytes: ByteArray): ByteArray =
        MessageDigest.getInstance("SHA-256").digest(bytes)

    private inline fun <reified T> requireType(value: Any): T {
        assertTrue(value is T)
        @Suppress("UNCHECKED_CAST")
        return value as T
    }

    private data class Artifact(
        val blobId: BlobId,
        val kind: CapsuleArtifactKind,
        val ordinal: Int?,
        val ciphertext: ByteArray,
    ) {
        fun path(roots: AccountScopedFileRoots): File = File(
            roots.child(OWNER, AccountScopedFileRoots.ChildRoot.INCOMING_CIPHERTEXT),
            "capsules/${CAPSULE.toRestString()}/blobs/${blobId.toRestString()}.ciphertext",
        )
    }

    private data class Fixture(
        val senderIdentity: AccountIdentityGenerator.AccountIdentity,
        val recipientIdentity: AccountIdentityGenerator.AccountIdentity,
        val sealer: SecretSealer,
        val recognition: RecognitionManifestContent,
        val senderVerification: SenderIndexBundleSenderVerification,
        val statementBytes: ByteArray,
        val signature: ByteArray,
        val envelopeCiphertext: ByteArray,
        val artifacts: List<Artifact>,
    )

    private class AesGcmSealer : SecretSealer {
        private val key = SecretKeySpec(ByteArray(32) { (it + 1).toByte() }, "AES")
        private val random = SecureRandom()

        override fun seal(plaintext: ByteArray, aad: ByteArray): ByteArray {
            val iv = ByteArray(12).also(random::nextBytes)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
            cipher.updateAAD(aad)
            return iv + cipher.doFinal(plaintext)
        }

        override fun unseal(ciphertext: ByteArray, aad: ByteArray): ByteArray {
            require(ciphertext.size > 12)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, ciphertext.copyOf(12)))
            cipher.updateAAD(aad)
            return cipher.doFinal(ciphertext.copyOfRange(12, ciphertext.size))
        }
    }

    private companion object {
        val OWNER = UserId.parseRest("0198f0a0-0000-7000-8000-00000000e801")
        val OTHER_OWNER = UserId.parseRest("0198f0a0-0000-7000-8000-00000000e802")
        val SENDER = UserId.parseRest("0198f0a0-0000-7000-8000-00000000e803")
        val CAPSULE = CapsuleId.parseRest("0198f0a0-0000-7000-8000-00000000e804")
        val SENDER_BUNDLE = KeyBundleId.parseRest("0198f0a0-0000-7000-8000-00000000e805")
        val RECIPIENT_BUNDLE = KeyBundleId.parseRest("0198f0a0-0000-7000-8000-00000000e806")
        val RECOGNITION_BLOB = BlobId.parseRest("0198f0a0-0000-7000-8000-00000000e807")
        val CONTENT_BLOB = BlobId.parseRest("0198f0a0-0000-7000-8000-00000000e808")
        val PHOTO_0 = BlobId.parseRest("0198f0a0-0000-7000-8000-00000000e809")
        val PHOTO_1 = BlobId.parseRest("0198f0a0-0000-7000-8000-00000000e80a")
        val PHOTO_2 = BlobId.parseRest("0198f0a0-0000-7000-8000-00000000e80b")
    }
}
