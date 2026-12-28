package dev.hryshyn.remanence.billing

import android.content.SharedPreferences
import androidx.core.content.edit
import dev.hryshyn.remanence.core.data.network.StampBalance
import dev.hryshyn.remanence.core.data.network.StampLedgerEntry
import dev.hryshyn.remanence.core.data.network.StampMove
import dev.hryshyn.remanence.core.data.network.ReplyVoucherStatus
import dev.hryshyn.remanence.core.data.network.StampsPort
import dev.hryshyn.remanence.core.data.network.StampsRefusal
import dev.hryshyn.remanence.core.data.network.StampsResult
import dev.hryshyn.remanence.core.model.UserId
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** The same on every device of the sender, so any of them finds the voucher again. Web: `replyStampKey`. */
internal fun replyStampKey(capsuleId: String) = "reply-stamp-${capsuleId.lowercase()}"

/**
 * Real stamps from `/stamps/v1` over the free lab (web `ServerPostcardBilling`).
 * Once the server has answered an account, its balance is the only one shown and
 * lab stamps stay out of sight. While it never has (no such route yet, offline
 * from the start, signed out) this is exactly the lab. The trial, the full
 * version and print orders are the lab's in both cases: the server has no such ledgers.
 */
class ServerPostcardBilling(
    private val lab: LocalLabPostcardBilling,
    private val stamps: StampsPort,
    private val prefs: SharedPreferences,
) : PostcardBilling, PostcardBillingLabControls by lab {

    /**
     * What this device knows of a voucher. As its sender: WAITING behind the
     * postcard, RETURNING (its refund is owed to us and is retried), SETTLED for
     * good (taken by the finder, refunded, or refused: the server allows one
     * voucher per postcard, ever). As its finder: CLAIMING (taken here, the
     * credit is retried).
     */
    private enum class Voucher { WAITING, RETURNING, SETTLED, CLAIMING }
    private data class Held(val id: String, val voucherId: String, val state: Voucher)

    private var account: UserId? = null
    /** The server's last word for [account]; null until it has answered. */
    private var balance: Int? = null
    private val _state = MutableStateFlow(lab.state.value)
    override val state: StateFlow<PostcardEntitlements> = _state.asStateFlow()
    override val isLab: Boolean = true

    /** Moves with every stamp movement: a balance asked for before one is out of date after it. */
    private val revision = AtomicLong()
    private val refreshing = Mutex()
    /** Vouchers looked for behind postcards opened in this visit. */
    private val found = ConcurrentHashMap<String, CompletableDeferred<String?>>()

    init { adopt() }

    override suspend fun refresh() {
        // One at a time; a second caller gets its own, newer answer.
        refreshing.withLock {
            val owner = adopt() ?: return
            pull(owner)
            if (real(owner)) held(owner).forEach {
                if (it.state == Voucher.RETURNING) giveBack(owner, it) else if (it.state == Voucher.CLAIMING) claim(owner, it)
            }
        }
    }

    override suspend fun redeemPromo(code: String): PromoResult {
        val normalized = code.trim().uppercase()
        if (normalized.isEmpty()) return PromoResult.Empty
        val owner = adopt() ?: return onLab { lab.redeemPromo(code) }
        val before = pull(owner)
        if (!real(owner)) {
            // No ledger here, or it was never reached: only the lab's own codes can work.
            return if (before == StampsResult.Missing || normalized in LocalLabPostcardBilling.PROMO_CODES) onLab { lab.redeemPromo(code) }
            else PromoResult.Offline
        }
        val move = when (val result = moving { stamps.redeem(owner, normalized) }) {
            is StampsResult.Ok -> result.value
            StampsResult.RateLimited -> return PromoResult.RateLimited
            is StampsResult.Refused -> return PromoResult.Unknown
            StampsResult.Missing, StampsResult.Unreachable -> return PromoResult.Offline
        }
        // The server answers a repeated code with the first answer again, and its old balance. The ledger tells them apart.
        fun StampsResult<StampBalance>.redeemed(): Boolean? = entries()?.any { it.reason == "promo_redeem" && it.refId == normalized }
        val after = pull(owner)
        if (before.redeemed() == true || after.redeemed() == false) return PromoResult.AlreadyUsed
        if (after !is StampsResult.Ok) settle(owner, move.balance)
        return PromoResult.Applied(move.delta, state.value)
    }

    override suspend fun putReplyStamp(sendId: String, from: String?): ReplyStampPut {
        val id = sendId.lowercase()
        val owner = adopt()
        if (owner != null && !real(owner)) refresh()
        if (owner == null || !real(owner)) return onLab { lab.putReplyStamp(sendId, from) }
        held(owner, id)?.let { return if (it.state == Voucher.WAITING) ReplyStampPut.PUT else ReplyStampPut.NOT_ALLOWED }
        val attached = when (val result = moving { stamps.attach(owner, id, replyStampKey(id)) }) {
            is StampsResult.Ok -> result.value
            is StampsResult.Refused -> {
                if (result.reason == StampsRefusal.INSUFFICIENT_STAMPS) {
                    pull(owner)
                    return ReplyStampPut.NO_STAMPS
                }
                hold(owner, Held(id, "", Voucher.SETTLED))
                return ReplyStampPut.NOT_ALLOWED
            }
            else -> return ReplyStampPut.FAILED
        }
        // Written down before anything else can fail: the stamp is already taken.
        hold(owner, Held(id, attached.voucherId, Voucher.WAITING), attached.balance)
        // A repeated key gets the first answer again, even when that voucher was taken back since (on another device).
        val refunded = pull(owner).entries()?.any { it.reason == "reply_voucher_refund" && it.refId == attached.voucherId } == true
        if (!refunded) return ReplyStampPut.PUT
        hold(owner, Held(id, attached.voucherId, Voucher.SETTLED))
        return ReplyStampPut.NOT_ALLOWED
    }

    override suspend fun takeBackReplyStamp(sendId: String): Boolean {
        val owner = adopt()
        val held = owner?.let { held(it, sendId.lowercase()) }
            ?: return !real(owner) && onLab { lab.takeBackReplyStamp(sendId) }
        return held.state == Voucher.WAITING && giveBack(owner, held)
    }

    override suspend fun postcardCancelled(sendId: String): Boolean {
        val id = sendId.lowercase()
        val owner = adopt()
        val held = owner?.let { held(it, id) }
        if (owner != null && held != null) {
            if (held.state != Voucher.WAITING && held.state != Voucher.RETURNING) return false
            // Written down first: whatever happens to this process, the refund is asked for again.
            val owed = held.copy(state = Voucher.RETURNING)
            hold(owner, owed)
            return giveBack(owner, owed)
        }
        if (owner == null || !real(owner)) return onLab { lab.postcardCancelled(sendId) }
        // Perhaps put there from another device. The postcard is cancelled, so this key can only find a voucher, never make one.
        val before = state.value.printedBalance
        val voucher = (moving { stamps.attach(owner, id, replyStampKey(id)) } as? StampsResult.Ok)?.value ?: return false
        val owed = Held(id, voucher.voucherId, Voucher.RETURNING)
        hold(owner, owed)
        return giveBack(owner, owed) && state.value.printedBalance > before
    }

    override fun replyStamp(sendId: String): ReplyStamp? {
        val owner = adopt()
        owner?.let { held(it, sendId.lowercase()) }?.let { return ReplyStamp(null, received = it.state != Voucher.WAITING) }
        return if (real(owner)) null else lab.replyStamp(sendId)
    }

    override suspend fun findReplyStamp(capsuleId: String): Boolean {
        val id = capsuleId.lowercase()
        val owner = adopt()
        if (owner != null) {
            val looking = CompletableDeferred<String?>()
            found[id] = looking
            // Cancelled with its screen: whoever waits for it asks again.
            val voucherId = try { pendingVoucher(owner, id) } catch (gone: CancellationException) { looking.cancel(); throw gone }
            looking.complete(voucherId)
            if (voucherId != null) return held(owner, id)?.state != Voucher.CLAIMING
        }
        return !real(owner) && lab.findReplyStamp(capsuleId)
    }

    override suspend fun takeReplyStamp(capsuleId: String): ReceivedReplyStamp? {
        val id = capsuleId.lowercase()
        val owner = adopt()
        // Closed before the answer came: the stamp behind it still counts.
        val voucherId = if (owner == null) null else searched(owner, id)
        if (owner == null || voucherId == null) return if (real(owner)) null else onLab { lab.takeReplyStamp(capsuleId) }
        if (adopt() != owner || held(owner, id)?.state == Voucher.CLAIMING) return null
        val owed = Held(id, voucherId, Voucher.CLAIMING)
        hold(owner, owed)
        return claim(owner, owed)?.let { ReceivedReplyStamp(null, balanceBefore = it.balance - it.delta) }
    }

    /** Free lab stamps never mix with real ones. */
    override suspend fun buyPrintedPack(pack: PrintedPack): PurchaseResult =
        if (real(adopt())) PurchaseResult.Failed("no checkout for real stamps yet") else onLab { lab.buyPrintedPack(pack) }

    /** The ledger has no print debit yet, so a real stamp is never said to be spent. */
    override suspend fun placePrintOrder(order: PrintOrderRequest): PrintOrderResult =
        if (real(adopt())) PrintOrderResult.Placed(paidFromBalance = false, entitlements = state.value) else onLab { lab.placePrintOrder(order) }

    override suspend fun unlockFullVersion(): PurchaseResult = onLab { lab.unlockFullVersion() }
    override fun recordOwnCardSend(sendId: String): PostcardEntitlements { lab.recordOwnCardSend(sendId); publish(); return state.value }
    override fun setOwnCardTrial(remaining: Int) { lab.setOwnCardTrial(remaining); publish() }
    override fun setFullVersion(unlocked: Boolean) { lab.setFullVersion(unlocked); publish() }
    override fun setPrintedBalance(balance: Int) { lab.setPrintedBalance(balance); publish() }

    private inline fun <T> onLab(act: () -> T): T = act().also { publish() }

    /** What [findReplyStamp] found, or finds in a moment; asked anew when its screen took the question with it. */
    private suspend fun searched(owner: UserId, id: String): String? = try {
        found.remove(id)?.let { return it.await() }
        pendingVoucher(owner, id)
    } catch (_: CancellationException) {
        currentCoroutineContext().ensureActive()
        pendingVoucher(owner, id)
    }

    private suspend fun pendingVoucher(owner: UserId, id: String): String? =
        (stamps.forCapsule(owner, id) as? StampsResult.Ok)?.value?.takeIf { it.status == ReplyVoucherStatus.PENDING }?.voucherId

    /** Runs one stamp movement; balances asked for before it ended are not believed. */
    private suspend fun <T> moving(run: suspend () -> StampsResult<T>): StampsResult<T> {
        revision.incrementAndGet()
        return try { run() } finally { revision.incrementAndGet() }
    }

    private suspend fun pull(owner: UserId): StampsResult<StampBalance> {
        while (true) {
            val asked = revision.get()
            val result = stamps.balance(owner)
            if (adopt() != owner) return StampsResult.Unreachable
            if (result is StampsResult.Ok && asked != revision.get()) continue
            if (result is StampsResult.Ok) settle(owner, result.value.balance) else if (result == StampsResult.Missing) settle(owner, null)
            return result
        }
    }

    private fun StampsResult<StampBalance>.entries(): List<StampLedgerEntry>? = (this as? StampsResult.Ok)?.value?.recentEntries

    private suspend fun giveBack(owner: UserId, held: Held): Boolean =
        finish(owner, held, moving { stamps.cancel(owner, held.voucherId) }) != null

    private suspend fun claim(owner: UserId, held: Held): StampMove? =
        finish(owner, held, moving { stamps.claim(owner, held.voucherId) })

    /** A settled answer ends the voucher here; anything else leaves it to be asked again. */
    private suspend fun finish(owner: UserId, held: Held, result: StampsResult<StampMove>): StampMove? {
        if (result !is StampsResult.Ok && result !is StampsResult.Refused) return null
        val move = (result as? StampsResult.Ok)?.value
        hold(owner, held.copy(state = Voucher.SETTLED), move?.balance)
        // A repeated request is answered with the balance of the first one.
        pull(owner)
        return move
    }

    /** Follows the session: another account has its own balance and vouchers. */
    @Synchronized private fun adopt(): UserId? {
        val now = stamps.account()
        if (now != account) {
            account = now
            found.clear()
            balance = now?.let { prefs.getInt(balanceKey(it), -1) }?.takeIf { it >= 0 }
            publish()
        }
        return now
    }

    /** Whether [owner]'s stamps are the server's. */
    @Synchronized private fun real(owner: UserId?): Boolean = owner != null && owner == account && balance != null

    private fun balanceKey(owner: UserId) = "${owner.toRestString()}:balance"
    private fun voucherKey(owner: UserId, id: String) = "${owner.toRestString()}:voucher:$id"

    private fun held(owner: UserId, id: String): Held? = prefs.getString(voucherKey(owner, id), null)?.let { parse(id, it) }

    private fun held(owner: UserId): List<Held> {
        val prefix = voucherKey(owner, "")
        return prefs.all.filterKeys { it.startsWith(prefix) }.mapNotNull { (key, value) -> (value as? String)?.let { parse(key.removePrefix(prefix), it) } }
    }

    private fun parse(id: String, stored: String): Held? {
        val (state, voucherId) = stored.split('|').takeIf { it.size == 3 } ?: return null
        return Voucher.entries.find { it.name == state }?.let { Held(id, voucherId, it) }
    }

    @Synchronized private fun hold(owner: UserId, next: Held, balance: Int? = null) {
        prefs.edit {
            putString(voucherKey(owner, next.id), "${next.state}|${next.voucherId}|${System.currentTimeMillis()}")
            // Only old settled ones are forgotten; the rest is still owed to someone.
            val prefix = voucherKey(owner, "")
            prefs.all.filter { (key, value) -> key.startsWith(prefix) && (value as? String)?.startsWith(Voucher.SETTLED.name) == true }
                .entries.sortedByDescending { (it.value as String).substringAfterLast('|').toLongOrNull() ?: 0L }
                .drop(MAX_SETTLED).forEach { remove(it.key) }
        }
        if (balance != null) settle(owner, balance) else publish()
    }

    @Synchronized private fun settle(owner: UserId, next: Int?) {
        prefs.edit { if (next == null) remove(balanceKey(owner)) else putInt(balanceKey(owner), next) }
        if (owner == account) balance = next
        publish()
    }

    @Synchronized private fun publish() {
        val real = balance
        _state.value = if (real == null) lab.state.value else lab.state.value.copy(printedBalance = real, serverStamps = true)
    }

    companion object {
        const val PREFS_NAME = "server_stamps_v1"
        private const val MAX_SETTLED = 64
    }
}
