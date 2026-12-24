package dev.hryshyn.remanence.core.data.network

import java.util.concurrent.TimeUnit
import okhttp3.Call
import okhttp3.OkHttpClient

internal object HttpClientFactory {
    fun create(): OkHttpClient =
        OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .callTimeout(45, TimeUnit.SECONDS)
            .followRedirects(false)
            .followSslRedirects(false)
            .retryOnConnectionFailure(true)
            .build()
}

/**
 * The client's 45 s call limit fits JSON, not a 6 MB video on slow roaming: that
 * upload would be cut off and restarted from zero forever. A blob's limit grows
 * with its size (256 kbit/s); a dead connection still ends at the read/write limit.
 */
internal fun transferTimeoutMillis(bytes: Long): Long = 45_000L + bytes.coerceAtLeast(0L) / 32L

internal fun Call.allowTransfer(bytes: Long): Call =
    apply { timeout().timeout(transferTimeoutMillis(bytes), TimeUnit.MILLISECONDS) }
