package dev.hryshyn.remanence.pending

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.auth.AccessPage
import dev.hryshyn.remanence.ui.auth.HandleSetupContent
import dev.hryshyn.remanence.ui.hold.HoldSpace
import dev.hryshyn.remanence.ui.motion.AstraEnterTransition
import dev.hryshyn.remanence.ui.motion.rememberAstraMotion

/**
 * The one place a handle is chosen: before the first postcard is made, or from
 * Settings. It is chosen once ([PendingHandleSetupViewModel]); the account's
 * id, keys and tokens stay as they are, and a failure keeps what was typed.
 */
@Composable
fun PendingHandleSetupScreen(
    viewModel: PendingHandleSetupViewModel,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val field by viewModel.field.collectAsStateWithLifecycle()
    val state by viewModel.state.collectAsStateWithLifecycle()
    // Once committed the root re-reads the account and leaves this page.
    val busy = state is PendingHandleSetupViewModel.SetupState.Working ||
        state is PendingHandleSetupViewModel.SetupState.Committed
    val failed = state as? PendingHandleSetupViewModel.SetupState.Failed
    BackHandler { if (!busy) onBack() }
    // The handle may already have been chosen on the web or another phone.
    LaunchedEffect(viewModel) { viewModel.adoptExisting() }

    AstraEnterTransition(motion = rememberAstraMotion()) {
        Box(modifier.fillMaxSize().testTag("pending_handle_setup")) {
            AccessPage(onBack = onBack, backEnabled = !busy) {
                Box(Modifier.weight(1f).fillMaxWidth().padding(bottom = HoldSpace.Group)) {
                    HandleSetupContent(
                        handle = field,
                        onChange = { if (it.length <= MAX_TYPED) viewModel.onFieldChange(it) },
                        busy = busy,
                        onContinue = viewModel::save,
                        serverError = failed?.let { stringResource(it.message.stringRes()) },
                    )
                }
            }
        }
    }
}

/** A handle is at most 30 characters. */
private const val MAX_TYPED = 30

private fun PendingHandleSetupViewModel.PendingHandleSetupMessage.stringRes(): Int =
    when (this) {
        PendingHandleSetupViewModel.PendingHandleSetupMessage.INVALID_HANDLE ->
            R.string.pending_handle_setup_invalid
        PendingHandleSetupViewModel.PendingHandleSetupMessage.CONFLICT ->
            R.string.pending_handle_setup_conflict
        PendingHandleSetupViewModel.PendingHandleSetupMessage.NETWORK ->
            R.string.pending_handle_setup_network
        PendingHandleSetupViewModel.PendingHandleSetupMessage.SESSION_CHANGED ->
            R.string.pending_handle_setup_session
        PendingHandleSetupViewModel.PendingHandleSetupMessage.GENERIC ->
            R.string.pending_handle_setup_generic
    }
