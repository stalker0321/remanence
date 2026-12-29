package dev.hryshyn.remanence.ui.scan

import androidx.compose.ui.res.stringResource
import dev.hryshyn.remanence.R
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import dev.hryshyn.remanence.ui.hold.HoldButton as Button
import dev.hryshyn.remanence.ui.hold.HoldNotice
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.hryshyn.remanence.capture.CaptureAttemptPhase
import dev.hryshyn.remanence.capture.CaptureAttemptSurface
import dev.hryshyn.remanence.scan.ScanSessionState
import dev.hryshyn.remanence.ui.motion.AstraCrossfade
import dev.hryshyn.remanence.ui.motion.AstraMotionSpec
import dev.hryshyn.remanence.ui.motion.rememberAstraMotion
import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.rememberRemanenceHaptics

/**
 * M2-F0-07: the production Scan surface. Entry renders the honest FRONT-only
 * capture flow - one FRONT still through the real SIFT pipeline - before any
 * matching runs against the encrypted local index; the ambiguity chooser
 * shows only decrypted minimal hints; and a grant exists only after the full
 * crypto gate passes - manual selection included.
 *
 * FIX-STATE-01/04: capture attempts render exclusively from the authoritative
 * controller with visible Processing and real Retake recovery; the step
 * content scrolls so errors and actions stay reachable on small phones.
 */
