package dev.hryshyn.remanence.ui.scan

import android.content.Context
import androidx.activity.ComponentActivity
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performScrollTo
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.capture.CapturePermissionStep
import dev.hryshyn.remanence.capture.FakeStillCameraAdapter
import dev.hryshyn.remanence.core.data.db.RemanenceLocalDatabase
import dev.hryshyn.remanence.core.data.fingerprints.SealedFingerprintPersistence
import dev.hryshyn.remanence.core.recognition.RecognitionProfile
import dev.hryshyn.remanence.ui.create.CreateTestViewModels
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * A recipient holding a 9-char card code reaches «на обороте есть код» while
 * the camera permission is still unresolved: the code entry is on screen and
 * clickable, and no system dialog is raised on its own.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ScanCodeEntryBeforeCameraTest {

    @get:Rule
    val composeRule = createAndroidComposeRule<ComponentActivity>()

    private val testDispatcher = UnconfinedTestDispatcher()
    private val owned = CreateTestViewModels(testDispatcher.scheduler)
    private lateinit var database: RemanenceLocalDatabase

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        val context = ApplicationProvider.getApplicationContext<Context>()
        database = Room.inMemoryDatabaseBuilder(context, RemanenceLocalDatabase::class.java)
            .allowMainThreadQueries()
            .build()
    }

    @After
    fun tearDown() {
        runBlocking { owned.clearAndJoin() }
        Dispatchers.resetMain()
        if (::database.isInitialized) database.close()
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

        override suspend fun setPreferredOrigin(
            capsuleId: String,
            origin: dev.hryshyn.remanence.core.data.db.FingerprintOrigin,
        ) = Unit

        override suspend fun deleteBaseline(
            capsuleId: String,
            origin: dev.hryshyn.remanence.core.data.db.FingerprintOrigin,
        ) = Unit
    }

    @Test
    fun cardCodeEntryIsVisibleAndClickableBeforeCameraPermission() {
        val vm = owned.own(ScanViewModel(
            persistence = NoPersistence(),
            database = database,
            profile = RecognitionProfile.postcardSiftRootSiftV1(),
            identityProvider = { null },
            trustedSenderKeys = dev.hryshyn.remanence.identity.DirectorySenderKeyStore(
                directoryFetch = { error("unreachable") },
                ownAccount = { null },
            ),
            presentationGrants = dev.hryshyn.remanence.ui.capsule.PresentationGrantAuthority(
                dev.hryshyn.remanence.core.recognition.ScanGrantManager(clockMillis = { 0L }),
            ),
            frontProcessor = { error("no capture expected") },
            candidateIndexProvider = { ScanCandidateIndex.EMPTY },
            incomingPresentationPreparation = null,
            cpuDispatcher = testDispatcher,
            ioDispatcher = testDispatcher,
        ))
        var cameraBuilt = 0
        composeRule.setContent {
            MaterialTheme {
                ScanScreen(
                    viewModel = vm,
                    adapterFactory = { cameraBuilt++; FakeStillCameraAdapter() },
                    // Production default: the surface itself would resolve permission.
                    requestPermissionOnAttach = true,
                    newProofVm = { error("opened only on tap") },
                    codeEntryEnabled = true,
                )
            }
        }
        composeRule.waitForIdle()

        composeRule.onNodeWithTag("pending_card_entry").performScrollTo()
            .assertIsDisplayed().assertHasClickAction()
        // Permission is unresolved and was not forced; the camera is one explicit tap.
        assertEquals(CapturePermissionStep.NotRequested, vm.frontAttempt.permission)
        composeRule.onNodeWithTag("capture_permission_manual_allow").performScrollTo().assertIsDisplayed()
        assertEquals(0, cameraBuilt)
    }
}
