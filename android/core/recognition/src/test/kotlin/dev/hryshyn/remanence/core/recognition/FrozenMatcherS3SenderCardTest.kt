package dev.hryshyn.remanence.core.recognition

import kotlin.math.max
import kotlin.math.min
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeEach
import org.opencv.core.CvType
import org.opencv.core.Mat
import org.opencv.core.Point

/**
 * A new postcard on the same table as an earlier one must not look "already
 * sent": the sender fingerprint holds the card only, and the one-to-one
 * comparison keeps the full inlier-ratio floor.
 */
class FrozenMatcherS3SenderCardTest {

    @BeforeEach
    fun loadNative() {
        try {
            System.loadLibrary("opencv_java4100")
        } catch (error: UnsatisfiedLinkError) {
            assumeTrue(error.message?.contains("already loaded") == true) { "desktop OpenCV natives unavailable: $error" }
        }
    }

    // ---------------------------------------------------------------- sameCard

    /** [consistent] of [total] shared descriptors sit where one shift puts them; the rest are scattered. */
    private fun pair(total: Int, consistent: Int): Pair<FrozenMatcherS3.Features, FrozenMatcherS3.Features> {
        val random = Random(5)
        val descriptors = random.nextBytes(total * 128)
        val a = FloatArray(total * 2) { random.nextFloat() * 380f + 10f }
        val b = FloatArray(total * 2) { i -> if (i / 2 < consistent) a[i] + 5f else random.nextFloat() * 380f + 10f }
        return FrozenMatcherS3.Features(a, descriptors, 400, 400) to FrozenMatcherS3.Features(b, descriptors, 400, 400)
    }

    private fun vocabulary(): FrozenMatcherS3.Vocabulary {
        val random = Random(9)
        return FrozenMatcherS3.Vocabulary(FloatArray(8 * 128) { random.nextFloat() * 0.1f }, FloatArray(8) { 1f })
    }

    @Test
    fun sameCardNeverUsesTheDecisiveWinnerRelaxation() {
        val (earlier, fresh) = pair(total = 100, consistent = 72)
        vocabulary().use { words ->
            val reference = FrozenMatcherS3.reference("r", earlier, words)
            try {
                val relaxed = FrozenMatcherS3.match(fresh, listOf(reference), words, components = 1)
                val best = relaxed.best!!
                assertTrue(best.inlierRatio in 0.6..0.84, "ratio ${best.inlierRatio}")
                assertTrue(best.finalScore >= FrozenMatcherS3.DECISIVE_MIN_SCORE)
                assertTrue(relaxed.accepted, "a scan keeps the relaxation")

                val strict = FrozenMatcherS3.match(fresh, listOf(reference), words, components = 1, allowDecisive = false)
                assertFalse(strict.accepted)
                assertEquals(StrictCombinedRejectReason.INLIER_RATIO_BELOW_FLOOR, strict.gateReject)
            } finally {
                reference.release()
            }
            assertFalse(FrozenMatcherS3.sameCard(fresh, earlier, words))
        }
    }

    @Test
    fun sameCardStillRecognisesTheSameCard() {
        val (earlier, fresh) = pair(total = 100, consistent = 96)
        vocabulary().use { words -> assertTrue(FrozenMatcherS3.sameCard(fresh, earlier, words)) }
    }

    // ---------------------------------------------------------------- sender card

    private val width = 720
    private val height = 960
    private val card = intArrayOf(160, 200, 560, 800)

    /** Blocky noise everywhere; [cardSeed] and [tableSeed] choose the two textures. */
    private fun photo(cardSeed: Int, tableSeed: Int): Mat {
        fun texture(seed: Int): (Int, Int) -> Byte {
            val random = Random(seed)
            val cells = ByteArray(200 * 200) { random.nextInt(256).toByte() }
            return { x, y -> cells[(y / 7) * 200 + x / 7] }
        }
        val inside = texture(cardSeed)
        val outside = texture(tableSeed)
        val bgr = ByteArray(width * height * 3)
        for (y in 0 until height) for (x in 0 until width) {
            val value = if (inCard(x, y)) inside(x, y) else outside(x, y)
            for (c in 0 until 3) bgr[3 * (y * width + x) + c] = value
        }
        return Mat(height, width, CvType.CV_8UC3).apply { put(0, 0, bgr) }
    }

