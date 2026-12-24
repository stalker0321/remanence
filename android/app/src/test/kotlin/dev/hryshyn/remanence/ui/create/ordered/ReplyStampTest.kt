package dev.hryshyn.remanence.ui.create.ordered

import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.RecordingHaptics
import android.content.Context
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.billing.LocalLabPostcardBilling
import dev.hryshyn.remanence.billing.ReceivedReplyStamp
import dev.hryshyn.remanence.ui.hold.HoldTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The stamp slipped behind a sent postcard: the done-screen card, the peeking edge, the reveal, the plurals. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-mdpi")
class ReplyStampTest {
    @get:Rule val composeRule = createComposeRule()
    private val context: Context = ApplicationProvider.getApplicationContext()
    private lateinit var billing: LocalLabPostcardBilling
    private val haptics = RecordingHaptics()

    @Before fun setUp() {
        context.getSharedPreferences(LocalLabPostcardBilling.PREFS_NAME, Context.MODE_PRIVATE).edit().clear().commit()
        billing = LocalLabPostcardBilling.create(context)
    }

    // The same vectors as web/test/reply-stamp.test.ts.
    @Test fun theSpotIsTheSameAsOnTheWebAndIgnoresCase() {
        assertEquals(listOf(1, 0, 2, 0), listOf("", "a", "capsule-1", "3f2504e0-4f89-41d3-9a0c-0305e82c3301").map(::peekSpotIndex))
        assertEquals(peekSpotIndex("capsule-1"), peekSpotIndex("CAPSULE-1"))
        assertEquals(5, (0..60).map { peekSpotIndex("capsule-$it") }.toSet().size)
    }

    private fun card() = composeRule.setContent {
        haptics.Provide { HoldTheme { ReplyStampCard(billing, "capsule-1", from = "@me", recipient = "@anya", opensHere = true) } }
    }

    @Test fun oneTapPutsTheStampInAndOneTapTakesItOut() {
        billing.setPrintedBalance(2)
        card()
        composeRule.onNodeWithText("slip in a reply stamp", useUnmergedTree = true).assertExists()
        composeRule.onNodeWithTag("reply_stamp_card").performClick()
        composeRule.onNodeWithText("the stamp is behind the postcard").assertIsDisplayed()
        composeRule.onNodeWithText("stamps left: 1").assertIsDisplayed()
        composeRule.onNodeWithTag("reply_stamp_lab").assertIsDisplayed()
        composeRule.runOnIdle { assertEquals("@me", billing.replyStamp("capsule-1")?.from) }
        composeRule.onNodeWithTag("reply_stamp_undo").performClick()
        composeRule.onNodeWithText("slip in a reply stamp", useUnmergedTree = true).assertExists()
        composeRule.runOnIdle { assertEquals(2, billing.state.value.printedBalance); assertNull(billing.replyStamp("capsule-1")) }
        assertEquals(listOf(HapticCue.StampPress, HapticCue.Tick), haptics.cues)
    }

    @Test fun anEmptyBookletOpensInsteadAndTakesNothing() {
        card()
        composeRule.onNodeWithText("your booklet is empty, get a stamp first", useUnmergedTree = true).assertExists()
        composeRule.onNodeWithTag("reply_stamp_card").performClick()
        composeRule.onNodeWithTag("stamp_booklet").assertExists()
        composeRule.runOnIdle { assertEquals(0, billing.state.value.printedBalance); assertNull(billing.replyStamp("capsule-1")) }
        assertTrue(haptics.cues.isEmpty())
    }

