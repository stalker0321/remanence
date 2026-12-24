package dev.hryshyn.remanence.billing

import kotlinx.coroutines.flow.StateFlow

/**
 * What the account may do right now. Two parallel, independent ledgers:
 *  - the own-card trial ([ownCardTrialRemaining] of [OWN_CARD_TRIAL_SENDS]) or the unlocked full version;
 *  - the stamps ([printedBalance]): 1 stamp = 1 printed postcard, mailed.
 * Spending one never touches the other.
 */
data class PostcardEntitlements(
    val ownCardTrialRemaining: Int = OWN_CARD_TRIAL_SENDS,
    val fullVersion: Boolean = false,
    val printedBalance: Int = 0,
) {
    /** Whether the own-card path may attach to a paper card right now. */
    val canSendOwnCard: Boolean get() = fullVersion || ownCardTrialRemaining > 0

    companion object {
        const val OWN_CARD_TRIAL_SENDS = 3
    }
}

/** The packs on offer in the counter sheet. [priceLabel] is display-only until a store supplies real prices. */
enum class PrintedPack(val count: Int, val priceLabel: String) {
    ONE(1, "~$5"), THREE(3, "~$13"), FIVE(5, "~$20");
}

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
}

/** A stamp put behind a sent postcard for the reply; [received] for good once that postcard was opened here. */
data class ReplyStamp(val from: String?, val received: Boolean)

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
 * interface; today [LocalLabPostcardBilling] backs it in debug/beta builds
 * (everything free, fulfilled instantly, persisted locally).
 *
 * Swapping to production later means one new implementation, no UI change:
 *  - [buyPrintedPack] / [unlockFullVersion] -> Google Play Billing purchase
 *    flow, then server-side token verification which returns entitlements;
 *  - [redeemPromo] -> a backend redeem endpoint;
 *  - [placePrintOrder] -> the print-order API (balance spend or checkout);
 *  - [recordOwnCardSend] -> the server counting sends per capsule id;
 *  - [state] -> entitlements cached from the server.
 */
interface PostcardBilling {
    val state: StateFlow<PostcardEntitlements>

    /** True when nothing is charged (the local lab); the UI may show a quiet "test mode" note. */
    val isLab: Boolean

    suspend fun buyPrintedPack(pack: PrintedPack): PurchaseResult

    suspend fun redeemPromo(code: String): PromoResult

    suspend fun unlockFullVersion(): PurchaseResult

    /**
     * One own-card send succeeded. Idempotent per [sendId] (the capsule id), so
     * recomposition or a process restart never counts the same send twice.
     * Returns the state after.
     */
    fun recordOwnCardSend(sendId: String): PostcardEntitlements

    /** Spends 1 printed postcard when the balance has one; otherwise checks out (free in the lab). Never touches the trial. */
    suspend fun placePrintOrder(order: PrintOrderRequest): PrintOrderResult

    /**
     * Takes one stamp and puts it behind the sent postcard [sendId] (its
     * capsule id, or the order id). One per postcard: a second call changes
     * nothing. False when there is no stamp to take. Local to this device
     * until the server carries reply stamps; nothing about it is in the sealed
     * postcard.
     */
    fun attachReplyStamp(sendId: String, from: String?): Boolean

    /** Takes a stamp that still waits back into the balance; false when there is none to take. */
    fun detachReplyStamp(sendId: String): Boolean

    fun replyStamp(sendId: String): ReplyStamp?

    /** The postcard was opened: credits its waiting stamp exactly once, else null. */
    fun receiveReplyStamp(sendId: String): ReceivedReplyStamp?
}

/** QA-only controls for on-device testing. Only lab implementations offer it. */
interface PostcardBillingLabControls {
    fun setOwnCardTrial(remaining: Int)
    fun setFullVersion(unlocked: Boolean)
    fun setPrintedBalance(balance: Int)
    fun resetPromoCodes()
}
