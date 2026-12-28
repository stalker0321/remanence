package dev.hryshyn.remanence.billing

import android.content.Context
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.core.data.network.AttachedReplyVoucher
import dev.hryshyn.remanence.core.data.network.ReplyVoucher
import dev.hryshyn.remanence.core.data.network.ReplyVoucherStatus
import dev.hryshyn.remanence.core.data.network.StampBalance
import dev.hryshyn.remanence.core.data.network.StampLedgerEntry
import dev.hryshyn.remanence.core.data.network.StampMove
import dev.hryshyn.remanence.core.data.network.StampsPort
import dev.hryshyn.remanence.core.data.network.StampsRefusal
import dev.hryshyn.remanence.core.data.network.StampsResult
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.ui.create.ordered.PrintedCounterSheetContent
import dev.hryshyn.remanence.ui.create.ordered.ReplyStampCard
import dev.hryshyn.remanence.ui.hold.HoldTheme
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private fun id(n: Int) = "aaaaaaaa-bbbb-4ccc-8ddd-%012d".format(n)
private val ANNA = UserId.parseRest(id(900))
private val BORIS = UserId.parseRest(id(901))
private val CARD = id(1)
private val TO_SELF = id(2)

/** `/stamps/v1` as server/src/remanence/stamps does it, replays with the first answer's balance included. Web: `server-stamps.test.ts`. */
private class FakeStampsServer {
    enum class Mode { UP, OFFLINE, NO_ROUTE }
    class Capsule(val sender: UserId, val recipient: UserId) { var opened = false; var cancelled = false }
    private class Entry(val user: UserId, val delta: Int, val reason: String, val ref: String, val key: String, val after: Int)
    private class Voucher(val capsule: String) { var status = ReplyVoucherStatus.PENDING }

    var mode = Mode.UP
    var limited = false
    /** The next movement is carried out, but its answer is lost. */
    var loseAnswer = false
    /** Holds back answers about a postcard until completed. */
    var searchGate: CompletableDeferred<Unit>? = null
    val keys = mutableListOf<String>()
    val capsules = mapOf(CARD to Capsule(ANNA, BORIS), TO_SELF to Capsule(ANNA, ANNA))
    private val entries = mutableListOf<Entry>()
    private val vouchers = linkedMapOf<String, Voucher>()
    val voucherCount get() = vouchers.size

    fun stampsOf(user: UserId) = entries.filter { it.user == user }.sumOf { it.delta }
    fun give(user: UserId, delta: Int) { post(user, delta, "grant", "g", "g${entries.size}") }
    private fun post(user: UserId, delta: Int, reason: String, ref: String, key: String): Entry? {
        entries.find { it.key == key }?.let { return it }
        val after = stampsOf(user) + delta
        return if (after < 0) null else Entry(user, delta, reason, ref, key, after).also { entries += it }
    }

    private fun <T> answer(moves: Boolean, act: () -> StampsResult<T>): StampsResult<T> = when (mode) {
        Mode.OFFLINE -> StampsResult.Unreachable
        Mode.NO_ROUTE -> StampsResult.Missing
        Mode.UP -> act().let { if (moves && loseAnswer) { loseAnswer = false; StampsResult.Unreachable } else it }
    }
    private fun no(reason: StampsRefusal) = StampsResult.Refused(reason)

