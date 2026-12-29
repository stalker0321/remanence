package dev.hryshyn.remanence.ui.collage

import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.font.createFontFamilyResolver
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.test.core.app.ApplicationProvider
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.GeneratorExpression
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Pack 5 (g46–g50): outlines, face safety in cut and narrow frames, and every style through the real measurer and paint pass. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
class Pack5Test {

    private val triangle = listOf(0.0, 0.0, 1.0, 0.0, 0.0, 1.0)

    @Test
    fun outlinesAreComparedAsDrawn() {
        assertTrue(CardArt.insideClip(.2, .2, triangle))
        assertTrue(CardArt.insideClip(.5, .5, triangle))
        assertFalse(CardArt.insideClip(.6, .6, triangle))
        val rect = FrozenGrammarPlans.Rect(0.0, 0.0, 100.0, 100.0)
        fun region(clip: List<Double>? = null, turn: Double = 0.0, x: Double = 0.0) = CardArt.Region(rect.copy(x = x), clip, turn)
        assertTrue(CardArt.collide(region(), region()))
        assertFalse(CardArt.collide(region(triangle), region(listOf(1.0, 0.0, 1.0, 1.0, 0.0, 1.0))))
        assertFalse(CardArt.collide(region(), region(x = 100.0)))
        assertTrue(CardArt.collide(region(), region(turn = 30.0, x = 100.0)))
    }

    private fun analysis(width: Int, height: Int, face: NormBox? = null): CollageAnalysis {
        val flat = DoubleArray(CollageAnalysis.GRID_SIZE * CollageAnalysis.GRID_SIZE) { 1.0 }
        return CollageAnalysis(
            width = width, height = height, faces = listOfNotNull(face?.let { AnalysisFace(it, 0.9) }), objects = emptyList(),
            protectedRegions = emptyList(), importance = flat, baselineField = flat, objectField = flat, saliency = flat,
            edgeEnergy = flat, structureField = flat,
        )
    }

    @Test
    fun aCutFrameNeverSlicesAFace() {
        val balanced = CropAdmissionPolicy.BALANCED
        val plain = Envelope50CropSolver.Slot(200.0, 200.0)
        val cut = plain.copy(clip = triangle)
        val corner = analysis(2000, 2000, NormBox(.7, .7, .2, .2))
        assertTrue(Envelope50CropSolver.solveDetailed(corner, plain, balanced) is CropSolveResult.Solved)
        assertEquals(CropSolveResult.Rejected(CropRejectReason.FACE_CROSSES_CROP_OR_MASK), Envelope50CropSolver.solveDetailed(corner, cut, balanced))
        assertTrue(Envelope50CropSolver.solveDetailed(analysis(2000, 2000, NormBox(.1, .1, .2, .2)), cut, balanced) is CropSolveResult.Solved)
        // The narrow slide and the narrow blade refuse a face wider than they are.
        val wide = analysis(2000, 2000, NormBox(.1, .3, .8, .4))
        for (gid in listOf(49, 50)) {
            val narrow = PostcardPacks.geometry(gid, 4, true, true, false)!!.tiles.minBy { it.rect.w / it.rect.h }
            assertTrue(narrow.rect.w / narrow.rect.h < .5)
            val slot = Envelope50CropSolver.Slot(narrow.rect.w, narrow.rect.h, narrow.shape, narrow.zooms, narrow.clip)
            assertTrue(Envelope50CropSolver.solveDetailed(wide, slot, balanced) is CropSolveResult.Rejected)
        }
    }

    private val measurer by lazy {
        CollageTextMeasurer(TextMeasurer(createFontFamilyResolver(ApplicationProvider.getApplicationContext()), Density(1f, 1f), LayoutDirection.Ltr, 8))
    }

    private val inks = listOf(0xFF3366CC, 0xFFCC6633, 0xFF33AA66, 0xFFAA33AA).map { it.toInt() }

