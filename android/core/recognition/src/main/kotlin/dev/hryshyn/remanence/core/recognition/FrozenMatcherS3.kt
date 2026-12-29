package dev.hryshyn.remanence.core.recognition

import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt
import org.opencv.calib3d.Calib3d
import org.opencv.core.Core
import org.opencv.core.CvType
import org.opencv.core.DMatch
import org.opencv.core.KeyPoint
import org.opencv.core.Mat
import org.opencv.core.MatOfDMatch
import org.opencv.core.MatOfKeyPoint
import org.opencv.core.MatOfPoint
import org.opencv.core.MatOfPoint2f
import org.opencv.core.Point
import org.opencv.core.Rect
import org.opencv.core.Scalar
import org.opencv.core.Size
import org.opencv.features2d.BFMatcher
import org.opencv.features2d.SIFT
import org.opencv.imgproc.Imgproc

/**
 * Port of the frozen postcard matcher (`postcard_matcher_reference_v1`:
 * `vision.py`, `engine.py`, `frame_first_v2/run.py`, `mask_geometry_v2`
 * adapter, `frame_first_safety_v2` strict_combined).
 *
 * Sender side: decode -> ONNX visible mask over the whole photo -> rectified,
 * inset card -> 6x6 grid SIFT; no confident card means no fingerprint
 * ([senderFeatures]; the reference's GrabCut crop is [autoCrop]). Recipient side: decode -> centred 2:3 frame -> ONNX visible mask ->
 * foreground ROI -> grid SIFT with keypoint centres well inside the mask; no
 * card means no query. Matching:
 * soft-assigned TF-IDF over a frozen 1024-word vocabulary, top-8 shortlist,
 * ratio-tested unique matches, MAGSAC homography, projected-bbox checks, the
 * frozen accept floors, then the strict_combined gate.
 *
 * Nearest neighbours are exact (brute force) where the reference used FLANN;
 * decisions are compared against the reference image by image.
 */
object FrozenMatcherS3 {
    const val DECODE_MAX_SIDE = 960
    const val TOP_K = 8
    const val THRESHOLD = 12.0
    const val MARGIN = 1.6
    private const val GRID = 6
    private const val PER_CELL = 45
    private const val RATIO = 0.75

    /** Keypoint positions (x,y pairs), uint8 SIFT descriptors and the image size they came from. */
    class Features(
        val xy: FloatArray,
        val descriptors: ByteArray,
        val width: Int,
        val height: Int,
        /** Where this ROI sits inside the 2:3 frame, and the frame size (recipient side). */
        val originX: Int = 0,
        val originY: Int = 0,
        val frameWidth: Int = width,
        val frameHeight: Int = height,
    ) {
        val count: Int get() = xy.size / 2
    }

    /** Mask statistics the safety gate reads (`mask_geometry.mask_quality`). */
    data class MaskQuality(val components: Int)

    data class Candidate(
        val id: String,
        val retrievalScore: Double,
        val rawScore: Double,
        val finalScore: Double,
        val inliers: Int,
        val matches: Int,
        val inlierRatio: Double,
        val coverage: Double,
        val geometryVerified: Boolean,
        val geometryReason: String,
        val vetoed: Boolean,
        /** The whole reference card, projected into the frame, contains the frame centre. */
        val coversFrameCentre: Boolean = false,
        /** Distance from the frame centre to the projected card, over the frame diagonal; 0 when inside. */
        val centreDistance: Double = Double.POSITIVE_INFINITY,
    )

    data class Decision(
        /** Matcher accept before the safety gate. */
        val baselineAccepted: Boolean,
        /** Final accept after strict_combined. */
        val accepted: Boolean,
        val id: String?,
        val best: Candidate?,
        val runnerUpScore: Double,
        val separation: Double,
        val gateReject: StrictCombinedRejectReason?,
        val candidates: List<Candidate>,
        /**
         * The same postcard from several senders: two or more cards each pass
         * every floor and gate on their own but cannot be separated, so the
         * recipient chooses. Empty otherwise.
         */
        val ambiguousIds: List<String> = emptyList(),
    )

    // ------------------------------------------------------------------ features

    private val rngLock = Any()

    private fun sift(): SIFT = SIFT.create(0, 3, 0.018, 12.0, 1.6)

