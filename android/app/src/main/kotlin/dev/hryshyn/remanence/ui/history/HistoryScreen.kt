package dev.hryshyn.remanence.ui.history

import dev.hryshyn.remanence.ui.hold.RecipientChip
import android.content.ClipData
import android.content.ClipboardManager
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.data.network.*
import dev.hryshyn.remanence.ui.hold.*
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

@Composable
fun HistoryScreen(
    state: HistoryUiState,
    onBack: () -> Unit,
    onSelect: (String) -> Unit,
    onBackToList: () -> Unit,
    onRefresh: () -> Unit,
    onMore: () -> Unit,
    canCancel: (OutgoingItem) -> Boolean,
    onRequestCancel: (String) -> Unit,
    onDismissCancel: () -> Unit,
    onConfirmCancel: () -> Unit,
    copyCode: (String) -> String?,
    onCreate: (() -> Unit)? = null,
    showHeader: Boolean = true,
    returnsStamp: (OutgoingItem) -> Boolean = { false },
    /** Capsules opened since the last look here: their rows stand out for this visit. */
    fresh: Set<String> = emptySet(),
) {
    val selected = state.selected
    val back = if (state.selectedKey != null) onBackToList else onBack
    val listScroll = rememberLazyListState()
    val detailScroll = rememberLazyListState()
    LaunchedEffect(state.selectedKey) {
        if (state.selectedKey != null) detailScroll.scrollToItem(0)
    }
    BackHandler(onBack = if (state.confirmKey != null) onDismissCancel else back)
    Column(Modifier.fillMaxSize().background(HoldColors.Paper).testTag("history_screen")) {
        if (showHeader || state.selectedKey != null) HoldFlowHeader(onBack = back, onClose = onBack, testKey = "history")
        val debugTiming = dev.hryshyn.remanence.ui.scan.ScanTiming.last(LocalContext.current)
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth().testTag("history_scroll"),
            state = if (state.selectedKey != null) detailScroll else listScroll,
            contentPadding = PaddingValues(horizontal = HoldSpace.pageGutter(), vertical = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(stringResource(R.string.history_title), style = MaterialTheme.typography.headlineLarge,
                        modifier = Modifier.semantics { heading() })
                    Text(stringResource(R.string.history_metadata_only), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
                }
            }
            state.outcome?.let { outcome -> item {
                Text(stringResource(when (outcome) {
                    HistoryCancelResult.SUCCEEDED ->
                        if (state.stampReturned) R.string.history_cancel_stamp_back else R.string.history_cancel_success
                    HistoryCancelResult.CONFLICT -> R.string.history_cancel_conflict
                    HistoryCancelResult.UNAVAILABLE -> R.string.history_cancel_unavailable
                    HistoryCancelResult.UNKNOWN -> R.string.history_cancel_unknown
                    HistoryCancelResult.SIGN_IN -> R.string.history_sign_in
                }), Modifier.testTag("history_cancel_outcome"))
            } }
            if (state.cancelling) item { Text(stringResource(R.string.history_cancelling), Modifier.testTag("history_cancelling")) }
            if (state.loading) item { Text(stringResource(R.string.history_loading), Modifier.testTag("history_loading")) }
            state.error?.let { failure -> item {
                Text(stringResource(historyFailureCopy(failure)), Modifier.testTag("history_error"), color = HoldColors.Error)
            } }
            if (state.loaded && !state.loading && state.error == null && state.items.isEmpty()) item {
                Column(Modifier.fillMaxWidth().padding(vertical = 24.dp).testTag("history_empty"),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    BlankPostcard(Modifier.size(width = 176.dp, height = 132.dp))
                    Text(stringResource(R.string.rework_history_empty_title), style = MaterialTheme.typography.titleLarge,
                        textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 320.dp).semantics { heading() })
                    Text(stringResource(R.string.rework_history_empty_detail), style = MaterialTheme.typography.bodyMedium,
                        color = HoldColors.Muted, textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 320.dp))
                    if (onCreate != null) HoldButton(onClick = onCreate, modifier = Modifier.testTag("history_create")) {
                        Text(stringResource(R.string.rework_history_make))
                    }
                }
            }
            if (selected != null) {
                item {
                    HistoryDetail(selected, canCancel(selected), returnsStamp(selected), onRequestCancel, copyCode)
                }
            } else {
                items(state.items, key = { it.key }) { entry ->
                    HistoryRow(entry, entry.status == OutgoingStatus.OPENED && entry.capsuleId in fresh) { onSelect(entry.key) }
                }
                if (state.nextCursor != null) item {
                    HoldButton(onClick = onMore, enabled = !state.loading && !state.cancelling,
                        modifier = Modifier.fillMaxWidth().testTag("history_more")) {
                        Text(stringResource(R.string.history_more))
                    }
                }
            }
            item {
                HoldTextButton(onClick = if (state.error == HistoryFailure.SIGN_IN) onBack else onRefresh,
                    enabled = !state.loading && !state.cancelling,
                    modifier = Modifier.fillMaxWidth().testTag("history_retry")) {
                    Text(stringResource(when {
                        state.error == HistoryFailure.SIGN_IN -> R.string.hold_back_to_home
                        state.error != null -> R.string.mvp_retry_connection
                        else -> R.string.history_refresh
                    }))
                }
            }
            // Debug builds: the last scan-to-open timing, selectable for copying.
            debugTiming?.let { timing ->
                item {
                    androidx.compose.foundation.text.selection.SelectionContainer {
                        Text(timing, style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
                            modifier = Modifier.fillMaxWidth().padding(top = 16.dp).testTag("debug_scan_timing"))
                    }
                }
            }
        }
    }
    if (state.confirmKey != null) AlertDialog(
        onDismissRequest = onDismissCancel,
        title = { Text(stringResource(R.string.create_audit_revoke_title)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.history_cancel_warning))
                if (state.items.find { it.key == state.confirmKey }?.let(returnsStamp) == true)
                    Text(stringResource(R.string.history_cancel_stamp), Modifier.testTag("history_cancel_stamp"))
            }
        },
        confirmButton = {
            HoldTextButton(onClick = onConfirmCancel, enabled = !state.cancelling,
                modifier = Modifier.testTag("history_cancel_confirm")) {
                Text(stringResource(R.string.create_audit_revoke_confirm), color = HoldColors.Destructive)
            }
        },
        dismissButton = {
            HoldTextButton(onClick = onDismissCancel, modifier = Modifier.testTag("history_cancel_keep")) {
                Text(stringResource(R.string.create_audit_revoke_keep))
            }
        },
    )
}

