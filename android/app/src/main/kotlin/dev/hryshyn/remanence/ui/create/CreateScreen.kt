package dev.hryshyn.remanence.ui.create

import dev.hryshyn.remanence.ui.hold.RecipientChip
import androidx.compose.ui.res.stringResource
import androidx.annotation.StringRes
import dev.hryshyn.remanence.R
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.selectable
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.border
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.activity.compose.BackHandler
import dev.hryshyn.remanence.ui.hold.HoldFlowHeader
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.Role
import dev.hryshyn.remanence.ui.hold.HoldButton as Button
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import dev.hryshyn.remanence.ui.hold.HoldInput as OutlinedTextField
import androidx.compose.foundation.layout.width
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.focusRequester
import androidx.compose.material3.Text
import dev.hryshyn.remanence.ui.hold.HoldTextButton as TextButton
import androidx.compose.runtime.Composable
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldSpace
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.compose.ui.graphics.asImageBitmap
import dev.hryshyn.remanence.RemanenceApplication
import dev.hryshyn.remanence.capture.CaptureAttemptSurface
import dev.hryshyn.remanence.ui.create.music.MusicPickerContent
import dev.hryshyn.remanence.ui.capsule.music.rememberTrackServiceAction
import dev.hryshyn.remanence.ui.motion.AstraStepArrival
import dev.hryshyn.remanence.ui.motion.rememberAstraMotion
import dev.hryshyn.remanence.ui.create.ordered.AttachStep
import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.rememberRemanenceHaptics

/**
 * FIX-M1-007-11: the production Create surface. Every control is bound to the
 * real [CreateViewModel] - directory resolve and explicit confirmation,
 * CameraX stills through the SIFT processor into sealed persistence, the
 * Photo Picker (exactly 3-4), the bounded note, and the single sealing path
 * into the ciphertext outbox. No step advances without its real gate.
 *
 * FIX-STATE-01/04: capture attempts render exclusively from the authoritative
 * controllers (Processing shown; Rejected/Failed replace the camera with
 * reasons plus a real Retake). FIX-STATE-04: the whole step content is
 * scrollable so errors and actions stay reachable on small phones.
 */