    /** `vision.features` / `adapter.features_masked`: grid-selected SIFT, optionally centre-filtered. */
    fun gridFeatures(bgr: Mat, mask: Mat? = null): Features {
        val gray = Mat()
        try {
            Imgproc.cvtColor(bgr, gray, Imgproc.COLOR_BGR2GRAY)
            val detector = sift()
            val all: Array<KeyPoint>
            val detected = MatOfKeyPoint()
            try {
                detector.detect(gray, detected)
                java.lang.ref.Reference.reachabilityFence(detector)
                all = detected.toArray()
            } finally {
                detected.release()
            }
            // Stable sort by response, strongest first, then at most 45 per 6x6 cell.
            val sorted = all.indices.sortedWith(compareByDescending<Int> { all[it].response })
            val buckets = LinkedHashMap<Int, MutableList<KeyPoint>>()
            val w = gray.cols()
            val h = gray.rows()
            for (i in sorted) {
                val p = all[i]
                val cell = min(GRID - 1, (p.pt.x * GRID / w).toInt()) * GRID + min(GRID - 1, (p.pt.y * GRID / h).toInt())
                val group = buckets.getOrPut(cell) { ArrayList() }
                if (group.size < PER_CELL) group.add(p)
            }
            var selected: List<KeyPoint> = buckets.values.flatten()
            if (mask != null) {
                val mw = mask.cols()
                val mh = mask.rows()
                val bytes = ByteArray(mw * mh)
                mask.get(0, 0, bytes)
                selected = selected.filter { p ->
                    val x = Math.rint(p.pt.x).toInt()
                    val y = Math.rint(p.pt.y).toInt()
                    x in 0 until mw && y in 0 until mh && bytes[y * mw + x].toInt() != 0
                }
            }
            if (selected.isEmpty()) return Features(FloatArray(0), ByteArray(0), w, h)
            val keypoints = MatOfKeyPoint(*selected.toTypedArray())
            val descriptors = Mat()
            try {
                detector.compute(gray, keypoints, descriptors)
                // The Java wrapper frees the native detector when collected; keep it alive across the call.
                java.lang.ref.Reference.reachabilityFence(detector)
                val kept = keypoints.toArray()
                if (descriptors.empty()) return Features(FloatArray(0), ByteArray(0), w, h)
                val n = descriptors.rows()
                val raw = FloatArray(n * 128)
                descriptors.get(0, 0, raw)
                val bytes = ByteArray(n * 128) { i -> Math.rint(raw[i].toDouble()).coerceIn(0.0, 255.0).toInt().toByte() }
                val xy = FloatArray(n * 2)
                for (i in 0 until n) {
                    xy[2 * i] = kept[i].pt.x.toFloat()
                    xy[2 * i + 1] = kept[i].pt.y.toFloat()
                }
                return Features(xy, bytes, w, h)
            } finally {
                keypoints.release()
                descriptors.release()
            }
        } finally {
            gray.release()
        }
    }

    /** RootSIFT: L1-normalise then square-root (`vision.root`). */
    fun root(descriptors: ByteArray, count: Int): Mat {
        val out = FloatArray(count * 128)
        for (i in 0 until count) {
            var sum = 0.0
            for (j in 0 until 128) sum += (descriptors[i * 128 + j].toInt() and 0xFF)
            val norm = max(sum, 1e-12)
            for (j in 0 until 128) out[i * 128 + j] = sqrt((descriptors[i * 128 + j].toInt() and 0xFF) / norm).toFloat()
        }
        return Mat(count, 128, CvType.CV_32F).apply { put(0, 0, out) }
    }

    // ------------------------------------------------------------------ sender crop

    /**
     * `vision.auto_crop`: GrabCut silhouette -> rectified crop, else the full
     * image. Benchmark reference only: on a textured table the full image
     * describes the table, so product captures go through [senderFeatures].
     */
    fun autoCrop(bgr: Mat): Mat {
        val corners = grabCutQuad(bgr) ?: return bgr.clone()
        val (tl, tr, br, bl) = corners
        val outW = max(dist(tr, tl), dist(br, bl)).toInt()
        val outH = max(dist(bl, tl), dist(br, tr)).toInt()
        if (min(outW, outH) < 40) return bgr.clone()
        val src = MatOfPoint2f(*corners.toTypedArray())
        val dst = MatOfPoint2f(
            Point(0.0, 0.0), Point(outW - 1.0, 0.0), Point(outW - 1.0, outH - 1.0), Point(0.0, outH - 1.0),
        )
        var transform: Mat? = null
        val crop = Mat()
        try {
            transform = Imgproc.getPerspectiveTransform(src, dst)
            Imgproc.warpPerspective(bgr, crop, transform, Size(outW.toDouble(), outH.toDouble()))
            return crop
        } catch (t: Throwable) {
            crop.release()
            throw t
        } finally {
            src.release()
            dst.release()
            transform?.release()
        }
    }

