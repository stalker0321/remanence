package dev.hryshyn.remanence.ui.create.ordered

import android.animation.ValueAnimator
import android.graphics.Bitmap
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.billing.PostcardBilling
import dev.hryshyn.remanence.billing.PostcardEntitlements
import dev.hryshyn.remanence.billing.PrintOrderRequest
import dev.hryshyn.remanence.billing.PrintOrderResult
import dev.hryshyn.remanence.billing.PrintedPack
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import dev.hryshyn.remanence.ui.hold.HoldButton
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldInput
import dev.hryshyn.remanence.ui.hold.HoldTextButton
import dev.hryshyn.remanence.ui.motion.AstraStepArrival
import dev.hryshyn.remanence.ui.motion.rememberAstraMotion
import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.rememberRemanenceHaptics
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.UUID

data class PostalAddress(
    val name: String = "", val street: String = "", val city: String = "",
    val postalCode: String = "", val country: String = "",
) {
    val isComplete: Boolean get() = listOf(name, street, city, postalCode, country).all { it.isNotBlank() }
}

/** "Place · Date" for the physical back, taken straight from the Design step's [PostcardBackStamp]. */
object OrderedPostmark {
    fun line(stamp: PostcardBackStamp?): String? {
        val s = stamp?.takeUnless { it.isEmpty } ?: return null
        val place = s.place?.takeIf { it.isNotBlank() }
            ?: s.cityId?.split('-')?.joinToString(" ") { w -> w.replaceFirstChar { it.uppercase() } }
        val date = s.dateIso?.split('-')?.takeIf { it.size == 3 }?.let { "${it[2]}.${it[1]}.${it[0]}" }
        return listOfNotNull(place, date).joinToString(" · ").ifEmpty { null }
    }
}

/** Screens after a cover is chosen. The cover picker itself is a bottom sheet over the "order delivery" tab. */
enum class OrderedStage { PREVIEW, ADDRESS, REVIEW, RENDERING, DONE }

/**
 * Plain state holder so the journey is unit-testable without Compose.
 *
 * Production keeps one instance per draft in the Create view model
 * ([dev.hryshyn.remanence.ui.create.CreateViewModel.orderedPostcardState]),
 * so rotation keeps the tab, prompt, drafts, choice and address, and the
 * bitmaps never go near a saved-state Bundle. [scope] is that view model's
 * scope: drafting and the order run there, so recreation cannot cancel them
 * half way (a composition scope would leave "generating" or RENDERING stuck).
 */
