package dev.hryshyn.remanence.ui.capsule

import android.app.Application
import android.content.pm.PackageManager
import androidx.core.content.FileProvider
import androidx.test.core.app.ApplicationProvider
import androidx.work.ListenableWorker
import androidx.work.testing.TestListenableWorkerBuilder
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The scheduled sweep takes old pictures and old films alike, and nothing else. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class CapsuleExportCleanupWorkerTest {
    private val context get() = ApplicationProvider.getApplicationContext<Application>()

    @Before fun attachProviderToThisSandbox() {
        val info = checkNotNull(context.packageManager.resolveContentProvider(context.packageName + ".capsuleexport", PackageManager.GET_META_DATA))
        FileProvider().attachInfo(context, info)
    }

    private fun sweep() = runBlocking { TestListenableWorkerBuilder<CapsuleExportCleanupWorker>(context).build().doWork() }

    @Test fun oldPicturesAndFilmsGoAndFreshOnesStay() {
        val old = listOf(CapsuleExportFiles.write(context, byteArrayOf(1)), CapsuleExportFiles.video(context).apply { writeBytes(byteArrayOf(2)) })
        val stale = System.currentTimeMillis() - CapsuleExportFiles.TTL_MILLIS - 1_000
        old.forEach { assertTrue(it.setLastModified(stale)) }
        val folder = old[0].parentFile!!
        // Written past `place`, which would clear the old ones itself.
        val fresh = listOf("png", "mp4").map { File(folder, "remanence-${java.util.UUID.randomUUID()}.$it").apply { writeBytes(byteArrayOf(3)) } }
        val foreign = File(folder, "notes.mp4").apply { writeBytes(byteArrayOf(4)); setLastModified(stale) }
        assertEquals(ListenableWorker.Result.success(), sweep())
        old.forEach { assertFalse(it.name, it.exists()) }
        fresh.forEach { assertTrue(it.name, it.exists()) }
        assertTrue(foreign.exists())
    }

    @Test fun nothingToSweepIsFine() = assertEquals(ListenableWorker.Result.success(), sweep())
}
