package dev.hryshyn.remanence.core.data.network

import dev.hryshyn.remanence.core.model.UserId
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest

/**
 * Regression tests for Block 4 (H-Android-2): Pending*Repository instances
 * come from [ProductionApiStack], share the process OkHttp pool, automatically
 * refresh once on 401 via [RefreshingAuthenticator], and fail closed after
 * logout/invalidation without hitting the wire.
 */
class AuditBlock4PendingClientTest {

    private val owner = UserId.parseRest("0198f0a0-0000-7000-8000-00000000a001")

    @Test
    fun pendingIncomingUsesSharedRefreshingClientAndRetriesOnceOn401() = runTest {
        val server = MockWebServer()
        val refreshCalls = AtomicInteger(0)
        val incomingAuthHeaders = CopyOnWriteArrayList<String?>()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.url.encodedPath
                return when {
                    path == "/v1/auth/refresh" -> {
                        refreshCalls.incrementAndGet()
                        MockResponse.Builder()
                            .code(200)
                            .setHeader("Content-Type", "application/json")
                            .body("""{"session_id":"session-1","access_token":"fresh-access","access_expires_at":"2026-08-23T04:15:00Z","refresh_token":"fresh-refresh","refresh_expires_at":"2026-09-22T04:00:00Z"}""")
                            .build()
                    }
                    path == "/v2/pending-incoming" -> {
                        val auth = request.headers["Authorization"]
                        incomingAuthHeaders.add(auth)
                        if (auth == "Bearer fresh-access") {
                            MockResponse.Builder()
                                .code(200)
                                .setHeader("Content-Type", "application/json")
                                .body("""{"items":[],"next_cursor":null}""")
                                .build()
                        } else {
                            MockResponse.Builder().code(401).build()
                        }
                    }
                    else -> MockResponse.Builder().code(404).build()
                }
            }
        }
        server.start()
        try {
            val tokens = AuthTokenHolder("stale-access", "old-refresh")
            val stack = ProductionApiStack.create(
                baseUrl = ApiBaseUrl.parse(server.url("/").toString()),
                tokens = tokens,
                refreshTokenReader = RefreshTokenReader {
                    tokens.refreshToken?.let { BoundRefreshCredential(owner, it) }
                },
                rotationSink = object : SessionRotationSink {
                    override fun rotate(accessToken: String, refreshToken: String, ownerUserId: UserId) {
                        tokens.updateTokens(accessToken, refreshToken)
                    }
                    override fun clear() {
                        tokens.clearSession()
                    }
                },
            )
            stack.sessionRefreshCoordinator.install(owner)

            val result = stack.pendingIncomingRepository.page(cursor = null, limit = 10, accessToken = "stale-access")
            assertIs<PendingFeedResult.Page>(result)
            assertEquals(1, refreshCalls.get())
            assertEquals(listOf("Bearer stale-access", "Bearer fresh-access"), incomingAuthHeaders.toList())
        } finally {
            server.close()
        }
    }

    @Test
    fun pendingAuthenticatedRepositoryFailsClosedAfterLogoutWithoutNetworkCall() = runTest {
        val server = MockWebServer()
        val requestCount = AtomicInteger(0)
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                requestCount.incrementAndGet()
                return MockResponse.Builder().code(200).body("""{"items":[]}""").build()
            }
        }
        server.start()
        try {
            val tokens = AuthTokenHolder("live-access", "live-refresh")
            val stack = ProductionApiStack.create(
                baseUrl = ApiBaseUrl.parse(server.url("/").toString()),
                tokens = tokens,
                refreshTokenReader = RefreshTokenReader { null },
                rotationSink = object : SessionRotationSink {
                    override fun rotate(accessToken: String, refreshToken: String, ownerUserId: UserId) = Unit
                    override fun clear() {
                        tokens.clearSession()
                    }
                },
            )
            stack.sessionRefreshCoordinator.install(owner)
            stack.sessionRefreshCoordinator.invalidate()

            val result = stack.pendingIncomingRepository.page(cursor = null, limit = 10, accessToken = "live-access")
            assertIs<PendingFeedResult.Failure>(result)
            assertEquals(0, requestCount.get(), "Invalidated session must never transmit a bearer token")
        } finally {
            server.close()
        }
    }

    @Test
    fun pendingGiftLookupUsesBareSharedClientWithNoAuthorizationHeader() = runTest {
        val server = MockWebServer()
        val seenAuth = CopyOnWriteArrayList<String?>()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                seenAuth.add(request.headers["Authorization"])
                return MockResponse.Builder().code(404).build()
            }
        }
        server.start()
        try {
            val tokens = AuthTokenHolder("secret-access", "secret-refresh")
            val stack = ProductionApiStack.create(
                baseUrl = ApiBaseUrl.parse(server.url("/").toString()),
                tokens = tokens,
                refreshTokenReader = RefreshTokenReader { null },
                rotationSink = object : SessionRotationSink {
                    override fun rotate(accessToken: String, refreshToken: String, ownerUserId: UserId) = Unit
                    override fun clear() = Unit
                },
            )
            stack.sessionRefreshCoordinator.install(owner)

            stack.pendingGiftLookupRepository.lookup("ABCD-EFGH")
            assertTrue(seenAuth.isNotEmpty())
            assertNull(seenAuth.single(), "Anonymous R6 gift lookup must not send Authorization")
        } finally {
            server.close()
        }
    }
}