class OrderedPostcardState(
    val generator: PostcardCoverGenerator,
    backStamp: PostcardBackStamp?,
    private val ownPhotos: () -> List<Bitmap> = { emptyList() },
    private val scope: CoroutineScope? = null,
) {
    /** Kept current by the host: the Design step's place, date and stamp. */
    var backStamp by mutableStateOf(backStamp)
    /** Which tab the attach step shows. */
    var attachMode by mutableStateOf(AttachMode.OWN)
    /** True while the full-screen ordered flow (preview onwards) is shown. */
    var active by mutableStateOf(false)
    var stage by mutableStateOf(OrderedStage.PREVIEW)
    var sheetOpen by mutableStateOf(false)
    var readyTab by mutableStateOf(false)
    /** The sheet shows the list of art styles instead of its main view. */
    var stylesOpen by mutableStateOf(false)
    var prompt by mutableStateOf("")
    var style by mutableStateOf(CoverArtStyle.WATERCOLOR)
    var round by mutableIntStateOf(0)
    var variants by mutableStateOf<List<CoverVariant>>(emptyList())
    var generating by mutableStateOf(false)
    var picked by mutableStateOf<CoverVariant?>(null)
    var chosen by mutableStateOf<CoverVariant?>(null)
    var showBack by mutableStateOf(false)
    var address by mutableStateOf(PostalAddress())
    var result by mutableStateOf<PrintMasterResult?>(null)
    var textureFailed by mutableStateOf(false)
    /** 0 = not started, 1..3 = rendering steps done. */
    var renderStep by mutableIntStateOf(0)
    var receipt by mutableStateOf<PrintOrderResult.Placed?>(null)
    /** The placed order; a reply stamp is kept under it. */
    var orderId by mutableStateOf<String?>(null)
        private set
    var orderFailed by mutableStateOf(false)

    /** The real render of the sender's chosen collage, once [offerOwnCollage] delivered it. */
    var ownCollage by mutableStateOf<CoverVariant?>(null)
        private set
    /** Which frozen collage [ownCollage] shows; the host skips re-rendering the same one. */
    var ownCollageKey: String? = null
        private set
    private val ownFallback: CoverVariant? by lazy { generator.ownCollageCover(ownPhotos()) }
    private val ready: List<CoverVariant> by lazy { generator.readyCatalog() }

    /** "Your collage" first (the real render, else the photo fallback), then the curated covers. */
    val catalog: List<CoverVariant> get() = listOfNotNull(ownCollage ?: ownFallback) + ready
    val postmark: String? get() = OrderedPostmark.line(backStamp)

    /**
     * The real collage arrived (or changed): it replaces the fallback tile,
     * and a pick or choice of "your collage" follows it, so the preview,
     * review and print all show the actual design.
     */
    fun offerOwnCollage(variant: CoverVariant, key: String) {
        ownCollage = variant; ownCollageKey = key
        if (OwnCollageCover.isOwn(picked)) picked = variant
        if (OwnCollageCover.isOwn(chosen) && stage != OrderedStage.RENDERING && stage != OrderedStage.DONE) chosen = variant
    }

    fun openSheet() { sheetOpen = true; stylesOpen = false; picked = null }

    fun closeSheet() { sheetOpen = false; stylesOpen = false; picked = null }

    fun selectTab(ready: Boolean) { readyTab = ready; stylesOpen = false; picked = null }

    fun openStyles() { stylesOpen = true }

    /** Back to the sheet's main view; the prompt, drafts and pick are as they were. */
    fun closeStyles() { stylesOpen = false }

    fun selectStyle(chosen: CoverArtStyle) { style = chosen; closeStyles() }

    suspend fun generate() {
        generating = true; picked = null
        try {
            variants = generator.generatePreviews(prompt.trim(), style, round++)
        } finally {
            generating = false
        }
    }

    /** [generate] in the state's own scope (else [fallback]). */
    fun launchGenerate(fallback: CoroutineScope) { (scope ?: fallback).launch { generate() } }

    /** [submit] in the state's own scope (else [fallback]). */
    fun launchSubmit(billing: PostcardBilling?, stepDelayMs: Long, fallback: CoroutineScope) {
        (scope ?: fallback).launch { submit(billing, stepDelayMs) }
    }

    /** Confirms [picked] (or [v]) as the cover and enters the preview screen. */
    fun choose(v: CoverVariant? = picked) {
        chosen = v ?: return
        sheetOpen = false; stylesOpen = false; picked = null; showBack = false; textureFailed = false
        active = true; stage = OrderedStage.PREVIEW
    }

    /** One step back; false when the flow itself is left (back to the tab). */
    fun back(): Boolean = when (stage) {
        OrderedStage.PREVIEW -> { active = false; false }
        OrderedStage.ADDRESS -> { stage = OrderedStage.PREVIEW; true }
        OrderedStage.REVIEW -> { stage = OrderedStage.ADDRESS; true }
        OrderedStage.RENDERING, OrderedStage.DONE -> true
    }

    suspend fun submit(billing: PostcardBilling?, stepDelayMs: Long = 0) {
        val v = chosen ?: return
        textureFailed = false; orderFailed = false; renderStep = 0; stage = OrderedStage.RENDERING
        delay(stepDelayMs)
        val r = generator.renderPrintMaster(v)
        renderStep = 1; delay(stepDelayMs)
        if (!r.textureOk) { textureFailed = true; stage = OrderedStage.PREVIEW; return }
        renderStep = 2; delay(stepDelayMs)
        val a = address
        val id = UUID.randomUUID().toString()
        val placed = billing?.placePrintOrder(PrintOrderRequest(id, v.id, a.name, a.street, a.city, a.postalCode, a.country))
        if (placed is PrintOrderResult.Failed) { orderFailed = true; stage = OrderedStage.REVIEW; return }
        receipt = placed as? PrintOrderResult.Placed
        orderId = id
        result = r; renderStep = 3; delay(stepDelayMs)
        stage = OrderedStage.DONE
    }
}

private val StepDelayMs = 650L

