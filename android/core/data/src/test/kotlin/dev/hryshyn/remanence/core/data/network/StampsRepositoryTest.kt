package dev.hryshyn.remanence.core.data.network

import dev.hryshyn.remanence.core.model.UserId
import kotlin.test.*
import kotlinx.coroutines.test.runTest
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer

class StampsRepositoryTest {
    private val owner = UserId.parseRest("10000000-0000-4000-8000-000000000001")
    private val other = UserId.parseRest("10000000-0000-4000-8000-000000000002")
    private val capsule = "20000000-0000-4000-8000-000000000001"
    private val voucher = "50000000-0000-4000-8000-000000000001"

    private suspend fun fixture(block: suspend (MockWebServer, StampsRepository) -> Unit) {
        val server = MockWebServer()
        server.start()
        val stack = ProductionApiStack.create(ApiBaseUrl.parse(server.url("/").toString()),
            AuthTokenHolder("synthetic-access", "synthetic-refresh"), RefreshTokenReader { null }, object : SessionRotationSink {
                override fun rotate(accessToken: String, refreshToken: String, ownerUserId: UserId) = Unit
                override fun clear() = Unit
            })
        stack.sessionRefreshCoordinator.install(owner)
        try { block(server, stack.stampsRepository) } finally { server.close() }
    }
    private fun MockWebServer.respond(body: String, code: Int = 200) =
        enqueue(MockResponse.Builder().code(code).setHeader("Content-Type", "application/json").body(body).build())
    private fun problem(code: String) = """{"type":"t","title":"t","status":404,"code":"$code","detail":"d","request_id":"r","retryable":false}"""

    @Test fun everyRouteFollowsTheServerContract() = runTest { fixture { server, stamps ->
        assertEquals(owner, stamps.account())
        server.respond("""{"balance":4,"recentEntries":[{"delta":-1,"reason":"reply_voucher_reserve","refId":"$voucher","createdAt":"2026-12-28T10:00:00Z"}]}""")
        assertEquals(StampsResult.Ok(StampBalance(4, listOf(StampLedgerEntry(-1, "reply_voucher_reserve", voucher)))), stamps.balance(owner))
        server.respond("""{"stampsAdded":3,"balance":7}""")
        assertEquals(StampsResult.Ok(StampMove(7, 3)), stamps.redeem(owner, "WINTER"))
        server.respond("""{"voucherId":"$voucher","capsuleId":"$capsule","status":"pending","balance":6}""")
        assertEquals(StampsResult.Ok(AttachedReplyVoucher(voucher, 6)), stamps.attach(owner, capsule, "reply-stamp-$capsule"))
        server.respond("""{"voucherId":"$voucher","status":"cancelled","stampsRefunded":1,"balance":7}""")
        assertEquals(StampsResult.Ok(StampMove(7, 1)), stamps.cancel(owner, voucher))
        server.respond("""{"voucherId":"$voucher","status":"pending"}""")
        assertEquals(StampsResult.Ok(ReplyVoucher(voucher, ReplyVoucherStatus.PENDING)), stamps.forCapsule(owner, capsule))
        server.enqueue(MockResponse.Builder().code(204).build())
        assertEquals(StampsResult.Ok(null), stamps.forCapsule(owner, capsule))
        server.respond("""{"voucherId":"$voucher","status":"claimed","stampsAdded":1,"balance":8}""")
        assertEquals(StampsResult.Ok(StampMove(8, 1)), stamps.claim(owner, voucher))

        val seen = List(7) { server.takeRequest() }
        assertEquals(listOf(
            "GET /stamps/v1/balance", "POST /stamps/v1/promo/redeem", "POST /stamps/v1/reply-vouchers",
            "POST /stamps/v1/reply-vouchers/$voucher/cancel", "GET /stamps/v1/reply-vouchers/for-capsule/$capsule",
            "GET /stamps/v1/reply-vouchers/for-capsule/$capsule", "POST /stamps/v1/reply-vouchers/$voucher/claim",
        ), seen.map { "${it.method} ${it.url.encodedPath}" })
        assertEquals("""{"code":"WINTER"}""", seen[1].body?.utf8())
        assertEquals("""{"capsuleId":"$capsule","idempotencyKey":"reply-stamp-$capsule"}""", seen[2].body?.utf8())
        assertTrue(seen.all { it.headers["Authorization"] == "Bearer synthetic-access" })
    } }

    @Test fun aMissingRouteIsNotAMissingCode() = runTest { fixture { server, stamps ->
        server.respond(problem("PROMO_CODE_INVALID"), 404)
        assertEquals(StampsResult.Refused(StampsRefusal.PROMO_CODE_INVALID), stamps.redeem(owner, "NOPE"))
        for (body in listOf(problem("ROUTE_NOT_FOUND"), "<html>not found</html>", "")) {
            server.respond(body, 404)
            assertEquals(StampsResult.Missing, stamps.balance(owner))
        }
        server.respond(problem("INSUFFICIENT_STAMPS"), 402)
        assertEquals(StampsResult.Refused(StampsRefusal.INSUFFICIENT_STAMPS), stamps.attach(owner, capsule, "reply-stamp-$capsule"))
        server.respond(problem("RATE_LIMITED"), 429)
        assertEquals(StampsResult.RateLimited, stamps.redeem(owner, "X"))
    } }

    @Test fun anythingUnusableIsUnreachableAndNeverThrows() = runTest { fixture { server, stamps ->
        for (body in listOf("<html>the site</html>", "{}", """{"balance":-1,"recentEntries":[]}""", "")) {
            server.respond(body)
            assertEquals(StampsResult.Unreachable, stamps.balance(owner))
        }
        server.respond("""{"voucherId":"../x","status":"pending"}""")
        assertEquals(StampsResult.Unreachable, stamps.forCapsule(owner, capsule))
        server.respond(problem("INTERNAL_UNAVAILABLE"), 503)
        assertEquals(StampsResult.Unreachable, stamps.balance(owner))
        val sent = server.requestCount
        assertEquals(StampsResult.Unreachable, stamps.balance(other))
        assertEquals(StampsResult.Refused(StampsRefusal.CAPSULE_NOT_FOUND), stamps.forCapsule(owner, "not-an-id"))
        assertEquals(sent, server.requestCount, "nothing is asked for another account or a broken id")
        server.close()
        assertEquals(StampsResult.Unreachable, stamps.balance(owner))
    } }
}
