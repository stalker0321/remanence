package dev.hryshyn.remanence.ui.create

import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.DpRect
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.hold.HoldTheme
import java.io.ByteArrayOutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CropCorrectionSurfaceTest {
    private val DpRect.width get() = right - left
    private val DpRect.height get() = bottom - top
    @get:Rule val composeRule = createAndroidComposeRule<ComponentActivity>()

    private fun source(width: Int = 120, height: Int = 80): GeneratorPreviewSource {
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        for (y in 0 until height) for (x in 0 until width) {
            bitmap.setPixel(x, y, android.graphics.Color.rgb(x * 255 / (width - 1), y * 255 / (height - 1), 128))
        }
        val bytes = ByteArrayOutputStream().use {
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)
            it.toByteArray()
        }
        bitmap.recycle()
        return GeneratorPreviewSource("photo", bytes, width, height)
    }

    private fun stage(
        initial: CreateViewModel.CropCorrection? = null,
        onUpdate: (CreateViewModel.CropCorrection) -> Unit = {},
        onBack: () -> Unit = {},
        onReset: () -> Unit = {},
        onDone: () -> Unit = {},
    ) {
        val image = source()
        var correction by mutableStateOf(initial)
        composeRule.setContent {
            HoldTheme {
                Column(Modifier.width(320.dp).height(540.dp)) {
                    CropStageContent(
                        source = image, slotAspect = 1f,
                        baseCrop = GeneratorExpression.CropWindow(2_000, 1_000, 4_000, 6_000),
                        correction = correction,
                        onUpdate = { z, x, y ->
                            correction = CreateViewModel.CropCorrection("photo", z, x, y)
                            onUpdate(requireNotNull(correction))
                        },
                        onReset = onReset, onDone = onDone, onBack = onBack,
                    )
                }
            }
        }
    }

    @Test
    fun frameIsStaticCenteredWithSlotAspectAndPhotoExtendsBeyondIt() {
        stage()
        val workspace = composeRule.onNodeWithTag("crop_workspace").getBoundsInRoot()
        val frame = composeRule.onNodeWithTag("crop_frame").getBoundsInRoot()
        val image = composeRule.onNodeWithTag("crop_image").getUnclippedBoundsInRoot()
        assertEquals(1f, frame.width.value / frame.height.value, .01f)
        assertEquals((workspace.left.value + workspace.right.value) / 2, (frame.left.value + frame.right.value) / 2, 1f)
        assertEquals((workspace.top.value + workspace.bottom.value) / 2, (frame.top.value + frame.bottom.value) / 2, 1f)
        assertTrue(frame.left > workspace.left + 8.dp && frame.top > workspace.top + 8.dp)
        // Photo covers the whole frame and is larger than it (dimmed context).
        assertTrue(image.left <= frame.left + .5.dp && image.right >= frame.right - .5.dp)
        assertTrue(image.top <= frame.top + .5.dp && image.bottom >= frame.bottom - .5.dp)
        assertEquals(1.5f, image.width.value / image.height.value, .01f)
        assertTrue(image.width > frame.width)
        composeRule.onNodeWithTag("crop_done").assertIsDisplayed()
        composeRule.onNodeWithTag("crop_zoom").assertDoesNotExist()
    }

    @Test
    fun draggingRightMovesPhotoRightWhileFrameStaysStill() {
        // Start zoomed so the photo has room to move both ways.
        stage(initial = CreateViewModel.CropCorrection("photo", 1.2f, 0f, 0f))
        val imageBefore = composeRule.onNodeWithTag("crop_image").getUnclippedBoundsInRoot()
        val frameBefore = composeRule.onNodeWithTag("crop_frame").getBoundsInRoot()
        composeRule.onNodeWithTag("crop_source_surface").performTouchInput {
            down(Offset(width * .5f, height * .5f))
            moveBy(Offset(width * .05f, 0f))
            up()
        }
        val imageAfter = composeRule.onNodeWithTag("crop_image").getUnclippedBoundsInRoot()
        assertTrue(imageAfter.left > imageBefore.left + 5.dp)
        assertEquals(imageBefore.width.value, imageAfter.width.value, .5f)
        assertEquals(frameBefore, composeRule.onNodeWithTag("crop_frame").getBoundsInRoot())
    }

    @Test
    fun pinchingZoomsPhotoAndAccumulatesWhileFrameStaysStill() {
        var latest: CreateViewModel.CropCorrection? = null
        stage(onUpdate = { latest = it })
        val frameBefore = composeRule.onNodeWithTag("crop_frame").getBoundsInRoot()
        val before = composeRule.onNodeWithTag("crop_image").getUnclippedBoundsInRoot()
        composeRule.onNodeWithTag("crop_source_surface").performTouchInput {
            down(0, Offset(width * .40f, height * .5f))
            down(1, Offset(width * .60f, height * .5f))
            updatePointerTo(0, Offset(width * .39f, height * .5f))
            updatePointerTo(1, Offset(width * .61f, height * .5f))
            move()
            updatePointerTo(0, Offset(width * .38f, height * .5f))
            updatePointerTo(1, Offset(width * .62f, height * .5f))
            move()
            up(0)
            up(1)
        }
        assertEquals(1.2f, requireNotNull(latest).zoom, .01f)
        val after = composeRule.onNodeWithTag("crop_image").getUnclippedBoundsInRoot()
        assertEquals(before.width.value * 1.2f, after.width.value, 2f)
        assertEquals(frameBefore, composeRule.onNodeWithTag("crop_frame").getBoundsInRoot())
    }

    @Test
    fun draggingOutsideTheFrameStillPansThePhoto() {
        stage(initial = CreateViewModel.CropCorrection("photo", 1.2f, 0f, 0f))
        val before = composeRule.onNodeWithTag("crop_image").getUnclippedBoundsInRoot()
        composeRule.onNodeWithTag("crop_source_surface").performTouchInput {
            down(Offset(width * .02f, height * .5f))
            moveBy(Offset(width * .05f, 0f))
            up()
        }
        assertTrue(composeRule.onNodeWithTag("crop_image").getUnclippedBoundsInRoot().left > before.left + 5.dp)
    }

    @Test
    fun cancelResetAndDoneRemainReachable() {
        var backs = 0
        var resets = 0
        var dones = 0
        stage(onBack = { backs++ }, onReset = { resets++ }, onDone = { dones++ })
        composeRule.onNodeWithTag("crop_back").assertIsDisplayed().performClick()
        composeRule.onNodeWithTag("crop_reset").assertIsDisplayed().performClick()
        composeRule.onNodeWithTag("crop_done").assertIsDisplayed().performClick()
        assertEquals(1, backs)
        assertEquals(1, resets)
        assertEquals(1, dones)
    }

    @Test fun semanticCropActionsMoveAndZoomThePhotoUnderTheStaticFrame() {
        stage()
        val frameBefore = composeRule.onNodeWithTag("crop_frame").getBoundsInRoot()
        val before = composeRule.onNodeWithTag("crop_image").getUnclippedBoundsInRoot()
        val actions = composeRule.onNodeWithTag("crop_frame").fetchSemanticsNode().config[SemanticsActions.CustomActions]
        composeRule.runOnIdle {
            assertEquals(6, actions.size)
            assertTrue(actions.single { it.label == "move crop right" }.action())
        }
        val moved = composeRule.onNodeWithTag("crop_image").getUnclippedBoundsInRoot()
        assertTrue(moved.left < before.left)
        val zoomActions = composeRule.onNodeWithTag("crop_frame").fetchSemanticsNode().config[SemanticsActions.CustomActions]
        composeRule.runOnIdle {
            assertTrue(zoomActions.single { it.label == "zoom in" }.action())
        }
        assertTrue(composeRule.onNodeWithTag("crop_image").getUnclippedBoundsInRoot().width > moved.width)
        assertEquals(frameBefore, composeRule.onNodeWithTag("crop_frame").getBoundsInRoot())
    }

    @Test
    fun savedTransformAndReopenedCropHaveTheSameFrameBounds() {
        val image = source()
        var saved by mutableStateOf(false)
        composeRule.setContent {
            Column(Modifier.width(320.dp).height(540.dp)) {
                CropStageContent(
                    source = image, slotAspect = 1f,
                    baseCrop = if (saved) GeneratorExpression.CropWindow(2_000, 1_750, 3_333, 5_000)
                        else GeneratorExpression.CropWindow(2_000, 1_000, 4_000, 6_000),
                    correction = if (saved) null else CreateViewModel.CropCorrection("photo", 1.2f, 10f, -5f),
                    onUpdate = { _, _, _ -> }, onReset = {}, onDone = {}, onBack = {},
                )
            }
        }
        val before = composeRule.onNodeWithTag("crop_frame").getBoundsInRoot()
        composeRule.runOnIdle { saved = true }
        val after = composeRule.onNodeWithTag("crop_frame").getBoundsInRoot()
        assertEquals(before.left.value, after.left.value, .5f)
        assertEquals(before.top.value, after.top.value, .5f)
        assertEquals(before.width.value, after.width.value, .5f)
        assertEquals(before.height.value, after.height.value, .5f)
    }
}
