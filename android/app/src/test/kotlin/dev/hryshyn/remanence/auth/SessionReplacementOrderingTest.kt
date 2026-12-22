package dev.hryshyn.remanence.auth

import dev.hryshyn.remanence.core.data.network.ApiBaseUrl
import dev.hryshyn.remanence.core.data.network.AuthResult
import dev.hryshyn.remanence.core.data.network.AuthTokenHolder
import dev.hryshyn.remanence.core.data.network.BoundRefreshCredential
import dev.hryshyn.remanence.core.data.network.CoordinatedRefreshOutcome
import dev.hryshyn.remanence.core.data.network.ProductionApiStack
import dev.hryshyn.remanence.core.data.network.RefreshTokenReader
import dev.hryshyn.remanence.core.data.network.SessionRefreshCoordinator
import dev.hryshyn.remanence.core.data.network.SessionRotationSink
import dev.hryshyn.remanence.core.crypto.SessionRefreshRecord
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.session.SessionTokenPort
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.yield
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Account-boundary contract: non-closing lease before server I/O, mutex
 * serialization of B/C, atomic credential publish+open, ordinary bearer only
 * from an open domain.
 */
class SessionReplacementOrderingTest {

    private val ownerA = UserId.parseRest("0198f0a0-0000-7000-8000-00000000a001")
    private val ownerB = UserId.parseRest("0198f0a0-0000-7000-8000-00000000a002")
    private val ownerC = UserId.parseRest("0198f0a0-0000-7000-8000-00000000a003")

    private class TrackingReplacement(
        private val inner: SessionReplacementPort,
    ) : SessionReplacementPort {
        var installCount = 0
        var lastInstalled: UserId? = null
        val entries = AtomicInteger(0)

        override fun acquireLease(): Long = inner.acquireLease()

        override suspend fun replace(
            lease: Long,
            expectedOwner: UserId,
            accessToken: String,
            refreshToken: String,
            commitAccount: suspend () -> Unit,
        ) {
            entries.incrementAndGet()
            inner.replace(lease, expectedOwner, accessToken, refreshToken, commitAccount)
            installCount++
            lastInstalled = expectedOwner
        }
    }

    private fun stack(
        stored: AtomicReference<BoundRefreshCredential?>,
        tokens: AuthTokenHolder,
    ): ProductionApiStack = ProductionApiStack.create(
        baseUrl = ApiBaseUrl.parse("http://127.0.0.1:1/"),
        tokens = tokens,
        refreshTokenReader = RefreshTokenReader { stored.get() },
        rotationSink = object : SessionRotationSink {
            override fun rotate(accessToken: String, refreshToken: String, ownerUserId: UserId) {
                stored.set(BoundRefreshCredential(ownerUserId, refreshToken))
                tokens.updateTokens(accessToken, refreshToken)
            }

            override fun clear() {
                stored.set(null)
                tokens.clearSession()
            }
        },
    )

    private fun replacement(
        stack: ProductionApiStack,
        accountOwner: AtomicReference<UserId?>,
    ) = BoundSessionReplacement(
        coordinator = stack.sessionRefreshCoordinator,
        currentAccountOwner = { accountOwner.get() },
    )

    @Test
    fun staleReplacementAfterLogoutCannotClobberNewLogin() = runBlocking {
        val stored = AtomicReference(BoundRefreshCredential(ownerA, "pm_rt_a"))
        val accountOwner = AtomicReference<UserId?>(ownerA)
        val tokens = AuthTokenHolder("pm_at_a", "pm_rt_a")
        val apiStack = stack(stored, tokens)
        val replacement = replacement(apiStack, accountOwner)
        val staleLease = replacement.acquireLease()
        logoutUseCase(apiStack, tokens, stored, accountOwner).logout()
        replacement.replace(replacement.acquireLease(), ownerC, "pm_at_c", "pm_rt_c") {
            accountOwner.set(ownerC)
        }
        var staleWrites = 0
        val stale = runCatching {
            replacement.replace(staleLease, ownerB, "pm_at_b", "pm_rt_b") {
                staleWrites++
                accountOwner.set(ownerB)
            }
        }
        assertTrue(stale.isFailure)
        assertEquals(0, staleWrites)
        assertEquals(ownerC, accountOwner.get())
        assertEquals(BoundRefreshCredential(ownerC, "pm_rt_c"), stored.get())
        assertEquals("pm_at_c", tokens.accessToken)
        assertEquals("Bearer pm_at_c", attachedAuthorization(apiStack.sessionRefreshCoordinator))
    }

