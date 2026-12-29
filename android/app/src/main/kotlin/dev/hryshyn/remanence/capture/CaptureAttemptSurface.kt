package dev.hryshyn.remanence.capture

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import dev.hryshyn.remanence.ui.hold.HoldButton as Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import dev.hryshyn.remanence.ui.hold.HoldSecondaryButton as OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.hryshyn.remanence.BuildConfig
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.recognition.QualityReason
import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.rememberRemanenceHaptics

/**
 * Preview height budget for one capture attempt. The surface uses the largest
 * practical portrait frame (about 65--68% of the display height) and leaves
 * the existing scrollable flow layouts responsible for reaching the status,
 * shutter, and recovery actions on short phones.
 */
val CAPTURE_PREVIEW_MAX_HEIGHT = 520.dp

/**
 * FIX-STATE-09: THE deterministic nonzero floor of the camera area. A bare
 * `heightIn(max)` lets the hosted PreviewView measure to zero height; the
 * floor guarantees an always-visible viewfinder on every screen size while
 * the scrollable flow layouts keep recovery panels reachable below it.
 */
val CAPTURE_PREVIEW_MIN_HEIGHT = 180.dp

/** Width/height used by the responsive capture frame on portrait displays. */
private const val PORTRAIT_PREVIEW_ASPECT_RATIO = 3f / 4f

/** Width/height used by the responsive capture frame on landscape displays. */
private const val LANDSCAPE_PREVIEW_ASPECT_RATIO = 4f / 3f

private const val PORTRAIT_PREVIEW_HEIGHT_FRACTION = 0.68f

internal data class CapturePreviewSize(
    val width: Dp,
    val height: Dp,
)

internal fun capturePreviewMaxHeight(screenHeight: Dp): Dp {
    require(screenHeight > 0.dp)
    return maxOf(
        CAPTURE_PREVIEW_MIN_HEIGHT,
        minOf(CAPTURE_PREVIEW_MAX_HEIGHT, screenHeight * PORTRAIT_PREVIEW_HEIGHT_FRACTION),
    )
}

/**
 * The camera frame always spans the full width (no side bars, owner
 * 13 December 2026); its height follows the display-oriented ratio until the
 * height cap binds, and then the frame is simply shorter. The preview fills it
 * centre-cropped and the still is cropped to the same view port, so what the
 * frame shows is what is captured.
 */
internal fun capturePreviewSize(
    maxWidth: Dp,
    effectiveMaxHeight: Dp,
    targetAspectRatio: Float,
): CapturePreviewSize {
    require(maxWidth > 0.dp)
    require(effectiveMaxHeight > 0.dp)
    require(targetAspectRatio > 0f)

    val lowerBound = minOf(CAPTURE_PREVIEW_MIN_HEIGHT, effectiveMaxHeight)
    val desiredHeight = maxWidth / targetAspectRatio
    val height = desiredHeight.coerceIn(lowerBound, effectiveMaxHeight)
    return CapturePreviewSize(width = maxWidth, height = height)
}

/**
 * FIX-STATE-01/04: THE shared production rendering of one capture attempt.
 * It renders exclusively from the authoritative [CaptureAttemptController]:
 *
 * - Processing is always shown while the pipeline runs;
 * - Rejected shows the reasons INSTEAD of the camera plus a real Retake
 *   action; repeating an identical rejection still works because terminal
 *   payloads carry distinct monotonic attempt ids;
 * - Failed shows a display-safe message plus the same Retake action;
 * - the camera adapter lives exactly one binding cycle
 *   ([CaptureAttemptController.bindEpoch]) and is released on dispose or
 *   step transition; late hardware callbacks are inert after release;
 *   its preview composes in the SAME commit that creates it and bind()
 *   only runs after that commit, so the hosted PreviewView always exists;
 * - permission recovery (ask again / settings note) stays available.
 *
 * The [adapterFactory] seam lets tests drive the same production callbacks
 * without camera hardware (FIX-STATE-08).
 */