    fun port(who: () -> UserId?) = object : StampsPort {
        override fun account() = who()
        override suspend fun balance(owner: UserId) = answer(false) {
            StampsResult.Ok(StampBalance(stampsOf(owner), entries.filter { it.user == owner }.reversed().take(20).map { StampLedgerEntry(it.delta, it.reason, it.ref) }))
        }
        override suspend fun redeem(owner: UserId, code: String) = answer<StampMove>(true) {
            if (limited) StampsResult.RateLimited
            else if (code != "WINTER") no(StampsRefusal.PROMO_CODE_INVALID)
            else post(owner, 3, "promo_redeem", code, "promo:$code:$owner")!!.let { StampsResult.Ok(StampMove(it.after, it.delta)) }
        }
        override suspend fun attach(owner: UserId, capsuleId: String, idempotencyKey: String) = answer<AttachedReplyVoucher>(true) {
            keys += idempotencyKey
            val capsule = capsules[capsuleId]?.takeIf { it.sender == owner } ?: return@answer no(StampsRefusal.CAPSULE_NOT_FOUND)
            val key = "reserve:$owner:$idempotencyKey"
            entries.find { it.key == key }?.let { return@answer StampsResult.Ok(AttachedReplyVoucher(it.ref, it.after)) }
            if (capsule.recipient == owner) return@answer no(StampsRefusal.REPLY_VOUCHER_SELF_SEND)
            if (vouchers.values.any { it.capsule == capsuleId }) return@answer no(StampsRefusal.REPLY_VOUCHER_EXISTS)
            if (capsule.opened || capsule.cancelled) return@answer no(StampsRefusal.CAPSULE_STATE_INVALID)
            val voucherId = id(500 + vouchers.size)
            val entry = post(owner, -1, "reply_voucher_reserve", voucherId, key) ?: return@answer no(StampsRefusal.INSUFFICIENT_STAMPS)
            vouchers[voucherId] = Voucher(capsuleId)
            StampsResult.Ok(AttachedReplyVoucher(voucherId, entry.after))
        }
        override suspend fun forCapsule(owner: UserId, capsuleId: String): StampsResult<ReplyVoucher?> {
            searchGate?.await()
            return answer(false) {
                val capsule = capsules[capsuleId]?.takeIf { it.recipient == owner } ?: return@answer no(StampsRefusal.CAPSULE_NOT_FOUND)
                StampsResult.Ok(vouchers.entries.find { it.value.capsule == capsuleId }?.takeIf { capsule.opened }?.let { ReplyVoucher(it.key, it.value.status) })
            }
        }
        override suspend fun claim(owner: UserId, voucherId: String) = settle(owner, voucherId, ReplyVoucherStatus.CLAIMED)
        override suspend fun cancel(owner: UserId, voucherId: String) = settle(owner, voucherId, ReplyVoucherStatus.CANCELLED)
    }

    private fun settle(owner: UserId, voucherId: String, goal: ReplyVoucherStatus) = answer<StampMove>(true) {
        val voucher = vouchers[voucherId] ?: return@answer no(StampsRefusal.REPLY_VOUCHER_NOT_FOUND)
        val capsule = capsules.getValue(voucher.capsule)
        val claim = goal == ReplyVoucherStatus.CLAIMED
        if (owner != if (claim) capsule.recipient else capsule.sender) return@answer no(StampsRefusal.REPLY_VOUCHER_NOT_FOUND)
        if (voucher.status != ReplyVoucherStatus.PENDING && voucher.status != goal) return@answer no(StampsRefusal.REPLY_VOUCHER_NOT_PENDING)
        voucher.status = goal
        post(owner, 1, if (claim) "reply_voucher_claim" else "reply_voucher_refund", voucherId, "$goal:$voucherId")!!.let { StampsResult.Ok(StampMove(it.after, it.delta)) }
    }
}

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-mdpi")
class ServerStampsTest {
    @get:Rule val composeRule = createComposeRule()
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val server = FakeStampsServer()

    /** One phone: its own storage, and whoever is signed in on it. */
    private inner class Phone(var account: UserId?, private val name: String) {
        private fun prefs(kind: String) = context.getSharedPreferences("$kind-$name", Context.MODE_PRIVATE)
        val lab = LocalLabPostcardBilling(prefs("lab"))
        val billing = ServerPostcardBilling(lab, server.port { account }, prefs("stamps"))
        val balance get() = billing.state.value.printedBalance
        val real get() = billing.state.value.serverStamps
        fun restarted() = Phone(account, name)
    }

    @Before fun setUp() {
        listOf("anna", "anna-2", "boris").forEach { name -> listOf("lab", "stamps").forEach {
            context.getSharedPreferences("$it-$name", Context.MODE_PRIVATE).edit().clear().commit()
        } }
    }

    @Test fun theServersBalanceReplacesTheLabsAsSoonAsItAnswers() = runTest {
        server.give(ANNA, 4)
        val phone = Phone(ANNA, "anna")
        phone.billing.setPrintedBalance(9)
        assertEquals(9, phone.balance)
        phone.billing.refresh()
        assertEquals(PostcardEntitlements(printedBalance = 4, serverStamps = true), phone.billing.state.value)
        assertTrue(phone.billing.buyPrintedPack(PrintedPack.THREE) is PurchaseResult.Failed)
        val placed = phone.billing.placePrintOrder(PrintOrderRequest("o", "c", "", "", "", "", "")) as PrintOrderResult.Placed
        assertFalse("no print debit on the server, so none is claimed", placed.paidFromBalance)
        assertEquals(4, phone.balance)
        assertEquals(9, phone.lab.state.value.printedBalance)
        assertEquals(2, phone.billing.recordOwnCardSend("own").ownCardTrialRemaining)
    }

