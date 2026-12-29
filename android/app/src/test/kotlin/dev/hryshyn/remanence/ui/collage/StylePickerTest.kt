package dev.hryshyn.remanence.ui.collage

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

internal fun protocolFixture(name: String): File {
    var dir: File? = File(System.getProperty("user.dir")).absoluteFile
    while (dir != null && !File(dir, "protocol/fixtures").isDirectory) dir = dir.parentFile
    return File(requireNotNull(dir) { "protocol/fixtures not found" }, "protocol/fixtures/$name")
}

/** The picker orders exactly as the site's `stylePicker.ts` does: the same recorded cases (`style-picker.test.ts`). */
class StylePickerTest {
    private data class Case(val signals: StylePicker.Signals, val entries: List<StylePicker.Entry>, val order: List<String>)

    private val cases: List<Case> by lazy {
        Json.parseToJsonElement(protocolFixture("style-picker-v1.json").readText()).jsonObject.getValue("cases").jsonArray.map { case ->
            val s = case.jsonObject.getValue("signals").jsonObject
            fun int(key: String) = s.getValue(key).jsonPrimitive.int
            val mood = s.getValue("mood").takeIf { it !is JsonNull }?.jsonObject?.let { m ->
                fun d(key: String) = m.getValue(key).jsonPrimitive.double
                PhotoMood(d("darkness"), d("vividness"), d("warmth"), d("contrast"))
            }
            Case(
                StylePicker.Signals(int("media"), int("landscape"), mood, int("faces"), int("things"), s.getValue("country").jsonPrimitive.contentOrNull),
                case.jsonObject.getValue("entries").jsonArray.map { e ->
                    StylePicker.Entry(e.jsonArray[0].jsonPrimitive.content, e.jsonArray[1].jsonPrimitive.double, e.jsonArray[2].jsonPrimitive.double)
                },
                case.jsonObject.getValue("order").jsonArray.map { it.jsonPrimitive.content },
            )
        }
    }

    @Test
    fun ordersTheRecordedCasesAsTheSiteDoes() {
        assertTrue(cases.isNotEmpty())
        cases.forEachIndexed { i, case -> assertEquals("case $i", case.order, StylePicker.order(case.entries, case.signals)) }
    }

    @Test
    fun theFirstFiveAreDiverseAndMoreIsAlwaysUnseen() {
        val places = HashSet<Int>()
        for ((signals, entries, _) in cases) {
            val order = StylePicker.order(entries, signals)
            assertEquals(entries.map { it.grammar }.toSet(), order.toSet())
            assertEquals(entries.size, order.size)
            val first = StylePicker.page(order, 0)
            if (entries.size > 40) {
                assertEquals(first.size, first.map(StylePicker::family).toSet().size)
                if (signals.media >= 4) assertTrue(first.none { it == "g6" || it == "g51" })
                assertTrue(first.filter(StylePicker::isCountry).all { it == signals.country })
            }
            signals.country?.takeIf { it in order }?.let {
                assertTrue(order.indexOf(it) in 0..2)
                places += order.indexOf(it)
            }
            val pages = (0 until StylePicker.pages(order.size)).map { StylePicker.page(order, it) }
            assertEquals(order, pages.flatten())
        }
        assertTrue("a matched country is not pinned to one place: $places", places.size > 1)
    }

    @Test
    fun theCityOnTheBackNamesItsLayout() {
        assertEquals("g53", StylePicker.countryGrammar("PORTUGAL"))
        assertEquals("g57", StylePicker.countryGrammar("ITALIA"))
        assertEquals(null, StylePicker.countryGrammar("SUOMI"))
        assertEquals(null, StylePicker.countryGrammar(null))
    }
}
