package dev.hryshyn.remanence.opened

import dev.hryshyn.remanence.core.data.network.OpenedEvent
import dev.hryshyn.remanence.session.SessionBoundary
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class OpenedPostcardsViewModelTest {
    private val boundary = SessionBoundary()
    private val one = OpenedEvent("20000000-0000-4000-8000-000000000001", "sanne", "2026-12-01T10:00:00Z")
    private val two = OpenedEvent("20000000-0000-4000-8000-000000000002", "lucas", "2026-12-02T10:00:00Z")
    private val none = emptyList<OpenedEvent>()
    private var feed = listOf(one)
    private val seen = mutableSetOf<OpenedEvent>()
    private var gate = CompletableDeferred(Unit)
    private var offline = false

    private fun TestScope.model() = OpenedPostcardsViewModel(
        look = { _, inHistory ->
            gate.await()
            if (offline) null else OpenedLook(feed, feed.filter { it !in seen }).also { if (inHistory) seen += feed }
        },
        markSeen = { _, events -> seen += events }, boundary = boundary, scope = this)

    @Test fun theDotStaysUntilHistoryAndTheHighlightUntilHistoryIsLeft() = runTest {
        val vm = model()
        vm.onHome("a"); runCurrent()
        assertEquals(listOf(one), vm.state.value)
        vm.onElsewhere()
        assertEquals("Settings or Create do not clear the dot", listOf(one), vm.state.value)
        feed = listOf(two, one)
        vm.onHistory("a"); runCurrent()
        assertEquals("what Home announced and what came since", setOf(one, two), vm.state.value.toSet())
        vm.onHistory("a"); runCurrent()
        assertEquals("a rotation keeps them", setOf(one, two), vm.state.value.toSet())
        vm.onHome("a"); runCurrent()
        assertEquals(none, vm.state.value)
    }

    @Test fun historyOpenedOfflineStillClearsTheDot() = runTest {
        val vm = model()
        vm.onHome("a"); runCurrent()
        offline = true
        vm.onHistory("a"); runCurrent()
        assertEquals("still highlighted", listOf(one), vm.state.value)
        vm.onHome("a"); runCurrent()
        assertEquals(none, vm.state.value)
        offline = false
        vm.onHome("a"); runCurrent()
        assertEquals(none, vm.state.value)
    }

    @Test fun theDotAndAPendingLookEndWithTheAccount() = runTest {
        val vm = model()
        vm.onHome("a"); runCurrent()
        boundary.invalidate()
        assertEquals(none, vm.state.value)
        gate = CompletableDeferred()
        vm.onHome("a"); runCurrent()
        boundary.invalidate()
        gate.complete(Unit); runCurrent()
        assertEquals(none, vm.state.value)
    }
}
