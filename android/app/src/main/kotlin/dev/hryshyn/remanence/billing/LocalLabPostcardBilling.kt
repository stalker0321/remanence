package dev.hryshyn.remanence.billing

import android.content.Context
import android.content.SharedPreferences
import dev.hryshyn.remanence.core.data.network.StampsPort
import dev.hryshyn.remanence.ui.create.ordered.OrderedPostcardsFeature
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Debug/beta lab: every paid action is free and fulfilled instantly, persisted
 * in a private SharedPreferences file so the founder can walk every state on a
 * phone. No payment SDK, no network.
 */
class LocalLabPostcardBilling(private val prefs: SharedPreferences) : PostcardBilling, PostcardBillingLabControls {

    private val _state = MutableStateFlow(read())
    override val state: StateFlow<PostcardEntitlements> = _state.asStateFlow()
    override val isLab: Boolean = true

    override suspend fun refresh() = Unit

    override suspend fun buyPrintedPack(pack: PrintedPack): PurchaseResult = synchronized(this) {
        PurchaseResult.Granted(write { it.copy(printedBalance = it.printedBalance + pack.count) })
    }

    override suspend fun redeemPromo(code: String): PromoResult = synchronized(this) {
        val normalized = code.trim().uppercase()
        when {
            normalized.isEmpty() -> PromoResult.Empty
            normalized !in PROMO_CODES -> PromoResult.Unknown
            normalized in usedCodes() -> PromoResult.AlreadyUsed
            else -> {
                prefs.edit().putStringSet(KEY_USED_CODES, usedCodes() + normalized).apply()
                PromoResult.Applied(1, write { it.copy(printedBalance = it.printedBalance + 1) })
            }
        }
    }

    override suspend fun placePrintOrder(order: PrintOrderRequest): PrintOrderResult = synchronized(this) {
        val fromBalance = _state.value.printedBalance >= 1
        val after = if (fromBalance) write { it.copy(printedBalance = it.printedBalance - 1) } else _state.value
        PrintOrderResult.Placed(paidFromBalance = fromBalance, entitlements = after)
    }

    override suspend fun putReplyStamp(sendId: String, from: String?): ReplyStampPut =
        if (attachReplyStamp(sendId, from)) ReplyStampPut.PUT else ReplyStampPut.NO_STAMPS
    override suspend fun takeBackReplyStamp(sendId: String): Boolean = detachReplyStamp(sendId)
    override suspend fun postcardCancelled(sendId: String): Boolean = detachReplyStamp(sendId)
    override suspend fun findReplyStamp(capsuleId: String): Boolean = replyStamp(capsuleId)?.received == false
    override suspend fun takeReplyStamp(capsuleId: String): ReceivedReplyStamp? = receiveReplyStamp(capsuleId)

    fun attachReplyStamp(sendId: String, from: String?): Boolean = synchronized(this) {
        if (replyStamp(sendId) != null) return true
        if (_state.value.printedBalance < 1) return false
        write({ putString(replyKey(sendId), WAITING + from.orEmpty()) }) { it.copy(printedBalance = it.printedBalance - 1) }
        true
    }

    fun detachReplyStamp(sendId: String): Boolean = synchronized(this) {
        if (replyStamp(sendId)?.received != false) return false
        write({ remove(replyKey(sendId)) }) { it.copy(printedBalance = it.printedBalance + 1) }
        true
    }

    override fun replyStamp(sendId: String): ReplyStamp? = prefs.getString(replyKey(sendId), null)?.let { stored ->
        ReplyStamp(from = stored.drop(1).ifEmpty { null }, received = stored.startsWith(RECEIVED))
    }

    fun receiveReplyStamp(sendId: String): ReceivedReplyStamp? = synchronized(this) {
        val stamp = replyStamp(sendId)?.takeUnless { it.received } ?: return null
        val before = _state.value.printedBalance
        // The credit and the "received" mark are one edit: neither can happen without the other.
        write({ putString(replyKey(sendId), RECEIVED + stamp.from.orEmpty()) }) { it.copy(printedBalance = before + 1) }
        ReceivedReplyStamp(stamp.from, before)
    }

    private fun replyKey(sendId: String) = KEY_REPLY_PREFIX + sendId.lowercase()

    override fun setPrintedBalance(balance: Int) {
        synchronized(this) { write { it.copy(printedBalance = balance.coerceAtLeast(0)) } }
    }

    override fun resetPromoCodes() {
        synchronized(this) { prefs.edit().remove(KEY_USED_CODES).apply() }
    }

    private fun usedCodes(): Set<String> = prefs.getStringSet(KEY_USED_CODES, emptySet()).orEmpty()

    private fun read() = PostcardEntitlements(printedBalance = prefs.getInt(KEY_BALANCE, 0))

    private inline fun write(
        also: SharedPreferences.Editor.() -> Unit = {},
        change: (PostcardEntitlements) -> PostcardEntitlements,
    ): PostcardEntitlements {
        val next = change(_state.value)
        prefs.edit().apply(also).putInt(KEY_BALANCE, next.printedBalance).apply()
        _state.value = next
        return next
    }

    companion object {
        /** Test codes that credit +1 printed postcard, once each per install. */
        val PROMO_CODES = setOf("REMANENCE", "BETA")
        const val PREFS_NAME = "postcard_billing_lab_v1"
        private const val KEY_BALANCE = "printed_balance"
        private const val KEY_USED_CODES = "used_promo_codes"
        private const val KEY_REPLY_PREFIX = "reply_stamp:"
        private const val WAITING = "w"
        private const val RECEIVED = "r"

        fun create(context: Context) =
            LocalLabPostcardBilling(context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE))
    }
}

/**
 * The single place that picks the billing implementation for this build.
 * Release builds get null: no stamps and no ordered path.
 * When a real checkout lands, return the real implementation here.
 */
object PostcardBillingProvider {
    fun forBuild(context: Context, enabled: Boolean = OrderedPostcardsFeature.enabled, stamps: StampsPort? = null): PostcardBilling? {
        if (!enabled) return null
        val lab = LocalLabPostcardBilling.create(context)
        return if (stamps == null) lab else ServerPostcardBilling(lab, stamps,
            context.applicationContext.getSharedPreferences(ServerPostcardBilling.PREFS_NAME, Context.MODE_PRIVATE))
    }
}
