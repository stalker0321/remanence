package dev.hryshyn.remanence.ui.capsule

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/** TalkBack sees only the side the card is turned to. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [34])
class CapsuleLetterSidesSemanticsTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun hiddenSideIsOutOfTheSemanticsTreeFromTheStartOfTheTurn() {
        var turned by mutableStateOf(false)
        composeRule.setContent {
            CardSides(turned, Modifier.size(100.dp), front = {
                Box(Modifier.size(20.dp).testTag("front_hotspot"))
            }, back = {
                Box(Modifier.size(20.dp).testTag("back_content"))
            })
        }
        composeRule.onNodeWithTag("front_hotspot").assertExists()
        composeRule.onNodeWithTag("back_content").assertDoesNotExist()

        composeRule.mainClock.autoAdvance = false
        composeRule.runOnUiThread {
            turned = true
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
        }
        composeRule.mainClock.advanceTimeBy(100)
        // Still the front on screen, but it is already on its way out.
        composeRule.onNodeWithTag("front_hotspot").assertDoesNotExist()
        composeRule.mainClock.autoAdvance = true
        composeRule.onNodeWithTag("back_content").assertExists()
        composeRule.onNodeWithTag("front_hotspot").assertDoesNotExist()

        composeRule.mainClock.autoAdvance = false
        composeRule.runOnUiThread {
            turned = false
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
        }
        composeRule.mainClock.advanceTimeBy(100)
        // The back is still drawn for the first half of the way back.
        composeRule.onNodeWithTag("back_content").assertDoesNotExist()
        composeRule.onNodeWithTag("front_hotspot").assertExists()
        composeRule.mainClock.autoAdvance = true
        composeRule.onNodeWithTag("back_content").assertDoesNotExist()
    }
}