/** Cancelled, expired or never sent: still listed, but no longer on its way. */
internal fun isOver(status: OutgoingStatus): Boolean = when (status) {
    OutgoingStatus.REVOKED, OutgoingStatus.CANCELLED, OutgoingStatus.EXPIRED, OutgoingStatus.ABORTED -> true
    else -> false
}

/** The mark a postcard carries; drafts and unknown states carry none. */
internal fun postmarkOf(status: OutgoingStatus): PostmarkKind? = when {
    status == OutgoingStatus.OPENED -> PostmarkKind.INKED
    isOver(status) -> PostmarkKind.FADED
    status == OutgoingStatus.READY || status == OutgoingStatus.PENDING || status == OutgoingStatus.CLAIMED -> PostmarkKind.WAITING
    else -> null
}

/** Only a real opening date is stamped; the words beside it repeat it for everyone. */
@Composable
private fun StatusPostmark(item: OutgoingItem, modifier: Modifier) {
    val kind = postmarkOf(item.status) ?: return
    val opened = item.firstOpenedAt?.takeIf { kind == PostmarkKind.INKED }
        ?.let { runCatching { OffsetDateTime.parse(it).atZoneSameInstant(java.time.ZoneId.systemDefault()) }.getOrNull() }
    val locale = androidx.compose.ui.platform.LocalConfiguration.current.locales[0] ?: Locale.getDefault()
    Postmark(kind, modifier, day = opened?.dayOfMonth?.toString(),
        month = opened?.format(DateTimeFormatter.ofPattern("LLL", locale))?.trimEnd('.')?.lowercase(locale))
}

