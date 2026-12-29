package dev.hryshyn.remanence.ui.capsule

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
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

    @Test
    fun whileACardIsMadeATapOnTheStampChangesItAndNothingComesUp() {
        assertNotNull(PostcardStamps.art(ApplicationProvider.getApplicationContext<android.content.Context>().assets))
        val stamp = dev.hryshyn.remanence.core.model.PostcardBackStamp(cityId = "rome", dateIso = "2026-06-13", variant = 0)
        var taps = 0
        composeRule.setContent { Box(Modifier.size(300.dp, 533.dp)) { PostcardBack(scene, letter = null, stamp = stamp, onStampTap = { taps++ }) } }
        composeRule.onNodeWithTag("card_back_stamp").performClick()
        composeRule.waitForIdle()
        org.junit.Assert.assertEquals(1, taps)
        composeRule.onNodeWithTag("card_back_stamp_close_up").assertDoesNotExist()
    }

    @Test
    fun theStampUpCloseIsAboutTwoAndAHalfTimesAsLargeAndStaysOnTheCard() {
        assertTrue(CLOSE_UP_SCALE in 2.3f..2.5f)
        // The drawn frame is 4:3 at the most, on a 9:16 card.
        assertTrue(24.5f * CLOSE_UP_SCALE < 100f && 24.5f * CLOSE_UP_SCALE * 4 / 3 < 177f)
    }

    @Test
    fun theAddressBlockAlwaysRulesFourLinesAndWritesOnThemInOrder() {
        val assets = ApplicationProvider.getApplicationContext<android.content.Context>().assets
        assertNotNull(PostcardStamps.art(assets))
        val stamp = dev.hryshyn.remanence.core.model.PostcardBackStamp(cityId = "rome", dateIso = "2026-06-13", variant = 0)
        var held by androidx.compose.runtime.mutableStateOf<dev.hryshyn.remanence.core.model.PostcardBackStamp?>(stamp)
        composeRule.setContent { Box(Modifier.size(300.dp, 533.dp)) { PostcardBack(scene, letter = null, stamp = held, selfAddressed = true) } }
        composeRule.onAllNodesWithTag("card_back_line", useUnmergedTree = true).assertCountEquals(4)
        fun bottom(tag: String) = composeRule.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
        val rules = composeRule.onAllNodesWithTag("card_back_line", useUnmergedTree = true).fetchSemanticsNodes().map { it.boundsInRoot }
        // The place on the first line, the date on the second, both flush left and reaching down to their rules.
        for ((index, tag) in listOf("card_back_place", "card_back_date").withIndex()) {
            val text = bottom(tag)
            assertTrue("$tag starts at the margin", kotlin.math.abs(text.left - rules[index].left) < 1f)
            assertTrue("$tag reaches its rule: $text ${rules[index]}", text.bottom > rules[index].top - 2f && text.top > rules[index].top - text.height)
        }
        composeRule.runOnIdle { held = null }
        composeRule.onAllNodesWithTag("card_back_line", useUnmergedTree = true).assertCountEquals(4)
        composeRule.onNodeWithTag("card_back_place", useUnmergedTree = true).assertDoesNotExist()
    }
}
