package dev.hryshyn.remanence.core.data.network

import java.security.MessageDigest
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer

class ServerCoverArtResolverTest {
    private lateinit var server: MockWebServer

    @BeforeTest
    fun setUp() { server = MockWebServer().apply { start() } }

    @AfterTest
    fun tearDown() = server.close()

    private fun resolver(size: ImageSize? = ImageSize(500, 500)) = ServerCoverArtResolver(
        HttpClientFactory.create(), ApiBaseUrl.parse(server.url("/").toString()), null, ImageBoundsReader { size },
    )

    private fun cover(url: String? = STABLE, type: String = "image/jpeg") = MockResponse.Builder().code(200)
        .setHeader("Content-Type", type).body("cover").apply { if (url != null) setHeader("X-Remanence-Cover-Url", url) }.build()

    private fun failed(reason: MusicArtworkReason) = MusicArtworkResolution.Unavailable(reason)

    @Test
    fun theArchiveAddressIsSealedWithTheDigestOfTheBytes() = runTest {
        server.enqueue(cover())
        val outcome = assertIs<MusicArtworkResolution.Resolved>(resolver().resolveOutcome(RECORDING, RELEASE))
        assertEquals("coverartarchive", outcome.artwork.provider)
        assertEquals(STABLE, outcome.artwork.url)
        assertTrue(MessageDigest.getInstance("SHA-256").digest("cover".toByteArray()).contentEquals(outcome.artwork.sha256))
        val request = server.takeRequest()
        assertEquals("/music/v1/cover", request.url.encodedPath)
        assertEquals(RECORDING, request.url.queryParameter("recording"))
        assertEquals(RELEASE, request.url.queryParameter("release"))
    }

    @Test
    fun anUnknownReleaseIsLeftOut() = runTest {
        server.enqueue(cover())
        resolver().resolveOutcome(RECORDING, null)
        assertNull(server.takeRequest().url.queryParameter("release"))
    }

    @Test
    fun onlyAStableArchiveAddressIsAccepted() = runTest {
        for (url in listOf(null, "https://remanence.to/x.jpg", "http://archive.org/download/x/y.jpg", "$STABLE?sig=1",
            "https://dn1.ca.archive.org/0/items/x/y.jpg", "https://archive.org.evil.test/download/x/y.jpg")) {
            server.enqueue(cover(url))
            assertEquals(failed(MusicArtworkReason.STABLE_URL_UNAVAILABLE), resolver().resolveOutcome(RECORDING, null), "$url")
        }
    }

    @Test
    fun absenceIsFinalAndEverythingElseIsTemporary() = runTest {
        server.enqueue(MockResponse.Builder().code(204).build())
        assertEquals(failed(MusicArtworkReason.NO_COVER), resolver().resolveOutcome(RECORDING, null))
        for (status in listOf(404, 429, 503)) { // 404: a server without this route
            server.enqueue(MockResponse.Builder().code(status).build())
            assertEquals(failed(MusicArtworkReason.HTTP_ERROR), resolver().resolveOutcome(RECORDING, null))
        }
    }

    @Test
    fun badBytesAndBadIdsAreRefused() = runTest {
        server.enqueue(cover(type = "text/html"))
        assertEquals(failed(MusicArtworkReason.UNSUPPORTED_MEDIA_TYPE), resolver().resolveOutcome(RECORDING, null))
        server.enqueue(cover())
        assertEquals(failed(MusicArtworkReason.DECODE_FAILED), resolver(null).resolveOutcome(RECORDING, null))
        assertEquals(failed(MusicArtworkReason.NO_RECORDING_ID), resolver().resolveOutcome("nope", null))
        assertEquals(2, server.requestCount)
    }

    private companion object {
        const val RECORDING = "46fe768c-7b38-4147-9f02-815b9f0759e2"
        const val RELEASE = "a29bc8d9-9b3e-3a13-98c9-257dd4020eb0"
        const val STABLE = "https://archive.org/download/x/y_thumb500.jpg"
    }
}