    private fun grabCutQuad(image: Mat): List<Point>? {
        val width = image.cols()
        val height = image.rows()
        val smallW = min(240, width)
        val smallH = max(32, pyRound(height.toDouble() * smallW / width))
        val small = Mat()
        val mask = Mat.zeros(smallH, smallW, CvType.CV_8UC1)
        val bg = Mat.zeros(1, 65, CvType.CV_64F)
        val fg = Mat.zeros(1, 65, CvType.CV_64F)
        val fgMask = Mat()
        val openKernel = Mat.ones(5, 5, CvType.CV_8U)
        val closeKernel = Mat.ones(9, 9, CvType.CV_8U)
        val hierarchy = Mat()
        val contours = ArrayList<MatOfPoint>()
        try {
            Imgproc.resize(image, small, Size(smallW.toDouble(), smallH.toDouble()), 0.0, 0.0, Imgproc.INTER_AREA)
            val insetX = max(2, pyRound(smallW * .04))
            val insetY = max(2, pyRound(smallH * .04))
            synchronized(rngLock) {
                Core.setRNGSeed(42)
                Imgproc.grabCut(small, mask, Rect(insetX, insetY, smallW - 2 * insetX, smallH - 2 * insetY), bg, fg, 1, Imgproc.GC_INIT_WITH_RECT)
            }
            val bytes = ByteArray(smallW * smallH)
            mask.get(0, 0, bytes)
            for (i in bytes.indices) bytes[i] = if (bytes[i].toInt() == Imgproc.GC_FGD || bytes[i].toInt() == Imgproc.GC_PR_FGD) 255.toByte() else 0
            fgMask.create(smallH, smallW, CvType.CV_8UC1)
            fgMask.put(0, 0, bytes)
            Imgproc.morphologyEx(fgMask, fgMask, Imgproc.MORPH_OPEN, openKernel)
            Imgproc.morphologyEx(fgMask, fgMask, Imgproc.MORPH_CLOSE, closeKernel)
            Imgproc.findContours(fgMask, contours, hierarchy, Imgproc.RETR_EXTERNAL, Imgproc.CHAIN_APPROX_SIMPLE)
            val contour = contours.maxByOrNull { Imgproc.contourArea(it) } ?: return null
            val contourArea = Imgproc.contourArea(contour)
            val areaFraction = contourArea / max(1, smallW * smallH)
            if (areaFraction !in .06..0.88) return null
            val contour2f = MatOfPoint2f(*contour.toArray())
            val rect = try {
                Imgproc.minAreaRect(contour2f)
            } finally {
                contour2f.release()
            }
            val box = Array(4) { Point() }
            rect.points(box)
            val box2f = MatOfPoint2f(*box)
            val boxArea = try {
                Imgproc.contourArea(box2f)
            } finally {
                box2f.release()
            }
            if (boxArea <= 0 || contourArea / boxArea < .60) return null
            val sides = (0 until 4).map { i -> dist(box[i], box[(i + 3) % 4]) }
            if (sides.max() / max(sides.min(), 1.0) > 5.0) return null
            val cx = box.sumOf { it.x } / 4 / smallW
            val cy = box.sumOf { it.y } / 4 / smallH
            if (hypot(cx - .5, cy - .5) > .35) return null
            val sx = width.toDouble() / smallW
            val sy = height.toDouble() / smallH
            return ordered(box.toList()).map { Point(it.x * sx, it.y * sy) }
        } finally {
            contours.forEach { it.release() }
            hierarchy.release()
            openKernel.release()
            closeKernel.release()
            fgMask.release()
            fg.release()
            bg.release()
            mask.release()
            small.release()
        }
    }

    /** `vision._ordered`: angular order around the centre, top-left (min x+y) first. */
    private fun ordered(points: List<Point>): List<Point> {
        val cx = points.sumOf { it.x } / 4
        val cy = points.sumOf { it.y } / 4
        val byAngle = points.sortedBy { atan2(it.y - cy, it.x - cx) }
        val start = byAngle.indices.minBy { byAngle[it].x + byAngle[it].y }
        return List(4) { byAngle[(start + it) % 4] }
    }

    // ------------------------------------------------------------------ sender card

    /** Border trimmed off every side of a sender card, over its short edge: mask bleed never reaches the features. */
    const val SENDER_INSET = 0.025
    private const val SENDER_MIN_AREA = 0.06
    private const val SENDER_MIN_FILL = 0.75

    /** Longest over shortest side, and one side over the opposite one: past these the outline is not a card. */
    private const val SENDER_MAX_ASPECT = 3.0
    private const val SENDER_MAX_SKEW = 1.6
    private const val SENDER_MIN_SIDE = 40.0