@Composable
fun CaptureAttemptSurface(
    controller: CaptureAttemptController,
    shutterTag: String,
    retakeTag: String,
    onBeginAttempt: () -> Boolean,
    onDelivered: (ByteArray) -> Unit,
    onRetake: () -> Unit,
    modifier: Modifier = Modifier,
    adapterFactory: (() -> StillCameraAdapter)? = null,
    /**
     * Capture-once display frame for the Processing phase. When non-null the
     * surface holds THIS still; when null a neutral fallback shows the same
     * status with no live preview. Either way the camera releases on accept
     * and no second capture can fire. Defaults to null so callers without a
     * decoded frame keep a safe fallback.
     */
    processingStill: ImageBitmap? = null,
    /**
     * FIX-STATE-08: when true (production), the surface resolves the system
     * camera permission itself on attach; tests set false and resolve the
     * controller's permission explicitly.
     */
    requestPermissionOnAttach: Boolean = true,
    /** Sender layout can budget the camera from its actual remaining pane. */
    previewMaxHeight: Dp? = null,
    /** A caller-owned progression label; null preserves the scan shutter. */
    shutterLabel: String? = null,
    /** Sender instructions live above the camera in the frozen layout. */
    showGuideInstruction: Boolean = true,
    /** Receiver scan: one calm live hint line over the viewfinder. */
    liveGuidance: Boolean = false,
    /**
     * When true, the surface never raises the system camera dialog by itself:
     * the user asks for the camera with an explicit action. Used when another
     * way in (a card code) exists, so nobody is forced through the dialog.
     */
    manualPermissionRequest: Boolean = false,
    /** The card finder and, for a scan, the reader of live frames. */
    livePorts: LiveScanPorts = LiveScanPorts(),
    /** Where the viewfinder is, and which part of the coming still it showed; told before the still is delivered. */
    onPhotoPlace: (PhotoPlace) -> Unit = {},
) {
    val context = LocalContext.current
    val captureTimeoutCopy = stringResource(R.string.create_audit_capture_timeout)
    val capturePhase = controller.phase
    val captureAttemptId = controller.attemptId
    LaunchedEffect(controller, capturePhase, captureAttemptId) {
        if (capturePhase == CaptureAttemptPhase.Capturing) {
            kotlinx.coroutines.delay(20_000L)
            controller.expireStillCapture(captureAttemptId, captureTimeoutCopy)
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        controller.onPermissionResolved(
            resolveCapturePermissionStep(
                granted = granted,
                shouldShowRationale = cameraAskAgainPossible(context),
            ),
        )
    }

    val settingsLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) {
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        if (granted && controller.permission != CapturePermissionStep.Granted) {
            // A denied camera has no live attempt. Re-enter through the same
            // permission and binding transitions; never manufacture Ready.
            controller.reset()
            controller.onPermissionResolved(CapturePermissionStep.Granted)
        }
    }

    LaunchedEffect(controller) {
        if (requestPermissionOnAttach && controller.permission == CapturePermissionStep.NotRequested) {
            val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
            if (granted) {
                controller.onPermissionResult(granted = true, canAskAgain = false)
            } else if (!manualPermissionRequest) {
                permissionLauncher.launch(Manifest.permission.CAMERA)
            }
        }
    }

    Column(modifier = modifier.fillMaxWidth()) {
        when (controller.permission) {
            CapturePermissionStep.NotRequested -> if (manualPermissionRequest) {
                // The camera's own frame, dark, with the one way to turn it on: nothing moves once it starts.
                CaptureFrame(frameTag = "capture_permission_frame", previewMaxHeight = previewMaxHeight) {
                    Column(
                        modifier = Modifier.align(Alignment.Center).padding(horizontal = 24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(
                            stringResource(R.string.hold_capture_permission_needed),
                            color = Color.White,
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.testTag("capture_permission_progress"),
                        )
                        Spacer(Modifier.height(14.dp))
                        Button(
                            onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) },
                            modifier = Modifier.testTag("capture_permission_manual_allow"),
                        ) { Text(stringResource(R.string.scan_camera_allow_manual)) }
                    }
                }
            } else {
                Text(
                    stringResource(R.string.hold_capture_permission_needed),
                    modifier = Modifier.testTag("capture_permission_progress"),
                )
            }

            CapturePermissionStep.DeniedRetryable -> Column {
                Text(stringResource(R.string.hold_capture_permission_denied_title))
                Spacer(Modifier.height(4.dp))
                Text(stringResource(R.string.hold_capture_permission_denied_body))
                Spacer(Modifier.height(8.dp))
                Button(onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) }) {
                    Text(stringResource(R.string.hold_capture_permission_allow))
                }
            }

            CapturePermissionStep.PermanentlyDenied -> Column {
                Text(
                    stringResource(R.string.hold_capture_permission_blocked_title),
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.testTag("capture_permanently_denied"),
                )
                Spacer(Modifier.height(4.dp))
                Text(stringResource(R.string.hold_capture_permission_blocked_body))
                Spacer(Modifier.height(8.dp))
                OutlinedButton(onClick = {
                    settingsLauncher.launch(android.content.Intent(
                        android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        android.net.Uri.parse("package:${context.packageName}"),
                    ))
                }, modifier = Modifier.testTag("capture_open_settings")) { Text(stringResource(R.string.hold_capture_open_settings)) }
            }

            CapturePermissionStep.Granted -> GrantedAttemptContent(
                controller = controller,
                shutterTag = shutterTag,
                retakeTag = retakeTag,
                onBeginAttempt = onBeginAttempt,
                onDelivered = onDelivered,
                onRetake = onRetake,
                adapterFactory = adapterFactory,
                processingStill = processingStill,
                previewMaxHeight = previewMaxHeight,
                shutterLabel = shutterLabel,
                showGuideInstruction = showGuideInstruction,
                liveGuidance = liveGuidance,
                livePorts = livePorts,
                onPhotoPlace = onPhotoPlace,
            )
        }
    }
}

