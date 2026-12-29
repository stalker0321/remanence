package dev.hryshyn.remanence.ui.create

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import dev.hryshyn.remanence.ui.capsule.StampLang
import dev.hryshyn.remanence.ui.capsule.rememberPostcardStampArt
import dev.hryshyn.remanence.ui.hold.HoldColors

/**
 * City and date on the content step: one quiet matte bar under the cards,
 * never required. It writes the very stamp the back prints, so both places
 * always say the same, and the layouts read the city from it. The site's
 * `PlaceDateBar` is the same control.
 */
@Composable
internal fun PlaceDateBar(
    stamp: PostcardBackStamp?,
    onChange: (PostcardBackStamp?) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val art = rememberPostcardStampArt()
    val lang = StampLang.of(LocalConfiguration.current.locales[0])
    var editing by remember { mutableStateOf(false) }
    val face = remember(art, stamp, lang) { stamp?.takeUnless { it.isEmpty }?.let { art?.backFace(it, lang) } }
    val city = face?.place?.takeIf { it.isNotBlank() }
    val date = face?.date?.takeIf { it.isNotBlank() }
    val title = stringResource(R.string.postcard_place_date)
    val words = listOfNotNull(city, date)
    Row(
        modifier.fillMaxWidth().heightIn(min = 48.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(lerp(HoldColors.Paper, HoldColors.Sand, if (words.isEmpty()) .38f else .72f))
            .clickable(enabled = enabled && art != null, role = Role.Button, onClickLabel = title) { editing = true }
            .semantics(mergeDescendants = true) { contentDescription = if (words.isEmpty()) title else "$title: ${words.joinToString(" · ")}" }
            .padding(horizontal = 16.dp, vertical = 10.dp)
            .testTag("create_content_place_date"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Part(ContentGlyph.PLACE, city, stringResource(R.string.content_city), "create_content_city", Modifier.weight(1f))
        Spacer(Modifier.width(12.dp))
        Part(ContentGlyph.DATE, date, stringResource(R.string.place_date_date), "create_content_date")
    }
    if (editing && enabled && art != null) PlaceDateDialog(
        stamp = stamp, art = art,
        onDone = { next -> onChange(next); editing = false },
        onCancel = { editing = false },
    )
}

@Composable
private fun Part(glyph: String, value: String?, label: String, tag: String, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Glyph(glyph, size = 17.dp, color = HoldColors.Muted)
        Spacer(Modifier.width(7.dp))
        Text(value ?: label, style = MaterialTheme.typography.bodyMedium, color = if (value == null) HoldColors.Muted else HoldColors.Ink,
            maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.testTag(tag))
    }
}
