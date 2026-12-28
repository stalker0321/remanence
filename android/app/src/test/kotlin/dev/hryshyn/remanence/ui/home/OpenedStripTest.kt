package dev.hryshyn.remanence.ui.home

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.core.data.network.OpenedEvent
import dev.hryshyn.remanence.session.SessionBoundary
import dev.hryshyn.remanence.ui.hold.HoldTheme
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class OpenedStripTest {
    @get:Rule val composeRule = createComposeRule()
    private val event = OpenedEvent("20000000-0000-4000-8000-000000000001", "friend_qa", "2026-12-01T10:00:00Z")
    private var events by mutableStateOf(listOf(event))
    private var opened = 0

    private fun show() {
        composeRule.mainClock.autoAdvance = false
        composeRule.setContent { HoldTheme { OpenedStrip(events, onOpen = { opened++ }, onGone = { events = emptyList() }) } }
        composeRule.mainClock.advanceTimeBy(500)
    }

    @Test fun itStaysSixSecondsThenLeavesByItself() {
        show()
        composeRule.onNodeWithText("@friend_qa opened your postcard").assertIsDisplayed()
        composeRule.mainClock.advanceTimeBy(5_000)
        composeRule.onNodeWithTag("opened_strip").assertExists()
        composeRule.mainClock.advanceTimeBy(1_500)
        composeRule.onNodeWithTag("opened_strip").assertDoesNotExist()
        assertTrue(events.isEmpty())
        assertEquals(0, opened)
    }

    @Test fun itOffersOnlyHistoryAndClose() {
        show()
        composeRule.onAllNodes(hasClickAction()).assertCountEquals(2)
        composeRule.onNodeWithTag("opened_strip_open").performClick()
        composeRule.mainClock.advanceTimeByFrame()
        assertEquals(1, opened)
        composeRule.onNodeWithContentDescription("close").performClick()
        composeRule.mainClock.advanceTimeBy(600)
        composeRule.onNodeWithTag("opened_strip").assertDoesNotExist()
        assertTrue(events.isEmpty())
    }

    @Test fun nothingNewShowsNothing() {
        events = emptyList()
        show()
        composeRule.onNodeWithTag("opened_strip").assertDoesNotExist()
    }

    @Test fun theNoteAndAPendingLookEndWithTheAccount() = runTest {
        val boundary = SessionBoundary()
        var answer = CompletableDeferred(listOf(event))
        val vm = OpenedPostcardsViewModel({ answer.await() }, boundary, this)
        vm.check("a"); runCurrent()
        assertEquals(listOf(event), vm.state.value)
        boundary.invalidate()
        assertTrue(vm.state.value.isEmpty())
        answer = CompletableDeferred()
        vm.check("a"); runCurrent()
        boundary.invalidate()
        answer.complete(listOf(event)); runCurrent()
        assertTrue(vm.state.value.isEmpty())
    }
}
