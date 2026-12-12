package dev.hryshyn.remanence.ui.create

import android.content.Context
import android.view.Surface
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.auth.SoftwareKekBoundary
import dev.hryshyn.remanence.capture.ProcessedStill
import dev.hryshyn.remanence.capture.StillProcessor
import dev.hryshyn.remanence.core.crypto.AccountIdentityGenerator
import dev.hryshyn.remanence.core.crypto.ManifestVideo
import dev.hryshyn.remanence.core.crypto.SenderRetryKeysetWrapper
import dev.hryshyn.remanence.core.data.db.FingerprintOrigin
import dev.hryshyn.remanence.core.data.db.RemanenceLocalDatabase
import dev.hryshyn.remanence.core.data.fingerprints.SealedFingerprintPersistence
import dev.hryshyn.remanence.core.data.network.DirectoryLookupResult
import dev.hryshyn.remanence.core.data.network.ResolvedHandleSnapshot
import dev.hryshyn.remanence.core.data.outbox.CapsuleOutboxStager
import dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots
import dev.hryshyn.remanence.core.data.storage.SenderRetryMaterialStore
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.core.model.KeyBundleId
import dev.hryshyn.remanence.core.model.NormalizedHandle
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.core.recognition.RecognitionProfile
import dev.hryshyn.remanence.ui.capsule.CapsulePhotoDialog
import dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource
import dev.hryshyn.remanence.ui.capsule.CardSound
import dev.hryshyn.remanence.ui.capsule.PresentationGrantAuthority
import dev.hryshyn.remanence.ui.capsule.VideoPlayer
import dev.hryshyn.remanence.ui.capsule.VideoSquare
import dev.hryshyn.remanence.ui.capsule.VideoSquarePreviewOverlay
import dev.hryshyn.remanence.ui.capsule.VoiceSound
import dev.hryshyn.remanence.ui.collage.BranchProvenance
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.collage.FontRegistry
import dev.hryshyn.remanence.ui.collage.StyleRegistry
import java.io.ByteArrayInputStream
import java.io.File
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class VideoSquareUxFixesTest {

    @get:Rule
    val composeRule = createComposeRule()

    private val testDispatcher = UnconfinedTestDispatcher()
    private lateinit var database: RemanenceLocalDatabase
    private lateinit var stagingDir: File
    private val testKekBoundary = SoftwareKekBoundary()
    private val testAlias = "test-video-ux-${UUID.randomUUID()}"
    private lateinit var testWrapper: SenderRetryKeysetWrapper
    private val ownerUuid = UUID.fromString("9d111111-2222-4333-8444-555555555555")
    private val bundleUuid = UUID.fromString("9d333333-4444-4555-8666-777777777777")
    private val identity = AccountIdentityGenerator().generate()

    @Before
    fun setUp() {
        testKekBoundary.createAes256GcmKey(testAlias)
        testWrapper = SenderRetryKeysetWrapper(testKekBoundary)
        Dispatchers.setMain(testDispatcher)
        val context = ApplicationProvider.getApplicationContext<Context>()
        database = Room.inMemoryDatabaseBuilder(context, RemanenceLocalDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        stagingDir = File(context.filesDir, "video-ux-staging").apply { mkdirs() }
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
        if (::database.isInitialized) database.close()
        stagingDir.deleteRecursively()
    }

    private fun newViewModel(): CreateViewModel {
        val roots = AccountScopedFileRoots(stagingDir)
        val retryStore = SenderRetryMaterialStore(roots)
        return CreateViewModel(
            directory = object : RecipientDirectoryPort {
                override suspend fun lookup(rawHandle: String) = DirectoryLookupResult.NotFound
            },
            accessTokenProvider = { null },
            identityProvider = {
                SenderIdentitySnapshot(
                    userId = ownerUuid.toString(),
                    handle = "mykola",
                    activeKeyBundleId = bundleUuid.toString(),
                    encryptionPrivateHandle = identity.encryptionPrivateHandle,
                    signingPrivateHandle = identity.signingPrivateHandle,
                )
            },
            persistence = object : SealedFingerprintPersistence {
                override suspend fun persist(capsuleId: String, origin: FingerprintOrigin, profileId: String, plaintextBytes: ByteArray) = "fp"
                override suspend fun hasBaseline(capsuleId: String, origin: FingerprintOrigin) = false
                override suspend fun decrypt(fingerprintId: String) = ByteArray(0)
                override suspend fun setPreferredOrigin(capsuleId: String, origin: FingerprintOrigin) = Unit
                override suspend fun deleteBaseline(capsuleId: String, origin: FingerprintOrigin) = Unit
            },
            outboxStager = CapsuleOutboxStager(database, roots, retryStore),
            profile = RecognitionProfile.postcardSiftRootSiftV1(),
            accountScopedFileRoots = roots,
            openPhotoSource = { id ->
                dev.hryshyn.remanence.create.PhotoSource { ByteArrayInputStream(ByteArray(8) { id.length.toByte() }) }
            },
            frontProcessor = object : StillProcessor {
                override fun process(jpegBytes: ByteArray) = ProcessedStill.Accepted(
                    profileId = dev.hryshyn.remanence.core.model.SiftRootSiftFingerprintCodec.PROFILE_ID,
                    serializedBytes = dev.hryshyn.remanence.test.CanonicalSiftFingerprintFixture.bytes(3),
                )
            },
            cpuDispatcher = testDispatcher,
            ioDispatcher = testDispatcher,
            senderRetryKeysetWrapper = testWrapper,
            senderRetryKekAlias = testAlias,
            enqueueUpload = { _, _ -> },
            pickedThumbnailLoader = { ImageBitmap(2, 2) },
        ).also { it.beginSession(1L, ownerUuid.toString()) }
    }

    private fun sampleVideo(): RecordedVideo {
        val poster = File(stagingDir, "poster-${UUID.randomUUID()}.jpg").apply { writeBytes(byteArrayOf(1, 2, 3, 4)) }
        return RecordedVideo(byteArrayOf(0, 0, 0, 16, 1, 2, 3, 4), durationMs = 4_200, size = 480, posterFile = poster)
    }

    private fun sampleScene(): CollageRenderer.Scene {
        val contentIds = listOf("p0", "p1", "p2")
        val expression = GeneratorExpression.ResolvedExpression(
            canvasVersion = 1,
            grammarId = "1",
            grammarVersion = 3,
            branchId = "hinge",
            input = GeneratorExpression.GeneratorInput(
                ownerId = "owner-1",
                epoch = 7L,
                photos = contentIds.mapIndexed { index, id ->
                    GeneratorExpression.PhotoRef(id, index, 1000, 1000, ('a' + index).toString().repeat(64))
                },
                note = null,
                music = null,
            ),
            placements = contentIds.mapIndexed { index, id ->
                GeneratorExpression.Placement(id, index * 120, 0, 120, 213, GeneratorExpression.CropWindow(0, 0, 10000, 10000), null, null)
            },
            noteTreatment = "regular-region",
            diagnostics = emptyList(),
            fontVersion = FontRegistry.VERSION,
            paletteVersion = CollageRenderer.PALETTE_REGISTRY_VERSION,
            expressionContractVersion = GeneratorExpression.EXPRESSION_CONTRACT_V4,
            noteRegion = null,
            style = GeneratorExpression.StyleBinding(
                "signal",
                requireNotNull(StyleRegistry.style("signal")).version,
                requireNotNull(StyleRegistry.digest("signal")),
            ),
            noteType = GeneratorExpression.TextType("StudySans", 22, 400, false, 25),
            musicRegion = null,
            provenance = BranchProvenance.marksFor(12, "score-3-equal", "alice"),
            decor = listOf(GeneratorExpression.SceneDecor(GeneratorExpression.DecorKind.CARRIER, 6, 5, 349, 627)),
        )
        return (
            CollageRenderer.prepare(
                expression,
                null,
                null,
                contentIds.associateWith { CollageRenderer.SourcePhoto(1000, 1000) },
                object : CollageRenderer.TextMeasurer {
                    override fun measure(request: CollageRenderer.TextMeasureRequest) =
                        CollageRenderer.TextMeasurement(minOf(request.maxWidth, request.text.length * 8), request.line, false)
                },
            ) as CollageRenderer.SceneResult.Ready
            ).scene
    }

    @Test
    fun tappingVideoTileDoesNotDeleteVideoAndOpensPreviewInstead() {
        val vm = newViewModel()
        vm.onResolved(
            ResolvedHandleSnapshot(
                userId = UserId(ownerUuid),
                handle = NormalizedHandle.parse("mykola"),
                keyBundleId = KeyBundleId(bundleUuid),
                suite = "HPKE_X25519_HKDF_SHA256_AES256GCM__ED25519",
                protocolVersion = 1,
                encryptionPublicKeysetB64Url = "enc",
                signingPublicKeysetB64Url = "sig",
                keyBundleStatus = "ACTIVE",
                directoryVersion = "v1",
            ),
        )
        vm.confirmRecipient()

        val video = sampleVideo()
        vm.setVideoSquare(video)
        assertNotNull(vm.videoSquare.value)
        assertEquals(listOf(video.posterPickerId), vm.photoSelection.selectedIds)

        // Direct toggle on the video poster must NOT remove the video.
        vm.togglePickedPhoto(video.posterPickerId)
        assertNotNull(vm.videoSquare.value)
        assertEquals(listOf(video.posterPickerId), vm.photoSelection.selectedIds)

        // And in UI: tapping the video tile opens the preview dialog instead of deleting it.
        composeRule.setContent {
            MaterialTheme {
                CreateScreen(viewModel = vm)
            }
        }
        // Recording a video first must keep the primary "choose photos" button visible (item 3).
        composeRule.onNodeWithTag("create_pick_photos").assertIsDisplayed().assertTextEquals("+ photo")
        composeRule.onNodeWithTag("create_photo_tile_0").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("video_preview_dialog").assertIsDisplayed()
        assertNotNull(vm.videoSquare.value)

        // Closing the preview keeps the recorded video intact.
        composeRule.onNodeWithTag("video_preview_close").performClick()
        composeRule.onNodeWithTag("video_preview_dialog").assertDoesNotExist()
        assertNotNull(vm.videoSquare.value)
        // The tile counts as one of five slots and shows its own explicit remove.
        composeRule.onNodeWithTag("create_selection_count").assertTextEquals("video · 1 of 5")
        composeRule.onNodeWithTag("create_photo_remove_0", useUnmergedTree = true).assertExists()

        // Deleting from the preview dialog explicitly clears the video.
        composeRule.onNodeWithTag("create_photo_tile_0").performScrollTo().performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("video_preview_dialog").assertExists()
        composeRule.onNodeWithTag("video_preview_delete").performClick()
        assertNull(vm.videoSquare.value)
    }

    @Test
    fun designChoiceOverlayDrawsViewfinderOverVideoSquareTile() {
        val scene = sampleScene()
        composeRule.setContent {
            Box(Modifier.size(360.dp, 640.dp)) {
                VideoSquarePreviewOverlay(
                    scene = scene,
                    posterContentId = "p0",
                    durationMs = 4_200,
                )
            }
        }
        composeRule.onNodeWithTag("design_video_viewfinder").assertExists()
    }

    @Test
    fun capsuleVideoSquarePausesAndResumesOnTap() {
        val scene = sampleScene()
        val video = ManifestVideo(
            blobId = UUID.fromString("b1000000-0000-4000-8000-000000000010"),
            durationMs = 4_200,
            size = 480,
            posterContentId = "p0",
        )
        val player = object : VideoPlayer {
            override var sounding by mutableStateOf(false)
            override var paused by mutableStateOf(false)
            override var elapsedMs by mutableIntStateOf(0)
            override var showing by mutableStateOf(true)
            override fun attach(surface: Surface?) = Unit
            override fun press() {
                when {
                    sounding -> {
                        sounding = false
                        paused = true
                        elapsedMs = 1_500
                    }
                    paused -> {
                        sounding = true
                        paused = false
                    }
                    else -> {
                        sounding = true
                        paused = false
                        elapsedMs = 0
                    }
                }
            }
            override fun release() = Unit
        }
        composeRule.setContent {
            Box(Modifier.size(360.dp, 640.dp)) {
                VideoSquare(scene = scene, video = video, posterSide = 480, player = player)
            }
        }
        val tile = composeRule.onNodeWithTag("capsule_video_square")
        tile.assertContentDescriptionEquals("watch the video with sound")
        tile.performClick()
        assertTrue(player.sounding)
        tile.assertContentDescriptionEquals("pause the video")
        tile.performClick()
        assertTrue(player.paused)
        assertEquals(false, player.sounding)
        tile.assertContentDescriptionEquals("resume the video")
        // Countdown timer shows remaining seconds (4200 - 1500 = 2700ms -> 0:02).
        tile.assertTextEquals("0:02")
        tile.performClick()
        assertTrue(player.sounding)
        assertEquals(false, player.paused)
        tile.assertContentDescriptionEquals("pause the video")
    }

    @Test
    fun carouselRendersVideoPlayerWithScrubSliderForVideoPosterPage() {
        val poster = ImageBitmap(16, 16)
        val photo = ImageBitmap(16, 16)
        val film = VoiceSound(byteArrayOf(0, 0, 0, 16, 1, 2, 3, 4))
        composeRule.setContent {
            MaterialTheme {
                CapsulePhotoDialog(
                    photoIds = listOf("p0", "p1"),
                    images = mapOf("p0" to poster, "p1" to photo),
                    initialPhotoId = "p0",
                    validateAccess = {},
                    onAccessLost = {},
                    onDismiss = {},
                    videoPosterId = "p0",
                    videoDurationMs = 4_200,
                    videoFilm = film,
                    cardSound = CardSound(),
                )
            }
        }
        composeRule.onNodeWithTag("capsule_original_video_0").assertIsDisplayed()
        composeRule.onNodeWithTag("capsule_carousel_video_slider").assertIsDisplayed()
        // Closing carousel must NOT wipe the capsule's shared video buffer.
        assertTrue(film.size > 0)
    }

    @Test
    fun carouselVideoNeverAutoplaysAndKeepsAudioFocusFree() {
        val poster = ImageBitmap(16, 16)
        val film = VoiceSound(byteArrayOf(0, 0, 0, 16, 1, 2, 3, 4))
        val cardSound = CardSound()
        var otherStopped = false
        val probe = Any()
        composeRule.setContent {
            MaterialTheme {
                CapsulePhotoDialog(
                    photoIds = listOf("p0"),
                    images = mapOf("p0" to poster),
                    initialPhotoId = "p0",
                    validateAccess = {},
                    onAccessLost = {},
                    onDismiss = {},
                    videoPosterId = "p0",
                    videoDurationMs = 4_200,
                    videoFilm = film,
                    cardSound = cardSound,
                )
            }
        }
        composeRule.waitForIdle()
        // Opening the page must not claim the card's audio: someone else's claim stays untouched.
        cardSound.claim(probe) { otherStopped = true }
        composeRule.waitForIdle()
        assertEquals(false, otherStopped)
        // The first frame stays as a quiet "play" surface until the viewer taps.
        composeRule.onNodeWithTag("capsule_carousel_video_surface")
            .assertIsDisplayed().assertContentDescriptionEquals("watch the video with sound")
    }

    @Test
    fun presentationGrantRemainingMillisUsesMonotonicClock() {
        val authority = PresentationGrantAuthority()
        val owner = UserId(ownerUuid)
        val grant = authority.issue(
            ownerUserId = owner,
            capsuleId = UUID.randomUUID(),
            source = CapsulePresentationSource.OUTBOX,
            scanGeneration = 1,
        )
        val remaining = authority.remainingMillis(grant.grantId, owner)
        assertNotNull(remaining)
        assertTrue("expected positive monotonic remaining lifetime, got $remaining", remaining!! in 1L..600_000L)
    }
}
