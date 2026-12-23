package dev.hryshyn.remanence.core.data.network

import java.io.IOException
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Asks the Remanence server for a song's cover (`GET /music/v1/cover`). The server
 * knows more ways to one than this device and keeps the covers it has found.
 *
 * It is trusted with nothing: the address it names must be one this device would
 * seal itself, and digest and size are taken from the bytes. An older server has
 * no such route; that and every other trouble is reported as temporary.
 */
class ServerCoverArtResolver internal constructor(
    private val client: OkHttpClient,
    private val baseUrl: ApiBaseUrl,
    private val requestLeaseProvider: SessionRequestLeaseProvider? = null,
    private val boundsReader: ImageBoundsReader = BitmapImageBoundsReader,
) : MusicArtworkResolver {
    override suspend fun resolveOutcome(recordingMbid: String?, releaseMbid: String?): MusicArtworkResolution {
        if (recordingMbid == null || !isCanonicalUuid(recordingMbid)) return failed(CoverArtResolution.Reason.NO_RECORDING_ID)
        val lease = requestLeaseProvider?.capture()
        if (requestLeaseProvider != null && lease == null) return failed(CoverArtResolution.Reason.NETWORK)
        val url = baseUrl.resolve("music/v1/cover").newBuilder().addQueryParameter("recording", recordingMbid)
        if (releaseMbid != null && isCanonicalUuid(releaseMbid)) url.addQueryParameter("release", releaseMbid)
        val plain = Request.Builder().url(url.build()).header("Accept", "image/*").get().build()
        val request = requestLeaseProvider?.tag(plain, lease!!) ?: plain
        return try {
            client.executeResponseWithCallLifetime(request) { response ->
                when (response.code) {
                    200 -> cover(response)
                    204 -> failed(CoverArtResolution.Reason.NO_COVER)
                    else -> failed(CoverArtResolution.Reason.HTTP_ERROR)
                }
            }
        } catch (_: IOException) {
            failed(CoverArtResolution.Reason.NETWORK)
        }
    }

    private fun cover(response: okhttp3.Response): MusicArtworkResolution {
        val bytes = readBounded(response, MusicBrainzCoverArtResolver.MAX_IMAGE_BYTES)
            ?: return failed(CoverArtResolution.Reason.OVERSIZED)
        val url = response.header(COVER_URL_HEADER)?.toHttpUrlOrNull()
            ?.takeIf { MusicBrainzCoverArtHostPolicy.isCanonicalDownloadHost(it) && hasStableSealableShape(it) }
        return sealableCover(bytes, response.header("Content-Type"), url, boundsReader).toArtworkResolution()
    }

    private fun failed(reason: CoverArtResolution.Reason): MusicArtworkResolution =
        MusicArtworkResolution.Unavailable(reason.toArtworkReason())

    internal companion object {
        const val COVER_URL_HEADER = "X-Remanence-Cover-Url"
    }
}
