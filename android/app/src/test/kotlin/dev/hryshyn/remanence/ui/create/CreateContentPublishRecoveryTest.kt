package dev.hryshyn.remanence.ui.create

import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.RecordingHaptics
import android.content.Context
import androidx.compose.material3.MaterialTheme
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.viewModelScope
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.click
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.printToString
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.capture.ProcessedStill
import dev.hryshyn.remanence.capture.StillProcessor
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import dev.hryshyn.remanence.core.crypto.AccountIdentityGenerator
import dev.hryshyn.remanence.core.data.db.RemanenceLocalDatabase
import dev.hryshyn.remanence.core.data.db.OutboxCapsuleState
import dev.hryshyn.remanence.core.data.fingerprints.SealedFingerprintPersistence
import dev.hryshyn.remanence.core.data.network.DirectoryLookupResult
import dev.hryshyn.remanence.core.data.network.ResolvedHandleSnapshot
import dev.hryshyn.remanence.core.data.network.CapsuleRevokePort
import dev.hryshyn.remanence.core.data.network.CapsuleRevokeResult
import dev.hryshyn.remanence.core.data.network.CapsuleRevokeState
import dev.hryshyn.remanence.core.model.KeyBundleId
import dev.hryshyn.remanence.core.model.NormalizedHandle
import dev.hryshyn.remanence.core.model.CapsuleId
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.core.recognition.FingerprintSide
import dev.hryshyn.remanence.core.recognition.RecognitionProfile
import dev.hryshyn.remanence.auth.SoftwareKekBoundary
import dev.hryshyn.remanence.core.crypto.SenderRetryKeysetWrapper
import dev.hryshyn.remanence.core.data.storage.SenderRetryMaterialStore

