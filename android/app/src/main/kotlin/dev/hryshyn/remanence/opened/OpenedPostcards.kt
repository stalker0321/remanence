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
 * The openings one account has already seen in History on this device, and those
 * a notification has already told about. One slot: another account's list
 * replaces it, signing out empties it. The site's openedSeen.ts is the same,
 * without notifications.
 */
internal class OpenedSeenStore(context: Context) {
    private val preferences = context.applicationContext.getSharedPreferences("opened_seen_v1", Context.MODE_PRIVATE)

    /**
     * What [ownerUserId] has not looked at yet; it stays new until [markSeen].
     * The first look only sets the baseline: older openings stay quiet.
     */
    @Synchronized
    fun newlyOpened(ownerUserId: String, events: List<OpenedEvent>): List<OpenedEvent> {
        val seen = if (preferences.getString(OWNER, null) == ownerUserId) preferences.getStringSet(SEEN, null) else null
        if (seen == null) {
            markSeen(ownerUserId, events)
            return emptyList()
        }
        return events.filter { it.capsuleId !in seen }
    }

    /** History was opened. The feed is the newest openings, and one never becomes new again: what fell out of it can be forgotten. */
    @Synchronized
    fun markSeen(ownerUserId: String, events: List<OpenedEvent>) = preferences.edit {
        putString(OWNER, ownerUserId)
        putStringSet(SEEN, events.ids())
        remove(TOLD)
    }

    /** What a notification has to say: new, and never said by one before. It stays new for the dot and for History. */
    @Synchronized
    fun takeUntold(ownerUserId: String, events: List<OpenedEvent>): List<OpenedEvent> {
        val fresh = newlyOpened(ownerUserId, events)
        val told = preferences.getStringSet(TOLD, null).orEmpty()
        return fresh.filter { it.capsuleId !in told }.also { if (it.isNotEmpty()) preferences.edit { putStringSet(TOLD, fresh.ids()) } }
    }

    @Synchronized
    fun clear() = preferences.edit { clear() }

    private fun List<OpenedEvent>.ids() = mapTo(HashSet()) { it.capsuleId }

    private companion object {
        const val OWNER = "owner"
        const val SEEN = "ids"
        const val TOLD = "told"
    }
}

/** One answer of the server: the whole [feed], and what in it is new to this account here. */
internal class OpenedLook(val feed: List<OpenedEvent>, val fresh: List<OpenedEvent>)

/** Openings of sent postcards: a dot on the History icon until History is opened, and at most one notification each. */
internal class OpenedPostcards(
    private val feed: OpenedEventsPort,
    private val seen: OpenedSeenStore,
    private val boundary: SessionBoundary,
) {
    /**
     * Asks the server what is new; [inHistory] makes it seen at once. Any failure
     * (offline, no such route yet, signed out meanwhile) is null and marks nothing.
     */
    suspend fun look(ownerUserId: String, inHistory: Boolean): OpenedLook? = ask(ownerUserId) { events ->
        OpenedLook(events, seen.newlyOpened(ownerUserId, events)).also { if (inHistory) seen.markSeen(ownerUserId, events) }
    }

    /** History was opened over a [feed] read before: enough to clear the dot offline. */
    fun markSeen(ownerUserId: String, feed: List<OpenedEvent>) = seen.markSeen(ownerUserId, feed)

    /** What a notification may say now. [canTell] is asked after the answer arrives, before anything is marked. */
    suspend fun takeUntold(ownerUserId: String, canTell: () -> Boolean): List<OpenedEvent> =
        ask(ownerUserId) { events -> if (canTell()) seen.takeUntold(ownerUserId, events) else emptyList() }.orEmpty()

    private suspend fun <T> ask(ownerUserId: String, use: (List<OpenedEvent>) -> T): T? {
        val epoch = boundary.currentEpoch()
        return try {
            val events = (feed.opened(UserId.parseRest(ownerUserId)) as? HistoryResult.Loaded)?.value ?: return null
            boundary.withCurrentLease(epoch) { use(events) }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            null
        }
    }

    fun forget() = seen.clear()
}

/** The one line both the dot (for TalkBack) and the notification say; [events] is not empty. */
internal fun openedText(resources: Resources, events: List<OpenedEvent>): String {
    if (events.size > 1) return resources.getString(R.string.opened_toast_count, events.size)
    val handle = events.first().recipientHandle ?: return resources.getString(R.string.opened_toast_someone)
    return resources.getString(R.string.opened_toast_by, handle)
}
