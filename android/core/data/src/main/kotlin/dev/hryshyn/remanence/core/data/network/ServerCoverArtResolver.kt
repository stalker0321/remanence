package dev.hryshyn.remanence.core.data.network

import java.io.IOException
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Asks the Remanence server where a song's cover lies (`GET /music/v1/cover`), then
 * loads the image from there through [archive]. The server knows more ways to a cover
 * than this device, but never has the image itself.
 *
 * It is trusted with nothing: the address must be one this device would seal itself,
 * and [archive] checks every hop and the bytes as usual. An older server has no such
 * route; that and every other trouble is reported as temporary.
 */
class ServerCoverArtResolver internal constructor(
    private val client: OkHttpClient,
    private val baseUrl: ApiBaseUrl,
    /** Must be on a client without the bearer: it talks to archive.org. */
    private val archive: MusicBrainzCoverArtResolver,
    private val requestLeaseProvider: SessionRequestLeaseProvider? = null,
) : AnnouncingArtworkResolver {
    private sealed interface Answer {
        data class At(val url: HttpUrl) : Answer

        data class Failed(val reason: CoverArtResolution.Reason) : Answer
    }

    override suspend fun resolveOutcome(
        recordingMbid: String?,
        releaseMbid: String?,
        answered: () -> Unit,
    ): MusicArtworkResolution {
        if (recordingMbid == null || !isCanonicalUuid(recordingMbid)) return failed(CoverArtResolution.Reason.NO_RECORDING_ID)
        val url = when (val answer = ask(recordingMbid, releaseMbid)) {
            is Answer.Failed -> return failed(answer.reason)
            is Answer.At -> answer.url
        }
        answered()
        val cover = archive.download(url)
        // The server saw a cover there, so its absence now is trouble, not a definite "no cover".
        if (cover == CoverArtResolution.Unavailable(CoverArtResolution.Reason.NO_COVER)) return failed(CoverArtResolution.Reason.HTTP_ERROR)
        return cover.toArtworkResolution()
    }

    private suspend fun ask(recordingMbid: String, releaseMbid: String?): Answer {
        val lease = requestLeaseProvider?.capture()
        if (requestLeaseProvider != null && lease == null) return Answer.Failed(CoverArtResolution.Reason.NETWORK)
        val url = baseUrl.resolve("music/v1/cover").newBuilder().addQueryParameter("recording", recordingMbid)
        if (releaseMbid != null && isCanonicalUuid(releaseMbid)) url.addQueryParameter("release", releaseMbid)
        val plain = Request.Builder().url(url.build()).header("Accept", "application/json").get().build()
        val request = requestLeaseProvider?.tag(plain, lease!!) ?: plain
        return try {
            client.executeResponseWithCallLifetime(request) { response ->
                when (response.code) {
                    200 -> address((named(response) as? JsonPrimitive)?.takeIf { it.isString }?.content)
                    // A server without this route says 404 as well, but names no `url`.
                    404 -> Answer.Failed(
                        if (named(response) == JsonNull) CoverArtResolution.Reason.NO_COVER else CoverArtResolution.Reason.HTTP_ERROR,
                    )
                    else -> Answer.Failed(CoverArtResolution.Reason.HTTP_ERROR)
                }
            }
        } catch (_: IOException) {
            Answer.Failed(CoverArtResolution.Reason.NETWORK)
        }
    }

    /** The `url` of the answer; Kotlin null when there is no such key. */
    private fun named(response: okhttp3.Response) = try {
        readBounded(response, MAX_ANSWER_BYTES)
            ?.let { Json.parseToJsonElement(it.toString(Charsets.UTF_8)) as? JsonObject }
            ?.get("url")
    } catch (_: SerializationException) {
        null
    }

    private fun address(named: String?): Answer {
        val url = named?.toHttpUrlOrNull()?.takeIf {
            it.toString() == named && MusicBrainzCoverArtHostPolicy.isCanonicalDownloadHost(it) && hasStableSealableShape(it)
        }
        return if (url == null) Answer.Failed(CoverArtResolution.Reason.STABLE_URL_UNAVAILABLE) else Answer.At(url)
    }

    private fun failed(reason: CoverArtResolution.Reason): MusicArtworkResolution =
        MusicArtworkResolution.Unavailable(reason.toArtworkReason())

    private companion object {
        const val MAX_ANSWER_BYTES = 64 * 1024
    }
}
