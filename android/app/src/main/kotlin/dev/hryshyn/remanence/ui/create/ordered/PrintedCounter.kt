package dev.hryshyn.remanence.ui.create.ordered

import androidx.compose.ui.platform.LocalResources
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.foundation.Canvas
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
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.billing.PostcardBilling
import dev.hryshyn.remanence.billing.PrintedPack
import dev.hryshyn.remanence.billing.PromoResult
import dev.hryshyn.remanence.billing.PurchaseResult
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldInput
import dev.hryshyn.remanence.ui.hold.HoldSecondaryButton
import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.rememberRemanenceHaptics
import kotlinx.coroutines.launch

internal val PostcardLine = Color(0xFFD9D6CC)
internal val WarmInk = Color(0xFF6B5A3F)

/** Quiet Home pill: always one logo stamp, the count, "+". Pale at 0 and shown at 0 too; it is the only Home surface of this feature. */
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
        LogoStamp(Modifier.width(21.dp), muted = balance == 0)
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
 * Stamp booklet body. Everything acts through [billing]; in the lab a pack tap
 * adds its stamps at once. Real stamps have no checkout yet, so their booklet offers
 * no packs. The promo row is always open (no accordion) and the column scrolls, so it stays reachable on small screens and at 2x font.
 */
@Composable
fun PrintedCounterSheetContent(billing: PostcardBilling, onClose: () -> Unit, modifier: Modifier = Modifier) {
    val ent by billing.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val haptics = rememberRemanenceHaptics()
    var promo by remember { mutableStateOf("") }
    var promoMsg by remember { mutableStateOf<Pair<String, Boolean>?>(null) }
    var applying by remember { mutableStateOf(false) }
    val resources = LocalResources.current
    val lab = billing.isLab && !ent.serverStamps
    LaunchedEffect(billing) { billing.refresh() }
    var added by remember { mutableStateOf<Int?>(null) }
    fun applyPromo() {
        if (applying) return
        applying = true
        scope.launch {
            val result = billing.redeemPromo(promo)
            applying = false
            if (result is PromoResult.Applied) { haptics.perform(HapticCue.Tick); promo = "" }
            promoMsg = when (result) {
                is PromoResult.Applied -> if (result.credited == 1) resources.getString(R.string.ordered_promo_ok)
                    else resources.getString(R.string.ordered_counter_added, result.credited)
                PromoResult.AlreadyUsed -> resources.getString(R.string.ordered_promo_used)
                PromoResult.Unknown -> resources.getString(R.string.ordered_promo_unknown)
                PromoResult.Empty -> resources.getString(R.string.ordered_promo_empty)
                PromoResult.RateLimited -> resources.getString(R.string.music_picker_rate_limited)
                PromoResult.Offline -> resources.getString(R.string.pending_sender_network)
            } to (result is PromoResult.Applied)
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
        Spacer(Modifier.height(14.dp))
        RulePicture()
        Spacer(Modifier.height(8.dp))
        Text(stringResource(R.string.ordered_rule), style = MaterialTheme.typography.bodyLarge, color = HoldColors.Ink,
            modifier = Modifier.testTag("counter_rule"))
        Spacer(Modifier.height(14.dp))
        Booklet(ent.printedBalance, packs = !ent.serverStamps) { pack ->
            scope.launch {
                if (billing.buyPrintedPack(pack) is PurchaseResult.Granted) {
                    haptics.perform(HapticCue.Tick)
                    added = pack.count
                }
            }
        }
        added?.let { n ->
            Text(stringResource(R.string.ordered_counter_added, n), style = MaterialTheme.typography.bodySmall, color = WarmInk,
                modifier = Modifier.padding(start = 4.dp, top = 8.dp).testTag("counter_flash"))
        }
        Spacer(Modifier.height(10.dp))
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
            if (msg != null) msg.first else if (lab) stringResource(R.string.ordered_promo_lab_hint) else stringResource(R.string.ordered_promo_hint),
            style = MaterialTheme.typography.bodySmall,
            color = when (msg?.second) { true -> WarmInk; false -> HoldColors.Error; null -> HoldColors.Muted },
            modifier = Modifier.padding(start = 4.dp, top = 6.dp).testTag("counter_promo_message"),
        )
        Text(stringResource(R.string.ordered_counter_separate), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
            modifier = Modifier.padding(start = 4.dp, top = 12.dp).testTag("counter_separate_note"))
        if (lab) {
            Spacer(Modifier.height(4.dp))
            Text(stringResource(R.string.ordered_counter_lab_note), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
                modifier = Modifier.padding(start = 4.dp).testTag("counter_lab_note"))
        }
    }
}

