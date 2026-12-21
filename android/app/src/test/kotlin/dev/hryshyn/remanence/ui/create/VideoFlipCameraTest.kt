package dev.hryshyn.remanence.ui.create

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [34])
class VideoFlipCameraTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun frontIsTheDefaultWhenBothCamerasExist() {
        assertEquals(CameraFacing.Front, CameraFacing.choose(CameraFacing.Front, hasFront = true, hasBack = true))
    }

    @Test
    fun fallsBackToTheOtherCameraWhenOneIsMissing() {
        assertEquals(CameraFacing.Back, CameraFacing.choose(CameraFacing.Front, hasFront = false, hasBack = true))
        assertEquals(CameraFacing.Front, CameraFacing.choose(CameraFacing.Back, hasFront = true, hasBack = false))
        assertNull(CameraFacing.choose(CameraFacing.Front, hasFront = false, hasBack = false))
    }

    @Test
    fun otherTogglesBothWays() {
        assertEquals(CameraFacing.Back, CameraFacing.Front.other())
        assertEquals(CameraFacing.Front, CameraFacing.Back.other())
    }

    @Test
    fun flipIsOfferedOnlyBeforeATakeWithTwoCameras() {
        assertTrue(flipVisible(ready = true, canFlip = true, recording = false, measuring = false))
        assertFalse(flipVisible(ready = false, canFlip = true, recording = false, measuring = false))
        assertFalse(flipVisible(ready = true, canFlip = false, recording = false, measuring = false))
        assertFalse(flipVisible(ready = true, canFlip = true, recording = true, measuring = false))
        assertFalse(flipVisible(ready = true, canFlip = true, recording = false, measuring = true))
    }

    @Test
    fun buttonTogglesFrontToBackAndBackToFrontWithLabels() {
        var facing by mutableStateOf(CameraFacing.Front)
        val clicks = mutableListOf<CameraFacing>()
        compose.setContent {
            FlipCameraButton(facing, onClick = { clicks += facing; facing = facing.other() })
        }
        val button = compose.onNodeWithTag("video_flip")
        button.assertIsDisplayed().assertContentDescriptionEquals("switch to the back camera")
        button.performClick()
        compose.waitForIdle()
        button.assertContentDescriptionEquals("switch to the front camera")
        button.performClick()
        compose.waitForIdle()
        button.assertContentDescriptionEquals("switch to the back camera")
        assertEquals(listOf(CameraFacing.Front, CameraFacing.Back), clicks)
    }

    @Test
    fun buttonIsGoneWhileRecordingOrWithOneCamera() {
        var recording by mutableStateOf(false)
        var canFlip by mutableStateOf(true)
        compose.setContent {
            if (flipVisible(true, canFlip, recording, false)) FlipCameraButton(CameraFacing.Front, onClick = {})
        }
        compose.onNodeWithTag("video_flip").assertIsDisplayed()
        recording = true
        compose.waitForIdle()
        compose.onNodeWithTag("video_flip").assertDoesNotExist()
        recording = false
        canFlip = false
        compose.waitForIdle()
        compose.onNodeWithTag("video_flip").assertDoesNotExist()
    }
}