    private fun scenes(count: Int, music: Boolean, video: Boolean, noteText: String?): List<Pair<String, CollageRenderer.Scene>> = runBlocking {
        val sizes = (if (video) listOf(900 to 900) else emptyList()) + listOf(800 to 1200, 900 to 1200, 1200 to 900, 1000 to 1000)
        val photos = sizes.take(count).mapIndexed { i, (w, h) -> AllFamilyPhoto("p$i", w, h, false, analysis(w, h)) }
        val source = AndroidCollageCropMatrixSource(CropAdmissionPolicy.BALANCED)
        val outcome = AllFamilyCandidateProducer(source, cropPolicy = CropAdmissionPolicy.BALANCED, postcardPacks = true)
            .produce(AllFamilyInput("pack", "mila", noteText, music, false, photos, if (video) "p0" else null)) as AllFamilyOutcome.Candidates
        val generator = GeneratorExpression.GeneratorInput(
            ownerId = "owner", epoch = 1L,
            photos = photos.mapIndexed { i, p -> GeneratorExpression.PhotoRef(p.contentId, i, p.widthPx, p.heightPx, ('a' + i).toString().repeat(64)) },
            note = noteText, music = if (music) GeneratorExpression.MusicRef("track", null) else null,
        )
        val fits = AllFamilyV4Adapter.MarkFits { mark, shown, tracking -> CollageRenderer.markFits(measurer, mark, shown, tracking) }
        outcome.candidates.filter { it.grammarId >= 46 }.flatMap { candidate ->
            AllFamilyV4Adapter.stylesForGrammar(candidate.grammarId).map { style ->
                val label = "${style.id}-${candidate.branchId}"
                val sealed = AllFamilyV4Adapter.seal(candidate, generator, "mila", style, null, fits,
                    SongBand.Words("Luce d’agosto", "Porto Lento"), CollageRenderer.runWidth(measurer))
                assertTrue("$label: $sealed", sealed is AllFamilyV4Adapter.Outcome.Sealed)
                val track = if (music) CapsuleTrackSnapshotV1.parse("be30e36b-1111-4111-8111-000000000001", "Luce d’agosto", "Porto Lento", null, 253000L) else null
                val result = CollageRenderer.prepare((sealed as AllFamilyV4Adapter.Outcome.Sealed).expression, noteText, track,
                    photos.associate { it.contentId to CollageRenderer.SourcePhoto(it.widthPx, it.heightPx) }, measurer)
                assertTrue("$label: $result", result is CollageRenderer.SceneResult.Ready)
                label to (result as CollageRenderer.SceneResult.Ready).scene
            }
        }
    }