@Composable
fun CreateScreen(
    viewModel: CreateViewModel,
    modifier: Modifier = Modifier,
    /**
     * FIX-STATE-08: optional camera driver seam so transition tests excite
     * the same production callbacks without hardware; production passes null.
     */
    adapterFactory: (() -> dev.hryshyn.remanence.capture.StillCameraAdapter)? = null,
    requestPermissionOnAttach: Boolean = true,
    onScreenDispose: () -> Unit = {},
    onExit: () -> Unit = {},
    /** People already sent to; given the typed text while the name field is in use, else null. */
    recentRecipientsContent: @Composable (typed: String?) -> Unit = {},
    /**
     * Own-card trial + printed balance. Non-null only in debug/beta (lab);
     * null keeps the plain camera step with no trial and no ordered path.
     */
    billing: dev.hryshyn.remanence.billing.PostcardBilling? = null,
    /** The signed-in sender's "@name", written on a reply stamp. */
    senderLabel: String? = null,
) {
    val step by viewModel.step.collectAsStateWithLifecycle()
    // Once a postcard has a recipient and a picture, leaving asks first:
    // one stray Back used to drop the whole draft.
    var confirmDiscard by remember { mutableStateOf(false) }
    // Debug/beta only: "your own card | order delivery" after attach. Release passes no billing.
    val postcardBilling = billing?.takeIf { dev.hryshyn.remanence.ui.create.ordered.OrderedPostcardsFeature.enabled }
    // View-model held: rotation keeps the ordered flow (tab, prompt, drafts, cover, address, step).
    val ordered = if (postcardBilling != null) remember(viewModel, viewModel.capsuleId) {
        viewModel.orderedPostcardState {
            dev.hryshyn.remanence.ui.create.ordered.OrderedPostcardState(
                dev.hryshyn.remanence.ui.create.ordered.PlaceholderPostcardCoverGenerator(), viewModel.backStamp.value,
                ownPhotos = { orderedOwnPhotos(viewModel.generatorPreview.value) },
                scope = viewModel.viewModelScope,
            )
        }
    } else null
    val orderedScope = rememberCoroutineScope()
    val drafting = step == CreateViewModel.Step.FRONT || step == CreateViewModel.Step.CONTENT ||
        step == CreateViewModel.Step.COMPOSE
    val exitRequested: () -> Unit = { if (drafting) confirmDiscard = true else onExit() }
    if (confirmDiscard) {
        AlertDialog(
            onDismissRequest = { confirmDiscard = false },
            title = { Text(stringResource(R.string.create_discard_title)) },
            text = { Text(stringResource(R.string.create_discard_body)) },
            confirmButton = {
                TextButton(onClick = { confirmDiscard = false; onExit() },
                    modifier = Modifier.testTag("create_discard_confirm")) {
                    Text(stringResource(R.string.create_discard_confirm), color = HoldColors.Destructive)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmDiscard = false }, modifier = Modifier.testTag("create_discard_keep")) {
                    Text(stringResource(R.string.create_discard_keep))
                }
            },
        )
    }
    val uploadStatus by viewModel.uploadStatus.collectAsStateWithLifecycle()
    val publishError by viewModel.publishError.collectAsStateWithLifecycle()
    val flowError by viewModel.flowError.collectAsStateWithLifecycle()
    val revokeStatus by viewModel.revokeStatus.collectAsStateWithLifecycle()
    val uploadRetrying by viewModel.uploadRetrying.collectAsStateWithLifecycle()
    var showRevokeConfirmation by remember { mutableStateOf(false) }
    val motion = rememberAstraMotion()

    // The caller distinguishes true route exit from activity recreation. This
    // effect is intentionally not keyed by configuration so rotation does not
    // tear down an in-progress same-epoch Create session.
    DisposableEffect(Unit) {
        onDispose(onScreenDispose)
    }

    if (ordered != null) {
        val orderedStamp by viewModel.backStamp.collectAsStateWithLifecycle()
        LaunchedEffect(orderedStamp) { ordered.backStamp = orderedStamp }
        // Each arrival at the attach step starts on "your own card".
        LaunchedEffect(step) { if (step != CreateViewModel.Step.FRONT) { ordered.attachMode = dev.hryshyn.remanence.ui.create.ordered.AttachMode.OWN; ordered.active = false } }
        if (step == CreateViewModel.Step.FRONT) OrderedOwnCollageRender(viewModel, ordered)
    }
    val pane = when {
        ordered != null && ordered.active && step == CreateViewModel.Step.FRONT -> CreatePane.ORDERED
        step == CreateViewModel.Step.CONTENT || step == CreateViewModel.Step.COMPOSE -> CreatePane.EDITOR
        else -> CreatePane.STEPS
    }
    if (pane == CreatePane.STEPS && ordered != null && ordered.sheetOpen && step == CreateViewModel.Step.FRONT) {
        dev.hryshyn.remanence.ui.create.ordered.CoverPickerSheet(ordered, orderedScope)
    }
    // A real own-card send: one trial send is spent (idempotent per capsule).
    var sentTrial by remember { mutableStateOf<dev.hryshyn.remanence.billing.PostcardEntitlements?>(null) }
    if (postcardBilling != null) {
        // Shown only in the not-cancelled "done" branch below.
        LaunchedEffect(step, viewModel.capsuleId) {
            if (step == CreateViewModel.Step.PUBLISHED) {
                val before = postcardBilling.state.value
                val after = postcardBilling.recordOwnCardSend(viewModel.capsuleId)
                sentTrial = after.takeIf { !before.fullVersion && !after.fullVersion }
            } else sentTrial = null
        }
    }

    // The "done" screen is felt once per postcard, not again after a rotation.
    val haptics = rememberRemanenceHaptics()
    var feltSent by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(step, viewModel.capsuleId) {
        if (step == CreateViewModel.Step.PUBLISHED && feltSent != viewModel.capsuleId) {
            feltSent = viewModel.capsuleId
            haptics.perform(HapticCue.StampPress)
        }
    }

    // A cancelled postcard gives its reply stamp back.
    if (postcardBilling != null) LaunchedEffect(revokeStatus, viewModel.capsuleId) {
        if (revokeStatus is CreateViewModel.CapsuleRevokeStatus.Succeeded) postcardBilling.postcardCancelled(viewModel.capsuleId)
    }

    BackHandler(enabled = step == CreateViewModel.Step.RECIPIENT_CONFIRM) {
        viewModel.restartLookup()
    }
    BackHandler(enabled = pane == CreatePane.STEPS && step == CreateViewModel.Step.FRONT) { viewModel.backFromFront() }

    // Motion ownership: the root owns the single boundary arrival
    // (Home <-> Create). Steps arrive via AstraStepArrival, which snaps on
    // the first mount (no stacked root alpha) and animates only on step
    // changes; the outgoing step is dropped synchronously. The panes differ in
    // their whole layout, so the same dissolve plays one level up between them.
    //
    // CONTENT/COMPOSE and the ordered flow have their own bounded panes; only
    // later status steps use the scrolling column to keep messages/actions
    // reachable.
    AstraStepArrival(motion = motion, stepKey = pane, modifier = modifier.fillMaxSize()) {
    when (pane) {
    CreatePane.ORDERED -> if (ordered != null) {
        val orderedRecipient by viewModel.confirmedRecipient.collectAsStateWithLifecycle()
        Column(Modifier.fillMaxSize()) {
            HoldFlowHeader(onBack = { ordered.back() }, onClose = exitRequested)
            dev.hryshyn.remanence.ui.create.ordered.OrderedPostcardFlow(
                state = ordered, billing = postcardBilling,
                recipientLabel = orderedRecipient?.handle?.toDisplayString(),
                onHome = onExit,
                modifier = Modifier.weight(1f),
                senderLabel = senderLabel,
            )
        }
    }
    CreatePane.EDITOR -> ContentAndCompositionFlow(viewModel, exitRequested)
    CreatePane.STEPS -> Column(Modifier.fillMaxSize()) {
    HoldFlowHeader(
        onBack = {
            when (step) {
                CreateViewModel.Step.RECIPIENT_CONFIRM -> viewModel.restartLookup()
                CreateViewModel.Step.FRONT -> viewModel.backFromFront()
                else -> exitRequested()
            }
        },
        onClose = exitRequested,
    )
    BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
        val introductory = step == CreateViewModel.Step.RECIPIENT_LOOKUP ||
            step == CreateViewModel.Step.RECIPIENT_CONFIRM || step == CreateViewModel.Step.FRONT
        Column(
            modifier = Modifier
                .fillMaxSize()
                .testTag("create_screen_scroll")
                .then(
                    if (introductory) {
                        Modifier
                    } else {
                        Modifier.verticalScroll(rememberScrollState())
                    },
                )
                .padding(horizontal = HoldSpace.pageGutter(), vertical = 16.dp),
        ) {
        AstraStepArrival(motion = motion, stepKey = step,
            modifier = if (introductory) Modifier.fillMaxSize() else Modifier.fillMaxWidth()) {
            Column(if (introductory) Modifier.fillMaxSize() else Modifier) {
                if (introductory) {
                    Text(stringResource(when (step) {
                        CreateViewModel.Step.RECIPIENT_LOOKUP -> R.string.hold_make
                        CreateViewModel.Step.RECIPIENT_CONFIRM -> R.string.create_check_recipient
                        else -> R.string.create_your_postcard
                    }), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
                    Spacer(Modifier.height(if (step == CreateViewModel.Step.FRONT) 10.dp else 16.dp))
                }
                if (step != CreateViewModel.Step.PUBLISHED) {
                    Text(
                        text = when (step) {
                            CreateViewModel.Step.RECIPIENT_LOOKUP -> stringResource(R.string.hold_recipient_title)
                            CreateViewModel.Step.RECIPIENT_CONFIRM -> stringResource(R.string.hold_confirm_title)
                            CreateViewModel.Step.FRONT -> stringResource(R.string.hold_capture_title)
                            CreateViewModel.Step.CONTENT -> stringResource(R.string.hold_content_title)
                            // Spec `selected`: the same surface keeps its frozen
                            // choice visible through the title.
                            CreateViewModel.Step.COMPOSE -> stringResource(
                                if (viewModel.frozenCollageSelection != null) {
                                    R.string.hold_selected_title
                                } else {
                                    R.string.hold_compose_title
                                },
                            )
                            CreateViewModel.Step.PUBLISHING -> stringResource(R.string.hold_preparing_title)
                            CreateViewModel.Step.UPLOAD_PENDING -> stringResource(R.string.hold_publishing_title)
                            // The sent screen carries its own single headline.
                            CreateViewModel.Step.PUBLISHED -> ""
                        },
                        style = when {
                            step == CreateViewModel.Step.FRONT -> MaterialTheme.typography.headlineLarge.copy(fontSize = 27.sp, lineHeight = 32.sp)
                            introductory -> MaterialTheme.typography.headlineLarge
                            else -> MaterialTheme.typography.headlineSmall
                        },
                        modifier = Modifier.testTag("create_step_label"),
                    )
                    Spacer(Modifier.height(16.dp))
                }
                if (introductory && !(step == CreateViewModel.Step.FRONT && postcardBilling != null)) {
                    Text(stringResource(when (step) {
                        CreateViewModel.Step.RECIPIENT_LOOKUP -> if (dev.hryshyn.remanence.pending.PendingFeatureGate.isEnabled())
                            R.string.pending_recipient_body else R.string.hold_recipient_body
                        CreateViewModel.Step.RECIPIENT_CONFIRM -> R.string.hold_confirm_body
                        else -> R.string.create_capture_body
                    }), style = if (step == CreateViewModel.Step.FRONT) MaterialTheme.typography.bodySmall
                        else MaterialTheme.typography.bodyMedium, color = HoldColors.Muted)
                    Spacer(Modifier.height(if (step == CreateViewModel.Step.FRONT) 16.dp else 24.dp))
                }
                when (step) {
                    CreateViewModel.Step.RECIPIENT_LOOKUP -> RecipientLookupContent(viewModel, recentRecipientsContent)
                    CreateViewModel.Step.RECIPIENT_CONFIRM -> RecipientConfirmContent(viewModel)
                    CreateViewModel.Step.FRONT -> Column(Modifier.weight(1f).fillMaxWidth()) {
                        val frontRecipient by viewModel.confirmedRecipient.collectAsStateWithLifecycle()
                        val frontRoute by viewModel.pendingRoute.collectAsStateWithLifecycle()
                        frontRecipientLabel(frontRecipient?.handle?.toDisplayString(),
                            (frontRoute as? dev.hryshyn.remanence.pending.PendingSendRouteFlow.FrozenIdentity.Pending)?.normalizedDestination)
                            ?.let { label ->
                                Text(if (viewModel.isSelfAddressed) stringResource(R.string.create_for_self)
                                    else stringResource(R.string.create_front_for, label),
                                    style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted,
                                    modifier = Modifier.padding(bottom = 10.dp).testTag("create_front_recipient"))
                            }
                        val camera: @Composable (Modifier) -> Unit = { cameraModifier ->
                        BoxWithConstraints(cameraModifier) {
                            CaptureAttemptSurface(
                            controller = viewModel.frontAttempt,
                            shutterTag = "capture_shutter_front",
                            retakeTag = "capture_retake_front",
                            onBeginAttempt = viewModel::beginFrontCapture,
                            onDelivered = viewModel::deliverFrontJpeg,
                            onRetake = viewModel::retakeFront,
                            adapterFactory = adapterFactory,
                            requestPermissionOnAttach = requestPermissionOnAttach,
                            previewMaxHeight = (maxHeight - 72.dp).coerceAtLeast(64.dp),
                            shutterLabel = stringResource(R.string.create_use_postcard),
                            showGuideInstruction = false,
                            // The sender's scan gives the same live hints as the receiver's.
                            liveGuidance = true,
                            )
                        }
                        }
                        if (postcardBilling != null && ordered != null) {
                            AttachStep(
                                billing = postcardBilling, ordered = ordered,
                                onUnlock = { orderedScope.launch { postcardBilling.unlockFullVersion() } },
                                camera = camera,
                            )
                        } else camera(Modifier.weight(1f).fillMaxWidth())
                    }

                    CreateViewModel.Step.CONTENT, CreateViewModel.Step.COMPOSE -> Unit
                    CreateViewModel.Step.PUBLISHING -> Column {
                        androidx.compose.material3.CircularProgressIndicator(
                            strokeWidth = 2.dp,
                            modifier = Modifier.testTag("create_publishing_spinner"),
                        )
                        Spacer(Modifier.height(8.dp))
                        Text(stringResource(R.string.create_audit_encrypting), modifier = Modifier.testTag("create_publishing"))
                    }
                    CreateViewModel.Step.UPLOAD_PENDING -> Column {
                    when (val status = if (publishError != null && uploadStatus !is CreateViewModel.CreateUploadStatus.Published &&
                        uploadStatus !is CreateViewModel.CreateUploadStatus.TerminalFailure)
                        CreateViewModel.CreateUploadStatus.RetryableFailure("QUEUE_FAILED") else uploadStatus) {
                        is CreateViewModel.CreateUploadStatus.RetryableFailure -> Text(
                            stringResource(createUploadPendingCopy(status)),
                            modifier = Modifier.testTag("create_upload_retryable_failure"),
                        )
                        is CreateViewModel.CreateUploadStatus.TerminalFailure -> Text(
                            stringResource(createUploadPendingCopy(status)),
                            color = MaterialTheme.colorScheme.error,
                            modifier = Modifier.testTag("create_upload_terminal_failure"),
                        )
                        else -> Text(
                            stringResource(createUploadPendingCopy(status)),
                            modifier = Modifier.testTag("create_upload_pending"),
                        )
                    }
                    val publicationIssue = uploadStatus as? CreateViewModel.CreateUploadStatus.PublicationIssue
                    if (publicationIssue != null) {
                        Text(stringResource(if (publicationIssue.retryable) R.string.send_publication_retry_here
                            else if (publicationIssue.durable) R.string.send_publication_saved
                            else R.string.send_publication_pending_recovery),
                            modifier = Modifier.testTag("create_publication_recovery"))
                    }
                    if (uploadStatus !is CreateViewModel.CreateUploadStatus.TerminalFailure &&
                        (uploadStatus is CreateViewModel.CreateUploadStatus.RetryableFailure || publishError != null || publicationIssue?.retryable == true ||
                            (publicationIssue?.durable == true && publicationIssue.kind != CreateViewModel.PublicationIssueKind.ACCESS_UNAVAILABLE))) {
                        Spacer(Modifier.height(16.dp))
                        ForwardAction(stringResource(R.string.create_audit_retry), "create_retry_upload",
                            viewModel::retryUpload, enabled = !uploadRetrying, busy = uploadRetrying)
                    }
                    if (uploadStatus is CreateViewModel.CreateUploadStatus.TerminalFailure ||
                        publicationIssue?.durable == false) {
                        Spacer(Modifier.height(16.dp))
                        Button(onClick = onExit, enabled = !uploadRetrying, modifier = Modifier.testTag("create_terminal_home")) {
                            Text(stringResource(R.string.create_audit_return_home))
                        }
                    }
                    }
                    CreateViewModel.Step.PUBLISHED -> Column {
                      if (revokeStatus is CreateViewModel.CapsuleRevokeStatus.Succeeded) {
                        // A cancelled send is its own calm outcome: nothing
                        // about mailing the paper card may remain above it.
                        Text(
                            stringResource(R.string.create_cancelled_title),
                            style = MaterialTheme.typography.headlineMedium,
                            color = HoldColors.Ink,
                            modifier = Modifier.testTag("create_cancelled"),
                        )
                        Spacer(Modifier.height(12.dp))
                        Text(
                            stringResource(R.string.create_audit_revoke_success),
                            style = MaterialTheme.typography.bodyLarge,
                            color = HoldColors.Muted,
                            modifier = Modifier.testTag("create_revoke_success"),
                        )
                        Spacer(Modifier.height(28.dp))
                        ForwardAction(stringResource(R.string.create_audit_return_home), "create_published_home", onExit)
                      } else {
                        Text(
                            stringResource(R.string.create_published_title),
                            style = MaterialTheme.typography.headlineMedium,
                            color = HoldColors.Ink,
                            modifier = Modifier.testTag("create_published"),
                        )
                        Spacer(Modifier.height(12.dp))
                        Text(
                            stringResource(R.string.create_published_body),
                            style = MaterialTheme.typography.bodyLarge,
                            color = HoldColors.Muted,
                        )
                        // T186 M12e-boundary: a completed pending v2
                        // publication displays its handwritten code here
                        // (server-masked hint beside it). The v1 revoke
                        // section below is inert for pending gifts.
                        val pendingCode by viewModel.pendingPublication.collectAsStateWithLifecycle()
                        if (pendingCode != null) {
                            Spacer(Modifier.height(20.dp))
                            PostcardBackCode(pendingCode!!.locatorCode)
                        }
                        sentTrial?.let {
                            Spacer(Modifier.height(20.dp))
                            dev.hryshyn.remanence.ui.create.ordered.SentTrialFooter(it.ownCardTrialRemaining, lab = postcardBilling?.isLab == true)
                        }
                        if (postcardBilling != null) {
                            val sentTo by viewModel.confirmedRecipient.collectAsStateWithLifecycle()
                            Spacer(Modifier.height(20.dp))
                            dev.hryshyn.remanence.ui.create.ordered.ReplyStampCard(postcardBilling, viewModel.capsuleId, from = senderLabel,
                                recipient = sentTo?.handle?.toDisplayString()?.takeUnless { viewModel.isSelfAddressed }, opensHere = true)
                        }
                        Spacer(Modifier.height(28.dp))
                        ForwardAction(stringResource(R.string.create_audit_return_home), "create_published_home", onExit)
                        Spacer(Modifier.height(8.dp))
                        when (val status = revokeStatus) {
                            CreateViewModel.CapsuleRevokeStatus.Idle -> Unit
                            CreateViewModel.CapsuleRevokeStatus.InFlight -> Text(
                                stringResource(R.string.create_audit_revoke_inflight),
                                modifier = Modifier.testTag("create_revoke_in_flight"),
                            )
                            is CreateViewModel.CapsuleRevokeStatus.Succeeded -> Unit
                            is CreateViewModel.CapsuleRevokeStatus.Failed -> Text(
                                stringResource(createRevokeCopy(status)),
                                color = MaterialTheme.colorScheme.error,
                                modifier = Modifier.testTag("create_revoke_error"),
                            )
                        }
                        // Cancelling stays reachable but quiet; its consequences are
                        // spelled out in the confirmation dialog.
                        TextButton(
                            // T186 M12e-boundary: v1 revoke has no pending
                            // gift to act on (no outbox row staged).
                            onClick = { showRevokeConfirmation = true },
                            enabled = revokeActionEnabled(revokeStatus) && pendingCode == null,
                            modifier = Modifier.testTag("create_revoke_button"),
                        ) {
                            Text(stringResource(R.string.create_published_cancel), color = HoldColors.Muted)
                        }
                      }
                    }
                }
            }
        }

        // FIX-STATE-02: visible recovery for guarded/out-of-order events.
        val guard = flowError
        if (guard != null && step != CreateViewModel.Step.PUBLISHING) {
            Spacer(Modifier.height(8.dp))
            Text(text = stringResource(R.string.create_audit_guard), color = MaterialTheme.colorScheme.error, modifier = Modifier.testTag("create_guard_error"))
        }

        val error = publishError
        if (error != null && step != CreateViewModel.Step.PUBLISHING && step != CreateViewModel.Step.UPLOAD_PENDING) {
            Spacer(Modifier.height(8.dp))
            Text(text = stringResource(R.string.create_audit_publish_error), color = MaterialTheme.colorScheme.error, modifier = Modifier.testTag("create_error"))
        }
    }
    }
    }
    }
    }

    if (showRevokeConfirmation && step == CreateViewModel.Step.PUBLISHED) {
        AlertDialog(
            onDismissRequest = { showRevokeConfirmation = false },
            title = { Text(stringResource(R.string.create_audit_revoke_title)) },
            text = {
                Text(
                    stringResource(R.string.create_audit_revoke_body),
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showRevokeConfirmation = false
                        viewModel.revokePublished()
                    },
                    enabled = revokeActionEnabled(revokeStatus),
                    modifier = Modifier.testTag("create_revoke_confirm"),
                ) { Text(stringResource(R.string.create_audit_revoke_confirm), color = HoldColors.Destructive) }
            },
            dismissButton = {
                TextButton(
                    onClick = { showRevokeConfirmation = false },
                    modifier = Modifier.testTag("create_revoke_dismiss"),
                ) { Text(stringResource(R.string.create_audit_revoke_keep)) }
            },
        )
    }
}

