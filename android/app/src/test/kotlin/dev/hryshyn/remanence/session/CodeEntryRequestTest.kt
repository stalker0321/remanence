package dev.hryshyn.remanence.session

import androidx.lifecycle.viewModelScope
import dev.hryshyn.remanence.ui.navigation.AppDestination
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancel
import kotlinx.coroutines.test.*
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test

/** remanence.to/c: the code step, always behind the ordinary sign-in. */
@OptIn(ExperimentalCoroutinesApi::class)
class CodeEntryRequestTest {
    @Before fun setUp() { Dispatchers.setMain(UnconfinedTestDispatcher()) }
    @After fun tearDown() { Dispatchers.resetMain() }
    private class Resolver(var state: SessionState) : SessionStateResolver {
        override suspend fun bootstrap() = state
        override suspend fun logout(): SessionState = SessionState.SignedOut
    }
    /** A new account: signed in, keys ready, no handle yet. */
    private val active = SessionState.Active("9f111111-2222-4333-8444-555555555555", null, true, true)

    @Test fun signedOutLinkWaitsForSignInThenOpensTheCodeStep() = runTest {
        val resolver = Resolver(SessionState.SignedOut); val vm = RootViewModel(resolver)
        vm.requestCodeEntry("X4TP9RK12")
        assertEquals(HomeIntent.OPEN, vm.homeIntent.value)
        assertEquals(AppDestination.Authentication, vm.destination.value)
        resolver.state = active; vm.onSessionEstablished()
        assertEquals(AppDestination.Scan, vm.destination.value)
        assertEquals("X4TP9RK12", vm.codeEntry.value)
        vm.onCodeEntryShown(); assertNull(vm.codeEntry.value)
        vm.viewModelScope.cancel()
    }

    @Test fun signedInLinkOpensTheCodeStepFromEveryTab() = runTest {
        val vm = RootViewModel(Resolver(active))
        for (open in listOf<() -> Unit>({}, vm::openHistory, vm::openSettings)) {
            vm.returnToHome(); open(); vm.requestCodeEntry("")
            assertEquals(AppDestination.Scan, vm.destination.value)
            assertEquals("", vm.codeEntry.value); vm.onCodeEntryShown()
        }
        // Already scanning: the same session shows the code step.
        val epoch = vm.scanSessionEpoch.value
        vm.requestCodeEntry("X4TP9RK12")
        assertEquals(epoch, vm.scanSessionEpoch.value); assertEquals("X4TP9RK12", vm.codeEntry.value)
        vm.viewModelScope.cancel()
    }

    @Test fun postcardInTheMakingIsNeverTornAway() = runTest {
        val vm = RootViewModel(Resolver(active))
        vm.openCreate(); vm.requestCodeEntry("X4TP9RK12")
        assertEquals(AppDestination.Create, vm.destination.value)
        vm.returnToHome()
        assertEquals(AppDestination.Scan, vm.destination.value)
        vm.onCodeEntryShown(); vm.returnToHome()
        assertEquals(AppDestination.Home, vm.destination.value)
        vm.viewModelScope.cancel()
    }

    @Test fun givingUpOnSignInAndLogoutForgetTheCode() = runTest {
        val resolver = Resolver(SessionState.SignedOut); val vm = RootViewModel(resolver)
        vm.requestCodeEntry("X4TP9RK12"); vm.cancelHomeIntent()
        assertNull(vm.codeEntry.value)
        resolver.state = active; vm.onSessionEstablished()
        assertEquals(AppDestination.Home, vm.destination.value)
        vm.openCreate(); vm.requestCodeEntry("X4TP9RK12"); vm.logout()
        assertNull(vm.codeEntry.value)
        vm.viewModelScope.cancel()
    }
}