    private fun inCard(x: Int, y: Int, grow: Int = 0) =
        x in card[0] - grow until card[2] + grow && y in card[1] - grow until card[3] + grow

    private fun mask(inside: (Int, Int) -> Boolean) =
        ByteArray(width * height) { if (inside(it % width, it / width)) 1 else 0 }

    private fun features(cardSeed: Int, tableSeed: Int, mask: ByteArray): FrozenMatcherS3.Features? {
        val image = photo(cardSeed, tableSeed)
        return try {
            FrozenMatcherS3.senderFeatures(image, mask)
        } finally {
            image.release()
        }
    }

    @Test
    fun theTableNeverReachesTheFingerprintEvenWhenTheMaskBleeds() {
        // The mask runs 6 px past every edge of a 400 px card: inside the 2.5% inset.
        val bleeding = mask { x, y -> inCard(x, y, grow = 6) }
        val onTable = assertNotNull(features(cardSeed = 1, tableSeed = 2, mask = bleeding))
        val onOtherTable = assertNotNull(features(cardSeed = 1, tableSeed = 3, mask = bleeding))

        assertTrue(onTable.count > 200, "features ${onTable.count}")
        assertTrue(onTable.width < card[2] - card[0] && onTable.height < card[3] - card[1])
        // Not one keypoint or descriptor depends on what lies around the card.
        assertTrue(onTable.xy.contentEquals(onOtherTable.xy))
        assertTrue(onTable.descriptors.contentEquals(onOtherTable.descriptors))
    }

    @Test
    fun keypointsStayInsideTheErodedRegionWhereSomethingCoversTheCard() {
        // A thumb over the lower right corner: not card, so not described.
        val covered = mask { x, y -> inCard(x, y) && !(x >= 480 && y >= 700) }
        val f = assertNotNull(features(cardSeed = 1, tableSeed = 2, mask = covered))
        val inset = 10
        for (i in 0 until f.count) {
            val x = f.xy[2 * i] + card[0] + inset
            val y = f.xy[2 * i + 1] + card[1] + inset
            assertFalse(x >= 480 - inset + 2 && y >= 700 - inset + 2, "keypoint $x,$y")
        }
    }

    @Test
    fun aRecipientScanStillMatchesTheSenderCard() {
        val image = photo(cardSeed = 1, tableSeed = 2)
        try {
            val sender = assertNotNull(FrozenMatcherS3.senderFeatures(image, mask { x, y -> inCard(x, y, grow = 3) }))
            val scan = photo(cardSeed = 1, tableSeed = 7)
            val (query, quality) = try {
                assertNotNull(FrozenMatcherS3.recipientFeatures(scan, mask { x, y -> inCard(x, y) }))
            } finally {
                scan.release()
            }
            vocabulary().use { words ->
                val reference = FrozenMatcherS3.reference("card", sender, words)
                try {
                    val decision = FrozenMatcherS3.match(query, listOf(reference), words, quality.components, requireCentred = true)
                    assertEquals("card", decision.id)
                } finally {
                    reference.release()
                }
                val other = assertNotNull(features(cardSeed = 4, tableSeed = 2, mask = mask { x, y -> inCard(x, y) }))
                assertFalse(FrozenMatcherS3.sameCard(other, sender, words))
            }
        } finally {
            image.release()
        }
    }

    @Test
    fun aRecipientScanNeverDescribesTheTable() {
        val scan = photo(cardSeed = 1, tableSeed = 7)
        try {
            // No mask, or an empty one: no query at all, never the whole frame.
            assertNull(FrozenMatcherS3.recipientFeatures(scan, null))
            assertNull(FrozenMatcherS3.recipientFeatures(scan, mask { _, _ -> false }))
            // The mask bleeds 6 px onto the table; every keypoint still lies on the card.
            val (f, _) = assertNotNull(FrozenMatcherS3.recipientFeatures(scan, mask { x, y -> inCard(x, y, grow = 6) }))
            assertTrue(f.count > 200, "features ${f.count}")
            for (i in 0 until f.count) {
                val x = f.xy[2 * i] + f.originX
                val y = f.xy[2 * i + 1] + f.originY
                assertTrue(x >= card[0] && x < card[2] && y >= card[1] && y < card[3], "keypoint $x,$y")
            }
        } finally {
            scan.release()
        }
    }

