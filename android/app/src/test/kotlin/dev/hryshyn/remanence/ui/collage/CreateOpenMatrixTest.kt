package dev.hryshyn.remanence.ui.collage

import android.graphics.Bitmap
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.font.createFontFamilyResolver
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.test.core.app.ApplicationProvider
import dev.hryshyn.remanence.core.crypto.ContentManifestCodec
import dev.hryshyn.remanence.core.crypto.ExpressionReceiverAdmission
import dev.hryshyn.remanence.core.crypto.ManifestPhoto
import dev.hryshyn.remanence.core.crypto.ManifestVoice
import dev.hryshyn.remanence.core.model.CapsuleId
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.GeneratorBer1Provider
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.create.LetterSplit
import java.nio.ByteBuffer
import java.util.UUID
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Whatever Create offers must open. Each sealed candidate that passes the
 * sender's own prepare goes over the real manifest bytes, through the
 * receiver's admission, prepare and canvas gate, with real fonts.
 *
 * A song sealed with its cover is opened twice: with the cover, and with the
 * cover unavailable (the receiver is offline), which must only lose the image.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
class CreateOpenMatrixTest {

    private enum class Sound { SILENT, VOICE, SONG_BARE, SONG_COVER }

    private data class SongText(val title: String, val artist: String)

    /** [poster]: the first photo is the video square's first frame. */
    private data class Content(
        val sizes: List<Pair<Int, Int>>, val note: String?, val song: SongText,
        val sender: String = "mila", val poster: Boolean = false,
    )

    private val capsuleId = CapsuleId(UUID.fromString("0a4c2f5e-7d1b-4a53-9c34-5a0f6d2b8e11"))
    private val shortNote = "Ещё тоннель, и море."
    private val longNote = "Мы ехали всю ночь и почти не разговаривали. Утром открылось море, и стало понятно, " +
        "зачем мы вообще всё это затеяли. Я сохранил билет, камешек и вот эти кадры. Приезжай скорее, здесь ещё тепло."
    private val songs = listOf(
        SongText("Love", "MowMowMow"),
        SongText("Everything I Wanted to Say Before the Last Train", "Porto Lento & The Harbour Orchestra"),
    )

    /** Portrait, square and lying sets, so the specialists of narrow and wide photos are offered too. */
    private val shapes = listOf(
        listOf(800 to 1200, 900 to 1200, 1200 to 900, 1000 to 1000),
        listOf(1600 to 900, 1500 to 1000, 1700 to 900, 1300 to 1000),
        listOf(500 to 1000, 700 to 1000, 800 to 1000, 600 to 1000),
    )

    private val measurer by lazy {
        CollageTextMeasurer(TextMeasurer(createFontFamilyResolver(ApplicationProvider.getApplicationContext()), Density(1f, 1f), LayoutDirection.Ltr, 8))
    }

    private val coverRef = GeneratorExpression.ArtworkRef(
        provider = "coverartarchive",
        url = "https://archive.org/download/mbid-1/mbid-1-250.jpg",
        sha256 = ByteArray(32) { it.toByte() },
        mimeType = "image/jpeg",
        width = 250,
        height = 250,
    )
    private val coverBitmap: ImageBitmap by lazy { Bitmap.createBitmap(250, 250, Bitmap.Config.ARGB_8888).asImageBitmap() }
    private val peaks = IntArray(SongBand.VOICE_PEAKS) { it * 5 }
    private val voice = ManifestVoice(UUID.randomUUID(), 42_000, ByteArray(SongBand.VOICE_PEAKS) { (it * 5).toByte() })

    private fun analysis(width: Int, height: Int): CollageAnalysis {
        val flat = DoubleArray(CollageAnalysis.GRID_SIZE * CollageAnalysis.GRID_SIZE) { 1.0 }
        return CollageAnalysis(
            width = width, height = height, faces = emptyList(), objects = emptyList(),
            protectedRegions = emptyList(), importance = flat, baselineField = flat, objectField = flat, saliency = flat,
            edgeEnergy = flat, structureField = flat,
        )
    }

    private inner class Tally {
        var opened = 0
        val styles = sortedSetOf<String>()
        val modes = sortedSetOf<String>()
        val failures = sortedMapOf<String, Int>()
        fun fail(reason: String) { failures[reason] = (failures[reason] ?: 0) + 1 }
    }

