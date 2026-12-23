package dev.hryshyn.remanence.ui.create

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.requiredHeight
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertContentDescriptionContains
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.printToString
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.auth.SoftwareKekBoundary
import dev.hryshyn.remanence.capture.ProcessedStill
import dev.hryshyn.remanence.capture.StillProcessor
import dev.hryshyn.remanence.core.crypto.SenderRetryKeysetWrapper
import dev.hryshyn.remanence.core.data.db.FingerprintOrigin
import dev.hryshyn.remanence.core.data.db.RemanenceLocalDatabase
import dev.hryshyn.remanence.core.data.fingerprints.SealedFingerprintPersistence
import dev.hryshyn.remanence.core.data.network.DirectoryLookupResult
import dev.hryshyn.remanence.core.data.network.MusicTrackHit
import dev.hryshyn.remanence.core.data.network.ResolvedHandleSnapshot
import dev.hryshyn.remanence.core.data.outbox.CapsuleOutboxStager
import dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots
import dev.hryshyn.remanence.core.data.storage.SenderRetryMaterialStore
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.core.model.KeyBundleId
import dev.hryshyn.remanence.core.model.NormalizedHandle
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.core.crypto.AccountIdentityGenerator
import dev.hryshyn.remanence.core.recognition.FingerprintSide
import dev.hryshyn.remanence.core.recognition.RecognitionProfile
import dev.hryshyn.remanence.create.DefaultGeneratorPreviewLoader
import dev.hryshyn.remanence.create.GeneratorSourceBinding
import dev.hryshyn.remanence.create.NormalizedPhotoDto
import dev.hryshyn.remanence.create.PhotoNormalizerPort
import dev.hryshyn.remanence.create.PhotoSource
import dev.hryshyn.remanence.ui.collage.AndroidCollageCropSource
import dev.hryshyn.remanence.ui.collage.CollageAnalysis
import dev.hryshyn.remanence.ui.collage.CropTransform
import dev.hryshyn.remanence.ui.collage.FixedFrameCropCorrection
import dev.hryshyn.remanence.ui.collage.NormalizedCrop
import dev.hryshyn.remanence.ui.collage.analysis.FieldStageImage
import dev.hryshyn.remanence.ui.collage.analysis.FieldStageMaps
import dev.hryshyn.remanence.ui.collage.analysis.FieldStageRunner
import dev.hryshyn.remanence.ui.collage.analysis.FieldStageRuntime
import dev.hryshyn.remanence.ui.collage.analysis.ModelAssetSource
import dev.hryshyn.remanence.ui.collage.analysis.NanoDetImage
import dev.hryshyn.remanence.ui.collage.analysis.NanoDetRunner
import dev.hryshyn.remanence.ui.collage.analysis.NanoDetRuntime
import dev.hryshyn.remanence.ui.collage.analysis.YuNetConfig
import dev.hryshyn.remanence.ui.collage.analysis.YuNetImage
import dev.hryshyn.remanence.ui.collage.analysis.YuNetPass
import dev.hryshyn.remanence.ui.collage.analysis.YuNetRunner
import dev.hryshyn.remanence.ui.collage.analysis.YuNetRuntime
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.nio.file.Files
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * T002 production cutover at the screen level: the normal content step mounts
 * the real collage chooser (never `GeneratorBer1PreviewHost`, never
 * `generator_preview_*` tags), an explicit Select tap freezes the displayed
 * candidate, and a missing source renders the typed notice with no canvas.
 * Fake runners stand in for natives; no device execution is claimed.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CreateScreenCollageChooserTest {

    @get:Rule
    val composeRule = createComposeRule()

    private val testDispatcher = UnconfinedTestDispatcher()

    private val senderUserUuid = UUID.fromString("ae111111-2222-4333-8444-555555555555")
    private val senderBundleUuid = UUID.fromString("ae333333-4444-4555-8666-777777777777")
    private val senderIdentity = AccountIdentityGenerator().generate()

    private lateinit var database: RemanenceLocalDatabase
    private lateinit var stagingDir: File
    private lateinit var outboxDir: File

    private val testKekBoundary = SoftwareKekBoundary()
    private val testAlias = "test-screen-chooser-${UUID.randomUUID()}"
    private lateinit var testWrapper: SenderRetryKeysetWrapper

    @Before
    fun setUp() {
        testKekBoundary.createAes256GcmKey(testAlias)
        testWrapper = SenderRetryKeysetWrapper(testKekBoundary)
        Dispatchers.setMain(testDispatcher)
        val context = ApplicationProvider.getApplicationContext<Context>()
        // The back reads its stamps off the main thread; have them parsed before it is first shown.
        dev.hryshyn.remanence.ui.capsule.PostcardStamps.art(context.assets)
        database = Room.inMemoryDatabaseBuilder(context, RemanenceLocalDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        stagingDir = File(context.filesDir, "screen-chooser-staging").apply { mkdirs() }
        outboxDir = File(context.filesDir, "screen-chooser-outbox")
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
        if (::database.isInitialized) database.close()
        stagingDir.deleteRecursively()
        outboxDir.deleteRecursively()
    }

    private class StubPersistence : SealedFingerprintPersistence {
        override suspend fun persist(
            capsuleId: String,
            origin: FingerprintOrigin,
            profileId: String,
            plaintextBytes: ByteArray,
        ): String = "fp-1"

        override suspend fun hasBaseline(capsuleId: String, origin: FingerprintOrigin): Boolean = false

        override suspend fun decrypt(fingerprintId: String): ByteArray = ByteArray(0)

        override suspend fun setPreferredOrigin(capsuleId: String, origin: FingerprintOrigin) = Unit

        override suspend fun deleteBaseline(capsuleId: String, origin: FingerprintOrigin) = Unit
    }

    private class Accepting(private val side: FingerprintSide) : StillProcessor {
        override fun process(jpegBytes: ByteArray): ProcessedStill = ProcessedStill.Accepted(
            profileId = dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.PROFILE_ID,
            serializedBytes = dev.hryshyn.remanence.test.CanonicalSiftFingerprintFixture.bytes(6),
        )
    }

    private class FakeAsset(val bytes: ByteArray) : ModelAssetSource {
        override val sha256: String =
            MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        override val byteSize: Long = bytes.size.toLong()
        override val maxBytes: Long = bytes.size.toLong() + 16
        override fun open(): InputStream = ByteArrayInputStream(bytes)
    }

    private class FakeFieldRuntime : FieldStageRuntime {
        override fun analyze(image: FieldStageImage): FieldStageMaps {
            val cells = CollageAnalysis.GRID_SIZE * CollageAnalysis.GRID_SIZE
            return FieldStageMaps(
                sourceWidth = image.width,
                sourceHeight = image.height,
                saliency = DoubleArray(cells) { 1.0 },
                edgeEnergy = DoubleArray(cells) { 1.0 },
                contrast = DoubleArray(cells) { 1.0 },
                tips = DoubleArray(cells) { 1.0 },
                tipBoxes = emptyList(),
            )
        }

        override fun close() = Unit
    }

    private class FakeNanoRuntime : NanoDetRuntime {
        override fun load(modelPath: String) = Unit

        override fun forward(image: NanoDetImage): List<dev.hryshyn.remanence.ui.collage.NanoDetHead> {
            val n = 36
            return listOf(
                dev.hryshyn.remanence.ui.collage.NanoDetHead(
                    "cls",
                    intArrayOf(n, dev.hryshyn.remanence.ui.collage.NanoDetDecoder.CLASS_COUNT),
                    FloatArray(n * dev.hryshyn.remanence.ui.collage.NanoDetDecoder.CLASS_COUNT),
                ),
                dev.hryshyn.remanence.ui.collage.NanoDetHead(
                    "reg",
                    intArrayOf(n, dev.hryshyn.remanence.ui.collage.NanoDetDecoder.REG_CHANNELS),
                    FloatArray(n * dev.hryshyn.remanence.ui.collage.NanoDetDecoder.REG_CHANNELS),
                ),
            )
        }

        override fun close() = Unit
    }

    private class FakeYuNetRuntime : YuNetRuntime {
        override fun load(modelPath: String, config: YuNetConfig) = Unit

        override fun detect(image: YuNetImage, longEdge: Int): YuNetPass {
            val values = FloatArray(15)
            // Centered 128px face on the 1000x1000 stub: the previous
            // corner box (64,64) made EVERY zoom>1 window fail the
            // solver's 0.12 face-margin gate, so no reseal test could pass.
            // Centered keeps zoom>1 corrections solver-acceptable while
            // all production guards stay intact.
            values[0] = 436f
            values[1] = 436f
            values[2] = 128f
            values[3] = 128f
            values[14] = 0.9f
            return YuNetPass(image.width, image.height, 15, listOf(values))
        }

        override fun close() = Unit
    }

    private fun realJpeg(): ByteArray {
        val bitmap = Bitmap.createBitmap(8, 8, Bitmap.Config.ARGB_8888)
        bitmap.eraseColor(0xFF336699.toInt())
        return ByteArrayOutputStream().use { stream ->
            assertTrue(bitmap.compress(Bitmap.CompressFormat.JPEG, 90, stream))
            bitmap.recycle()
            stream.toByteArray()
        }
    }

    private fun selfSnapshot() = ResolvedHandleSnapshot(
        userId = UserId(senderUserUuid),
        handle = NormalizedHandle.parse("mykola"),
        keyBundleId = KeyBundleId(senderBundleUuid),
        suite = "HPKE_X25519_HKDF_SHA256_AES256GCM__ED25519",
        protocolVersion = 1,
        encryptionPublicKeysetB64Url = com.google.crypto.tink.subtle.Base64.urlSafeEncode(
            senderIdentity.encryptionPublicKeyset,
        ),
        signingPublicKeysetB64Url = com.google.crypto.tink.subtle.Base64.urlSafeEncode(
            senderIdentity.signingPublicKeyset,
        ),
        keyBundleStatus = "ACTIVE",
        directoryVersion = "v1",
    )

    private fun viewModel(
        originals: Map<String, ByteArray>,
        withFactory: Boolean,
        candidateBuildGate: CompletableDeferred<Unit>? = null,
        candidateBuildEntered: CompletableDeferred<Unit>? = null,
        artworkResolver: dev.hryshyn.remanence.core.data.network.MusicArtworkResolver? = null,
    ): CreateViewModel {
        val loader = DefaultGeneratorPreviewLoader(
            openSource = { pickerId ->
                PhotoSource { ByteArrayInputStream(originals.getValue(pickerId)) }
            },
            decoder = GeneratorSourceBinding.PhotoDecoderPort {
                GeneratorSourceBinding.UprightPhoto(1000, 1000)
            },
            normalizer = PhotoNormalizerPort {
                NormalizedPhotoDto(realJpeg(), 8, 8)
            },
        )
        val retryStore = SenderRetryMaterialStore(AccountScopedFileRoots(outboxDir))
        return CreateViewModel(
            directory = RecipientDirectoryPort { DirectoryLookupResult.Found(selfSnapshot()) },
            accessTokenProvider = { null },
            identityProvider = {
                candidateBuildEntered?.complete(Unit)
                candidateBuildGate?.await()
                SenderIdentitySnapshot(
                    userId = senderUserUuid.toString(),
                    handle = "mykola",
                    activeKeyBundleId = senderBundleUuid.toString(),
                    encryptionPrivateHandle = senderIdentity.encryptionPrivateHandle,
                    signingPrivateHandle = senderIdentity.signingPrivateHandle,
                )
            },
            persistence = StubPersistence(),
            outboxStager = CapsuleOutboxStager(
                database,
                AccountScopedFileRoots(outboxDir),
                retryStore,
            ),
            profile = RecognitionProfile.postcardSiftRootSiftV1(),
            accountScopedFileRoots = AccountScopedFileRoots(stagingDir),
            openPhotoSource = { PhotoSource { ByteArrayInputStream(ByteArray(8)) } },
            frontProcessor = Accepting(FingerprintSide.FRONT),
            generatorPreviewLoader = loader,
            cpuDispatcher = testDispatcher,
            ioDispatcher = testDispatcher,
            senderRetryKeysetWrapper = testWrapper,
            senderRetryKekAlias = testAlias,
            enqueueUpload = { _, _ -> },
            musicArtworkResolver = artworkResolver,
            collageSourceFactory = if (withFactory) {
                CollageCropSourceFactory { holder ->
                    AndroidCollageCropSource(
                        bytesSource = holder.asUprightBytesSource(),
                        imageDecoder = { bytes ->
                            assertTrue("analysis must receive a selected ORIGINAL, never preview JPEG",
                                originals.values.any { it.contentEquals(bytes) })
                            FieldStageImage(1000, 1000, IntArray(1_000_000) { 0xFF336699.toInt() })
                        },
                        fieldRunner = FieldStageRunner(FakeFieldRuntime()),
                        nanoDetRunner = NanoDetRunner(
                            FakeAsset(ByteArray(32) { 1 }),
                            FakeNanoRuntime(),
                            Files.createTempDirectory("screen-nano").toFile(),
                        ),
                        yuNetRunner = YuNetRunner(
                            FakeAsset(ByteArray(32) { 2 }),
                            FakeYuNetRuntime(),
                            Files.createTempDirectory("screen-yunet").toFile(),
                        ),
                    )
                }
            } else {
                null
            },
        )
    }

    private fun driveToContent(vm: CreateViewModel, ids: List<String>) {
        vm.beginSession(1L, senderUserUuid.toString())
        vm.onResolved(selfSnapshot())
        vm.confirmRecipient()
        assertEquals(CreateViewModel.Step.CONTENT, vm.step.value)
        vm.onPhotosPicked(ids)
    }

    @Test
    fun composeStepMountsChooserAndSelectFreezesDisplayedCandidate() {
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = true)
        driveToContent(vm, ids)
        composeRule.setContent {
            CreateScreen(
                viewModel = vm,
                adapterFactory = null,
                requestPermissionOnAttach = false,
            )
        }
        // The chooser lives on the COMPOSE screen only (no-inline-chooser
        // rule): navigate with the explicit Next before waiting for candidates.
        composeRule.onNodeWithTag("create_next").assertIsDisplayed()
        composeRule.onNodeWithTag("create_next").performClick()
        composeRule.waitForIdle()
        // Preview readiness and provider analysis are separate asynchronous
        // boundaries. Wait for the chooser's candidate-ready state rather
        // than assuming one Compose idle observation covers both.
        composeRule.waitUntil(timeoutMillis = 10_000) {
            vm.collageChoices.candidates.isNotEmpty()
        }
        composeRule.waitForIdle()

        // The chooser is mounted; no BER1 preview semantics remain.
        // The first candidate displays as soon as it is ready (no freeze).
        composeRule.onNodeWithTag("collage_canvas").assertExists()
        composeRule.onNodeWithTag("collage_select_hint").assertDoesNotExist()
        composeRule.onAllNodesWithTag("collage_select").assertCountEquals(1)
        composeRule.onAllNodesWithTag("generator_preview_notice").assertCountEquals(0)
        composeRule.onAllNodesWithTag("generator_preview_canvas").assertCountEquals(0)

        // Browse to the second variant, then one explicit tap selects and
        // freezes exactly the displayed candidate. The bounded COMPOSE
        // viewport keeps controls reachable without scrolling.
        composeRule.onNodeWithTag("collage_next").assertIsDisplayed()
        composeRule.onNodeWithTag("collage_next").performClick()
        composeRule.waitForIdle()
        // The nav row scrolls horizontally on narrow screens (native
        // overflow adaptation): reveal Select before asserting/clicking it.
        composeRule.onNodeWithTag("collage_select").assertIsDisplayed()
        composeRule.onNodeWithTag("collage_select").performClick()
        composeRule.waitForIdle()
        val frozen = vm.frozenCollageSelection
        assertTrue("expected frozen selection", frozen != null)
        assertEquals(vm.collageChoices.selected?.candidateId, frozen!!.candidateId)
        composeRule.onNodeWithTag("collage_canvas").assertExists()
        composeRule.onNodeWithTag("collage_frozen").assertExists()
        // The selected screen offers styles, not browsing; Back returns to the arrows.
        composeRule.onNodeWithTag("collage_next").assertDoesNotExist()
        composeRule.runOnIdle { vm.clearFrozenCollageSelection() }
        composeRule.waitForIdle()
        val position = vm.collageChoices.browsePosition
        composeRule.onNodeWithTag("collage_next").assertIsDisplayed()
        composeRule.onNodeWithTag("collage_next").performClick()
        composeRule.waitForIdle()
        assertEquals(position + 1, vm.collageChoices.browsePosition)
        assertTrue(vm.collageChoices.selectedIndex == null)
        assertNull("navigation must invalidate the frozen selection", vm.frozenCollageSelection)
        vm.endSession()
    }

    private fun driveToComposeCandidates(vm: CreateViewModel) {
        // The chooser lives on the COMPOSE screen only (no-inline-chooser
        // rule): navigate with the explicit Next before waiting for candidates.
        composeRule.onNodeWithTag("create_next").assertIsDisplayed()
        composeRule.onNodeWithTag("create_next").performClick()
        composeRule.waitForIdle()
        composeRule.waitUntil(timeoutMillis = 10_000) {
            vm.collageChoices.candidates.isNotEmpty()
        }
        composeRule.waitForIdle()
    }

    private fun fixtureVm(): CreateViewModel {
        val ids = listOf("u1", "u2", "u3")
        return viewModel(ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }, true).also { driveToContent(it, ids) }
    }

    @Test
    fun backStampCyclesTakesPlaceAndDateAndDiesWithTheDraft() {
        val vm = fixtureVm()
        org.junit.Assert.assertNull(vm.backStamp.value)
        // Neutral prints: four, wrapping back to "nothing chosen".
        val seen = (1..4).map { vm.cycleBackStamp(4); vm.backStamp.value?.variant ?: 0 }
        assertEquals(listOf(1, 2, 3, 0), seen)
        org.junit.Assert.assertNull(vm.backStamp.value)
        // A city keeps its own place on the wire; the same city keeps its print.
        val rome = dev.hryshyn.remanence.core.model.PostcardBackStamp(cityId = "rome", dateIso = "2026-06-13")
        org.junit.Assert.assertTrue(vm.setBackStampPlaceDate(rome))
        vm.cycleBackStamp(3); vm.cycleBackStamp(3)
        assertEquals(rome.copy(variant = 2), vm.backStamp.value)
        vm.cycleBackStamp(3)
        assertEquals(rome.copy(variant = 0), vm.backStamp.value)
        vm.cycleBackStamp(3)
        org.junit.Assert.assertTrue(vm.setBackStampPlaceDate(rome.copy(dateIso = "2026-06-14")))
        assertEquals(rome.copy(dateIso = "2026-06-14", variant = 1), vm.backStamp.value)
        // Another place starts at its first print.
        val bemmel = dev.hryshyn.remanence.core.model.PostcardBackStamp(place = "Bemmel", dateIso = "2026-12-12")
        org.junit.Assert.assertTrue(vm.setBackStampPlaceDate(bemmel))
        assertEquals(bemmel, vm.backStamp.value)
        // Out-of-bounds input is refused and changes nothing.
        org.junit.Assert.assertFalse(vm.setBackStampPlaceDate(bemmel.copy(dateIso = "2026-02-30")))
        assertEquals(bemmel, vm.backStamp.value)
        // Reset clears it; so does a new draft.
        org.junit.Assert.assertTrue(vm.setBackStampPlaceDate(null))
        org.junit.Assert.assertNull(vm.backStamp.value)
        vm.setBackStampPlaceDate(bemmel)
        vm.beginSession(2L, senderUserUuid.toString())
        org.junit.Assert.assertNull(vm.backStamp.value)
        vm.setBackStampPlaceDate(rome)
        vm.endSession()
        org.junit.Assert.assertNull(vm.backStamp.value)
    }

    @Test
    fun aLayoutThatCannotHoldTheTextPrintsItsStartAndSealsTheWholeTextAsTheLetter() {
        org.junit.Assume.assumeTrue("the letter is off in this build", dev.hryshyn.remanence.BuildConfig.REMANENCE_LETTER_ENABLED)
        // Short enough to stay whole where it fits (under 240 characters), too long for the small note regions.
        val whole = "Мы доехали до моря только к вечеру, и вода уже была холодной. Дети всё равно не хотели выходить. " +
            "Завтра поедем в горы, а потом домой."
        val vm = fixtureVm()
        vm.noteEditor.onChange(whole)
        assertEquals(whole, vm.noteSides().front)
        composeRule.setContent { CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false) }
        driveToComposeCandidates(vm)
        composeRule.waitUntil(10_000) { !vm.collageChoices.isPreparing }
        composeRule.waitForIdle()
        val notes = vm.collageChoices.candidates.map { it.expression.input.note }
        val firstCut = notes.indexOfFirst { it != whole }
        org.junit.Assume.assumeTrue("every layout here holds the whole text", firstCut >= 0)
        // Whole-text layouts come first; every cut prints the start of the text.
        org.junit.Assert.assertTrue(firstCut > 0)
        for (note in notes.drop(firstCut)) {
            org.junit.Assert.assertNotEquals(whole, note)
            org.junit.Assert.assertTrue(note!!, whole.startsWith(note.removeSuffix("…")))
        }
        // Frozen, the cut seals its own front and the whole text as the letter.
        composeRule.runOnIdle {
            org.junit.Assert.assertTrue(vm.selectCollageCandidate(firstCut))
            org.junit.Assert.assertTrue(vm.freezeCollageSelection())
        }
        assertEquals(notes[firstCut], vm.frozenCollageSelection?.expression?.input?.note)
        assertEquals(whole, vm.frozenLetter())
        // A whole-text layout has no letter.
        composeRule.runOnIdle {
            vm.clearFrozenCollageSelection()
            org.junit.Assert.assertTrue(vm.selectCollageCandidate(0))
            org.junit.Assert.assertTrue(vm.freezeCollageSelection())
        }
        org.junit.Assert.assertNull(vm.frozenLetter())
    }

    @Test
    fun designPreviewFlipsToTheWhiteBackWhereTheStampAndPostmarkAreEdited() {
        val vm = fixtureVm()
        composeRule.setContent { CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false) }
        driveToComposeCandidates(vm)
        composeRule.waitUntil(10_000) { !vm.collageChoices.isPreparing }
        composeRule.waitForIdle()
        // Browsing layouts shows fronts only: the back, its flip and the place come with the style step.
        composeRule.onNodeWithTag("create_flip").assertDoesNotExist()
        composeRule.onNodeWithTag("create_place_date").assertDoesNotExist()
        composeRule.onNodeWithTag("collage_select").assertIsEnabled().performClick()
        composeRule.waitForIdle()
        // No letter, still a back: the flip is chrome under the card.
        composeRule.onNodeWithTag("capsule_card_back").assertDoesNotExist()
        // The place comes first and takes the room; the flip is its arrow alone, named for a screen reader.
        val place = composeRule.onNodeWithTag("create_place_date").assertIsDisplayed().getUnclippedBoundsInRoot()
        val flip = composeRule.onNodeWithTag("create_flip").assertIsDisplayed()
            .assertContentDescriptionEquals("turn over").getUnclippedBoundsInRoot()
        org.junit.Assert.assertTrue("$place $flip", place.right <= flip.left && place.right - place.left > flip.right - flip.left)
        composeRule.onNodeWithTag("create_flip").performClick()
        composeRule.onNodeWithTag("create_flip").assertContentDescriptionEquals("turn to the front")
        composeRule.onNodeWithTag("capsule_card_back").assertExists()
        composeRule.onNodeWithTag("card_back_plate_remanence").assertExists()
        // Tapping the stamp on the card shows its next print.
        composeRule.onNodeWithTag("card_back_stamp").performClick()
        assertEquals(1, vm.backStamp.value?.variant)

        composeRule.onNodeWithTag("create_place_date").performClick()
        // No ready-made list of cities: suggestions follow only what is typed.
        composeRule.onNodeWithTag("place_date_city_rome").assertDoesNotExist()
        composeRule.onNodeWithTag("place_date_cancel").performClick()
        composeRule.onNodeWithTag("place_date_dialog").assertDoesNotExist()
        org.junit.Assert.assertNull(vm.backStamp.value?.cityId)
        composeRule.onNodeWithTag("create_place_date").performClick()
        composeRule.onNodeWithTag("place_date_input").performTextReplacement("Ro")
        composeRule.onNodeWithTag("place_date_city_rome").assertExists()
        composeRule.waitForIdle()
        // A picture of the sheet for review; the dialog lives in its own window.
        runCatching {
            val view = org.robolectric.shadows.ShadowDialog.getLatestDialog().window!!.decorView
            val bitmap = android.graphics.Bitmap.createBitmap(view.width, view.height, android.graphics.Bitmap.Config.ARGB_8888)
            view.draw(android.graphics.Canvas(bitmap))
            val directory = java.io.File("build/content-v2").apply { mkdirs() }
            java.io.File(directory, "place-date.png").outputStream().use {
                bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it)
            }
        }.onFailure { println("place-date shot: $it") }
        composeRule.onNodeWithTag("place_date_input").performTextReplacement("Roma")
        composeRule.onNodeWithTag("place_date_city_rome").assertDoesNotExist()
        composeRule.onNodeWithTag("place_date_done").performClick()
        composeRule.waitForIdle()
        assertEquals("rome", vm.backStamp.value?.cityId)
        assertEquals(java.time.LocalDate.now().toString(), vm.backStamp.value?.dateIso)
        assertEquals(0, vm.backStamp.value?.variant)
        composeRule.onNodeWithTag("card_back_plate_rome").assertExists()
        // The chip names the chosen place beside its stamp.
        composeRule.onNodeWithTag("create_place_date").assertContentDescriptionContains("·", substring = true)

        // Any other place keeps the sender's words and the Remanence mark (V4).
        composeRule.onNodeWithTag("card_back_postmark_tap").performClick()
        composeRule.onNodeWithTag("place_date_input").performTextReplacement("Bemmel")
        composeRule.onNodeWithTag("place_date_own").assertExists()
        composeRule.onNodeWithTag("place_date_done").performClick()
        composeRule.waitForIdle()
        org.junit.Assert.assertNull(vm.backStamp.value?.cityId)
        assertEquals("Bemmel", vm.backStamp.value?.place)
        composeRule.onNodeWithTag("card_back_plate_remanence").assertExists()

        // Flip back to the front from the chrome.
        composeRule.onNodeWithTag("create_flip").performClick()
        composeRule.onNodeWithTag("capsule_card_back").assertDoesNotExist()
    }

    @Test
    fun aLongTextComposesItsFrontAndTurnsToTheWholeLetter() {
        // Only a letter build splits the field; run with -Premanence.letter.enabled=true.
        org.junit.Assume.assumeTrue("the letter is off in this build", dev.hryshyn.remanence.BuildConfig.REMANENCE_LETTER_ENABLED)
        val front = "Mum, we made it to the sea at last. The water is cold and the kids will not leave it."
        val whole = "$front\n\nWe took the long road through the hills, the one you always wanted to see. " +
            "There is a small white church at the top and a bench beside it; we sat there for an hour and nobody " +
            "said a word.\n\nI will tell you the rest when we are home. Keep the card on the fridge until then."
        val vm = fixtureVm()
        // Typed with a trailing line break: the front and the back are the trimmed text.
        vm.noteEditor.onChange("$whole\n")
        assertEquals(front, vm.noteSides().front)
        composeRule.setContent { CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false) }
        driveToComposeCandidates(vm)
        composeRule.waitUntil(10_000) { !vm.collageChoices.isPreparing }
        composeRule.waitForIdle()

        // The layouts are built and drawn for the front's note, not rejected for the whole text.
        composeRule.onNodeWithTag("collage_notice").assertDoesNotExist()
        composeRule.onNodeWithTag("collage_canvas").assertIsDisplayed()
        assertEquals(front, vm.collageChoices.displayed?.expression?.input?.note)

        composeRule.onNodeWithTag("capsule_letter_mark").performClick()
        composeRule.onNodeWithTag("capsule_letter_text").assertTextContains(whole)
        composeRule.onNodeWithTag("create_flip").performClick()
        composeRule.onNodeWithTag("capsule_letter_back").assertDoesNotExist()

        composeRule.onNodeWithTag("collage_select").assertIsEnabled().performClick()
        assertEquals(front, vm.frozenCollageSelection?.expression?.input?.note)

        // A short text typed with a space after it is its own front, and has no back.
        composeRule.runOnIdle { vm.noteEditor.onChange("A short note ") }
        composeRule.waitUntil(10_000) { !vm.collageChoices.isPreparing && vm.collageChoices.candidates.isNotEmpty() }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("collage_notice").assertDoesNotExist()
        composeRule.onNodeWithTag("collage_canvas").assertIsDisplayed()
        composeRule.onNodeWithTag("capsule_letter_mark").assertDoesNotExist()
        vm.endSession()
    }

    private fun authorSecondCandidate(vm: CreateViewModel) {
        composeRule.onNodeWithTag("collage_next").performClick()
        assertEquals(1, vm.collageChoices.displayIndex)
        val original = requireNotNull(vm.collageChoices.displayed)
        composeRule.onNodeWithTag("crop_hotspot_0").performClick()
        composeRule.runOnIdle { vm.updateCrop(1.15f, 0.02f, 0.03f) }
        assertTrue(kotlinx.coroutines.runBlocking { vm.applyCropAndClose() })
        assertTrue("nonzero crop must change sealed placements",
            original.expression.placements != vm.collageChoices.displayed!!.expression.placements)
        composeRule.onNodeWithTag("collage_select").performClick()
        assertTrue(vm.frozenCollageSelection != null)
    }

    @Test
    fun sameSessionRestorationPreservesSavedCropSecondVariantAndReview() {
        val vm = fixtureVm()
        val restoration = StateRestorationTester(composeRule)
        val root = java.util.concurrent.atomic.AtomicReference<android.view.View>()
        restoration.setContent {
            root.set(LocalView.current.rootView)
            dev.hryshyn.remanence.ui.hold.HoldTheme {
                CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false)
            }
        }
        driveToComposeCandidates(vm)
        authorSecondCandidate(vm)
        composeRule.onNodeWithTag("create_compose_continue").performClick()
        composeRule.onNodeWithTag("create_publish").assertIsEnabled()
        val saved = vm.collageChoices.candidates
        val buildGeneration = vm.collageChoices.buildGeneration
        val frozen = vm.frozenCollageSelection
        val corrections = vm.cropCorrections.value
        capturePhotoState(root.get(), "review-before")

        // Real dispose/recreate/saveable restore, retaining the SAME VM.
        // Not an ActivityScenario recreation or process-death claim.
        restoration.emulateSavedInstanceStateRestore()
        composeRule.waitUntil(10_000) { !vm.collageChoices.isPreparing && vm.collageChoices.candidates.isNotEmpty() }
        composeRule.waitForIdle()
        assertEquals(1, vm.collageChoices.displayIndex)
        assertEquals(1, vm.collageChoices.selectedIndex)
        assertEquals(saved, vm.collageChoices.candidates)
        assertSame("revalidation must not replace the authored cohort", saved, vm.collageChoices.candidates)
        assertEquals(buildGeneration, vm.collageChoices.buildGeneration)
        assertEquals(corrections, vm.cropCorrections.value)
        assertEquals(frozen, vm.frozenCollageSelection)
        composeRule.onNodeWithTag("collage_canvas").assertIsDisplayed()
        composeRule.onNodeWithTag("create_publish").assertIsEnabled()
        capturePhotoState(root.get(), "review-restored")
        vm.endSession()
        assertTrue("teardown must drop the retained cohort", vm.collageChoices.candidates.isEmpty())
    }

    @Test
    fun sameSessionRestorationPreservesOpenDraftAndCancelResetSemantics() {
        val vm = fixtureVm()
        val restoration = StateRestorationTester(composeRule)
        restoration.setContent { CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false) }
        driveToComposeCandidates(vm)
        // Remember the solver frame before the saved manual crop.
        composeRule.onNodeWithTag("collage_next").performClick()
        val original = requireNotNull(vm.collageChoices.displayed)
        composeRule.onNodeWithTag("collage_previous").performClick()
        authorSecondCandidate(vm)
        val saved = vm.collageChoices.displayed
        val corrections = vm.cropCorrections.value
        composeRule.onNodeWithTag("crop_hotspot_0").performClick()
        composeRule.runOnIdle { vm.updateCrop(1.3f, 0.04f, 0.05f) }
        val draft = vm.cropCorrections.value
        val slot = vm.cropSlot.value
        assertTrue(draft != corrections)

        restoration.emulateSavedInstanceStateRestore()
        composeRule.waitUntil(10_000) { !vm.collageChoices.isPreparing && vm.collageChoices.candidates.isNotEmpty() }
        composeRule.waitForIdle()
        assertEquals(slot, vm.cropSlot.value)
        assertEquals(draft, vm.cropCorrections.value)
        composeRule.onNodeWithTag("crop_stage").assertIsDisplayed()
        composeRule.onNodeWithTag("flow_back_create").performClick()
        assertEquals(saved, vm.collageChoices.displayed)
        assertEquals(corrections, vm.cropCorrections.value)
        composeRule.onNodeWithTag("crop_hotspot_0").performClick()
        composeRule.runOnIdle { vm.resetCrop() }
        assertTrue(kotlinx.coroutines.runBlocking { vm.applyCropAndClose() })
        assertEquals(original.expression.placements, vm.collageChoices.displayed!!.expression.placements)
        vm.endSession()
    }

    @Test
    fun hostTeardownRevokesReadinessWithoutErasingAuthoredChoice() {
        val vm = fixtureVm()
        var mounted by mutableStateOf(true)
        composeRule.setContent {
            if (mounted) CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false)
        }
        driveToComposeCandidates(vm)
        authorSecondCandidate(vm)
        val frozen = vm.frozenCollageSelection
        val saved = vm.collageChoices.candidates
        val oldInputs = vm.prepareInputs()
        composeRule.runOnIdle { mounted = false }
        composeRule.waitForIdle()
        assertEquals(saved, vm.collageChoices.candidates)
        assertEquals(frozen, vm.frozenCollageSelection)
        assertFalse("an unmounted host must not retain drawable permission", vm.selectCollageCandidate(1))
        assertFalse(vm.freezeCollageSelection())
        vm.endSession()
        assertTrue(vm.collageChoices.candidates.isEmpty())
        // Even a queued readiness result cannot revive a closed session.
        vm.onCandidatePrepared(frozen!!.candidateId, true, oldInputs)
        assertFalse(vm.selectCollageCandidate(1))
        assertNull(vm.frozenCollageSelection)
    }

    @Test
    fun retainedChoiceMustPassFreshDecodeAndRendererPrepareAfterRemount() {
        val vm = fixtureVm()
        var mounted by mutableStateOf(true)
        composeRule.setContent {
            if (mounted) CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false)
        }
        driveToComposeCandidates(vm)
        authorSecondCandidate(vm)
        composeRule.runOnIdle { mounted = false }
        composeRule.waitForIdle()
        assertTrue(vm.frozenCollageSelection != null)
        assertFalse(vm.isFrozenCollageDrawable)
        // Destroy only synthetic preview data while the host is absent.
        // A cached "Ready" bit would wrongly preserve publishing on remount;
        // a real decode/prepare must reject every sheet needing this photo.
        // Robolectric's legacy BitmapFactory may otherwise fabricate a bitmap
        // for arbitrary bytes, even alongside native Canvas rendering.
        org.robolectric.shadows.ShadowBitmapFactory.setAllowInvalidImageData(false)
        try {
            composeRule.runOnIdle {
                val bytes = (vm.generatorPreview.value as GeneratorPreviewState.Ready).sources.first().jpegBytes
                bytes.fill(0)
                assertNull("fixture must really fail decoding",
                    android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size))
                mounted = true
            }
            composeRule.waitForIdle()
            composeRule.waitUntil(10_000) { !vm.collageChoices.isPreparing }
            composeRule.waitForIdle()
            assertTrue("fresh decode must reject: candidates=${vm.collageChoices.candidates.size}, " +
                "notice=${vm.collageChoices.notice}, " +
                org.robolectric.shadows.ShadowLog.getLogsForTag("CollagePreparation").joinToString { it.msg },
                vm.collageChoices.notice != null)
            assertTrue(vm.collageChoices.candidates.isEmpty())
            assertNull(vm.frozenCollageSelection)
            assertTrue(vm.cropCorrections.value.isEmpty())
            assertFalse(vm.isFrozenCollageDrawable)
            assertFalse(vm.selectCollageCandidate(0))
            composeRule.onNodeWithTag("collage_notice").assertIsDisplayed()
            composeRule.onNodeWithTag("collage_canvas").assertDoesNotExist()
            composeRule.onNodeWithTag("collage_select").assertIsNotEnabled()
        } finally {
            org.robolectric.shadows.ShadowBitmapFactory.setAllowInvalidImageData(true)
            vm.endSession()
        }
    }

    @Test
    fun changedInputsRecipientOwnerAndLogoutCannotRestoreOldCropOrReview() {
        val vm = fixtureVm()
        val restoration = StateRestorationTester(composeRule)
        restoration.setContent { CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false) }
        val changes: List<Pair<String, () -> Unit>> = listOf(
            "note" to { vm.noteEditor.onChange("New content") },
            "photos" to { vm.onPhotosPicked(listOf("u3", "u2", "u1")) },
            "recipient" to {
                assertTrue(vm.backToContent())
                assertTrue(vm.backToRecipient())
                vm.restartLookup()
                val next = selfSnapshot().copy(userId = UserId(UUID.fromString("be111111-2222-4333-8444-555555555555")),
                    handle = NormalizedHandle.parse("other"))
                vm.onResolved(next)
                vm.confirmRecipient()
                assertEquals(next, vm.confirmedRecipient.value)
            },
            "owner" to { vm.beginSession(1L, "be111111-2222-4333-8444-555555555555") },
            "logout" to { vm.endSession() },
        )
        changes.forEachIndexed { index, (name, change) ->
            if (index > 0) composeRule.runOnIdle { driveToContent(vm, listOf("u1", "u2", "u3")) }
            driveToComposeCandidates(vm)
            authorSecondCandidate(vm)
            composeRule.onNodeWithTag("create_compose_continue").performClick()
            composeRule.onNodeWithTag("create_publish").assertIsEnabled()
            composeRule.runOnIdle {
                change()
                assertNull("$name must invalidate selected variant", vm.collageChoices.selectedIndex)
                assertNull("$name must invalidate frozen choice", vm.frozenCollageSelection)
                assertNull(vm.cropSlot.value)
                assertTrue("$name must invalidate manual crop", vm.cropCorrections.value.isEmpty())
                if (name == "logout" || name == "owner") assertTrue(vm.collageChoices.candidates.isEmpty())
            }
            restoration.emulateSavedInstanceStateRestore()
            composeRule.waitForIdle()
            composeRule.onNodeWithTag("create_publish").assertDoesNotExist()
            composeRule.onNodeWithTag("crop_stage").assertDoesNotExist()
            composeRule.runOnIdle { vm.endSession() }
        }
    }

    private fun capturePhotoState(view: android.view.View, name: String) {
        val semantics = composeRule.onRoot().printToString()
        composeRule.runOnIdle {
            val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            try {
                view.draw(android.graphics.Canvas(bitmap))
                val directory = File("build/t365-review").apply { mkdirs() }
                File(directory, "$name.png").outputStream().use {
                    assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
                }
                File(directory, "$name-semantics.txt").writeText(semantics)
            } finally { bitmap.recycle() }
        }
    }

    @Test
    fun lastPhotoOffOnAndRepickRestoreActuallyDrawableCandidates() {
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, true)
        driveToContent(vm, ids)
        composeRule.setContent { CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false) }
        driveToComposeCandidates(vm)
        val edits: List<() -> Unit> = listOf(
            {
                vm.photoSelection.toggle(ids.last())
                vm.photoSelection.toggle(ids.last())
            },
            { vm.onPhotosPicked(ids) },
            { vm.onPhotosPicked(ids.reversed()) },
            { vm.onPhotosPicked(emptyList()) },
            { vm.noteEditor.onChange("A short note") },
        )
        edits.forEach { edit ->
            composeRule.runOnIdle { edit() }
            composeRule.waitUntil(10_000) { !vm.collageChoices.isPreparing && vm.collageChoices.candidates.isNotEmpty() }
            composeRule.waitForIdle()
            composeRule.runOnIdle {
                vm.clearFrozenCollageSelection()
                while (vm.collageChoices.displayIndex > 0) vm.collageChoices.previous()
            }
            repeat(vm.collageChoices.browseCount) { index ->
                composeRule.onNodeWithTag("collage_canvas").assertIsDisplayed()
                composeRule.onNodeWithTag("collage_notice").assertDoesNotExist()
                composeRule.onNodeWithTag("collage_select").assertIsEnabled().performClick()
                assertEquals(vm.collageChoices.displayed?.candidateId, vm.frozenCollageSelection?.candidateId)
                if (index < vm.collageChoices.browseCount - 1) {
                    composeRule.runOnIdle { vm.clearFrozenCollageSelection() }
                    composeRule.onNodeWithTag("collage_next").performClick()
                }
            }
        }
        vm.endSession()
    }

    @Test
    fun smallViewportKeepsSelectionContinueAndReviewReachable() {
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = true)
        driveToContent(vm, ids)
        composeRule.setContent {
            dev.hryshyn.remanence.ui.hold.HoldTheme {
                Box(Modifier.size(320.dp, 568.dp)) {
                    CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false)
                }
            }
        }
        driveToComposeCandidates(vm)
        assertWithinViewport("collage_canvas")
        assertWithinViewport("collage_select")
        composeRule.onNodeWithTag("create_publish").assertDoesNotExist()

        // Cropping is available while browsing, before any explicit choice.
        assertNull(vm.frozenCollageSelection)
        composeRule.onNodeWithTag("crop_hotspot_0").performClick()
        composeRule.onNodeWithTag("crop_stage").assertIsDisplayed()
        assertWithinViewport("crop_done")
        assertNull(vm.frozenCollageSelection)
        composeRule.onNodeWithTag("flow_back_create").performClick()

        composeRule.onNodeWithTag("collage_select").performClick()
        composeRule.onNodeWithTag("create_compose_continue").assertIsEnabled()
        assertWithinViewport("create_compose_continue")
        composeRule.onNodeWithTag("create_compose_continue").performClick()
        composeRule.onNodeWithTag("create_publish").assertIsEnabled()
        assertWithinViewport("create_publish")
        assertWithinViewport("collage_canvas")
        vm.endSession()
    }

    @Test
    fun contentStaysVisibleUntilCandidateBuildCompletes() {
        val gate = CompletableDeferred<Unit>()
        val entered = CompletableDeferred<Unit>()
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, true, gate, entered)
        driveToContent(vm, ids)
        composeRule.setContent {
            dev.hryshyn.remanence.ui.hold.HoldTheme {
                CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false)
            }
        }
        composeRule.waitUntil(10_000) { entered.isCompleted }
        composeRule.onNodeWithTag("create_next").performClick()
        composeRule.waitForIdle()

        assertEquals(CreateViewModel.Step.CONTENT, vm.step.value)
        composeRule.onNodeWithTag("create_content_scroll").assertIsDisplayed()
        composeRule.onNodeWithTag("create_photo_tile_0").assertExists()
        composeRule.onNodeWithTag("create_next").assertIsNotEnabled()
        composeRule.onNodeWithTag("collage_canvas").assertDoesNotExist()

        // The pending arrival has a bounded escape: Back cancels only the
        // wait, not the front capture or selected content. A late empty picker
        // callback is neutral and cannot invalidate its in-flight build.
        composeRule.runOnIdle { vm.onPhotosPicked(emptyList()) }
        composeRule.onNodeWithTag("create_pick_photos").assertIsNotEnabled()
        composeRule.onNodeWithTag("flow_back_create").performClick()
        composeRule.waitForIdle()
        assertEquals(CreateViewModel.Step.CONTENT, vm.step.value)
        assertEquals(ids, vm.photoSelection.selectedIds)
        composeRule.onNodeWithTag("create_next").assertIsEnabled().performClick()

        gate.complete(Unit)
        composeRule.waitUntil(10_000) { vm.step.value == CreateViewModel.Step.COMPOSE }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("collage_canvas").assertIsDisplayed()
        composeRule.onNodeWithTag("collage_select").assertIsEnabled()
        composeRule.onNodeWithTag("create_content_scroll").assertDoesNotExist()

        // Every browse page (one per grammar) is real, drawable content with a usable action.
        val count = vm.collageChoices.browseCount
        assertTrue(count > 0)
        repeat(count) { index ->
            composeRule.onNodeWithTag("collage_canvas").assertIsDisplayed()
            composeRule.onNodeWithTag("collage_select").assertIsEnabled()
            composeRule.onNodeWithTag("collage_notice").assertDoesNotExist()
            assertEquals(index, vm.collageChoices.displayIndex)
            if (index < count - 1) composeRule.onNodeWithTag("collage_next").performClick()
        }
        vm.endSession()
    }

    @Test
    fun largerTextKeepsPrimaryActionsReachable() {
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = true)
        driveToContent(vm, ids)
        composeRule.setContent {
            CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, 1.6f)) {
                dev.hryshyn.remanence.ui.hold.HoldTheme {
                    Box(Modifier.size(400.dp, 900.dp)) {
                        CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false)
                    }
                }
            }
        }
        driveToComposeCandidates(vm)
        assertWithinViewport("collage_select")
        composeRule.onNodeWithTag("collage_select").performClick()
        assertWithinViewport("create_compose_continue")
        composeRule.onNodeWithTag("create_compose_continue").performClick()
        assertWithinViewport("create_publish")
        vm.endSession()
    }

    @Test
    @Config(sdk = [35], qualifiers = "w400dp-h900dp")
    fun tallViewportKeepsCanvasAndActionsWithinBoundedPane() {
        // A genuinely tall window, not an oversized child whose pinned
        // actions fall below the real display.
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = true)
        driveToContent(vm, ids)
        composeRule.setContent {
            Box(
                modifier = Modifier.fillMaxSize(),
            ) {
                CreateScreen(
                    viewModel = vm,
                    adapterFactory = null,
                    requestPermissionOnAttach = false,
                )
            }
        }
        driveToComposeCandidates(vm)

        // Weight remainder on a tall screen, not the crowded fixed size.
        val art = composeRule.onNodeWithTag("compose_art_space")
            .fetchSemanticsNode().boundsInRoot
        assertTrue(
            "tall art-space must be weight-driven (well above 280px), was ${art.height}",
            art.height > 300f,
        )
        // Canvas contained in the art-space (art-relative, not root).
        val canvas = composeRule.onNodeWithTag("collage_canvas")
            .fetchSemanticsNode().boundsInRoot
        assertTrue(
            "canvas must sit inside the art-space: $canvas not in $art",
            canvas.left >= art.left - 1f && canvas.top >= art.top - 1f &&
                canvas.right <= art.right + 1f && canvas.bottom <= art.bottom + 1f,
        )
        // Frozen sibling order: nav renders below the art-space.
        val selectBox = composeRule.onNodeWithTag("collage_select")
            .fetchSemanticsNode().boundsInRoot
        assertTrue(
            "nav must sit below the art-space: select $selectBox vs art $art",
            selectBox.top >= art.bottom - 1f,
        )
        // Publication has its own review step after explicit selection.
        composeRule.onNodeWithTag("create_publish").assertDoesNotExist()
        composeRule.onNodeWithTag("collage_select").performClick()
        composeRule.onNodeWithTag("create_compose_continue").performClick()
        composeRule.onNodeWithTag("create_publish").assertExists()
        vm.endSession()
    }

    @Test
    fun expressionHasNoDuplicatePhotoRow() {
        // Frozen expression opens crop by tapping a photograph (canvas
        // hotspot); the duplicate Photo 1-4 slot row + heading are absent
        // from expression semantics while the hint and hotspot entry stay.
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = true)
        driveToContent(vm, ids)
        composeRule.setContent {
            CreateScreen(
                viewModel = vm,
                adapterFactory = null,
                requestPermissionOnAttach = false,
            )
        }
        driveToComposeCandidates(vm)

        composeRule.onNodeWithTag("crop_hint").assertExists()
        composeRule.onNodeWithTag("crop_slots").assertDoesNotExist()
        composeRule.onNodeWithTag("crop_slots_label").assertDoesNotExist()
        composeRule.onNodeWithTag("crop_slot_0").assertDoesNotExist()

        // A real photograph hotspot opens crop before selection.
        assertNull(vm.frozenCollageSelection)
        composeRule.onNodeWithTag("crop_hotspot_0").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("crop_stage").assertExists()
        assertTrue(vm.cropSlot.value != null)
        vm.endSession()
    }

    @Test
    fun cropBackRetainsFrozenSelectionWithoutRebuild() {
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = true)
        driveToContent(vm, ids)
        composeRule.setContent {
            CreateScreen(
                viewModel = vm,
                adapterFactory = null,
                requestPermissionOnAttach = false,
            )
        }
        composeRule.onNodeWithTag("create_next").assertIsDisplayed()
        composeRule.onNodeWithTag("create_next").performClick()
        composeRule.waitForIdle()
        composeRule.waitUntil(timeoutMillis = 10_000) {
            vm.collageChoices.candidates.isNotEmpty()
        }
        composeRule.waitForIdle()

        // Select + freeze the displayed candidate through the real host.
        // The nav row scrolls horizontally on narrow screens (native
        // overflow adaptation): reveal Select before asserting/clicking it.
        composeRule.onNodeWithTag("collage_select").assertIsDisplayed()
        composeRule.onNodeWithTag("collage_select").performClick()
        composeRule.waitForIdle()
        val frozenId = requireNotNull(vm.frozenCollageSelection?.candidateId)
        val listed = vm.collageChoices.candidates

        // Open the crop stage on the first photo hotspot, then Back: the
        // host must stay mounted (no rebuild), so frozen id, highlight,
        // publish enablement and the candidate list instance all survive.
        composeRule.onNodeWithTag("crop_hotspot_0").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("crop_stage").assertExists()
        composeRule.onNodeWithTag("flow_back_create").performClick()
        composeRule.waitForIdle()

        assertEquals(frozenId, vm.frozenCollageSelection?.candidateId)
        assertEquals(0, vm.collageChoices.selectedIndex)
        assertSame(listed, vm.collageChoices.candidates)
        // The selected screen refines the choice; browsing stays behind Back.
        composeRule.onNodeWithTag("collage_previous").assertDoesNotExist()
        composeRule.onNodeWithTag("create_compose_continue").assertIsEnabled()
        vm.endSession()
    }

    @Test
    fun styleDotsRestyleTheChosenLayoutAndKeepItsCrop() {
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = true)
        driveToContent(vm, ids)
        composeRule.setContent {
            CreateScreen(viewModel = vm, adapterFactory = null, requestPermissionOnAttach = false)
        }
        composeRule.onNodeWithTag("create_next").performClick()
        composeRule.waitForIdle()
        composeRule.waitUntil(timeoutMillis = 10_000) { vm.collageChoices.candidates.isNotEmpty() }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("collage_style_dots").assertDoesNotExist()
        composeRule.onNodeWithTag("collage_select").performClick()
        composeRule.waitForIdle()
        val session = vm.collageChoices
        val siblings = session.styleSiblings()
        assertTrue("fixture must offer several styles: $siblings", siblings.size >= 2)
        val chosen = requireNotNull(session.selected)
        val grammar = chosen.expression.grammarId
        composeRule.onNodeWithTag("collage_style_dots").assertExists()
        composeRule.onNodeWithTag("collage_previous").assertDoesNotExist()

        // Save a crop on the first photo, then pick another style.
        val contentId = chosen.expression.placements[0].contentId
        assertTrue(vm.openCrop(contentId))
        vm.updateCrop(1.02f, 0.0f, 0.0f)
        assertTrue(kotlinx.coroutines.runBlocking { vm.applyCropAndClose() })
        composeRule.waitForIdle()
        val target = session.candidates[siblings[1]]
        val targetBase = target.expression.placements.first { it.contentId == contentId }.crop

        composeRule.onNodeWithTag("collage_style_1").performClick()
        composeRule.waitForIdle()

        val restyled = requireNotNull(session.selected)
        assertEquals(grammar, restyled.expression.grammarId)
        assertEquals(target.variantKey(), restyled.variantKey())
        assertEquals(restyled.candidateId, vm.frozenCollageSelection?.candidateId)
        assertTrue("the saved crop must follow the style",
            restyled.expression.placements.first { it.contentId == contentId }.crop != targetBase)
        assertEquals(1.02f, requireNotNull(vm.cropCorrections.value[contentId]).zoom, 0.001f)
        composeRule.onNodeWithTag("create_compose_continue").assertIsEnabled()

        // Back to the first style: the crop is still there.
        composeRule.onNodeWithTag("collage_style_0").performClick()
        composeRule.waitForIdle()
        assertEquals(chosen.variantKey(), session.selected?.variantKey())
        assertEquals(1.02f, requireNotNull(vm.cropCorrections.value[contentId]).zoom, 0.001f)
        vm.endSession()
    }

    @Test
    fun cropDoneAtZoomAboveOneResealsAndSurvivesBack() {
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = true)
        driveToContent(vm, ids)
        composeRule.setContent {
            CreateScreen(
                viewModel = vm,
                adapterFactory = null,
                requestPermissionOnAttach = false,
            )
        }
        composeRule.onNodeWithTag("create_next").assertIsDisplayed()
        composeRule.onNodeWithTag("create_next").performClick()
        composeRule.waitForIdle()
        composeRule.waitUntil(timeoutMillis = 10_000) {
            vm.collageChoices.candidates.isNotEmpty()
        }
        composeRule.waitForIdle()
        // The nav row scrolls horizontally on narrow screens (native
        // overflow adaptation): reveal Select before clicking it.
        composeRule.onNodeWithTag("collage_select").performClick()
        composeRule.waitForIdle()
        val frozenId = requireNotNull(vm.frozenCollageSelection?.candidateId)

        // Open the stage and set a zoomed, panned correction directly.
        // Widget-event limitation (documented, not a product claim):
        // slider/pad/Done taps do not execute in this Robolectric
        // environment (stage-control taps land everywhere else in the
        // flow: open/Back/navigate/Select/publish all fire normally), and
        // device QA to date covers arrows at z=1 identity only — zoom>1
        // slider travel and the Done widget event are NOT verified
        // anywhere yet. z=1.02 keeps zoom>1 coverage (see below); apply
        // runs directly.
        composeRule.onNodeWithTag("crop_hotspot_0").performClick()
        composeRule.waitForIdle()
        assertTrue(
            "hotspot tap must open the stage, slot=${vm.cropSlot.value}",
            vm.cropSlot.value != null,
        )
        // z=1.02 keeps zoom>1 lifecycle coverage with the window near the
        // approved base: the V4 sealed base is a tight sub-rect, so 1.25x
        // drops below the solver's 0.60 importance floor even centered
        // (flat fixture maps spread mass uniformly, unlike real photos).
        // Production guards are untouched; the reseal path is what matters.
        vm.updateCrop(1.02f, 0.0f, 0.0f)
        composeRule.waitForIdle()
        assertTrue(
            "direct write must land: slot=${vm.cropSlot.value} " +
                "selIdx=${vm.collageChoices.selectedIndex} " +
                "selId=${vm.collageChoices.selected?.candidateId} " +
                "dispIdx=${vm.collageChoices.displayIndex} " +
                "dispId=${vm.collageChoices.displayed?.candidateId} " +
                "nCand=${vm.collageChoices.candidates.size} " +
                "flowError=${vm.flowError.value} corrections=${vm.cropCorrections.value}",
            vm.cropCorrections.value.isNotEmpty(),
        )
        val applied = kotlinx.coroutines.runBlocking { vm.applyCropAndClose() }
        assertTrue(
            "apply must succeed POST-call: applied=$applied flowError=${vm.flowError.value} " +
                "slot=${vm.cropSlot.value} " +
                "selId=${vm.collageChoices.selected?.candidateId} " +
                "shapes=${vm.collageChoices.selected?.expression?.placements?.mapIndexed { i, p -> "$i:${p.shape}:${p.contentId}" }} " +
                "keys=${vm.cropCorrections.value.keys} " +
                "src=${vm.collageCropSource != null}",
            applied,
        )
        composeRule.waitForIdle()

        val resealedId = requireNotNull(vm.frozenCollageSelection?.candidateId)
        assertTrue(resealedId != frozenId)
        composeRule.onNodeWithTag("create_compose_continue").assertIsEnabled()

        // A second open/Back on the resealed candidate keeps the new freeze.
        composeRule.onNodeWithTag("crop_hotspot_0").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("flow_back_create").performClick()
        composeRule.waitForIdle()
        assertEquals(resealedId, vm.frozenCollageSelection?.candidateId)
        vm.endSession()
    }

    @Test
    fun contentRoundtripRetainsCandidatesAndCanSelectAgain() {
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = true)
        driveToContent(vm, ids)
        composeRule.setContent {
            CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false)
        }
        driveToComposeCandidates(vm)
        composeRule.onNodeWithTag("collage_select").performClick()
        assertTrue(vm.frozenCollageSelection != null)
        val listed = vm.collageChoices.candidates
        val firstId = requireNotNull(vm.collageChoices.displayed).candidateId

        // Back leaves the chosen state first; a second Back returns to content.
        composeRule.onNodeWithTag("flow_back_create").performClick()
        assertNull(vm.frozenCollageSelection)
        composeRule.onNodeWithTag("flow_back_create").performClick()
        assertEquals(CreateViewModel.Step.CONTENT, vm.step.value)
        composeRule.onNodeWithTag("create_next").performClick()
        composeRule.waitUntil(10_000) { vm.step.value == CreateViewModel.Step.COMPOSE }
        composeRule.waitForIdle()
        assertSame(listed, vm.collageChoices.candidates)
        assertEquals(firstId, vm.collageChoices.displayed?.candidateId)

        composeRule.onNodeWithTag("collage_select").performClick()
        assertEquals(firstId, vm.frozenCollageSelection?.candidateId)
        vm.endSession()
    }

    @Test
    fun equalRebuildClearsProofUntilRepost() {
        // VM seam contract: a stored positive proof gates Select; an equal
        // rebuild (same ids, equal expressions) clears it and refuses until
        // the host re-reports.
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = true)
        driveToContent(vm, ids)
        composeRule.setContent {
            CreateScreen(
                viewModel = vm,
                adapterFactory = null,
                requestPermissionOnAttach = false,
            )
        }
        driveToComposeCandidates(vm)

        val id0 = requireNotNull(vm.collageChoices.displayed?.candidateId)
        vm.onCandidatePrepared(id0, true, vm.prepareInputs())
        assertTrue("proof present: select must succeed", vm.selectCollageCandidate(0))

        val count = vm.collageChoices.candidates.size
        vm.collageChoices.replaceCandidates(vm.collageChoices.candidates.toList())
        assertEquals(count, vm.collageChoices.candidates.size)
        assertEquals(id0, vm.collageChoices.displayed?.candidateId)
        assertTrue("cleared proof: select must refuse", !vm.selectCollageCandidate(0))
        assertEquals("candidate is not drawable", vm.flowError.value)

        vm.onCandidatePrepared(id0, true, vm.prepareInputs())
        assertTrue("re-reported proof: select must succeed", vm.selectCollageCandidate(0))
        vm.endSession()
    }

    /**
     * Selects a layout and opens the crop of a photo whose approved window leaves room to
     * pan at base zoom. The variant order is seeded by the session's random capsule id, so
     * the first layout and its first slot change from run to run; on the square test
     * sources a nearly square slot keeps almost the whole photo and less than a pixel to
     * pan, and the movement checks then met the clamp instead of the renderer.
     */
    private fun openCropWithRoomToPan(vm: CreateViewModel, minRoom: Double = 0.04) {
        repeat(vm.collageChoices.candidates.size) {
            // The nav row scrolls horizontally on narrow screens (native
            // overflow adaptation): reveal Select before clicking it.
            composeRule.onNodeWithTag("collage_select").performClick()
            composeRule.waitForIdle()
            var slot = 0
            while (composeRule.onAllNodesWithTag("crop_hotspot_$slot").fetchSemanticsNodes().isNotEmpty()) {
                composeRule.onNodeWithTag("crop_hotspot_$slot").performClick()
                composeRule.waitForIdle()
                val contentId = vm.cropSlot.value
                val base = contentId?.let { id ->
                    vm.cropSlotGeometry(id)?.baseCrop?.let { FixedFrameCropCorrection.normalizedCrop(it) }
                }
                val window = base?.let { CropEditorGeometry.window(it, CropTransform(1.0, 0.0, 0.0)) }
                if (window != null && 1.0 - minOf(window.width, window.height) >= minRoom) return
                vm.closeCrop()
                composeRule.waitForIdle()
                slot++
            }
            composeRule.runOnIdle { vm.clearFrozenCollageSelection() }
            composeRule.waitForIdle()
            composeRule.onNodeWithTag("collage_next").performClick()
            composeRule.waitForIdle()
        }
        throw AssertionError("no layout offers a photo with room to pan at base zoom")
    }

    @Test
    fun movementAtBaseZoomMovesFrameAndResetRestoresIt() {
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = true)
        driveToContent(vm, ids)
        composeRule.setContent {
            CreateScreen(
                viewModel = vm,
                adapterFactory = null,
                requestPermissionOnAttach = false,
            )
        }
        composeRule.onNodeWithTag("create_next").assertIsDisplayed()
        composeRule.onNodeWithTag("create_next").performClick()
        composeRule.waitForIdle()
        composeRule.waitUntil(timeoutMillis = 10_000) {
            vm.collageChoices.candidates.isNotEmpty()
        }
        composeRule.waitForIdle()
        openCropWithRoomToPan(vm)

        fun windowState(): String =
            composeRule.onNodeWithTag("crop_frame").fetchSemanticsNode()
                .config[SemanticsProperties.StateDescription]

        val contentId = requireNotNull(vm.cropSlot.value)
        val base = requireNotNull(FixedFrameCropCorrection.normalizedCrop(
            requireNotNull(vm.cropSlotGeometry(contentId)?.baseCrop),
        ))
        fun sourceWindow(): NormalizedCrop {
            val correction = vm.cropCorrections.value[contentId]
            return requireNotNull(CropEditorGeometry.window(base, CropTransform(
                correction?.zoom?.toDouble() ?: 1.0,
                correction?.panX?.toDouble() ?: 0.0,
                correction?.panY?.toDouble() ?: 0.0,
            )))
        }
        fun assertRenderedWindow(window: NormalizedCrop) {
            val photoNode = composeRule.onNodeWithTag("crop_image").fetchSemanticsNode()
            val photoLeft = photoNode.positionInRoot.x
            val photoTop = photoNode.positionInRoot.y
            val photoWidth = photoNode.size.width.toFloat()
            val photoHeight = photoNode.size.height.toFloat()
            val frame = composeRule.onNodeWithTag("crop_frame").fetchSemanticsNode().boundsInRoot
            // Static frame: the retained window of the (moving) photo lands on it, within one pixel.
            assertEquals("frame x", photoLeft + (window.x * photoWidth).toFloat(), frame.left, 1.5f)
            assertEquals("frame y", photoTop + (window.y * photoHeight).toFloat(), frame.top, 1.5f)
            assertEquals("frame width", (window.width * photoWidth).toFloat(), frame.width, 1.5f)
            assertEquals("frame height", (window.height * photoHeight).toFloat(), frame.height, 1.5f)
        }

        // Identity default: no correction yet, window is the approved base.
        val identity = sourceWindow()
        val identityDescription = windowState()
        val identityFrame = composeRule.onNodeWithTag("crop_frame").fetchSemanticsNode().boundsInRoot
        val identityPhoto = composeRule.onNodeWithTag("crop_image").fetchSemanticsNode().boundsInRoot
        assertRenderedWindow(identity)
        // The solver may start against an edge. Pan into available source space,
        // on the axis with more room, rather than asserting movement into a clamp.
        val horizontal = identity.width < identity.height
        val start = if (horizontal) identity.x else identity.y
        val extent = if (horizontal) identity.width else identity.height
        assertTrue("fixture needs room for base-zoom movement: $identity", extent < 1.0)
        val direction = if (start >= (1.0 - extent) / 2) 1f else -1f
        fun pan(amount: Float) = vm.updateCrop(1f,
            if (horizontal) direction * amount else 0f,
            if (horizontal) 0f else direction * amount)
        // Source-space movement is available at base zoom too: the whole
        // source stays visible and the crop frame moves within it.
        pan(1f)
        composeRule.waitForIdle()
        assertTrue(vm.cropCorrections.value.isNotEmpty())
        val smallMove = sourceWindow()
        // Localized accessibility percentages round to integers; they are not
        // a lossless geometry oracle for a sub-percent source-space movement.
        val displacement = if (horizontal) smallMove.x - identity.x else smallMove.y - identity.y
        assertTrue("base-zoom source window must move inward: $identity -> $smallMove", displacement * direction < 0)
        assertEquals(identity.width, smallMove.width, 1e-9)
        assertEquals(identity.height, smallMove.height, 1e-9)
        assertRenderedWindow(smallMove)
        println("T420_CROP identity=$identity smallMove=$smallMove " +
            "descriptionBefore=$identityDescription descriptionAfter=${windowState()}")

        // A larger movement must visibly move the real frame, not just VM state.
        pan(20f)
        composeRule.waitForIdle()
        val visibleMove = composeRule.onNodeWithTag("crop_image").fetchSemanticsNode().boundsInRoot
        val photoDisplacement = if (horizontal) visibleMove.left - identityPhoto.left else visibleMove.top - identityPhoto.top
        assertTrue("photo must visibly move at base zoom", kotlin.math.abs(photoDisplacement) >= 1f)
        assertEquals("frame stays still", identityFrame, composeRule.onNodeWithTag("crop_frame").fetchSemanticsNode().boundsInRoot)
        assertRenderedWindow(sourceWindow())

        // Pinching changes the window size; Reset returns to the solver's
        // original frame. Touch behavior has separate surface tests.
        vm.updateCrop(1.25f, 1.0f, 0.0f)
        composeRule.waitForIdle()
        val moved = sourceWindow()
        assertTrue("pinch must shrink width", moved.width < identity.width)
        assertTrue("pinch must shrink height", moved.height < identity.height)
        assertRenderedWindow(moved)
        vm.resetCrop()
        composeRule.waitForIdle()
        assertEquals(identity, sourceWindow())
        assertEquals(identityDescription, windowState())
        assertEquals(identityFrame, composeRule.onNodeWithTag("crop_frame").fetchSemanticsNode().boundsInRoot)
        assertRenderedWindow(identity)
        vm.endSession()
    }

    @Test
    fun missingSourceRendersTypedNoticeWithoutCanvas() {
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = false)
        driveToContent(vm, ids)
        assertNull(vm.collageCropSource)
        composeRule.setContent {
            CreateScreen(
                viewModel = vm,
                adapterFactory = null,
                requestPermissionOnAttach = false,
            )
        }
        // The chooser lives on the COMPOSE screen only (no-inline-chooser
        // rule): navigate with the explicit Next before waiting for candidates.
        composeRule.onNodeWithTag("create_next").assertIsDisplayed()
        composeRule.onNodeWithTag("create_next").performClick()
        composeRule.waitForIdle()
        composeRule.waitUntil(timeoutMillis = 10_000) {
            vm.collageChoices.notice != null || vm.collageChoices.candidates.isNotEmpty()
        }

        assertEquals(CreateViewModel.Step.CONTENT, vm.step.value)
        composeRule.onNodeWithTag("collage_notice").assertExists()
        composeRule.onNodeWithTag("create_next").assertIsEnabled()
        composeRule.onNodeWithTag("collage_canvas").assertDoesNotExist()
        composeRule.onAllNodesWithTag("collage_select").assertCountEquals(0)
        vm.endSession()
    }

    private fun assertWithinViewport(tag: String) {
        val node = composeRule.onNodeWithTag(tag)
        node.assertIsDisplayed()
        val bounds = node.fetchSemanticsNode().boundsInRoot
        val viewport = composeRule.onRoot().fetchSemanticsNode().boundsInRoot
        assertTrue("$tag must remain inside $viewport, was $bounds",
            bounds.width > 0f && bounds.height > 0f &&
                bounds.left >= viewport.left - 1f && bounds.top >= viewport.top - 1f &&
                bounds.right <= viewport.right + 1f && bounds.bottom <= viewport.bottom + 1f)
    }

    private fun musicHit() = MusicTrackHit(
        id = "be30e36b-1111-4111-8111-000000000001",
        title = "505",
        artists = listOf("Arctic Monkeys"),
        version = null,
        release = "Favourite Worst Nightmare",
        year = 2007,
        durationMs = 253000L,
        artworkAvailable = true,
    )

    /**
     * T026 reactivity: a music attach or clear invalidates the chooser, so
     * the production chooser must observe the selection and restart the
     * provider cycle instead of leaving `Select a collage` with neither
     * candidates nor a notice (the T023 finding-2 symptom). A repeat select of
     * the identical hit must not empty the chooser either, because no state
     * change exists that could restart the cycle for it.
     */
    @Test
    fun musicAttachAndClearEachRestartTheProviderCycleWithCurrentTrack() {
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val vm = viewModel(originals, withFactory = true)
        driveToContent(vm, ids)
        composeRule.setContent {
            CreateScreen(
                viewModel = vm,
                adapterFactory = null,
                requestPermissionOnAttach = false,
            )
        }
        // The chooser lives on the COMPOSE screen only (no-inline-chooser
        // rule): navigate with the explicit Next before waiting for candidates.
        composeRule.onNodeWithTag("create_next").assertIsDisplayed()
        composeRule.onNodeWithTag("create_next").performClick()
        composeRule.waitForIdle()
        composeRule.waitUntil(timeoutMillis = 10_000) { vm.collageChoices.candidates.isNotEmpty() }
        composeRule.waitForIdle()
        assertNull(vm.collageChooserTrack)

        composeRule.onNodeWithTag("collage_next").assertIsDisplayed()
        composeRule.onNodeWithTag("collage_next").performClick()
        composeRule.waitForIdle()
        // The nav row scrolls horizontally on narrow screens (native
        // overflow adaptation): reveal Select before asserting/clicking it.
        composeRule.onNodeWithTag("collage_select").assertIsDisplayed()
        composeRule.onNodeWithTag("collage_select").performClick()
        composeRule.waitForIdle()
        assertTrue("expected a frozen selection", vm.frozenCollageSelection != null)

        vm.setMusicSelection(musicHit())
        assertTrue("attach must invalidate candidates", vm.collageChoices.candidates.isEmpty())
        assertNull("attach must invalidate the notice", vm.collageChoices.notice)
        assertNull("attach must drop the frozen selection", vm.frozenCollageSelection)
        composeRule.waitUntil(timeoutMillis = 10_000) {
            vm.collageChoices.candidates.isNotEmpty() || vm.collageChoices.notice != null
        }
        composeRule.waitForIdle()
        assertEquals(musicHit().id, vm.collageChooserTrack?.trackId?.toString())
        assertEquals(
            GeneratorExpression.MusicRef(musicHit().id, null),
            vm.collageChooserInputFor(vm.musicSelection.value)?.music,
        )

        vm.setMusicSelection(musicHit())
        composeRule.waitForIdle()
        assertTrue(
            "re-selecting the identical hit must leave the chooser built",
            vm.collageChoices.candidates.isNotEmpty() || vm.collageChoices.notice != null,
        )

        vm.clearMusicSelection()
        assertTrue("clear must invalidate candidates", vm.collageChoices.candidates.isEmpty())
        assertNull("clear must invalidate the notice", vm.collageChoices.notice)
        composeRule.waitUntil(timeoutMillis = 10_000) {
            vm.collageChoices.candidates.isNotEmpty() || vm.collageChoices.notice != null
        }
        composeRule.waitForIdle()
        assertNull(vm.collageChooserTrack)
        assertNull(vm.collageChooserInputFor(vm.musicSelection.value)?.music)
        vm.endSession()
    }

    @Test
    fun contentWithThreePhotosAndSongAdvancesToComposeWithDelayedArtwork() {
        val ids = listOf("u1", "u2", "u3")
        val originals = ids.associateWith { id ->
            ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() }
        }
        val coverBytes = realJpeg()
        val coverRef = GeneratorExpression.ArtworkRef(
            provider = "coverartarchive",
            url = "https://archive.org/download/mbid-11111111-2222-4333-8444-555555555555/cover.jpg",
            sha256 = ByteArray(32) { 0x5A },
            mimeType = "image/jpeg",
            width = 8,
            height = 8,
        )
        val hitWithArt = dev.hryshyn.remanence.core.data.network.MusicTrackHit(
            id = "be30e36b-1111-4111-8111-000000000099",
            title = "Ночной трамвай",
            artists = listOf("Северный сад"),
            version = null,
            release = "Осень",
            year = 2024,
            durationMs = 214_000L,
            artworkAvailable = true,
            recordingMbid = "11111111-2222-4333-8444-555555555555",
        )
        val artworkGate = CompletableDeferred<dev.hryshyn.remanence.core.data.network.MusicArtworkResolution>()
        val vm = viewModel(
            originals = originals,
            withFactory = true,
            artworkResolver = dev.hryshyn.remanence.core.data.network.MusicArtworkResolver { _, _ ->
                artworkGate.await()
            },
        )
        driveToContent(vm, ids)
        composeRule.setContent {
            CreateScreen(
                viewModel = vm,
                adapterFactory = null,
                requestPermissionOnAttach = false,
            )
        }
        composeRule.waitUntil(timeoutMillis = 10_000) { vm.collageChoices.candidates.isNotEmpty() }
        vm.setMusicSelection(hitWithArt)
        composeRule.waitForIdle()
        artworkGate.complete(
            dev.hryshyn.remanence.core.data.network.MusicArtworkResolution.Resolved(coverRef, coverBytes),
        )
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("create_next").assertIsDisplayed().performClick()
        composeRule.waitUntil(timeoutMillis = 10_000) {
            vm.step.value == CreateViewModel.Step.COMPOSE || vm.collageChoices.notice != null
        }
        val logs = org.robolectric.shadows.ShadowLog.getLogsForTag("CollagePreparation").joinToString(" | ") { it.msg }
        assertEquals(
            "expected COMPOSE, notice=${vm.collageChoices.notice}, candidates=${vm.collageChoices.candidates.size}, logs=[$logs]",
            CreateViewModel.Step.COMPOSE,
            vm.step.value,
        )
        assertTrue(vm.collageChoices.candidates.isNotEmpty())
        vm.endSession()
    }

    private val lateCover = dev.hryshyn.remanence.core.data.network.MusicArtworkResolution.Resolved(
        GeneratorExpression.ArtworkRef(
            provider = "coverartarchive",
            url = "https://archive.org/download/mbid-11111111-2222-4333-8444-555555555555/cover.jpg",
            sha256 = ByteArray(32) { 0x5A }, mimeType = "image/jpeg", width = 8, height = 8,
        ),
        byteArrayOf(),
    )

    /** A song is picked, its cover hangs, and "choose a design" goes on without it after a moment. */
    private fun composeWhileCoverLoads(): Pair<CreateViewModel, CompletableDeferred<dev.hryshyn.remanence.core.data.network.MusicArtworkResolution>> {
        val ids = listOf("u1", "u2", "u3")
        val gate = CompletableDeferred<dev.hryshyn.remanence.core.data.network.MusicArtworkResolution>()
        val vm = viewModel(
            ids.associateWith { id -> ByteArray(64) { ((it * 31 + id.hashCode()) and 0xFF).toByte() } }, withFactory = true,
            artworkResolver = dev.hryshyn.remanence.core.data.network.MusicArtworkResolver { _, _ -> gate.await() },
        )
        driveToContent(vm, ids)
        composeRule.setContent { CreateScreen(viewModel = vm, adapterFactory = null, requestPermissionOnAttach = false) }
        vm.setMusicSelection(musicHit().copy(artworkAvailable = true, recordingMbid = "11111111-2222-4333-8444-555555555555"))
        composeRule.waitForIdle()
        assertTrue(vm.isResolvingMusicArtwork)
        composeRule.onNodeWithTag("music_cover_loading", useUnmergedTree = true).assertExists()
        composeRule.onNodeWithTag("create_next").performClick()
        composeRule.waitUntil(timeoutMillis = 15_000) { vm.step.value == CreateViewModel.Step.COMPOSE }
        composeRule.waitUntil(timeoutMillis = 10_000) { !vm.collageChoices.isPreparing && vm.isDisplayedCollageDrawable }
        assertTrue("the step must not wait for the cover", vm.isResolvingMusicArtwork)
        assertNull(vm.musicArtwork.value)
        return vm to gate
    }

    @Test
    fun aCoverThatArrivesWhileBrowsingIsAddedAroundTheLayoutOnScreen() {
        val (vm, gate) = composeWhileCoverLoads()
        composeRule.runOnIdle { repeat(3) { vm.collageChoices.next() } }
        composeRule.waitForIdle()
        val shown = vm.collageChoices.displayed!!.variantKey()
        composeRule.runOnIdle { gate.complete(lateCover) }
        composeRule.waitUntil(timeoutMillis = 10_000) { vm.musicArtwork.value != null && vm.isDisplayedCollageDrawable }
        assertEquals(CreateViewModel.Step.COMPOSE, vm.step.value)
        if (vm.collageChoices.candidates.any { it.variantKey() == shown }) {
            assertEquals(shown, vm.collageChoices.displayed!!.variantKey())
        } else org.junit.Assert.fail("the shown layout must still be offered with a cover")
        vm.endSession()
    }

    @Test
    fun aCoverThatArrivesAfterTheChoiceWaitsUntilTheChoiceIsUndone() {
        val (vm, gate) = composeWhileCoverLoads()
        composeRule.runOnIdle {
            assertTrue(vm.selectCollageCandidate(vm.collageChoices.displayIndex))
            assertTrue(vm.freezeCollageSelection())
        }
        val chosen = vm.frozenCollageSelection
        composeRule.runOnIdle { gate.complete(lateCover) }
        composeRule.waitForIdle()
        assertSame(chosen, vm.frozenCollageSelection)
        assertNull(vm.musicArtwork.value)
        assertTrue(vm.isFrozenCollageDrawable)
        composeRule.runOnIdle { vm.clearFrozenCollageSelection() }
        assertEquals(lateCover.artwork, vm.musicArtwork.value)
        composeRule.waitUntil(timeoutMillis = 10_000) { vm.isDisplayedCollageDrawable }
        vm.endSession()
    }

    /**
     * Ordered postcards at the attach step: the "your collage" cover is the
     * real render of the frozen layout, and recreating the screen (rotation)
     * keeps the same view-model held flow state, cover bitmaps included.
     */
    @Test
    fun orderedCoverIsTheFrozenCollageAndSurvivesRecreation() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        context.getSharedPreferences(dev.hryshyn.remanence.billing.LocalLabPostcardBilling.PREFS_NAME, Context.MODE_PRIVATE)
            .edit().clear().commit()
        val billing = dev.hryshyn.remanence.billing.LocalLabPostcardBilling.create(context)
        val vm = fixtureVm()
        val restoration = StateRestorationTester(composeRule)
        restoration.setContent {
            dev.hryshyn.remanence.ui.hold.HoldTheme {
                CreateScreen(vm, adapterFactory = null, requestPermissionOnAttach = false, billing = billing)
            }
        }
        driveToComposeCandidates(vm)
        composeRule.waitUntil(10_000) { !vm.collageChoices.isPreparing }
        composeRule.runOnIdle {
            assertTrue(vm.selectCollageCandidate(0))
            assertTrue(vm.freezeCollageSelection())
        }
        composeRule.waitUntil(10_000) { vm.isFrozenCollageDrawable }
        composeRule.runOnIdle { vm.attach() }
        composeRule.waitUntil(10_000) { vm.step.value == CreateViewModel.Step.FRONT }
        val state = vm.orderedPostcardState { error("the attach step creates the ordered state") }
        composeRule.waitUntil(10_000) { state.ownCollage != null }
        val real = state.ownCollage!!
        assertTrue(dev.hryshyn.remanence.ui.create.ordered.OwnCollageCover.isReal(real))
        assertTrue(real.id.contains(vm.frozenCollageSelection!!.candidateId.take(12)))
        assertSame(real, state.catalog.first())
        assertEquals(720, real.preview.width)
        assertEquals(2048, real.printSource!!.width)

        composeRule.onNodeWithTag("attach_mode_order").performClick()
        composeRule.onNodeWithTag("order_pick_cover").performClick()
        composeRule.runOnIdle { state.selectTab(true) }
        composeRule.onNodeWithTag("ordered_cover_image_${real.id}", useUnmergedTree = true).assertExists()
        composeRule.onNodeWithTag("ordered_own_collage").performClick()

        restoration.emulateSavedInstanceStateRestore()

        assertSame(state, vm.orderedPostcardState { error("recreation must reuse the draft's state") })
        assertSame(real, state.ownCollage)
        assertSame(real, state.picked)
        assertTrue(state.sheetOpen && state.readyTab)
        composeRule.onNodeWithTag("ordered_sheet").assertExists()
        composeRule.onNodeWithTag("ordered_cover_image_${real.id}", useUnmergedTree = true).assertExists()
        composeRule.onNodeWithTag("ordered_choose").performClick()
        composeRule.onNodeWithTag("ordered_flow").assertExists()
        composeRule.onNodeWithTag("ordered_cover_image_${real.id}", useUnmergedTree = true).assertExists()
        vm.endSession()
    }
}
