package dev.hryshyn.remanence.ui.capsule

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertSame
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/** The back reads its stamp registry off the main thread and draws nothing before it is measured. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class PostcardBackLoadTest {

    @get:Rule
    val composeRule = createComposeRule()

    private val scene = CollageRenderer.Scene(
        canvasWidth = 360,
        canvasHeight = 640,
        styleId = "press",
        paper = 0xFF333633.toInt(),
        ink = 0xFFF0F0F0.toInt(),
        sound = 0xFF000000.toInt(),
        soundInk = 0xFFFFFFFF.toInt(),
        photos = emptyList(),
        note = null,
        music = null,
        decor = emptyList(),
    )

    @Test
    fun theRegistryLoadsInTheBackgroundAndTheStampFollows() {
        PostcardStamps.forget()
        composeRule.setContent { Box(Modifier.size(300.dp, 200.dp)) { PostcardBack(scene, letter = null, stamp = null) } }
        composeRule.waitUntil(timeoutMillis = 10_000) { PostcardStamps.cachedArt() != null }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("card_back_stamp").assertExists()
        composeRule.onNodeWithTag("card_back_postmark").assertExists()
    }

    @Test
    fun aCachedRegistryIsUsedOnTheFirstFrame() {
        val assets = ApplicationProvider.getApplicationContext<android.content.Context>().assets
        val loaded = PostcardStamps.art(assets)
        assertSame(loaded, PostcardStamps.cachedArt())
        composeRule.setContent { Box(Modifier.size(300.dp, 200.dp)) { PostcardBack(scene, letter = null, stamp = null) } }
        composeRule.onNodeWithTag("card_back_stamp").assertExists()
    }

    @Test
    fun anUnmeasuredBackDrawsNothingAndDoesNotFail() {
        val assets = ApplicationProvider.getApplicationContext<android.content.Context>().assets
        assertNotNull(PostcardStamps.art(assets))
        composeRule.setContent { Box(Modifier.size(0.dp)) { PostcardBack(scene, letter = "Hello", stamp = null) } }
        composeRule.onNodeWithTag("capsule_card_back").assertExists()
        composeRule.onNodeWithTag("card_back_stamp").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_letter_back").assertDoesNotExist()
    }
}
