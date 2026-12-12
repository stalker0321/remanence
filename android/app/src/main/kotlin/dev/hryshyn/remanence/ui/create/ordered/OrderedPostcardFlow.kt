package dev.hryshyn.remanence.ui.create.ordered

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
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
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import dev.hryshyn.remanence.ui.hold.HoldButton
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldInput
import dev.hryshyn.remanence.ui.hold.HoldTextButton
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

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

enum class OrderedStage { COVER, ADDRESS, RENDERING, DONE }

/** Plain state holder so the journey is unit-testable without Compose. */
class OrderedPostcardState(val generator: PostcardCoverGenerator, val backStamp: PostcardBackStamp?) {
    var stage by mutableStateOf(OrderedStage.COVER)
    var readyTab by mutableStateOf(false)
    var prompt by mutableStateOf("")
    var style by mutableStateOf(CoverArtStyle.WATERCOLOR)
    var round by mutableStateOf(0)
    var variants by mutableStateOf<List<CoverVariant>>(emptyList())
    var generating by mutableStateOf(false)
    var sheetOpen by mutableStateOf(false)
    var inspected by mutableStateOf<CoverVariant?>(null)
    var chosen by mutableStateOf<CoverVariant?>(null)
    var address by mutableStateOf(PostalAddress())
    var result by mutableStateOf<PrintMasterResult?>(null)
    var textureFailed by mutableStateOf(false)
    val catalog: List<CoverVariant> by lazy { generator.readyCatalog() }
    val postmark: String? get() = OrderedPostmark.line(backStamp)

    suspend fun generate() {
        generating = true; sheetOpen = true; inspected = null
        variants = generator.generatePreviews(prompt.trim(), style, round++)
        generating = false
    }

    fun choose(v: CoverVariant) { chosen = v; sheetOpen = false; inspected = null; stage = OrderedStage.ADDRESS }