    @Test
    fun theLiveOutlineIsTheMasksCard() {
        val quad = assertNotNull(FrozenMatcherS3.cardQuad(mask { x, y -> inCard(x, y) }, width, height))
        val corners = listOf(PointD(160.0, 200.0), PointD(560.0, 200.0), PointD(560.0, 800.0), PointD(160.0, 800.0))
        assertTrue(CardQuadGeometry.largestShift(quad, corners) < 3, "$quad")
        assertNull(FrozenMatcherS3.cardQuad(mask { _, _ -> false }, width, height))
        assertNull(FrozenMatcherS3.cardQuad(mask { x, y -> x < 300 && y < 400 }, width, height))
    }

    @Test
    fun withoutTheShutterTheDecisiveRelaxationNeverAnswers() {
        val (earlier, fresh) = pair(total = 100, consistent = 72)
        val frame = FrozenMatcherS3Fingerprint.QueryFrame(0, 0, 400, 400, components = 1)
        val id = java.util.UUID.fromString("00000000-0000-4000-8000-000000000001")
        val candidate = IndexedCandidate(id, FrozenMatcherS3Fingerprint.toFingerprint(earlier), recipientPreferred = false)
        val query = FrozenMatcherS3Fingerprint.toFingerprint(fresh, frame)
        vocabulary().use { words ->
            val engine = FrozenMatcherS3VisualEngine(words)
            val histograms = FrozenMatcherS3VisualEngine.Histograms()
            engine.warm(candidate, histograms)
            // Kept histograms change nothing about the answer.
            assertEquals(engine.evaluate(query, listOf(candidate)), engine.evaluate(query, listOf(candidate), histograms))
            assertEquals(id, (engine.evaluate(query, listOf(candidate), histograms) as VisualScanResult.Accepted).capsuleId)
            assertTrue(engine.evaluate(query, listOf(candidate), histograms, strict = true) is VisualScanResult.RecaptureRequired)
            histograms.wipe()
        }
    }

    @Test
    fun noConfidentCardMeansNoFeatures() {
        val image = photo(cardSeed = 1, tableSeed = 2)
        try {
            assertNull(FrozenMatcherS3.senderFeatures(image, null))
            assertNull(FrozenMatcherS3.senderFeatures(image, mask { _, _ -> false }))
            // A speck, a card lying elsewhere, a strip of wood, scattered crumbs.
            assertNull(FrozenMatcherS3.senderFeatures(image, mask { x, y -> x in 340..380 && y in 460..500 }))
            assertNull(FrozenMatcherS3.senderFeatures(image, mask { x, y -> x < 300 && y < 400 }))
            assertNull(FrozenMatcherS3.senderFeatures(image, mask { x, y -> y in 400..560 && x < 700 }))
            assertNull(FrozenMatcherS3.senderFeatures(image, mask { x, y -> (x / 9 + y / 9) % 3 == 0 && min(x, y) > 40 && max(x, y) < 700 }))
        } finally {
            image.release()
        }
    }

    @Test
    fun aDistortedOutlineIsNotACard() {
        val straight = listOf(Point(160.0, 200.0), Point(560.0, 200.0), Point(560.0, 800.0), Point(160.0, 800.0))
        assertTrue(FrozenMatcherS3.isSenderCard(straight, 400 * 600, width, height))
        val skewed = listOf(Point(300.0, 200.0), Point(420.0, 200.0), Point(700.0, 900.0), Point(20.0, 900.0))
        assertFalse(FrozenMatcherS3.isSenderCard(skewed, 280_000, width, height))
        assertFalse(FrozenMatcherS3.isSenderCard(straight, 400 * 600 / 2, width, height), "half-filled outline")
    }
}
