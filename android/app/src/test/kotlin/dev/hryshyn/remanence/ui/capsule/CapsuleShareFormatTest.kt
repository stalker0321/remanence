package dev.hryshyn.remanence.ui.capsule

import android.app.Application
import android.content.ContentProvider
import android.content.ContentUris
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.core.content.FileProvider
import androidx.test.core.app.ApplicationProvider
import androidx.work.testing.WorkManagerTestInitHelper
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.hold.HoldTheme
import java.io.File
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.awaitCancellation
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowToast

/** Video or picture in the share sheet, for saving and for sharing. The gallery is a stand-in, not a phone's MediaStore. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class CapsuleShareFormatTest {
    @get:Rule val rule = createAndroidComposeRule<androidx.activity.ComponentActivity>()
    private val context get() = ApplicationProvider.getApplicationContext<Application>()
    private val exports get() = File(context.cacheDir, "capsule-exports").listFiles().orEmpty().toList()

    class Gallery : ContentProvider() {
        val rows = mutableMapOf<Long, ContentValues>()
        val targets = mutableListOf<Uri>()
        var broken = false
        private var last = 0L
        fun file(id: Long) = File(context!!.cacheDir, "gallery-$id")
        override fun onCreate() = true
        override fun insert(uri: Uri, values: ContentValues?): Uri {
            targets += uri
            rows[++last] = ContentValues(values)
            return ContentUris.withAppendedId(uri, last)
        }
        override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<out String>?): Int {
            rows.getValue(ContentUris.parseId(uri)).putAll(values!!)
            return 1
        }
        override fun delete(uri: Uri, selection: String?, args: Array<out String>?): Int =
            if (rows.remove(ContentUris.parseId(uri)) != null) 1 else 0
        override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
            if (broken) throw java.io.FileNotFoundException("full")
            return ParcelFileDescriptor.open(file(ContentUris.parseId(uri)), ParcelFileDescriptor.parseMode("rwt"))
        }
        override fun query(uri: Uri, p: Array<out String>?, s: String?, a: Array<out String>?, o: String?) = null
        override fun getType(uri: Uri) = "video/mp4"
    }

    private lateinit var gallery: Gallery

    @Before fun setUp() {
        val info = checkNotNull(context.packageManager.resolveContentProvider(context.packageName + ".capsuleexport", PackageManager.GET_META_DATA))
        FileProvider().attachInfo(context, info)
        WorkManagerTestInitHelper.initializeTestWorkManager(context)
        CapsuleExportFiles.sweep(context, clearAll = true)
        gallery = Robolectric.buildContentProvider(Gallery::class.java).create(MediaStore.AUTHORITY).get()
    }

    private val film = CapsuleStory { target, _ -> target.writeBytes(byteArrayOf(7, 7)) }

    private fun open(story: CapsuleStory?) {
        val export = CapsuleImageExport(Modifier, { byteArrayOf(1, 2, 3) }, {}, story)
        rule.setContent { HoldTheme { CapsuleImageExportButton(export, true) } }
        rule.onNodeWithTag("capsule_share").performClick()
    }

    private fun started(): Intent {
        var intent: Intent? = null
        rule.waitUntil(5_000) { intent = intent ?: shadowOf(rule.activity).nextStartedActivity; intent != null }
        return intent!!
    }

    @Suppress("DEPRECATION")
    private fun handedOver(): Intent = started().getParcelableExtra(Intent.EXTRA_INTENT)!!

    private fun text(id: Int) = context.getString(id)

    private fun saveVideo(story: CapsuleStory) {
        open(story)
        rule.onNodeWithText(text(R.string.capsule_export_video)).assertIsDisplayed()
        rule.onNodeWithTag("capsule_export_file").performClick()
    }

    @Test fun aCardWithoutAVideoSquareHasNoToggle() {
        open(null)
        rule.onNodeWithTag("capsule_export_format_video").assertDoesNotExist()
        rule.onNodeWithTag("capsule_export_format_picture").assertDoesNotExist()
        rule.onNodeWithText(text(R.string.capsule_export_file)).assertIsDisplayed()
    }

    @Test fun videoIsChosenFirstAndIsSavedToTheGallery() {
        open(film)
        rule.onNodeWithTag("capsule_export_format_video").assertIsSelected()
        rule.onNodeWithTag("capsule_export_format_picture").assertIsNotSelected()
        rule.onNodeWithTag("capsule_export_file").performClick()
        rule.waitUntil(5_000) { ShadowToast.getTextOfLatestToast() == text(R.string.capsule_export_video_saved) }
        val (id, row) = gallery.rows.entries.single()
        assertEquals("external_primary", gallery.targets.single().pathSegments.first())
        assertEquals("Movies/Remanence", row.getAsString(MediaStore.Video.Media.RELATIVE_PATH))
        assertEquals("video/mp4", row.getAsString(MediaStore.Video.Media.MIME_TYPE))
        assertEquals(0, row.getAsInteger(MediaStore.Video.Media.IS_PENDING))
        assertArrayEquals(byteArrayOf(7, 7), gallery.file(id).readBytes())
        rule.waitUntil(5_000) { exports.isEmpty() }
        rule.onNodeWithTag("capsule_share").assertIsEnabled()
        assertNull(shadowOf(rule.activity).nextStartedActivity)
    }

    @Test fun theChosenPictureIsSavedAsAPicture() {
        open(film)
        rule.onNodeWithTag("capsule_export_format_picture").performClick().assertIsSelected()
        rule.onNodeWithText(text(R.string.capsule_export_file)).assertIsDisplayed()
        rule.onNodeWithTag("capsule_export_file").performClick()
        val picker = started()
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, picker.action)
        assertEquals("image/png", picker.type)
        assertTrue(gallery.rows.isEmpty())
    }

    @Test fun theChosenPictureIsSharedAsAPicture() {
        open(film)
        rule.onNodeWithTag("capsule_export_format_picture").performClick()
        rule.onNodeWithTag("capsule_export_apps").performClick()
        assertEquals("image/png", handedOver().type)
        assertNull(ShadowToast.getTextOfLatestToast())
    }

    @Test fun theVideoIsSharedAsAVideo() {
        open(film)
        rule.onNodeWithTag("capsule_export_apps").performClick()
        assertEquals("video/mp4", handedOver().type)
    }

    @Test fun aVideoThatCannotBeMadeSaysSoAndOffersThePicture() {
        saveVideo { target, _ -> target.writeBytes(byteArrayOf(7)); throw IllegalStateException("no encoder") }
        rule.waitUntil(5_000) { rule.onAllNodes(androidx.compose.ui.test.hasText(text(R.string.capsule_export_video_failed))).fetchSemanticsNodes().isNotEmpty() }
        assertTrue(exports.isEmpty())
        assertTrue(gallery.rows.isEmpty())
        rule.onNodeWithText(text(R.string.hold_close)).performClick()
        rule.onNodeWithTag("capsule_share").performClick()
        rule.onNodeWithTag("capsule_export_format_picture").assertIsSelected()
    }

    @Test fun aGalleryThatRefusesKeepsNoHalfFile() {
        gallery.broken = true
        saveVideo(film)
        rule.waitUntil(5_000) { rule.onAllNodes(androidx.compose.ui.test.hasText(text(R.string.capsule_export_video_failed))).fetchSemanticsNodes().isNotEmpty() }
        assertEquals(1, gallery.targets.size)
        assertTrue(gallery.rows.isEmpty())
        assertTrue(exports.isEmpty())
    }

    @Test fun aTapStopsSavingTheVideo() {
        val stopped = CompletableDeferred<Unit>()
        saveVideo { target, _ -> target.writeBytes(byteArrayOf(7)); try { awaitCancellation() } finally { stopped.complete(Unit) } }
        rule.waitForIdle()
        rule.onNodeWithTag("capsule_share_cancel").performClick()
        rule.waitUntil(5_000) { stopped.isCompleted && exports.isEmpty() }
        rule.onNodeWithTag("capsule_share").assertIsEnabled()
        assertTrue(gallery.rows.isEmpty())
        rule.onNodeWithText(text(R.string.capsule_export_video_failed)).assertDoesNotExist()
    }

    @Test @Config(sdk = [28]) fun anOlderPhoneAsksWhereToSaveTheVideo() {
        saveVideo(film)
        val picker = shadowOf(rule.activity).run {
            var found: org.robolectric.shadows.ShadowActivity.IntentForResult? = null
            rule.waitUntil(5_000) { found = found ?: nextStartedActivityForResult; found != null }
            found!!
        }
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, picker.intent.action)
        assertEquals("video/mp4", picker.intent.type)
        val saved = File(context.cacheDir, "older-save.mp4")
        rule.runOnIdle { shadowOf(rule.activity).receiveResult(picker.intent, android.app.Activity.RESULT_OK, Intent().setData(Uri.fromFile(saved))) }
        rule.waitUntil(5_000) { exports.isEmpty() }
        assertArrayEquals(byteArrayOf(7, 7), saved.readBytes())
        assertTrue(gallery.rows.isEmpty())
        rule.onNodeWithTag("capsule_share").assertIsEnabled()
    }
}
