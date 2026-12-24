package dev.hryshyn.remanence.core.data.network

import dev.hryshyn.remanence.core.model.GeneratorExpression
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertSame
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest

@OptIn(ExperimentalCoroutinesApi::class)
class HedgedMusicArtworkResolverTest {
    private var directRequests = 0

    private fun cover(name: String) = MusicArtworkResolution.Resolved(
        GeneratorExpression.ArtworkRef("coverartarchive", "https://archive.org/download/x/$name.jpg", ByteArray(32), "image/jpeg", 500, 500),
        ByteArray(8),
    )

    private val fromServer = cover("server")
    private val direct = cover("direct")
    private fun failed(reason: MusicArtworkReason) = MusicArtworkResolution.Unavailable(reason)

    private fun hedged(serverMs: Long, server: MusicArtworkResolution, directMs: Long = 0, second: MusicArtworkResolution = direct) =
        HedgedMusicArtworkResolver(
            { _, _, _ -> delay(serverMs); server },
            { _, _ -> directRequests++; delay(directMs); second },
        )

    @Test
    fun aPromptServerIsTheOnlyOneAsked() = runTest {
        assertSame(fromServer, hedged(500, fromServer).resolveOutcome("song", null))
        val none = failed(MusicArtworkReason.NO_COVER)
        assertEquals(none, hedged(500, none).resolveOutcome("song", null))
        assertEquals(0, directRequests)
    }

    @Test
    fun anOlderOrBrokenServerCostsNoWaiting() = runTest {
        assertSame(direct, hedged(50, failed(MusicArtworkReason.HTTP_ERROR), 300).resolveOutcome("song", null))
        assertEquals(350L, currentTime)
    }

    @Test
    fun aSilentServerIsOvertakenAndDoesNotHoldTheCover() = runTest {
        assertSame(direct, hedged(60_000, fromServer, 300).resolveOutcome("song", null))
        assertEquals(2_300L, currentTime)
    }

    @Test
    fun aSlowServerStillWinsOverAFailedOrSlowerDevice() = runTest {
        assertSame(fromServer, hedged(3_000, fromServer, 100, failed(MusicArtworkReason.HTTP_ERROR)).resolveOutcome("song", null))
        assertSame(fromServer, hedged(3_000, fromServer, 9_000).resolveOutcome("song", null))
    }

    @Test
    fun aLateServerFailureWaitsForTheDevice() = runTest {
        assertSame(direct, hedged(2_500, failed(MusicArtworkReason.NETWORK), 2_000).resolveOutcome("song", null))
    }

    @Test
    fun aNamedAddressIsNotLookedForAgainUnlessItsImageFails() = runTest {
        fun naming(outcome: MusicArtworkResolution) = HedgedMusicArtworkResolver(
            { _, _, answered -> delay(1_500); answered(); delay(3_000); outcome },
            { _, _ -> directRequests++; direct },
        )
        assertSame(fromServer, naming(fromServer).resolveOutcome("song", null))
        assertEquals(0, directRequests)
        assertSame(direct, naming(failed(MusicArtworkReason.HTTP_ERROR)).resolveOutcome("song", null))
        assertEquals(1, directRequests)
    }
}