    @Test fun withoutTheRouteOrOfflineFromTheStartEverythingIsTheLab() = runTest {
        for ((mode, name) in listOf(FakeStampsServer.Mode.NO_ROUTE to "anna", FakeStampsServer.Mode.OFFLINE to "anna-2")) {
            server.mode = mode
            val phone = Phone(ANNA, name)
            phone.billing.refresh()
            assertTrue(phone.billing.buyPrintedPack(PrintedPack.THREE) is PurchaseResult.Granted)
            assertTrue(phone.billing.redeemPromo("beta") is PromoResult.Applied)
            assertEquals(if (mode == FakeStampsServer.Mode.OFFLINE) PromoResult.Offline else PromoResult.Unknown, phone.billing.redeemPromo("WINTER"))
            assertEquals(ReplyStampPut.PUT, phone.billing.putReplyStamp(CARD, "@me"))
            assertEquals(3, phone.balance)
            assertFalse(phone.real)
            assertTrue(phone.billing.findReplyStamp(CARD))
            assertEquals(ReceivedReplyStamp("@me", balanceBefore = 3), phone.billing.takeReplyStamp(CARD))
            assertEquals(4, phone.balance)
        }
    }

    @Test fun theLastKnownBalanceSurvivesAnOutageAndARestartAndBelongsToOneAccount() = runTest {
        server.give(ANNA, 2)
        val phone = Phone(ANNA, "anna")
        phone.billing.refresh()
        server.mode = FakeStampsServer.Mode.OFFLINE
        phone.billing.refresh()
        assertEquals(2, phone.balance)
        val again = phone.restarted()
        assertEquals(2, again.balance); assertTrue(again.real)
        again.account = null
        again.billing.refresh()
        assertFalse(again.real)
        server.mode = FakeStampsServer.Mode.UP
        again.account = BORIS
        again.billing.refresh()
        assertEquals(0, again.balance); assertTrue(again.real)
        server.mode = FakeStampsServer.Mode.NO_ROUTE
        again.billing.refresh()
        assertFalse(again.real)
    }

    @Test fun aRealCodeIsCreditedOnceAndEveryOtherAnswerIsItsOwn() = runTest {
        val phone = Phone(ANNA, "anna")
        val applied = phone.billing.redeemPromo(" winter ") as PromoResult.Applied
        assertEquals(3, applied.credited)
        assertEquals(3, applied.entitlements.printedBalance)
        repeat(25) { server.give(ANNA, 1) } // the repeated answer carries an old balance
        assertEquals(PromoResult.AlreadyUsed, phone.billing.redeemPromo("WINTER"))
        assertEquals(28, phone.balance)
        assertEquals(PromoResult.Unknown, phone.billing.redeemPromo("NOPE"))
        assertEquals(PromoResult.Unknown, phone.billing.redeemPromo("BETA"))
        assertEquals(PromoResult.Empty, phone.billing.redeemPromo("  "))
        server.limited = true
        assertEquals(PromoResult.RateLimited, phone.billing.redeemPromo("WINTER"))
        server.mode = FakeStampsServer.Mode.OFFLINE
        assertEquals(PromoResult.Offline, phone.billing.redeemPromo("WINTER"))
        assertEquals(28, phone.balance)
    }

    @Test fun aReplyStampGoesFromOnePersonToAnotherForRealAndOnce() = runTest {
        server.give(ANNA, 2); server.give(BORIS, 5)
        val anna = Phone(ANNA, "anna"); val boris = Phone(BORIS, "boris")
        anna.billing.refresh(); boris.billing.refresh()
        assertEquals(ReplyStampPut.PUT, anna.billing.putReplyStamp(CARD.uppercase(), "@anna"))
        assertEquals(ReplyStampPut.PUT, anna.billing.putReplyStamp(CARD, "@anna"))
        assertEquals("the web makes the same key", listOf("reply-stamp-$CARD"), server.keys)
        assertEquals(1, anna.balance)
        assertEquals(ReplyStamp(null, received = false), anna.billing.replyStamp(CARD))

        assertFalse("a surprise until it is opened", boris.billing.findReplyStamp(CARD))
        server.capsules.getValue(CARD).opened = true
        assertTrue(boris.billing.findReplyStamp(CARD))
        assertEquals(ReceivedReplyStamp(null, balanceBefore = 5), boris.billing.takeReplyStamp(CARD))
        assertEquals(6, boris.balance); assertEquals(6, server.stampsOf(BORIS))
        assertFalse(boris.billing.findReplyStamp(CARD))
        assertNull(boris.billing.takeReplyStamp(CARD))
        assertEquals(6, server.stampsOf(BORIS))

        assertFalse("taken, so it cannot come back", anna.billing.takeBackReplyStamp(CARD))
        assertEquals(true, anna.billing.replyStamp(CARD)?.received)
        assertEquals(1, server.stampsOf(ANNA))
    }

