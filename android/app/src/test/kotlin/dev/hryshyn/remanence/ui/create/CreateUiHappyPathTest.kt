package dev.hryshyn.remanence.ui.create

import android.content.Context
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.foundation.layout.fillMaxSize
import dev.hryshyn.remanence.ui.hold.HoldTheme
import dev.hryshyn.remanence.session.*
import dev.hryshyn.remanence.auth.AtomicRegistrationContent
import dev.hryshyn.remanence.auth.AtomicPhase
import dev.hryshyn.remanence.auth.AtomicView
import dev.hryshyn.remanence.ui.auth.AccessPage
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.hryshyn.remanence.capture.CapturePermissionStep
import dev.hryshyn.remanence.capture.FakeStillCameraAdapter
import dev.hryshyn.remanence.capture.ProcessedStill
import dev.hryshyn.remanence.capture.StillCameraAdapter
import dev.hryshyn.remanence.capture.StillProcessor
import java.util.UUID
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import dev.hryshyn.remanence.core.crypto.AccountIdentityGenerator
import dev.hryshyn.remanence.core.data.db.RemanenceLocalDatabase
import dev.hryshyn.remanence.core.data.db.OutboxCapsuleState
import dev.hryshyn.remanence.core.data.fingerprints.SealedFingerprintPersistence
import dev.hryshyn.remanence.core.data.network.DirectoryLookupResult
import dev.hryshyn.remanence.core.data.network.ResolvedHandleSnapshot
import dev.hryshyn.remanence.core.model.KeyBundleId
import dev.hryshyn.remanence.core.model.NormalizedHandle
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.core.recognition.FingerprintSide
import dev.hryshyn.remanence.core.recognition.RecognitionProfile
import dev.hryshyn.remanence.auth.SoftwareKekBoundary
import dev.hryshyn.remanence.core.crypto.SenderRetryKeysetWrapper
import dev.hryshyn.remanence.core.data.storage.SenderRetryMaterialStore

/**
 * FIX-STATE-08 (A): the create happy path driven through the REAL production
 * UI - typed handle lookup, explicit confirmation, FRONT capture through the
 * camera adapter seam, three photos via the production picker sink, note
 * input, publish - ending UPLOAD_PENDING with the capsule staged in the
 * durable outbox. No ViewModel method is called that the UI itself would not
 * call.
 */
private fun synthetic(side: FingerprintSide): ProcessedStill.Accepted {
    return ProcessedStill.Accepted(
        profileId = dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.PROFILE_ID,
        serializedBytes = dev.hryshyn.remanence.test.CanonicalSiftFingerprintFixture.bytes(5),
    )
}

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-mdpi")
class CreateUiHappyPathTest {

    @get:Rule
    val composeRule = createComposeRule()

    private val testDispatcher = UnconfinedTestDispatcher()

    private lateinit var database: RemanenceLocalDatabase

    private val identity = AccountIdentityGenerator().generate()
    private val userUuid = UUID.fromString("9a111111-2222-4333-8444-555555555555")
    private val bundleUuid = UUID.fromString("9a333333-4444-4555-8666-777777777777")

    private val testKekBoundary = SoftwareKekBoundary()
    private val testAlias = "test-sender-retry-${java.util.UUID.randomUUID()}"
    private lateinit var testWrapper: SenderRetryKeysetWrapper

