package dev.hryshyn.remanence.core.data.network

import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Tries a cover again when the network failed or the service was busy.
 * MusicBrainz answers 503 to bursts, and one such reply used to cost the song
 * its cover. A definite answer ("no cover", "no release group") is final.
 *
 * The last few covers are kept in memory, so returning to a song shows its
 * cover at once.
 */
class RetryingMusicArtworkResolver(
    private val delegate: MusicArtworkResolver,
    private val delaysMs: List<Long> = listOf(1_000L, 2_000L),
    private val attemptTimeoutMs: Long = 8_000L,
) : MusicArtworkResolver {
    private val kept = object : LinkedHashMap<String, MusicArtworkResolution.Resolved>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: Map.Entry<String, MusicArtworkResolution.Resolved>): Boolean = size > KEPT_COVERS
    }

    override suspend fun resolveOutcome(recordingMbid: String?, releaseMbid: String?): MusicArtworkResolution {
        if (recordingMbid != null) synchronized(kept) { kept[recordingMbid] }?.let { return it }
        var outcome = attempt(recordingMbid, releaseMbid)
        for (pause in delaysMs) {
            if (!isTemporary(outcome)) break
            delay(pause)
            outcome = attempt(recordingMbid, releaseMbid)
        }
        val resolved = outcome as? MusicArtworkResolution.Resolved
        if (recordingMbid != null && resolved != null && resolved.bytes.size <= KEPT_COVER_BYTES) {
            synchronized(kept) { kept[recordingMbid] = resolved }
        }
        return outcome
    }

    private suspend fun attempt(recordingMbid: String?, releaseMbid: String?): MusicArtworkResolution =
        withTimeoutOrNull(attemptTimeoutMs) { delegate.resolveOutcome(recordingMbid, releaseMbid) }
            ?: MusicArtworkResolution.Unavailable(MusicArtworkReason.NETWORK)

    private fun isTemporary(outcome: MusicArtworkResolution): Boolean =
        outcome is MusicArtworkResolution.Unavailable &&
            (outcome.reason == MusicArtworkReason.NETWORK || outcome.reason == MusicArtworkReason.HTTP_ERROR)

    private companion object {
        const val KEPT_COVERS = 6
        const val KEPT_COVER_BYTES = 1024 * 1024
    }
}
