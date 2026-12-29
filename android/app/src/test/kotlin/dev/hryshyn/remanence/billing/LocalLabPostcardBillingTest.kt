package dev.hryshyn.remanence.billing

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.Locale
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

    @Test fun startsWithNoStamps() {
        assertEquals(PostcardEntitlements(printedBalance = 0), billing.state.value)
        assertTrue(billing.isLab)
    }

    @Test fun packsAddOneThreeFiveAndTenToTheBalance() = runTest {
        val after = PrintedPack.entries.map { (billing.buyPrintedPack(it) as PurchaseResult.Granted).entitlements.printedBalance }
        assertEquals(listOf(1, 4, 9, 19), after)
    }

    /** The same packs and money as the site's `PRINTED_PACKS` and `priceText`. */
    @Test fun packsCostTheSameAsOnTheSiteInTheReadersOwnNotation() {
        assertEquals(listOf(1 to 449, 3 to 1199, 5 to 1899, 10 to 3499), PrintedPack.entries.map { it.count to it.cents })
        assertEquals(listOf("€4.49", "€11.99", "€18.99", "€34.99"), PrintedPack.entries.map { it.price(Locale.ENGLISH) })
        assertEquals(listOf("€4.49", "€4.00", "€3.80", "€3.50"), PrintedPack.entries.map { it.pricePerStamp(Locale.ENGLISH) })
        for (language in listOf("de", "ru", "uk", "fr", "pt", "hu", "ro")) {
            assertEquals(language, "4,49 €", PrintedPack.ONE.price(Locale.forLanguageTag(language)).replace(Regex("[\\u00a0\\u202f]"), " "))
        }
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

    @Test fun aPrintOrderSpendsAStampOrChecksOutFreeInTheLab() = runTest {
        billing.buyPrintedPack(PrintedPack.ONE)
        val paid = billing.placePrintOrder(order()) as PrintOrderResult.Placed
        assertTrue(paid.paidFromBalance)
        assertEquals(0, paid.entitlements.printedBalance)
        assertFalse((billing.placePrintOrder(order()) as PrintOrderResult.Placed).paidFromBalance)
        assertEquals(0, billing.state.value.printedBalance)
    }

    @Test fun stateSurvivesANewInstance() = runTest {
        billing.buyPrintedPack(PrintedPack.THREE)
        billing.redeemPromo("BETA")
        val again = LocalLabPostcardBilling.create(context)
        assertEquals(4, again.state.value.printedBalance)
        assertEquals(PromoResult.AlreadyUsed, again.redeemPromo("BETA"))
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