@Composable
fun OrderedPostcardFlow(
    state: OrderedPostcardState,
    billing: PostcardBilling?,
    recipientLabel: String?,
    onHome: () -> Unit,
    modifier: Modifier = Modifier,
    /** The signed-in sender's "@name", written on a reply stamp. */
    senderLabel: String? = null,
) {
    val scope = rememberCoroutineScope()
    var counterOpen by rememberSaveable { mutableStateOf(false) }
    val haptics = rememberRemanenceHaptics()
    var feltOrder by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(state.stage, state.orderId) {
        if (state.stage == OrderedStage.DONE && feltOrder != state.orderId) {
            feltOrder = state.orderId
            haptics.perform(HapticCue.StampPress)
        }
    }
    BackHandler {
        when (state.stage) {
            OrderedStage.DONE -> onHome()
            else -> state.back()
        }
    }
    Column(modifier.fillMaxSize().padding(horizontal = 20.dp, vertical = 12.dp).testTag("ordered_flow")) {
        AstraStepArrival(rememberAstraMotion(), state.stage, Modifier.weight(1f).fillMaxWidth()) {
        Column(Modifier.fillMaxSize()) {
        if (state.stage != OrderedStage.RENDERING && state.stage != OrderedStage.DONE) {
            Text(recipientLabel?.let { stringResource(R.string.ordered_preview_kicker, it) } ?: stringResource(R.string.ordered_preview_kicker_plain),
                style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
            Spacer(Modifier.height(10.dp))
        }
        when (state.stage) {
            OrderedStage.PREVIEW -> PreviewStep(state)
            OrderedStage.ADDRESS -> AddressStep(state)
            OrderedStage.REVIEW -> ReviewStep(state, billing, recipientLabel, onTopUp = { counterOpen = true }) {
                state.launchSubmit(billing, StepDelayMs, scope)
            }
            OrderedStage.RENDERING -> RenderingStep(state)
            OrderedStage.DONE -> DoneStep(state, billing, senderLabel, recipientLabel, onHome)
        }
        }
        }
    }
    if (state.sheetOpen) CoverPickerSheet(state, scope)
    if (counterOpen && billing != null) PrintedCounterSheet(billing) { counterOpen = false }
}

/** Bottom sheet cover picker: "describe" (4 drafts per round) and "ready-made" (your collage + curated). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CoverPickerSheet(state: OrderedPostcardState, scope: CoroutineScope) {
    ModalBottomSheet(
        onDismissRequest = state::closeSheet,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = HoldColors.Paper,
        modifier = Modifier.testTag("ordered_sheet"),
    ) { CoverPickerContent(state, scope) }
}

/** One sheet with two views: the cover, and the list of art styles its style row slides to. */
@Composable
internal fun CoverPickerContent(state: OrderedPostcardState, scope: CoroutineScope) {
    // Back leaves the list first; the sheet's own callback was added before this one.
    BackHandler(enabled = state.stylesOpen, onBack = state::closeStyles)
    // Held here, so the main view returns where it was left.
    val scroll = rememberScrollState()
    AnimatedContent(state.stylesOpen, Modifier.fillMaxWidth().fillMaxHeight(SHEET_HEIGHT), transitionSpec = {
        val towards = if (targetState) 1 else -1
        (slideInHorizontally(tween(VIEW_MS)) { towards * it / 4 } + fadeIn(tween(VIEW_MS))) togetherWith
            (slideOutHorizontally(tween(VIEW_MS)) { -towards * it / 4 } + fadeOut(tween(VIEW_MS / 2)))
    }, label = "cover-sheet-view") { styles ->
        Column(Modifier.fillMaxSize().padding(horizontal = 20.dp).padding(bottom = 16.dp).navigationBarsPadding()) {
            if (styles) StylesView(state) else CoverView(state, scope, scroll)
        }
    }
}

@Composable
private fun ColumnScope.StylesView(state: OrderedPostcardState) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.heightIn(min = 48.dp).clip(RoundedCornerShape(12.dp)).clickable(role = Role.Button, onClick = state::closeStyles)
            .padding(end = 12.dp).testTag("ordered_styles_back"),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(painterResource(R.drawable.ic_back), null, Modifier.size(20.dp), tint = HoldColors.Accent)
            Text(stringResource(R.string.ordered_styles_back), color = HoldColors.Accent, style = MaterialTheme.typography.bodyMedium)
        }
        Text(stringResource(R.string.ordered_styles_title), style = MaterialTheme.typography.titleMedium, color = HoldColors.Ink, modifier = Modifier.weight(1f))
        SheetClose(state)
    }
    Spacer(Modifier.height(8.dp))
    Box(Modifier.weight(1f)) { StylePicker(state) }
}

@Composable
private fun SheetClose(state: OrderedPostcardState) {
    val close = stringResource(R.string.ordered_sheet_close)
    IconButton(state::closeSheet, Modifier.size(40.dp).semantics { contentDescription = close }.testTag("ordered_sheet_close")) {
        Icon(painterResource(R.drawable.ic_close), null, Modifier.size(20.dp), tint = HoldColors.Muted)
    }
}

