package dev.hryshyn.remanence.billing

import java.text.DecimalFormat
import java.text.NumberFormat
import java.util.Currency
import java.util.Locale
import kotlinx.coroutines.flow.StateFlow

/**
 * What the account holds right now: its stamps. 1 stamp = 1 printed postcard,
 * mailed. A remanence on your own paper postcard is free, needs no stamp and is
 * never counted here.
 */
data class PostcardEntitlements(
    val printedBalance: Int = 0,
    /** [printedBalance] is the server's ledger: no lab stamps are in it, and packs and print orders do not move it yet. */
    val serverStamps: Boolean = false,
)

/** The packs on offer in the counter sheet, in euro cents. The only place in the app that knows a price (web `PRINTED_PACKS`). */
enum class PrintedPack(val count: Int, val cents: Int) {
    ONE(1, 449), THREE(3, 1199), FIVE(5, 1899), TEN(10, 3499);

    fun price(locale: Locale): String = euro(cents / 100.0, locale)

    fun pricePerStamp(locale: Locale): String = euro(cents / 100.0 / count, locale)
}

/** Euro the way the reader's language writes it: "€4.49", "4,49 €". Our Portuguese is European; bare `pt` writes money the Brazilian way. Always the sign: some languages would say "EUR". */
private fun euro(amount: Double, locale: Locale): String =
    NumberFormat.getCurrencyInstance(if (locale.language == "pt" && locale.country.isEmpty()) Locale.forLanguageTag("pt-PT") else locale)
        .apply { currency = Currency.getInstance("EUR"); minimumFractionDigits = 2; maximumFractionDigits = 2 }
        .also { format -> (format as? DecimalFormat)?.let { it.decimalFormatSymbols = it.decimalFormatSymbols.apply { currencySymbol = "€" } } }
        .format(amount)

sealed interface PurchaseResult {
    /** Fulfilled; [entitlements] is the state after. */
    data class Granted(val entitlements: PostcardEntitlements) : PurchaseResult
    data object Cancelled : PurchaseResult
    data class Failed(val reason: String) : PurchaseResult
}

sealed interface PromoResult {
    data class Applied(val credited: Int, val entitlements: PostcardEntitlements) : PromoResult
    data object AlreadyUsed : PromoResult
    data object Unknown : PromoResult
    data object Empty : PromoResult
    data object RateLimited : PromoResult
    data object Offline : PromoResult
}

/** A stamp put behind a sent postcard for the reply; [received] once it is taken, for good: no other can follow it. */
data class ReplyStamp(val from: String?, val received: Boolean)

/** NOT_ALLOWED: this postcard can carry no (other) stamp. FAILED: no answer, asking again is safe. */
enum class ReplyStampPut { PUT, NO_STAMPS, NOT_ALLOWED, FAILED }

/** One reply stamp credited just now; [balanceBefore] lets the reveal count N -> N+1. */
data class ReceivedReplyStamp(val from: String?, val balanceBefore: Int)

/** Everything the print service needs; the cover is referenced, never uploaded here. */
data class PrintOrderRequest(
    val orderId: String,
    val coverId: String,
    val recipientName: String,
    val street: String,
    val city: String,
    val postalCode: String,
    val country: String,
)

sealed interface PrintOrderResult {
    /**
     * Accepted. [paidFromBalance] is true when one printed postcard was taken
     * from the balance; false for a direct checkout (free in the lab).
     */
    data class Placed(val paidFromBalance: Boolean, val entitlements: PostcardEntitlements) : PrintOrderResult
    data class Failed(val reason: String) : PrintOrderResult
}

/**
 * The one seam between the postcard UI and money. The UI only talks to this
 * interface. In debug/beta builds [ServerPostcardBilling] keeps the real stamps
 * (balance, promo codes, reply stamps) over [LocalLabPostcardBilling], which is
 * everything else and the whole of it where there is no server ledger.
 *
 * Still to come, with no UI change:
 *  - [buyPrintedPack] -> a checkout, then server-side token verification which returns entitlements;
 *  - [placePrintOrder] -> the print-order API (balance spend or checkout).
 */
interface PostcardBilling {
    val state: StateFlow<PostcardEntitlements>

    /** True when nothing is charged (the local lab); the UI may show a quiet "test mode" note. */
    val isLab: Boolean

    /** Asks the server for the balance and finishes what an earlier failure left owed. Never fails. */
    suspend fun refresh()

    suspend fun buyPrintedPack(pack: PrintedPack): PurchaseResult

    suspend fun redeemPromo(code: String): PromoResult

    /** Spends 1 printed postcard when the balance has one; otherwise checks out (free in the lab). */
    suspend fun placePrintOrder(order: PrintOrderRequest): PrintOrderResult

    /**
     * Takes one stamp and puts it behind the sent postcard [sendId] (its
     * capsule id, or the order id). One per postcard: a second call changes
     * nothing. Nothing about it is in the sealed postcard.
     */
    suspend fun putReplyStamp(sendId: String, from: String?): ReplyStampPut

    /** Takes a stamp that still waits back into the balance; false when it did not come back (now). */
    suspend fun takeBackReplyStamp(sendId: String): Boolean

    /** The postcard was cancelled: its stamp comes back, later if not now. True when it is back already. */
    suspend fun postcardCancelled(sendId: String): Boolean

    fun replyStamp(sendId: String): ReplyStamp?

    /** Whether a stamp waits behind this opened postcard. */
    suspend fun findReplyStamp(capsuleId: String): Boolean

    /** The opened postcard was closed: credits its waiting stamp exactly once, else null. */
    suspend fun takeReplyStamp(capsuleId: String): ReceivedReplyStamp?
}

/** QA-only controls for on-device testing. Only lab implementations offer it. */
interface PostcardBillingLabControls {
    fun setPrintedBalance(balance: Int)
    fun resetPromoCodes()
}
