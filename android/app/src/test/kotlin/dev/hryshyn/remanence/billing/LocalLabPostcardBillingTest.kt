package dev.hryshyn.remanence.billing

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class LocalLabPostcardBillingTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private lateinit var billing: LocalLabPostcardBilling

    @Before fun setUp() {
        context.getSharedPreferences(LocalLabPostcardBilling.PREFS_NAME, Context.MODE_PRIVATE).edit().clear().commit()
        billing = LocalLabPostcardBilling.create(context)
    }

    @Test fun startsWithThreeTrialSendsNoFullVersionAndZeroBalance() {
        val s = billing.state.value
        assertEquals(3, s.ownCardTrialRemaining)
        assertFalse(s.fullVersion)
        assertEquals(0, s.printedBalance)
        assertTrue(s.canSendOwnCard)
        assertTrue(billing.isLab)
    }

    @Test fun ownCardSendDecrementsOncePerSendIdAndStopsAtZero() {
        assertEquals(2, billing.recordOwnCardSend("a").ownCardTrialRemaining)
        assertEquals(2, billing.recordOwnCardSend("a").ownCardTrialRemaining) // same capsule, counted once
        assertEquals(1, billing.recordOwnCardSend("b").ownCardTrialRemaining)
        assertEquals(0, billing.recordOwnCardSend("c").ownCardTrialRemaining)
        assertEquals(0, billing.recordOwnCardSend("d").ownCardTrialRemaining)
        assertFalse(billing.state.value.canSendOwnCard)
    }

    @Test fun unlockingFullVersionAllowsUnlimitedOwnCardsWithoutSpendingTrial() = runTest {
        billing.setOwnCardTrial(0)
        assertTrue(billing.unlockFullVersion() is PurchaseResult.Granted)
        assertTrue(billing.state.value.canSendOwnCard)
        billing.recordOwnCardSend("x"); billing.recordOwnCardSend("y")
        assertEquals(0, billing.state.value.ownCardTrialRemaining)
        assertTrue(billing.state.value.fullVersion)
    }

    @Test fun packsAddOneThreeAndFiveToTheBalance() = runTest {
        billing.buyPrintedPack(PrintedPack.ONE)
        assertEquals(1, billing.state.value.printedBalance)
        billing.buyPrintedPack(PrintedPack.THREE)
        assertEquals(4, billing.state.value.printedBalance)
        val r = billing.buyPrintedPack(PrintedPack.FIVE) as PurchaseResult.Granted
        assertEquals(9, r.entitlements.printedBalance)
        assertEquals(3, r.entitlements.ownCardTrialRemaining) // trial untouched
    }

    @Test fun promoCodesCreditOnceEachAndRejectUnknownOrEmpty() = runTest {
        val first = billing.redeemPromo(" remanence ")
        assertTrue(first is PromoResult.Applied)
        assertEquals(1, billing.state.value.printedBalance)
        assertEquals(PromoResult.AlreadyUsed, billing.redeemPromo("REMANENCE"))
        assertEquals(1, billing.state.value.printedBalance)
        assertTrue(billing.redeemPromo("BETA") is PromoResult.Applied)
        assertEquals(2, billing.state.value.printedBalance)
        assertEquals(PromoResult.Unknown, billing.redeemPromo("NOPE"))
        assertEquals(PromoResult.Empty, billing.redeemPromo("   "))
        assertEquals(2, billing.state.value.printedBalance)
        billing.resetPromoCodes()
        assertTrue(billing.redeemPromo("beta") is PromoResult.Applied)
    }

    @Test fun printOrderSpendsBalanceButNeverTheTrial() = runTest {
        billing.buyPrintedPack(PrintedPack.ONE)
        billing.recordOwnCardSend("own-1")
        val placed = billing.placePrintOrder(order()) as PrintOrderResult.Placed
        assertTrue(placed.paidFromBalance)
        assertEquals(0, placed.entitlements.printedBalance)
        assertEquals(2, billing.state.value.ownCardTrialRemaining)
    }

    @Test fun printOrderWithZeroBalanceIsAFreeLabCheckoutEvenWithTrialExhausted() = runTest {
        billing.setOwnCardTrial(0)
        val placed = billing.placePrintOrder(order()) as PrintOrderResult.Placed
        assertFalse(placed.paidFromBalance)
        assertEquals(0, billing.state.value.printedBalance)
        assertEquals(0, billing.state.value.ownCardTrialRemaining)
    }

    @Test fun stateSurvivesANewInstance() = runTest {
        billing.buyPrintedPack(PrintedPack.THREE)
        billing.recordOwnCardSend("s")
        billing.redeemPromo("BETA")
        val again = LocalLabPostcardBilling.create(context)
        assertEquals(4, again.state.value.printedBalance)
        assertEquals(2, again.state.value.ownCardTrialRemaining)
        assertEquals(PromoResult.AlreadyUsed, again.redeemPromo("BETA"))
        assertEquals(2, again.recordOwnCardSend("s").ownCardTrialRemaining)
    }

    @Test fun labControlsJumpToAnyState() {
        billing.setOwnCardTrial(0); assertEquals(0, billing.state.value.ownCardTrialRemaining)
        billing.setOwnCardTrial(9); assertEquals(3, billing.state.value.ownCardTrialRemaining)
        billing.setFullVersion(true); assertTrue(billing.state.value.fullVersion)
        billing.setFullVersion(false); assertFalse(billing.state.value.fullVersion)
        billing.setPrintedBalance(4); assertEquals(4, billing.state.value.printedBalance)
        billing.setPrintedBalance(0); assertEquals(0, billing.state.value.printedBalance)
    }

    @Test fun providerGivesLabOnlyWhenTheFeatureIsOn() {
        assertNotNull(PostcardBillingProvider.forBuild(context, enabled = true))
        assertNull(PostcardBillingProvider.forBuild(context, enabled = false))
        assertTrue(PostcardBillingProvider.forBuild(context) is LocalLabPostcardBilling) // unit tests run debug
    }

    @Test fun aReplyStampLeavesTheBookletOnceAndComesBackOnce() {
        assertFalse(billing.attachReplyStamp("Capsule-1", "@anya"))
        assertNull(billing.replyStamp("Capsule-1"))
        billing.setPrintedBalance(2)
        assertTrue(billing.attachReplyStamp("Capsule-1", "@anya"))
        billing.attachReplyStamp("capsule-1", "@other") // the same postcard, however its id is written
        assertEquals(1, billing.state.value.printedBalance)
        assertEquals(ReplyStamp("@anya", received = false), billing.replyStamp("CAPSULE-1"))
        billing.detachReplyStamp("capsule-1"); billing.detachReplyStamp("capsule-1")
        assertEquals(2, billing.state.value.printedBalance)
        assertNull(billing.receiveReplyStamp("capsule-1"))
    }

    @Test fun aReceivedReplyStampIsCreditedOnceAcrossRestartsAndCannotBeTakenOutAgain() {
        billing.setPrintedBalance(3)
        billing.attachReplyStamp("capsule-1", null)
        val again = LocalLabPostcardBilling.create(context)
        assertEquals(ReceivedReplyStamp(null, balanceBefore = 2), again.receiveReplyStamp("capsule-1"))
        assertEquals(3, again.state.value.printedBalance)
        assertNull(again.receiveReplyStamp("capsule-1"))
        val third = LocalLabPostcardBilling.create(context)
        assertNull(third.receiveReplyStamp("CAPSULE-1"))
        third.detachReplyStamp("capsule-1")
        third.attachReplyStamp("capsule-1", null)
        assertEquals(3, third.state.value.printedBalance)
        assertEquals(true, third.replyStamp("capsule-1")?.received)
    }

    private fun order() = PrintOrderRequest("o1", "ready-1", "A", "B 1", "Kyiv", "01001", "UA")
}