@Composable
private fun GrantedAttemptContent(
    controller: CaptureAttemptController,
    shutterTag: String,
    retakeTag: String,
    onBeginAttempt: () -> Boolean,
    onDelivered: (ByteArray) -> Unit,
    onRetake: () -> Unit,
    adapterFactory: (() -> StillCameraAdapter)?,
    processingStill: ImageBitmap?,
    previewMaxHeight: Dp?,
    shutterLabel: String?,
    showGuideInstruction: Boolean,
    liveGuidance: Boolean,
    livePorts: LiveScanPorts,
    onPhotoPlace: (PhotoPlace) -> Unit,
) {
    // The last picture of the viewfinder and the brackets on it: they stay
    // while the still is processed, so nothing goes blank in between.
    val live = remember(controller.bindEpoch) { FrozenViewfinder() }
    DisposableEffect(live) { onDispose { live.clear() } }
    // Once per camera cycle; a rotation over the same message is not another rejection.
    val haptics = rememberRemanenceHaptics()
    var feltEpoch by rememberSaveable { mutableStateOf(-1L) }
    val askingRetake = controller.phase is CaptureAttemptPhase.Rejected || controller.phase is CaptureAttemptPhase.Failed
    LaunchedEffect(askingRetake, controller.bindEpoch) {
        if (askingRetake && feltEpoch != controller.bindEpoch) {
            feltEpoch = controller.bindEpoch
            haptics.perform(HapticCue.Reject)
        }
    }
    when (val phase = controller.phase) {
        is CaptureAttemptPhase.Rejected -> TerminalPanel(
            reasons = phase.reasons,
            diagnostic = phase.diagnostic,
            failedMessage = null,
            retakeTag = retakeTag,
            onRetake = onRetake,
        )

        is CaptureAttemptPhase.Failed -> TerminalPanel(
            reasons = emptySet(),
            diagnostic = null,
            failedMessage = phase.message,
            retakeTag = retakeTag,
            onRetake = onRetake,
        )

        CaptureAttemptPhase.Accepted -> Text(
            stringResource(R.string.hold_capture_accepted),
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.testTag("capture_accepted_status"),
        )

        // Capture-once: the accepted frame is held while the pipeline runs.
        // LivePreviewContent is NOT composed here, so its adapter disposes
        // and the camera releases the moment capture is accepted — also when
        // the frame proved undecodable (neutral fallback, same release). No
        // shutter action exists in this state, so no second capture can fire.
        CaptureAttemptPhase.Processing ->
            ProcessingContent(live = live, still = processingStill, shutterTag = shutterTag,
                previewMaxHeight = previewMaxHeight, shutterLabel = shutterLabel)

        else -> LivePreviewContent(
            controller = controller,
            phase = phase,
            shutterTag = shutterTag,
            onBeginAttempt = onBeginAttempt,
            onDelivered = onDelivered,
            adapterFactory = adapterFactory,
            previewMaxHeight = previewMaxHeight,
            shutterLabel = shutterLabel,
            showGuideInstruction = showGuideInstruction,
            liveGuidance = liveGuidance,
            livePorts = livePorts,
            onPhotoPlace = onPhotoPlace,
            live = live,
        )
    }
}