    /**
     * The card a capsule is made for: the localizer's region in the whole
     * photo ([mask], 1 = card), rectified to the card's own rectangle like the
     * frozen `auto_crop`, minus [SENDER_INSET] on every side, with keypoint
     * centres kept inside the eroded region. Null when the mask shows no
     * confident card: the table around it must never be described instead.
     */
    fun senderFeatures(bgr: Mat, mask: ByteArray?): Features? {
        if (mask == null) return null
        val width = bgr.cols()
        val height = bgr.rows()
        val (region, area) = mainRegion(mask, width, height) ?: return null
        val quad = MaskQuad.fromMask(region, width, height) ?: return null
        if (!isSenderCard(quad, area, width, height)) return null
        val (tl, tr, br, bl) = quad
        val cardW = max(dist(tr, tl), dist(br, bl)).toInt()
        val cardH = max(dist(bl, tl), dist(br, tr)).toInt()
        val inset = max(1, kotlin.math.ceil(SENDER_INSET * min(cardW, cardH)).toInt())
        val size = Size(cardW - 2.0 * inset, cardH - 2.0 * inset)
        val near = -inset.toDouble()
        val farX = cardW - 1.0 - inset
        val farY = cardH - 1.0 - inset
        val src = MatOfPoint2f(*quad.toTypedArray())
        val dst = MatOfPoint2f(Point(near, near), Point(farX, near), Point(farX, farY), Point(near, farY))
        val regionMat = Mat(height, width, CvType.CV_8UC1).apply { put(0, 0, region) }
        val kernel = Mat.ones(2 * inset + 1, 2 * inset + 1, CvType.CV_8U)
        val crop = Mat()
        val cropMask = Mat()
        var transform: Mat? = null
        try {
            // Outside the photo counts as table.
            Imgproc.erode(regionMat, regionMat, kernel, Point(-1.0, -1.0), 1, Core.BORDER_CONSTANT, Scalar(0.0))
            transform = Imgproc.getPerspectiveTransform(src, dst)
            Imgproc.warpPerspective(bgr, crop, transform, size)
            Imgproc.warpPerspective(regionMat, cropMask, transform, size, Imgproc.INTER_NEAREST)
            return gridFeatures(crop, cropMask)
        } finally {
            transform?.release()
            cropMask.release()
            crop.release()
            kernel.release()
            regionMat.release()
            dst.release()
            src.release()
        }
    }

    /** The one card a mask shows, as ordered corners; null unless it is as clear as a sender's card must be. */
    fun cardQuad(mask: ByteArray, width: Int, height: Int): List<PointD>? {
        val (region, area) = mainRegion(mask, width, height) ?: return null
        val quad = MaskQuad.fromMask(region, width, height) ?: return null
        return if (isSenderCard(quad, area, width, height)) quad.map { PointD(it.x, it.y) } else null
    }

    /** A card outline the sender clearly meant: it lies under the photo's centre and the mask fills it. */
    internal fun isSenderCard(quad: List<Point>, maskArea: Int, width: Int, height: Int): Boolean {
        if (quad.size != 4 || !convex(quad) || !contains(quad, Point(width / 2.0, height / 2.0))) return false
        if (maskArea < SENDER_MIN_AREA * width * height || maskArea < SENDER_MIN_FILL * abs(shoelace(quad))) return false
        val (top, right, bottom, left) = quad.indices.map { dist(quad[it], quad[(it + 1) % 4]) }
        val cardW = max(top, bottom)
        val cardH = max(left, right)
        return min(cardW, cardH) >= SENDER_MIN_SIDE &&
            max(cardW, cardH) <= SENDER_MAX_ASPECT * min(cardW, cardH) &&
            cardW <= SENDER_MAX_SKEW * min(top, bottom) && cardH <= SENDER_MAX_SKEW * min(left, right)
    }

    /** The mask's connected region under the image centre, else its largest one, with its area. */
    private fun mainRegion(mask: ByteArray, width: Int, height: Int): Pair<ByteArray, Int>? {
        require(mask.size == width * height)
        val maskMat = Mat(height, width, CvType.CV_8UC1).apply { put(0, 0, mask) }
        val labelMat = Mat()
        val labels = IntArray(width * height)
        val count = try {
            Imgproc.connectedComponents(maskMat, labelMat, 8, CvType.CV_32S).also { labelMat.get(0, 0, labels) }
        } finally {
            labelMat.release()
            maskMat.release()
        }
        val areas = IntArray(count)
        for (label in labels) areas[label]++
        var chosen = labels[(height / 2) * width + width / 2]
        if (chosen == 0) chosen = (1 until count).maxByOrNull { areas[it] } ?: return null
        return ByteArray(labels.size) { if (labels[it] == chosen) 1 else 0 } to areas[chosen]
    }

    // ------------------------------------------------------------------ recipient ROI

