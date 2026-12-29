package dev.hryshyn.remanence.ui.collage

import dev.hryshyn.remanence.core.model.GeneratorExpression
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** The hand's geometry gives the site's windows to the last ten-thousandth (`slot-framing.test.ts`). */
class SlotFramingTest {
    private fun JsonElement.d(i: Int) = jsonArray[i].jsonPrimitive.double

    @Test
    fun theSameHandLeavesTheSameWindowAsOnTheSite() {
        val cases = Json.parseToJsonElement(protocolFixture("slot-framing-v1.json").readText()).jsonObject.getValue("cases").jsonArray
        assertTrue(cases.isNotEmpty())
        cases.forEachIndexed { index, case ->
            val source = case.jsonObject.getValue("source").let { SlotFraming.Size(it.d(0), it.d(1)) }
            val cell = case.jsonObject.getValue("cell").let { SlotFraming.Size(it.d(0), it.d(1)) }
            val windows = case.jsonObject.getValue("windows").jsonArray
            var framing = Framing(0.5, 0.5, 1.0)
            case.jsonObject.getValue("steps").jsonArray.forEachIndexed { i, step ->
                framing = if (step.jsonArray[0].jsonPrimitive.content == "zoom") {
                    SlotFraming.zoom(source, cell, framing, step.d(1), step.d(2), step.d(3))!!
                } else {
                    SlotFraming.pan(source, cell, framing, step.d(1), step.d(2))!!
                }
                val w = SlotFraming.window(source, cell, framing)!!
                assertEquals("case $index step $i", windows[i].jsonArray.map { it.jsonPrimitive.int }, listOf(w.x, w.y, w.width, w.height))
                assertTrue(w.x >= 0 && w.y >= 0 && w.x + w.width <= 10_000 && w.y + w.height <= 10_000)
            }
        }
    }

    private val sources = mapOf("a" to SlotFraming.Size(1500, 1000), "b" to SlotFraming.Size(1000, 1500), "c" to SlotFraming.Size(1080, 1080))
    private fun placement(id: String, x: Int, w: Int, h: Int): GeneratorExpression.Placement {
        val crop = SlotFraming.window(sources.getValue(id), SlotFraming.Size(w, h), Framing(0.5, 0.5, 1.0))!!
        return GeneratorExpression.Placement(id, x, 0, w, h, crop, null)
    }
    private val layout = listOf(placement("a", 0, 100, 200), placement("b", 100, 200, 100), placement("c", 300, 60, 60))

    @Test
    fun aSwapTradesFramesAndKeepsTheAuthoredOrder() {
        val seats = SlotFraming.swapSeats(listOf(0, 1, 2), 0, 1, video = 2)!!
        val swapped = SlotFraming.arrange(layout, sources, seats, emptyMap())!!
        assertEquals(listOf("a", "b", "c"), swapped.map { it.contentId })
        assertEquals(listOf(100 to 200, 0 to 100), swapped.take(2).map { it.x to it.width })
        assertSame(layout[2], swapped[2])
        // Back again is the solver's own layout.
        assertEquals(listOf(0, 1, 2), SlotFraming.swapSeats(seats, 0, 1, video = 2))
        assertEquals(layout, SlotFraming.arrange(layout, sources, listOf(0, 1, 2), emptyMap()))
        // The video square lives only in its own frame.
        assertNull(SlotFraming.swapSeats(seats, 0, 2, video = 2))
        assertNull(SlotFraming.swapSeats(seats, 1, 1, video = null))
        assertNull(SlotFraming.arrange(layout, sources, listOf(0, 0, 2), emptyMap()))
    }

    @Test
    fun aFramingTouchesItsPhotoAloneAndNeverLeavesAnEmptyEdge() {
        val moved = SlotFraming.arrange(layout, sources, null, mapOf("a" to Framing(9.0, -4.0, 50.0)))!!
        val crop = moved[0].crop!!
        assertEquals(10_000, crop.x + crop.width)
        assertEquals(0, crop.y)
        assertTrue(crop.width < layout[0].crop!!.width)
        assertEquals(layout.drop(1), moved.drop(1))
        assertNull(SlotFraming.arrange(layout, emptyMap(), null, mapOf("a" to Framing(0.5, 0.5, 1.0))))
    }
}
