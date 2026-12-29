package dev.hryshyn.remanence.ui.capsule

import android.app.Application
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.font.createFontFamilyResolver
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.core.content.FileProvider
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.crypto.ManifestVideo
import dev.hryshyn.remanence.core.model.GeneratorExpression.PhotoShape
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.collage.CollageTextMeasurer
import dev.hryshyn.remanence.ui.collage.protocolFixture
import dev.hryshyn.remanence.ui.hold.HoldTheme
import java.io.File
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Sharing a card with a video square. The codecs and GL themselves need a real phone. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = Application::class)
class CapsuleStoryVideoTest {
    @get:Rule val rule = createAndroidComposeRule<androidx.activity.ComponentActivity>()
    private val context get() = ApplicationProvider.getApplicationContext<Application>()
    private val folder get() = File(context.cacheDir, "capsule-exports")

    @Before fun setUp() {
        val info = checkNotNull(context.packageManager.resolveContentProvider(context.packageName + ".capsuleexport", PackageManager.GET_META_DATA))
        FileProvider().attachInfo(context, info)
        WorkManagerTestInitHelper.initializeTestWorkManager(context)
        CapsuleExportFiles.sweep(context, clearAll = true)
    }

    // ---- where the film sits

    private fun JsonObject.box(name: String) = getValue(name).jsonArray.map { it.jsonPrimitive.double }

    private fun scene(photo: CollageRenderer.ScenePhoto) = CollageRenderer.Scene(
        canvasWidth = 360, canvasHeight = 640, styleId = "press", paper = 0xFFF2F3B0.toInt(), ink = 0xFF191B19.toInt(),
        sound = 0xFF191B19.toInt(), soundInk = 0xFFF2F3B0.toInt(), photos = listOf(photo), note = null, music = null,
    )

    private fun rect(box: List<Double>) = CollageRenderer.RectI(box[0].toInt(), box[1].toInt(), box[2].toInt(), box[3].toInt())

    @Test fun theFilmSitsInTheSamePixelsAsOnTheSite() {
        val cases = Json.parseToJsonElement(protocolFixture("story-slot-v1.json").readText()).jsonObject.getValue("cases").jsonArray.map { it.jsonObject }
        assertTrue(cases.map { it.getValue("grammar").jsonPrimitive.content }.toSet().containsAll((53..59).map { "g$it" }))
        for (case in cases) {
            val at = "${case["grammar"]}/${case["branch"]}"
            val turn = case.getValue("rotationDeg").jsonPrimitive.double
            val photo = CollageRenderer.ScenePhoto("v", rect(case.box("destination")), rect(case.box("source")), rotationDeg = turn)
            val slot = StorySlot.of(scene(photo), "v", case.getValue("side").jsonPrimitive.int)!!
            fun StorySlot.Box.list() = doubleArrayOf(x, y, width, height)
            assertArrayEquals(at, case.box("frame").toDoubleArray(), slot.frame.list(), 1e-6)
            assertArrayEquals(at, case.box("window").toDoubleArray(), slot.window.list(), 1e-6)
            // The four corners stay in the site's redrawn box, which the canvas edge may cut.
            val (left, top, width, height) = case.box("bounds")
            val corners = slot.corners(480, 480)
            for (i in 0 until 4) {
                assertTrue(at, corners[i * 4].coerceIn(0f, 1080f).toDouble() in left - .01..left + width + .01)
                assertTrue(at, corners[i * 4 + 1].coerceIn(0f, 1920f).toDouble() in top - .01..top + height + .01)
            }
        }
        val any = CollageRenderer.ScenePhoto("v", CollageRenderer.RectI(0, 0, 180, 180), CollageRenderer.RectI(0, 0, 9, 9))
        assertNull(StorySlot.of(scene(any), "other", 9))
        assertNull(StorySlot.of(scene(any), "v", 0))
    }

    @Test fun aWideFilmGivesItsMiddleSquareAndAZoomItsWindow() {
        val slot = StorySlot(StorySlot.Box(100.0, 200.0, 500.0, 500.0), 0.0, StorySlot.Box(.25, .5, .5, .5))
        val corners = slot.corners(640, 480)
        val pixel = .5 / 500 // the spare pixel of the frame, in the film's square
        // Top left: story 99, 199; film x = (80 + (.25 - pixel) * 480) / 640.
        assertArrayEquals(floatArrayOf(99f, 199f, ((80 + (.25 - pixel) * 480) / 640).toFloat(), (.5 - pixel).toFloat()), corners.copyOfRange(0, 4), 1e-5f)
        assertArrayEquals(floatArrayOf(601f, 701f, ((80 + (.75 + pixel) * 480) / 640).toFloat(), (1 + pixel).toFloat()), corners.copyOfRange(12, 16), 1e-5f)
        // A quarter turn clockwise takes the top left corner to the top right.
        val turned = slot.copy(rotationDeg = 90.0).corners(480, 480)
        assertEquals(601f, turned[0], 1e-3f)
        assertEquals(199f, turned[1], 1e-3f)
    }

    @Test fun aFilmStoredOnItsSideIsStoodUp() {
        fun point(rotation: Int, u: Float, v: Float): List<Float> = uprightToStored(rotation).let { m ->
            listOf(m[0] * u + m[4] * v + m[12], m[1] * u + m[5] * v + m[13])
        }
        // GL counts from the bottom: the stored top left is (0, 1). Shown turned clockwise, it lands on the named corner.
        assertEquals(listOf(0f, 1f), point(0, 0f, 0f))
        assertEquals(listOf(0f, 1f), point(90, 1f, 0f))
        assertEquals(listOf(0f, 1f), point(180, 1f, 1f))
        assertEquals(listOf(0f, 1f), point(270, 0f, 1f))
        assertEquals(point(270, .3f, .8f), point(-90, .3f, .8f))
        assertEquals(listOf(6, 3, 3, 1, 1), listOf(1000, 2000, 2999, 3000, 30_000).map(::storyPasses))
    }