    /** Short side over the square root of the area of a 3:2 to 4:3 postcard: the inset needs no corners, so a card cut by the frame has one too. */
    private const val SHORT_SIDE_OF_AREA = 0.84

    /**
     * `adapter.build_hypotheses(scheme=roi_foreground, margin=0)` + `features_masked(centres)`
     * on the 2:3 frame and its localizer mask (1 = foreground), with keypoint
     * centres kept [SENDER_INSET] of the card's short side inside the mask, so
     * the localizer's soft edge never lets the table in. Null when the mask
     * shows no card: the whole frame, table included, must never be described
     * instead.
     */
    fun recipientFeatures(frame: Mat, mask: ByteArray?): Pair<Features, MaskQuality>? {
        if (mask == null) return null
        val w = frame.cols()
        val h = frame.rows()
        var x0 = w; var y0 = h; var x1 = -1; var y1 = -1
        var area = 0
        for (y in 0 until h) for (x in 0 until w) if (mask[y * w + x].toInt() != 0) {
            area++
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
        }
        if (x1 < 0 || x1 + 1 - x0 < 2 || y1 + 1 - y0 < 2) return null
        val inset = max(1, kotlin.math.ceil(SENDER_INSET * SHORT_SIDE_OF_AREA * sqrt(area.toDouble())).toInt())
        val maskMat = Mat(h, w, CvType.CV_8UC1).apply { put(0, 0, mask) }
        val kernel = Mat.ones(2 * inset + 1, 2 * inset + 1, CvType.CV_8U)
        try {
            val quality = MaskQuality(components(maskMat))
            // The frame's own edge is not the card's: beyond it the card goes on.
            Imgproc.erode(maskMat, maskMat, kernel, Point(-1.0, -1.0), 1, Core.BORDER_CONSTANT, Scalar(255.0))
            val roiRect = Rect(x0, y0, x1 + 1 - x0, y1 + 1 - y0)
            val roi = Mat(frame, roiRect)
            val localMask = Mat(maskMat, roiRect)
            try {
                val roiFeatures = gridFeatures(roi, localMask)
                val features = FrozenMatcherS3.Features(roiFeatures.xy, roiFeatures.descriptors, roiFeatures.width, roiFeatures.height, x0, y0, w, h)
                return features to quality
            } finally {
                localMask.release()
                roi.release()
            }
        } finally {
            kernel.release()
            maskMat.release()
        }
    }

    private fun components(mask: Mat): Int {
        val labels = Mat()
        val stats = Mat()
        val centroids = Mat()
        try {
            val count = Imgproc.connectedComponentsWithStats(mask, labels, stats, centroids, 8)
            return max(0, count - 1)
        } finally {
            labels.release(); stats.release(); centroids.release()
        }
    }

    // ------------------------------------------------------------------ retrieval

    /** Frozen visual vocabulary with IDF; histograms are sqrt(counts) x idf, L2-normalised. */
    class Vocabulary(centers: FloatArray, private val idf: FloatArray) : AutoCloseable {
        val words: Int = idf.size
        private val centerMat = Mat(words, 128, CvType.CV_32F).apply { put(0, 0, centers) }

        override fun close() {
            centerMat.release()
        }

        fun histogram(features: Features, query: Boolean): FloatArray {
            val counts = DoubleArray(words)
            if (features.count > 0) {
                val rooted = root(features.descriptors, features.count)
                val pairs = ArrayList<MatOfDMatch>()
                try {
                    val matcher = BFMatcher.create(Core.NORM_L2, false)
                    matcher.knnMatch(rooted, centerMat, pairs, 2)
                    java.lang.ref.Reference.reachabilityFence(matcher)
                    for (pair in pairs) {
                        for (m in pair.toArray()) {
                            // FLANN reports squared L2; the soft weight is defined on that.
                            val squared = m.distance.toDouble() * m.distance
                            counts[m.trainIdx] += if (query) exp(-squared / .05) else 1.0
                        }
                    }
                } finally {
                    pairs.forEach { it.release() }
                    rooted.release()
                }
            }
            val out = FloatArray(words) { (sqrt(counts[it]) * idf[it]).toFloat() }
            var norm = 0.0
            for (v in out) norm += v.toDouble() * v
            norm = max(sqrt(norm), 1e-12)
            for (i in out.indices) out[i] = (out[i] / norm).toFloat()
            return out
        }
    }

    class Reference(val id: String, val features: Features, val histogram: FloatArray) {
        private val rootedLazy = lazy { root(features.descriptors, features.count) }
        internal val rooted: Mat by rootedLazy

        fun release() {
            if (rootedLazy.isInitialized()) rooted.release()
        }
    }

    fun reference(id: String, features: Features, vocabulary: Vocabulary) =
        Reference(id, features, vocabulary.histogram(features, query = false))

