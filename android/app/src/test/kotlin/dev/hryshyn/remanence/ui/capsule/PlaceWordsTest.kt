package dev.hryshyn.remanence.ui.capsule

import androidx.compose.foundation.layout.size
import androidx.compose.runtime.key
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.ui.hold.HoldTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The place pill's words are fitted to a 360 dp phone in every language and never cut. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w360dp-h640dp-xhdpi")
class PlaceWordsTest {
    @get:Rule val composeRule = createComposeRule()

    private data class Words(val place: String?, val date: String, val action: String, val fontScale: Float = 1f)

    @Test fun theFirstSettingThatFitsWins() {
        assertEquals(PlaceFit(15f, stacked = false, lines = 1), placeFit(both = true) { true })
        assertEquals(PlaceFit(15f, stacked = true, lines = 1), placeFit(both = true) { it.stacked })
        assertEquals(PlaceFit(14f, stacked = false, lines = 2), placeFit(both = false) { it.lines == 2 })
        assertEquals(PlaceFit(8f, stacked = true, lines = 2), placeFit(both = true) { false })
    }

    @Test fun nothingIsCutOnANarrowPhone() {
        val date = "09.05.2026"
        val cases = listOf("place & date", "место и дата", "місце й дата").flatMap { action ->
            listOf(Words(null, "", action), Words(null, "", action, 1.5f), Words(null, date, action))
        } + listOf("Rome", "Каменец-Подольский", "Кам’янець-Подільський", "Kamianets-Podilskyi", "Palma de Mallorca",
            "Дача у самого синего озера под старой ивой, 1987").flatMap { listOf(Words(it, date, ""), Words(it, "", ""), Words(it, date, "", 1.3f)) }
        var shown by mutableStateOf(cases.first())
        composeRule.setContent {
            val density = LocalDensity.current
            HoldTheme {
                CompositionLocalProvider(LocalDensity provides Density(density.density, shown.fontScale)) {
                    // What the row leaves at 360 dp: 18 at each side, the flip and its gap, then the stamp, the mark and their room.
                    key(shown) { PlaceWords(shown.place, shown.date, shown.action, Modifier.size(153.dp, 48.dp)) }
                }
            }
        }
        cases.forEach { case ->
            composeRule.runOnIdle { shown = case }
            composeRule.waitForIdle()
            val texts = composeRule.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult)).fetchSemanticsNodes()
            val layouts = texts.map { node ->
                mutableListOf<TextLayoutResult>().also { node.config[SemanticsActions.GetTextLayoutResult].action!!(it) }.single()
            }
            assertEquals("$case", listOfNotNull(case.place, case.date.ifEmpty { null }).joinToString("").ifEmpty { case.action },
                layouts.joinToString("") { it.layoutInput.text.text }.replace(" · ", ""))
            layouts.forEach { layout ->
                // Not hasVisualOverflow: the semantics result lays the paragraph out at the whole room while
                // its size is only as wide as the words, so that flag is set for every short line.
                val lines = 0 until layout.lineCount
                assertFalse("$case is cut", layout.didOverflowHeight || layout.multiParagraph.didExceedMaxLines ||
                    lines.any { layout.isLineEllipsized(it) || layout.getLineRight(it) > layout.size.width + 0.5f })
            }
        }
    }
}