/** Create's three layouts: the plain steps, the photo/text/layout editor, and the ordered-card journey. */
private enum class CreatePane { STEPS, EDITOR, ORDERED }

@Composable
private fun RecipientLookupContent(viewModel: CreateViewModel, recentRecipientsContent: @Composable (String?) -> Unit) {
    val handle by viewModel.pickerVm.handle.collectAsStateWithLifecycle()
    val state by viewModel.pickerVm.state.collectAsStateWithLifecycle()
    val selfAccount by viewModel.selfRecipientAccount.collectAsStateWithLifecycle()
    val selfRejected by viewModel.selfRecipientLookupRejected.collectAsStateWithLifecycle()
    val suggestion by viewModel.pickerVm.suggestion.collectAsStateWithLifecycle()
    val phoneGifts = dev.hryshyn.remanence.pending.PendingFeatureGate.isEnabled()
    var byPhone by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())) {
          // ADR-020: a number is an equal way to address someone, not a footnote.
          if (phoneGifts) {
            RecipientModeSwitch(byPhone) { byPhone = it }
            Spacer(Modifier.height(16.dp))
          }
          if (phoneGifts && byPhone) {
            PhoneRecipient(viewModel)
          } else {
            var focused by remember { mutableStateOf(false) }
            val inUse = focused || handle.isNotEmpty()
            // The field and what it offers stay above the keyboard together.
            val fieldInView = remember { androidx.compose.foundation.relocation.BringIntoViewRequester() }
            val imeBottom = androidx.compose.foundation.layout.WindowInsets.ime.getBottom(LocalDensity.current)
            LaunchedEffect(focused, imeBottom) { if (focused) fieldInView.bringIntoView() }
            Column(Modifier.fillMaxWidth().bringIntoViewRequester(fieldInView)) {
            OutlinedTextField(
                value = handle, onValueChange = viewModel::onHandleChange,
                label = { Text(stringResource(R.string.hold_recipient_handle), style = MaterialTheme.typography.bodySmall) },
                textStyle = MaterialTheme.typography.titleLarge,
                singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
                modifier = Modifier.fillMaxWidth().onFocusChanged { focused = it.isFocused }.testTag("create_handle_input"),
            )
            if (inUse) recentRecipientsContent(handle)
            }
            if (handle.isNotEmpty() && runCatching {
                    dev.hryshyn.remanence.core.model.NormalizedHandle.parse(handle)
                }.isFailure) {
                Text(stringResource(R.string.create_audit_handle_rule), color = HoldColors.Error,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.testTag("create_handle_rule"))
            }
            Spacer(Modifier.height(16.dp))
            ForwardAction(
                stringResource(if (state is RecipientLookupUiState.LookingUp && suggestion == null) R.string.hold_looking_up else R.string.hold_find),
                "create_lookup_button", viewModel::lookupRecipient, enabled = viewModel.pickerVm.canLookup,
            )
            selfAccount?.let { account ->
                Text(stringResource(R.string.recipient_design_or),
                    color = HoldColors.Muted, style = MaterialTheme.typography.bodySmall,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp)
                        .testTag("create_recipient_or"))
                RecipientChip(
                    monogram = "@",
                    label = stringResource(R.string.recipient_design_self_action),
                    enabled = state !is RecipientLookupUiState.LookingUp,
                    onClick = viewModel::lookupPostcardForMyself,
                    modifier = Modifier.testTag("create_self_recipient"),
                )
            }
            Spacer(Modifier.height(8.dp))
            if (!inUse) recentRecipientsContent(null)
            if (selfRejected) Text(stringResource(R.string.recipient_design_self_unavailable),
                color = HoldColors.Error, modifier = Modifier.testTag("create_self_recipient_error"))
            when (val current = state) {
                is RecipientLookupUiState.Resolved -> LaunchedEffect(current) { viewModel.onPickerResolved(current) }
                RecipientLookupUiState.NotFound -> Text(stringResource(R.string.hold_no_handle))
                is RecipientLookupUiState.Failed -> Text(stringResource(createLookupFailureCopy(current.reason)), color = MaterialTheme.colorScheme.error)
                else -> Unit
            }
          }
        }
    }
}

/** Two equal ways to address someone, styled like the app's tabs. */
@Composable
private fun RecipientModeSwitch(byPhone: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().testTag("create_recipient_mode"), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf(false to R.string.pending_sender_mode_handle, true to R.string.pending_sender_mode_phone).forEach { (phone, label) ->
            val selected = phone == byPhone
            Text(stringResource(label),
                style = MaterialTheme.typography.bodyMedium,
                color = if (selected) HoldColors.Ink else HoldColors.Muted,
                modifier = Modifier
                    .background(if (selected) HoldColors.Lilac else Color.Transparent, RoundedCornerShape(16.dp))
                    .selectable(selected = selected, role = androidx.compose.ui.semantics.Role.Tab, onClick = { onChange(phone) })
                    .padding(horizontal = 16.dp, vertical = 10.dp)
                    .testTag(if (phone) "create_mode_phone" else "create_mode_handle"))
        }
    }
}

