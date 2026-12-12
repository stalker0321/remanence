package dev.hryshyn.remanence.ui.create

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import dev.hryshyn.remanence.core.data.db.RemanenceLocalDatabase
import dev.hryshyn.remanence.core.data.fingerprints.SealedFingerprintPersistence
import dev.hryshyn.remanence.core.data.network.DirectoryLookupResult
import dev.hryshyn.remanence.core.data.network.MusicTrackHit
import dev.hryshyn.remanence.core.data.network.ResolvedHandleSnapshot
import dev.hryshyn.remanence.core.model.KeyBundleId
import dev.hryshyn.remanence.core.model.NormalizedHandle
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.core.recognition.RecognitionProfile
import dev.hryshyn.remanence.auth.SoftwareKekBoundary
import dev.hryshyn.remanence.core.crypto.SenderRetryKeysetWrapper
import dev.hryshyn.remanence.core.data.storage.SenderRetryMaterialStore

/**
 * Content screen v2: a recorded voice and a chosen song coexist as drafts;
 * [CreateViewModel.activeSoundKind] decides which one is on the card and
 * sealed. Only an explicit delete drops a draft.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CreateSoundSwitchTest {

    private val testDispatcher = UnconfinedTestDispatcher()

    private lateinit var database: RemanenceLocalDatabase
    private lateinit var stagingDir: File

    private val testKekBoundary = SoftwareKekBoundary()
    private val testAlias = "test-sender-retry-${java.util.UUID.randomUUID()}"
    private lateinit var testWrapper: SenderRetryKeysetWrapper

    @Before
    fun setUp() {
        testKekBoundary.createAes256GcmKey(testAlias)
        testWrapper = SenderRetryKeysetWrapper(testKekBoundary)
        Dispatchers.setMain(testDispatcher)
        val context = ApplicationProvider.getApplicationContext<Context>()
        database = Room.inMemoryDatabaseBuilder(context, RemanenceLocalDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        stagingDir = File(context.filesDir, "music-selection-staging").apply { mkdirs() }
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
        if (::database.isInitialized) database.close()
        stagingDir.deleteRecursively()
    }

    private class NoPersistence : SealedFingerprintPersistence {
        override suspend fun persist(
            capsuleId: String,
            origin: dev.hryshyn.remanence.core.data.db.FingerprintOrigin,
            profileId: String,
            plaintextBytes: ByteArray,
        ): String = "fp"

        override suspend fun hasBaseline(
            capsuleId: String,
            origin: dev.hryshyn.remanence.core.data.db.FingerprintOrigin,
        ): Boolean = false

        override suspend fun decrypt(fingerprintId: String): ByteArray = ByteArray(0)

        override suspend fun setPreferredOrigin(capsuleId: String, origin: dev.hryshyn.remanence.core.data.db.FingerprintOrigin) = Unit

        override suspend fun deleteBaseline(
            capsuleId: String,
            origin: dev.hryshyn.remanence.core.data.db.FingerprintOrigin,
        ) = Unit
    }

    private class SelfDirectory : RecipientDirectoryPort {
        override suspend fun lookup(rawHandle: String): DirectoryLookupResult =
            DirectoryLookupResult.NotFound
    }

    private fun viewModel(): CreateViewModel {
        val retryStore = SenderRetryMaterialStore(dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots(stagingDir))
        return CreateViewModel(
            directory = SelfDirectory(),
            accessTokenProvider = { null },
            identityProvider = { null },
            persistence = NoPersistence(),
            outboxStager = dev.hryshyn.remanence.core.data.outbox.CapsuleOutboxStager(database, dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots(stagingDir), retryStore),
            profile = RecognitionProfile.postcardSiftRootSiftV1(),
            accountScopedFileRoots = dev.hryshyn.remanence.core.data.storage.AccountScopedFileRoots(stagingDir),
            openPhotoSource = { error("photo picker not used in this test") },
            senderRetryKeysetWrapper = testWrapper,
            senderRetryKekAlias = testAlias,
            enqueueUpload = { _, _ -> },
        )
    }

    private fun hit() = MusicTrackHit(
        id = "be30e36b-1111-4111-8111-000000000001",
        title = "505",
        artists = listOf("Arctic Monkeys"),
        version = null,
        release = "Favourite Worst Nightmare",
        year = 2007,
        durationMs = 253000L,
        artworkAvailable = true,
    )

    private fun voice() = RecordedVoice(
        byteArrayOf(0, 0, 0, 16) + "ftypM4A ".toByteArray() + ByteArray(32), 4200, IntArray(48) { it * 5 },
    )

    private fun video(): RecordedVideo {
        val poster = File(stagingDir, "poster-${java.util.UUID.randomUUID()}.jpg").apply { writeBytes(byteArrayOf(1, 2, 3, 4)) }
        return RecordedVideo(byteArrayOf(0, 0, 0, 16, 1, 2, 3, 4), durationMs = 4_200, size = 480, posterFile = poster)
    }

    private fun content(vm: CreateViewModel) {
        vm.beginSession(1L, "11111111-2222-4333-8444-555555555555")
        vm.onResolved(
            ResolvedHandleSnapshot(
                userId = UserId(java.util.UUID.fromString("9d111111-2222-4333-8444-555555555555")),
                handle = NormalizedHandle.parse("mykola"),
                keyBundleId = KeyBundleId(java.util.UUID.fromString("9d333333-4444-4555-8666-777777777777")),
                suite = "HPKE_X25519_HKDF_SHA256_AES256GCM__ED25519",
                protocolVersion = 1,
                encryptionPublicKeysetB64Url = "enc",
                signingPublicKeysetB64Url = "sig",
                keyBundleStatus = "ACTIVE",
                directoryVersion = "v1",
            ),
        )
        vm.confirmRecipient()
    }

    @Test
    fun songAfterVoiceKeepsTheVoiceDraftAndOnlyTheSongIsActive() = runTest {
        val vm = viewModel()
        val recorded = voice()
        vm.setVoiceNote(recorded)
        assertEquals(CreateViewModel.SoundKind.VOICE, vm.activeSoundKind.value)
        vm.setMusicSelection(hit())
        assertEquals(CreateViewModel.SoundKind.SONG, vm.activeSoundKind.value)
        assertEquals(hit(), vm.musicSelection.value)
        assertNull(vm.voiceNote.value)
        assertSame(recorded, vm.voiceDraft.value)
        assertEquals(4200, recorded.durationMs)
    }

    @Test
    fun voiceAfterSongKeepsTheSongDraft() = runTest {
        val vm = viewModel()
        vm.setMusicSelection(hit())
        val recorded = voice()
        vm.setVoiceNote(recorded)
        assertEquals(CreateViewModel.SoundKind.VOICE, vm.activeSoundKind.value)
        assertNull(vm.musicSelection.value)
        assertSame(recorded, vm.voiceNote.value)
        assertEquals(hit(), vm.songDraft.value)
    }

    @Test
    fun switchingBackRestoresTheVoiceImmediatelyWithItsBytesIntact() = runTest {
        val vm = viewModel()
        val recorded = voice()
        val bytes = recorded.sound().copyOf()
        vm.setVoiceNote(recorded)
        vm.setMusicSelection(hit())
        vm.setActiveSound(CreateViewModel.SoundKind.VOICE)
        assertSame(recorded, vm.voiceNote.value)
        assertNull(vm.musicSelection.value)
        assertTrue(bytes.contentEquals(vm.voiceNote.value!!.sound()))
        vm.setActiveSound(CreateViewModel.SoundKind.SONG)
        assertEquals(hit(), vm.musicSelection.value)
        assertNull(vm.voiceNote.value)
        assertSame(recorded, vm.voiceDraft.value)
    }

    @Test
    fun openingAnEmptyTabNeverSilencesTheActiveSound() = runTest {
        val vm = viewModel()
        vm.setMusicSelection(hit())
        vm.setActiveSound(CreateViewModel.SoundKind.VOICE)
        assertEquals(CreateViewModel.SoundKind.SONG, vm.activeSoundKind.value)
        assertEquals(hit(), vm.musicSelection.value)
    }

    @Test
    fun onlyAnExplicitDeleteDropsADraft() = runTest {
        val vm = viewModel()
        vm.setVoiceNote(voice())
        vm.setMusicSelection(hit())
        vm.clearMusicSelection()
        assertNull(vm.songDraft.value)
        assertNotNull(vm.voiceDraft.value)
        // Deleting the song does not silently activate the voice.
        assertEquals(CreateViewModel.SoundKind.NONE, vm.activeSoundKind.value)
        vm.setActiveSound(CreateViewModel.SoundKind.VOICE)
        assertNotNull(vm.voiceNote.value)
        vm.setVoiceNote(null)
        assertNull(vm.voiceDraft.value)
        assertNull(vm.voiceNote.value)
        assertEquals(CreateViewModel.SoundKind.NONE, vm.activeSoundKind.value)
    }

    @Test
    fun leavingTheSurfaceDropsBothDrafts() = runTest {
        val vm = viewModel()
        vm.setVoiceNote(voice())
        vm.setMusicSelection(hit())
        vm.endSession()
        assertNull(vm.songDraft.value)
        assertNull(vm.voiceDraft.value)
        assertEquals(CreateViewModel.SoundKind.NONE, vm.activeSoundKind.value)
    }

    @Test
    fun theCollageInputReadsOnlyTheActiveSound() = runTest {
        val vm = viewModel()
        vm.setVoiceNote(voice())
        vm.setMusicSelection(hit())
        // Song active: the chooser sees the track and no voice.
        assertNotNull(vm.collageChooserTrackFor(vm.musicSelection.value))
        assertNull(vm.prepareInputs().voice)
        assertNotNull(vm.prepareInputs().trackId)
        vm.setActiveSound(CreateViewModel.SoundKind.VOICE)
        assertNull(vm.prepareInputs().trackId)
        assertNotNull(vm.prepareInputs().voice)
    }

    @Test
    fun photoPickerAddsOnlyUpToTheRemainingSlotsAndKeepsExistingPhotos() = runTest {
        val vm = viewModel()
        content(vm)
        vm.addPickedPhotos(listOf("a", "b"))
        assertEquals(2, vm.remainingMediaSlots)
        vm.addPickedPhotos(listOf("b", "c", "d", "e", "f", "g"))
        assertEquals(listOf("a", "b", "c", "d"), vm.pickedPhotoIds.value)
        assertEquals(0, vm.remainingMediaSlots)
        vm.addPickedPhotos(listOf("z"))
        assertEquals(4, vm.mediaCount)
    }

    @Test
    fun theVideoFrameTakesOneSlotAndRemovalIsExplicit() = runTest {
        val vm = viewModel()
        content(vm)
        vm.addPickedPhotos(listOf("a", "b"))
        val recorded = video()
        vm.setVideoSquare(recorded)
        assertEquals(3, vm.mediaCount)
        assertEquals(1, vm.remainingMediaSlots)
        vm.addPickedPhotos(listOf("c", "d"))
        assertEquals(4, vm.mediaCount)
        assertEquals(recorded.posterPickerId, vm.pickedPhotoIds.value.last())
        assertNotNull(vm.videoSquare.value)
        // A photo's remove never touches the video; the video frame is not removable as a photo.
        vm.removePickedPhoto(recorded.posterPickerId)
        assertNotNull(vm.videoSquare.value)
        vm.removePickedPhoto("a")
        assertEquals(listOf("b", "c", recorded.posterPickerId), vm.pickedPhotoIds.value)
        assertEquals(listOf("b", "c", recorded.posterPickerId), vm.photoSelection.selectedIds)
        vm.setVideoSquare(null)
        assertNull(vm.videoSquare.value)
        assertEquals(listOf("b", "c"), vm.pickedPhotoIds.value)
    }

    @Test
    fun creatorCeilingIsFourMediaItemsWhileTheWireAndReceiverStayAtFive() = runTest {
        // Creator intake: 4 photos, or 3 photos + the video square's frame.
        assertEquals(4, PhotoSelectionState.MAX_PHOTOS)
        assertEquals(3, PhotoSelectionState.MIN_PHOTOS)
        val photosOnly = viewModel()
        content(photosOnly)
        photosOnly.addPickedPhotos(listOf("a", "b", "c", "d", "e"))
        assertEquals(4, photosOnly.mediaCount)

        val withVideo = viewModel()
        content(withVideo)
        withVideo.addPickedPhotos(listOf("a", "b", "c"))
        withVideo.setVideoSquare(video())
        assertEquals(4, withVideo.mediaCount)
        assertEquals(0, withVideo.remainingMediaSlots)
        withVideo.addPickedPhotos(listOf("x"))
        assertEquals(4, withVideo.mediaCount)

        // Receiver / wire / codec limits are untouched: legacy 5-photo capsules still open.
        assertEquals(5, dev.hryshyn.remanence.core.model.ProtocolV1Limits.PHOTO_COUNT_MAX)
        assertEquals(5, dev.hryshyn.remanence.core.crypto.PendingCapsulePublisher.MAX_PHOTOS)
    }
}
