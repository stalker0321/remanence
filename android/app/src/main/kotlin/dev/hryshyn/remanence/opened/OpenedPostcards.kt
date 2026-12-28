package dev.hryshyn.remanence.opened

import android.content.Context
import android.content.res.Resources
import androidx.core.content.edit
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.data.network.HistoryResult
import dev.hryshyn.remanence.core.data.network.OpenedEvent
import dev.hryshyn.remanence.core.data.network.OpenedEventsPort
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.session.SessionBoundary
import kotlin.coroutines.cancellation.CancellationException

/**
 * The openings one account has already been told about on this device. One slot:
 * another account's list replaces it, signing out empties it.
 */
internal class OpenedSeenStore(context: Context) {
    private val preferences = context.applicationContext.getSharedPreferences("opened_seen_v1", Context.MODE_PRIVATE)

    /**
     * What is new to [ownerUserId], now marked as told. The first look only sets
     * the baseline: older openings stay quiet. The site's openedSeen.ts is the same.
     */
    @Synchronized
    fun takeNew(ownerUserId: String, events: List<OpenedEvent>): List<OpenedEvent> {
        val seen = if (preferences.getString(OWNER, null) == ownerUserId) preferences.getStringSet(IDS, null) else null
        val fresh = if (seen == null) emptyList() else events.filter { it.capsuleId !in seen }
        // The feed is the newest openings, and an opening never becomes new again: what fell out of it can be forgotten.
        if (seen == null || fresh.isNotEmpty()) preferences.edit {
            putString(OWNER, ownerUserId)
            putStringSet(IDS, events.mapTo(HashSet()) { it.capsuleId })
        }
        return fresh
    }

    @Synchronized
    fun clear() = preferences.edit { clear() }

    private companion object {
        const val OWNER = "owner"
        const val IDS = "ids"
    }
}

/** Openings of sent postcards, each told once: by the note on Home or by a notification, whichever comes first. */
internal class OpenedPostcards(
    private val feed: OpenedEventsPort,
    private val seen: OpenedSeenStore,
    private val boundary: SessionBoundary,
) {
    /**
     * Asks the server and takes what is new. Any failure (offline, no such route
     * yet, signed out meanwhile) is an empty answer and marks nothing.
     * [canTell] is asked after the answer arrives, before anything is marked.
     */
    suspend fun takeNew(ownerUserId: String, canTell: () -> Boolean = { true }): List<OpenedEvent> {
        val epoch = boundary.currentEpoch()
        return try {
            val events = (feed.opened(UserId.parseRest(ownerUserId)) as? HistoryResult.Loaded)?.value ?: return emptyList()
            boundary.withCurrentLease(epoch) { if (canTell()) seen.takeNew(ownerUserId, events) else emptyList() }.orEmpty()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun forget() = seen.clear()
}

/** The one line both the note and the notification say; [events] is not empty. */
internal fun openedText(resources: Resources, events: List<OpenedEvent>): String {
    if (events.size > 1) return resources.getString(R.string.opened_toast_count, events.size)
    val handle = events.first().recipientHandle ?: return resources.getString(R.string.opened_toast_someone)
    return resources.getString(R.string.opened_toast_by, handle)
}
