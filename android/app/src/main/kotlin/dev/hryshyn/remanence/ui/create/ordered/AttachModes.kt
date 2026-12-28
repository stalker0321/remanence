package dev.hryshyn.remanence.ui.create.ordered

import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.heading
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.hryshyn.remanence.billing.PostcardBilling
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.billing.PostcardEntitlements
import dev.hryshyn.remanence.ui.hold.HoldButton
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.motion.AstraStepArrival
import dev.hryshyn.remanence.ui.motion.rememberAstraMotion

/** The two ways to send once the capsule is attached. */
enum class AttachMode { OWN, ORDER }

/** Native segmented switch: "your own card" | "order delivery" (with a neutral "balance: N" when N >= 1). */
@Composable
fun AttachModeSwitch(mode: AttachMode, printedBalance: Int, onMode: (AttachMode) -> Unit, modifier: Modifier = Modifier) {
    val switchLabel = stringResource(R.string.ordered_mode_switch_cd)
    Row(
        modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(HoldColors.Field).padding(3.dp)
            .selectableGroup().semantics { contentDescription = switchLabel }.testTag("attach_mode_switch"),
    ) {
        AttachMode.entries.forEach { m ->
            val on = m == mode
            val sub = if (m == AttachMode.ORDER && printedBalance >= 1) stringResource(R.string.ordered_mode_balance, printedBalance) else null
            Column(
                Modifier.weight(1f).heightIn(min = 44.dp)
                    .then(if (on) Modifier.shadow(1.dp, RoundedCornerShape(11.dp)) else Modifier)
                    .clip(RoundedCornerShape(11.dp))
                    .background(if (on) Color.White else Color.Transparent)
                    .selectable(selected = on, role = Role.Tab, onClick = { onMode(m) })
                    .padding(horizontal = 6.dp, vertical = 6.dp)
                    .testTag(if (m == AttachMode.OWN) "attach_mode_own" else "attach_mode_order"),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
            ) {
                Text(stringResource(if (m == AttachMode.OWN) R.string.ordered_mode_own else R.string.ordered_mode_order),
                    color = if (on) HoldColors.Ink else HoldColors.Muted, style = MaterialTheme.typography.labelLarge,
                    textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (sub != null) Text(sub, color = if (on) WarmInk else HoldColors.Muted,
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp, lineHeight = 14.sp),
                    modifier = Modifier.testTag("attach_mode_balance"))
            }
        }
    }
}

/** Three tiny dots: filled = sends left. */
@Composable
fun TrialPips(remaining: Int, modifier: Modifier = Modifier) {
    Row(modifier.clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        repeat(PostcardEntitlements.OWN_CARD_TRIAL_SENDS) { i ->
            val on = i < remaining
            Box(Modifier.size(7.dp).clip(RoundedCornerShape(50))
                .then(if (on) Modifier.background(HoldColors.Accent) else Modifier.border(1.3.dp, Color(0xFFB7BACB), RoundedCornerShape(50))))
        }
    }
}

/**
 * Tab 1 body. Exhausted trial: a calm card, no camera (the [camera] slot is
 * never composed, so no permission request). Otherwise the camera plus one
 * quiet line about the trial; nothing at all once the full version is open.
 */
@Composable
fun ColumnScope.OwnCardTab(
    entitlements: PostcardEntitlements,
    lab: Boolean,
    onUnlock: () -> Unit,
    onToOrder: () -> Unit,
    camera: @Composable (Modifier) -> Unit,
) {
    if (!entitlements.canSendOwnCard) {
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).testTag("own_exhausted")) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(Color.White).padding(horizontal = 20.dp, vertical = 20.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)) {
                TrialPips(0)
                Text(stringResource(R.string.ordered_exhausted_title), style = MaterialTheme.typography.titleLarge.copy(fontSize = 21.sp, lineHeight = 26.sp),
                    color = HoldColors.Ink)
                Text(stringResource(R.string.ordered_exhausted_body), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted)
                HoldButton(onUnlock, Modifier.fillMaxWidth().padding(top = 6.dp).testTag("own_unlock")) {
                    Text(stringResource(R.string.ordered_unlock))
                }
                if (lab) Text(stringResource(R.string.ordered_unlock_lab), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
                    textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
            }
            Spacer(Modifier.height(14.dp))
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(HoldColors.Sand)
                    .clickable(role = Role.Button, onClick = onToOrder).padding(horizontal = 16.dp, vertical = 12.dp)
                    .testTag("own_to_order"),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(stringResource(R.string.ordered_exhausted_to_order), Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Ink)
                Box(Modifier.size(34.dp).clip(RoundedCornerShape(11.dp)).background(HoldColors.Paper), contentAlignment = Alignment.Center) {
                    Icon(painterResource(R.drawable.ic_next), null, Modifier.size(17.dp), tint = HoldColors.Ink)
                }
            }
        }
        return
    }
    camera(Modifier.weight(1f).fillMaxWidth())
    if (!entitlements.fullVersion) {
        val t = entitlements.ownCardTrialRemaining
        val last = t == 1
        Row(
            Modifier.fillMaxWidth().padding(top = 10.dp)
                .then(if (last) Modifier.clip(RoundedCornerShape(14.dp)).background(HoldColors.Sand).padding(horizontal = 14.dp, vertical = 10.dp) else Modifier.padding(horizontal = 2.dp))
                .testTag(if (last) "own_trial_last" else "own_trial_line"),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp),
        ) {
            TrialPips(t)
            Text(
                if (last) stringResource(R.string.ordered_trial_last)
                else stringResource(R.string.ordered_trial_left, t, PostcardEntitlements.OWN_CARD_TRIAL_SENDS),
                style = MaterialTheme.typography.bodyMedium, color = HoldColors.Ink, modifier = Modifier.weight(1f),
            )
            TrialInfoButton(lab)
        }
    }
}