/**
 * FIX-STATE-06 regression: content input is observable (typed note echoes,
 * the byte-limit error is visible), the photo picker result flows through THE
 * production sink so the 3..4 gate recomposes, and publishing shows visible
 * progress whose failure returns to CONTENT with every input preserved and a
 * visible retry path.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class CreateContentPublishRecoveryTest {

    /** Internal test dispatcher that cancels after a block returns. */
    private class CancelAfterRunDispatcher : CoroutineDispatcher() {
        private val delegate = Dispatchers.Default
        @Volatile var armed = false
        @Volatile var cancellationRequested = false
        @Volatile var jobSeen = false
        val cancellationObserved = CompletableDeferred<Unit>()

        override fun dispatch(context: kotlin.coroutines.CoroutineContext, block: Runnable) {
            delegate.dispatch(context) {
                block.run()
                if (armed) {
                    cancellationRequested = true
                    context[kotlinx.coroutines.Job]?.let {
                        jobSeen = true
                        it.cancel()
                    }
                    cancellationObserved.complete(Unit)
                }
            }
        }
    }

    @get:Rule
    val composeRule = createComposeRule()

    private val testDispatcher = UnconfinedTestDispatcher()

    private lateinit var database: RemanenceLocalDatabase
    private val viewModelStore = ViewModelStore()
    private var viewModelKey = 0

    private val identity = AccountIdentityGenerator().generate()
    private val userUuid = UUID.fromString("8c111111-2222-4333-8444-555555555555")
    private val bundleUuid = UUID.fromString("8c333333-4444-4555-8666-777777777777")

    private val testKekBoundary = SoftwareKekBoundary()
    private val testAlias = "test-sender-retry-${java.util.UUID.randomUUID()}"
    private lateinit var testWrapper: SenderRetryKeysetWrapper

    private val bridge = dev.hryshyn.remanence.create.MemoryGeneratorBridge()

    @Before
    fun setUp() {
        testKekBoundary.createAes256GcmKey(testAlias)
        testWrapper = SenderRetryKeysetWrapper(testKekBoundary)
        Dispatchers.setMain(testDispatcher)
        val context = ApplicationProvider.getApplicationContext<Context>()
        database = Room.inMemoryDatabaseBuilder(context, RemanenceLocalDatabase::class.java)
            .allowMainThreadQueries()
            .build()
    }

    @After
    fun tearDown() {
        val viewModelJobs = viewModelStore.keys().mapNotNull { key ->
            viewModelStore.get(key)?.viewModelScope?.coroutineContext?.get(Job)
        }
        viewModelStore.clear()
        runBlocking {
            viewModelJobs.forEach { it.join() }
        }
        Dispatchers.resetMain()
        if (::database.isInitialized) database.close()
    }

    private class ScriptedProcessor(private val outcome: ProcessedStill) : StillProcessor {
        override fun process(jpegBytes: ByteArray): ProcessedStill = outcome
    }

    private class RecordingPersistence : SealedFingerprintPersistence {
        val stored = mutableMapOf<String, ByteArray>()
        val decryptIds = mutableListOf<String>()
        val decryptedBuffers = mutableListOf<ByteArray>()
        var counter = 0

        override suspend fun persist(
            capsuleId: String,
            origin: dev.hryshyn.remanence.core.data.db.FingerprintOrigin,
            profileId: String,
            plaintextBytes: ByteArray,
        ): String {
            val id = "fp-${++counter}"
            stored[id] = plaintextBytes.copyOf()
            return id
        }

        override suspend fun hasBaseline(
            capsuleId: String,
            origin: dev.hryshyn.remanence.core.data.db.FingerprintOrigin,
        ): Boolean = stored.isNotEmpty()

        override suspend fun decrypt(fingerprintId: String): ByteArray {
            decryptIds += fingerprintId
            return requireNotNull(stored[fingerprintId]).copyOf().also { decryptedBuffers += it }
        }

        override suspend fun setPreferredOrigin(capsuleId: String, origin: dev.hryshyn.remanence.core.data.db.FingerprintOrigin) = Unit

        override suspend fun deleteBaseline(
            capsuleId: String,
            origin: dev.hryshyn.remanence.core.data.db.FingerprintOrigin,
        ) = Unit
    }

    private class StaticDirectory : RecipientDirectoryPort {
        override suspend fun lookup(rawHandle: String): DirectoryLookupResult =
            DirectoryLookupResult.NotFound
    }

    private class RecordingRevokePort(
        private val result: CapsuleRevokeResult,
    ) : CapsuleRevokePort {
        val calls = mutableListOf<CapsuleId>()

        override suspend fun revoke(
            capsuleId: CapsuleId,
            accessToken: String,
        ): CapsuleRevokeResult {
            calls += capsuleId
            return result
        }
    }

    private fun b64Url(bytes: ByteArray): String =
        com.google.crypto.tink.subtle.Base64.urlSafeEncode(bytes)

    private fun senderIdentity() = SenderIdentitySnapshot(
        userId = userUuid.toString(),
        handle = "mykola",
        activeKeyBundleId = bundleUuid.toString(),
        encryptionPrivateHandle = identity.encryptionPrivateHandle,
        signingPrivateHandle = identity.signingPrivateHandle,
    )

    private fun synthetic(side: FingerprintSide): ProcessedStill.Accepted {
        return ProcessedStill.Accepted(
            profileId = dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.PROFILE_ID,
            serializedBytes = dev.hryshyn.remanence.test.CanonicalSiftFingerprintFixture.bytes(9),
        )
    }

    /** Builds the production surface at the CONTENT step with real crypto. */
    private fun contentStage(
        identityGate: CompletableDeferred<SenderIdentitySnapshot>? = null,
        enqueueUpload: suspend (UserId, CapsuleId) -> Unit = { _, _ -> },
        ioDispatcher: CoroutineDispatcher = testDispatcher,
        revoke: CapsuleRevokePort? = null,
        networkConnected: () -> Boolean = { true },
        accessToken: String? = null,
    ): Triple<CreateViewModel, RecordingPersistence, androidx.compose.ui.test.junit4.ComposeTestRule> {
        val persistence = RecordingPersistence()
        val retryStore = SenderRetryMaterialStore(dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots(stagingDir()))
        val vm = CreateViewModel(
            directory = StaticDirectory(),
            accessTokenProvider = { accessToken },
            identityProvider = {
                if (identityGate != null) identityGate.await() else null
            },
            persistence = persistence,
            outboxStager = dev.hryshyn.remanence.core.data.outbox.CapsuleOutboxStager(database, dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots(stagingDir()), retryStore),
            profile = RecognitionProfile.postcardSiftRootSiftV1(),
            accountScopedFileRoots = dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots(stagingDir()),
            openPhotoSource = { id ->
                dev.hryshyn.remanence.create.PhotoSource {
                    java.io.ByteArrayInputStream(
                        dev.hryshyn.remanence.create.memoryTestJpegForPhotoId(id),
                    )
                }
            },
            frontProcessor = ScriptedProcessor(synthetic(FingerprintSide.FRONT)),
            // C3 authoritative cutover: normalization runs once inside the
            // G4B bind; the publisher consumes bind results through the bridge.
            generatorBridgeProvider = bridge.provider,
            cpuDispatcher = testDispatcher,
            ioDispatcher = ioDispatcher,
            senderRetryKeysetWrapper = testWrapper,
            senderRetryKekAlias = testAlias,
            // Real preview so a candidate can be built and frozen before
            // publishing (the COMPOSE/frozen gate is the production path).
            generatorPreviewLoader = CollageFreezeFixture.previewLoader { id ->
                dev.hryshyn.remanence.create.memoryTestJpegForPhotoId(id)
            },
            enqueueUpload = enqueueUpload,
            outboxCapsuleDao = database.outboxCapsuleDao(),
            capsuleRevoke = revoke,
            networkConnected = networkConnected,
        )
        viewModelStore.put("create-${viewModelKey++}", vm)
        vm.beginSession(1L, userUuid.toString())

        // Walk the production table to CONTENT.
        vm.onResolved(selfSnapshot())
        vm.confirmRecipient()
        awaitStep(vm, CreateViewModel.Step.CONTENT)
        return Triple(vm, persistence, composeRule)
    }

    private fun awaitStep(vm: CreateViewModel, expected: CreateViewModel.Step) {
        val deadline = System.currentTimeMillis() + 10_000
        while (vm.step.value != expected) {
            if (System.currentTimeMillis() > deadline) {
                error("expected $expected, got ${vm.step.value}")
            }
            Thread.sleep(5)
        }
    }

    private fun androidx.compose.ui.test.junit4.ComposeTestRule.scrollToTag(tag: String) {
        try {
            onNodeWithTag(tag).assertIsDisplayed()
        } catch (_: AssertionError) {
            onNodeWithTag(tag).performScrollTo().assertIsDisplayed()
        }
    }

    private fun stagingDir() =
        java.io.File(
            ApplicationProvider.getApplicationContext<Context>().filesDir,
            "content-recovery-staging",
        )

    private fun selfSnapshot() = ResolvedHandleSnapshot(
        userId = UserId(userUuid),
        handle = NormalizedHandle.parse("mykola"),
        keyBundleId = KeyBundleId(bundleUuid),
        suite = "HPKE_X25519_HKDF_SHA256_AES256GCM__ED25519",
        protocolVersion = 1,
        encryptionPublicKeysetB64Url = b64Url(identity.encryptionPublicKeyset),
        signingPublicKeysetB64Url = b64Url(identity.signingPublicKeyset),
        keyBundleStatus = "ACTIVE",
        directoryVersion = "v1",
    )

    private fun promoteToPublished(vm: CreateViewModel) {
        runBlocking {
            val dao = database.outboxCapsuleDao()
            assertEquals(1, dao.beginUploadForOwner(vm.capsuleId, userUuid.toString()))
            assertEquals(1, dao.beginFinalizeForOwner(vm.capsuleId, userUuid.toString()))
            assertEquals(1, dao.markPublishedForOwner(vm.capsuleId, userUuid.toString()))
        }
        awaitStep(vm, CreateViewModel.Step.PUBLISHED)
    }

    // ------------------------------------------------------------------
    // Note input visibility.
    // ------------------------------------------------------------------

    @Test
    @Config(qualifiers = "w390dp-h844dp-xhdpi")
    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    fun contentGuardErrorKeepsHeadingStillAndDraftIntact() = verifyContentError("")

    @Test
    @Config(qualifiers = "ru-w390dp-h844dp-xhdpi")
    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    fun russianContentErrorKeepsHeadingStillAndDraftIntact() = verifyContentError("-ru")

    @Test
    @Config(qualifiers = "uk-w390dp-h844dp-xhdpi")
    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    fun ukrainianContentErrorKeepsHeadingStillAndDraftIntact() = verifyContentError("-uk")

    private fun verifyContentError(localeSuffix: String) {
        val (vm, _, _) = contentStage()
        lateinit var rootView: android.view.View
        composeRule.setContent {
            rootView = androidx.compose.ui.platform.LocalView.current.rootView
            dev.hryshyn.remanence.ui.hold.HoldTheme { CreateScreen(viewModel = vm) }
        }
        fun capture(name: String) {
            composeRule.waitForIdle()
            val semantics = composeRule.onNodeWithTag("create_content_scroll").printToString()
            composeRule.runOnIdle {
                val bitmap = android.graphics.Bitmap.createBitmap(rootView.width, rootView.height,
                    android.graphics.Bitmap.Config.ARGB_8888)
                try {
                    rootView.draw(android.graphics.Canvas(bitmap))
                    val directory = java.io.File("build/t360-review").apply { mkdirs() }
                    java.io.File(directory, "$name.png").outputStream().use {
                        bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it)
                    }
                    java.io.File(directory, "$name-semantics.txt").writeText(semantics)
                } finally { bitmap.recycle() }
            }
        }
        composeRule.runOnIdle { vm.noteEditor.onChange("A draft that must survive retry") }
        val titleBefore = composeRule.onNodeWithTag("create_step_label").fetchSemanticsNode().boundsInRoot
        capture("content$localeSuffix-before-error")
        // Excite the production readiness guard; no bypass of the 3..4 photo gate.
        composeRule.runOnIdle { assertFalse(vm.goToCompose()) }
        composeRule.onNodeWithTag("create_error").assertIsDisplayed()
        capture("content$localeSuffix-after-error")
        assertEquals(titleBefore, composeRule.onNodeWithTag("create_step_label").fetchSemanticsNode().boundsInRoot)
        assertEquals("A draft that must survive retry", vm.noteEditor.text)
        composeRule.onNodeWithTag("create_next").assertIsNotEnabled()
    }

    /**
     * Astra's variant 2: a tray, a text card and a sound card; each card opens
     * its editor in a sheet, and the sound sheet keeps one height across tabs.
     */
    @Test
    @Config(qualifiers = "ru-w390dp-h844dp-xhdpi")
    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    fun contentCardsOpenTheirSheetsAndTheSoundSheetNeverJumps() {
        val (vm, _, _) = contentStage()
        lateinit var rootView: android.view.View
        composeRule.setContent {
            rootView = androidx.compose.ui.platform.LocalView.current.rootView
            dev.hryshyn.remanence.ui.hold.HoldTheme { CreateScreen(viewModel = vm) }
        }
        fun capture(name: String) {
            composeRule.waitForIdle()
            composeRule.runOnIdle {
                val bitmap = android.graphics.Bitmap.createBitmap(rootView.width, rootView.height,
                    android.graphics.Bitmap.Config.ARGB_8888)
                try {
                    rootView.draw(android.graphics.Canvas(bitmap))
                    val directory = java.io.File("build/content-v2").apply { mkdirs() }
                    java.io.File(directory, "$name.png").outputStream().use {
                        bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it)
                    }
                } finally { bitmap.recycle() }
            }
        }
        capture("empty")
        composeRule.onNodeWithTag("create_requirement").assertIsDisplayed()
        composeRule.runOnIdle { vm.addPickedPhotos(listOf("content://p/1", "content://p/2", "content://p/3")) }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("create_requirement").assertDoesNotExist()
        composeRule.onNodeWithTag("create_selection_count").assertTextEquals("3 из 4")

        composeRule.onNodeWithTag("create_text_module").performScrollTo().performClick()
        composeRule.onNodeWithTag("create_note_input").performTextInput("Я всё ещё ношу в кармане тот камешек, который ты нашёл у моря.")
        capture("text-sheet")
        composeRule.onNodeWithTag("create_note_input").performTextInput(" Помнишь наш маленький балкон над булочной? Я снова здесь. Утром всё так же пахнет хлебом и солью, на углу продают ромашки. Я дошла до маяка и села на наши ступеньки. Хочу, чтобы в следующий раз мы смотрели на лодки вместе. Обнимаю.")
        capture("text-sheet-long")
        composeRule.onNodeWithTag("create_text_done").performClick()
        composeRule.onNodeWithTag("create_note_input").assertDoesNotExist()
        composeRule.onNodeWithTag("create_text_preview", useUnmergedTree = true).assertTextContains("камешек", substring = true)
        capture("filled")

        composeRule.onNodeWithTag("create_sound_row").performClick()
        val songFrame = composeRule.onNodeWithTag("create_sound_panel").fetchSemanticsNode().boundsInRoot
        capture("sound-song")
        composeRule.onNodeWithTag("create_sound_voice").performClick()
        composeRule.waitForIdle()
        assertEquals(songFrame, composeRule.onNodeWithTag("create_sound_panel").fetchSemanticsNode().boundsInRoot)
        capture("sound-voice")
        composeRule.onNodeWithTag("create_sound_panel_scrim").performTouchInput { click(androidx.compose.ui.geometry.Offset(centerX, 40f)) }
        composeRule.onNodeWithTag("create_sound_panel").assertDoesNotExist()
    }

    @Test
    fun noteTypingEchoesAndOversizedInputShowsVisibleLimitError() {
        val (vm, _, _) = contentStage()
        composeRule.setContent {
            MaterialTheme { CreateScreen(viewModel = vm) }
        }

        composeRule.onNodeWithTag("create_text_module").performScrollTo().performClick()
        composeRule.onNodeWithTag("create_note_input")
            .performTextInput("dear mama")

        composeRule.runOnIdle {
            // The observable state received the exact typed value.
            assertEquals("dear mama", vm.noteEditor.text)
            assertFalse(vm.noteEditor.limitReached)
        }
        // Oversized candidate is REJECTED whole and the error becomes visible.
        composeRule.runOnIdle {
            assertFalse(vm.noteEditor.onChange("x".repeat(vm.noteEditor.maxBytes + 1)))
        }
        composeRule.waitForIdle()
        val editable = composeRule.onNodeWithTag("create_note_input")
            .fetchSemanticsNode().config
            .getOrNull(androidx.compose.ui.semantics.SemanticsProperties.EditableText)
        val errNodes = composeRule.onAllNodesWithTag("create_note_limit_error")
            .fetchSemanticsNodes().size
        assertTrue(
            "editable=$editable errNodes=$errNodes limit=${vm.noteEditor.limitReached}",
            errNodes > 0,
        )
        composeRule.scrollToTag("create_note_limit_error")
        composeRule.onNodeWithTag("create_note_limit_error").assertIsDisplayed()
        // No photos yet: the explicit Next gate stays closed.
        composeRule.onNodeWithTag("create_next").assertIsNotEnabled()
        assertEquals("dear mama", vm.noteEditor.text)

        // Valid input clears the error again.
        composeRule.runOnIdle { assertTrue(vm.noteEditor.onChange("still dear")) }
        composeRule.waitForIdle()
        assertTrue(
            composeRule.onAllNodesWithTag("create_note_limit_error").fetchSemanticsNodes().isEmpty(),
        )
    }

    // ------------------------------------------------------------------
    // Photo picker sink + 3..4 gate recomposition.
    // ------------------------------------------------------------------

    @Test
    fun pickerResultsFlowThroughTheProductionSinkAndRecomposeTheGate() {
        val (vm, _, _) = contentStage()
        composeRule.setContent {
            MaterialTheme { CreateScreen(viewModel = vm) }
        }

        composeRule.runOnIdle { vm.onPhotosPicked(listOf("a", "b")) }
        composeRule.onNodeWithTag("create_selection_count").assertIsDisplayed()
        composeRule.runOnIdle {
            assertEquals("2 of 4", countText())
            assertFalse(vm.photoSelection.canProceed)
        }
        composeRule.scrollToTag("create_next")
        composeRule.onNodeWithTag("create_next").assertIsNotEnabled()

        composeRule.runOnIdle { vm.onPhotosPicked(listOf("a", "b", "c")) }
        composeRule.runOnIdle {
            assertEquals("3 of 4", countText())
            assertTrue(vm.photoSelection.canProceed)
        }
        composeRule.onNodeWithTag("create_next").assertIsEnabled()

        // Six picked ids cannot exceed four; the gate stays inside 3..4.
        composeRule.runOnIdle { vm.onPhotosPicked(listOf("1", "2", "3", "4", "5", "6")) }
        composeRule.runOnIdle {
            assertEquals(4, vm.photoSelection.selectedIds.size)
            assertEquals("4 of 4", countText())
        }
    }

    private fun countText(): String {
        val node = composeRule.onNodeWithTag("create_selection_count").fetchSemanticsNode()
        return node.config.getOrNull(androidx.compose.ui.semantics.SemanticsProperties.Text)
            ?.joinToString("") { it.text } ?: ""
    }

    @Test
    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    fun failedEnqueueRetriesTheExactDurableCiphertextWithoutSealingAgain() = runBlocking {
        var attempts = 0
        val gate = CompletableDeferred<SenderIdentitySnapshot>().apply { complete(senderIdentity()) }
        val (vm, persistence, _) = contentStage(identityGate = gate, enqueueUpload = { _, _ ->
            attempts++
            if (attempts == 1) throw java.io.IOException("private-hostname")
        })
        vm.onPhotosPicked(listOf("p1", "p2", "p3"))
        CollageFreezeFixture.freezeFirstCandidate(vm)
        assertTrue(vm.goToCompose())
        CreateFrontFixture.attach(vm)
        awaitStep(vm, CreateViewModel.Step.UPLOAD_PENDING)
        val dao = database.outboxCapsuleDao()
        val staged = requireNotNull(dao.getByCapsuleIdAndOwner(vm.capsuleId, userUuid.toString()))
        val reads = persistence.decryptIds.size
        assertEquals(OutboxCapsuleState.ENCRYPTED, staged.state)
        composeRule.setContent { MaterialTheme { CreateScreen(vm) } }
        composeRule.onNodeWithTag("create_retry_upload").performClick()
        composeRule.waitForIdle()
        assertEquals(2, attempts)
        assertEquals(staged, dao.getByCapsuleIdAndOwner(vm.capsuleId, userUuid.toString()))
        assertEquals(reads, persistence.decryptIds.size)
        assertEquals(CreateViewModel.Step.UPLOAD_PENDING, vm.step.value)
        assertTrue(vm.publishError.value == null)
        assertTrue(!vm.uploadRetrying.value)
    }

    // ------------------------------------------------------------------
    // Publishing progress, failure recovery, single side effects.
    // ------------------------------------------------------------------

    @Test
    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    fun publishingShowsProgressAndFailureRecoversToContentPreservingInputs() = runBlocking {
        val gate = CompletableDeferred<SenderIdentitySnapshot>()
        val (vm, _, _) = contentStage(identityGate = gate)
        composeRule.setContent {
            MaterialTheme { CreateScreen(viewModel = vm) }
        }

        composeRule.runOnIdle {
            vm.onPhotosPicked(listOf("p1", "p2", "p3"))
            assertTrue(vm.noteEditor.onChange("recover me"))
        }
        composeRule.waitForIdle()
        // This publisher-failure fixture parks identity resolution, so it
        // supplies an explicitly prepared/frozen collage through the existing
        // test fixture before entering COMPOSE. The real surface preparation
        // and selection path is covered by CreateUiHappyPathTest.
        composeRule.runOnIdle {
            CollageFreezeFixture.freezeFirstCandidate(vm)
            assertTrue(vm.goToCompose())
            CreateFrontFixture.attach(vm)
        }

        composeRule.waitForIdle()
        assertEquals(
            "step=" + vm.step.value +
                " flowError=" + vm.flowError.value +
                " publishError=" + vm.publishError.value,
            CreateViewModel.Step.PUBLISHING,
            vm.step.value,
        )
        composeRule.onNodeWithTag("create_publishing_spinner").assertIsDisplayed()
        composeRule.onNodeWithTag("create_publishing").assertIsDisplayed()

        // A second start during PUBLISHING is refused visibly (no duplicates).
        composeRule.runOnIdle { CreateFrontFixture.attach(vm) }
        composeRule.runOnIdle { assertNotNull(vm.flowError.value) }

        // The gated identity fails: recovery returns to CONTENT with inputs.
        composeRule.runOnIdle { gate.completeExceptionally(java.io.IOException("identity unavailable")) }
        composeRule.waitForIdle()
        assertEquals(CreateViewModel.Step.CONTENT, vm.step.value)
        composeRule.scrollToTag("create_error")
        composeRule.onNodeWithTag("create_error").assertIsDisplayed()
        composeRule.runOnIdle {
            assertTrue(vm.photoSelection.canProceed)
            assertEquals("recover me", vm.noteEditor.text)
            assertEquals(CreateViewModel.Step.CONTENT, vm.step.value)
        }
        // No outbox row was staged by the failed attempt.
        runBlocking {
            assertTrue(database.outboxCapsuleDao().getByCapsuleIdAndOwner(vm.capsuleId, userUuid.toString()) == null)
        }
        Unit
    }

    @Test
    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    fun cancellationAtFrontDecryptReturnWipesOwnedBuffer() = runBlocking {
        val gate = CompletableDeferred<SenderIdentitySnapshot>().apply { complete(senderIdentity()) }
        val ioDispatcher = CancelAfterRunDispatcher()
        val (vm, persistence, _) = contentStage(
            identityGate = gate,
            ioDispatcher = ioDispatcher,
        )
        vm.onPhotosPicked(listOf("p1", "p2", "p3"))
        CollageFreezeFixture.freezeFirstCandidate(vm)

        ioDispatcher.armed = true
        assertTrue(vm.goToCompose())
        CreateFrontFixture.attach(vm)
        val deadline = System.currentTimeMillis() + 10_000
        while (persistence.decryptedBuffers.isEmpty() && System.currentTimeMillis() < deadline) {
            Thread.sleep(5)
        }
        assertTrue("decrypt must return before cancellation", persistence.decryptedBuffers.isNotEmpty())
        runBlocking { withTimeout(10_000) { ioDispatcher.cancellationObserved.await() } }
        assertTrue(ioDispatcher.cancellationRequested)
        assertTrue(ioDispatcher.jobSeen)
        while (persistence.decryptedBuffers.any { bytes -> bytes.any { it != 0.toByte() } } &&
            System.currentTimeMillis() < deadline) {
            Thread.sleep(5)
        }
        assertTrue(persistence.decryptedBuffers.all { bytes -> bytes.all { it == 0.toByte() } })
    }

    @Test
    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    fun publishedScreenConfirmsAndRendersHonestRevokeSuccess() = runBlocking {
        val capsuleId = CapsuleId.parseRest("0198f0a0-0000-7000-8000-00000000ca01")
        val revoke = RecordingRevokePort(
            CapsuleRevokeResult.Success(
                dev.hryshyn.remanence.core.data.network.CapsuleRevoke(
                    capsuleId,
                    CapsuleRevokeState.REVOKED,
                    isReplay = true,
                ),
                httpStatus = 200,
            ),
        )
        val (vm, _, _) = contentStage(
            identityGate = CompletableDeferred<SenderIdentitySnapshot>().apply { complete(senderIdentity()) },
            revoke = revoke,
            accessToken = "test-token",
        )
        vm.onPhotosPicked(listOf("p1", "p2", "p3"))
        CollageFreezeFixture.freezeFirstCandidate(vm)
        // ADR-018: publish with no note (non-empty notes are typed unsupported).
        assertTrue(vm.goToCompose())
        CreateFrontFixture.attach(vm)
        awaitStep(vm, CreateViewModel.Step.UPLOAD_PENDING)
        promoteToPublished(vm)

        val haptics = RecordingHaptics()
        composeRule.setContent { haptics.Provide { MaterialTheme { CreateScreen(viewModel = vm) } } }
        composeRule.onNodeWithTag("create_published_home").assertIsDisplayed().assertIsEnabled()
        composeRule.runOnIdle { assertEquals(listOf(HapticCue.StampPress), haptics.cues) }
        composeRule.onNodeWithTag("create_revoke_button").assertIsDisplayed().assertIsEnabled().performClick()
        composeRule.onNodeWithTag("create_revoke_confirm").assertIsDisplayed().performClick()
        composeRule.waitForIdle()

        assertEquals(1, revoke.calls.size)
        assertEquals(vm.capsuleId, revoke.calls.single().toRestString())
        composeRule.onNodeWithTag("create_revoke_success").assertIsDisplayed()
        assertEquals(listOf(HapticCue.StampPress), haptics.cues)
        composeRule.onNodeWithTag("create_revoke_success")
            .assertTextContains("their copy stays with them", substring = true)
        // The cancelled outcome replaces the "now mail the paper" block entirely.
        composeRule.onNodeWithTag("create_cancelled").assertIsDisplayed().assertTextContains("sending cancelled")
        composeRule.onNodeWithTag("create_published").assertDoesNotExist()
        composeRule.onNodeWithTag("create_revoke_button").assertDoesNotExist()
        composeRule.onNodeWithTag("create_published_home").assertIsDisplayed()
        assertEquals(CreateViewModel.Step.PUBLISHED, vm.step.value)
        assertEquals(OutboxCapsuleState.PUBLISHED, database.outboxCapsuleDao().getByCapsuleIdAndOwner(vm.capsuleId, userUuid.toString())!!.state)
    }

    private fun awaitTerminal(vm: CreateViewModel) {
        val deadline = System.currentTimeMillis() + 10_000
        while (vm.step.value == CreateViewModel.Step.PUBLISHING) {
            if (System.currentTimeMillis() > deadline) error("publish did not terminate")
            Thread.sleep(10)
        }
    }

}
