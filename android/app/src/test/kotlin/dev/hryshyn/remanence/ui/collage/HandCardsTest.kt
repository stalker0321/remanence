package dev.hryshyn.remanence.ui.collage

import dev.hryshyn.remanence.core.crypto.ContentManifestCodec
import dev.hryshyn.remanence.core.crypto.ContentManifestContent
import dev.hryshyn.remanence.core.crypto.ManifestPhoto
import dev.hryshyn.remanence.core.model.CapsuleId
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.core.model.GeneratorExpressionProjection
import java.io.File
import java.util.UUID
import kotlin.math.ceil
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pack 7 arranged by hand, across the platforms: `protocol/fixtures/hand-cards-v1.json`
 * holds one content manifest per layout as the site seals it and one as Android
 * does, after the same swap and the same framings. Each side pins its own bytes
 * and opens the other's to the same card, crops included (the site's `hand-cards.test.ts`).
 * `HAND_CARDS=write` records Android's half again.
 */
class HandCardsTest {
    private val file: File by lazy { protocolFixture("hand-cards-v1.json") }
    private val styles = StyleRegistry.ids.mapNotNull(StyleRegistry::style).filter { it.version == PACK7_VERSION }.distinctBy { it.grammar }
    private val note = "Утро на море."
    private val sizes = listOf(1500 to 1000, 1600 to 1000, 1400 to 1000)
    private val capsule = ByteArray(16) { (0xa0 + it).toByte() }
    private val codec = ContentManifestCodec()

    /** The site test's measurer: every glyph half its size wide, plus tracking. */
    private val measurer = object : CollageRenderer.TextMeasurer {
        override fun measure(request: CollageRenderer.TextMeasureRequest): CollageRenderer.TextMeasurement {
            val glyph = request.size * 0.5
            val width = request.text.length * (glyph + request.tracking * request.size)
            if (!request.softWrap || width <= request.maxWidth) {
                return CollageRenderer.TextMeasurement(ceil(width).toInt(), request.line, width > request.maxWidth || request.line > request.maxHeight)
            }
            val perLine = maxOf(1, (request.maxWidth / glyph).toInt())
            val height = ceil(request.text.length / perLine.toDouble()).toInt() * request.line
            return CollageRenderer.TextMeasurement((perLine * glyph).toInt(), height, height > request.maxHeight)
        }
    }

    private fun analysis(width: Int, height: Int): CollageAnalysis {
        fun field(value: Double) = DoubleArray(CollageAnalysis.GRID_SIZE * CollageAnalysis.GRID_SIZE) { value }
        return CollageAnalysis(
            width = width, height = height, faces = emptyList(), objects = emptyList(), protectedRegions = emptyList(),
            importance = field(0.5), baselineField = field(0.5), objectField = field(0.0), saliency = field(0.5),
            edgeEnergy = field(0.4), structureField = field(0.5),
        )
    }

    private val framings: Map<String, Framing> by lazy {
        Json.parseToJsonElement(file.readText()).jsonObject.getValue("framings").jsonObject.mapValues { (_, value) ->
            fun d(key: String) = value.jsonObject.getValue(key).jsonPrimitive.double
            Framing(d("fx"), d("fy"), d("z"))
        }
    }