@Composable
private fun ColumnScope.CoverView(state: OrderedPostcardState, scope: CoroutineScope, scroll: ScrollState) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(stringResource(R.string.ordered_sheet_title), style = MaterialTheme.typography.titleMedium, color = HoldColors.Ink, modifier = Modifier.weight(1f))
        SheetClose(state)
    }
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(HoldColors.Field).padding(3.dp)) {
        listOf(false to R.string.ordered_tab_prompt, true to R.string.ordered_tab_ready).forEach { (ready, label) ->
            val on = state.readyTab == ready
            Box(Modifier.weight(1f).clip(RoundedCornerShape(10.dp))
                .background(if (on) Color.White else Color.Transparent)
                .selectable(on, role = Role.Tab) { state.selectTab(ready) }.padding(vertical = 10.dp)
                .testTag(if (ready) "ordered_tab_ready" else "ordered_tab_prompt"), contentAlignment = Alignment.Center) {
                Text(stringResource(label), color = if (on) HoldColors.Ink else HoldColors.Muted)
            }
        }
    }
    Spacer(Modifier.height(14.dp))
    Column(Modifier.weight(1f).verticalScroll(scroll)) {
        if (!state.readyTab) {
            if (state.generating) {
                Box(Modifier.fillMaxWidth().height(160.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(strokeWidth = 2.dp) }
                Spacer(Modifier.height(12.dp))
            } else if (state.variants.isNotEmpty()) {
                CoverGrid(state.variants, state.picked, null) { state.picked = it }
                Spacer(Modifier.height(6.dp))
            }
            PromptField(state)
            Spacer(Modifier.height(10.dp))
            StyleRow(state.style, state::openStyles)
        } else {
            Text(stringResource(R.string.ordered_ready_hint), color = HoldColors.Muted, style = MaterialTheme.typography.bodySmall)
            Spacer(Modifier.height(10.dp))
            val own = state.catalog.firstOrNull(OwnCollageCover::isOwn)
            CoverGrid(state.catalog, state.picked, own) { state.picked = it }
        }
    }
    Spacer(Modifier.height(12.dp))
    val picked = state.picked
    if (!state.readyTab && state.variants.isEmpty() && picked == null) {
        HoldButton({ state.launchGenerate(scope) }, Modifier.fillMaxWidth().testTag("ordered_generate"),
            enabled = state.prompt.isNotBlank() && !state.generating) { Text(stringResource(R.string.ordered_generate)) }
    } else {
        HoldButton({ state.choose() }, Modifier.fillMaxWidth().testTag("ordered_choose"), enabled = picked != null) {
            Text(stringResource(if (picked != null) R.string.ordered_choose else R.string.ordered_pick_variant))
        }
        if (!state.readyTab) HoldTextButton({ state.launchGenerate(scope) }, Modifier.fillMaxWidth().testTag("ordered_regenerate"),
            enabled = state.prompt.isNotBlank() && !state.generating) { Text(stringResource(R.string.ordered_regenerate)) }
    }
}

/** The open sheet's share of the screen: tall enough for the drafts, the prompt and the list of styles. */
private const val SHEET_HEIGHT = 0.9f

private const val PROMPT_LINES = 3

/** One view of the sheet gives way to the other; the system's animator scale applies. */
private const val VIEW_MS = 240

private val CardWhite = Color(0xFFFFFEF8)

/** The prompt, with example ideas typed out while it is empty and untouched. */
@Composable
private fun PromptField(state: OrderedPostcardState) {
    var focused by remember { mutableStateOf(false) }
    val hint = typewriterHint(stringArrayResource(R.array.ordered_prompt_ideas).toList(), active = state.prompt.isEmpty() && !focused)
    HoldInput(state.prompt, { state.prompt = it.take(200) },
        Modifier.fillMaxWidth().onFocusChanged { focused = it.isFocused }.testTag("ordered_prompt"),
        label = { Text(stringResource(R.string.ordered_prompt_label)) },
        // Room for the longest idea: the placeholder may wrap as it is typed, the field may not grow with it.
        minLines = PROMPT_LINES,
        placeholder = if (hint.isEmpty()) null else ({ Text(hint, color = HoldColors.Muted, modifier = Modifier.testTag("ordered_prompt_hint")) }))
}

/** Each phrase is typed, held and erased in turn; with animations off the first one simply stays. */
@Composable
private fun typewriterHint(phrases: List<String>, active: Boolean): String {
    val animate = remember { ValueAnimator.areAnimatorsEnabled() }
    var shown by remember { mutableStateOf("") }
    LaunchedEffect(active, animate, phrases) {
        shown = ""
        if (!active || !animate) return@LaunchedEffect
        var index = 0
        while (true) {
            val phrase = phrases[index % phrases.size]
            for (end in 1..phrase.length) { delay(55); shown = phrase.take(end) }
            delay(2000)
            for (end in phrase.length - 1 downTo 0) { delay(25); shown = phrase.take(end) }
            delay(300)
            index++
        }
    }
    return when {
        !active -> ""
        animate -> shown
        else -> phrases.first()
    }
}