    // ------------------------------------------------------------------ matching

    /**
     * Product addition to the frozen pipeline: the matched card must reach the
     * frame centre (distance over the frame diagonal), so a neighbouring card
     * in the same photo cannot be accepted. Chosen on odd identities, held out
     * on even ones (dataset: 897 -> 876 correct, 3 -> 0 wrong/false accepts).
     */
    const val MAX_CENTRE_DISTANCE = 0.15

    /** Decisive winner: may pass the strict gate with a lower inlier ratio. */
    const val DECISIVE_MIN_SCORE = 40.0
    const val DECISIVE_MIN_SEPARATION = 20.0

    /**
     * Several references may describe one card (sender and recipient
     * baselines share an id); the runner-up is the best *other* card.
     * [allowDecisive] lets a decisive winner pass with the lower inlier ratio.
     */
    fun match(
        query: Features,
        references: List<Reference>,
        vocabulary: Vocabulary,
        components: Int,
        requireCentred: Boolean = false,
        allowDecisive: Boolean = true,
    ): Decision {
        require(references.isNotEmpty()) { "no references" }
        val qh = vocabulary.histogram(query, query = true)
        val scores = references.map { r -> r.histogram.indices.sumOf { r.histogram[it].toDouble() * qh[it] } }
        val shortlist = references.indices.sortedWith(compareByDescending<Int> { scores[it] }).take(min(TOP_K, references.size))
        val qRooted = if (query.count >= 4) root(query.descriptors, query.count) else null
        val results = try {
            shortlist.map { i -> verify(query, qRooted, references[i], scores[i]) }
        } finally {
            qRooted?.release()
        }
        val ranked = results.withIndex().sortedWith(compareByDescending<IndexedValue<Candidate>> { it.value.finalScore }.thenBy { it.index }).map { it.value }
        val best = ranked.first()
        val runner = ranked.firstOrNull { it.id != best.id }?.finalScore ?: 0.0
        val separation = best.finalScore / max(runner, 1.0)
        val baseline = best.finalScore >= THRESHOLD && separation >= MARGIN && best.inliers >= 12 &&
            best.coverage >= .04 && best.inlierRatio >= .3
        val evidence = StrictCombinedEvidence(best.geometryVerified, best.finalScore, best.inlierRatio, best.coverage, components)
        val strictGate = StrictCombinedGate.decide(baseline, evidence)
        // A decisive winner whose only shortfall is the inlier ratio: dark
        // cards with a repeated pattern (dataset 040, 020) collect many
        // self-similar matches that geometry cannot confirm. Every other
        // strict constraint still applies. Chosen on odd card ids, held out on
        // even ones: +16 correct, 0 wrong, 0 false accepts over 1379 queries.
        val gate = if (allowDecisive && strictGate is StrictCombinedDecision.Reject &&
            strictGate.reason == StrictCombinedRejectReason.INLIER_RATIO_BELOW_FLOOR &&
            best.finalScore >= DECISIVE_MIN_SCORE && separation >= DECISIVE_MIN_SEPARATION
        ) {
            StrictCombinedGate.decideDecisive(baseline, evidence)
        } else {
            strictGate
        }
        val accepted = gate is StrictCombinedDecision.Keep &&
            (!requireCentred || best.centreDistance <= MAX_CENTRE_DISTANCE)
        fun strong(c: Candidate): Boolean =
            c.finalScore >= THRESHOLD && c.inliers >= 12 && c.coverage >= .04 && c.inlierRatio >= .3 &&
                StrictCombinedGate.decide(
                    true,
                    StrictCombinedEvidence(c.geometryVerified, c.finalScore, c.inlierRatio, c.coverage, components),
                ) is StrictCombinedDecision.Keep &&
                (!requireCentred || c.centreDistance <= MAX_CENTRE_DISTANCE)
        // The same postcard from several senders: every other card that is a
        // full match on its own makes this a choice, however strong the best.
        val strongIds = ranked.filter(::strong).map { it.id }.distinct()
        val ambiguous = if (strong(best) && strongIds.size >= 2) strongIds else emptyList()
        return Decision(
            baselineAccepted = baseline,
            accepted = accepted && ambiguous.isEmpty(),
            id = if (accepted && ambiguous.isEmpty()) best.id else null,
            best = best,
            runnerUpScore = runner,
            separation = separation,
            gateReject = (gate as? StrictCombinedDecision.Reject)?.reason,
            candidates = ranked,
            ambiguousIds = ambiguous,
        )
    }