    suspend fun submit() {
        val v = chosen ?: return
        textureFailed = false; stage = OrderedStage.RENDERING
        val r = generator.renderPrintMaster(v)
        if (!r.textureOk) { textureFailed = true; stage = OrderedStage.COVER; return }
        result = r; stage = OrderedStage.DONE
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OrderedPostcardFlow(
    backStamp: PostcardBackStamp?,
    onExit: () -> Unit,
    onHome: () -> Unit,
    modifier: Modifier = Modifier,
    generator: PostcardCoverGenerator = remember { PlaceholderPostcardCoverGenerator() },
) {
    val state = remember(generator) { OrderedPostcardState(generator, backStamp) }
    val scope = rememberCoroutineScope()
    BackHandler {
        when (state.stage) {
            OrderedStage.COVER -> onExit()
            OrderedStage.ADDRESS -> state.stage = OrderedStage.COVER
            OrderedStage.RENDERING -> Unit
            OrderedStage.DONE -> onHome()
        }
    }
    Column(modifier.fillMaxSize().padding(horizontal = 20.dp, vertical = 12.dp).testTag("ordered_flow")) {
        Text(stringResource(R.string.ordered_title), style = MaterialTheme.typography.titleLarge, color = HoldColors.Ink)
        Spacer(Modifier.height(12.dp))
        when (state.stage) {
            OrderedStage.COVER -> CoverStep(state, onExit, scope)
            OrderedStage.ADDRESS -> AddressStep(state, scope)
            OrderedStage.RENDERING -> Column(Modifier.fillMaxSize().testTag("ordered_rendering"),
                verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                CircularProgressIndicator(strokeWidth = 2.dp)
                Spacer(Modifier.height(12.dp))
                Text(stringResource(R.string.ordered_rendering), color = HoldColors.Muted)
            }
            OrderedStage.DONE -> DoneStep(state, onHome)
        }
    }
    if (state.sheetOpen && state.stage == OrderedStage.COVER) {
        ModalBottomSheet(
            onDismissRequest = { state.sheetOpen = false; state.inspected = null },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            modifier = Modifier.testTag("ordered_sheet"),
        ) { VariantsSheet(state, scope) }
    }
}

@Composable
private fun CoverStep(state: OrderedPostcardState, onExit: () -> Unit, scope: kotlinx.coroutines.CoroutineScope) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(HoldColors.Field).padding(3.dp)) {
            listOf(false to R.string.ordered_tab_prompt, true to R.string.ordered_tab_ready).forEach { (ready, label) ->
                val on = state.readyTab == ready
                Box(Modifier.weight(1f).clip(RoundedCornerShape(10.dp))
                    .background(if (on) HoldColors.Paper else Color.Transparent)
                    .clickable { state.readyTab = ready }.padding(vertical = 12.dp)
                    .testTag(if (ready) "ordered_tab_ready" else "ordered_tab_prompt"), contentAlignment = Alignment.Center) {
                    Text(stringResource(label), color = if (on) HoldColors.Ink else HoldColors.Muted)
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        if (state.textureFailed) {
            Text(stringResource(R.string.ordered_texture_failed), color = HoldColors.Error, modifier = Modifier.testTag("ordered_texture_failed"))
            Spacer(Modifier.height(12.dp))
        }
        if (!state.readyTab) {
            HoldInput(state.prompt, { state.prompt = it.take(200) }, Modifier.fillMaxWidth().testTag("ordered_prompt"),
                label = { Text(stringResource(R.string.ordered_prompt_label)) }, minLines = 3)
            Spacer(Modifier.height(12.dp))
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CoverArtStyle.values().forEach { s ->
                    val on = state.style == s
                    Text(stringResource(styleLabel(s)), color = if (on) HoldColors.OnAccent else HoldColors.Ink,
                        modifier = Modifier.clip(RoundedCornerShape(50)).background(if (on) HoldColors.Accent else HoldColors.Field)
                            .clickable { state.style = s }.padding(horizontal = 14.dp, vertical = 10.dp).testTag("ordered_style_${s.name}"))
                }
            }
            Spacer(Modifier.height(20.dp))
            HoldButton({ scope.launch { state.generate() } }, Modifier.fillMaxWidth().testTag("ordered_generate"),
                enabled = state.prompt.isNotBlank() && !state.generating) { Text(stringResource(R.string.ordered_generate)) }
        } else {
            Text(stringResource(R.string.ordered_ready_hint), color = HoldColors.Muted)
            Spacer(Modifier.height(12.dp))
            state.catalog.chunked(2).forEach { row ->
                Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { v -> CoverTile(v, Modifier.weight(1f).testTag("ordered_ready_${v.id}")) { state.sheetOpen = true; state.variants = listOf(v); state.inspected = v } }
                    if (row.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        HoldTextButton(onExit, Modifier.fillMaxWidth().testTag("ordered_close")) { Text(stringResource(R.string.ordered_close), color = HoldColors.Muted) }
    }
}

@Composable
private fun CoverTile(v: CoverVariant, modifier: Modifier, onClick: () -> Unit) {
    Image(v.preview.asImageBitmap(), null, modifier.aspectRatio(1.5f).clip(RoundedCornerShape(10.dp))
        .border(1.dp, HoldColors.LilacEdge, RoundedCornerShape(10.dp)).clickable(onClick = onClick), contentScale = ContentScale.Crop)
}

@Composable
private fun VariantsSheet(state: OrderedPostcardState, scope: kotlinx.coroutines.CoroutineScope) {
    val picked = state.inspected
    Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 24.dp).verticalScroll(rememberScrollState())) {
        if (picked == null) {
            if (state.generating) {
                Box(Modifier.fillMaxWidth().height(200.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(strokeWidth = 2.dp) }
            } else {
                state.variants.chunked(2).forEach { row ->
                    Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        row.forEach { v -> CoverTile(v, Modifier.weight(1f).testTag("ordered_variant_${v.id}")) { state.inspected = v } }
                    }
                }
                HoldTextButton({ scope.launch { state.generate() } }, Modifier.fillMaxWidth().testTag("ordered_regenerate")) {
                    Text(stringResource(R.string.ordered_regenerate))
                }
            }
        } else {
            Text(stringResource(R.string.ordered_preview_front), color = HoldColors.Muted, style = MaterialTheme.typography.labelMedium)
            Image(picked.preview.asImageBitmap(), null, Modifier.fillMaxWidth().aspectRatio(1.5f).clip(RoundedCornerShape(10.dp)), contentScale = ContentScale.Crop)
            Spacer(Modifier.height(12.dp))
            Text(stringResource(R.string.ordered_preview_back), color = HoldColors.Muted, style = MaterialTheme.typography.labelMedium)
            PhysicalBack(state.postmark, state.address.takeIf { it.isComplete }, Modifier.fillMaxWidth().aspectRatio(1.5f))
            Spacer(Modifier.height(16.dp))
            HoldButton({ state.choose(picked) }, Modifier.fillMaxWidth().testTag("ordered_choose")) { Text(stringResource(R.string.ordered_choose)) }
            HoldTextButton({ state.inspected = null }, Modifier.fillMaxWidth().testTag("ordered_inspect_back")) {
                Text(stringResource(R.string.ordered_back_to_options), color = HoldColors.Muted)
            }
        }
    }
}

/** White cardstock back: postmark top right (from the Design step), address block on the right half. */
@Composable
internal fun PhysicalBack(postmark: String?, address: PostalAddress?, modifier: Modifier = Modifier) {
    Box(modifier.clip(RoundedCornerShape(6.dp)).background(Color.White).border(1.dp, HoldColors.LilacEdge, RoundedCornerShape(6.dp)).padding(12.dp).testTag("ordered_physical_back")) {
        Text(postmark ?: stringResource(R.string.ordered_postmark_empty), color = HoldColors.Accent, style = MaterialTheme.typography.labelMedium,
            textAlign = TextAlign.End, modifier = Modifier.align(Alignment.TopEnd).testTag("ordered_back_postmark"))
        Column(Modifier.align(Alignment.CenterEnd).fillMaxWidth(0.5f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            if (address != null) {
                Text(address.name, color = HoldColors.Ink, style = MaterialTheme.typography.bodySmall)
                Text(address.street, color = HoldColors.Ink, style = MaterialTheme.typography.bodySmall)
                Text("${address.postalCode} ${address.city}", color = HoldColors.Ink, style = MaterialTheme.typography.bodySmall)
                Text(address.country, color = HoldColors.Ink, style = MaterialTheme.typography.bodySmall)
            } else repeat(3) { Box(Modifier.fillMaxWidth().height(1.dp).background(HoldColors.LilacEdge)) }
        }
    }
}

@Composable
private fun AddressStep(state: OrderedPostcardState, scope: kotlinx.coroutines.CoroutineScope) {
    val a = state.address
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(stringResource(R.string.ordered_address_title), style = MaterialTheme.typography.titleMedium, color = HoldColors.Ink)
        fun field(label: Int, value: String, tag: String, set: (String) -> Unit): @Composable () -> Unit = {
            HoldInput(value, { set(it.take(80)) }, Modifier.fillMaxWidth().testTag(tag), label = { Text(stringResource(label)) }, singleLine = true)
        }
        field(R.string.ordered_address_name, a.name, "ordered_addr_name") { state.address = a.copy(name = it) }()
        field(R.string.ordered_address_street, a.street, "ordered_addr_street") { state.address = a.copy(street = it) }()
        field(R.string.ordered_address_city, a.city, "ordered_addr_city") { state.address = a.copy(city = it) }()
        field(R.string.ordered_address_postal, a.postalCode, "ordered_addr_postal") { state.address = a.copy(postalCode = it) }()
        field(R.string.ordered_address_country, a.country, "ordered_addr_country") { state.address = a.copy(country = it) }()
        Spacer(Modifier.height(6.dp))
        HoldButton({ scope.launch { delay(700); state.submit() } }, Modifier.fillMaxWidth().testTag("ordered_submit"), enabled = a.isComplete) {
            Text(stringResource(R.string.ordered_submit))
        }
        HoldTextButton({ state.stage = OrderedStage.COVER }, Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.ordered_back_to_options), color = HoldColors.Muted)
        }
    }
}

