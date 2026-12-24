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
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody

class ServerCoverArtResolverTest {
    private lateinit var server: MockWebServer

    @BeforeTest
    fun setUp() { server = MockWebServer().apply { start() } }

    @AfterTest
    fun tearDown() = server.close()

    private val archiveRequests = mutableListOf<Request>()
    private var archiveStatus = 200
    private var archiveType = "image/jpeg"

    /** Stands in for archive.org: the image client never reaches the network or the Remanence server. */
    private val archiveClient = HttpClientFactory.create().newBuilder().addInterceptor { chain ->
        archiveRequests += chain.request()
        Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(archiveStatus).message("")
            .body("cover".toResponseBody(archiveType.toMediaType())).build()
    }.build()

    private var answers = 0

    private suspend fun resolve(recording: String = RECORDING, release: String? = null, size: ImageSize? = ImageSize(500, 500)) =
        ServerCoverArtResolver(
            HttpClientFactory.create(), ApiBaseUrl.parse(server.url("/").toString()),
            MusicBrainzCoverArtResolver(archiveClient, ImageBoundsReader { size }),
        ).resolveOutcome(recording, release) { answers++ }

    private fun answer(code: Int, body: String) = server.enqueue(
        MockResponse.Builder().code(code).setHeader("Content-Type", "application/json").body(body).build(),
    )

    private fun failed(reason: MusicArtworkReason) = MusicArtworkResolution.Unavailable(reason)

    @Test
    fun theImageComesFromTheNamedArchiveAddress() = runTest {
        answer(200, """{"url":"$STABLE"}""")
        val outcome = assertIs<MusicArtworkResolution.Resolved>(resolve(release = RELEASE))
        assertEquals("coverartarchive", outcome.artwork.provider)
        assertEquals(STABLE, outcome.artwork.url)
        assertEquals("cover", outcome.bytes.decodeToString())
        assertTrue(MessageDigest.getInstance("SHA-256").digest("cover".toByteArray()).contentEquals(outcome.artwork.sha256))
        val request = server.takeRequest()
        assertEquals("/music/v1/cover", request.url.encodedPath)
        assertEquals(RECORDING, request.url.queryParameter("recording"))
        assertEquals(RELEASE, request.url.queryParameter("release"))
        assertEquals(STABLE, archiveRequests.single().url.toString())
        assertNull(archiveRequests.single().header("Authorization"))
        assertEquals(1, answers)
    }

    @Test
    fun anUnknownReleaseIsLeftOut() = runTest {
        answer(200, """{"url":"$STABLE"}""")
        resolve()
        assertNull(server.takeRequest().url.queryParameter("release"))
    }

    @Test
    fun onlyAStableArchiveAddressIsAccepted() = runTest {
        for (url in listOf("", "https://remanence.to/x.jpg", "http://archive.org/download/x/y.jpg", "$STABLE?sig=1", "$STABLE#x",
            "https://dn1.ca.archive.org/0/items/x/y.jpg", "https://archive.org.evil.test/download/x/y.jpg",
            "https://archive.org:8443/download/x/y.jpg", "https://user@archive.org/download/x/y.jpg",
            "https://archive.org/download/../x/y.jpg", "https://archive.org/download/" + "x".repeat(3000))) {
            answer(200, """{"url":"$url"}""")
            assertEquals(failed(MusicArtworkReason.STABLE_URL_UNAVAILABLE), resolve(), url)
        }
        for (body in listOf("", "cover", "[]", "{}", """{"url":null}""", """{"url":7}""")) {
            answer(200, body)
            assertEquals(failed(MusicArtworkReason.STABLE_URL_UNAVAILABLE), resolve(), body)
        }
        assertEquals(0, archiveRequests.size)
        assertEquals(0, answers)
    }

    @Test
    fun absenceIsFinalAndEverythingElseIsTemporary() = runTest {
        answer(404, """{"url":null}""")
        assertEquals(failed(MusicArtworkReason.NO_COVER), resolve())
        // The other 404s come from a server without this route.
        for ((status, body) in listOf(404 to """{"detail":"Not Found"}""", 404 to "<html>", 404 to "", 429 to "", 503 to """{"url":null}""")) {
            answer(status, body)
            assertEquals(failed(MusicArtworkReason.HTTP_ERROR), resolve(), "$status $body")
        }
    }

    @Test
    fun anAddressThatDoesNotDeliverIsNeverADefiniteAbsence() = runTest {
        for (status in listOf(404, 503)) {
            archiveStatus = status
            answer(200, """{"url":"$STABLE"}""")
            assertEquals(failed(MusicArtworkReason.HTTP_ERROR), resolve())
        }
    }

    @Test
    fun badBytesAndBadIdsAreRefused() = runTest {
        answer(200, """{"url":"$STABLE"}""")
        assertEquals(failed(MusicArtworkReason.DECODE_FAILED), resolve(size = null))
        archiveType = "text/html"
        answer(200, """{"url":"$STABLE"}""")
        assertEquals(failed(MusicArtworkReason.UNSUPPORTED_MEDIA_TYPE), resolve())
        assertEquals(failed(MusicArtworkReason.NO_RECORDING_ID), resolve(recording = "nope"))
        assertEquals(2, server.requestCount)
    }

    private companion object {
        const val RECORDING = "46fe768c-7b38-4147-9f02-815b9f0759e2"
        const val RELEASE = "a29bc8d9-9b3e-3a13-98c9-257dd4020eb0"
        const val STABLE = "https://archive.org/download/x/y_thumb500.jpg"
    }
}