    private fun attachedAuthorization(coordinator: SessionRefreshCoordinator): String? {
        var captured: String? = null
        val client = OkHttpClient.Builder()
            .addInterceptor { chain ->
                val request = chain.request()
                val accessToken = coordinator.openDomainAccessToken()
                val authenticatedRequest = if (
                    accessToken != null && request.header("Authorization") == null
                ) {
                    request.newBuilder()
                        .header("Authorization", "Bearer $accessToken")
                        .build()
                } else {
                    request
                }
                chain.proceed(authenticatedRequest)
            }
            .addInterceptor { chain ->
                captured = chain.request().header("Authorization")
                Response.Builder()
                    .request(chain.request())
                    .protocol(Protocol.HTTP_1_1)
                    .code(200)
                    .message("OK")
                    .body(ByteArray(0).toResponseBody())
                    .build()
            }
            .build()
        client.newCall(
            Request.Builder().url("http://127.0.0.1:1/v1/capsules").build(),
        ).execute().close()
        return captured
    }

    private suspend fun assertDomainClosedNoOrdinaryBearer(
        apiStack: ProductionApiStack,
    ) {
        val coordinator = apiStack.sessionRefreshCoordinator
        assertEquals(
            CoordinatedRefreshOutcome.Invalidated,
            coordinator.refreshForBootstrap(ownerB),
        )
        assertEquals(
            CoordinatedRefreshOutcome.Invalidated,
            coordinator.refreshForBootstrap(ownerC),
        )
        assertNull(coordinator.refreshForAuthenticator("pm_at_a"))
        assertNull(coordinator.refreshForAuthenticator("pm_at_b"))
        assertNull(coordinator.openDomainAccessToken())
        assertNull(attachedAuthorization(coordinator))
    }

    private fun logoutUseCase(
        apiStack: ProductionApiStack,
        tokens: AuthTokenHolder,
        stored: AtomicReference<BoundRefreshCredential?>,
        accountOwner: AtomicReference<UserId?>,
        onServerLogout: (String) -> Unit = {},
    ) = LogoutUseCase(
        serverLogout = { access ->
            onServerLogout(access)
            AuthResult.Success(Unit, 204)
        },
        accessToken = { apiStack.sessionRefreshCoordinator.rawAccessToken() },
        tokens = object : SessionTokenPort {
            override fun readToken(): String? = stored.get()?.refreshToken
            override fun readRecord() = null
            override fun saveToken(refreshToken: String) = Unit
            override fun saveRecord(record: SessionRefreshRecord) = Unit
            override fun clearToken() {
                stored.set(null)
            }
        },
        credentialSink = LogoutCredentialSink { tokens.clearSession() },
        accounts = { accountOwner.set(null) },
        grants = {},
        invalidateSessionLease = { apiStack.sessionRefreshCoordinator.invalidate() },
    )

