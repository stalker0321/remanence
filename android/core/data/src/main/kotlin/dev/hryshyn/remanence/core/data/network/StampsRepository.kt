package dev.hryshyn.remanence.core.data.network

import dev.hryshyn.remanence.core.model.UserId
import java.io.IOException
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.ResponseBody
import okio.Buffer

data class StampLedgerEntry(val delta: Int, val reason: String, val refId: String)
data class StampBalance(val balance: Int, val recentEntries: List<StampLedgerEntry>)
/** One movement; [balance] is the one right after it, also when the answer is a repeated one. */
data class StampMove(val balance: Int, val delta: Int)
data class AttachedReplyVoucher(val voucherId: String, val balance: Int)
enum class ReplyVoucherStatus { PENDING, CLAIMED, CANCELLED, EXPIRED }
data class ReplyVoucher(val voucherId: String, val status: ReplyVoucherStatus)

/** The refusals the ledger itself gives; any other answer says nothing about stamps. */
enum class StampsRefusal {
    INSUFFICIENT_STAMPS, PROMO_CODE_INVALID, REPLY_VOUCHER_NOT_FOUND, REPLY_VOUCHER_SELF_SEND, REPLY_VOUCHER_EXISTS,
    REPLY_VOUCHER_NOT_PENDING, CAPSULE_NOT_FOUND, CAPSULE_STATE_INVALID, IDEMPOTENCY_CONFLICT, VALIDATION_FAILED,
}

sealed interface StampsResult<out T> {
    data class Ok<T>(val value: T) : StampsResult<T>
    /** The server answered and said no. */
    data class Refused(val reason: StampsRefusal) : StampsResult<Nothing>
    data object RateLimited : StampsResult<Nothing>
    /** This server has no stamps ledger yet. */
    data object Missing : StampsResult<Nothing>
    /** No usable answer: it may or may not have happened. */
    data object Unreachable : StampsResult<Nothing>
}

/** The real stamps ledger (`/stamps/v1`, server/src/remanence/api/stamps.py). Web: `stampsApi.ts`. */
interface StampsPort {
    /** Whose stamps these are; null when signed out. */
    fun account(): UserId?
    suspend fun balance(owner: UserId): StampsResult<StampBalance>
    suspend fun redeem(owner: UserId, code: String): StampsResult<StampMove>
    suspend fun attach(owner: UserId, capsuleId: String, idempotencyKey: String): StampsResult<AttachedReplyVoucher>
    suspend fun cancel(owner: UserId, voucherId: String): StampsResult<StampMove>
    /** The finder's view; null until the postcard is opened, and when nothing is behind it. */
    suspend fun forCapsule(owner: UserId, capsuleId: String): StampsResult<ReplyVoucher?>
    suspend fun claim(owner: UserId, voucherId: String): StampsResult<StampMove>
}