/** What the viewfinder showed last, for the moment between the shutter and the answer. */
private class FrozenViewfinder {
    var picture by mutableStateOf<android.graphics.Bitmap?>(null)
    var card by mutableStateOf<LiveCard?>(null)

    /** Erased, not recycled: a last frame may still be drawing it. */
    fun clear() {
        clearCaptureDisplayStill(picture)
        picture = null
        card = null
    }
}

@Composable
private fun LivePreviewContent(
    controller: CaptureAttemptController,
    phase: CaptureAttemptPhase?,
    shutterTag: String,
    onBeginAttempt: () -> Boolean,
    onDelivered: (ByteArray) -> Unit,
    adapterFactory: (() -> StillCameraAdapter)?,
    previewMaxHeight: Dp?,
    shutterLabel: String?,
    showGuideInstruction: Boolean,
    liveGuidance: Boolean,
    livePorts: LiveScanPorts,
    onPhotoPlace: (PhotoPlace) -> Unit,
    live: FrozenViewfinder,
) {
    val context = LocalContext.current
    val haptics = rememberRemanenceHaptics()
    val lifecycleOwner = LocalLifecycleOwner.current

    // Calm live hint: raw per-frame readings pass through a 500 ms hysteresis
    // so the single visible line never flickers. Restarts with each adapter.
    val stabilizer = remember(adapterEpochKey(controller)) { LiveScanGuidanceStabilizer() }
    var hint by remember(stabilizer) { mutableStateOf(LiveScanGuidance.SEARCHING) }
    val thresholds = remember { LiveScanFrameAnalyzer.thresholds() }

    // First-camera-entry crash fix: THE ADAPTER EXISTS DURING COMPOSITION,
    // created exactly once per binding epoch (plus context/lifecycle owner).
    // The factory lambda itself is deliberately NOT a remember key: callers
    // may pass a fresh lambda identity on every recomposition, and keying on
    // it would churn adapters. The epoch is the sole binding-cycle key.
    val realFactory: () -> StillCameraAdapter =
        adapterFactory ?: { CameraXStillCameraAdapter(context, lifecycleOwner) }
    val adapter = remember(context, lifecycleOwner, controller.bindEpoch) { realFactory() }

    // Releases EXACTLY this adapter when the epoch replaces it or this
    // content leaves composition; late hardware callbacks stay inert by
    // the adapter's own release contract.
    DisposableEffect(adapter) {
        onDispose { adapter.release() }
    }

    // Binds ONLY from an effect that runs after the composition commit that
    // composed adapter.preview below, so the hosted PreviewView already
    // exists - CameraXStillCameraAdapter.bind() requires it.
    LaunchedEffect(adapter) {
        val phaseAtBind = controller.phase
        val allowAlreadyReady = phaseAtBind is CaptureAttemptPhase.Ready
        if (!allowAlreadyReady && phaseAtBind !is CaptureAttemptPhase.Binding) return@LaunchedEffect
        val callbackToken = controller.currentBindingCallbackToken()
        if (liveGuidance) {
            // Debug builds: a content-free census of how often each raw state
            // came up, every 20 frames, for the first few minutes of a camera.
            val census = IntArray(LiveScanGuidance.entries.size)
            val sharpness = ArrayList<Double>(20)
            var frames = 0
            adapter.enableLiveGuidance(livePorts) { signals ->
                live.card = signals.card
                val raw = classifyLiveScanFrame(signals, thresholds)
                hint = stabilizer.offer(raw, android.os.SystemClock.elapsedRealtime())
                if (!dev.hryshyn.remanence.BuildConfig.DEBUG) return@enableLiveGuidance
                census[raw.ordinal]++
                // The census stops logging after 400 frames; stop collecting with it.
                if (frames < 400 && signals.detectedAreaRatio != null) sharpness += signals.laplacianVariance
                if (++frames % 20 == 0 && frames <= 400) {
                    android.util.Log.i("LiveScan", "raw " + LiveScanGuidance.entries.joinToString(" ") {
                        "${it.name.lowercase()}=${census[it.ordinal]}"
                    } + " shown=${hint.name.lowercase()} sharp=" +
                        (sharpness.sorted().getOrNull(sharpness.size / 2)?.toInt() ?: "-"))
                    census.fill(0)
                    sharpness.clear()
                }
            }
        }
        adapter.bind(
            // The token makes a callback queued across reset/re-entry inert,
            // while current binding violations remain loud in the controller.
            onReady = { controller.onPreviewBound(callbackToken, allowAlreadyReady) },
            onError = { reason -> controller.onBindFailed(callbackToken, reason, allowAlreadyReady) },
        )
    }

    var bounds by remember { mutableStateOf<ViewfinderBounds?>(null) }
    val tellPlace by androidx.compose.runtime.rememberUpdatedState(onPhotoPlace)
    Column {
        CaptureFrame(
            frameTag = "capture_preview",
            previewMaxHeight = previewMaxHeight,
            onPlaced = { placed ->
                bounds = placed
                // A frame read without the shutter is exactly the visible picture.
                tellPlace(PhotoPlace(placed))
            },
        ) {
            // Composed in the SAME commit that created the adapter, before
            // the bind effect runs, so the hosted PreviewView always exists.
            adapter.preview(Modifier.matchParentSize())
            LiveBrackets(
                live.card,
                ready = liveGuidance && hint == LiveScanGuidance.READY,
                Modifier.matchParentSize(),
            )
            if (liveGuidance) LiveGuidanceLine(
                hint,
                Modifier.align(Alignment.TopCenter),
            )
            // The live hint already says how to frame the card; the static line is for the sender's capture.
            if (showGuideInstruction && !liveGuidance) Text(
                stringResource(R.string.hold_capture_guide_instruction),
                style = MaterialTheme.typography.bodySmall,
                color = Color.White,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .background(Color.Black.copy(alpha = 0.70f))
                    .padding(horizontal = 4.dp, vertical = 2.dp)
                    .testTag("postcard_guide_instruction"),
            )
        }
        Spacer(Modifier.height(if (shutterLabel != null) 18.dp else 16.dp))
        when (phase) {
            CaptureAttemptPhase.Binding ->
                Text(
                    stringResource(R.string.hold_capture_binding),
                    modifier = Modifier.testTag("capture_binding_status"),
                )

            CaptureAttemptPhase.Ready -> ShutterButton(
                tag = shutterTag,
                enabled = true,
                label = shutterLabel,
                onClick = {
                    if (onBeginAttempt()) {
                        haptics.perform(HapticCue.Shutter)
                        val expectedAttemptId = controller.attemptId
                        adapter.captureStill(
                            onDelivered = { bytes ->
                                if (controller.attemptId == expectedAttemptId &&
                                    controller.phase == CaptureAttemptPhase.Capturing) {
                                    live.picture = adapter.freezePreview()
                                    bounds?.let { tellPlace(PhotoPlace(it, adapter.stillWindow)) }
                                    onDelivered(bytes)
                                } else bytes.fill(0)
                            },
                            onError = { reason ->
                                controller.expireStillCapture(expectedAttemptId, reason)
                            },
                        )
                    }
                },
            )

            CaptureAttemptPhase.Capturing -> Column {
                Text(
                    stringResource(R.string.hold_capture_capturing),
                    modifier = Modifier.testTag("capture_capturing_status"),
                )
                Spacer(Modifier.height(8.dp))
                ShutterButton(tag = shutterTag, enabled = false, label = shutterLabel, onClick = {})
            }

            // Processing never reaches the live preview: GrantedAttemptContent
            // routes it to ProcessingContent (still or neutral fallback).
            else -> Unit
        }
    }
}