    /** One content set: everything Create offers for it, opened. */
    private fun open(content: Content, sound: Sound, tally: Tally) = runBlocking {
        val (sizes, note, song, sender) = content
        val photos = sizes.mapIndexed { i, (w, h) -> AllFamilyPhoto("p$i", w, h, false, analysis(w, h)) }
        val music = sound != Sound.SILENT
        val cover = coverRef.takeIf { sound == Sound.SONG_COVER }
        val track = if (sound == Sound.SONG_BARE || sound == Sound.SONG_COVER) {
            CapsuleTrackSnapshotV1.parse("be30e36b-1111-4111-8111-000000000001", song.title, song.artist, null, 253000L)
        } else {
            null
        }
        val family = AllFamilyInput("draft", sender, note, music, cover != null, photos, "p0".takeIf { content.poster })
        // The sender's plan metrics, as CreateViewModel captures them.
        val measure = AllFamilyCandidateProducer.prepareTextMeasurer(family, FrozenGrammarPlans.TextMeasurer { text, width, size, line, font ->
            val layout = measurer.layout(CollageRenderer.TextMeasureRequest(text, font, size.toInt(), 400, false, line.toInt(), width.toInt(), Int.MAX_VALUE))
            FrozenGrammarPlans.TextMetric(layout.lineCount * line, layout.lineCount)
        })
        val outcome = AllFamilyCandidateProducer(
            AndroidCollageCropMatrixSource(CropAdmissionPolicy.BALANCED), measure, CropAdmissionPolicy.BALANCED, postcardPacks = true,
        ).produce(family) as AllFamilyOutcome.Candidates
        val input = GeneratorExpression.GeneratorInput(
            ownerId = "owner", epoch = 1L,
            photos = photos.mapIndexed { i, p -> GeneratorExpression.PhotoRef(p.contentId, i, p.widthPx, p.heightPx, ('a' + i).toString().repeat(64)) },
            note = note, music = track?.let { GeneratorExpression.MusicRef(it.trackId.toString(), null) },
        )
        for (candidate in outcome.candidates) {
            for (style in StyleRegistry.ids.mapNotNull(StyleRegistry::style).filter { it.grammar == candidate.grammarId }) {
                val expression = seal(candidate, input, sender, style, cover, track, sound) ?: continue
                check(expression, sound, track, tally)
            }
        }
        // The grammar-5 fallback Create uses when no family candidate is left.
        if (sound != Sound.VOICE) {
            val fallback = CollageCandidateProvider(
                { requests -> requests.associate { it.contentId to GeneratorExpression.CropWindow(0, 0, 10000, 10000) } }, measurer,
            ).candidates(input, note, track, cover)
            if (fallback is CollageProviderResult.Candidates) fallback.candidates.forEach { check(it.expression, sound, track, tally) }
        }
    }

    private fun seal(
        candidate: AllFamilyCandidate, input: GeneratorExpression.GeneratorInput, sender: String, style: StyleRegistry.Style,
        cover: GeneratorExpression.ArtworkRef?, track: CapsuleTrackSnapshotV1?, sound: Sound,
    ): GeneratorExpression.ResolvedExpression? {
        val marks = AllFamilyV4Adapter.MarkFits { mark, shown, tracking -> CollageRenderer.markFits(measurer, mark, shown, tracking) }
        val words = track?.let { SongBand.Words(it.title, it.artistDisplay) }
        fun sealed(with: GeneratorExpression.GeneratorInput) = (AllFamilyV4Adapter.seal(
            candidate, with, sender, style, cover, marks, words, CollageRenderer.runWidth(measurer), voice = sound == Sound.VOICE,
        ) as? AllFamilyV4Adapter.Outcome.Sealed)?.expression
        val whole = sealed(input) ?: return null
        val note = input.note ?: return whole
        if (CollageRenderer.noteFits(measurer, whole, note)) return whole
        val fitted = LetterSplit.fitFront(note) { CollageRenderer.noteFits(measurer, whole, it) } ?: return null
        return sealed(input.copy(note = fitted.front))
    }