@Composable
fun ScanScreen(
    viewModel: ScanViewModel,
    modifier: Modifier = Modifier,
    /**
     * FIX-STATE-08: optional camera driver seam so transition tests excite
     * the same production callbacks without hardware; production passes null.
     */
    adapterFactory: (() -> dev.hryshyn.remanence.capture.StillCameraAdapter)? = null,
    requestPermissionOnAttach: Boolean = true,
    onScreenDispose: () -> Unit = viewModel::resetSession,
    /**
     * T186 M7b: real R6 lookup entry (anonymous, budgeted). Null keeps the
     * fail-closed sheet. Wired from the activity with the container port.
     */
    pendingLookup: (suspend (String) -> dev.hryshyn.remanence.core.data.network.GiftLookupResult)? = null,
    /**
     * T186 M7c: proof-flow factory (flow-scoped VM, sheet scope). Null keeps
     * lookup-only mode. Production builds container-wired VMs when pending
     * is on.
     */
    newProofVm: ((kotlinx.coroutines.CoroutineScope) -> dev.hryshyn.remanence.pending.PendingProofViewModel)? = null,
    /**
     * T186 M10: durable gift-intent resume. [resumeOwnerId] gates the
     * stored intent to the same account; [resumeStore] holds the opaque
     * slot; [resumeEnabled] additionally requires key readiness (the
     * existing scan/auth gates still enforce PRF — never bypassed).
     */
    resumeOwnerId: String? = null,
    resumeStore: dev.hryshyn.remanence.pending.PendingGiftIntentStore? = null,
    resumeEnabled: Boolean = false,
    /**
     * T186 M11b (T188 F1): live owner source for the code sheet's
     * post-IO publish fence. Defaults to the static resume owner for
     * lookup-only surfaces; production passes a StateFlow-backed
     * lambda that observes real auth changes across the IO hop.
     */
    resumeOwnerProvider: () -> String? = { resumeOwnerId },
    /**
     * The quiet card-code entry («на обороте есть код»). Defaults to the
     * pending build gate; the action never depends on camera permission.
     */
    codeEntryEnabled: Boolean = dev.hryshyn.remanence.pending.PendingFeatureGate.isEnabled(),
    /** A remanence.to/c link: opens the code step, filled in unless blank. Null when there is none. */
    codeEntryRequest: String? = null,
    onCodeEntryShown: () -> Unit = {},
) {
    val matchState by viewModel.matchState.collectAsStateWithLifecycle()
    // T186: pending code sheet state. Local only; feature-gated composables
    // render nothing when the pending build flag is OFF, so beta behavior
    // is unchanged.
    val codeStepExists = newProofVm != null && codeEntryEnabled
    var showPendingCode by remember { mutableStateOf(codeEntryRequest != null && codeStepExists) }
    var linkedCode by remember { mutableStateOf(codeEntryRequest.orEmpty()) }
    LaunchedEffect(codeEntryRequest) {
        if (codeEntryRequest == null) return@LaunchedEffect
        linkedCode = codeEntryRequest
        // Only a code step that exists; without it the camera stays.
        showPendingCode = codeStepExists
        onCodeEntryShown()
    }
    // T186 M10: durable gift-intent resume for the SAME owner (loaded off
    // the calling thread; PRF readiness enforced by existing gates).
    var resumeIntent by remember {
        mutableStateOf<dev.hryshyn.remanence.pending.PendingGiftIntentStore.StoredIntent?>(null)
    }
    LaunchedEffect(resumeOwnerId, resumeEnabled) {
        resumeIntent = if (resumeEnabled) {
            val owner = resumeOwnerId
            val store = resumeStore
            if (owner == null || store == null) {
                null
            } else {
                kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                    runCatching { store.peek(owner) }.getOrNull()
                }
            }
        } else {
            null
        }
    }

    DisposableEffect(Unit) {
        onDispose(onScreenDispose)
    }
    // Nobody is looking at a page in the background: nothing decrypted waits there.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { viewModel.onViewfinderHidden() }

    val openingPostcard by viewModel.openingPostcard.collectAsStateWithLifecycle()
    val scanTimings by viewModel.scanTimings.collectAsStateWithLifecycle()

    val nothingReceived by viewModel.nothingReceived.collectAsStateWithLifecycle()

    // A card with a code gets its own page in place of the camera; closing it
    // returns to this same capture surface.
    val cardProofVm = newProofVm
    val pane = when (matchState) {
        is ScanMatchUiState.AwaitingCapture -> if (showPendingCode && cardProofVm != null) ScanPane.CODE else ScanPane.CAPTURE
        is ScanMatchUiState.Matching, is ScanMatchUiState.Accepted, is ScanMatchUiState.MaterialPending -> ScanPane.WAITING
        is ScanMatchUiState.Chooser -> ScanPane.CHOOSER
        is ScanMatchUiState.RecaptureGuidance -> ScanPane.NOT_FOUND
        is ScanMatchUiState.IndexUnavailable -> if (nothingReceived) ScanPane.NOTHING_YET else ScanPane.NO_INDEX
        is ScanMatchUiState.OpenUnconfirmed -> ScanPane.UNCONFIRMED
    }
    // A search that ended without a postcard; a rotation over the same message stays silent.
    val haptics = rememberRemanenceHaptics()
    var feltPane by rememberSaveable { mutableStateOf<ScanPane?>(null) }
    LaunchedEffect(pane) {
        val failed = pane == ScanPane.NOT_FOUND || pane == ScanPane.NO_INDEX || pane == ScanPane.UNCONFIRMED
        if (failed && feltPane != pane) haptics.perform(HapticCue.Reject)
        feltPane = pane
    }
    // The root already carries Home -> Scan and the first mount never fades;
    // changes inside Scan dissolve like every other step. The waiting group
    // lifts the card out of the photo by itself, so nothing fades under it.
    AstraCrossfade(rememberAstraMotion(), pane, modifier.fillMaxSize(), animate = { _, to -> to != ScanPane.WAITING }) {
    if (pane == ScanPane.CODE && cardProofVm != null) {
        androidx.compose.runtime.key(linkedCode) {
            dev.hryshyn.remanence.pending.PendingCardEntrySheet(
                newProofVm = cardProofVm,
                onClose = { showPendingCode = false },
                initialCode = linkedCode,
            )
        }
        return@AstraCrossfade
    }
    if (pane == ScanPane.NOTHING_YET) {
        HoldNotice(
            title = stringResource(R.string.hold_scan_empty_title),
            detail = stringResource(R.string.hold_scan_empty_body),
            titleTag = "scan_empty",
            detailTag = "scan_empty_body",
        ) {
            Button(onClick = viewModel::resetSession, modifier = Modifier.fillMaxWidth().testTag("scan_empty_again")) {
                Text(stringResource(R.string.hold_scan_again))
            }
        }
        return@AstraCrossfade
    }
    BoxWithConstraints(Modifier.fillMaxSize()) {
    val previewBudget = (maxHeight - 160.dp).coerceAtLeast(64.dp)
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            // FIX-STATE-14: named scroll container so layout tests prove the
            // step content scrolls INSIDE the bounded root region.
            .testTag("scan_screen_scroll")
            .padding(horizontal = dev.hryshyn.remanence.ui.hold.HoldSpace.pageGutter(), vertical = 16.dp),
    ) {
        Text(stringResource(R.string.hold_scan_title), style = MaterialTheme.typography.headlineLarge.copy(fontSize = 27.sp, lineHeight = 32.sp))
        Spacer(Modifier.height(16.dp))

        when (val current = matchState) {
            is ScanMatchUiState.AwaitingCapture -> Column {
                // T186: the code path, a quiet link above the camera (Astra's scanner). It renders
                // nothing unless the pending build flag is ON; the sheet returns to this surface.
                if (newProofVm != null) {
                    dev.hryshyn.remanence.pending.PendingCardEntryButton(
                        onOpen = { linkedCode = ""; showPendingCode = true },
                        enabled = codeEntryEnabled,
                    )
                    Spacer(Modifier.height(4.dp))
                }
                // While processing the surface keeps the viewfinder's own last
                // picture, never the raw JPEG with its other EXIF orientation.
                FrontCapture(
                    viewModel,
                    Modifier.fillMaxWidth(),
                    adapterFactory,
                    requestPermissionOnAttach,
                    previewMaxHeight = previewBudget,
                    // With a code path on offer nobody is forced through the
                    // camera dialog first; the camera is one explicit tap.
                    manualPermissionRequest = newProofVm != null && codeEntryEnabled,
                )
            }
            // ASTRA-FIDELITY: post-scan waiting states share one waiting
            // group — the drawn postcard carries the wait while only the
            // status copy switches (design/motion/render.mjs:42-46).
            is ScanMatchUiState.Matching,
            is ScanMatchUiState.Accepted,
            is ScanMatchUiState.MaterialPending -> ScanWaitingGroup(
                state = current,
                motion = rememberAstraMotion(),
                openingPostcard = openingPostcard,
                debugTimings = scanTimings,
                // Real recovery: reset the whole flow, same as recapture.
                onStopScanning = viewModel::resetSession,
                modifier = Modifier.fillMaxWidth(),
            )
            // The pane dissolve above is the chooser's arrival; mapping and
            // both actions are verbatim production behavior.
            is ScanMatchUiState.Chooser -> ScanChooserBranch(
                rows = current.rows.map { row -> chooserHintRow(row) },
                onSelected = { hint -> viewModel.onChooserSelected(hint.candidateId) },
                onRecapture = {
                    // FIX-STATE-05: recapture resets the WHOLE flow and
                    // invalidates in-flight matching work.
                    viewModel.resetSession()
                },
                motion = AstraMotionSpec.Resolved.INSTANT,
                modifier = Modifier.fillMaxWidth(),
            )
            is ScanMatchUiState.RecaptureGuidance -> Column {
                Text(stringResource(R.string.scan_not_found_title), style = MaterialTheme.typography.headlineSmall,
                    modifier = Modifier.testTag("scan_not_found_title"))
                Spacer(Modifier.height(8.dp))
                Text(stringResource(R.string.hold_nomatch), style = MaterialTheme.typography.bodyMedium,
                    color = dev.hryshyn.remanence.ui.hold.HoldColors.Muted, modifier = Modifier.testTag("scan_recapture"))
                Spacer(Modifier.height(20.dp))
                androidx.compose.material3.Button(
                    onClick = viewModel::resetSession,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).testTag("scan_recapture_action"),
                ) { Text(stringResource(R.string.hold_scan_again)) }
            }
            is ScanMatchUiState.IndexUnavailable -> Column {
                Text(
                    stringResource(R.string.hold_scan_index_body),
                    modifier = Modifier.testTag("scan_index_unavailable"),
                )
                Spacer(Modifier.height(12.dp))
                Button(
                    onClick = viewModel::retryIndexSync,
                    modifier = Modifier.testTag("scan_index_retry"),
                ) { Text(stringResource(R.string.hold_retry)) }
            }
            is ScanMatchUiState.OpenUnconfirmed -> Column {
                Text(
                    stringResource(R.string.scan_open_unconfirmed),
                    modifier = Modifier.testTag("scan_open_unconfirmed"),
                )
                Spacer(Modifier.height(12.dp))
                Button(
                    onClick = viewModel::retryOpen,
                    modifier = Modifier.testTag("scan_open_retry"),
                ) { Text(stringResource(R.string.hold_retry)) }
            }
        }
    }
    }
    }
}

