package dev.hryshyn.remanence.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.billing.PostcardBilling
import dev.hryshyn.remanence.billing.PostcardBillingLabControls
import dev.hryshyn.remanence.billing.PostcardEntitlements
import dev.hryshyn.remanence.ui.hold.HoldColors

/** Quiet QA rows for the debug/beta postcard billing lab: jump straight to any trial/balance state. */
@Composable
fun PostcardBillingLabSection(billing: PostcardBilling, controls: PostcardBillingLabControls) {
    val ent by billing.state.collectAsStateWithLifecycle()
    Column(Modifier.fillMaxWidth().testTag("settings_billing_lab"), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.ordered_lab_title), Modifier.semantics { heading() },
            style = MaterialTheme.typography.labelSmall, color = HoldColors.Muted)
        Text(
            if (ent.fullVersion) stringResource(R.string.ordered_lab_status_full, ent.printedBalance)
            else stringResource(R.string.ordered_lab_status, ent.ownCardTrialRemaining, PostcardEntitlements.OWN_CARD_TRIAL_SENDS, ent.printedBalance),
            style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
            modifier = Modifier.padding(bottom = 2.dp).testTag("settings_lab_status"),
        )
        SettingsGroup {
            SettingsActionRow(stringResource(R.string.ordered_lab_trial_reset), onClick = { controls.setOwnCardTrial(PostcardEntitlements.OWN_CARD_TRIAL_SENDS) },
                modifier = Modifier.testTag("settings_lab_trial_reset"))
            SettingsActionRow(stringResource(R.string.ordered_lab_trial_zero), onClick = { controls.setOwnCardTrial(0) },
                modifier = Modifier.testTag("settings_lab_trial_zero"))
            SettingsActionRow(stringResource(if (ent.fullVersion) R.string.ordered_lab_lock else R.string.ordered_lab_unlock),
                onClick = { controls.setFullVersion(!ent.fullVersion) }, modifier = Modifier.testTag("settings_lab_full_toggle"))
            SettingsActionRow(stringResource(R.string.ordered_lab_balance_zero), onClick = { controls.setPrintedBalance(0) },
                modifier = Modifier.testTag("settings_lab_balance_zero"))
            SettingsActionRow(stringResource(R.string.ordered_lab_promos_reset), onClick = controls::resetPromoCodes,
                modifier = Modifier.testTag("settings_lab_promos_reset"))
        }
    }
}
