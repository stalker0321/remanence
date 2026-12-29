package dev.hryshyn.remanence.ui.capsule

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import dev.hryshyn.remanence.ui.collage.StylePicker
import dev.hryshyn.remanence.ui.collage.protocolFixture
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/** The shipped postage against `protocol/fixtures/city-stamps-v1.json`; the site's `city-stamps.test.ts` reads the same file. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class CityStampsTest {
    private val fixture = Json.parseToJsonElement(protocolFixture("city-stamps-v1.json").readText()).jsonObject
    private val prints = fixture.getValue("prints").jsonObject.mapValues { it.value.jsonPrimitive.int }
    private val assets = ApplicationProvider.getApplicationContext<Context>().assets
    private val art = PostcardStampArt.parse(text(PostcardStamps.ASSET)).withRaster(parseRasterManifest(text(RasterArt.MANIFEST)))

    private fun text(path: String) = assets.open(path).bufferedReader().use { it.readText() }
    private fun JsonElement.words() = jsonArray.map { it.jsonPrimitive.content }
    private fun face(id: String, variant: Int = 0) = art.backFace(PostcardBackStamp(cityId = id, variant = variant), StampLang.EN)

    @Test
    fun all308CitiesHaveTheirPrintsAndAnEngraving() {
        val drawn = fixture.getValue("drawn").words()
        assertEquals(308, prints.size)
        assertEquals(630, prints.values.sum())
        assertEquals(prints.keys + drawn, art.cities.map { it.id }.toSet())
        for ((id, count) in prints) {
            val face = face(id)
            assertEquals(id, count, face.raster!!.stamps.size)
            assertEquals(id, count, face.count)
            assertNotNull(id, face.raster!!.engraving)
        }
        for (id in drawn) {
            assertNull(id, face(id).raster)
            assertNotNull(id, face(id).engraving)
        }
    }

    @Test
    fun everySpellingFindsItsCityAndNoOther() {
        for ((id, spellings) in fixture.getValue("spellings").jsonObject) for (spelling in spellings.words()) assertEquals(spelling, id, art.matchCity(spelling)?.id)
        for (city in art.cities) {
            for (name in listOf(city.id, city.latin) + city.aliases + city.names.values) assertEquals(name, city.id, art.matchCity(name)?.id)
            assertTrue(city.id, city in art.searchCities(city.names.getValue(StampLang.RU)))
        }
        for (place in fixture.getValue("unknown").words()) {
            assertNull(place, art.matchCity(place))
            val own = art.backFace(PostcardBackStamp(place = place), StampLang.EN)
            assertNull(place, own.city)
            assertNull(place, own.engraving)
            assertEquals(place, own.place)
            assertEquals(4, own.count)
        }
    }

    @Test
    fun theSealedVariantPrintsTheSameFileAsOnTheSite() {
        for (case in fixture.getValue("variants").jsonArray) {
            val (id, variant, file) = case.jsonArray.map { it.jsonPrimitive.content }
            val face = face(id, variant.toInt())
            assertEquals("$id $variant", "postcard/raster/stamps/$id-$file.webp", face.raster!!.stampAsset(face.variant))
        }
    }

    @Test
    fun newCitiesBringTheirCountrysLayout() {
        for ((grammar, ids) in fixture.getValue("countries").jsonObject) for (id in ids.words()) assertEquals(id, grammar, StylePicker.countryGrammar(face(id).nation))
        for (id in fixture.getValue("noCountry").words()) assertNull(id, StylePicker.countryGrammar(face(id).nation))
    }

    @Test
    fun everyCountryFitsThePostmark() {
        for (city in art.cities) assertTrue(city.nation, nationSize(city.nation).estimatedWidth() <= NATION_MAX_WIDTH + 1e-3f)
    }
}
