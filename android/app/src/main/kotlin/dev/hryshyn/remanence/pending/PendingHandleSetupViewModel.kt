package dev.hryshyn.remanence.pending

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.hryshyn.remanence.core.data.network.HandleCommitFailure
import dev.hryshyn.remanence.core.data.network.HandleCommitPort
import dev.hryshyn.remanence.core.data.network.HandleCommitResult
import dev.hryshyn.remanence.core.data.network.ProfileHandlePort
import dev.hryshyn.remanence.core.data.network.SessionRequestLease
import dev.hryshyn.remanence.core.model.NormalizedHandle
import dev.hryshyn.remanence.session.PersistedAccountSummary
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * T186 M7a: first-send handle commit (frozen R17) with real callsites.
 *
 * Flow: validate locally → capture current account + session lease →
 * `POST v2/me/handle` → recheck lease liveness AND expected response user
 * → owner-fenced Room handle update. Only the handle column is written:
 * UUID, key bundle, private keys, PRF state and tokens are preserved (no
 * registration regen, no empty placeholder). Identical replay succeeds;
 * a conflicting handle surfaces generically (never echoing taken names).
 *
 * The same account may have chosen its handle on the web or another phone:
 * [adoptExisting] and a `HANDLE_IMMUTABLE` answer both read it back and record
 * it, so nobody is asked twice for something they can only choose once.
 */