/** The chosen style as one row; it opens the list of styles in the same sheet. */
@Composable
private fun StyleRow(style: CoverArtStyle, onOpen: () -> Unit) {
    val face = CoverStyleFace.of(style)
    val shape = RoundedCornerShape(16.dp)
    Column {
        Text(stringResource(R.string.ordered_style_label), color = HoldColors.Muted, style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.padding(bottom = 6.dp))
        Row(Modifier.fillMaxWidth().clip(shape).background(CardWhite).border(1.dp, HoldColors.Ink.copy(alpha = 0.19f), shape)
            .clickable(role = Role.Button, onClick = onOpen).padding(start = 9.dp, top = 9.dp, end = 14.dp, bottom = 9.dp)
            .testTag("ordered_style_row"),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            CoverStylePreview(face, Modifier.size(84.dp, 58.dp).clip(RoundedCornerShape(10.dp)).background(HoldColors.Field))
            StyleWords(face, Modifier.weight(1f))
            Icon(painterResource(R.drawable.ic_next), null, Modifier.size(20.dp), tint = HoldColors.Accent)
        }
    }
}

@Composable
private fun StyleWords(face: CoverStyleFace, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(stringResource(face.label), color = HoldColors.Ink, style = MaterialTheme.typography.bodyLarge)
        Text(stringResource(face.mood), color = HoldColors.Muted, style = MaterialTheme.typography.bodySmall)
    }
}

/** Every art style with its picture and mood; a tap chooses it and returns to the sheet's main view. */
@Composable
private fun StylePicker(state: OrderedPostcardState) {
    val picture = RoundedCornerShape(10.dp)
    val haptics = rememberRemanenceHaptics()
    LazyColumn(Modifier.fillMaxSize().selectableGroup().testTag("ordered_styles"), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        items(CoverStyleFace.entries, key = { it.name }) { face ->
            val on = state.style == face.style
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                .selectable(on, role = Role.RadioButton) {
                    if (!on) haptics.perform(HapticCue.Tick)
                    state.selectStyle(face.style)
                }.padding(6.dp)
                .testTag("ordered_style_${face.style.name}"),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                // The ring stands off the picture, so it is seen on a dark print and on a pale one.
                Box(Modifier.weight(0.46f).border(2.dp, if (on) HoldColors.Accent else Color.Transparent, RoundedCornerShape(14.dp)).padding(4.dp)) {
                    CoverStylePreview(face, Modifier.fillMaxWidth().aspectRatio(1.5f).clip(picture).background(HoldColors.Field))
                    if (on) Box(Modifier.align(Alignment.TopEnd).padding(6.dp).size(22.dp).clip(RoundedCornerShape(50)).background(HoldColors.Accent),
                        contentAlignment = Alignment.Center) { Text("✓", color = HoldColors.OnAccent, style = MaterialTheme.typography.labelSmall) }
                }
                StyleWords(face, Modifier.weight(0.54f))
            }
        }
    }
}

@Composable
private fun CoverGrid(items: List<CoverVariant>, picked: CoverVariant?, own: CoverVariant?, onPick: (CoverVariant) -> Unit) {
    val haptics = rememberRemanenceHaptics()
    items.chunked(2).forEach { row ->
        Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            row.forEach { v ->
                val on = v == picked
                Box(Modifier.weight(1f).aspectRatio(1.5f).clip(RoundedCornerShape(10.dp))
                    .border(if (on) 2.dp else 1.dp, if (on) HoldColors.Accent else HoldColors.LilacEdge, RoundedCornerShape(10.dp))
                    .selectable(on, role = Role.RadioButton) {
                        if (!on) haptics.perform(HapticCue.Tick)
                        onPick(v)
                    }
                    .testTag(if (v == own) "ordered_own_collage" else "ordered_option_${v.id}")) {
                    CoverImage(v, Modifier.fillMaxSize())
                    if (v == own) Text(stringResource(R.string.ordered_own_collage), style = MaterialTheme.typography.labelSmall, color = HoldColors.Ink,
                        modifier = Modifier.align(Alignment.BottomStart).padding(6.dp).clip(RoundedCornerShape(50)).background(Color.White)
                            .padding(horizontal = 8.dp, vertical = 2.dp))
                    if (on) Box(Modifier.align(Alignment.TopEnd).padding(6.dp).size(22.dp).clip(RoundedCornerShape(50)).background(HoldColors.Accent),
                        contentAlignment = Alignment.Center) { Text("✓", color = HoldColors.OnAccent, style = MaterialTheme.typography.labelSmall) }
                }
            }
            if (row.size == 1) Spacer(Modifier.weight(1f))
        }
    }
}

/**
 * A cover's front. The real "your collage" front is already composed at 3:2,
 * so it is fitted whole (the note and band are never cut); art is cropped.
 */
@Composable
internal fun CoverImage(v: CoverVariant, modifier: Modifier) {
    val real = OwnCollageCover.isReal(v)
    // Remembered per bitmap: asImageBitmap is a wrapper, but recomposition should not re-wrap.
    val image = remember(v.preview) { v.preview.asImageBitmap() }
    Image(image, null, modifier.testTag("ordered_cover_image_${v.id}"),
        contentScale = if (real) ContentScale.Fit else ContentScale.Crop)
}