/** The rule in one picture: a stamp, and the printed card it becomes. The words under it say the same. */
@Composable
private fun RulePicture() {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier.clearAndSetSemantics {}) {
        BigStamp(stringResource(R.string.ordered_stamp_word), Modifier.width(44.dp))
        Text("=", style = MaterialTheme.typography.titleLarge, color = HoldColors.Muted)
        Canvas(Modifier.size(width = 86.dp, height = 61.dp)) {
            scale(size.width / 82f, size.height / 58f, Offset.Zero) {
                rotate(-5f, Offset(31f, 21f)) {
                    drawRoundRect(Color(0x2624273D), Offset(0f, 1.2f), Size(62f, 43f), CornerRadius(2f))
                    drawRoundRect(Color.White, Offset.Zero, Size(62f, 43f), CornerRadius(2f))
                    drawRect(HoldColors.Lilac, Offset(2.5f, 2.5f), Size(57f, 38f))
                    drawPath(Path().apply { moveTo(2.5f, 33f); lineTo(20f, 18f); lineTo(32f, 29f); lineTo(40f, 22f); lineTo(59.5f, 37f); lineTo(59.5f, 40.5f); lineTo(2.5f, 40.5f); close() }, StampInk)
                    drawCircle(Color(0xFFF0BD74), 5f, Offset(46f, 13f))
                }
                translate(20f, 15f) {
                    rotate(3f, Offset(31f, 21f)) {
                        drawRoundRect(Color(0x2624273D), Offset(0f, 1.2f), Size(62f, 43f), CornerRadius(2f))
                        drawRoundRect(StampPaper, Offset.Zero, Size(62f, 43f), CornerRadius(2f))
                        drawLine(Color(0x40333951), Offset(33f, 7f), Offset(33f, 36f), .8f)
                        listOf(Triple(6f, 12f, 20f), Triple(6f, 17f, 22f), Triple(6f, 22f, 17f), Triple(38f, 24f, 18f), Triple(38f, 29f, 18f), Triple(38f, 34f, 11f))
                            .forEach { (x, y, long) -> drawLine(Color(0xFF8D92AD), Offset(x, y), Offset(x + long, y), 1.1f) }
                        drawRect(StampInk, Offset(47f, 5f), Size(10f, 13f))
                    }
                }
            }
        }
    }
}

/** The booklet draws at most this many stamps; the rest are a number. */
private const val DrawnStamps = 10

/** The stamps there are on one page, and tear-off packs of 1, 3 and 5 under it. */
@Composable
private fun Booklet(have: Int, packs: Boolean, onPack: (PrintedPack) -> Unit) {
    val shape = RoundedCornerShape(topStart = 5.dp, topEnd = 14.dp, bottomEnd = 14.dp, bottomStart = 5.dp)
    val drawn = minOf(have, DrawnStamps)
    val word = stringResource(R.string.ordered_stamp_word)
    Column(Modifier.fillMaxWidth().clip(shape).background(StampInk).padding(start = 18.dp, end = 8.dp, bottom = 8.dp).testTag("stamp_booklet")) {
        Row(Modifier.fillMaxWidth().padding(start = 2.dp, end = 6.dp, top = 9.dp, bottom = 9.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(stringResource(R.string.ordered_booklet_title), Modifier.weight(1f), color = StampPaper,
                style = TextStyle(fontFamily = StampSerif, fontStyle = FontStyle.Italic, fontSize = 20.sp))
            Text(if (have > 0) pluralStringResource(R.plurals.ordered_counter_balance, have, have) else stringResource(R.string.ordered_booklet_empty),
                color = Color(0xFFE7E5F4), style = MaterialTheme.typography.bodyMedium, modifier = Modifier.testTag("counter_balance"))
        }
        Column(Modifier.fillMaxWidth().background(StampPaper).padding(horizontal = 14.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
            for (row in 0 until if (drawn > 5) 2 else 1) Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                for (cell in 0 until 5) if (row * 5 + cell < drawn) BigStamp(word, Modifier.weight(1f)) else StampSlot(Modifier.weight(1f))
            }
            if (have > drawn) Text(stringResource(R.string.ordered_booklet_more, have - drawn), Modifier.align(Alignment.End).testTag("counter_more"),
                style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
        }
        if (packs) PrintedPack.entries.forEach { pack -> PackRow(pack) { onPack(pack) } }
    }
}

/** The language on screen, for money. */
@Composable
internal fun currentLocale(): java.util.Locale =
    androidx.compose.ui.platform.LocalConfiguration.current.locales[0] ?: java.util.Locale.getDefault()

@Composable
private fun PackRow(pack: PrintedPack, onClick: () -> Unit) {
    val stamps = pluralStringResource(R.plurals.ordered_postcards, pack.count, pack.count)
    val cd = stringResource(R.string.ordered_pack_add_cd, stamps)
    val locale = currentLocale()
    Row(
        Modifier.fillMaxWidth().background(StampPaper)
            .drawBehind {
                // The perforation that the pack tears along.
                val step = 9.dp.toPx()
                var x = step / 2
                while (x < size.width) { drawCircle(StampInk, 2.dp.toPx(), Offset(x, 0f)); x += step }
            }
            .clickable(role = Role.Button, onClickLabel = cd, onClick = onClick)
            .heightIn(min = 60.dp).padding(horizontal = 12.dp, vertical = 9.dp).testTag("counter_pack_${pack.count}"),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Five to a row, like the booklet's page.
        Column(Modifier.width(85.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            repeat((pack.count + 4) / 5) { row ->
                Row { repeat(minOf(5, pack.count - row * 5)) { LogoStamp(Modifier.width(if (pack.count >= 5) 17.dp else 22.dp)) } }
            }
        }
        Column(Modifier.weight(1f)) {
            Text(stamps, style = MaterialTheme.typography.bodyLarge, color = HoldColors.Ink)
            Text(pluralStringResource(R.plurals.ordered_printed_cards, pack.count, pack.count), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
            if (pack != PrintedPack.ONE) Text(stringResource(R.string.ordered_pack_each, pack.pricePerStamp(locale)), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
        }
        Text(pack.price(locale), color = HoldColors.Ink, style = TextStyle(fontFamily = StampSerif, fontSize = 21.sp))
    }
}