class PendingHandleSetupViewModel(
    private val r17: HandleCommitPort,
    private val loadAccount: suspend () -> PersistedAccountSummary?,
    private val captureLease: () -> SessionRequestLease?,
    private val tokenFor: (SessionRequestLease) -> String?,
    private val leaseLive: (SessionRequestLease) -> Boolean,
    private val recordHandle: suspend (userId: String, handle: String) -> Unit,
    /** `GET v1/me`: the handle the account already has on the server, if any. */
    private val profile: ProfileHandlePort = ProfileHandlePort { null },
    scope: CoroutineScope? = null,
) : ViewModel() {

    sealed interface SetupState {
        data object Idle : SetupState
        data object Working : SetupState
        data class Committed(val handle: String) : SetupState
        data class Failed(val message: PendingHandleSetupMessage) : SetupState
    }

    enum class PendingHandleSetupMessage {
        INVALID_HANDLE,
        CONFLICT,
        NETWORK,
        SESSION_CHANGED,
        GENERIC,
    }

    private val launchScope: CoroutineScope = scope ?: viewModelScope

    private val _field = MutableStateFlow("")
    val field: StateFlow<String> = _field.asStateFlow()

    private val _state = MutableStateFlow<SetupState>(SetupState.Idle)
    val state: StateFlow<SetupState> = _state.asStateFlow()

    /** Whose typing [field] holds. */
    private var fieldOwner: String? = null

    fun onFieldChange(value: String) {
        _field.value = value
        if (_state.value is SetupState.Failed) _state.value = SetupState.Idle
    }

    /**
     * Resets terminal states on account change (never clobbers in-flight
     * work); the field is preserved for retry by the same [owner] only.
     */
    fun onAuthChanged(owner: String? = null) {
        if (owner != fieldOwner || _state.value is SetupState.Committed) _field.value = ""
        fieldOwner = owner
        if (_state.value is SetupState.Working) return
        _state.value = SetupState.Idle
    }

    fun canSubmit(raw: String = _field.value): Boolean = try {
        NormalizedHandle.parse(raw)
        true
    } catch (_: IllegalArgumentException) {
        false
    }

    fun save() {
        if (_state.value is SetupState.Working) return
        val normalized = try {
            NormalizedHandle.parse(_field.value).value
        } catch (_: IllegalArgumentException) {
            _state.value = SetupState.Failed(PendingHandleSetupMessage.INVALID_HANDLE)
            return
        }
        _state.value = SetupState.Working
        launchScope.launch {
            _state.value = try {
                commit(normalized)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                SetupState.Failed(PendingHandleSetupMessage.GENERIC)
            }
        }
    }

    /** Silent: a failed read leaves the form as it is. */
    fun adoptExisting() {
        if (_state.value is SetupState.Working) return
        launchScope.launch {
            val found = try {
                readExisting()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                null
            } ?: return@launch
            // A save that started meanwhile reaches the same answer by itself.
            if (_state.value !is SetupState.Working) _state.value = found
        }
    }

    /** Records the handle the server already has for this very account, or null. */
    private suspend fun readExisting(): SetupState.Committed? {
        val account = loadAccount()?.takeIf { it.userId.isNotBlank() } ?: return null
        val lease = captureLease() ?: return null
        val token = tokenFor(lease)?.takeIf { it.isNotBlank() } ?: return null
        val found = profile.read(token) ?: return null
        val handle = found.handle?.takeIf { it.isNotBlank() } ?: return null
        if (!leaseLive(lease) || found.userId != account.userId) return null
        if (loadAccount()?.userId != account.userId) return null
        recordHandle(account.userId, handle)
        return SetupState.Committed(handle)
    }

    private suspend fun commit(normalized: String): SetupState {
        val account = try {
            loadAccount()
        } catch (_: Exception) {
            null
        } ?: return SetupState.Failed(PendingHandleSetupMessage.SESSION_CHANGED)
        if (account.userId.isBlank()) {
            return SetupState.Failed(PendingHandleSetupMessage.SESSION_CHANGED)
        }
        // Already bound: identical replay is success, anything else is over
        // (immutability enforced without another network round trip).
        if (!account.handle.isNullOrBlank()) {
            return if (account.handle == normalized) {
                SetupState.Committed(normalized)
            } else {
                SetupState.Failed(PendingHandleSetupMessage.CONFLICT)
            }
        }
        val lease = try {
            captureLease()
        } catch (_: Exception) {
            null
        } ?: return SetupState.Failed(PendingHandleSetupMessage.SESSION_CHANGED)
        val token = try {
            tokenFor(lease)
        } catch (_: Exception) {
            null
        }
        if (token.isNullOrBlank()) {
            return SetupState.Failed(PendingHandleSetupMessage.SESSION_CHANGED)
        }
        val result = try {
            r17.commit(normalized, token)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            return SetupState.Failed(PendingHandleSetupMessage.NETWORK)
        }
        // Fences AFTER the await: the lease must still be live and the
        // response user must be the account we committed for.
        val live = try {
            leaseLive(lease)
        } catch (_: Exception) {
            false
        }
        if (!live) return SetupState.Failed(PendingHandleSetupMessage.SESSION_CHANGED)
        return when (result) {
            is HandleCommitResult.Committed -> {
                if (result.handle != normalized || result.userId != account.userId) {
                    SetupState.Failed(PendingHandleSetupMessage.SESSION_CHANGED)
                } else {
                    // Owner-fenced Room update: re-read, require the SAME
                    // account, write the handle column only.
                    val current = try {
                        loadAccount()
                    } catch (_: Exception) {
                        null
                    }
                    if (current == null || current.userId != account.userId) {
                        SetupState.Failed(PendingHandleSetupMessage.SESSION_CHANGED)
                    } else {
                        try {
                            recordHandle(account.userId, normalized)
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (_: Exception) {
                            return SetupState.Failed(PendingHandleSetupMessage.GENERIC)
                        }
                        SetupState.Committed(normalized)
                    }
                }
            }
            is HandleCommitResult.Failure -> when (result.reason) {
                HandleCommitFailure.NETWORK -> SetupState.Failed(PendingHandleSetupMessage.NETWORK)
                HandleCommitFailure.HANDLE_IMMUTABLE ->
                    readExisting() ?: SetupState.Failed(PendingHandleSetupMessage.CONFLICT)
                HandleCommitFailure.HANDLE_UNAVAILABLE ->
                    SetupState.Failed(PendingHandleSetupMessage.CONFLICT)
                HandleCommitFailure.VALIDATION_FAILED ->
                    SetupState.Failed(PendingHandleSetupMessage.INVALID_HANDLE)
                else -> if (result.retryable) {
                    SetupState.Failed(PendingHandleSetupMessage.NETWORK)
                } else {
                    SetupState.Failed(PendingHandleSetupMessage.GENERIC)
                }
            }
        }
    }
}