    private fun seal(): Map<String, String> = runBlocking {
        val photos = sizes.mapIndexed { i, (w, h) -> AllFamilyPhoto("p$i", w, h, false, analysis(w, h)) }
        val matrix = CollageCropMatrixSource { _, requests -> 
            // Authored order, and the most upright photo in a narrow frame: the site's rule for photos it did not analyse.
            requests.associateWith {
                val (w, h) = sizes[it.contentId.drop(1).toInt()]
                CropMatrixCell(true, null, if (it.slotWidth / it.slotHeight < 0.5) 1 + w.toDouble() / h else 1.0)
            }
        }
        val outcome = AllFamilyCandidateProducer(matrix, cropPolicy = CropAdmissionPolicy.BALANCED, postcardPacks = true)
            .produce(AllFamilyInput("n", "mila", note, true, false, photos)) as AllFamilyOutcome.Candidates
        val input = GeneratorExpression.GeneratorInput(
            ownerId = "owner", epoch = 1L,
            photos = photos.mapIndexed { i, p -> GeneratorExpression.PhotoRef(p.contentId, i, p.widthPx, p.heightPx, "0${i + 1}".repeat(32)) },
            note = note, music = GeneratorExpression.MusicRef("track", null),
        )
        val track = CapsuleTrackSnapshotV1.parse("0198f0a0-1111-7000-8000-000000000001", "Luce d’agosto", "Porto Lento", null, null)
        val fits = AllFamilyV4Adapter.MarkFits { mark, shown, tracking -> CollageRenderer.markFits(measurer, mark, shown, tracking) }
        val blobs = photos.indices.associate { "p$it" to ByteArray(16) { _ -> (it + 1).toByte() } }
        styles.associate { style ->
            val candidate = outcome.candidates.first { it.grammarId == style.grammar }
            val sealed = AllFamilyV4Adapter.seal(candidate, input, "mila", style, null, fits,
                SongBand.Words("Luce d’agosto", "Porto Lento"), CollageRenderer.runWidth(measurer))
            assertTrue("${style.id}: $sealed", sealed is AllFamilyV4Adapter.Outcome.Sealed)
            val solved = (sealed as AllFamilyV4Adapter.Outcome.Sealed).expression
            // The solved seats turned round, as on the site.
            val seats = solved.placements.indices.reversed().toList()
            val expression = solved.copy(placements = SlotFraming.arrange(
                solved.placements, photos.associate { it.contentId to SlotFraming.Size(it.widthPx, it.heightPx) },
                seats, framings)!!)
            assertTrue(style.id, GeneratorExpression.validateResolved(expression) is GeneratorExpression.InputValidation.Valid)
            val bytes = codec.buildPlaintext(
                CapsuleId(uuid(capsule)),
                sizes.mapIndexed { i, (w, h) -> ManifestPhoto(uuid(blobs.getValue("p$i")), i, w, h) }, note,
                Triple("cand-1", GeneratorExpressionProjection.hash(expression, "cand-1", blobs), expression), blobs, track,
            )
            style.id to bytes.joinToString("") { "%02x".format(it) }
        }
    }

    private fun uuid(bytes: ByteArray): UUID = java.nio.ByteBuffer.wrap(bytes).let { UUID(it.long, it.long) }

    private fun open(hex: String): Pair<ContentManifestContent, CollageRenderer.Scene> {
        val content = codec.parseAndValidate(hex.chunked(2).map { it.toInt(16).toByte() }.toByteArray(), capsule)
        val expression = content.expression!!.expression
        val scene = CollageRenderer.prepare(expression, content.note, content.trackSnapshot,
            expression.input.photos.associate { it.contentId to CollageRenderer.SourcePhoto(it.widthPx, it.heightPx) }, measurer)
        assertTrue("${expression.style?.styleId}: $scene", scene is CollageRenderer.SceneResult.Ready)
        return content to (scene as CollageRenderer.SceneResult.Ready).scene
    }

    @Test
    fun sealsTheSwapAndTheFramingsAsRecordedAndOpensWhatTheSiteSealedToTheSameCard() {
        val fixture = Json.parseToJsonElement(file.readText()).jsonObject
        val android = seal()
        if (System.getenv("HAND_CARDS") == "write") {
            val pretty = Json { prettyPrint = true; prettyPrintIndent = "  " }
            val next = JsonObject(fixture + ("android" to JsonObject(android.mapValues { JsonPrimitive(it.value) })))
            file.writeText(pretty.encodeToString(JsonObject.serializer(), next) + "\n")
        } else {
            assertEquals(fixture.getValue("android").jsonObject.mapValues { it.value.jsonPrimitive.content }, android)
        }
        val web = fixture.getValue("web").jsonObject.mapValues { it.value.jsonPrimitive.content }
        assertEquals(styles.map { it.id }.toSet(), web.keys)
        for (style in styles) {
            val (mine, myScene) = open(android.getValue(style.id))
            val (theirs, theirScene) = open(web.getValue(style.id))
            val a = mine.expression!!.expression
            val b = theirs.expression!!.expression
            assertEquals(style.id, a.grammarId to a.branchId, b.grammarId to b.branchId)
            assertEquals(style.id, a.placements, b.placements)
            assertEquals(style.id, a.noteType, b.noteType)
            assertEquals(style.id, a.noteRegion, b.noteRegion)
            assertEquals(style.id, a.musicRegion, b.musicRegion)
            assertEquals(style.id, a.provenance, b.provenance)
            assertEquals(style.id, myScene.art, theirScene.art)
            assertEquals(style.id, myScene.photos, theirScene.photos)
        }
    }
}