/** The site's warm card colour for what is new here. */
private val FreshPaper = androidx.compose.ui.graphics.Color(0xFFFDF8EC)

@Composable
private fun HistoryRow(item: OutgoingItem, fresh: Boolean, onClick: () -> Unit) {
    val over = isOver(item.status)
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(18.dp)
    Row(Modifier.fillMaxWidth().clip(shape).background(if (fresh) FreshPaper else HoldColors.Field.copy(alpha = if (over) .5f else 1f))
        .then(if (fresh) Modifier.border(1.5.dp, HoldColors.LilacEdge, shape) else Modifier)
        .heightIn(min = 64.dp).clickable(role = androidx.compose.ui.semantics.Role.Button, onClick = onClick)
        .testTag("history_row_${item.key}").padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (fresh) Box(Modifier.size(8.dp).clip(androidx.compose.foundation.shape.CircleShape).background(HoldColors.Accent)
                    .testTag("history_fresh_${item.key}"))
                Text(recipientLabel(item), style = MaterialTheme.typography.bodyLarge, color = if (over) HoldColors.Muted else HoldColors.Ink)
            }
            // The day it was sent never changes; what became of it is told under it.
            Text(item.publishedAt?.let { stringResource(R.string.history_published, historyDate(it)) }
                ?: stringResource(R.string.history_created, historyDate(item.createdAt)),
                style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
            val opened = item.firstOpenedAt?.takeIf { item.status == OutgoingStatus.OPENED }
            Text(if (opened != null) stringResource(R.string.history_opened, historyDate(opened)) else stringResource(statusCopy(item.status)),
                style = MaterialTheme.typography.bodySmall, color = if (fresh) HoldColors.Accent else HoldColors.Muted)
        }
        StatusPostmark(item, Modifier.size(width = 66.dp, height = 44.dp))
    }
}

