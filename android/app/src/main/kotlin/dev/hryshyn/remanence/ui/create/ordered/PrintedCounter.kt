package dev.hryshyn.remanence.ui.create.ordered

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.billing.PostcardBilling
import dev.hryshyn.remanence.billing.PrintedPack
import dev.hryshyn.remanence.billing.PromoResult
import dev.hryshyn.remanence.billing.PurchaseResult
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldInput
import dev.hryshyn.remanence.ui.hold.HoldSecondaryButton
import kotlinx.coroutines.launch

internal val PostcardLine = Color(0xFFD9D6CC)
internal val WarmInk = Color(0xFF6B5A3F)

/** Quiet Home pill: postcard icon, balance, "+". Shown at 0 too; it is the only Home surface of this feature. */
@Composable
fun PrintedPostcardPill(balance: Int, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val label = stringResource(R.string.ordered_counter_pill_cd, balance)
    Row(
        modifier
            .testTag("home_printed_pill")
            .heightIn(min = 34.dp)
            .clip(RoundedCornerShape(50))
            .background(Color.White)
            .border(1.dp, PostcardLine, RoundedCornerShape(50))
            .clickable(role = Role.Button, onClick = onClick)
            .clearAndSetSemantics { contentDescription = label }
            .padding(start = 11.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        val tint = if (balance > 0) HoldColors.Ink else HoldColors.Muted
        Icon(painterResource(R.drawable.ic_postcard), null, Modifier.size(width = 20.dp, height = 14.dp), tint = tint)
        Text(balance.toString(), color = tint, style = MaterialTheme.typography.bodyLarge)
        Box(Modifier.size(26.dp).clip(RoundedCornerShape(50)).background(HoldColors.Lilac), contentAlignment = Alignment.Center) {
            Text("+", color = HoldColors.Ink, style = MaterialTheme.typography.bodyLarge)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PrintedCounterSheet(billing: PostcardBilling, onDismiss: () -> Unit) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = HoldColors.Paper,
        modifier = Modifier.testTag("counter_sheet"),
    ) { PrintedCounterSheetContent(billing, onDismiss) }
}

/**
 * Counter sheet body. Everything acts through [billing]; in the lab a pack tap
 * credits at once. The promo row is always open (no accordion) and the column
 * scrolls, so it stays reachable on small screens and at 2x font.
 */
@Composable
fun PrintedCounterSheetContent(billing: PostcardBilling, onClose: () -> Unit, modifier: Modifier = Modifier) {
    val ent by billing.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var promo by remember { mutableStateOf("") }
    var promoMsg by remember { mutableStateOf<Pair<Int, Boolean>?>(null) }
    var added by remember { mutableStateOf<Int?>(null) }
    fun applyPromo() {
        scope.launch {
            promoMsg = when (billing.redeemPromo(promo)) {
                is PromoResult.Applied -> { promo = ""; R.string.ordered_promo_ok to true }
                PromoResult.AlreadyUsed -> R.string.ordered_promo_used to false
                PromoResult.Unknown -> R.string.ordered_promo_unknown to false
                PromoResult.Empty -> R.string.ordered_promo_empty to false
            }
        }
    }
    Column(
        modifier.fillMaxWidth().verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp).padding(bottom = 16.dp).navigationBarsPadding()
            .testTag("counter_sheet_content"),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.ordered_counter_title), style = MaterialTheme.typography.titleMedium, color = HoldColors.Ink,
                modifier = Modifier.weight(1f).semantics { heading() }.testTag("counter_title"))
            val close = stringResource(R.string.ordered_sheet_close)
            IconButton(onClose, Modifier.size(40.dp).semantics { contentDescription = close }.testTag("counter_close")) {
                Icon(painterResource(R.drawable.ic_close), null, Modifier.size(20.dp), tint = HoldColors.Muted)
            }
        }
        Text(stringResource(R.string.ordered_counter_explain), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Ink)
        Spacer(Modifier.height(12.dp))
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color.White).padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Icon(painterResource(R.drawable.ic_postcard), null, Modifier.size(width = 26.dp, height = 19.dp), tint = HoldColors.Ink)
            Text(pluralStringResource(R.plurals.ordered_counter_balance, ent.printedBalance, ent.printedBalance),
                style = MaterialTheme.typography.bodyLarge, color = HoldColors.Ink, modifier = Modifier.testTag("counter_balance"))
        }
        Text(stringResource(R.string.ordered_counter_separate), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
            modifier = Modifier.padding(start = 4.dp, top = 6.dp, bottom = 10.dp).testTag("counter_separate_note"))
        added?.let { n ->
            Text(stringResource(R.string.ordered_counter_added, n), style = MaterialTheme.typography.bodySmall, color = WarmInk,
                modifier = Modifier.padding(start = 4.dp, bottom = 8.dp).testTag("counter_flash"))
        }
        PrintedPack.entries.forEach { pack ->
            PackRow(pack) {
                scope.launch {
                    if (billing.buyPrintedPack(pack) is PurchaseResult.Granted) added = pack.count
                }
            }
        }
        Spacer(Modifier.height(6.dp))
        // Always open: field + apply on one compact row.
        Text(stringResource(R.string.ordered_promo_label), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
            modifier = Modifier.padding(start = 4.dp, bottom = 6.dp))
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.weight(1f)) {
                HoldInput(promo, { promo = it.take(32); promoMsg = null }, Modifier.fillMaxWidth().testTag("counter_promo_field"),
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, autoCorrectEnabled = false, imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions(onDone = { applyPromo() }),
                    label = null)
            }
            HoldSecondaryButton(::applyPromo, Modifier.testTag("counter_promo_apply")) {
                Text(stringResource(R.string.ordered_promo_apply))
            }
        }
        val msg = promoMsg
        Text(
            if (msg != null) stringResource(msg.first) else if (billing.isLab) stringResource(R.string.ordered_promo_lab_hint) else stringResource(R.string.ordered_promo_hint),
            style = MaterialTheme.typography.bodySmall,
            color = when (msg?.second) { true -> WarmInk; false -> HoldColors.Error; null -> HoldColors.Muted },
            modifier = Modifier.padding(start = 4.dp, top = 6.dp).testTag("counter_promo_message"),
        )
        if (billing.isLab) {
            Spacer(Modifier.height(10.dp))
            Text(stringResource(R.string.ordered_counter_lab_note), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
                modifier = Modifier.padding(start = 4.dp).testTag("counter_lab_note"))
        }
    }
}

