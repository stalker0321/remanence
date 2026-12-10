package dev.hryshyn.remanence.core.recognition

import java.util.concurrent.CancellationException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertTrue

/**
 * Regression tests for Block 4 (C-7): native lifecycle and error boundaries
 * in [FrozenLocalizerSession] and [FrozenMatcherS3.Vocabulary].
 */
class AuditBlock4RecognitionTest {

    @org.junit.jupiter.api.BeforeEach
    fun loadNative() {
        try {
            System.loadLibrary("opencv_java4100")
        } catch (error: UnsatisfiedLinkError) {
            val alreadyLoaded = error.message?.contains("already loaded") == true
            org.junit.jupiter.api.Assumptions.assumeTrue(
                alreadyLoaded,
            ) { "desktop OpenCV natives unavailable: $error" }
        }
    }

    private class CountingRuntime(
        private val failure: Throwable? = null,
    ) : FrozenLocalizer.LocalizerRuntime {
        var inferCalls = 0
        var closeCalls = 0

        override fun infer(chw320: FloatArray): FrozenLocalizer.MaskLogits {
            inferCalls++
            failure?.let { throw it }
            return FrozenLocalizer.MaskLogits(FloatArray(320 * 320) { -5f }, 320, 320)
        }

        override fun close() {
            closeCalls++
        }
    }

    @Test
    fun localizerSessionCloseIsIdempotentAndBlocksFurtherInference() {
        val runtime = CountingRuntime()
        val session = FrozenLocalizerSession(runtime)
        val bgr = ByteArray(3 * 64 * 64) { 40 }
        session.close()
        session.close()
        assertEquals(1, runtime.closeCalls)

        val result = session.localize(bgr, 64, 64)
        val unknown = assertIs<FrozenLocalizer.LocalizerResult.Unknown>(result)
        assertEquals(FrozenLocalizer.Reasons.CLOSED, unknown.reason)
        assertEquals(0, runtime.inferCalls)
    }

    @Test
    fun localizerSessionRethrowsCancellationAndFatalErrors() {
        val bgr = ByteArray(3 * 64 * 64) { 40 }
        val cancelSession = FrozenLocalizerSession(CountingRuntime(CancellationException("stop")))
        assertFailsWith<CancellationException> { cancelSession.localize(bgr, 64, 64) }

        val fatalSession = FrozenLocalizerSession(CountingRuntime(AssertionError("fatal")))
        assertFailsWith<AssertionError> { fatalSession.localize(bgr, 64, 64) }

        val runtimeExceptionSession = FrozenLocalizerSession(CountingRuntime(IllegalStateException("transient")))
        val unknown = assertIs<FrozenLocalizer.LocalizerResult.Unknown>(runtimeExceptionSession.localize(bgr, 64, 64))
        assertEquals(FrozenLocalizer.Reasons.RUNTIME, unknown.reason)
    }

    @Test
    fun vocabularyCloseIsIdempotentAndReleasesNativeMat() {
        val centers = FloatArray(4 * 128) { (it % 13) * 0.01f }
        val idf = FloatArray(4) { 1.0f }
        val vocab = FrozenMatcherS3.Vocabulary(centers, idf)
        assertTrue(vocab is AutoCloseable)
        vocab.close()
        vocab.close()
    }
}
