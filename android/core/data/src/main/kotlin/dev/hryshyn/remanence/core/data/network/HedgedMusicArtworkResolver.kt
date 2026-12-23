package dev.hryshyn.remanence.core.data.network

import kotlinx.coroutines.async
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.selects.select
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Asks [first]; when it fails, or stays silent for [patienceMs], asks [second] as
 * well and takes whichever cover comes sooner. "There is no cover" from [first] is
 * believed: the server has looked in more places than the device can.
 */
class HedgedMusicArtworkResolver(
    private val first: MusicArtworkResolver,
    private val second: MusicArtworkResolver,
    private val patienceMs: Long = 2_000L,
) : MusicArtworkResolver {
    override suspend fun resolveOutcome(recordingMbid: String?, releaseMbid: String?): MusicArtworkResolution =
        coroutineScope {
            val one = async { first.resolveOutcome(recordingMbid, releaseMbid) }
            val early = withTimeoutOrNull(patienceMs) { one.await() }
            if (early != null && isFinal(early)) return@coroutineScope early
            val other = async { second.resolveOutcome(recordingMbid, releaseMbid) }
            val outcome = if (early != null) {
                other.await()
            } else {
                val (sooner, later) = select {
                    one.onAwait { it to other }
                    other.onAwait { it to one }
                }
                if (sooner is MusicArtworkResolution.Resolved || (later === other && isFinal(sooner))) sooner else later.await()
            }
            coroutineContext.cancelChildren()
            outcome
        }

    private fun isFinal(outcome: MusicArtworkResolution): Boolean =
        outcome is MusicArtworkResolution.Resolved ||
            (outcome as MusicArtworkResolution.Unavailable).reason.let {
                it == MusicArtworkReason.NO_COVER || it == MusicArtworkReason.NO_RECORDING_ID
            }
}