/**
 * FIX-STATE-09: the viewfinder area is DETERMINISTIC - it follows the
 * display orientation, preserves its 3:4 portrait (or 4:3 landscape)
 * shape when the height cap binds, and keeps the shutter reachable on
 * short phones. Shared by the live preview and the capture-once still so
 * both fill the exact same frame. [frameTag] identifies the frame node;
 * the still passes null so preview-absence assertions stay meaningful.
 */
@Composable
private fun CaptureFrame(
    frameTag: String?,
    previewMaxHeight: Dp? = null,
    onPlaced: ((ViewfinderBounds) -> Unit)? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val cornerPx = with(androidx.compose.ui.platform.LocalDensity.current) { VIEWFINDER_CORNER.toPx() }
    val configuration = LocalConfiguration.current
    val screenHeight = configuration.screenHeightDp.dp
    val effectiveMax = previewMaxHeight?.coerceAtLeast(1.dp) ?: capturePreviewMaxHeight(screenHeight)
    BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
        val targetAspectRatio = if (configuration.screenWidthDp < configuration.screenHeightDp) {
            PORTRAIT_PREVIEW_ASPECT_RATIO
        } else {
            LANDSCAPE_PREVIEW_ASPECT_RATIO
        }
        val preview = capturePreviewSize(
            maxWidth = maxWidth,
            effectiveMaxHeight = effectiveMax,
            targetAspectRatio = targetAspectRatio,
        )
        // Dark until the first camera frame arrives, never a grey card around it.
        Box(
            modifier = Modifier
                .width(preview.width)
                .height(preview.height)
                .then(if (onPlaced == null) Modifier else Modifier.onGloballyPositioned { at ->
                    val origin = at.positionInRoot()
                    onPlaced(ViewfinderBounds(origin.x, origin.y, origin.x + at.size.width, origin.y + at.size.height, cornerPx))
                })
                .clip(RoundedCornerShape(VIEWFINDER_CORNER))
                .background(VIEWFINDER_DARK)
                .then(if (frameTag != null) Modifier.testTag(frameTag) else Modifier),
            content = content,
        )
    }
}

