package dev.hryshyn.remanence.capture

import android.content.Context
import android.util.Size
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.view.PreviewView
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.LifecycleOwner

/**
 * FIX-STATE-08: THE testable camera driver boundary. The Compose layer owns
 * permission and composition; everything the hardware does - binding the
 * preview, delivering exactly one still, reporting failures, releasing use
 * cases - travels through this port. JVM/Robolectric tests inject a fake
 * adapter that excites the SAME production callbacks the real CameraX
 * adapter would, so transition tests exercise production wiring instead of
 * calling ViewModel methods directly.
 */
interface StillCameraAdapter {

    /** Renders the live preview surface inside the capture surface. */
    val preview: @Composable (Modifier) -> Unit

    /**
     * Binds preview + still-capture use cases. [onReady] fires once the
     * preview is live; [onError] reports an unrecoverable setup failure.
     */
    fun bind(onReady: () -> Unit, onError: (String) -> Unit)

    /**
     * Focuses/meters once, then takes exactly one still. Raw JPEG bytes travel
     * only through [onDelivered]; nothing is stored by the adapter.
     */
    fun captureStill(onDelivered: (ByteArray) -> Unit, onError: (String) -> Unit)

    /**
     * FIX-STATE-04: releases every bound use case. After release, pending or
     * later bind/capture callbacks must be inert - never delivered anywhere.
     */
    fun release()

    /**
     * Optional live viewfinder guidance. When a host calls this BEFORE [bind],
     * the adapter feeds throttled [LiveScanFrameSignals] (main thread) from a
     * background analyzer; the one-still capture path is unaffected. Adapters
     * without live frames (tests, fakes) ignore it. [ports] connect the card
     * finder and the frame reader; both run on the analysis thread.
     */
    fun enableLiveGuidance(ports: LiveScanPorts, onSignals: (LiveScanFrameSignals) -> Unit) = Unit

    /** What the viewfinder shows right now, to stay on screen while the still is processed. Main thread. */
    fun freezePreview(): android.graphics.Bitmap? = null

    /** The part of the last delivered still the viewfinder showed; set before the still is delivered. */
    val stillWindow: FrameWindow get() = FrameWindow.WHOLE
}

/** Internal factory used only to stitch the adapter to a real binding in JVM tests. */
internal fun interface CameraXBindingFactory {
    fun create(
        context: Context,
        lifecycleOwner: LifecycleOwner,
        previewView: PreviewView,
        imageCapture: ImageCapture,
        onBound: () -> Unit,
        onError: (String) -> Unit,
    ): CameraXBinding
}

/**
 * Production adapter over [CameraXPreviewBinder]. The host composes [preview]
 * FIRST (which creates the PreviewView), then calls [bind]. One instance
 * serves ONE binding cycle: after [release] every late CameraX callback is
 * dropped instead of reaching a dead capture attempt.
 */
class CameraXStillCameraAdapter(
    private val context: Context,
    private val lifecycleOwner: LifecycleOwner,
) : StillCameraAdapter {

    private val imageCapture: ImageCapture = CameraXPreviewBinder.createImageCapture()

    private var bindingFactory: CameraXBindingFactory = CameraXBindingFactory {
        factoryContext,
        factoryLifecycleOwner,
        factoryPreviewView,
        factoryImageCapture,
        factoryOnBound,
        factoryOnError,
        ->
        CameraXPreviewBinder.bind(
            context = factoryContext,
            lifecycleOwner = factoryLifecycleOwner,
            previewView = factoryPreviewView,
            imageCapture = factoryImageCapture,
            onBound = factoryOnBound,
            onError = factoryOnError,
            imageAnalysis = liveAnalysis,
        )
    }

    internal constructor(
        context: Context,
        lifecycleOwner: LifecycleOwner,
        bindingFactory: CameraXBindingFactory,
    ) : this(context, lifecycleOwner) {
        this.bindingFactory = bindingFactory
    }

    @Volatile
    private var released = false

    private var liveAnalysis: ImageAnalysis? = null
    private var analysisExecutor: java.util.concurrent.ExecutorService? = null

    @Volatile
    private var previewView: PreviewView? = null

    private var binding: CameraXBinding? = null

    override val preview: @Composable (Modifier) -> Unit = { modifier ->
        AndroidView(
            factory = { ctx -> PreviewView(ctx).also { previewView = it } },
            modifier = modifier,
        )
    }

    override fun bind(onReady: () -> Unit, onError: (String) -> Unit) {
        if (released) return
        val view = requireNotNull(previewView) { "preview must be composed before bind()" }
        binding = bindingFactory.create(
            context = context,
            lifecycleOwner = lifecycleOwner,
            previewView = view,
            imageCapture = imageCapture,
            onBound = { if (!released) onReady() },
            onError = { reason -> if (!released) onError(reason) },
        )
    }

    override fun captureStill(onDelivered: (ByteArray) -> Unit, onError: (String) -> Unit) {
        if (released) return
        val activeBinding = binding ?: return
        if (!activeBinding.beginCapture()) return
        try {
            activeBinding.captureOneStill(
                onDelivered = { bytes -> if (!released) onDelivered(bytes) },
                onError = { reason -> if (!released) onError(reason) },
                onWindow = { stillWindow = it },
            )
        } catch (failure: Throwable) {
            activeBinding.finishCapture()
            throw failure
        }
    }

    override var stillWindow: FrameWindow = FrameWindow.WHOLE
        private set

    override fun freezePreview(): android.graphics.Bitmap? =
        if (released) null else runCatching { previewView?.bitmap }.getOrNull()

    override fun enableLiveGuidance(ports: LiveScanPorts, onSignals: (LiveScanFrameSignals) -> Unit) {
        if (released || liveAnalysis != null) return
        val executor = java.util.concurrent.Executors.newSingleThreadExecutor()
        val main = android.os.Handler(android.os.Looper.getMainLooper())
        val analysis = ImageAnalysis.Builder()
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            // Enough pixels for matching (it works at 960); frames that are skipped cost no conversion.
            .setResolutionSelector(
                ResolutionSelector.Builder()
                    .setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
                    .setResolutionStrategy(
                        ResolutionStrategy(Size(1280, 960), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER),
                    )
                    .build(),
            )
            .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888)
            .build()
        analysis.setAnalyzer(
            executor,
            LiveScanFrameAnalyzer(ports = ports, onSignals = { signals ->
                main.post { if (!released) onSignals(signals) }
            }),
        )
        analysisExecutor = executor
        liveAnalysis = analysis
    }

    override fun release() {
        if (released) return
        released = true
        liveAnalysis?.clearAnalyzer()
        analysisExecutor?.shutdown()
        liveAnalysis = null
        analysisExecutor = null
        binding?.release()
        binding = null
    }
}