@Composable
private fun PackRow(pack: PrintedPack, onClick: () -> Unit) {
    val cards = pluralStringResource(R.plurals.ordered_postcards, pack.count, pack.count)
    val cd = stringResource(R.string.ordered_pack_add_cd, cards)
    Row(
        Modifier.fillMaxWidth().padding(bottom = 8.dp).heightIn(min = 52.dp).clip(RoundedCornerShape(16.dp)).background(Color.White)
            .clickable(role = Role.Button, onClickLabel = cd, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 10.dp).testTag("counter_pack_${pack.count}"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(cards, style = MaterialTheme.typography.bodyLarge, color = HoldColors.Ink)
            when (pack) {
                PrintedPack.THREE -> R.string.ordered_pack_each_3
                PrintedPack.FIVE -> R.string.ordered_pack_each_5
                PrintedPack.ONE -> null
            }?.let { Text(stringResource(it), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted) }
        }
        Text(pack.priceLabel, style = MaterialTheme.typography.bodyLarge, color = HoldColors.Ink)
        Spacer(Modifier.width(10.dp))
        Box(Modifier.size(26.dp).clip(RoundedCornerShape(50)).background(HoldColors.Lilac), contentAlignment = Alignment.Center) {
            Text("+", color = HoldColors.Ink, style = MaterialTheme.typography.bodyLarge)
        }
    }
}
