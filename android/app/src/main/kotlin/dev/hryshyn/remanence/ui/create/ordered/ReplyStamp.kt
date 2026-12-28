package dev.hryshyn.remanence.ui.create.ordered

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.unit.coerceIn
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.billing.PostcardBilling
import dev.hryshyn.remanence.billing.ReceivedReplyStamp
import dev.hryshyn.remanence.billing.ReplyStampPut
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldTextButton
import dev.hryshyn.remanence.ui.motion.AstraMotionSpec
import dev.hryshyn.remanence.ui.motion.LocalOpeningGate
import dev.hryshyn.remanence.ui.motion.rememberAstraMotion
import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.rememberRemanenceHaptics
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart

/**
 * The quiet card on a "done" screen: one tap puts a stamp behind the sent
 * postcard, one tap takes it out. With an empty booklet the tap opens it.
 * [from] is the sender as the finder will read it; [recipient] is "@name", or
 * null when the postcard goes to oneself; [opensHere] says the postcard can be
 * opened on this device, so the beta note makes sense. A real stamp goes only to
 * another person, behind a postcard they open.
 */
@Composable
fun ReplyStampCard(billing: PostcardBilling, sendId: String, from: String?, recipient: String?,
    modifier: Modifier = Modifier, opensHere: Boolean = false) {
    // Every attach and undo moves the balance, so the state tells when to look again.
    val ent by billing.state.collectAsStateWithLifecycle()
    val stamp = remember(ent, sendId) { billing.replyStamp(sendId) }
    val haptics = rememberRemanenceHaptics()
    var counterOpen by rememberSaveable { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    var busy by remember(sendId) { mutableStateOf(false) }
    var failed by remember(sendId) { mutableStateOf(false) }
    if (stamp?.received == true || (ent.serverStamps && (!opensHere || recipient == null))) return
    // The lab answers before this returns, the server later.
    fun act(work: suspend () -> Unit) {
        if (busy) return
        busy = true
        scope.launch(start = CoroutineStart.UNDISPATCHED) { try { work() } finally { busy = false } }
    }
    val shape = RoundedCornerShape(18.dp)
    Row(
        modifier.fillMaxWidth().clip(shape).background(Color.White).border(1.dp, PostcardLine, shape)
            .then(if (stamp == null) Modifier.clickable(role = Role.Button) {
                act {
                    val put = billing.putReplyStamp(sendId, from)
                    failed = put == ReplyStampPut.FAILED
                    if (put == ReplyStampPut.PUT) haptics.perform(HapticCue.StampPress) else if (put == ReplyStampPut.NO_STAMPS) counterOpen = true
                }
            } else Modifier)
            .heightIn(min = 76.dp).padding(horizontal = 14.dp, vertical = 10.dp).testTag("reply_stamp_card"),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (stamp == null) BigStamp(stringResource(R.string.ordered_stamp_word), Modifier.width(42.dp).rotate(-4f), stringResource(R.string.ordered_reply_face))
        else StampSlot(Modifier.width(42.dp))
        Column(Modifier.weight(1f)) {
            Text(stringResource(if (stamp == null) R.string.ordered_reply_title else R.string.ordered_reply_attached),
                style = MaterialTheme.typography.bodyLarge, color = HoldColors.Ink)
            Text(
                when {
                    failed -> stringResource(R.string.pending_sender_network)
                    stamp != null -> stringResource(R.string.ordered_reply_left, ent.printedBalance)
                    ent.printedBalance < 1 -> stringResource(R.string.ordered_reply_empty)
                    recipient != null -> stringResource(R.string.ordered_reply_hint, recipient)
                    else -> stringResource(R.string.ordered_reply_hint_plain)
                },
                style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
            )
            if (stamp != null && billing.isLab && !ent.serverStamps && opensHere) Text(stringResource(R.string.ordered_reply_lab),
                style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted, modifier = Modifier.testTag("reply_stamp_lab"))
            if (stamp != null) HoldTextButton({
                act {
                    val returned = billing.takeBackReplyStamp(sendId)
                    failed = !returned
                    if (returned) haptics.perform(HapticCue.Tick)
                }
            }, Modifier.testTag("reply_stamp_undo")) {
                Text(stringResource(R.string.ordered_reply_undo))
            }
        }
    }
    if (counterOpen) PrintedCounterSheet(billing) { counterOpen = false }
}

/**
 * Where a waiting stamp looks out from behind the opened postcard: its centre
 * in fractions of the card ([u], [v]) plus fractions of the stamp ([x], [y]),
 * and the way it slides out ([dx], [dy]). Web `replyStamp.ts`, same numbers.
 */
@Immutable
internal data class PeekSpot(val name: String, val u: Float, val v: Float, val x: Float, val y: Float, val rotate: Float, val dx: Float, val dy: Float)

internal val PeekSpots = listOf(
    PeekSpot("top-right", 1f, 0f, -1.3f, .16f, 14f, 0f, -1f),
    PeekSpot("right", 1f, .44f, -.14f, 0f, -9f, 1f, 0f),
    PeekSpot("bottom-right", 1f, 1f, -.8f, -.16f, -13f, 0f, 1f),
    PeekSpot("top-left", 0f, 0f, .5f, .16f, -19f, -.35f, -.94f),
    PeekSpot("left", 0f, .86f, .14f, 0f, 11f, -1f, 0f),
)

/** FNV-1a over the lowercase id: one postcard always has its stamp in the same place, on every device. */
internal fun peekSpotIndex(capsuleId: String): Int {
    var hash = 0x811c9dc5u
    capsuleId.lowercase().forEach { hash = (hash xor it.code.toUInt()) * 0x01000193u }
    return (hash % PeekSpots.size.toUInt()).toInt()
}

private val PeekEasing = CubicBezierEasing(.2f, .9f, .3f, 1.05f)
private const val PEEK_WAIT_MS = 700L
private const val PEEK_MS = 640

/** The stamp's edge behind the opened postcard. Fills the card's own box and is drawn under it. */
@Composable
internal fun BoxScope.PeekingStamp(capsuleId: String, onTake: () -> Unit) {
    val spot = PeekSpots[peekSpotIndex(capsuleId)]
    val still = rememberAstraMotion() != AstraMotionSpec.Resolved.FULL
    val out = remember(capsuleId) { Animatable(if (still) 1f else 0f) }
    val opening = LocalOpeningGate.current
    LaunchedEffect(capsuleId, still) {
        if (still) out.snapTo(1f)
        else if (out.value < 1f) { opening?.awaitLanding(); delay(PEEK_WAIT_MS); out.animateTo(1f, tween(PEEK_MS, easing = PeekEasing)) }
    }
    val label = stringResource(R.string.ordered_reply_take)
    BoxWithConstraints(Modifier.matchParentSize()) {
        val w = (maxWidth * .23f).coerceIn(54.dp, 80.dp)
        val h = w * 4 / 3
        Box(
            Modifier
                .offset(maxWidth * spot.u + w * (spot.x - .5f), maxHeight * spot.v + h * (spot.y - .5f))
                .graphicsLayer {
                    val hidden = 1f - out.value
                    translationX = -spot.dx * size.width * .8f * hidden
                    translationY = -spot.dy * size.height * .7f * hidden
                    rotationZ = spot.rotate
                }
                .requiredSize(w, h)
                .clickable(remember { MutableInteractionSource() }, indication = null, role = Role.Button, onClick = onTake)
                // The tag goes first: clearing drops everything after it.
                .testTag("peek_stamp")
                .clearAndSetSemantics { contentDescription = label },
        ) { BigStamp(stringResource(R.string.ordered_stamp_word), Modifier.fillMaxSize(), stringResource(R.string.ordered_reply_face)) }
    }
}

/** The stamp settles, the counter ticks while it rests, and the scene leaves by itself. Web: the same numbers. */
internal object ReplyRevealTiming {
    const val SETTLE_MS = 900
    const val TICK_MS = 1_500
    const val HOLD_MS = 2_800
    const val FADE_MS = 450
}

private val SettleEasing = CubicBezierEasing(.2f, .8f, .3f, 1f)

/**
 * After the postcard closed: its stamp rests in the middle, the counter above
 * goes N -> N+1, and the scene fades to Home by itself. A tap or Back ends it
 * sooner. The stamp is already credited before this shows, so nothing here can
 * lose or repeat it.
 */
@Composable
fun ReplyStampReveal(gift: ReceivedReplyStamp, onDone: () -> Unit, modifier: Modifier = Modifier) {
    val full = rememberAstraMotion() == AstraMotionSpec.Resolved.FULL
    val done by rememberUpdatedState(onDone)
    val finish = remember(gift) { CompletableDeferred<Unit>() }
    val settle = remember(gift) { Animatable(if (full) 0f else 1f) }
    val words = remember(gift) { Animatable(if (full) 0f else 1f) }
    val tick = remember(gift) { Animatable(0f) }
    val scene = remember(gift) { Animatable(1f) }
    val haptics = rememberRemanenceHaptics()
    LaunchedEffect(gift) {
        // Felt as the counter reaches its new number, once, also when a tap ends the scene early.
        var pressed = false
        fun press() {
            if (!pressed) haptics.perform(HapticCue.StampPress)
            pressed = true
        }
        val story = launch {
            launch { settle.animateTo(1f, tween(ReplyRevealTiming.SETTLE_MS, easing = SettleEasing)) }
            launch { words.animateTo(1f, tween(500, delayMillis = 450, easing = LinearEasing)) }
            delay(ReplyRevealTiming.TICK_MS.toLong())
            press()
            if (full) tick.animateTo(1f, tween(420, easing = SettleEasing)) else tick.snapTo(1f)
        }
        withTimeoutOrNull((ReplyRevealTiming.SETTLE_MS + ReplyRevealTiming.HOLD_MS).toLong()) { finish.await() }
        // An early tap still leaves the counter on its new number.
        story.cancel()
        press()
        tick.snapTo(1f)
        if (full) scene.animateTo(0f, tween(ReplyRevealTiming.FADE_MS)) else scene.snapTo(0f)
        done()
    }
    BackHandler { finish.complete(Unit) }
    val after = gift.balanceBefore + 1
    Box(
        modifier.fillMaxSize().graphicsLayer { alpha = scene.value }.background(HoldColors.Field)
            .clickable(remember { MutableInteractionSource() }, indication = null) { finish.complete(Unit) }
            .testTag("stamp_reveal"),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            Modifier.align(Alignment.TopCenter).safeDrawingPadding().padding(top = 20.dp).graphicsLayer { alpha = words.value }
                .clip(RoundedCornerShape(50)).background(Color.White).border(1.dp, PostcardLine, RoundedCornerShape(50))
                .testTag("stamp_reveal_counter").clearAndSetSemantics {}
                .padding(start = 13.dp, end = 17.dp, top = 5.dp, bottom = 5.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            LogoStamp(Modifier.width(24.dp))
            Box(Modifier.clipToBounds(), contentAlignment = Alignment.Center) {
                val style = MaterialTheme.typography.titleMedium
                Text(gift.balanceBefore.toString(), Modifier.graphicsLayer { translationY = -size.height * tick.value }, HoldColors.Ink, style = style)
                Text(after.toString(), Modifier.graphicsLayer { translationY = size.height * (1f - tick.value) }, HoldColors.Ink, style = style)
            }
        }
        Column(Modifier.padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            BigStamp(stringResource(R.string.ordered_stamp_word), Modifier.width(144.dp).graphicsLayer {
                val left = 1f - settle.value
                translationY = -56.dp.toPx() * left
                rotationZ = -5f + 12f * left
                scaleX = 1f + .12f * left
                scaleY = scaleX
                alpha = (settle.value * 2.5f).coerceAtMost(1f)
            }, stringResource(R.string.ordered_reply_face))
            Spacer(Modifier.height(26.dp))
            Column(Modifier.graphicsLayer { alpha = words.value }.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }.testTag("stamp_reveal_words"),
                horizontalAlignment = Alignment.CenterHorizontally) {
                Text(stringResource(R.string.ordered_reply_received), color = HoldColors.Ink,
                    style = TextStyle(fontFamily = StampSerif, fontStyle = FontStyle.Italic, fontSize = 26.sp, lineHeight = 32.sp))
                gift.from?.let { Text(stringResource(R.string.ordered_reply_from, it), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted) }
            }
        }
    }
}