@Composable
private fun HistoryDetail(item: OutgoingItem, cancellable: Boolean, returnsStamp: Boolean,
                          onCancel: (String) -> Unit, codeForCopy: (String) -> String?) {
    val context = LocalContext.current
    var copied by remember(item.key, item.code) { mutableStateOf<Boolean?>(null) }
    Column(Modifier.fillMaxWidth().testTag("history_detail"), verticalArrangement = Arrangement.spacedBy(20.dp)) {
        val over = isOver(item.status)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(recipientLabel(item), style = MaterialTheme.typography.headlineSmall, color = if (over) HoldColors.Muted else HoldColors.Ink)
            Text(stringResource(statusCopy(item.status)), style = MaterialTheme.typography.labelLarge,
                color = if (over) HoldColors.Muted else HoldColors.Ink,
                modifier = Modifier.testTag("history_status")
                    .background(if (over) HoldColors.Field else HoldColors.Lilac.copy(alpha = .65f), androidx.compose.foundation.shape.RoundedCornerShape(8.dp))
                    .padding(horizontal = 11.dp, vertical = 6.dp))
        }
        StatusPostmark(item, Modifier.size(width = 96.dp, height = 64.dp))
        }
        // When it happened, as one quiet card; "created" only matters for drafts.
        Column(Modifier.fillMaxWidth()
            .background(HoldColors.Field, androidx.compose.foundation.shape.RoundedCornerShape(12.dp))
            .padding(horizontal = 16.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (item.publishedAt == null) DetailDate(R.string.history_created, item.createdAt)
            item.publishedAt?.let { DetailDate(R.string.history_published, it) }
            item.firstOpenedAt?.let { DetailDate(R.string.history_opened, it) }
            item.revokedAt?.let { DetailDate(R.string.history_revoked, it) }
            item.expiresAt?.let { DetailDate(R.string.history_expires, it) }
        }
        val displayedCode = item.code
        if (displayedCode != null) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.history_code_label), style = MaterialTheme.typography.labelLarge, color = HoldColors.Muted)
                Text(displayedCode, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.testTag("history_code"))
                HoldButton(onClick = {
                    copied = runCatching {
                        val code = codeForCopy(item.key) ?: error("code is no longer available")
                        val clipboard = context.getSystemService(ClipboardManager::class.java) ?: error("clipboard unavailable")
                        clipboard.setPrimaryClip(ClipData.newPlainText("Remanence", code))
                    }.isSuccess
                }, modifier = Modifier.testTag("history_copy")) { Text(stringResource(R.string.history_copy)) }
                copied?.let {
                    Text(stringResource(if (it) R.string.history_copied else R.string.history_copy_failed),
                        Modifier.testTag("history_copy_result"))
                }
            }
        } else if (item.locatorStatus == LocatorStatus.RETIRED_OPEN) {
            Text(stringResource(R.string.history_code_retired), Modifier.testTag("history_code_unavailable"),
                style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
        }
        if (cancellable) Column {
            HoldTextButton(onClick = { onCancel(item.key) }, modifier = Modifier.testTag("history_cancel")) {
                Text(stringResource(R.string.create_published_cancel), color = HoldColors.Muted)
            }
            item.cancelDeadline?.let { DetailDate(R.string.history_cancel_deadline, it) }
            if (returnsStamp) Text(stringResource(R.string.history_cancel_stamp), Modifier.padding(top = 6.dp),
                style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
        } else if (item.status == OutgoingStatus.READY || item.status == OutgoingStatus.PENDING) {
            Text(stringResource(R.string.history_cancel_unavailable), Modifier.testTag("history_no_cancel"),
                style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
        }
    }
}

/** [typed] is null until the name field is in use: then its suggestions replace the cards. */
@Composable
fun RecipientHistory(state: RecentUiState, typed: String?, enabled: Boolean, onRetry: () -> Unit, onSelect: (String) -> Unit) {
    if (typed != null && state.items.isNotEmpty()) RecipientSuggestions(state.items, typed, enabled, onSelect)
    else RecentRecipients(state, enabled, onRetry, onSelect)
}

@Composable
fun RecentRecipients(state: RecentUiState, enabled: Boolean, onRetry: () -> Unit, onSelect: (String) -> Unit) {
    Column(Modifier.fillMaxWidth().padding(top = 16.dp).testTag("recent_recipients"),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.history_recent), Modifier.semantics { heading() }, style = MaterialTheme.typography.labelLarge)
        when {
            state.loading -> Text(stringResource(R.string.history_loading), Modifier.testTag("recent_loading"))
            state.error != null -> {
                Text(stringResource(historyFailureCopy(state.error)), Modifier.testTag("recent_error"), color = HoldColors.Muted)
                HoldTextButton(onClick = onRetry, enabled = enabled, modifier = Modifier.testTag("recent_retry")) {
                    Text(stringResource(if (state.error == HistoryFailure.SIGN_IN) R.string.hold_back_to_home else R.string.mvp_retry_connection))
                }
            }
            state.loaded && state.items.isEmpty() -> Text(stringResource(R.string.history_recent_empty), Modifier.testTag("recent_empty"), color = HoldColors.Muted)
            else -> state.items.take(RECENT_CARDS).forEach { recipient ->
                RecipientChip(
                    monogram = recipient.handle.take(1),
                    label = "\u2068@${recipient.handle}\u2069",
                    enabled = enabled,
                    onClick = { onSelect(recipient.userId) },
                    modifier = Modifier.testTag("recent_${recipient.userId}"),
                )
            }
        }
    }
}

/** The freshest people get a card; everyone else is a tap on the name field away. */
internal const val RECENT_CARDS = 4

/**
 * People already sent to whose handle fits what is typed ("@" or not, any
 * case): those starting with it first, then those containing it, each in order
 * of the last send. An empty field offers everyone.
 */