    /**
     * True when two sender photos show the same postcard: [candidate] matched
     * against [reference] alone passes the frozen floors and strict_combined.
     * There is no runner-up to separate from, so the decisive-winner
     * relaxation never applies: the full inlier ratio is required.
     */
    fun sameCard(candidate: Features, reference: Features, vocabulary: Vocabulary): Boolean {
        if (candidate.count < 4 || reference.count < 4) return false
        val ref = reference("reference", reference, vocabulary)
        try {
            return match(candidate, listOf(ref), vocabulary, components = 1, allowDecisive = false).accepted
        } finally {
            ref.release()
        }
    }

    /** `vision.verify` + `engine.projected_bbox_outside`. */
    private fun verify(query: Features, qRooted: Mat?, ref: Reference, retrievalScore: Double): Candidate {
        fun empty(reason: String, matches: Int = 0) =
            Candidate(ref.id, retrievalScore, 0.0, 0.0, 0, matches, 0.0, 0.0, false, reason, false)
        if (qRooted == null || min(query.count, ref.features.count) < 4) return empty("insufficient_features")
        val matcher = BFMatcher.create(Core.NORM_L2, false)
        val pairs = ArrayList<MatOfDMatch>()
        val good = ArrayList<DMatch>()
        try {
            matcher.knnMatch(ref.rooted, qRooted, pairs, 2)
            java.lang.ref.Reference.reachabilityFence(matcher)
            for (pair in pairs) {
                val two = pair.toArray()
                if (two.size == 2 && two[0].distance < RATIO * two[1].distance) good.add(two[0])
            }
        } finally {
            pairs.forEach { it.release() }
        }
        // Unique query points: repeated patterns must not inflate evidence.
        val used = HashSet<Long>()
        val unique = ArrayList<DMatch>()
        for (m in good.sortedBy { it.distance }) {
            val qx = Math.rint(query.xy[2 * m.trainIdx].toDouble()).toLong()
            val qy = Math.rint(query.xy[2 * m.trainIdx + 1].toDouble()).toLong()
            if (used.add(qx * 1_000_003L + qy)) unique.add(m)
        }
        if (unique.size < 6) return empty("too_few_ratio_matches", unique.size)
        val a = unique.map { Point(ref.features.xy[2 * it.queryIdx].toDouble(), ref.features.xy[2 * it.queryIdx + 1].toDouble()) }
        val b = unique.map { Point(query.xy[2 * it.trainIdx].toDouble(), query.xy[2 * it.trainIdx + 1].toDouble()) }
        val src = MatOfPoint2f(*a.toTypedArray())
        val dst = MatOfPoint2f(*b.toTypedArray())
        val inlierMask = Mat()
        var homography: Mat? = null
        val poly: Array<Point>
        val centred: Boolean
        val centreDistance: Double
        val kept: List<Point>
        try {
            homography = synchronized(rngLock) {
                Core.setRNGSeed(42)
                Calib3d.findHomography(src, dst, Calib3d.USAC_MAGSAC, 4.0, inlierMask, 3000, .999)
            }
            if (homography.empty() || inlierMask.empty()) return empty("homography_failed", unique.size)
            val flags = ByteArray(inlierMask.rows() * inlierMask.cols())
            inlierMask.get(0, 0, flags)
            kept = a.filterIndexed { i, _ -> flags[i].toInt() != 0 }
            if (kept.size < 4) return empty("too_few_homography_inliers", unique.size)
            val left = kept.minOf { it.x }; val top = kept.minOf { it.y }
            val right = kept.maxOf { it.x }; val bottom = kept.maxOf { it.y }
            val corners = MatOfPoint2f(Point(left, top), Point(right, top), Point(right, bottom), Point(left, bottom))
            val projected = MatOfPoint2f()
            val card = MatOfPoint2f(
                Point(0.0, 0.0), Point(ref.features.width.toDouble(), 0.0),
                Point(ref.features.width.toDouble(), ref.features.height.toDouble()), Point(0.0, ref.features.height.toDouble()),
            )
            val cardProjected = MatOfPoint2f()
            try {
                Core.perspectiveTransform(corners, projected, homography)
                Core.perspectiveTransform(card, cardProjected, homography)
                val cardInFrame = cardProjected.toArray().map { Point(it.x + query.originX, it.y + query.originY) }
                val frameCentre = Point(query.frameWidth / 2.0, query.frameHeight / 2.0)
                val cardValid = cardInFrame.all { it.x.isFinite() && it.y.isFinite() } && convex(cardInFrame)
                centred = cardValid && contains(cardInFrame, frameCentre)
                centreDistance = when {
                    !cardValid -> Double.POSITIVE_INFINITY
                    centred -> 0.0
                    else -> cardInFrame.indices.minOf { i -> segmentDistance(frameCentre, cardInFrame[i], cardInFrame[(i + 1) % 4]) } /
                        hypot(query.frameWidth.toDouble(), query.frameHeight.toDouble())
                }
                poly = projected.toArray()
            } finally {
                cardProjected.release()
                card.release()
                projected.release()
                corners.release()
            }
        } finally {
            homography?.release()
            inlierMask.release()
            dst.release()
            src.release()
        }
        val n = kept.size
        val coverage = abs(shoelace(convexHull(kept))) / (ref.features.width.toDouble() * ref.features.height)
        if (poly.any { !it.x.isFinite() || !it.y.isFinite() } || !convex(poly.toList())) {
            return empty("invalid_projected_bbox", unique.size)
        }
        val polyMat = MatOfPoint2f(*poly)
        val area = try {
            Imgproc.contourArea(polyMat, true)
        } finally {
            polyMat.release()
        }

        val lengths = (0 until 4).map { i -> dist(poly[i], poly[(i + 3) % 4]) }
        if (area < 300 || lengths.max() / max(lengths.min(), 1.0) > 8) return empty("degenerate_projected_bbox", unique.size)
        val ratio = n.toDouble() / unique.size
        val score = n * min(1.0, coverage / .20) * min(1.0, ratio / .5)
        val outside = poly.any { p ->
            p.x < -.25 * query.width || p.x > 1.25 * query.width || p.y < -.25 * query.height || p.y > 1.25 * query.height
        }
        return Candidate(
            id = ref.id,
            retrievalScore = retrievalScore,
            rawScore = score,
            finalScore = if (outside) 0.0 else score,
            inliers = n,
            matches = unique.size,
            inlierRatio = round4(ratio),
            coverage = round4(coverage),
            geometryVerified = true,
            geometryReason = "verified",
            vetoed = outside,
            coversFrameCentre = centred,
            centreDistance = centreDistance,
        )
    }