    private fun check(sealed: GeneratorExpression.ResolvedExpression, sound: Sound, track: CapsuleTrackSnapshotV1?, tally: Tally) {
        val sources = sealed.input.photos.associate { it.contentId to CollageRenderer.SourcePhoto(it.widthPx, it.heightPx) }
        val coverSize = CollageRenderer.SourcePhoto(250, 250).takeIf { sound == Sound.SONG_COVER }
        val words = SongBand.VoiceWords(peaks, voice.durationMs).takeIf { sound == Sound.VOICE }
        // Only what the sender's own prepare accepts is offered.
        val offered = CollageRenderer.prepare(sealed, sealed.input.note, track, sources, measurer, coverSize, words)
        if (offered !is CollageRenderer.SceneResult.Ready) return
        val label = "${sealed.style!!.styleId}/${sealed.grammarId}/${sealed.musicRegion?.mode}/$sound"

        val blobs = sealed.input.photos.map { UUID.nameUUIDFromBytes(it.contentId.toByteArray()) }
        fun bytes(id: UUID): ByteArray = ByteBuffer.allocate(16).putLong(id.mostSignificantBits).putLong(id.leastSignificantBits).array()
        val candidateId = GeneratorBer1Provider.candidateIdFor(sealed)
        val received = ContentManifestCodec().let { codec ->
            val plain = codec.buildPlaintext(
                capsuleId = capsuleId,
                photos = sealed.input.photos.mapIndexed { i, p -> ManifestPhoto(blobs[i], i, p.widthPx, p.heightPx) },
                note = sealed.input.note,
                expression = Triple(candidateId, projection(sealed, candidateId, blobs.map(::bytes)), sealed),
                blobIdByContentId = sealed.input.photos.mapIndexed { i, p -> p.contentId to bytes(blobs[i]) }.toMap(),
                trackSnapshot = track,
                voice = voice.takeIf { sound == Sound.VOICE },
            )
            codec.parseAndValidate(plain, bytes(capsuleId.value))
        }
        val admitted = ExpressionReceiverAdmission.admit(received, BundledCollageRenderCapability)
        if (admitted !is ExpressionReceiverAdmission.Result.Supported) {
            tally.fail("$label admission: ${(admitted as ExpressionReceiverAdmission.Result.Unsupported).reason}")
            return
        }
        for (held in if (coverSize == null) listOf(null) else listOf(coverSize, null)) {
            val arm = if (coverSize != null && held == null) "cover lost" else "open"
            when (val result = CollageRenderer.prepare(admitted.expression, received.note, received.trackSnapshot, sources, measurer, held,
                received.voice?.let { SongBand.VoiceWords(it.peaks, it.durationMs) })) {
                is CollageRenderer.SceneResult.Rejected -> tally.fail("$label $arm: ${result.reason}")
                is CollageRenderer.SceneResult.Ready -> if (
                    renderCollageBitmap(result.scene, images(sealed), measurer, 36, 64, coverBitmap.takeIf { held != null }) == null
                ) tally.fail("$label $arm: the canvas stays blank")
            }
        }
        tally.opened++
        tally.styles += sealed.style!!.styleId
        sealed.musicRegion?.let { tally.modes += it.mode }
    }

    private fun projection(expression: GeneratorExpression.ResolvedExpression, candidateId: String, blobs: List<ByteArray>): String =
        dev.hryshyn.remanence.core.model.GeneratorExpressionProjection.hash(
            expression, candidateId, expression.input.photos.mapIndexed { i, p -> p.contentId to blobs[i] }.toMap(),
        )

    private val bitmaps = HashMap<Pair<Int, Int>, ImageBitmap>()
    private fun images(expression: GeneratorExpression.ResolvedExpression): Map<String, ImageBitmap> =
        expression.input.photos.associate { photo ->
            photo.contentId to bitmaps.getOrPut(photo.widthPx to photo.heightPx) {
                Bitmap.createBitmap(photo.widthPx, photo.heightPx, Bitmap.Config.RGB_565).asImageBitmap()
            }
        }

    private fun matrix(sound: Sound): Tally {
        val tally = Tally()
        val said = if (sound == Sound.SONG_BARE || sound == Sound.SONG_COVER) songs else songs.take(1)
        for (count in 3..4) for (song in said) {
            for (sizes in shapes) for (note in listOf(null, shortNote, longNote)) open(Content(sizes.take(count), note, song), sound, tally)
            // The longest handle the server allows, and the video square's own layouts.
            open(Content(shapes[0].take(count), shortNote, song, sender = "aleksandra_the_harbour_keeper1"), sound, tally)
            open(Content((listOf(900 to 900) + shapes[0]).take(count), shortNote, song, poster = true), sound, tally)
        }
        println("CreateOpenMatrix $sound opened=${tally.opened} styles=${tally.styles.size} modes=${tally.modes}")
        assertEquals("$sound: Create offered cards that do not open", "", tally.failures.entries.joinToString("\n") { "${it.value}x ${it.key}" })
        assertTrue("$sound covers the registry, got ${tally.styles.size}", tally.styles.size >= 85)
        return tally
    }

    @Test fun silentCardsOpen() { matrix(Sound.SILENT) }

    @Test fun voiceCardsOpen() { assertEquals(setOf("voice-card", "voice-plate"), matrix(Sound.VOICE).modes) }

    /** The founder's card on build 67: a song whose cover never arrived. */
    @Test fun songsWithoutACoverOpen() { assertTrue(matrix(Sound.SONG_BARE).modes.containsAll(listOf("plate", "caption"))) }

    @Test fun songsWithACoverOpen() { assertTrue(matrix(Sound.SONG_COVER).modes.containsAll(listOf("plate", "caption"))) }
}