    private fun render(scene: CollageRenderer.Scene, scale: Int): Bitmap {
        val images = scene.photos.withIndex().associate { (i, photo) ->
            val side = maxOf(photo.source.x + photo.source.width, photo.source.y + photo.source.height)
            photo.contentId to Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888).apply { eraseColor(inks[i]) }.asImageBitmap()
        }
        return requireNotNull(renderCollageBitmap(scene, images, measurer, 360 * scale, 640 * scale)) {
            "${scene.styleId}: " + scene.provenance.joinToString { mark ->
                val layout = measurer.layoutProvenance(mark)
                "${mark.text} ${mark.family}/${mark.size} in ${mark.region}: ${layout.size} overflow=${layout.hasVisualOverflow}"
            }
        }.asAndroidBitmap()
    }

    /** Each photo shows at the middle of its own outline and nothing of it past that outline. */
    private fun assertPhotosAreCut(label: String, scene: CollageRenderer.Scene, bitmap: Bitmap) {
        scene.photos.forEachIndexed { i, photo ->
            val rect = with(photo.destination) { FrozenGrammarPlans.Rect(x.toDouble(), y.toDouble(), width.toDouble(), height.toDouble()) }
            val points = CardArt.outline(rect, photo.clip, photo.rotationDeg)
            val middle = Pair(points.filterIndexed { k, _ -> k % 2 == 0 }.average(), points.filterIndexed { k, _ -> k % 2 == 1 }.average())
            fun mono(c: Int) = (.324 * (c shr 16 and 255) + .637 * (c shr 8 and 255) + .119 * (c and 255)).toInt().coerceAtMost(255)
            fun near(x: Double, y: Double): Boolean {
                val at = bitmap.getPixel(x.toInt().coerceIn(0, 359), y.toInt().coerceIn(0, 639))
                val want = if (photo.mono) mono(inks[i]).let { v -> (255 shl 24) or (v shl 16) or (v shl 8) or v } else inks[i]
                return listOf(16, 8, 0).all { kotlin.math.abs((at shr it and 255) - (want shr it and 255)) <= 3 }
            }
            // The folds of g46 shade its photos, so only the others show the plain colour.
            if (scene.grammarId != "g46") assertTrue("$label photo $i shows", near(middle.first, middle.second))
            for (k in points.indices step 2) {
                val x = middle.first + (points[k] - middle.first) * 1.06
                val y = middle.second + (points[k + 1] - middle.second) * 1.06
                if (x in 0.0..359.0 && y in 0.0..639.0) assertFalse("$label photo $i ends at corner $k", near(x, y))
            }
        }
    }

    /** Packs 5 to 7: every palette of every layout that takes this content; the matinee needs photos that lie. */
    private fun check(count: Int, music: Boolean, video: Boolean, note: String?, expected: Int) {
        val shots = System.getenv("PACK5_SHOTS")?.let(::File)
        val scenes = scenes(count, music, video, note)
        assertEquals(expected, scenes.size)
        for ((label, scene) in scenes) {
            assertPhotosAreCut(label, scene, render(scene, 1))
            shots?.let { dir -> File(dir, "$label.png").outputStream().use { render(scene, 2).compress(Bitmap.CompressFormat.PNG, 100, it) } }
        }
    }

    @Test fun threePhotosWithNoteAndSongRender() = check(3, music = true, video = false, note = "Ещё тоннель, и море.", expected = 64)

    @Test fun fourPhotosWithNoteRender() = check(4, music = false, video = false, note = "Ещё тоннель, и море.", expected = 64)

    @Test fun fourPhotosWithSongRender() = check(4, music = true, video = false, note = null, expected = 64)

    @Test fun videoSquareLayoutsRender() = check(4, music = true, video = true, note = "Ещё тоннель, и море.", expected = 67)

    /**
     * The shared film (`CapsuleStoryVideo`): the 1080×1920 card with the video's frame clear, laid over the film,
     * is the card itself to the last smoothed edge, in every layout that takes the video square.
     */
    @Test
    fun theStoryLeavesExactlyTheVideoSquareClear() {
        val shots = System.getenv("PACK5_SHOTS")?.let(::File)
        val scenes = listOf(3 to true, 4 to false).flatMap { (count, music) -> scenes(count, music, video = true, noteText = "Ещё тоннель, и море.") }
            .distinctBy { (label, scene) -> scene.grammarId to label.substringAfter(scene.styleId) }
        assertTrue(scenes.map { it.second.grammarId }.toSet().containsAll((53..59).map { "g$it" }))
        for ((label, scene) in scenes) {
            val images = scene.photos.withIndex().associate { (i, photo) ->
                val side = maxOf(photo.source.x + photo.source.width, photo.source.y + photo.source.height)
                photo.contentId to Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888).apply { eraseColor(inks[i]) }.asImageBitmap()
            }
            fun pixels(clear: String?): IntArray {
                val bitmap = requireNotNull(renderCollageBitmap(scene, images, measurer, 1080, 1920, clearPhoto = clear)).asAndroidBitmap()
                if (clear != null) shots?.let { dir -> File(dir, "story-$label.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) } }
                assertEquals(1080 to 1920, bitmap.width to bitmap.height)
                return IntArray(1080 * 1920).also { bitmap.getPixels(it, 0, 1080, 0, 0, 1080, 1920); bitmap.recycle() }
            }
            val card = pixels(null)
            val front = pixels("p0")
            val tile = scene.photos.single { it.contentId == "p0" }
            val middle = with(tile.destination) { (y * 3 + height * 3 / 2) * 1080 + x * 3 + width * 3 / 2 }
            assertEquals("$label: clear in the middle", 0, front[middle] ushr 24)
            val slot = dev.hryshyn.remanence.ui.capsule.StorySlot.of(scene, "p0", 900)!!
            val corners = slot.corners(480, 480)
            var clear = 0
            for (at in front.indices) {
                val alpha = front[at] ushr 24
                if (alpha < 255) {
                    clear++
                    // The film covers every pixel that is not all card.
                    val angle = Math.toRadians(slot.rotationDeg)
                    val dx = at % 1080 + .5 - (slot.frame.x + slot.frame.width / 2)
                    val dy = at / 1080 + .5 - (slot.frame.y + slot.frame.height / 2)
                    assertTrue("$label: the film reaches ${at % 1080},${at / 1080}",
                        kotlin.math.abs(dx * kotlin.math.cos(angle) + dy * kotlin.math.sin(angle)) <= slot.frame.width / 2 + 1 &&
                            kotlin.math.abs(dy * kotlin.math.cos(angle) - dx * kotlin.math.sin(angle)) <= slot.frame.height / 2 + 1)
                }
                for (shift in intArrayOf(16, 8, 0)) {
                    val under = inks[0] shr shift and 255
                    val laid = ((front[at] shr shift and 255) * alpha + under * (255 - alpha)) / 255
                    if (kotlin.math.abs(laid - (card[at] shr shift and 255)) > 4) {
                        throw AssertionError("$label at ${at % 1080},${at / 1080}: ${Integer.toHexString(front[at])} for ${Integer.toHexString(card[at])}")
                    }
                }
            }
            val frame = slot.frame.width * slot.frame.height
            assertTrue("$label: $clear of $frame clear", clear > frame * .7 && clear < frame * 1.02)
            assertTrue(corners.all { it.isFinite() })
        }
    }

    @Test
    fun olderScenesCarryNoArt() {
        for (gid in 28..45) for (count in 3..5) for (flag in listOf(true, false)) {
            assertNull(PostcardPacks.geometry(gid, count, flag, flag, false)?.art)
        }
    }
}