/**
 * Capture-once Processing surface: the viewfinder's last picture stays where
 * it was with the brackets on it, so the shutter never blanks the screen; a
 * decoded still is the second choice, and without either the frame stays as
 * dark as before the camera's first picture. Either way the camera
 * is released (the preview is not composed), the phone-may-move copy shows,
 * and no capture action exists, so exactly one still was taken. The bitmap
 * is display-only: it never reaches the recognition pipeline, which keeps
 * using the delivered JPEG bytes from the same capture.
 */
@Composable
private fun ProcessingContent(
    live: FrozenViewfinder,
    still: ImageBitmap?,
    shutterTag: String,
    previewMaxHeight: Dp?,
    shutterLabel: String?,
) {
    Column {
        CaptureFrame(frameTag = null, previewMaxHeight = previewMaxHeight) {
            val picture = live.picture
            if (picture != null) {
                Image(
                    bitmap = remember(picture) { picture.asImageBitmap() },
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.matchParentSize().testTag("capture_frozen_viewfinder"),
                )
                LiveBrackets(live.card, ready = live.card?.locked == true, Modifier.matchParentSize())
            } else if (still != null) {
                // Fills the guaranteed area exactly like the live preview did.
                Image(
                    bitmap = still,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.matchParentSize().testTag("capture_processing_still"),
                )
            } else {
                // ProcessingStatus below owns the single progress indicator.
                Box(Modifier.matchParentSize().testTag("capture_processing_neutral"))
            }
        }
        Spacer(Modifier.height(8.dp))
        Text(
            stringResource(R.string.hold_scan_still_hold),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.testTag("capture_still_hold_copy"),
        )
        Spacer(Modifier.height(8.dp))
        ProcessingStatus(shutterTag, shutterLabel)
    }
}