    @Test fun aPostcardClosedBeforeTheAnswerStillGivesItsStamp() = runTest {
        server.give(ANNA, 1)
        Phone(ANNA, "anna").billing.putReplyStamp(CARD, null)
        server.capsules.getValue(CARD).opened = true
        val boris = Phone(BORIS, "boris")
        val gate = CompletableDeferred<Unit>().also { server.searchGate = it }
        val screen = launch { boris.billing.findReplyStamp(CARD) }
        runCurrent()
        val taken = async { boris.billing.takeReplyStamp(CARD) }
        runCurrent()
        screen.cancelAndJoin() // the search goes with its screen
        gate.complete(Unit)
        assertEquals(ReceivedReplyStamp(null, balanceBefore = 0), taken.await())
        assertEquals(1, server.stampsOf(BORIS))
    }

    @Test fun undoBringsItBackOnceAndThePostcardTakesNoSecondOne() = runTest {
        server.give(ANNA, 1)
        val phone = Phone(ANNA, "anna")
        phone.billing.putReplyStamp(CARD, null)
        assertTrue(phone.billing.takeBackReplyStamp(CARD))
        assertEquals(1, phone.balance)
        assertFalse(phone.billing.takeBackReplyStamp(CARD))
        assertEquals(ReplyStampPut.NOT_ALLOWED, phone.billing.putReplyStamp(CARD, null))
        val other = Phone(ANNA, "anna-2")
        assertEquals("the server repeats \"pending\"; the ledger shows the refund", ReplyStampPut.NOT_ALLOWED, other.billing.putReplyStamp(CARD, null))
        assertEquals(1, other.balance); assertEquals(1, server.stampsOf(ANNA))
    }

    @Test fun aCancelledPostcardReturnsItAlsoFromAnotherPhone() = runTest {
        server.give(ANNA, 1)
        Phone(ANNA, "anna").billing.putReplyStamp(CARD, null)
        server.capsules.getValue(CARD).cancelled = true
        val other = Phone(ANNA, "anna-2")
        other.billing.refresh()
        assertTrue(other.billing.postcardCancelled(CARD))
        assertFalse(other.billing.postcardCancelled(CARD))
        assertEquals(1, other.balance); assertEquals(1, server.stampsOf(ANNA))
    }

    @Test fun aRefundAskedForOfflineComesAfterARestart() = runTest {
        server.give(ANNA, 1)
        val phone = Phone(ANNA, "anna")
        phone.billing.putReplyStamp(CARD, null)
        server.capsules.getValue(CARD).cancelled = true
        server.mode = FakeStampsServer.Mode.OFFLINE
        assertFalse(phone.billing.postcardCancelled(CARD))
        server.mode = FakeStampsServer.Mode.UP
        val again = phone.restarted()
        again.billing.refresh(); again.billing.refresh()
        assertEquals(1, again.balance); assertEquals(1, server.stampsOf(ANNA))
    }

    @Test fun cancellingAPostcardWithoutAStampMakesNone() = runTest {
        server.give(ANNA, 1)
        server.capsules.getValue(CARD).cancelled = true
        val phone = Phone(ANNA, "anna")
        phone.billing.refresh()
        assertFalse(phone.billing.postcardCancelled(CARD))
        assertEquals(0, server.voucherCount); assertEquals(1, server.stampsOf(ANNA))
    }

    @Test fun aLostAnswerIsAskedAgainWithoutASecondDebitOrCredit() = runTest {
        server.give(ANNA, 2)
        val anna = Phone(ANNA, "anna"); val boris = Phone(BORIS, "boris")
        anna.billing.refresh(); boris.billing.refresh()
        server.loseAnswer = true
        assertEquals(ReplyStampPut.FAILED, anna.billing.putReplyStamp(CARD, null))
        assertEquals(ReplyStampPut.PUT, anna.billing.putReplyStamp(CARD, null))
        assertEquals(1, server.stampsOf(ANNA))
        server.capsules.getValue(CARD).opened = true
        assertTrue(boris.billing.findReplyStamp(CARD))
        server.loseAnswer = true
        assertNull(boris.billing.takeReplyStamp(CARD))
        boris.billing.refresh()
        assertEquals(1, boris.balance); assertEquals(1, server.stampsOf(BORIS))
    }