@Composable
private fun PhoneRecipient(viewModel: CreateViewModel) {
    // ADR-020 sender: number → route freeze; the card gift itself publishes
    // at the Create boundary with its recognition manifest.
    val senderScope = rememberCoroutineScope()
    val context = LocalContext.current
    val senderVm = remember(senderScope) {
        val app = context.applicationContext as RemanenceApplication
        app.container.newPendingSenderViewModel(
            senderScope,
            contentPort = dev.hryshyn.remanence.pending.PendingSenderContentPort { null },
            onFrozenRoute = viewModel::onPendingRouteFrozen,
            // The SAME session capsule id the boundary publishes under
            // (route.capsule_id == R3 capsule_id, server-enforced).
            capsuleIdProvider = { viewModel.capsuleId },
            // A number that already belongs to someone here enters the
            // ordinary confirm → publish path; the phone form never publishes it.
            onResolvedHandle = viewModel::onResolved,
        )
    }
    dev.hryshyn.remanence.pending.PendingSenderSheet(viewModel = senderVm, onClose = {})
}

@Composable
private fun RecipientConfirmContent(viewModel: CreateViewModel) {
    // FIX-M1-ONDEVICE-01: the confirmation screen renders the PENDING resolved
    // snapshot; `confirmedRecipient` stays null until the explicit Confirm.
    val pending by viewModel.pendingRecipient.collectAsStateWithLifecycle()
    val resolved = pending
    if (resolved == null) {
        // RECIPIENT_CONFIRM without a pending resolve is an impossible state;
        // fail closed with an explicit error instead of an eternal blank screen.
        Column {
            Text(
                stringResource(R.string.create_audit_lookup_missing),
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.testTag("create_confirm_missing_pending"),
            )
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = viewModel::restartLookup,
                modifier = Modifier.testTag("create_confirm_back_to_lookup"),
            ) { Text(stringResource(R.string.create_audit_lookup_back)) }
        }
        return
    }
    RecipientConfirmationScreen(
        snapshot = resolved,
        onConfirm = viewModel::confirmRecipient,
        onCancel = viewModel::restartLookup,
    )
}

@Composable
private fun ContentStepContent(
    viewModel: CreateViewModel,
    preparing: Boolean = false,
    error: String? = null,
    onOpenSheet: (ContentSheetKind) -> Unit = {},
    onContinue: () -> Unit = { viewModel.goToCompose() },
) {
    val pickedIds by viewModel.pickedPhotoIds.collectAsStateWithLifecycle()
    val video by viewModel.videoSquare.collectAsStateWithLifecycle()
    // The card holds four media slots, the video's frame included: the picker may only fill what is left.
    val remaining = (PhotoSelectionState.MAX_PHOTOS - pickedIds.size).coerceAtLeast(0)
    val multiPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickMultipleVisualMedia(maxOf(2, remaining)),
    ) { uris -> viewModel.addPickedPhotos(uris.map { it.toString() }) }
    val singlePicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri -> if (uri != null) viewModel.addPickedPhotos(listOf(uri.toString())) }
    val pickPhotos = {
        val request = PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
        if (remaining <= 1) singlePicker.launch(request) else multiPicker.launch(request)
    }
    val recipient by viewModel.confirmedRecipient.collectAsStateWithLifecycle()
    val thumbnails by viewModel.pickedThumbnails.collectAsStateWithLifecycle()
    val songDraft by viewModel.songDraft.collectAsStateWithLifecycle()
    val voiceDraft by viewModel.voiceDraft.collectAsStateWithLifecycle()
    val activeSound by viewModel.activeSoundKind.collectAsStateWithLifecycle()
    val artwork by viewModel.musicArtworkBitmap.collectAsStateWithLifecycle()
    Column(Modifier.fillMaxSize()) {
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())
            .testTag("create_content_scroll")) {
            // Astra: a small line, the title, and the stamp on the right.
            Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(top = 0.dp, bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    recipient?.let {
                        Text(if (viewModel.isSelfAddressed) stringResource(R.string.create_for_self)
                            else stringResource(R.string.hold_for_handle, it.handle.toDisplayString()),
                            style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
                            modifier = Modifier.padding(bottom = 4.dp).testTag("create_content_recipient"))
                    }
                    Text(stringResource(R.string.content_title), style = MaterialTheme.typography.displayMedium, color = HoldColors.Ink,
                        modifier = Modifier.testTag("create_step_label"))
                }
                ContentStampArt(Modifier.width(88.dp).height(58.dp))
            }
            if (error != null) {
                Text(error, color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(bottom = 16.dp).testTag("create_error"))
            }
            var previewVideo by remember { mutableStateOf(false) }
            val canProceed = viewModel.photoSelection.canProceed
            // 1 · Frames: the lilac tray.
            TactileCard(HoldColors.Lilac, HoldColors.LilacEdge, 24.dp, Modifier.fillMaxWidth().testTag("create_content_card")) {
                Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 12.dp)) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 3.dp).padding(bottom = 12.dp),
                        verticalAlignment = Alignment.CenterVertically) {
                        Text(stringResource(R.string.content_tray_title), style = MaterialTheme.typography.titleMedium, color = HoldColors.Ink,
                            modifier = Modifier.weight(1f))
                        if (canProceed) { Glyph(ContentGlyph.CHECK, size = 16.dp, color = HoldColors.Accent); Spacer(Modifier.width(6.dp)) }
                        Text(stringResource(R.string.content_media_of, pickedIds.size),
                            style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted,
                            modifier = Modifier.testTag("create_selection_count"))
                    }
                    FrameSlots(pickedIds, thumbnails, video?.posterPickerId,
                        videoLengthLabel = video?.let { dev.hryshyn.remanence.ui.collage.SongBand.voiceLength(it.durationMs) },
                        enabled = !preparing,
                        onVideoClick = { previewVideo = true },
                        onAddPhotos = if (remaining > 0) pickPhotos else null,
                        onRemove = { id ->
                            if (id == video?.posterPickerId) viewModel.setVideoSquare(null)
                            else viewModel.removePickedPhoto(id)
                        })
                    Spacer(Modifier.height(12.dp))
                    if (remaining == 0) {
                        Text(stringResource(R.string.content_tray_full), textAlign = TextAlign.Center,
                            style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(horizontal = 8.dp, vertical = 11.dp)
                                .testTag("create_tray_full"))
                    }
                    // ADR-021: the video square takes one photo's place; its first frame joins the photos.
                    VideoDraft(video, onVideo = viewModel::setVideoSquare,
                        photosFull = remaining == 0,
                        enabled = !preparing,
                        previewRequested = previewVideo,
                        onPreviewDismissed = { previewVideo = false },
                        actionsVisible = remaining > 0,
                        leading = {
                            TrayAction(ContentGlyph.IMAGE,
                                stringResource(if (pickedIds.isEmpty()) R.string.content_pick_photos else R.string.content_more_photos),
                                "create_pick_photos", enabled = !preparing && remaining > 0, onClick = pickPhotos)
                        },
                        recordButton = { open, enabled ->
                            TrayAction(ContentGlyph.VIDEO, stringResource(R.string.content_record_video),
                                "video_record", enabled = enabled, onClick = open)
                        })
                }
            }
            Spacer(Modifier.height(12.dp))
            // 2 · The text: a sand card that opens the editor.
            val note = viewModel.noteEditor
            val letter = note.text.isNotBlank() && viewModel.noteSides().letter != null
            TactileCard(HoldColors.Sand, HoldColors.SandEdge, 19.dp, Modifier.fillMaxWidth().testTag("create_text_module"),
                onClick = { onOpenSheet(ContentSheetKind.TEXT) }, enabled = !preparing) {
                Row(Modifier.fillMaxWidth().heightIn(min = ContentCardMinHeight).padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    PaperSketch(ContentCardIllustration)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(stringResource(when {
                            note.text.isBlank() -> R.string.content_text_empty
                            letter -> R.string.content_text_letter
                            else -> R.string.content_text_note
                        }), style = MaterialTheme.typography.titleMedium, color = HoldColors.Ink, modifier = Modifier.testTag("create_text_title"))
                        Spacer(Modifier.height(6.dp))
                        Text(note.text.ifBlank { stringResource(R.string.content_text_add) },
                            style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted,
                            maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.testTag("create_text_preview"))
                    }
                    Spacer(Modifier.width(12.dp))
                    Chevron()
                }
            }
            if (note.limitReached || !note.canIncludeInCapsule) {
                Text(stringResource(R.string.create_note_too_long), color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(top = 4.dp).testTag("create_note_limit_error"))
            }
            Spacer(Modifier.height(12.dp))
            // 3 · The sound: one active song or voice; the other draft waits (ADR-021).
            TactileCard(HoldColors.Field, HoldColors.LilacEdge, 19.dp, Modifier.fillMaxWidth().testTag("create_sound_row"),
                onClick = { onOpenSheet(ContentSheetKind.SOUND) }, enabled = !preparing) {
                Row(Modifier.fillMaxWidth().heightIn(min = ContentCardMinHeight).padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    SoundSummary(activeSound, songDraft, voiceDraft, artwork, viewModel.isResolvingMusicArtwork, modifier = Modifier.weight(1f))
                    Spacer(Modifier.width(12.dp))
                    Chevron()
                }
            }
            Spacer(Modifier.height(12.dp))
        }
        val preview by viewModel.generatorPreview.collectAsStateWithLifecycle()
        val notice = createPreviewNotice(preview)?.let { stringResource(it) }
            ?: viewModel.collageChoices.notice?.let { stringResource(R.string.create_no_fitting_expression) }
        if (notice != null) {
            Text(
                notice,
                color = HoldColors.Error,
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.fillMaxWidth().padding(top = 10.dp).testTag("collage_notice"),
            )
        }
        val needed = PhotoSelectionState.MIN_PHOTOS - viewModel.photoSelection.selectedIds.size
        if (needed > 0) {
            Text(pluralStringResource(R.plurals.content_needs_photos, needed, needed), textAlign = TextAlign.Center,
                style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted,
                modifier = Modifier.fillMaxWidth().padding(top = 12.dp).testTag("create_requirement"))
        }
        Spacer(Modifier.height(if (notice != null || needed > 0) 8.dp else 16.dp))
        ForwardAction(
            text = stringResource(if (preparing) R.string.create_preparing_expressions else R.string.content_choose_design),
            tag = "create_next", onClick = onContinue,
            enabled = !preparing && viewModel.photoSelection.canProceed && viewModel.noteEditor.canIncludeInCapsule,
            busy = preparing,
        )
    }
}