private val VIEWFINDER_CORNER = 18.dp
private val VIEWFINDER_DARK = Color(0xFF23262F)

private fun adapterEpochKey(controller: CaptureAttemptController): Long = controller.bindEpoch

/** The one quiet hint line. Stabilized upstream, so it only ever changes calmly. */
@Composable
private fun LiveGuidanceLine(hint: LiveScanGuidance, modifier: Modifier = Modifier) {
    val text = stringResource(
        when (hint) {
            LiveScanGuidance.SEARCHING -> R.string.scan_live_hint_searching
            LiveScanGuidance.TOO_FAR -> R.string.scan_live_hint_closer
            LiveScanGuidance.TOO_CLOSE -> R.string.scan_live_hint_farther
            LiveScanGuidance.HOLD_STEADY -> R.string.scan_live_hint_steady
            LiveScanGuidance.GLARE -> R.string.scan_live_hint_glare
            LiveScanGuidance.READY -> R.string.scan_live_hint_ready
        },
    )
    // One calm pill at the top of the frame: a small glyph for the kind of advice, then the advice.
    androidx.compose.foundation.layout.Row(
        modifier = modifier
            .padding(top = 14.dp)
            .background(Color(0xCC1F2129), RoundedCornerShape(50))
            .padding(start = 12.dp, end = 14.dp, top = 8.dp, bottom = 8.dp)
            .testTag("scan_live_hint"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        LiveHintGlyph(hint)
        Spacer(Modifier.width(8.dp))
        Text(text, style = MaterialTheme.typography.bodyMedium, color = Color.White)
    }
}

/** The hint's glyph: corners (find the card), a tick (ready), inward arrows (closer), a sun (glare), a pause (hold still). */
@Composable
private fun LiveHintGlyph(hint: LiveScanGuidance) {
    val tint = if (hint == LiveScanGuidance.READY) LIVE_READY_WARM else Color.White
    Canvas(Modifier.size(16.dp)) {
        val u = size.width / 16f
        val stroke = Stroke(width = 1.6f * u, cap = androidx.compose.ui.graphics.StrokeCap.Round,
            join = androidx.compose.ui.graphics.StrokeJoin.Round)
        fun line(vararg points: Float) {
            val path = androidx.compose.ui.graphics.Path()
            path.moveTo(points[0] * u, points[1] * u)
            var i = 2
            while (i < points.size) { path.lineTo(points[i] * u, points[i + 1] * u); i += 2 }
            drawPath(path, tint, style = stroke)
        }
        when (hint) {
            LiveScanGuidance.SEARCHING -> {
                line(2f, 5.5f, 2f, 2f, 5.5f, 2f); line(10.5f, 2f, 14f, 2f, 14f, 5.5f)
                line(2f, 10.5f, 2f, 14f, 5.5f, 14f); line(10.5f, 14f, 14f, 14f, 14f, 10.5f)
            }
            LiveScanGuidance.READY -> line(2.5f, 8.5f, 6.5f, 12.5f, 13.5f, 4f)
            LiveScanGuidance.TOO_FAR -> { line(2f, 2f, 6.5f, 6.5f); line(6.5f, 3f, 6.5f, 6.5f, 3f, 6.5f)
                line(14f, 14f, 9.5f, 9.5f); line(9.5f, 13f, 9.5f, 9.5f, 13f, 9.5f) }
            LiveScanGuidance.GLARE -> {
                drawCircle(tint, radius = 3f * u, style = stroke)
                for (k in 0 until 8) {
                    val a = Math.toRadians(k * 45.0)
                    val c = kotlin.math.cos(a).toFloat(); val s2 = kotlin.math.sin(a).toFloat()
                    line(8f + 5.2f * c, 8f + 5.2f * s2, 8f + 7f * c, 8f + 7f * s2)
                }
            }
            LiveScanGuidance.TOO_CLOSE -> { line(6.5f, 6.5f, 2f, 2f); line(2f, 5.5f, 2f, 2f, 5.5f, 2f)
                line(9.5f, 9.5f, 14f, 14f); line(14f, 10.5f, 14f, 14f, 10.5f, 14f) }
            LiveScanGuidance.HOLD_STEADY -> { line(5.5f, 3f, 5.5f, 13f); line(10.5f, 3f, 10.5f, 13f) }
        }
    }
}

@Composable
private fun ShutterButton(tag: String, enabled: Boolean, onClick: () -> Unit, label: String? = null) {
    Button(onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).testTag(tag)) {
        if (label == null) {
            // The receiver's one action: a camera, then "scan".
            Canvas(Modifier.size(18.dp)) {
                val u = size.width / 18f
                val stroke = Stroke(width = 1.6f * u, join = androidx.compose.ui.graphics.StrokeJoin.Round)
                val body = androidx.compose.ui.graphics.Path().apply {
                    moveTo(2f * u, 6f * u); lineTo(5.5f * u, 6f * u); lineTo(7f * u, 3.5f * u); lineTo(11f * u, 3.5f * u)
                    lineTo(12.5f * u, 6f * u); lineTo(16f * u, 6f * u); lineTo(16f * u, 15f * u); lineTo(2f * u, 15f * u); close()
                }
                drawPath(body, Color.White, style = stroke)
                drawCircle(Color.White, radius = 3f * u, center = androidx.compose.ui.geometry.Offset(9f * u, 10.3f * u), style = stroke)
            }
            Spacer(Modifier.width(10.dp))
        }
        Text(label ?: stringResource(R.string.hold_capture_shutter),
            modifier = if (label != null) Modifier.weight(1f) else Modifier)
        if (label != null) Text("→", style = MaterialTheme.typography.titleLarge)
    }
}