    // ---- what the card gives out

    private val measurer by lazy {
        CollageTextMeasurer(TextMeasurer(createFontFamilyResolver(context), Density(1f, 1f), LayoutDirection.Ltr, 8))
    }
    private val layer = CapsuleImageExport(Modifier, { byteArrayOf(9) }, {})

    @Test fun aPhotoCardIsAFullHdPictureWhateverTheScreen() {
        val photo = CollageRenderer.ScenePhoto("v", CollageRenderer.RectI(30, 40, 200, 200), CollageRenderer.RectI(0, 0, 90, 90), PhotoShape.ROUND)
        val image = BitmapFactory.decodeByteArray(mediaPng(90, 90, mediaPhotoColors[0]), 0, mediaPng(90, 90, mediaPhotoColors[0]).size).asImageBitmap()
        val card = collageExport(layer, scene(photo), mapOf("v" to image), measurer, null, null, null, null)
        assertNull(card.story)
        val png = runBlocking { card.capture() }
        val picture = BitmapFactory.decodeByteArray(png, 0, png.size)
        assertEquals(1080 to 1920, picture.width to picture.height)
        assertEquals(mediaPhotoColors[0], picture.getPixel(390, 420))
        val film = ManifestVideo(UUID.randomUUID(), 4_000, 480, "v")
        assertTrue(collageExport(layer, scene(photo), mapOf("v" to image), measurer, null, VoiceSound(byteArrayOf(1)), film, 90).story != null)
        assertNull(collageExport(layer, scene(photo), mapOf("v" to image), measurer, null, VoiceSound(byteArrayOf(1)), film.copy(posterContentId = "x"), 90).story)
        // A card the painter refuses still gives the screen's own picture.
        assertArrayEquals(byteArrayOf(9), runBlocking { collageExport(layer, scene(photo), emptyMap(), measurer, null, null, null, null).capture() })
    }

    private var shown by mutableStateOf(true)

    private fun share(story: CapsuleStory) {
        val export = CapsuleImageExport(Modifier, { byteArrayOf(1, 2, 3) }, {}, story)
        rule.setContent { HoldTheme { if (shown) CapsuleImageExportButton(export, true) } }
        rule.onNodeWithTag("capsule_share").performClick()
        rule.onNodeWithText(context.getString(R.string.capsule_export_warning_video)).assertIsDisplayed()
        rule.onNodeWithTag("capsule_export_apps").performClick()
    }

    private fun handedOver(): Intent {
        var chooser: Intent? = null
        rule.waitUntil(5_000) { chooser = chooser ?: shadowOf(rule.activity).nextStartedActivity; chooser != null }
        @Suppress("DEPRECATION")
        return chooser!!.getParcelableExtra(Intent.EXTRA_INTENT)!!
    }

    @Test fun aFinishedFilmIsHandedOverAsVideo() {
        share { target, onProgress -> onProgress(.5f); target.writeBytes(byteArrayOf(7, 7)) }
        assertEquals("video/mp4", handedOver().type)
        assertArrayEquals(byteArrayOf(7, 7), folder.listFiles()!!.single().readBytes())
        rule.onNodeWithTag("capsule_share").assertIsEnabled()
    }

    @Test fun aFilmThatFailsLeavesThePictureAndNoHalfFile() {
        share { target, _ -> target.writeBytes(byteArrayOf(7)); throw IllegalStateException("no encoder") }
        assertEquals("image/png", handedOver().type)
        assertEquals(listOf("png"), folder.listFiles()!!.map { it.extension })
        rule.onNodeWithText(context.getString(R.string.capsule_export_failed)).assertDoesNotExist()
    }

    @Test fun anEmptyFilmIsNoFilm() {
        share { _, _ -> }
        assertEquals("image/png", handedOver().type)
    }

    @Test fun aTapStopsTheFilmAndNothingIsShared() {
        val stopped = CompletableDeferred<Unit>()
        share { target, onProgress ->
            target.writeBytes(byteArrayOf(7))
            onProgress(.42f)
            try { awaitCancellation() } finally { stopped.complete(Unit) }
        }
        rule.waitForIdle()
        rule.onNodeWithTag("capsule_share_cancel")
            .assertContentDescriptionEquals("${context.getString(R.string.capsule_export_working)} 42%").performClick()
        rule.waitUntil(5_000) { stopped.isCompleted && folder.listFiles()!!.isEmpty() }
        rule.onNodeWithTag("capsule_share").assertIsEnabled()
        assertNull(shadowOf(rule.activity).nextStartedActivity)
        rule.onNodeWithText(context.getString(R.string.capsule_export_failed)).assertDoesNotExist()
    }

    @Test fun closingTheCardStopsTheFilm() {
        val stopped = CompletableDeferred<Unit>()
        share { target, _ -> target.writeBytes(byteArrayOf(7)); try { awaitCancellation() } finally { stopped.complete(Unit) } }
        rule.waitForIdle()
        rule.runOnIdle { shown = false }
        rule.waitForIdle()
        rule.onNodeWithTag("capsule_share_cancel").assertDoesNotExist()
        rule.waitUntil("stopped", 5_000) { stopped.isCompleted }
        rule.waitUntil("half a film removed", 5_000) { folder.listFiles()!!.isEmpty() }
        assertNull(shadowOf(rule.activity).nextStartedActivity)
    }
}