/** White cardstock back: message and wordmark left, postmark and address right. */
@Composable
internal fun PhysicalBack(postmark: String?, address: PostalAddress?, modifier: Modifier = Modifier) {
    Row(modifier.clip(RoundedCornerShape(6.dp)).background(Color.White).border(1.dp, HoldColors.LilacEdge, RoundedCornerShape(6.dp))
        .padding(12.dp).testTag("ordered_physical_back")) {
        Column(Modifier.weight(1f).fillMaxSize(), verticalArrangement = Arrangement.SpaceBetween) {
            Text(stringResource(R.string.ordered_back_message), style = MaterialTheme.typography.labelSmall, color = HoldColors.Muted)
            Text("remanence", style = MaterialTheme.typography.labelSmall, color = HoldColors.Ink)
        }
        Box(Modifier.padding(horizontal = 8.dp).width(1.dp).fillMaxSize().background(HoldColors.LilacEdge))
        Column(Modifier.weight(1f).fillMaxSize()) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.Top) {
                Text(postmark ?: stringResource(R.string.ordered_postmark_empty), color = HoldColors.Accent, style = MaterialTheme.typography.labelSmall,
                    textAlign = TextAlign.End, modifier = Modifier.weight(1f).padding(end = 6.dp).testTag("ordered_back_postmark"))
                Box(Modifier.size(width = 22.dp, height = 26.dp).border(1.dp, HoldColors.LilacEdge, RoundedCornerShape(2.dp)))
            }
            Spacer(Modifier.weight(1f))
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                if (address != null && address.isComplete) {
                    Text(address.name, color = HoldColors.Ink, style = MaterialTheme.typography.labelSmall)
                    Text(address.street, color = HoldColors.Ink, style = MaterialTheme.typography.labelSmall)
                    Text("${address.postalCode} ${address.city}", color = HoldColors.Ink, style = MaterialTheme.typography.labelSmall)
                    Text(address.country, color = HoldColors.Ink, style = MaterialTheme.typography.labelSmall)
                } else repeat(3) { Box(Modifier.padding(vertical = 5.dp).fillMaxWidth().height(1.dp).background(HoldColors.LilacEdge)) }
            }
        }
    }
}

@Composable
private fun FlipCard(state: OrderedPostcardState, modifier: Modifier = Modifier) {
    val angle by animateFloatAsState(if (state.showBack) 180f else 0f, tween(450), label = "flip")
    val cover = state.chosen ?: return
    val haptics = rememberRemanenceHaptics()
    Box(modifier.fillMaxWidth().aspectRatio(1.48f)
        .graphicsLayer { rotationY = angle; cameraDistance = 12f * density }
        .clickable(role = Role.Button) { haptics.perform(HapticCue.CardFlip); state.showBack = !state.showBack }.testTag("ordered_flip_card")) {
        if (angle <= 90f) {
            CoverImage(cover, Modifier.fillMaxSize().clip(RoundedCornerShape(6.dp)))
        } else {
            PhysicalBack(state.postmark, state.address, Modifier.fillMaxSize().graphicsLayer { rotationY = 180f })
        }
    }
}

@Composable
private fun ColumnScope.PreviewStep(state: OrderedPostcardState) {
    val haptics = rememberRemanenceHaptics()
    Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).testTag("ordered_preview")) {
        Text(stringResource(R.string.ordered_preview_title), style = MaterialTheme.typography.headlineSmall, color = HoldColors.Ink)
        Spacer(Modifier.height(16.dp))
        if (state.textureFailed) {
            Text(stringResource(R.string.ordered_texture_failed), color = HoldColors.Error, modifier = Modifier.testTag("ordered_texture_failed"))
            Spacer(Modifier.height(10.dp))
        }
        FlipCard(state)
        Spacer(Modifier.height(12.dp))
        Row(Modifier.align(Alignment.CenterHorizontally).clip(RoundedCornerShape(12.dp)).background(HoldColors.Field).padding(3.dp)) {
            listOf(false to R.string.ordered_preview_front, true to R.string.ordered_preview_back).forEach { (back, label) ->
                val on = state.showBack == back
                Text(stringResource(label), color = if (on) HoldColors.Ink else HoldColors.Muted,
                    modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(if (on) Color.White else Color.Transparent)
                        .selectable(on, role = Role.Tab) {
                            if (!on) haptics.perform(HapticCue.CardFlip)
                            state.showBack = back
                        }.padding(horizontal = 18.dp, vertical = 8.dp)
                        .testTag(if (back) "ordered_face_back" else "ordered_face_front"))
            }
        }
        Text(stringResource(R.string.ordered_flip_hint), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
            textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 8.dp))
        Spacer(Modifier.height(12.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(stringResource(R.string.ordered_fact_size), style = MaterialTheme.typography.labelSmall, color = HoldColors.Ink,
                modifier = Modifier.clip(RoundedCornerShape(50)).background(HoldColors.Lilac).padding(horizontal = 10.dp, vertical = 4.dp))
        }
        Spacer(Modifier.height(12.dp))
        Text(stringResource(R.string.ordered_preview_inside), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
            textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
    }
    HoldButton({ state.stage = OrderedStage.ADDRESS }, Modifier.fillMaxWidth().padding(top = 10.dp).testTag("ordered_next_address")) {
        Text(stringResource(R.string.ordered_next_address))
    }
    HoldTextButton(state::openSheet, Modifier.fillMaxWidth().testTag("ordered_other_cover")) {
        Text(stringResource(R.string.ordered_other_cover), color = HoldColors.Muted)
    }
}

