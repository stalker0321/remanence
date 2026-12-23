package dev.hryshyn.remanence.core.data.network

import dev.hryshyn.remanence.core.model.GeneratorExpression
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertSame
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest

@OptIn(ExperimentalCoroutinesApi::class)
class RetryingMusicArtworkResolverTest {
    private var requests = 0

    private fun answering(vararg answers: MusicArtworkResolution) = RetryingMusicArtworkResolver(
        MusicArtworkResolver { _, _ -> answers[requests++] },
    )

    private fun failed(reason: MusicArtworkReason) = MusicArtworkResolution.Unavailable(reason)

    private val cover = MusicArtworkResolution.Resolved(
        GeneratorExpression.ArtworkRef("coverartarchive", "https://archive.org/download/x/y.jpg", ByteArray(32), "image/jpeg", 500, 500),
        ByteArray(8),
    )

    @Test
    fun aBusyServiceAndALostConnectionAreTriedAgain() = runTest {
        val outcome = answering(failed(MusicArtworkReason.HTTP_ERROR), failed(MusicArtworkReason.NETWORK), cover).resolveOutcome("song", null)
        assertSame(cover, outcome)
        assertEquals(3, requests)
        assertEquals(3_000L, currentTime)
    }

    @Test
    fun theLastFailureIsReportedAfterThreeTries() = runTest {
        val outcome = answering(*Array(3) { failed(MusicArtworkReason.HTTP_ERROR) }).resolveOutcome("song", null)
        assertEquals(failed(MusicArtworkReason.HTTP_ERROR), outcome)
        assertEquals(3, requests)
    }

    @Test
    fun aDefiniteAnswerIsFinal() = runTest {
        for (reason in MusicArtworkReason.entries - setOf(MusicArtworkReason.RESOLVED, MusicArtworkReason.NETWORK, MusicArtworkReason.HTTP_ERROR)) {
            requests = 0
            assertEquals(failed(reason), answering(failed(reason)).resolveOutcome("song", null))
            assertEquals(1, requests)
        }
        assertEquals(0L, currentTime)
    }

    @Test
    fun aSilentServiceCostsOneTryNotTheCover() = runTest {
        val resolver = RetryingMusicArtworkResolver(MusicArtworkResolver { _, _ -> if (requests++ == 0) awaitCancellation() else cover })
        assertIs<MusicArtworkResolution.Resolved>(resolver.resolveOutcome("song", null))
        assertEquals(9_000L, currentTime)
    }

    @Test
    fun returningToASongShowsItsCoverAtOnce() = runTest {
        val resolver = answering(cover)
        resolver.resolveOutcome("song", null)
        assertSame(cover, resolver.resolveOutcome("song", null))
        assertEquals(1, requests)
    }
}
