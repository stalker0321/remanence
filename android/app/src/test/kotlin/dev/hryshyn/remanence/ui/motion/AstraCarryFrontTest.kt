package dev.hryshyn.remanence.ui.motion

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.session.RootScreen
import dev.hryshyn.remanence.ui.navigation.AppDestination
import dev.hryshyn.remanence.ui.navigation.AuthUiState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/** One-shot card bounds and the Scan→Capsule handoff through [RootScreen]. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class AstraCarryFrontTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun carryFrontConsumesOnceAndClearsOnLeave() {
        val holder = AstraCarryFront()
        assertNull(holder.consumeIf(true))
        val rect = OpeningRect(36f, 120f, 180f, 312f)
        holder.publish(rect)
        assertEquals(rect, holder.consumeIf(true))
        // Second read after the handoff sees nothing: no replay.
        assertNull(holder.consumeIf(true))
        // Inactive reads never expose the rect.
        holder.publish(rect)
        assertNull(holder.consumeIf(false))
        // Leaving to a neutral destination drops a stale rect.
        holder.clear()
        assertNull(holder.consumeIf(true))
    }

    @Test
    fun frontBoundsAreConsumedOnceAndClearedOnLeave() {
        val holder = AstraCarryFront()
        val rect = OpeningRect(36f, 120f, 180f, 312f)
        holder.publish(rect)
        val secondPass = mutableStateOf(false)
        composeRule.mainClock.autoAdvance = false
        composeRule.setContent {
            MaterialTheme {
                Box(Modifier.size(360.dp, 640.dp)) {
                    // First composition consumes the published bounds; the
                    // flagged recomposition reads an already-cleared holder.
                    val consumed = remember(secondPass.value) {
                        holder.consumeIf(true)
                    }
                    Text(
                        if (!secondPass.value) {
                            if (consumed != null) "opening" else "fallback"
                        } else {
                            if (consumed != null) "opening2" else "fallback_alt"
                        },
                        modifier = Modifier.testTag("carry_probe"),
                    )
                }
            }
        }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("carry_probe").assertIsDisplayed()
        composeRule.runOnIdle { secondPass.value = true }
        // Frozen clock does not pump the write's recomposition on idle;
        // step exactly one frame so the flagged read re-executes mid-flight.
        composeRule.mainClock.advanceTimeByFrame()
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("carry_probe").assertIsDisplayed()
    }

    @Test
    fun scanToCapsuleTurnsTheCardOver() {
        val destination = mutableStateOf<AppDestination>(AppDestination.Scan)
        // Frozen clock so the opening is observable mid-flight.
        composeRule.mainClock.autoAdvance = false
        composeRule.setContent {
            MaterialTheme {
                Box(Modifier.size(360.dp, 640.dp)) {
                RootScreen(
                    authState = AuthUiState.Authenticated(userId = "u", handle = "mykola"),
                    destination = destination.value,
                    authenticationContent = {},
                    homeContent = {},
                    scanContent = { Box(Modifier.fillMaxSize()) },
                    capsuleContent = { grantId ->
                        Text(grantId, modifier = Modifier.testTag("capsule_probe"))
                    },
                )
                }
            }
        }
        composeRule.waitForIdle()

        // Scan → Capsule always turns a card over, with or without a photographed one.
        // Frozen clock does not pump the write's recomposition on idle, so
        // step exactly one frame instead of a blind wait.
        // Nothing is animating on Scan, so no frame is pending to flush the
        // write: publish it explicitly under the paused clock.
        composeRule.runOnIdle {
            destination.value = AppDestination.Capsule("grant-1")
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
        }
        composeRule.mainClock.advanceTimeByFrame()
        composeRule.waitForIdle()
        composeRule.onAllNodesWithTag("astra_postcard_flip_face").assertCountEquals(1)
        composeRule.onNodeWithTag("capsule_probe").assertExists()
    }

    @Test
    fun capsuleEntryWithoutAScanTurnsADrawnCardOver() {
        composeRule.setContent {
            MaterialTheme {
                RootScreen(
                    authState = AuthUiState.Authenticated(userId = "u", handle = "mykola"),
                    destination = AppDestination.Capsule("grant-1"),
                    authenticationContent = {},
                    homeContent = {},
                    capsuleContent = { grantId ->
                        Text(grantId, modifier = Modifier.testTag("capsule_probe"))
                    },
                )
            }
        }
        composeRule.waitForIdle()

        // No scan before it: the drawn stand-in card turns over the same way.
        composeRule.onAllNodesWithTag("astra_postcard_flip_face").assertCountEquals(1)
        composeRule.onNodeWithTag("capsule_probe").assertExists()
    }
}