    // ------------------------------------------------------------------ helpers

    private fun dist(a: Point, b: Point) = hypot(a.x - b.x, a.y - b.y)

    private fun cross(o: Point, a: Point, b: Point) = (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

    /** Andrew's monotone chain on exact coordinates (cv2.convexHull on float32 points). */
    private fun convexHull(points: List<Point>): List<Point> {
        val sorted = points.distinctBy { it.x to it.y }.sortedWith(compareBy<Point> { it.x }.thenBy { it.y })
        if (sorted.size < 3) return sorted
        val lower = ArrayList<Point>()
        for (p in sorted) {
            while (lower.size >= 2 && cross(lower[lower.size - 2], lower[lower.size - 1], p) <= 0) lower.removeAt(lower.size - 1)
            lower.add(p)
        }
        val upper = ArrayList<Point>()
        for (p in sorted.asReversed()) {
            while (upper.size >= 2 && cross(upper[upper.size - 2], upper[upper.size - 1], p) <= 0) upper.removeAt(upper.size - 1)
            upper.add(p)
        }
        return lower.dropLast(1) + upper.dropLast(1)
    }

    private fun shoelace(points: List<Point>): Double {
        var sum = 0.0
        for (i in points.indices) {
            val a = points[i]
            val b = points[(i + 1) % points.size]
            sum += a.x * b.y - b.x * a.y
        }
        return sum / 2.0
    }

    private fun segmentDistance(p: Point, a: Point, b: Point): Double {
        val dx = b.x - a.x
        val dy = b.y - a.y
        val len = dx * dx + dy * dy
        val t = if (len == 0.0) 0.0 else (((p.x - a.x) * dx + (p.y - a.y) * dy) / len).coerceIn(0.0, 1.0)
        return hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
    }

    /** Point inside a convex polygon (either winding). */
    private fun contains(polygon: List<Point>, p: Point): Boolean {
        var sign = 0
        for (i in polygon.indices) {
            val c = cross(polygon[i], polygon[(i + 1) % polygon.size], p)
            val s = if (c > 0) 1 else if (c < 0) -1 else 0
            if (s != 0) {
                if (sign != 0 && s != sign) return false
                sign = s
            }
        }
        return true
    }

    /** cv2.isContourConvex for a simple polygon: every turn has the same sign. */
    private fun convex(points: List<Point>): Boolean {
        var sign = 0
        for (i in points.indices) {
            val c = cross(points[i], points[(i + 1) % points.size], points[(i + 2) % points.size])
            val s = if (c > 0) 1 else if (c < 0) -1 else 0
            if (s != 0) {
                if (sign != 0 && s != sign) return false
                sign = s
            }
        }
        return sign != 0
    }

    /** Python `round()`: half to even. */
    internal fun pyRound(value: Double): Int = Math.rint(value).toInt()

    private fun round4(value: Double): Double = Math.rint(value * 10_000.0) / 10_000.0
}