    @Test fun thePeekingStampSticksOutAtEverySpotAndATapTakesIt() {
        val ids = PeekSpots.indices.map { spot -> (0..60).map { "capsule-$it" }.first { peekSpotIndex(it) == spot } }
        var id by mutableStateOf(ids[0])
        var taken = 0
        composeRule.setContent {
            HoldTheme { Box(Modifier.fillMaxSize().padding(80.dp)) { Box(Modifier.size(200.dp, 356.dp)) { PeekingStamp(id) { taken++ } } } }
        }
        ids.forEachIndexed { index, each ->
            composeRule.runOnIdle { id = each }
            composeRule.waitForIdle()
            composeRule.mainClock.advanceTimeBy(2_000)
            composeRule.waitForIdle()
            val stamp = composeRule.onNodeWithTag("peek_stamp").assertContentDescriptionEquals("reply stamp, take it").getUnclippedBoundsInRoot()
            assertTrue("spot $index hides behind the card: $stamp",
                stamp.left < 80.dp || stamp.top < 80.dp || stamp.right > 280.dp || stamp.bottom > 436.dp)
            composeRule.onNodeWithTag("peek_stamp").performClick()
            composeRule.runOnIdle { assertEquals(index + 1, taken) }
        }
    }

    private fun reveal(): () -> Int {
        var done = 0
        composeRule.mainClock.autoAdvance = false
        composeRule.setContent {
            haptics.Provide { HoldTheme {
                var shown by remember { mutableStateOf(true) }
                if (shown) ReplyStampReveal(ReceivedReplyStamp("@anya", balanceBefore = 4), onDone = { done++; shown = false })
            } }
        }
        return { done }
    }

    @Test fun theRevealPlaysAndLeavesByItselfWithoutAButton() {
        val done = reveal()
        composeRule.mainClock.advanceTimeBy(1_300)
        assertTrue("nothing is felt before the counter moves", haptics.cues.isEmpty())
        composeRule.mainClock.advanceTimeBy(1_200)
        assertEquals(listOf(HapticCue.StampPress), haptics.cues)
        composeRule.onNodeWithText("reply stamp", useUnmergedTree = true).assertExists()
        composeRule.onNodeWithText("from @anya", useUnmergedTree = true).assertExists()
        composeRule.onAllNodes(hasText("skip", substring = true, ignoreCase = true)).assertCountEquals(0)
        composeRule.mainClock.advanceTimeBy(900)
        assertEquals("still resting at 3.4 s", 0, done())
        composeRule.mainClock.advanceTimeBy(1_100)
        assertEquals(1, done())
        composeRule.onNodeWithTag("stamp_reveal").assertDoesNotExist()
        assertEquals(listOf(HapticCue.StampPress), haptics.cues)
    }

    @Test fun aTapAnywhereEndsTheRevealEarlyAndOnlyOnce() {
        val done = reveal()
        composeRule.mainClock.advanceTimeBy(500)
        composeRule.onNodeWithTag("stamp_reveal").performTouchInput { click(topLeft) }
        composeRule.onNodeWithTag("stamp_reveal").performTouchInput { click(center) }
        composeRule.mainClock.advanceTimeBy(800)
        assertEquals(1, done())
        composeRule.mainClock.advanceTimeBy(5_000)
        assertEquals(1, done())
        assertEquals(listOf(HapticCue.StampPress), haptics.cues)
    }

    private fun forms(id: Int) = listOf(1, 2, 5, 11, 21, 22).map { context.resources.getQuantityString(id, it, it) }

    @Test @Config(qualifiers = "ru") fun russianPlurals() {
        assertEquals(listOf("1 марка", "2 марки", "5 марок", "11 марок", "21 марка", "22 марки"), forms(R.plurals.ordered_postcards))
        assertEquals(listOf("у вас 1 марка", "у вас 2 марки", "у вас 5 марок", "у вас 11 марок", "у вас 21 марка", "у вас 22 марки"), forms(R.plurals.ordered_counter_balance))
        assertEquals("5 печатных открыток", context.resources.getQuantityString(R.plurals.ordered_printed_cards, 5, 5))
        assertEquals("положить марку на ответ", context.getString(R.string.ordered_reply_title))
    }

    @Test @Config(qualifiers = "uk") fun ukrainianPlurals() {
        assertEquals(listOf("1 марка", "2 марки", "5 марок", "11 марок", "21 марка", "22 марки"), forms(R.plurals.ordered_postcards))
        assertEquals("5 друкованих листівок", context.resources.getQuantityString(R.plurals.ordered_printed_cards, 5, 5))
        assertEquals("покласти марку на відповідь", context.getString(R.string.ordered_reply_title))
    }
}
