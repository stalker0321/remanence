package dev.hryshyn.remanence.ui.create.ordered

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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.billing.PrintedPack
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
                else stringResource(R.string.ordered_order_status_none, PrintedPack.ONE.price(currentLocale())),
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
    camera: @Composable (Modifier) -> Unit,
) {
    val ent by billing.state.collectAsStateWithLifecycle()
    AttachModeSwitch(ordered.attachMode, ent.printedBalance, { ordered.attachMode = it })
    Spacer(Modifier.height(12.dp))
    AstraStepArrival(rememberAstraMotion(), ordered.attachMode, Modifier.weight(1f).fillMaxWidth()) {
        Column(Modifier.fillMaxSize()) {
            when (ordered.attachMode) {
                AttachMode.OWN -> camera(Modifier.weight(1f).fillMaxWidth())
                AttachMode.ORDER -> OrderIntroTab(if (ent.serverStamps) 0 else ent.printedBalance, ordered.chosen, ordered::openSheet)
            }
        }
    }
}