/** Which editor the content screen has open over itself. */
internal enum class ContentSheetKind { TEXT, SOUND }

/** How long "choose a design" waits for a cover that is still loading. */
internal const val COVER_GRACE_MS = 2_000L

/** In the cover's place while the picked song's cover is being looked up. */
@Composable
internal fun CoverLoading() {
    val label = stringResource(R.string.content_cover_loading)
    androidx.compose.material3.CircularProgressIndicator(
        Modifier.size(20.dp).semantics { contentDescription = label }.testTag("music_cover_loading"),
        color = HoldColors.Accent, strokeWidth = 2.dp)
}

/** The sound as a card shows it: the active song or voice, or the empty sketch. */
@Composable
private fun SoundSummary(
    active: CreateViewModel.SoundKind,
    song: dev.hryshyn.remanence.core.data.network.MusicTrackHit?,
    voice: RecordedVoice?,
    artwork: androidx.compose.ui.graphics.ImageBitmap?,
    coverLoading: Boolean,
    modifier: Modifier = Modifier,
) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        val songOn = active == CreateViewModel.SoundKind.SONG && song != null
        val voiceOn = active == CreateViewModel.SoundKind.VOICE && voice != null
        when {
            songOn -> TiltedCover {
                if (artwork != null) androidx.compose.foundation.Image(artwork, null, Modifier.fillMaxSize(),
                    contentScale = androidx.compose.ui.layout.ContentScale.Crop)
                else if (coverLoading) CoverLoading()
                else Glyph(ContentGlyph.MUSIC, size = 26.dp, color = HoldColors.Accent)
            }
            voiceOn -> TiltedCover { Glyph(ContentGlyph.MIC, size = 26.dp, color = HoldColors.Accent) }
            else -> RecordSketch(ContentCardIllustration)
        }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            val title = when {
                songOn -> song.title
                voiceOn -> stringResource(R.string.content_sound_voice,
                    dev.hryshyn.remanence.ui.collage.SongBand.voiceLength(voice.durationMs))
                else -> stringResource(R.string.content_sound_title)
            }
            Text(title, style = MaterialTheme.typography.titleMedium, color = HoldColors.Ink, maxLines = 1, overflow = TextOverflow.Ellipsis,
                modifier = Modifier.testTag("create_sound_title"))
            Spacer(Modifier.height(6.dp))
            when {
                songOn -> {
                    Text(song.artists.joinToString(", "), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted,
                        maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.testTag("create_sound_subtitle"))
                    Text(stringResource(R.string.content_song_service), style = MaterialTheme.typography.bodySmall,
                        color = HoldColors.Muted, modifier = Modifier.padding(top = 3.dp))
                }
                voiceOn -> StaticWave(22, Modifier.fillMaxWidth().height(20.dp))
                else -> Text(stringResource(R.string.content_sound_caption), style = MaterialTheme.typography.bodyMedium,
                    color = HoldColors.Muted)
            }
        }
    }
}

/** The four frame slots in one row: prints with a "×", the video with its corners, dashed blanks. */
@Composable
private fun FrameSlots(
    ids: List<String>,
    thumbnails: Map<String, androidx.compose.ui.graphics.ImageBitmap?>,
    videoId: String?,
    videoLengthLabel: String?,
    enabled: Boolean,
    onVideoClick: () -> Unit,
    onRemove: (String) -> Unit,
    /** An empty slot opens the gallery, like "+ photos". */
    onAddPhotos: (() -> Unit)? = null,
) {
    val addPhotosLabel = stringResource(R.string.content_pick_photos)
    Row(Modifier.fillMaxWidth().testTag("create_photo_tiles"), horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically) {
        repeat(PhotoSelectionState.MAX_PHOTOS) { index ->
            val uri = ids.getOrNull(index)
            if (uri == null) {
                BlankSlot(index + 1, extra = index >= PhotoSelectionState.MIN_PHOTOS,
                    modifier = Modifier.weight(1f).clip(RoundedCornerShape(8.dp))
                        .clickable(enabled = enabled && onAddPhotos != null, role = Role.Button,
                            onClickLabel = addPhotosLabel) { onAddPhotos?.invoke() }
                        .testTag("create_blank_slot_$index"))
                return@repeat
            }
            val isVideo = uri == videoId
            val label = stringResource(R.string.create_photo_selection_label, index + 1, ids.size)
            Box(Modifier.weight(1f).aspectRatio(1f)) {
                Box(Modifier.fillMaxSize().shadow(2.dp, RoundedCornerShape(8.dp)).clip(RoundedCornerShape(8.dp))
                    .background(if (isVideo) HoldColors.Ink else HoldColors.OnAccent)
                    .testTag("create_photo_tile_$index")
                    .then(if (isVideo) Modifier.clickable(enabled = enabled, role = Role.Button, onClick = onVideoClick) else Modifier)
                    .semantics { contentDescription = label }) {
                    val bitmap = thumbnails[uri]
                    when {
                        bitmap != null -> androidx.compose.foundation.Image(bitmap, null,
                            Modifier.fillMaxSize().testTag("create_photo_tile_image_$index"),
                            contentScale = androidx.compose.ui.layout.ContentScale.Crop)
                        !thumbnails.containsKey(uri) -> androidx.compose.material3.CircularProgressIndicator(
                            strokeWidth = 1.dp, modifier = Modifier.size(18.dp).align(Alignment.Center)
                                .testTag("create_photo_tile_pending_$index"))
                        else -> Text(stringResource(R.string.create_audit_thumbnail_failed),
                            style = MaterialTheme.typography.labelSmall, color = HoldColors.Muted, textAlign = TextAlign.Center,
                            modifier = Modifier.align(Alignment.Center).padding(4.dp).testTag("create_photo_tile_failed_$index"))
                    }
                    if (isVideo) {
                        androidx.compose.foundation.Canvas(Modifier.fillMaxSize().testTag("create_photo_tile_video_$index")) {
                            viewfinder(androidx.compose.ui.graphics.Color.White)
                        }
                        if (videoLengthLabel != null) Text(videoLengthLabel, color = HoldColors.OnAccent,
                            style = MaterialTheme.typography.labelSmall,
                            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 3.dp).testTag("create_video_length"))
                    }
                }
                RemoveBadge(
                    if (isVideo) stringResource(R.string.content_video_remove) else stringResource(R.string.content_photo_remove, index + 1),
                    "create_photo_remove_$index", enabled) { onRemove(uri) }
            }
        }
    }
}

/** The editor sheets of the content screen: text, or sound with its two tabs. */
@Composable
private fun ContentSheetHost(kind: ContentSheetKind, viewModel: CreateViewModel, onDismiss: () -> Unit) {
    when (kind) {
        // The sheet is Astra's size (about 58% of a phone); the field takes all of it below the heading,
        // so a long letter scrolls inside the field.
        ContentSheetKind.TEXT -> ContentSheet(onDismiss, "create_text_sheet", fixedHeight = 464.dp) {
            SheetHeading(stringResource(R.string.content_text_empty), stringResource(R.string.content_sound_done),
                "create_text_done", onDismiss)
            val note = viewModel.noteEditor
            val focus = remember { androidx.compose.ui.focus.FocusRequester() }
            androidx.compose.material3.OutlinedTextField(
                value = note.text,
                onValueChange = note::onChange,
                placeholder = { Text(stringResource(R.string.content_text_placeholder), color = HoldColors.Muted) },
                textStyle = MaterialTheme.typography.bodyLarge.copy(color = HoldColors.Ink),
                isError = note.limitReached || !note.canIncludeInCapsule,
                shape = RoundedCornerShape(8.dp),
                colors = androidx.compose.material3.OutlinedTextFieldDefaults.colors(
                    unfocusedContainerColor = HoldColors.Field, focusedContainerColor = HoldColors.Field,
                    unfocusedBorderColor = androidx.compose.ui.graphics.Color.Transparent,
                    focusedBorderColor = HoldColors.Accent),
                modifier = Modifier.fillMaxWidth().weight(1f).heightIn(min = 112.dp)
                    .focusRequester(focus).testTag("create_note_input"),
            )
            LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
            // One quiet line under the field: where a long text goes, and how much is left.
            Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.Top) {
                val hint = when {
                    note.limitReached || !note.canIncludeInCapsule -> null
                    note.text.isBlank() -> null
                    viewModel.noteSides().letter != null -> R.string.content_side_letter_body
                    else -> R.string.content_side_note_body
                }
                Text(if (note.limitReached || !note.canIncludeInCapsule) stringResource(R.string.create_note_too_long)
                    else hint?.let { stringResource(it) } ?: "",
                    style = MaterialTheme.typography.bodySmall,
                    color = if (note.limitReached || !note.canIncludeInCapsule) MaterialTheme.colorScheme.error else HoldColors.Muted,
                    modifier = Modifier.weight(1f).testTag("create_letter_hint"))
                val left = note.charsLeft
                if (left != null && note.chars >= LetterSplit.LETTER_COUNT_FROM) {
                    Text(stringResource(R.string.create_note_chars_left, left), style = MaterialTheme.typography.bodySmall,
                        color = HoldColors.Muted, modifier = Modifier.padding(start = 12.dp).testTag("create_note_count"))
                }
            }
        }
        ContentSheetKind.SOUND -> ContentSheet(onDismiss, "create_sound_panel", fixedHeight = 496.dp) {
            val songDraft by viewModel.songDraft.collectAsStateWithLifecycle()
            val voiceDraft by viewModel.voiceDraft.collectAsStateWithLifecycle()
            val activeSound by viewModel.activeSoundKind.collectAsStateWithLifecycle()
            val artwork by viewModel.musicArtworkBitmap.collectAsStateWithLifecycle()
            val context = LocalContext.current
            val repository = remember(context) {
                (context.applicationContext as RemanenceApplication).container.apiStack.musicSearchRepository
            }
            var voiceTab by rememberSaveable { mutableStateOf(activeSound == CreateViewModel.SoundKind.VOICE) }
            SheetHeading(stringResource(R.string.content_sound_title), stringResource(R.string.content_sound_done),
                "create_sound_done", onDismiss)
            SegmentTabs(
                listOf(
                    Triple(stringResource(R.string.content_sound_music), "create_sound_song",
                        activeSound == CreateViewModel.SoundKind.SONG && songDraft != null),
                    Triple(stringResource(R.string.create_sound_voice), "create_sound_voice",
                        activeSound == CreateViewModel.SoundKind.VOICE && voiceDraft != null),
                ),
                selected = if (voiceTab) 1 else 0,
                onSelect = {
                    voiceTab = it == 1
                    viewModel.setActiveSound(if (voiceTab) CreateViewModel.SoundKind.VOICE else CreateViewModel.SoundKind.SONG)
                },
            )
            // Only the body scrolls; the frame keeps its height across tabs.
            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(top = 18.dp, bottom = 8.dp)
                .testTag("create_sound_body")) {
                if (voiceTab) {
                    VoiceDraft(voiceDraft, onVoice = viewModel::setVoiceNote, songChosen = songDraft != null, enabled = true)
                } else {
                    MusicPickerContent(
                        search = repository::search, vmSelection = songDraft, selectedArtwork = artwork,
                        artworkLoading = viewModel.isResolvingMusicArtwork,
                        onSelect = viewModel::setMusicSelection, onClearSelection = viewModel::clearMusicSelection,
                        inline = true,
                    )
                }
            }
        }
    }
}