private enum class ScanPane { CODE, CAPTURE, WAITING, CHOOSER, NOT_FOUND, NO_INDEX, NOTHING_YET, UNCONFIRMED }

/** The FRONT capture, rendered from its authoritative controller. */
@Composable
private fun FrontCapture(
    viewModel: ScanViewModel,
    modifier: Modifier = Modifier,
    adapterFactory: (() -> dev.hryshyn.remanence.capture.StillCameraAdapter)? = null,
    requestPermissionOnAttach: Boolean = true,
    processingStill: ImageBitmap? = null,
    previewMaxHeight: Dp? = null,
    manualPermissionRequest: Boolean = false,
) {
    // The camera is looking: received postcards are read now, not after the
    // shutter, and a card that lies still is recognised without it.
    if (viewModel.frontAttempt.phase is CaptureAttemptPhase.Ready) {
        LifecycleStartEffect(viewModel) {
            viewModel.onViewfinderLive()
            onStopOrDispose { viewModel.stopAutoScan() }
        }
    }
    when (viewModel.captureSession.state) {
        ScanSessionState.AWAITING_FRONT -> CaptureAttemptSurface(
            controller = viewModel.frontAttempt,
            shutterTag = "capture_shutter_front",
            retakeTag = "capture_retake_front",
            onBeginAttempt = viewModel::beginFrontCapture,
            onDelivered = viewModel::deliverFrontJpeg,
            onRetake = viewModel::retakeFront,
            modifier = modifier,
            adapterFactory = adapterFactory,
            requestPermissionOnAttach = requestPermissionOnAttach,
            processingStill = processingStill,
            previewMaxHeight = previewMaxHeight,
            // The receiver's one action: the camera glyph and "scan" (Astra's scanner).
            showGuideInstruction = false,
            liveGuidance = true,
            manualPermissionRequest = manualPermissionRequest,
            livePorts = viewModel.livePorts,
            onPhotoPlace = viewModel::onPhotoPlace,
        )

        ScanSessionState.CONSUMED -> Unit
        ScanSessionState.READY_FOR_MATCHING -> Unit
    }
}
