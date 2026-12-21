package dev.hryshyn.remanence.billing

import android.content.Context
import android.content.SharedPreferences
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

    override suspend fun unlockFullVersion(): PurchaseResult = synchronized(this) {
        PurchaseResult.Granted(write { it.copy(fullVersion = true) })
    }

    override fun recordOwnCardSend(sendId: String): PostcardEntitlements = synchronized(this) {
        val counted = prefs.getStringSet(KEY_COUNTED_SENDS, emptySet()).orEmpty()
        if (sendId in counted) return _state.value
        prefs.edit().putStringSet(KEY_COUNTED_SENDS, (counted + sendId).toList().takeLast(MAX_REMEMBERED_SENDS).toSet()).apply()
        val current = _state.value
        if (current.fullVersion) return current
        write { it.copy(ownCardTrialRemaining = (it.ownCardTrialRemaining - 1).coerceAtLeast(0)) }
    }

    override suspend fun placePrintOrder(order: PrintOrderRequest): PrintOrderResult = synchronized(this) {
        val fromBalance = _state.value.printedBalance >= 1
        val after = if (fromBalance) write { it.copy(printedBalance = it.printedBalance - 1) } else _state.value
        PrintOrderResult.Placed(paidFromBalance = fromBalance, entitlements = after)
    }

    override fun setOwnCardTrial(remaining: Int) {
        synchronized(this) { write { it.copy(ownCardTrialRemaining = remaining.coerceIn(0, PostcardEntitlements.OWN_CARD_TRIAL_SENDS)) } }
    }

    override fun setFullVersion(unlocked: Boolean) {
        synchronized(this) { write { it.copy(fullVersion = unlocked) } }
    }

    override fun setPrintedBalance(balance: Int) {
        synchronized(this) { write { it.copy(printedBalance = balance.coerceAtLeast(0)) } }
    }

    override fun resetPromoCodes() {
        synchronized(this) { prefs.edit().remove(KEY_USED_CODES).apply() }
    }

    private fun usedCodes(): Set<String> = prefs.getStringSet(KEY_USED_CODES, emptySet()).orEmpty()

    private fun read() = PostcardEntitlements(
        ownCardTrialRemaining = prefs.getInt(KEY_TRIAL, PostcardEntitlements.OWN_CARD_TRIAL_SENDS),
        fullVersion = prefs.getBoolean(KEY_FULL, false),
        printedBalance = prefs.getInt(KEY_BALANCE, 0),
    )

    private inline fun write(change: (PostcardEntitlements) -> PostcardEntitlements): PostcardEntitlements {
        val next = change(_state.value)
        prefs.edit().putInt(KEY_TRIAL, next.ownCardTrialRemaining).putBoolean(KEY_FULL, next.fullVersion)
            .putInt(KEY_BALANCE, next.printedBalance).apply()
        _state.value = next
        return next
    }

    companion object {
        /** Test codes that credit +1 printed postcard, once each per install. */
        val PROMO_CODES = setOf("REMANENCE", "BETA")
        const val PREFS_NAME = "postcard_billing_lab_v1"
        private const val KEY_TRIAL = "own_card_trial_remaining"
        private const val KEY_FULL = "full_version"
        private const val KEY_BALANCE = "printed_balance"
        private const val KEY_USED_CODES = "used_promo_codes"
        private const val KEY_COUNTED_SENDS = "counted_send_ids"
        private const val MAX_REMEMBERED_SENDS = 64

        fun create(context: Context) =
            LocalLabPostcardBilling(context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE))
    }
}

/**
 * The single place that picks the billing implementation for this build.
 * Release builds get null: no trial, no counter, no ordered path (unchanged app).
 * When Play Billing lands, return the real implementation here.
 */
object PostcardBillingProvider {
    fun forBuild(context: Context, enabled: Boolean = OrderedPostcardsFeature.enabled): PostcardBilling? =
        if (enabled) LocalLabPostcardBilling.create(context) else null
}