@Composable
private fun ColumnScope.AddressStep(state: OrderedPostcardState) {
    val a = state.address
    Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).testTag("ordered_address"),
        verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(stringResource(R.string.ordered_address_title), style = MaterialTheme.typography.headlineSmall, color = HoldColors.Ink)
        Text(stringResource(R.string.ordered_address_lede), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted)
        @Composable fun field(label: Int, value: String, tag: String, set: (String) -> Unit) =
            HoldInput(value, { set(it.take(80)) }, Modifier.fillMaxWidth().testTag(tag), label = { Text(stringResource(label)) }, singleLine = true)
        field(R.string.ordered_address_name, a.name, "ordered_addr_name") { state.address = state.address.copy(name = it) }
        field(R.string.ordered_address_street, a.street, "ordered_addr_street") { state.address = state.address.copy(street = it) }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.weight(1f)) { field(R.string.ordered_address_postal, a.postalCode, "ordered_addr_postal") { state.address = state.address.copy(postalCode = it) } }
            Box(Modifier.weight(1.4f)) { field(R.string.ordered_address_city, a.city, "ordered_addr_city") { state.address = state.address.copy(city = it) } }
        }
        field(R.string.ordered_address_country, a.country, "ordered_addr_country") { state.address = state.address.copy(country = it) }
    }
    HoldButton({ state.stage = OrderedStage.REVIEW }, Modifier.fillMaxWidth().padding(top = 10.dp).testTag("ordered_to_review"), enabled = a.isComplete) {
        Text(stringResource(R.string.ordered_review_cta))
    }
}