/**
 * Tab 2 body: a calm explanation and a status line. The cover sheet opens only
 * from [onPickCover]; switching here never opens it.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ColumnScope.OrderIntroTab(printedBalance: Int, cover: CoverVariant?, onPickCover: () -> Unit) {
    Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).testTag("order_intro")) {
        Box(
            Modifier.fillMaxWidth().aspectRatio(1.48f).clip(RoundedCornerShape(12.dp))
                .background(if (cover == null) HoldColors.Field else Color.White)
                .border(1.dp, PostcardLine, RoundedCornerShape(12.dp))
                .clickable(role = Role.Button, onClickLabel = stringResource(R.string.ordered_pick_cover), onClick = onPickCover)
                .testTag("order_cover_frame"),
            contentAlignment = Alignment.Center,
        ) {
            if (cover != null) CoverImage(cover, Modifier.fillMaxSize())
            else Text(stringResource(R.string.ordered_cover_placeholder), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
        }
        Spacer(Modifier.height(14.dp))
        Text(stringResource(R.string.ordered_order_explain), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Ink,
            modifier = Modifier.testTag("order_intro_explain"))
        Spacer(Modifier.height(12.dp))
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
                .background(if (printedBalance >= 1) HoldColors.Sand else Color.White).padding(horizontal = 14.dp, vertical = 10.dp)
                .testTag("order_intro_status"),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(painterResource(R.drawable.ic_postcard), null, Modifier.size(width = 20.dp, height = 14.dp), tint = HoldColors.Ink)
            Text(
                if (printedBalance >= 1) pluralStringResource(R.plurals.ordered_order_status_balance, printedBalance, printedBalance)
                else stringResource(R.string.ordered_order_status_none),
                style = MaterialTheme.typography.bodyMedium, color = HoldColors.Ink,
            )
        }
        Spacer(Modifier.height(10.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf(R.string.ordered_fact_size, R.string.ordered_fact_transit, R.string.ordered_fact_address).forEach {
                Text(stringResource(it), style = MaterialTheme.typography.labelSmall, color = HoldColors.Muted,
                    modifier = Modifier.clip(RoundedCornerShape(50)).background(HoldColors.Field).padding(horizontal = 10.dp, vertical = 4.dp))
            }
        }
    }
    HoldButton(onPickCover, Modifier.fillMaxWidth().padding(top = 12.dp).testTag("order_pick_cover")) {
        Text(stringResource(R.string.ordered_pick_cover))
    }
}

/**
 * The step after "attach" in the lab: the switch, then the own-card camera or
 * the ordered intro. The mode lives in [ordered] so leaving the ordered flow
 * comes back to the same tab.
 */
@Composable
fun ColumnScope.AttachStep(
    billing: PostcardBilling,
    ordered: OrderedPostcardState,
    onUnlock: () -> Unit,
    camera: @Composable (Modifier) -> Unit,
) {
    val ent by billing.state.collectAsStateWithLifecycle()
    AttachModeSwitch(ordered.attachMode, ent.printedBalance, { ordered.attachMode = it })
    Spacer(Modifier.height(12.dp))
    AstraStepArrival(rememberAstraMotion(), ordered.attachMode, Modifier.weight(1f).fillMaxWidth()) {
        Column(Modifier.fillMaxSize()) {
            when (ordered.attachMode) {
                AttachMode.OWN -> OwnCardTab(ent, billing.isLab, onUnlock, { ordered.attachMode = AttachMode.ORDER }, camera)
                AttachMode.ORDER -> OrderIntroTab(if (ent.serverStamps) 0 else ent.printedBalance, ordered.chosen, ordered::openSheet)
            }
        }
    }
}

/** The quiet footer on the own-card "done" screen after a trial send. */
@Composable
fun SentTrialFooter(remaining: Int, modifier: Modifier = Modifier, lab: Boolean = false) {
    Row(modifier.fillMaxWidth().testTag("sent_trial_footer"), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(9.dp)) {
        TrialPips(remaining)
        Text(
            if (remaining > 0) pluralStringResource(R.plurals.ordered_sent_trial_left, remaining, remaining)
            else stringResource(R.string.ordered_sent_trial_none),
            style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted, modifier = Modifier.weight(1f),
        )
        TrialInfoButton(lab)
    }
}

/** A small circled "i" beside the free-sends line; its sheet explains the trial. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TrialInfoButton(lab: Boolean) {
    var open by rememberSaveable { mutableStateOf(false) }
    val label = stringResource(R.string.ordered_trial_info_cd)
    IconButton({ open = true }, Modifier.size(40.dp).semantics { contentDescription = label }.testTag("trial_info")) {
        Box(Modifier.size(20.dp).border(1.3.dp, HoldColors.Muted, RoundedCornerShape(50)), contentAlignment = Alignment.Center) {
            Text("i", color = HoldColors.Muted, style = MaterialTheme.typography.labelSmall, modifier = Modifier.clearAndSetSemantics {})
        }
    }
    if (open) ModalBottomSheet(
        onDismissRequest = { open = false },
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = HoldColors.Paper,
        modifier = Modifier.testTag("trial_info_sheet"),
    ) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp).padding(bottom = 24.dp).navigationBarsPadding(),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(stringResource(R.string.ordered_trial_info_title), style = MaterialTheme.typography.titleLarge, color = HoldColors.Ink,
                modifier = Modifier.semantics { heading() })
            listOfNotNull(
                R.string.ordered_trial_info_free,
                R.string.ordered_trial_info_full,
                R.string.ordered_trial_info_beta.takeIf { lab },
                R.string.ordered_trial_info_ordered,
            ).forEach { Text(stringResource(it), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Ink) }
        }
    }
}
