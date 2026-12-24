package dev.hryshyn.remanence.core.data.network

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.selects.select
import kotlinx.coroutines.withTimeoutOrNull

/** A resolver that calls `answered` as soon as it knows the address, before it loads the image. */
fun interface AnnouncingArtworkResolver {
    suspend fun resolveOutcome(recordingMbid: String?, releaseMbid: String?, answered: () -> Unit): MusicArtworkResolution
}

/**
 * Asks [first]; when it fails, or does not answer for [patienceMs], asks [second] as
 * well and takes whichever cover comes sooner. Once [first] knows the address, looking
 * for it again would only load the same image twice, so [second] is asked only if that
 * image fails. "There is no cover" from [first] is believed: the server has looked in
 * more places than the device can.
 */
class HedgedMusicArtworkResolver(
    private val first: AnnouncingArtworkResolver,
    private val second: MusicArtworkResolver,
    private val patienceMs: Long = 2_000L,
) : MusicArtworkResolver {
    override suspend fun resolveOutcome(recordingMbid: String?, releaseMbid: String?): MusicArtworkResolution =
        coroutineScope {
            val answered = CompletableDeferred<Unit>()
            val one = async { first.resolveOutcome(recordingMbid, releaseMbid) { answered.complete(Unit) } }
            val prompt = withTimeoutOrNull(patienceMs) {
                select {
                    one.onAwait { }
                    answered.onAwait { }
                }
            } != null
            val early = if (prompt) one.await() else null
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