@Composable
private fun ProcessingStatus(shutterTag: String, shutterLabel: String?) {
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            CircularProgressIndicator(
                strokeWidth = 2.dp,
                modifier = Modifier.testTag("capture_processing_spinner"),
            )
            Spacer(Modifier.width(8.dp))
            Text(stringResource(R.string.hold_capture_processing), modifier = Modifier.testTag("capture_processing_status"))
        }
        Spacer(Modifier.height(8.dp))
        ShutterButton(tag = shutterTag, enabled = false, label = shutterLabel, onClick = {})
    }
}

/**
 * FIX-STATE-04: rejection/failure REPLACE the camera so nothing hides under a
 * large preview; the Retake action is real, visible, and always reachable.
 */
@Composable
private fun TerminalPanel(
    reasons: Set<QualityReason>,
    diagnostic: CaptureDiagnostic?,
    failedMessage: String?,
    retakeTag: String,
    onRetake: () -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth().testTag("capture_terminal_panel")) {
        if (reasons.isNotEmpty()) {
            // The panel owns the single real Retake action.
            QualityRejectionPanel(
                reasons = reasons,
                diagnostic = diagnostic,
                onRecapture = onRetake,
                recaptureTag = retakeTag,
            )
        } else {
            Text(
                text = stringResource(R.string.hold_capture_failed_title),
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.testTag("capture_failed_header"),
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = stringResource(R.string.hold_capture_failed_body),
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.testTag("capture_failed_message"),
            )
            if (BuildConfig.DEBUG) {
                failedMessage?.let {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = it,
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.testTag("capture_debug_failure_message"),
                    )
                }
            }
            Spacer(Modifier.height(12.dp))
            OutlinedButton(onClick = onRetake, modifier = Modifier.fillMaxWidth().testTag(retakeTag)) {
                Text(stringResource(R.string.hold_retry))
            }
        }
    }
}
