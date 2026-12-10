package dev.hryshyn.remanence

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.ListenableWorker
import androidx.work.testing.TestListenableWorkerBuilder
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.core.recognition.ScanGrantManager
import dev.hryshyn.remanence.pending.PendingRetirementHost
import dev.hryshyn.remanence.pending.PendingRetirementOutbox
import dev.hryshyn.remanence.pending.PendingRetirementPort
import dev.hryshyn.remanence.pending.PendingRetirementSessionGate
import dev.hryshyn.remanence.pending.PendingRetirementWorker
import dev.hryshyn.remanence.pending.PendingRetireOutcome
import dev.hryshyn.remanence.ui.capsule.CapsulePresentationSource
import dev.hryshyn.remanence.ui.capsule.PresentationGrantAuthority
import dev.hryshyn.remanence.ui.capsule.VoiceSound
import dev.hryshyn.remanence.ui.create.MediaTempFiles
import java.io.File
import java.nio.file.Files
import java.time.Duration
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSystemClock

/**
 * Regression tests for Block 4 (C-8, H-Android-1, H-Android-3, M-1):
 * - VoiceSound synchronization, negative-position safety, and post-wipe behavior
 * - MediaTempFiles isolated subdirectory + sweep of dedicated and legacy cache files
 * - PresentationGrantAuthority monotonic elapsedRealtime expiry
 * - PendingRetirementWorker CancellationException propagation & cold-start owner recovery
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class AuditBlock4AppTest {

    @Test
    fun voiceSoundHandlesNegativePositionAndConcurrentWipeSafely() {
        val raw = ByteArray(1024) { (it % 127 + 1).toByte() }
        val sound = VoiceSound(raw)
        val out = ByteArray(64)

        assertEquals(-1, sound.read(-1L, out, 0, out.size))
        assertEquals(64, sound.read(0L, out, 0, out.size))

        val pool = Executors.newFixedThreadPool(2)
        val start = CountDownLatch(1)
        val errors = AtomicInteger(0)
        try {
            val reader = pool.submit {
                start.await()
                val buf = ByteArray(128)
                repeat(500) { i ->
                    try {
                        sound.read((i % 8) * 64L, buf, 0, buf.size)
                    } catch (_: Throwable) {
                        errors.incrementAndGet()
                    }
                }
            }
            val wiper = pool.submit {
                start.await()
                Thread.sleep(1)
                sound.wipe()
            }
            start.countDown()
            reader.get()
            wiper.get()
        } finally {
            pool.shutdownNow()
        }

        assertEquals(0, errors.get())
        assertEquals(0, sound.size)
        assertEquals(-1, sound.read(0L, out, 0, out.size))
        assertTrue(raw.all { it == 0.toByte() })
    }

    @Test
    fun mediaTempFilesCreatesInsideDedicatedDirAndSweepCleansDedicatedAndLegacyOnly() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val voice = MediaTempFiles.create(context, "voice-", ".m4a")
        voice.writeBytes(byteArrayOf(1, 2, 3))
        val video = MediaTempFiles.create(context, "video-", ".mp4")
        video.writeBytes(byteArrayOf(4, 5, 6))

        assertEquals("remanence-media-temp", voice.parentFile?.name)
        assertEquals("remanence-media-temp", video.parentFile?.name)

        // Legacy root cacheDir files + unrelated cache file that must survive
        val legacyVoice = File(context.cacheDir, "voice-legacy.m4a").apply { writeBytes(byteArrayOf(7)) }
        val legacyPoster = File(context.cacheDir, "video-first-frame-legacy.jpg").apply { writeBytes(byteArrayOf(8)) }
        val unrelated = File(context.cacheDir, "keep-me.txt").apply { writeText("ok") }

        MediaTempFiles.sweep(context)

        assertFalse(voice.exists())
        assertFalse(video.exists())
        assertFalse(legacyVoice.exists())
        assertFalse(legacyPoster.exists())
        assertTrue(unrelated.exists())
        unrelated.delete()
    }

    @Test
    fun presentationGrantAuthorityDefaultClockUsesMonotonicElapsedRealtime() {
        val authority = PresentationGrantAuthority()
        val owner = UserId.parseRest("0198f0a0-0000-7000-8000-00000000a001")
        val capsuleId = UUID.fromString("0198f0a0-0000-7000-8000-00000000ca01")
        val grant = authority.issue(
            ownerUserId = owner,
            capsuleId = capsuleId,
            source = CapsulePresentationSource.OUTBOX,
            scanGeneration = 1,
        )
        assertNotNull(authority.resolve(grant.grantId, owner))

        ShadowSystemClock.advanceBy(Duration.ofMillis(ScanGrantManager.DEFAULT_GRANT_LIFETIME_MILLIS + 100L))
        assertNull(authority.resolve(grant.grantId, owner))
    }

    @Test
    fun pendingRetirementWorkerRethrowsCancellationException() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val tmpRoot = Files.createTempDirectory("retire-worker-cancel").toFile()
        try {
            val outbox = PendingRetirementOutbox(tmpRoot, PendingRetirementPort { _, _, _, _, _ ->
                PendingRetireOutcome.Success
            })
            val host = object : PendingRetirementHost {
                override val pendingContext: Context = context
                override val pendingAppScope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
                override val pendingOutbox: PendingRetirementOutbox = outbox
                override val pendingSessionGate: PendingRetirementSessionGate? = null
                override val pendingOwnerId: String? = null
                override val pendingApiBaseUrl: String = "https://isolated.example.test"
                override suspend fun resolvePendingOwnerForWorker(): String? {
                    throw CancellationException("worker stopped")
                }
            }
            val worker = TestListenableWorkerBuilder<PendingRetirementWorker>(context).build().apply {
                testFeatureEnabledOverride = true
                testHostOverride = host
            }
            var caughtCancellation = false
            try {
                worker.doWork()
            } catch (_: CancellationException) {
                caughtCancellation = true
            }
            assertTrue("CancellationException must propagate instead of returning Result.retry()", caughtCancellation)
        } finally {
            tmpRoot.deleteRecursively()
        }
    }

    @Test
    fun pendingRetirementWorkerRecoversOwnerViaColdStartResolver() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val tmpRoot = Files.createTempDirectory("retire-worker-cold").toFile()
        try {
            val outbox = PendingRetirementOutbox(tmpRoot, PendingRetirementPort { _, _, _, _, _ ->
                PendingRetireOutcome.Success
            })
            var resolverCalls = 0
            val host = object : PendingRetirementHost {
                override val pendingContext: Context = context
                override val pendingAppScope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
                override val pendingOutbox: PendingRetirementOutbox = outbox
                override val pendingSessionGate: PendingRetirementSessionGate? = null
                override val pendingOwnerId: String? = null
                override val pendingApiBaseUrl: String = "https://isolated.example.test"
                override suspend fun resolvePendingOwnerForWorker(): String? {
                    resolverCalls++
                    return "0198f0a0-0000-7000-8000-00000000a001"
                }
            }
            val worker = TestListenableWorkerBuilder<PendingRetirementWorker>(context).build().apply {
                testFeatureEnabledOverride = true
                testHostOverride = host
            }
            val result = worker.doWork()
            assertEquals(1, resolverCalls)
            assertEquals(ListenableWorker.Result.success(), result)
        } finally {
            tmpRoot.deleteRecursively()
        }
    }
}