@Composable
private fun DoneStep(state: OrderedPostcardState, onHome: () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).testTag("ordered_done"), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(stringResource(R.string.ordered_done_title), style = MaterialTheme.typography.titleMedium, color = HoldColors.Ink)
        state.chosen?.let { Image(it.preview.asImageBitmap(), null, Modifier.fillMaxWidth().aspectRatio(1.5f).clip(RoundedCornerShape(10.dp)), contentScale = ContentScale.Crop) }
        PhysicalBack(state.postmark, state.address, Modifier.fillMaxWidth().aspectRatio(1.5f))
        Text(stringResource(R.string.ordered_done_badge), color = HoldColors.Muted, style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(HoldColors.Sand).padding(10.dp).testTag("ordered_lab_badge"))
        HoldButton(onHome, Modifier.fillMaxWidth().testTag("ordered_home")) { Text(stringResource(R.string.ordered_home)) }
    }
}

private fun styleLabel(s: CoverArtStyle) = when (s) {
    CoverArtStyle.WATERCOLOR -> R.string.ordered_style_watercolor
    CoverArtStyle.RISOGRAPH -> R.string.ordered_style_risograph
    CoverArtStyle.FILM -> R.string.ordered_style_film
    CoverArtStyle.LINOCUT -> R.string.ordered_style_linocut
    CoverArtStyle.OIL_PASTEL -> R.string.ordered_style_pastel
}
