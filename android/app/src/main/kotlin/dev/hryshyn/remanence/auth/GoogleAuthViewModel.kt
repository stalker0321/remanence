package dev.hryshyn.remanence.auth

import android.app.Activity
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import dev.hryshyn.remanence.AppContainer
import dev.hryshyn.remanence.BuildConfig
import dev.hryshyn.remanence.core.data.network.GoogleAuthRepository
import dev.hryshyn.remanence.core.data.network.GoogleAuthRejected
import dev.hryshyn.remanence.core.data.network.LoginResponseDto
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.wiring.PreparedIdentity
import dev.hryshyn.remanence.ui.auth.AuthMessage
import dev.hryshyn.remanence.ui.auth.isCredentialUserCancellation
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*
import kotlin.coroutines.cancellation.CancellationException

fun interface GoogleCredentialPort {
    suspend fun token(clientId: String, nonce: String): String
}

class AndroidGoogleCredentials(private val activity: Activity) : GoogleCredentialPort {
    override suspend fun token(clientId: String, nonce: String): String {
        val option = GetSignInWithGoogleOption.Builder(clientId).setNonce(nonce).build()
        val result = CredentialManager.create(activity).getCredential(activity,
            GetCredentialRequest(listOf(option))).credential as? CustomCredential
            ?: error("unexpected credential")
        check(result.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL)
        return GoogleIdTokenCredential.createFrom(result.data).idToken
    }
}

sealed interface GoogleAuthState {
    data object Idle : GoogleAuthState
    data object Working : GoogleAuthState
    data object SignedIn : GoogleAuthState
    data class Failed(val conflict: Boolean,
        val message: AuthMessage = if (conflict) AuthMessage.GOOGLE_CONFLICT else AuthMessage.GOOGLE_FAILED) : GoogleAuthState
}

/**
 * No ID token, ticket or password in saved state. A new account is registered
 * right after Google without a handle; it is chosen before the first send or in Settings.
 */
class GoogleAuthViewModel(private val container: AppContainer) : ViewModel() {
    private val api = GoogleAuthRepository(container.apiBaseUrl)
    private val json = Json { ignoreUnknownKeys = false }
    private val mutableState = MutableStateFlow<GoogleAuthState>(GoogleAuthState.Idle)
    val state = mutableState.asStateFlow()

    fun start(credentials: GoogleCredentialPort) {
        if (!BuildConfig.REMANENCE_GOOGLE_SIGN_IN_ENABLED || state.value == GoogleAuthState.Working) return
        mutableState.value = GoogleAuthState.Working
        viewModelScope.launch {
            try {
                val lease = container.sessionReplacement.acquireLease()
                val options = api.request("options", JsonObject(emptyMap()))
                val token = credentials.token(options.text("client_id"), options.text("nonce"))
                val result = api.request("verify", buildJsonObject {
                    put("flow", options.getValue("flow")); put("nonce", options.getValue("nonce")); put("id_token", token)
                })
                when (result.text("status")) {
                    "NEEDS_HANDLE" -> register(result, lease)
                    "SIGNED_IN" -> commit(null, result, lease)
                    else -> error("invalid response")
                }
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                mutableState.value = googleFailureState(e)
            }
        }
    }

    private suspend fun register(pending: JsonObject, lease: Long) {
        // Flow identity is this ticket's server flow; a fresh start() mints
        // independent keys. Nothing is retained across flows: staging on disk
        // is the only continuity, so logout/process death cannot leak candidates.
        val flowKey = "google:" + pending.getValue("flow").jsonPrimitive.content
        val identity = withContext(Dispatchers.IO) { container.registrationIdentityAdapter.prepareProvisional(flowKey) }
        val result = api.request("register", buildJsonObject {
            put("flow", pending.getValue("flow")); put("registration_token", pending.getValue("registration_token"))
            put("key_bundle", buildJsonObject {
                put("key_bundle_id", identity.keyBundleId); put("suite", PreparedIdentity.SUITE)
                put("protocol_version", PreparedIdentity.PROTOCOL_VERSION)
                put("encryption_public_keyset", identity.encryptionPublicKeysetB64Url)
                put("signing_public_keyset", identity.signingPublicKeysetB64Url)
            })
        })
        commit(identity, result, lease)
    }

    private suspend fun commit(
        identity: dev.hryshyn.remanence.wiring.PreparedIdentity?,
        result: JsonObject,
        lease: Long,
    ) {
        check(result.text("status") == "SIGNED_IN")
        val login = json.decodeFromJsonElement<LoginResponseDto>(result.getValue("login"))
        var committed = false
        try {
            // T186 receive intent: a SIGNED_IN summary with a null handle
            // records an account that has not chosen one yet. Bootstrap maps it to a
            // handleless Active state; first send prompts for the handle.
            container.sessionReplacement.replace(lease, UserId.parseRest(login.user.userId), login.accessToken, login.refreshToken) {
                container.currentAccountStore.record(login.user.userId, login.user.handle, login.activeKeyBundle.keyBundleId)
            }
            // T186 M7c: fenced session-id for R11 intents (owner-bound).
            runCatching {
                container.sessionIdHolder.set(UserId.parseRest(login.user.userId), login.sessionId)
            }
            // Adopt the matching staged candidate into the new owner's
            // archive, then claim a matching legacy home. Both best-effort:
            // staged material is retained either way and resolution fails
            // closed on mismatch instead of overwriting anything.
            // Registration carries its prepared identity; an existing-account
            // login binds any retained staged candidate by the assigned
            // bundle instead (lost-ACK path) — never fabricated keys.
            // The shared adapter seam below is covered by
            // TinkRegistrationIdentityAdapterTest; keep this call site in
            // sync with its (PreparedIdentity?, owner, bundle) shape.
            val assignedBundle = login.activeKeyBundle.keyBundleId
            try {
                container.registrationIdentityAdapter.bindVerifiedLogin(
                    identity,
                    login.user.userId,
                    assignedBundle,
                )
            } catch (cancelled: CancellationException) { throw cancelled } catch (_: Exception) { }
            committed = true; mutableState.value = GoogleAuthState.SignedIn
        } finally {
            if (!committed) withContext(NonCancellable) { container.bareAuthRepository.logout(login.accessToken) }
        }
    }
}
/** User dismissals never look like network/server failure; provider text remains private. */
internal fun googleFailureState(failure: Exception): GoogleAuthState = when {
    isCredentialUserCancellation(failure) -> GoogleAuthState.Idle
    failure is IOException -> GoogleAuthState.Failed(false, AuthMessage.NETWORK)
    else -> GoogleAuthState.Failed(failure is GoogleAuthRejected && failure.status == 409)
}
private fun JsonObject.text(name: String) = getValue(name).jsonPrimitive.content