    private val bridge = dev.hryshyn.remanence.create.MemoryGeneratorBridge()
    private val ownedViewModels = androidx.lifecycle.ViewModelStore()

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
        ownedViewModels.clear()
        Dispatchers.resetMain()
        if (::database.isInitialized) database.close()
    }

    private fun selfSnapshot() = ResolvedHandleSnapshot(
        userId = UserId(userUuid),
        handle = NormalizedHandle.parse("mykola"),
        keyBundleId = KeyBundleId(bundleUuid),
        suite = "HPKE_X25519_HKDF_SHA256_AES256GCM__ED25519",
        protocolVersion = 1,
        encryptionPublicKeysetB64Url =
            com.google.crypto.tink.subtle.Base64.urlSafeEncode(identity.encryptionPublicKeyset),
        signingPublicKeysetB64Url =
            com.google.crypto.tink.subtle.Base64.urlSafeEncode(identity.signingPublicKeyset),
        keyBundleStatus = "ACTIVE",
        directoryVersion = "v1",
    )

    private inner class SelfDirectory : RecipientDirectoryPort {
        override suspend fun lookup(rawHandle: String): DirectoryLookupResult =
            DirectoryLookupResult.Found(selfSnapshot())
    }

    private class AcceptingProcessor : StillProcessor {
        override fun process(jpegBytes: ByteArray): ProcessedStill = synthetic(FingerprintSide.FRONT)
    }


    private class RecordingPersistence : SealedFingerprintPersistence {
        val stored = mutableMapOf<String, ByteArray>()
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

        override suspend fun decrypt(fingerprintId: String): ByteArray =
            requireNotNull(stored[fingerprintId]).copyOf()

        override suspend fun setPreferredOrigin(capsuleId: String, origin: dev.hryshyn.remanence.core.data.db.FingerprintOrigin) = Unit

        override suspend fun deleteBaseline(
            capsuleId: String,
            origin: dev.hryshyn.remanence.core.data.db.FingerprintOrigin,
        ) = Unit
    }

    @Test
    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    fun fullCreateHappyPathThroughTheRealSurfaceEndsUploadPending() = runBlocking {
        val persistence = RecordingPersistence()
        val retryStore = SenderRetryMaterialStore(dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots(stagingDir()))
        val vm = CreateViewModel(
            directory = SelfDirectory(),
            accessTokenProvider = { "test-token" },
            identityProvider = {
                SenderIdentitySnapshot(
                    userId = userUuid.toString(),
                    handle = "mykola",
                    activeKeyBundleId = bundleUuid.toString(),
                    encryptionPrivateHandle = identity.encryptionPrivateHandle,
                    signingPrivateHandle = identity.signingPrivateHandle,
                )
            },
            persistence = persistence,
            outboxStager = dev.hryshyn.remanence.core.data.outbox.CapsuleOutboxStager(database, dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots(stagingDir()), retryStore),
            profile = RecognitionProfile.postcardSiftRootSiftV1(),
            accountScopedFileRoots = dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots(stagingDir()),
            openPhotoSource = { id ->
                dev.hryshyn.remanence.create.PhotoSource {
                    java.io.ByteArrayInputStream(
                        happyPathOriginal(id),
                    )
                }
            },
            frontProcessor = AcceptingProcessor(),
            generatorBridgeProvider = bridge.provider,
            // ADR-018: the real preview host measures the note on-device and
            // reports the fitted plan to the VM through onPreviewMeasured.
            // Production preview loader (not the lambda form): it retains the
            // originals through OriginalRetainSinkHost, which is what the
            // shared AndroidCollageCropSource analysis cache reads. Without
            // retention the chooser gets the typed "crop analysis is not
            // available" notice instead of candidates. Dimensions come from the
            // same GeneratorExifDecoder the publish preread uses.
            generatorPreviewLoader = dev.hryshyn.remanence.create.DefaultGeneratorPreviewLoader(
                openSource = { id ->
                    dev.hryshyn.remanence.create.PhotoSource {
                        java.io.ByteArrayInputStream(
                            happyPathOriginal(id),
                        )
                    }
                },
                decoder = dev.hryshyn.remanence.create.GeneratorSourceBinding.PhotoDecoderPort { bytes ->
                    val upright = dev.hryshyn.remanence.create.GeneratorExifDecoder.decodeUpright(bytes)
                    dev.hryshyn.remanence.create.GeneratorSourceBinding.UprightPhoto(
                        upright.widthPx,
                        upright.heightPx,
                    )
                },
                normalizer = dev.hryshyn.remanence.create.PhotoNormalizerPort { bytes ->
                    val upright = dev.hryshyn.remanence.create.GeneratorExifDecoder.decodeUpright(bytes)
                    dev.hryshyn.remanence.create.NormalizedPhotoDto(bytes.copyOf(), upright.widthPx, upright.heightPx)
                },
            ),
            cpuDispatcher = testDispatcher,
            ioDispatcher = testDispatcher,
            senderRetryKeysetWrapper = testWrapper,
            senderRetryKekAlias = testAlias,
            enqueueUpload = { _, _ -> },
            // Real production crop source (fake detector runtimes): without a
            // factory the chooser receives the fail-closed null source and
            // never materialises candidates for the real surface to freeze.
            collageSourceFactory = testCollageSourceFactory(),
        )
        vm.beginSession(1L, userUuid.toString())
        ownedViewModels.put("create", vm)

        // Real route controller carries Make through a synthetic successful setup.
        // This is routing/Compose evidence, not provider or server acceptance.
        var resolved: SessionState = SessionState.SignedOut
        val root = RootViewModel(object : SessionStateResolver {
            override suspend fun bootstrap() = resolved
            override suspend fun logout() = SessionState.SignedOut
        })
        ownedViewModels.put("root", root)
        root.requestHomeIntent(HomeIntent.MAKE)
        var verifications = 0
        lateinit var rendered: android.view.View

        val live = AtomicReference<FakeStillCameraAdapter?>(null)
        composeRule.setContent {
            rendered = LocalView.current.rootView
            val auth by root.authState.collectAsState()
            val destination by root.destination.collectAsState()
            HoldTheme { Surface(Modifier.fillMaxSize()) {
            RootScreen(auth, destination, authenticationContent = {
                AccessPage(onBack = root::cancelHomeIntent) {
                    AtomicRegistrationContent(AtomicView(AtomicPhase.VERIFY_REQUIRED, handle = "mykola"), "mykola",
                        {}, {}, {}, {}, {}, {}, {}, {}, false, onVerify = {
                            verifications++
                            resolved = SessionState.Active(userUuid.toString(), "mykola", true, true)
                            root.onSessionEstablished()
                        }) { _, _ -> }
                }
            }, homeContent = {}, createContent = { CreateScreen(
                    viewModel = vm,
                    adapterFactory = {
                        FakeStillCameraAdapter().also { live.set(it) }
                    },
                    requestPermissionOnAttach = false,
                ) }, onExitFlow = root::returnToHome)
            } }
        }

        fun capture(name: String) {
            composeRule.mainClock.advanceTimeBy(300)
            composeRule.waitForIdle()
            composeRule.runOnIdle {
                val bitmap = android.graphics.Bitmap.createBitmap(rendered.width, rendered.height, android.graphics.Bitmap.Config.ARGB_8888)
                rendered.draw(android.graphics.Canvas(bitmap))
                val target = java.io.File("build/t454-pixels/$name.png"); target.parentFile?.mkdirs()
                target.outputStream().use { bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
                bitmap.recycle()
            }
        }
        capture("en-make-setup")
        composeRule.onNodeWithTag("atomic_verify").performClick()
        assertEquals(1, verifications)
        assertEquals(dev.hryshyn.remanence.ui.navigation.AppDestination.Create, root.destination.value)
        capture("en-make-handoff-recipient")

        fun readyCamera() {
            composeRule.waitForIdle()
            composeRule.runOnIdle { live.get()?.emitReady() }
            composeRule.waitForIdle()
        }

        fun scroll(tag: String) {
            try {
                composeRule.onNodeWithTag(tag).assertIsDisplayed()
            } catch (_: AssertionError) {
                composeRule.onNodeWithTag(tag).performScrollTo().assertIsDisplayed()
            }
        }

        // 1) Lookup the recipient handle.
        scroll("create_handle_input")
        composeRule.onNodeWithTag("create_handle_input").performTextInput("mykola")
        composeRule.onNodeWithTag("create_lookup_button").performClick()
        composeRule.waitForIdle()

        // 2) Explicit confirmation of the resolved snapshot.
        capture("en-recipient-confirmation")
        composeRule.onNodeWithTag("confirm_button").performClick()
        composeRule.waitUntil(timeoutMillis = 2_000) { vm.step.value == CreateViewModel.Step.CONTENT }

        // 4) Content: three photos via THE production sink + note input.
        scroll("create_pick_photos")
        composeRule.runOnIdle { vm.onPhotosPicked(listOf("u1", "u2", "u3")) }
        composeRule.onNodeWithTag("create_text_module").performScrollTo().performClick()
        composeRule.onNodeWithTag("create_note_input").performTextInput("dear mama")
        composeRule.onNodeWithTag("create_text_done").performClick()
        // Let the preview host measure the note and report the fitted plan.
        composeRule.waitForIdle()

        // 5) Candidates are prepared while the content remains visible.
        capture("en-compose-content")
        // Crossing Next must land on an already drawable expression.
        scroll("create_next")
        composeRule.onNodeWithTag("create_next")
            .assertIsEnabled()
            .performClick()
        composeRule.waitUntil(timeoutMillis = 10_000) {
            vm.step.value == CreateViewModel.Step.COMPOSE || vm.collageChoices.notice != null
        }
        assertTrue(
            "candidates must be ready before COMPOSE, notice=${vm.collageChoices.notice} " +
                "log=${org.robolectric.shadows.ShadowLog.getLogs().filter { it.tag.startsWith("Collage") }.map { it.msg }} " +
                "preview=${vm.generatorPreview.value} cropSource=${vm.collageCropSource != null}",
            vm.collageChoices.candidates.isNotEmpty(),
        )
        composeRule.runOnIdle { assertEquals(CreateViewModel.Step.COMPOSE, vm.step.value) }
        capture("en-compose-choices")
        composeRule.onNodeWithTag("collage_select").assertIsDisplayed().performClick()
        composeRule.runOnIdle { assertTrue(vm.frozenCollageSelection != null) }
        composeRule.onNodeWithTag("create_compose_continue").assertIsDisplayed().performClick()
        capture("en-compose-confirmed")

        // 6) Publish the frozen choice. On the bounded COMPOSE viewport the
        // footer is reachable without scrolling (B1 fit requirement).
        composeRule.onNodeWithTag("create_publish")
            .assertIsDisplayed()
            .performClick()

        // 7) Attaching opens the camera last: the front, through the camera seam,
        // attaches the composed postcard.
        composeRule.waitUntil(timeoutMillis = 2_000) { vm.step.value == CreateViewModel.Step.FRONT }
        composeRule.runOnIdle {
            vm.frontAttempt.onPermissionResolved(CapturePermissionStep.Granted)
        }
        readyCamera()
        scroll("capture_shutter_front")
        val steps = java.util.concurrent.CopyOnWriteArrayList<CreateViewModel.Step>()
        val watcher = kotlinx.coroutines.CoroutineScope(Dispatchers.Unconfined).launch { vm.step.collect { steps += it } }
        composeRule.onNodeWithTag("capture_shutter_front").performClick()
        composeRule.runOnIdle { live.get()!!.deliverFrame("front-frame".toByteArray()) }
        composeRule.waitForIdle()
        // Publishing starts from the camera: the chooser never comes back, not for one frame.
        composeRule.onNodeWithTag("compose_art_space").assertDoesNotExist()
        composeRule.waitUntil(timeoutMillis = 10_000) {
            vm.step.value != CreateViewModel.Step.COMPOSE && vm.step.value != CreateViewModel.Step.FRONT
        }

        watcher.cancel()
        assertEquals(CreateViewModel.Step.FRONT, steps.first())
        assertEquals(CreateViewModel.Step.PUBLISHING, steps[1])
        assertTrue("bounced through $steps", CreateViewModel.Step.COMPOSE !in steps)

        // Durable staging completes on Room's own executors; await terminal.
        val deadline = System.currentTimeMillis() + 10_000
        while (vm.step.value == CreateViewModel.Step.PUBLISHING) {
            if (System.currentTimeMillis() > deadline) {
                error(
                    "publish never terminated; publishError=" + vm.publishError.value +
                        " flowError=" + vm.flowError.value,
                )
            } // bounded await: Room executors are not under the test clock
            Thread.sleep(20)
        }
        composeRule.waitForIdle()
        assertEquals(
            "publishError=" + vm.publishError.value + " flowError=" + vm.flowError.value,
            CreateViewModel.Step.UPLOAD_PENDING,
            vm.step.value,
        )
        composeRule.onNodeWithTag("create_upload_pending").assertIsDisplayed()

        val row = database.outboxCapsuleDao().getByCapsuleIdAndOwner(vm.capsuleId, userUuid.toString())
        assertTrue(row != null)
        assertEquals(OutboxCapsuleState.ENCRYPTED, row!!.state)
        // FRONT is the only baseline.
        assertEquals(1, persistence.stored.size)
        Unit
    }

    /** Real fixture dimensions match the shared 1000x1000 detector image. */
    private fun happyPathOriginal(id: String): ByteArray {
        val bitmap = android.graphics.Bitmap.createBitmap(1000, 1000, android.graphics.Bitmap.Config.ARGB_8888)
        try {
            bitmap.eraseColor(when (id) {
                "u1" -> android.graphics.Color.rgb(180, 90, 60)
                "u2" -> android.graphics.Color.rgb(60, 140, 160)
                else -> android.graphics.Color.rgb(120, 90, 180)
            })
            return java.io.ByteArrayOutputStream().use { output ->
                check(bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 95, output))
                output.toByteArray()
            }
        } finally {
            bitmap.recycle()
        }
    }

    private fun stagingDir() =
        java.io.File(
            ApplicationProvider.getApplicationContext<Context>().filesDir,
            "ui-happy-staging",
        )

    private fun sha256Hex(bytes: ByteArray): String =
        java.security.MessageDigest.getInstance("SHA-256")
            .digest(bytes).joinToString("") { "%02x".format(it) }
}