    @Test fun nothingIsTakenFromAnEmptyBookletOrForAPostcardToOneself() = runTest {
        val phone = Phone(ANNA, "anna")
        assertEquals(ReplyStampPut.NO_STAMPS, phone.billing.putReplyStamp(CARD, null))
        server.give(ANNA, 1)
        assertEquals(ReplyStampPut.NOT_ALLOWED, phone.billing.putReplyStamp(TO_SELF, null))
        assertEquals(1, server.stampsOf(ANNA))
    }

    @Test fun theProviderUsesTheServerWhenGivenOne() {
        assertTrue(PostcardBillingProvider.forBuild(context, enabled = true, stamps = server.port { null }) is ServerPostcardBilling)
        assertNull(PostcardBillingProvider.forBuild(context, enabled = false, stamps = server.port { null }))
    }

    @Test fun theBookletOfRealStampsHasNoFreePacksAndRedeemsARealCode() {
        val phone = Phone(ANNA, "anna")
        composeRule.setContent { HoldTheme { PrintedCounterSheetContent(phone.billing, onClose = {}) } }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("counter_pack_3").assertDoesNotExist()
        composeRule.onNodeWithTag("counter_lab_note").assertDoesNotExist()
        composeRule.onNodeWithTag("counter_promo_field").performTextInput("WINTER")
        composeRule.onNodeWithTag("counter_promo_apply").performClick()
        composeRule.onNodeWithText("added to your booklet: +3").assertExists()
        composeRule.onNodeWithTag("counter_promo_field").performTextInput("WINTER")
        composeRule.runOnIdle { server.limited = true }
        composeRule.onNodeWithTag("counter_promo_apply").performClick()
        composeRule.onNodeWithText("too many tries. wait a little and try again").assertExists()
        composeRule.runOnIdle { server.mode = FakeStampsServer.Mode.OFFLINE }
        composeRule.onNodeWithTag("counter_promo_apply").performClick()
        composeRule.onNodeWithText("no connection to remanence. check your internet and try again").assertExists()
        composeRule.runOnIdle { assertEquals(3, phone.balance) }
    }

    @Test fun theDoneCardSaysWhenTheServerWasNotReachedAndWorksOnTheNextTap() {
        server.give(ANNA, 1)
        val phone = Phone(ANNA, "anna")
        runBlocking { phone.billing.refresh() }
        composeRule.setContent { HoldTheme { ReplyStampCard(phone.billing, CARD, from = null, recipient = "@boris", opensHere = true) } }
        composeRule.runOnIdle { server.mode = FakeStampsServer.Mode.OFFLINE }
        composeRule.onNodeWithTag("reply_stamp_card").performClick()
        composeRule.onNodeWithText("no connection to remanence. check your internet and try again", useUnmergedTree = true).assertExists()
        composeRule.runOnIdle { assertEquals(1, server.stampsOf(ANNA)); server.mode = FakeStampsServer.Mode.UP }
        composeRule.onNodeWithTag("reply_stamp_card").performClick()
        composeRule.onNodeWithText("the stamp is behind the postcard").assertIsDisplayed()
        composeRule.onNodeWithTag("reply_stamp_lab").assertDoesNotExist()
        composeRule.runOnIdle { assertEquals(0, server.stampsOf(ANNA)) }
        composeRule.onNodeWithTag("reply_stamp_undo").performClick()
        composeRule.onNodeWithTag("reply_stamp_card").assertDoesNotExist()
        composeRule.runOnIdle { assertEquals(1, server.stampsOf(ANNA)) }
    }

    @Test fun aRealStampIsNotOfferedForAPostcardToOneselfOrAPrintedOrder() {
        server.give(ANNA, 1)
        val phone = Phone(ANNA, "anna")
        runBlocking { phone.billing.refresh() }
        composeRule.setContent { HoldTheme { androidx.compose.foundation.layout.Column {
            ReplyStampCard(phone.billing, TO_SELF, from = null, recipient = null, opensHere = true)
            ReplyStampCard(phone.billing, id(7), from = null, recipient = "@boris")
        } } }
        composeRule.onNodeWithTag("reply_stamp_card").assertDoesNotExist()
    }
}