class StampsRepository internal constructor(
    private val client: OkHttpClient,
    private val baseUrl: ApiBaseUrl,
    private val leases: SessionRequestLeaseProvider,
) : StampsPort {
    private val json = Json { ignoreUnknownKeys = true }

    override fun account(): UserId? = leases.capture()?.takeIf(leases::isLive)?.ownerUserId

    override suspend fun balance(owner: UserId) = call(owner, "balance") { raw ->
        val dto = json.decodeFromString<BalanceDto>(raw)
        StampBalance(count(dto.balance), dto.recentEntries.map { StampLedgerEntry(it.delta, it.reason, it.refId) })
    }

    override suspend fun redeem(owner: UserId, code: String) =
        call(owner, "promo/redeem", body(json.encodeToString(RedeemDto(code)))) { raw ->
            json.decodeFromString<CreditDto>(raw).let { StampMove(count(it.balance), count(it.stampsAdded)) }
        }

    override suspend fun attach(owner: UserId, capsuleId: String, idempotencyKey: String) =
        call(owner, "reply-vouchers", body(json.encodeToString(AttachDto(capsuleId, idempotencyKey)))) { raw ->
            json.decodeFromString<AttachedDto>(raw).let { AttachedReplyVoucher(uuid(it.voucherId), count(it.balance)) }
        }

    override suspend fun cancel(owner: UserId, voucherId: String) =
        call(owner, "reply-vouchers/${uuid(voucherId)}/cancel", body(null)) { raw ->
            json.decodeFromString<RefundDto>(raw).let { StampMove(count(it.balance), count(it.stampsRefunded)) }
        }

    override suspend fun forCapsule(owner: UserId, capsuleId: String): StampsResult<ReplyVoucher?> {
        if (!UUID.matches(capsuleId)) return StampsResult.Refused(StampsRefusal.CAPSULE_NOT_FOUND)
        return call(owner, "reply-vouchers/for-capsule/$capsuleId", empty = { null }) { raw ->
            val dto = json.decodeFromString<VoucherDto>(raw)
            ReplyVoucher(uuid(dto.voucherId), requireNotNull(ReplyVoucherStatus.entries.find { it.name.lowercase() == dto.status }))
        }
    }

    override suspend fun claim(owner: UserId, voucherId: String) =
        call(owner, "reply-vouchers/${uuid(voucherId)}/claim", body(null)) { raw ->
            json.decodeFromString<CreditDto>(raw).let { StampMove(count(it.balance), count(it.stampsAdded)) }
        }

    private suspend fun <T> call(
        owner: UserId, path: String, post: RequestBody? = null, empty: (() -> T)? = null, decode: (String) -> T,
    ): StampsResult<T> {
        val lease = leases.capture()?.takeIf { it.ownerUserId == owner && leases.isLive(it) } ?: return StampsResult.Unreachable
        val builder = Request.Builder().url(baseUrl.resolve("stamps/v1/$path"))
            .header("Accept", "application/json").header("Cache-Control", "no-store")
        val request = leases.tag((if (post == null) builder.get() else builder.post(post)).build(), lease)
        return try {
            client.executeResponseWithCallLifetime(request) { response ->
                val answer: StampsResult<T> = when (val status = response.code) {
                    200 -> StampsResult.Ok(decode(response.body.readSmall()))
                    204 -> if (empty != null) StampsResult.Ok(empty()) else StampsResult.Unreachable
                    429 -> StampsResult.RateLimited
                    else -> {
                        val refusal = if (status in 400..499) refusal(response.body) else null
                        when {
                            refusal != null -> StampsResult.Refused(refusal)
                            status == 404 || status == 405 || status == 501 -> StampsResult.Missing
                            else -> StampsResult.Unreachable
                        }
                    }
                }
                // Another account's answer is nobody's answer.
                if (leases.isLive(lease)) answer else StampsResult.Unreachable
            }
        } catch (_: IOException) {
            StampsResult.Unreachable
        } catch (_: SerializationException) {
            StampsResult.Unreachable
        } catch (_: IllegalArgumentException) {
            StampsResult.Unreachable
        }
    }

    /** Whatever stands in front of the API may answer in its own words, not in ours. */
    private fun refusal(body: ResponseBody): StampsRefusal? = try {
        val code = json.decodeFromString<ProblemDto>(body.readSmall()).code
        StampsRefusal.entries.find { it.name == code }
    } catch (_: IllegalArgumentException) { // SerializationException is one
        null
    }

    private fun body(json: String?): RequestBody =
        json?.toRequestBody("application/json".toMediaType()) ?: ByteArray(0).toRequestBody(null)

    private fun count(value: Int): Int = value.also { require(it >= 0) }
    private fun uuid(value: String): String = value.also { require(UUID.matches(it)) }

    private companion object {
        val UUID = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
    }
}

private fun ResponseBody.readSmall(): String {
    val limit = 64 * 1024L
    val buffer = Buffer()
    val source = source()
    while (source.read(buffer, limit + 1 - buffer.size) != -1L) require(buffer.size <= limit)
    return buffer.readUtf8()
}

@Serializable private data class BalanceDto(val balance: Int, val recentEntries: List<EntryDto>)
@Serializable private data class EntryDto(val delta: Int, val reason: String, val refId: String)
@Serializable private data class RedeemDto(val code: String)
@Serializable private data class CreditDto(val stampsAdded: Int, val balance: Int)
@Serializable private data class RefundDto(val stampsRefunded: Int, val balance: Int)
@Serializable private data class AttachDto(val capsuleId: String, val idempotencyKey: String)
@Serializable private data class AttachedDto(val voucherId: String, val balance: Int)
@Serializable private data class VoucherDto(val voucherId: String, val status: String)
@Serializable private data class ProblemDto(val code: String? = null)