@Composable
private fun ColumnScope.ReviewStep(state: OrderedPostcardState, billing: PostcardBilling?, recipientLabel: String?, onTopUp: () -> Unit, onSubmit: () -> Unit) {
    val ent = billing?.state?.collectAsStateWithLifecycle()?.value ?: PostcardEntitlements()
    // A real stamp cannot pay for a print until the server has a debit for it.
    val fromBalance = ent.printedBalance >= 1 && !ent.serverStamps
    val lab = billing?.isLab != false
    Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).testTag("ordered_review")) {
        Text(stringResource(R.string.ordered_review_title), style = MaterialTheme.typography.headlineSmall, color = HoldColors.Ink)
        Spacer(Modifier.height(14.dp))
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color.White).padding(horizontal = 16.dp, vertical = 6.dp)) {
            LedgerRow(stringResource(R.string.ordered_review_cover), trailing = {
                state.chosen?.let { CoverImage(it, Modifier.size(width = 54.dp, height = 36.dp).clip(RoundedCornerShape(4.dp))) }
            })
            LedgerRow(stringResource(R.string.ordered_review_address), "${state.address.name}, ${state.address.city}")
            LedgerRow(stringResource(R.string.ordered_review_transit), stringResource(R.string.ordered_review_transit_value))
        }
        Spacer(Modifier.height(12.dp))
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color.White).padding(horizontal = 16.dp, vertical = 6.dp).testTag("ordered_ledger")) {
            LedgerRow(recipientLabel?.let { "${stringResource(R.string.ordered_review_card)} · $it" } ?: stringResource(R.string.ordered_review_card),
                if (fromBalance) stringResource(R.string.ordered_review_from_balance) else PrintedPack.ONE.priceLabel, tag = "ordered_ledger_card")
            if (fromBalance) LedgerRow(stringResource(R.string.ordered_review_spend),
                stringResource(R.string.ordered_review_spend_value, ent.printedBalance - 1), tag = "ordered_ledger_spend")
            LedgerRow(stringResource(R.string.ordered_review_pay),
                if (fromBalance) stringResource(R.string.ordered_review_pay_none) else PrintedPack.ONE.priceLabel, tag = "ordered_ledger_pay")
        }
        if (!fromBalance) {
            Row(Modifier.fillMaxWidth().padding(top = 10.dp, start = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                if (lab) Text(stringResource(R.string.ordered_review_pay_lab), Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
                else Spacer(Modifier.weight(1f))
                if (billing != null) HoldTextButton(onTopUp, Modifier.testTag("ordered_topup")) {
                    Text(stringResource(R.string.ordered_review_topup), style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
    HoldButton(onSubmit, Modifier.fillMaxWidth().padding(top = 10.dp).testTag("ordered_submit")) {
        Text(stringResource(R.string.ordered_submit) + if (!fromBalance) " · " + PrintedPack.ONE.priceLabel else "")
    }
}

@Composable
private fun LedgerRow(label: String, value: String? = null, tag: String? = null, trailing: (@Composable () -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(vertical = 6.dp).then(tag?.let { Modifier.testTag(it) } ?: Modifier),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted)
        if (value != null) Text(value, style = MaterialTheme.typography.bodyMedium, color = HoldColors.Ink, textAlign = TextAlign.End)
        trailing?.invoke()
    }
}

@Composable
private fun RenderingStep(state: OrderedPostcardState) {
    Column(Modifier.fillMaxSize().testTag("ordered_rendering"), verticalArrangement = Arrangement.Center) {
        Text(stringResource(R.string.ordered_rendering_title), style = MaterialTheme.typography.headlineSmall, color = HoldColors.Ink)
        Text(stringResource(R.string.ordered_rendering_lede), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted)
        Spacer(Modifier.height(20.dp))
        listOf(R.string.ordered_rendering_step_redraw, R.string.ordered_rendering_step_check, R.string.ordered_rendering_step_print).forEachIndexed { i, label ->
            val done = i < state.renderStep
            val now = i == state.renderStep
            Row(Modifier.padding(vertical = 7.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(22.dp).clip(RoundedCornerShape(50)).background(if (done) HoldColors.Accent else HoldColors.Field), contentAlignment = Alignment.Center) {
                    if (done) Text("✓", color = HoldColors.OnAccent, style = MaterialTheme.typography.labelSmall)
                    else if (now) CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 1.5.dp)
                }
                Text(stringResource(label), style = MaterialTheme.typography.bodyMedium, color = if (done || now) HoldColors.Ink else HoldColors.Muted)
            }
        }
    }
}

@Composable
private fun ColumnScope.DoneStep(state: OrderedPostcardState, billing: PostcardBilling?, senderLabel: String?, recipientLabel: String?, onHome: () -> Unit) {
    val ent = billing?.state?.collectAsStateWithLifecycle()?.value
    Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).testTag("ordered_done"),
        horizontalAlignment = Alignment.CenterHorizontally) {
        Spacer(Modifier.height(16.dp))
        state.chosen?.let {
            CoverImage(it, Modifier.fillMaxWidth(0.88f).aspectRatio(1.48f).rotate(-2f).clip(RoundedCornerShape(6.dp)))
        }
        Spacer(Modifier.height(24.dp))
        Text(stringResource(R.string.ordered_done_kicker), style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
        Text(stringResource(R.string.ordered_done_title), style = MaterialTheme.typography.headlineSmall, color = HoldColors.Ink, textAlign = TextAlign.Center)
        Spacer(Modifier.height(8.dp))
        Text(stringResource(R.string.ordered_done_body), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted, textAlign = TextAlign.Center)
        Spacer(Modifier.height(16.dp))
        val lines = buildList {
            if (state.receipt?.paidFromBalance == true) add(stringResource(R.string.ordered_done_spent, state.receipt!!.entitlements.printedBalance) to "ordered_done_spent")
            if (ent != null && !ent.fullVersion) add(
                (if (ent.ownCardTrialRemaining > 0) stringResource(R.string.ordered_done_trial_untouched, ent.ownCardTrialRemaining, PostcardEntitlements.OWN_CARD_TRIAL_SENDS)
                else stringResource(R.string.ordered_done_trial_separate)) to "ordered_done_trial")
            if (billing?.isLab != false) add(stringResource(R.string.ordered_done_lab) to "ordered_lab_badge")
        }
        lines.forEach { (text, tag) ->
            Text(text, style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted, textAlign = TextAlign.Center,
                modifier = Modifier.padding(vertical = 2.dp).testTag(tag))
        }
        val orderId = state.orderId
        if (billing != null && orderId != null) {
            Spacer(Modifier.height(18.dp))
            ReplyStampCard(billing, orderId, from = senderLabel, recipient = recipientLabel)
        }
    }
    HoldButton(onHome, Modifier.fillMaxWidth().padding(top = 10.dp).testTag("ordered_home")) { Text(stringResource(R.string.ordered_home)) }
}