    /**
     * What every sign-in path (Google, atomic registration, passkey recovery)
     * does: take the non-closing lease before server I/O, then replace the
     * session with the account commit inside. False when the replacement is
     * refused (stale lease or failed account write).
     */
    private suspend fun signIn(
        port: SessionReplacementPort,
        owner: UserId,
        accessToken: String,
        refreshToken: String,
        server: suspend () -> Unit = {},
        commitAccount: suspend () -> Unit,
    ): Boolean {
        val lease = port.acquireLease()
        server()
        return try {
            port.replace(lease, owner, accessToken, refreshToken, commitAccount)
            true
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
    }

    @Test
    fun pauseAfterServerSuccessBeforeAccountCommitKeepsDomainClosedAndDoesNotInstall() = runBlocking {
        val stored = AtomicReference(BoundRefreshCredential(ownerA, "pm_rt_a"))
        val accountOwner = AtomicReference(ownerA)
        val tokens = AuthTokenHolder("pm_at_a", "pm_rt_a")
        val apiStack = stack(stored, tokens)
        val tracking = TrackingReplacement(replacement(apiStack, accountOwner))
        val entered = CompletableDeferred<Unit>()
        val release = CompletableDeferred<Unit>()

        val signInB = async(Dispatchers.Default) {
            signIn(tracking, ownerB, "pm_at_b", "pm_rt_b") {
                entered.complete(Unit)
                release.await()
                accountOwner.set(ownerB)
            }
        }
        entered.await()

        assertDomainClosedNoOrdinaryBearer(apiStack)
        assertEquals(0, tracking.installCount)
        assertNull(tracking.lastInstalled)
        assertEquals(ownerA, accountOwner.get())
        assertEquals(ownerA, stored.get()?.ownerUserId)

        release.complete(Unit)
        assertTrue(signInB.await())
        assertEquals(1, tracking.installCount)
        assertEquals(ownerB, tracking.lastInstalled)
        assertEquals(ownerB, stored.get()?.ownerUserId)
        assertEquals("pm_rt_b", stored.get()?.refreshToken)
        assertEquals("pm_at_b", tokens.accessToken)
        assertEquals(
            CoordinatedRefreshOutcome.Unreachable,
            apiStack.sessionRefreshCoordinator.refreshForBootstrap(ownerB),
        )
        assertEquals("Bearer pm_at_b", attachedAuthorization(apiStack.sessionRefreshCoordinator))
    }

    @Test
    fun accountWriteFailureKeepsDomainClosedAndNeverInstalls() = runBlocking {
        val stored = AtomicReference(BoundRefreshCredential(ownerA, "pm_rt_a"))
        val accountOwner = AtomicReference(ownerA)
        val tokens = AuthTokenHolder("pm_at_a", "pm_rt_a")
        val apiStack = stack(stored, tokens)
        val tracking = TrackingReplacement(replacement(apiStack, accountOwner))

        assertFalse(signIn(tracking, ownerB, "pm_at_b", "pm_rt_b") { error("account write failed") })
        assertDomainClosedNoOrdinaryBearer(apiStack)
        assertEquals(0, tracking.installCount)
        assertNull(tracking.lastInstalled)
        assertNull(tokens.accessToken)
        assertNull(stored.get())
        assertEquals(ownerA, accountOwner.get())
    }

    @Test
    fun serverResponseAfterLogoutDoesNotCommitOrReopen() = runBlocking {
        val stored = AtomicReference(BoundRefreshCredential(ownerA, "pm_rt_a"))
        val accountOwner = AtomicReference(ownerA)
        val tokens = AuthTokenHolder("pm_at_a", "pm_rt_a")
        val apiStack = stack(stored, tokens)
        val tracking = TrackingReplacement(replacement(apiStack, accountOwner))
        val enteredServer = CompletableDeferred<Unit>()
        val releaseServer = CompletableDeferred<Unit>()

        val signInB = async(Dispatchers.Default) {
            signIn(tracking, ownerB, "pm_at_b", "pm_rt_b", server = {
                enteredServer.complete(Unit)
                releaseServer.await()
            }) { accountOwner.set(ownerB) }
        }
        enteredServer.await()
        logoutUseCase(apiStack, tokens, stored, accountOwner).logout()
        releaseServer.complete(Unit)

        assertFalse(signInB.await())
        assertEquals(0, tracking.installCount)
        assertNull("a late sign-in must not recreate the logged-out account row", accountOwner.get())
        assertDomainClosedNoOrdinaryBearer(apiStack)
        assertNull(tokens.accessToken)
        assertNull(stored.get())
    }

    @Test
    fun logoutRevocationWindowOrdinaryRequestHasNoHeaderWhileRawBearerRemains() = runBlocking {
        val stored = AtomicReference(BoundRefreshCredential(ownerA, "pm_rt_a"))
        val tokens = AuthTokenHolder("pm_at_a", "pm_rt_a")
        val apiStack = stack(stored, tokens)
        val accountOwner = AtomicReference(ownerA)
        var revokedWith: String? = null
        val enteredRevocation = CompletableDeferred<Unit>()
        val releaseRevocation = CompletableDeferred<Unit>()
        val logout = logoutUseCase(apiStack, tokens, stored, accountOwner) { access ->
            revokedWith = access
            enteredRevocation.complete(Unit)
            runBlocking { releaseRevocation.await() }
        }

        assertEquals("Bearer pm_at_a", attachedAuthorization(apiStack.sessionRefreshCoordinator))
        val job = async(Dispatchers.Default) { logout.logout() }
        enteredRevocation.await()
        assertEquals("pm_at_a", revokedWith)
        assertEquals("pm_at_a", apiStack.sessionRefreshCoordinator.rawAccessToken())
        assertNull(apiStack.sessionRefreshCoordinator.openDomainAccessToken())
        assertNull(attachedAuthorization(apiStack.sessionRefreshCoordinator))
        releaseRevocation.complete(Unit)
        job.await()
        assertNull(tokens.accessToken)
        assertNull(attachedAuthorization(apiStack.sessionRefreshCoordinator))
    }

    @Test
    fun successfulOrderOpensExactlyOwnerB() = runBlocking {
        val stored = AtomicReference(BoundRefreshCredential(ownerA, "pm_rt_a"))
        val accountOwner = AtomicReference(ownerA)
        val tokens = AuthTokenHolder("pm_at_a", "pm_rt_a")
        val apiStack = stack(stored, tokens)
        val tracking = TrackingReplacement(replacement(apiStack, accountOwner))

        assertTrue(signIn(tracking, ownerB, "pm_at_b", "pm_rt_b") { accountOwner.set(ownerB) })
        assertEquals(1, tracking.installCount)
        assertEquals(ownerB, tracking.lastInstalled)
        assertEquals(ownerB, stored.get()?.ownerUserId)
        assertEquals(ownerB, accountOwner.get())
        assertEquals("pm_rt_b", stored.get()?.refreshToken)
        assertEquals("pm_at_b", tokens.accessToken)
        assertEquals("Bearer pm_at_b", attachedAuthorization(apiStack.sessionRefreshCoordinator))
        assertEquals(
            CoordinatedRefreshOutcome.Unreachable,
            apiStack.sessionRefreshCoordinator.refreshForBootstrap(ownerB),
        )
        assertEquals(
            CoordinatedRefreshOutcome.Invalidated,
            apiStack.sessionRefreshCoordinator.refreshForBootstrap(ownerA),
        )
    }

    @Test
    fun concurrentSignInsBAndCSerializeToConsistentWinner() = runBlocking {
        val stored = AtomicReference(BoundRefreshCredential(ownerA, "pm_rt_a"))
        val accountOwner = AtomicReference(ownerA)
        val tokens = AuthTokenHolder("pm_at_a", "pm_rt_a")
        val apiStack = stack(stored, tokens)
        val tracking = TrackingReplacement(replacement(apiStack, accountOwner))
        val bEntered = CompletableDeferred<Unit>()
        val bRelease = CompletableDeferred<Unit>()
        val cEntered = CompletableDeferred<Unit>()
        val cRelease = CompletableDeferred<Unit>()

        val signInB = async(Dispatchers.Default) {
            signIn(tracking, ownerB, "pm_at_b", "pm_rt_b") {
                bEntered.complete(Unit)
                bRelease.await()
                accountOwner.set(ownerB)
            }
        }
        bEntered.await()

        val signInC = async(Dispatchers.Default) {
            signIn(tracking, ownerC, "pm_at_c", "pm_rt_c") {
                cEntered.complete(Unit)
                cRelease.await()
                accountOwner.set(ownerC)
            }
        }
        withTimeout(1_000) {
            while (tracking.entries.get() < 2) yield()
        }
        assertFalse(cEntered.isCompleted)
        assertDomainClosedNoOrdinaryBearer(apiStack)
        assertEquals(0, tracking.installCount)
        assertEquals(ownerA, accountOwner.get())

        bRelease.complete(Unit)
        assertTrue(signInB.await())
        cEntered.await()
        assertEquals(1, tracking.installCount)
        assertEquals(ownerB, tracking.lastInstalled)
        assertEquals(ownerB, accountOwner.get())
        assertDomainClosedNoOrdinaryBearer(apiStack)

        cRelease.complete(Unit)
        assertTrue(signInC.await())
        assertEquals(2, tracking.installCount)
        assertEquals(ownerC, tracking.lastInstalled)
        assertEquals(ownerC, stored.get()?.ownerUserId)
        assertEquals(ownerC, accountOwner.get())
        assertEquals("pm_rt_c", stored.get()?.refreshToken)
        assertEquals("pm_at_c", tokens.accessToken)
        assertEquals("Bearer pm_at_c", attachedAuthorization(apiStack.sessionRefreshCoordinator))
        assertEquals(
            CoordinatedRefreshOutcome.Unreachable,
            apiStack.sessionRefreshCoordinator.refreshForBootstrap(ownerC),
        )
        assertEquals(
            CoordinatedRefreshOutcome.Invalidated,
            apiStack.sessionRefreshCoordinator.refreshForBootstrap(ownerB),
        )
    }
}