/**
 * Picker inventory in picker order; tapping reversibly changes inclusion.
 * Unchecked items stay visible. Only selected IDs enter sealing/generation.
 * A thumbnail decode failure never discards the underlying selection.
 */
@Composable
internal fun PickedPhotoTiles(
    selectedIds: List<String>,
    thumbnails: Map<String, androidx.compose.ui.graphics.ImageBitmap?>,
    includedIds: Set<String> = selectedIds.toSet(),
    onToggle: ((String) -> Unit)? = null,
    enabled: Boolean = true,
    /** The video's first frame: marked with the viewfinder corners. */
    videoId: String? = null,
    /** Tapping the video tile opens preview rather than toggling/deleting it. */
    onVideoClick: (() -> Unit)? = null,
    /** Tray mode: every tile gets an explicit remove control; tapping a photo does nothing. */
    onRemove: ((String) -> Unit)? = null,
    /** Duration badge on the video tile. */
    videoLengthLabel: String? = null,
) {
    if (selectedIds.isEmpty()) return
    Column(Modifier.fillMaxWidth().testTag("create_photo_tiles"),
        verticalArrangement = Arrangement.spacedBy(9.dp)) {
        selectedIds.chunked(3).forEachIndexed { row, ids ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                repeat(3) { column ->
                    val uri = ids.getOrNull(column)
                    if (uri == null) Spacer(Modifier.weight(1f)) else {
                        val index = row * 3 + column
                        val isVideoTile = uri == videoId
                        val included = uri in includedIds
                        val label = stringResource(R.string.create_photo_selection_label, index + 1, selectedIds.size)
                        val interactionModifier = when {
                            isVideoTile && onVideoClick != null ->
                                Modifier.clickable(enabled = enabled, role = Role.Button, onClick = onVideoClick)
                            !isVideoTile && onToggle != null ->
                                Modifier.toggleable(value = included, enabled = enabled, role = Role.Checkbox, onValueChange = { onToggle(uri) })
                            else -> Modifier
                        }
                        Box(Modifier.weight(1f).aspectRatio(1f).clip(RoundedCornerShape(8.dp))
                            .background(HoldColors.Field).testTag("create_photo_tile_$index")
                            .then(interactionModifier)
                            .semantics {
                                selected = included
                                contentDescription = label
                            }) {
                            val bitmap = thumbnails[uri]
                            if (bitmap != null) {
                                androidx.compose.foundation.Image(
                                    bitmap, contentDescription = null,
                                    modifier = Modifier.fillMaxSize().testTag("create_photo_tile_image_$index"),
                                    contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                                )
                            } else if (!thumbnails.containsKey(uri)) {
                                androidx.compose.material3.CircularProgressIndicator(
                                    strokeWidth = 1.dp,
                                    modifier = Modifier.size(20.dp).align(Alignment.Center)
                                        .testTag("create_photo_tile_pending_$index"),
                                )
                            } else {
                                Text(stringResource(R.string.create_audit_thumbnail_failed),
                                    style = MaterialTheme.typography.labelSmall, color = HoldColors.Muted,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier.align(Alignment.Center).padding(6.dp)
                                        .testTag("create_photo_tile_failed_$index"))
                            }
                            if (uri == videoId) {
                                androidx.compose.foundation.Canvas(Modifier.fillMaxSize()
                                    .testTag("create_photo_tile_video_$index")) {
                                    viewfinder(androidx.compose.ui.graphics.Color.White)
                                }
                            }
                            if (onRemove == null) {
                                Box(Modifier.align(Alignment.BottomEnd).padding(5.dp).size(20.dp)
                                    .background(if (included) HoldColors.Accent else HoldColors.Paper, RoundedCornerShape(50))
                                    .border(1.5.dp, HoldColors.Accent, RoundedCornerShape(50))
                                    .testTag("create_photo_tile_indicator_$index"),
                                    contentAlignment = Alignment.Center) {
                                    if (included) Text("✓", color = HoldColors.OnAccent, style = MaterialTheme.typography.labelSmall,
                                        modifier = Modifier.testTag("create_photo_tile_check_$index"))
                                }
                            } else {
                                val removeLabel = if (isVideoTile) stringResource(R.string.content_video_remove)
                                else stringResource(R.string.content_photo_remove, index + 1)
                                // Exactly the visible button: no 48dp touch-target growth, so a tap
                                // near the middle of a tile can never delete the photo or the video.
                                val exactTouch = object : androidx.compose.ui.platform.ViewConfiguration
                                by androidx.compose.ui.platform.LocalViewConfiguration.current {
                                    override val minimumTouchTargetSize: androidx.compose.ui.unit.DpSize
                                        get() = androidx.compose.ui.unit.DpSize.Zero
                                }
                                androidx.compose.runtime.CompositionLocalProvider(
                                    androidx.compose.ui.platform.LocalViewConfiguration provides exactTouch,
                                ) {
                                    Box(Modifier.align(Alignment.TopEnd).padding(3.dp).size(28.dp)
                                        .background(HoldColors.Ink.copy(alpha = .62f), RoundedCornerShape(50))
                                        .clickable(enabled = enabled, role = Role.Button) { onRemove(uri) }
                                        .semantics { contentDescription = removeLabel }
                                        .testTag("create_photo_remove_$index"),
                                        contentAlignment = Alignment.Center) {
                                        Text("×", color = HoldColors.Paper, style = MaterialTheme.typography.labelLarge)
                                    }
                                }
                                if (isVideoTile && videoLengthLabel != null) {
                                    Text(videoLengthLabel, color = androidx.compose.ui.graphics.Color.White,
                                        style = MaterialTheme.typography.labelSmall,
                                        modifier = Modifier.align(Alignment.BottomStart).padding(6.dp)
                                            .testTag("create_video_length"))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * T150 explicit composition browsing surface (spec `expression`/`selected`):
 * the whole-capsule chooser fills this distinct screen — never embedded in
 * the content form. Select freezes the displayed candidate; publish needs a
 * frozen choice; back returns to the form with every input retained.
 */
@Composable
private fun ContentAndCompositionFlow(
    viewModel: CreateViewModel,
    onExit: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val step by viewModel.step.collectAsStateWithLifecycle()
    val cropSlot by viewModel.cropSlot.collectAsStateWithLifecycle()
    val preview by viewModel.generatorPreview.collectAsStateWithLifecycle()
    val flowError by viewModel.flowError.collectAsStateWithLifecycle()
    val publishError by viewModel.publishError.collectAsStateWithLifecycle()
    var awaitingComposition by rememberSaveable { mutableStateOf(false) }
    var reviewing by rememberSaveable { mutableStateOf(false) }
    val session = viewModel.collageChoices
    val frozen = viewModel.frozenCollageSelection
    val scope = rememberCoroutineScope()
    val sources = when (val current = preview) {
        is GeneratorPreviewState.Ready -> current.sources
        is GeneratorPreviewState.NotePending -> current.sources
        else -> emptyList()
    }
    val source = sources.firstOrNull { it.contentId == cropSlot }
    val geometry = cropSlot?.let(viewModel::cropSlotGeometry)
    val staged = source != null && geometry != null
    val corrections by viewModel.cropCorrections.collectAsStateWithLifecycle()

    // Stay with the user's content until there is a drawable first sheet.
    // The chooser below remains mounted across this boundary.
    // A cover still on its way is worth a moment, never more: the card can go on without it.
    var coverWaitOver by remember { mutableStateOf(false) }
    LaunchedEffect(awaitingComposition) {
        coverWaitOver = false
        if (awaitingComposition) {
            kotlinx.coroutines.delay(COVER_GRACE_MS)
            coverWaitOver = true
        }
    }
    LaunchedEffect(awaitingComposition, session.isPreparing, session.candidates, session.notice, preview,
        viewModel.isResolvingMusicArtwork, coverWaitOver) {
        if (awaitingComposition) {
            if (!session.isPreparing && (!viewModel.isResolvingMusicArtwork || coverWaitOver) && session.candidates.isNotEmpty()) {
                viewModel.goToCompose()
                awaitingComposition = false
            } else if (preview is GeneratorPreviewState.Idle || session.notice != null || preview is GeneratorPreviewState.Unavailable ||
                preview is GeneratorPreviewState.Rejected || preview is GeneratorPreviewState.Incompatible) {
                awaitingComposition = false
            }
        }
    }
    LaunchedEffect(frozen) { if (frozen == null) reviewing = false }
    val back = {
        when {
            cropSlot != null -> { viewModel.closeCrop(); Unit }
            awaitingComposition -> { awaitingComposition = false; Unit }
            reviewing -> reviewing = false
            step == CreateViewModel.Step.COMPOSE && frozen != null -> viewModel.clearFrozenCollageSelection()
            step == CreateViewModel.Step.COMPOSE -> { viewModel.backToContent(); Unit }
            // Content is the first step after the recipient: leaving asks first.
            else -> { awaitingComposition = false; onExit() }
        }
    }
    BackHandler(onBack = back)
    var contentSheet by rememberSaveable { mutableStateOf<ContentSheetKind?>(null) }
    BackHandler(enabled = contentSheet != null && step == CreateViewModel.Step.CONTENT) { contentSheet = null }
    Box(modifier.fillMaxSize()) {
    Column(Modifier.fillMaxSize().testTag("create_screen_scroll")) {
        HoldFlowHeader(onBack = back, onClose = onExit)
        // Animation is keyed, the content is not: retain the preparer/choice
        // while the ready first sheet replaces the content form.
        AstraStepArrival(rememberAstraMotion(), listOf(step, cropSlot, reviewing, frozen != null),
            Modifier.weight(1f).fillMaxWidth().padding(horizontal =
            if (step == CreateViewModel.Step.COMPOSE) 18.dp else HoldSpace.pageGutter())
            .padding(bottom = 16.dp)) {
            if (step == CreateViewModel.Step.CONTENT) {
                ContentStepContent(viewModel, awaitingComposition,
                    if (publishError != null) stringResource(R.string.create_audit_publish_error)
                    else if (flowError != null) stringResource(R.string.create_audit_guard) else null,
                    onOpenSheet = { contentSheet = it }) { awaitingComposition = true }
            }
            CollageStepChooser(
                viewModel,
                modifier = if (step == CreateViewModel.Step.COMPOSE) Modifier.fillMaxSize() else Modifier.size(0.dp),
                onSlotTap = { viewModel.openCrop(it) },
                // The back, its flip and the place belong to the chosen layout's style and review, not the layout browse.
                backChrome = step == CreateViewModel.Step.COMPOSE && !staged && frozen != null,
                contentWrapper = { canvas, nav ->
                    if (step == CreateViewModel.Step.COMPOSE) {
                        if (staged) {
                            Column(Modifier.fillMaxSize()) {
                                CropStageContent(
                                    source = requireNotNull(source), slotAspect = requireNotNull(geometry).slotAspect,
                                    baseCrop = geometry.baseCrop, correction = corrections[cropSlot],
                                    onUpdate = viewModel::updateCrop, onReset = viewModel::resetCrop,
                                    onDone = { scope.launch { viewModel.applyCropAndClose() } },
                                    modifier = Modifier.weight(1f).fillMaxWidth(),
                                )
                                if (flowError != null) Text(stringResource(R.string.create_audit_guard), color = MaterialTheme.colorScheme.error,
                                    style = MaterialTheme.typography.bodySmall, modifier = Modifier.testTag("create_guard_error"))
                            }
                        } else {
                            Column(Modifier.fillMaxSize()) {
                                Text(
                                    stringResource(if (reviewing) R.string.create_review_title else if (frozen != null)
                                        R.string.hold_selected_title else R.string.hold_compose_title),
                                    style = MaterialTheme.typography.headlineSmall,
                                    modifier = Modifier.padding(bottom = 12.dp).testTag("create_step_label"),
                                )
                                Box(Modifier.weight(1f).fillMaxWidth().testTag("compose_art_space")) { canvas() }
                                if (reviewing) {
                                    Text(stringResource(R.string.create_review_body),
                                        style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted,
                                        modifier = Modifier.padding(vertical = 16.dp))
                                    ForwardAction(stringResource(R.string.create_attach_capsule), "create_publish",
                                        viewModel::attach, enabled = viewModel.isFrozenCollageDrawable)
                                    TextButton(onClick = { reviewing = false }, modifier = Modifier.fillMaxWidth()
                                        .testTag("create_review_back")) { Text(stringResource(R.string.create_back_to_expression)) }
                                } else {
                                    // A chosen layout is refined in place: its other styles
                                    // replace the browse arrows until Back.
                                    if (frozen != null) CollageStyleDots(session, { viewModel.switchCollageStyle(it) },
                                        Modifier.padding(bottom = 4.dp))
                                    else nav()
                                    Text(stringResource(R.string.hold_crop_hint), textAlign = TextAlign.Center,
                                        color = HoldColors.Muted, style = MaterialTheme.typography.bodySmall,
                                        modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp).testTag("crop_hint"))
                                    ForwardAction(
                                        stringResource(if (frozen == null) R.string.create_this_one else R.string.create_continue),
                                        if (frozen == null) "collage_select" else "create_compose_continue",
                                        onClick = {
                                            if (frozen != null) reviewing = true
                                            else if (viewModel.selectCollageCandidate(session.displayIndex))
                                                viewModel.freezeCollageSelection()
                                        },
                                        enabled = !session.isPreparing && viewModel.isDisplayedCollageDrawable,
                                    )
                                }
                                val error = flowError ?: publishError
                                if (error != null) Text(stringResource(if (publishError != null) R.string.create_audit_publish_error else R.string.create_audit_guard), color = MaterialTheme.colorScheme.error,
                                    style = MaterialTheme.typography.bodySmall, modifier = Modifier.testTag("create_guard_error"))
                            }
                        }
                    }
                },
            )
        }
    }
    val openSheet = contentSheet
    if (openSheet != null && step == CreateViewModel.Step.CONTENT) {
        ContentSheetHost(openSheet, viewModel) { contentSheet = null }
    }
    }
}

/** What goes on the back of the card, drawn like the back of a card. */
@Composable
private fun PostcardBackCode(code: String) {
    val clipboard = LocalContext.current.getSystemService(android.content.ClipboardManager::class.java)
    var copied by remember(code) { mutableStateOf(false) }
    val mono = remember { androidx.compose.ui.text.font.FontFamily(androidx.compose.ui.text.font.Font(R.font.nimbus_mono_ps_regular)) }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(stringResource(R.string.pending_card_write_title), style = MaterialTheme.typography.titleMedium)
        Column(
            Modifier.fillMaxWidth()
                .background(HoldColors.Sand, RoundedCornerShape(14.dp))
                .padding(horizontal = 20.dp, vertical = 22.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            // remanence.to/c opens straight on the code entry.
            Text(android.net.Uri.parse(dev.hryshyn.remanence.BuildConfig.API_BASE_URL).host.orEmpty() + "/c",
                style = MaterialTheme.typography.titleMedium, color = HoldColors.Ink,
                modifier = Modifier.testTag("create_pending_site"))
            Text(code, style = MaterialTheme.typography.headlineLarge.copy(fontFamily = mono, letterSpacing = 2.sp),
                color = HoldColors.Ink, modifier = Modifier.testTag("create_pending_code"))
        }
        dev.hryshyn.remanence.ui.hold.HoldTextButton(onClick = {
            clipboard?.setPrimaryClip(android.content.ClipData.newPlainText("remanence", code)); copied = true
        }, modifier = Modifier.testTag("create_pending_copy")) {
            Text(stringResource(if (copied) R.string.pending_card_copied else R.string.pending_card_copy))
        }
        Text(stringResource(R.string.pending_card_write_body), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
    }
}

@Composable
private fun ForwardAction(
    text: String,
    tag: String,
    onClick: () -> Unit,
    enabled: Boolean = true,
    busy: Boolean = false,
) {
    Button(onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth().testTag(tag)) {
        Text(text, Modifier.weight(1f), textAlign = TextAlign.Start)
        if (busy) androidx.compose.material3.CircularProgressIndicator(
            modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
        else Text("→", style = MaterialTheme.typography.titleLarge)
    }
}

/**
 * Production collage chooser for the generator content step (T002 cutover).
 * A Ready (or note-pending) preview mounts the real [CollageChoiceHost] with
 * the session input, preview sources, and the production crop source; any
 * other preview state renders a typed notice. Never exposes
 * `generator_preview_*` semantics for this flow. Selection is explicit-only: the Select action
 * selects the displayed candidate and freezes it against the exact input
 * object the host built from (publish stays fail-closed on its own guard).
 */
@Composable
private fun CollageStepChooser(
    viewModel: CreateViewModel,
    modifier: Modifier = Modifier,
    onSlotTap: ((String) -> Unit)? = null,
    /** The Design step: the preview turns over, its stamp cycles, "Place & date" edits the postmark. */
    backChrome: Boolean = false,
    contentWrapper: @Composable (CanvasParcel, NavParcel) -> Unit,
) {
    val preview by viewModel.generatorPreview.collectAsStateWithLifecycle()
    val backStamp by viewModel.backStamp.collectAsStateWithLifecycle()
    val stampArt = dev.hryshyn.remanence.ui.capsule.rememberPostcardStampArt()
    val haptics = rememberRemanenceHaptics()
    var placeDateOpen by remember { mutableStateOf(false) }
    var showBack by remember { mutableIntStateOf(0) }
    val musicSelection by viewModel.musicSelection.collectAsStateWithLifecycle()
    val artwork by viewModel.musicArtwork.collectAsStateWithLifecycle()
    val artworkBitmap by viewModel.musicArtworkBitmap.collectAsStateWithLifecycle()
    val voice by viewModel.voiceNote.collectAsStateWithLifecycle()
    val video by viewModel.videoSquare.collectAsStateWithLifecycle()
    val input = viewModel.collageChooserInputFor(musicSelection)
    val track = viewModel.collageChooserTrackFor(musicSelection)
    val musicAction = rememberTrackServiceAction(track)
    val musicActionLabel = track?.let {
        stringResource(R.string.track_open_action, it.title, it.artistDisplay)
    }
    val sources = when (val current = preview) {
        is GeneratorPreviewState.Ready -> current.sources
        is GeneratorPreviewState.NotePending -> current.sources
        else -> emptyList()
    }
    val videoPosterId = input?.let { viewModel.posterContentId(it.photos) }
    if (input != null && sources.isNotEmpty()) {
        val sides = viewModel.noteSides()
        CollageChoiceHost(
            session = viewModel.collageChoices, input = input, sources = sources,
            // The front's note, as sealed: a long text prints only its start, the rest is the back.
            note = sides.front.takeIf { it.isNotEmpty() }, letter = sides.letter,
            wholeText = if (dev.hryshyn.remanence.BuildConfig.REMANENCE_LETTER_ENABLED) (sides.letter ?: sides.front).takeIf { it.isNotEmpty() } else null,
            track = track,
            cropSource = viewModel.collageCropSource ?: remember { dev.hryshyn.remanence.ui.collage.CollageCropSource { null } },
            artwork = artwork, artworkBitmap = artworkBitmap, voice = voice?.words,
            videoPosterContentId = videoPosterId,
            videoDurationMs = video?.durationMs,
            frozenCandidateId = { viewModel.frozenCollageSelection?.candidateId },
            onNavigate = viewModel::clearFrozenCollageSelection, onMeasured = viewModel::onPreviewMeasured,
            onPrepared = viewModel::onCandidatePrepared, prepareInputs = viewModel.prepareInputs(),
            onShown = viewModel::onTelemetryShown,
            onSlotTap = onSlotTap, candidateBuilder = { viewModel.buildAllFamilySealedCandidates(it) },
            onMusicClick = musicAction, musicActionLabel = musicActionLabel,
            showSelectInNavigation = false, contentWrapper = contentWrapper, modifier = modifier,
            backStamp = backStamp, backChrome = backChrome,
            selfAddressed = viewModel.confirmedRecipient.collectAsStateWithLifecycle().value.let { viewModel.isSelfAddressed },
            onStampTap = stampArt?.let { art -> { haptics.perform(HapticCue.Tick); viewModel.cycleBackStamp(art.variantCount(backStamp)) } },
            onPlaceDate = if (backChrome && stampArt != null) ({ placeDateOpen = true }) else null,
            showBack = showBack,
        )
    }
    if (placeDateOpen && backChrome && stampArt != null) {
        PlaceDateDialog(
            stamp = backStamp, art = stampArt,
            onDone = { stamp ->
                viewModel.setBackStampPlaceDate(stamp)
                placeDateOpen = false
                showBack++
            },
            onCancel = { placeDateOpen = false },
        )
    }
}

@StringRes
internal fun createPreviewNotice(preview: GeneratorPreviewState): Int? = when (preview) {
    is GeneratorPreviewState.Rejected -> when {
        "select 3..4 photos" in preview.reasons -> R.string.create_audit_photos_count
        "photos must be unique" in preview.reasons -> R.string.create_audit_photos_duplicate
        "the note exceeds its byte limit" in preview.reasons -> R.string.create_note_too_long
        else -> R.string.create_no_fitting_expression
    }
    is GeneratorPreviewState.Unavailable -> if (preview.reason == "could not read a selected photo")
        R.string.create_audit_photos_unreadable else R.string.create_audit_preview_unavailable
    is GeneratorPreviewState.Incompatible -> R.string.create_no_fitting_expression
    else -> null
}

@StringRes
internal fun createLookupFailureCopy(reason: RecipientLookupUiState.Failure): Int = when (reason) {
    RecipientLookupUiState.Failure.NETWORK -> R.string.create_audit_lookup_network
    RecipientLookupUiState.Failure.SIGN_IN -> R.string.create_audit_lookup_signin
    RecipientLookupUiState.Failure.SERVER -> R.string.create_audit_lookup_server
    RecipientLookupUiState.Failure.RECENT_IDENTITY -> R.string.create_audit_recent_identity
    else -> R.string.create_audit_lookup_failed
}

/**
 * Fixed user-facing copy for the mounted Create send state. Typed
 * [CreateViewModel.CreateUploadStatus] error codes stay on the status object
 * for logic and diagnostics and must never be interpolated here.
 */
@StringRes
internal fun createUploadPendingCopy(status: CreateViewModel.CreateUploadStatus): Int =
    when (status) {
        is CreateViewModel.CreateUploadStatus.PublicationIssue -> when (status.kind) {
            CreateViewModel.PublicationIssueKind.LIMIT -> R.string.send_publication_limit
            CreateViewModel.PublicationIssueKind.ACCESS_UNAVAILABLE -> R.string.send_publication_unavailable
            CreateViewModel.PublicationIssueKind.UNKNOWN ->
                if (status.retryable) R.string.send_publication_unknown_retry else R.string.send_publication_unknown
        }
        is CreateViewModel.CreateUploadStatus.RetryableFailure -> R.string.create_audit_upload_retry
        is CreateViewModel.CreateUploadStatus.TerminalFailure -> R.string.create_audit_upload_terminal
        else -> R.string.create_audit_upload_pending
    }

private fun revokeActionEnabled(status: CreateViewModel.CapsuleRevokeStatus): Boolean =
    when (status) {
        CreateViewModel.CapsuleRevokeStatus.Idle -> true
        CreateViewModel.CapsuleRevokeStatus.InFlight -> false
        is CreateViewModel.CapsuleRevokeStatus.Succeeded -> false
        is CreateViewModel.CapsuleRevokeStatus.Failed ->
            status.reason != dev.hryshyn.remanence.core.data.network.CapsuleRevokeFailure.WINDOW_EXPIRED &&
                status.reason != dev.hryshyn.remanence.core.data.network.CapsuleRevokeFailure.CAPSULE_STATE_INVALID &&
                status.reason != dev.hryshyn.remanence.core.data.network.CapsuleRevokeFailure.CAPSULE_NOT_FOUND
    }

@StringRes
internal fun createRevokeCopy(status: CreateViewModel.CapsuleRevokeStatus.Failed): Int =
    when (status.reason) {
        dev.hryshyn.remanence.core.data.network.CapsuleRevokeFailure.NETWORK ->
            R.string.create_audit_revoke_network
        dev.hryshyn.remanence.core.data.network.CapsuleRevokeFailure.WINDOW_EXPIRED,
        dev.hryshyn.remanence.core.data.network.CapsuleRevokeFailure.CAPSULE_STATE_INVALID,
        dev.hryshyn.remanence.core.data.network.CapsuleRevokeFailure.CAPSULE_NOT_FOUND,
        -> R.string.create_audit_revoke_expired
        dev.hryshyn.remanence.core.data.network.CapsuleRevokeFailure.AUTH_INVALID ->
            R.string.create_audit_session_expired
        else -> R.string.create_audit_revoke_failed
    }

/** Calm recipient line above the viewfinder: a handle wins, else the frozen phone/email target. */
internal fun frontRecipientLabel(handle: String?, destination: String?): String? =
    handle?.takeIf { it.isNotBlank() } ?: destination?.takeIf { it.isNotBlank() }

/** The sender's picked photos, downsampled, for the "your collage" cover tile. */
/**
 * Draws the frozen collage for the "your collage" cover: the same expression,
 * front text, track, cover art and voice the composed postcard shows, through
 * the real collage paint pass. Once per frozen choice; the photo three-up
 * stays as the tile when the collage cannot be drawn.
 */
@Composable
private fun OrderedOwnCollageRender(viewModel: CreateViewModel, ordered: dev.hryshyn.remanence.ui.create.ordered.OrderedPostcardState) {
    val frozen = viewModel.frozenCollageSelection ?: return
    val preview by viewModel.generatorPreview.collectAsStateWithLifecycle()
    val musicSelection by viewModel.musicSelection.collectAsStateWithLifecycle()
    val artworkBitmap by viewModel.musicArtworkBitmap.collectAsStateWithLifecycle()
    val voice by viewModel.voiceNote.collectAsStateWithLifecycle()
    val measurer = dev.hryshyn.remanence.ui.collage.rememberCollageTextMeasurer()
    val track = viewModel.collageChooserTrackFor(musicSelection)
    // As the chooser prints it: the layout's sealed front, else the field's front.
    val noteArg = viewModel.noteSides().front.takeIf { it.isNotBlank() }
    val note = if (noteArg == null) null else frozen.expression.input.note?.takeIf { it.isNotBlank() } ?: noteArg
    val key = frozen.candidateId.take(12) + "-" + Integer.toHexString(listOf(note, track?.trackId, artworkBitmap != null, voice?.let { it.durationMs to it.words.peaks.contentHashCode() }).hashCode())
    val sources = when (val current = preview) {
        is GeneratorPreviewState.Ready -> current.sources
        is GeneratorPreviewState.NotePending -> current.sources
        else -> emptyList()
    }
    LaunchedEffect(key, sources, measurer) {
        if (ordered.ownCollageKey == key || sources.isEmpty()) return@LaunchedEffect
        val images = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
            sources.mapNotNull { source ->
                android.graphics.BitmapFactory.decodeByteArray(source.jpegBytes, 0, source.jpegBytes.size)
                    ?.asImageBitmap()?.let { source.contentId to it }
            }.toMap()
        }
        // Text layout uses the shared measurer, so prepare and paint stay on the main thread.
        val front = dev.hryshyn.remanence.ui.create.ordered.OwnCollageCover.render(
            frozen.expression, note, track, images, measurer, artworkBitmap, voice?.words,
        ) ?: return@LaunchedEffect
        ordered.offerOwnCollage(dev.hryshyn.remanence.ui.create.ordered.OwnCollageCover.variant(front, key), key)
    }
}

private fun orderedOwnPhotos(preview: GeneratorPreviewState): List<android.graphics.Bitmap> {
    val sources = when (preview) {
        is GeneratorPreviewState.Ready -> preview.sources
        is GeneratorPreviewState.NotePending -> preview.sources
        else -> emptyList()
    }
    return sources.take(3).mapNotNull { src ->
        val longest = maxOf(src.widthPx, src.heightPx).coerceAtLeast(1)
        var sample = 1
        while (longest / (sample * 2) >= 720) sample *= 2
        android.graphics.BitmapFactory.decodeByteArray(src.jpegBytes, 0, src.jpegBytes.size,
            android.graphics.BitmapFactory.Options().apply { inSampleSize = sample })
    }
}