internal fun matchingRecipients(items: List<RecentRecipient>, typed: String): List<RecentRecipient> {
    val query = typed.trim().removePrefix("@").lowercase(Locale.ROOT)
    val (starting, others) = items.partition { it.handle.startsWith(query, ignoreCase = true) }
    return starting + others.filter { it.handle.contains(query, ignoreCase = true) }
}

/**
 * The compact list right under the name field while it is being used. It takes
 * the place of the [RecentRecipients] cards, so nobody is offered twice, and
 * holds still while a tapped name is looked up.
 */
@Composable
fun RecipientSuggestions(items: List<RecentRecipient>, typed: String, enabled: Boolean, onSelect: (String) -> Unit) {
    val matches = matchingRecipients(items, typed)
    if (matches.isEmpty()) return
    Surface(color = HoldColors.Field, shape = androidx.compose.foundation.shape.RoundedCornerShape(16.dp),
        modifier = Modifier.fillMaxWidth().padding(top = 8.dp).testTag("recipient_suggestions")) {
        // About five names at a time: the rest scroll, and "find" stays within reach.
        Column(Modifier.heightIn(max = 256.dp).verticalScroll(rememberScrollState()).padding(vertical = 4.dp)) {
            matches.forEach { recipient ->
                Text("\u2068@${recipient.handle}\u2069", style = MaterialTheme.typography.bodyLarge, color = HoldColors.Ink,
                    maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                    modifier = Modifier.fillMaxWidth()
                        .clickable(enabled = enabled, role = androidx.compose.ui.semantics.Role.Button) { onSelect(recipient.userId) }
                        .heightIn(min = 48.dp).wrapContentHeight().padding(horizontal = 16.dp)
                        .testTag("suggested_${recipient.userId}"))
            }
        }
    }
}

@Composable private fun recipientLabel(item: OutgoingItem): String = when {
    item.isSelf == true -> stringResource(R.string.history_self)
    item.recipientHandle != null -> "\u2068@${item.recipientHandle}\u2069"
    item.recipientHint != null -> "\u2068${item.recipientHint}\u2069"
    else -> stringResource(R.string.history_recipient)
}
@Composable private fun DetailDate(label: Int, date: String) {
    Text(stringResource(label, historyDate(date)), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Ink)
}
@Composable private fun historyDate(raw: String): String {
    val locale = androidx.compose.ui.platform.LocalConfiguration.current.locales[0] ?: Locale.getDefault()
    return formatHistoryDate(raw, locale, java.time.ZoneId.systemDefault())
}
/** Date and hour:minute only; seconds are noise in a postcard history. */
internal fun formatHistoryDate(raw: String, locale: Locale, zone: java.time.ZoneId): String =
    runCatching { OffsetDateTime.parse(raw).atZoneSameInstant(zone)
        .format(DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT).withLocale(locale)) }
        .getOrDefault(raw)
internal fun historyFailureCopy(reason: HistoryFailure): Int = when (reason) {
    HistoryFailure.SIGN_IN -> R.string.history_sign_in
    HistoryFailure.UNAVAILABLE -> R.string.history_unavailable
    else -> R.string.history_error
}
internal fun statusCopy(status: OutgoingStatus): Int = when (status) {
    OutgoingStatus.DRAFT -> R.string.history_status_draft
    OutgoingStatus.ABORTED -> R.string.history_status_aborted
    OutgoingStatus.READY -> R.string.history_status_ready
    OutgoingStatus.OPENED -> R.string.history_status_opened
    OutgoingStatus.REVOKED -> R.string.history_status_revoked
    OutgoingStatus.PENDING -> R.string.history_status_pending
    OutgoingStatus.CLAIMED -> R.string.history_status_claimed
    OutgoingStatus.CANCELLED -> R.string.history_status_cancelled
    OutgoingStatus.EXPIRED -> R.string.history_status_expired
    OutgoingStatus.UNKNOWN -> R.string.history_status_unknown
}
