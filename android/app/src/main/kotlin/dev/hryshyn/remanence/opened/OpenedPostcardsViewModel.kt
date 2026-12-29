package dev.hryshyn.remanence.opened

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.hryshyn.remanence.core.data.network.OpenedEvent
import dev.hryshyn.remanence.session.SessionBoundary
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * Sent postcards opened since History was last looked at (web `useOpenedUnread`).
 * Home shows them as a dot on the History icon; History shows them highlighted
 * and, by being open, makes them seen. Lives through a rotation, ends with the account.
 */
class OpenedPostcardsViewModel internal constructor(
    private val look: suspend (ownerUserId: String, inHistory: Boolean) -> OpenedLook?,
    private val markSeen: (ownerUserId: String, feed: List<OpenedEvent>) -> Unit,
    boundary: SessionBoundary,
    scope: CoroutineScope? = null,
) : ViewModel() {
    private val scope = scope ?: viewModelScope
    private var job: Job? = null
    /** The last feed read for this account: enough to clear the dot when History opens offline. */
    private var feed: List<OpenedEvent>? = null
    private var inHistory = false
    private val _state = MutableStateFlow<List<OpenedEvent>>(emptyList())
    val state = _state.asStateFlow()
    private val unregister = boundary.register {
        job?.cancel()
        feed = null
        inHistory = false
        _state.value = emptyList()
    }

    fun onHome(ownerUserId: String) {
        onElsewhere()
        job?.cancel()
        job = scope.launch {
            look(ownerUserId, false)?.let {
                feed = it.feed
                _state.value = it.fresh
            }
        }
    }

    fun onHistory(ownerUserId: String) {
        inHistory = true
        feed?.let { markSeen(ownerUserId, it) }
        job?.cancel()
        job = scope.launch {
            look(ownerUserId, true)?.let { look ->
                feed = look.feed
                markSeen(ownerUserId, look.feed)
                // What Home already announced stays highlighted for this visit.
                val fresh = look.fresh.mapTo(HashSet()) { it.capsuleId }
                _state.value = _state.value.filter { it.capsuleId !in fresh } + look.fresh
            }
        }
    }

    /** Any other screen. Leaving History ends its highlights: they were seen. */
    fun onElsewhere() {
        if (!inHistory) return
        inHistory = false
        job?.cancel()
        _state.value = emptyList()
    }

    override fun onCleared() = unregister()
}
