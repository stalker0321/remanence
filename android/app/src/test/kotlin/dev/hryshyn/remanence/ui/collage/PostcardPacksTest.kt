package dev.hryshyn.remanence.ui.collage

import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.GeneratorExpression
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The postcard packs (g28–g59, 116 styles): geometry equals the reference
 * generated from the founder's specs (the site checks the same file), every
 * style is bundled with bundled faces, each grammar activates only for the
 * content it was drawn for, and the producer mounts, seals and prepares them
 * with the real envelope-50 solver under the product's BALANCED policy.
 */
class PostcardPacksTest {

    // ------------------------------------------------------------ reference

    private val cases: List<JsonElement> by lazy {
        val text = requireNotNull(javaClass.getResource("/collage/postcard_packs_reference.json")) {
            "postcard_packs_reference.json missing"
        }.readText()
        Json.parseToJsonElement(text).jsonObject.getValue("cases").jsonArray
    }

    private fun JsonElement.d(i: Int) = jsonArray[i].jsonPrimitive.double
    private fun JsonElement.s(i: Int) = jsonArray[i].jsonPrimitive.content
    private fun rect(e: JsonElement) = FrozenGrammarPlans.Rect(e.d(0), e.d(1), e.d(2), e.d(3))

    @Test
    fun geometryMatchesTheFounderReference() {
        assertEquals(768, cases.size)
        var offered = 0
        for (case in cases) {
            val c = case.jsonObject
            val gid = c.getValue("grammar").jsonPrimitive.int
            val count = c.getValue("count").jsonPrimitive.int
            val note = c.getValue("note").jsonPrimitive.boolean
            val sound = c.getValue("sound").jsonPrimitive.boolean
            val video = c.getValue("video").jsonPrimitive.boolean
            val label = "g$gid/$count/note=$note/sound=$sound/video=$video"
            val expected = c.getValue("plan")
            val actual = PostcardPacks.geometry(gid, count, note, sound, video)
            if (expected is JsonNull) {
                assertEquals(label, null, actual)
                continue
            }
            offered++
            val e = expected.jsonObject
            assertNotNull(label, actual)
            actual!!
            assertEquals(label, e.getValue("branch").jsonPrimitive.content, actual.branch)
            val tiles = e.getValue("tiles").jsonArray
            assertEquals(label, tiles.size, actual.tiles.size)
            tiles.forEachIndexed { i, t ->
                assertEquals("$label tile $i", rect(t), actual.tiles[i].rect)
                assertEquals("$label tile $i shape", t.s(4), actual.tiles[i].shape)
            }
            val noteRect = e.getValue("note")
            assertEquals(label, if (noteRect is JsonNull) null else rect(noteRect), actual.note?.rect)
            val music = e.getValue("music")
            if (music is JsonNull) {
                assertEquals(label, null, actual.music)
            } else {
                assertEquals(label, rect(music), actual.music?.rect)
                assertEquals(label, music.s(4), actual.music?.mode)
            }
            for ((key, mark) in listOf("brand" to actual.provenance[0], "sender" to actual.provenance[1])) {
                val m = e.getValue(key)
                assertEquals("$label $key", rect(m), mark.rect)
                assertEquals("$label $key size", m.d(4), mark.size, 0.0)
                assertEquals("$label $key orientation", m.s(5), mark.orientation)
                assertEquals("$label $key align", m.s(6), mark.align)
                assertEquals("$label $key font", m.s(7), mark.font)
                assertEquals("$label $key weight", m.d(8).toInt(), mark.weight)
            }
            assertEquals("sender", actual.provenance[1].role)
            val decor = e.getValue("decor").jsonArray
            assertEquals(label, decor.map { it.s(0) to listOf(it.d(1), it.d(2), it.d(3), it.d(4)) },
                actual.decor.map { it.kind to listOf(it.rect.x, it.rect.y, it.rect.w, it.rect.h) })
            val art = e["art"]
            assertEquals(label, gid in PostcardPacks.PACK5_GRAMMAR_IDS + PostcardPacks.PACK6_GRAMMAR_IDS + PostcardPacks.PACK7_GRAMMAR_IDS, art != null)
            assertEquals(label, art != null, actual.art != null)
            if (art != null) {
                assertSameJson(label, art, recordedArt(actual))
                assertEquals(label, actual, PostcardPacks.cardLayout("g$gid", actual.branch))
            } else {
                assertTrue(label, actual.tiles.all { it.clip == null && it.rotationDeg == 0.0 })
                assertFalse(label, PostcardPacks.hasCardArt("g$gid"))
            }
        }
        // Pack 3 offers only its nine production layouts of three or four media; pack 4 its twelve, with or without a note;
        // pack 5 64: eight each for g46 and g47, sixteen each for g48–g50, which also seat the video;
        // pack 6 32: sixteen each for g51 and g52; pack 7 112: sixteen each for g53–g59.
        // 148 drawn layouts plus the 19 note-free layouts of g33–g42 (not g35), 13 December 2026.
        assertEquals(375, offered)
    }

    /** The site's `recordedArt`: pack 5's drawing as the reference records it. */
    private fun recordedArt(plan: FrozenGrammarPlans.Plan): JsonElement {
        val art = plan.art!!
        fun name(value: Enum<*>?) = JsonPrimitive(value?.name?.lowercase())
        fun numbers(values: List<Double>) = values.map { JsonPrimitive(it) }
        fun shape(value: CardArt.Shape) = JsonArray(when (value) {
            is CardArt.Shape.Polygon -> listOf(JsonPrimitive("polygon"), name(value.fill), JsonPrimitive(value.alpha)) + numbers(value.points)
            is CardArt.Shape.Slab -> listOf(JsonPrimitive("slab"), name(value.fill)) +
                numbers(listOf(value.alpha, value.radius, value.turn) + value.pivot + value.box)
            is CardArt.Shape.Fold -> listOf(JsonPrimitive("fold"), JsonPrimitive(value.lit)) + numbers(value.points)
            is CardArt.Shape.Glow -> listOf(JsonPrimitive("glow"), name(value.fill))
        })
        return JsonObject(mapOf(
            "clips" to JsonArray(plan.tiles.map { tile -> tile.clip?.let { JsonArray(numbers(it)) } ?: JsonNull }),
            "tileTurns" to JsonArray(numbers(plan.tiles.map { it.rotationDeg })),
            "under" to JsonArray(art.under.map(::shape)),
            "over" to JsonArray(art.over.map(::shape)),
            "turns" to JsonArray(numbers(with(art.turns) { listOf(brand, sender, note, music) })),
            "note" to JsonArray(listOf(name(art.noteAlign), name(art.noteStand), name(art.noteGround))),
            "markInks" to JsonArray(listOf(name(art.brandInk), name(art.senderInk))),
            "syllables" to JsonArray(art.syllables.map {
                JsonArray(numbers(listOf(it.from.toDouble(), it.to.toDouble(), it.rect.x, it.rect.y, it.rect.w, it.rect.h)) +
                    name(it.align) + JsonPrimitive(it.accent.toDouble()))
            }),
            "bandRadius" to JsonPrimitive(art.bandRadius),
        ))
    }

    /** Equal JSON, numbers within the reference's rounding. */
    private fun assertSameJson(label: String, expected: JsonElement, actual: JsonElement) {
        when (expected) {
            is JsonObject -> {
                assertEquals(label, expected.keys, actual.jsonObject.keys)
                expected.forEach { (key, value) -> assertSameJson("$label $key", value, actual.jsonObject.getValue(key)) }
            }
            is JsonArray -> {
                assertEquals(label, expected.size, actual.jsonArray.size)
                expected.forEachIndexed { i, value -> assertSameJson("$label[$i]", value, actual.jsonArray[i]) }
            }
            is JsonPrimitive -> {
                val number = expected.doubleOrNull
                if (number == null) assertEquals(label, expected, actual) else assertEquals(label, number, actual.jsonPrimitive.double, 2e-6)
            }
        }
    }

    @Test
    fun everyLayoutIsReadableNonOverlappingAndHoldsTheVideoSquare() {
        for (gid in PostcardPacks.GRAMMAR_IDS) {
            var layouts = 0
            for (count in 3..5) for (note in listOf(true, false)) for (sound in listOf(true, false)) for (video in listOf(true, false)) {
                val plan = PostcardPacks.geometry(gid, count, note, sound, video) ?: continue
                layouts++
                val label = "g$gid ${plan.branch} video=$video"
                assertEquals(label, count, plan.tiles.size)
                assertTrue(label, FrozenResolve.validate(plan, PostcardPacks.minPhotoShare(gid)))
                // Bounds and no region overlaps another by more than 0.8 px (validate), decor inside the canvas.
                for (d in plan.decor) {
                    assertTrue("$label decor", d.rect.x >= 0 && d.rect.y >= 0 && d.rect.x + d.rect.w <= 360 && d.rect.y + d.rect.h <= 640)
                    assertTrue("$label decor kind", d.kind in setOf("carrier", "acid-ribbon", "print-plane"))
                }
                assertTrue(label, plan.tiles.all { minOf(it.rect.w, it.rect.h) >= 84.0 && it.rect.w * it.rect.h >= 9500.0 })
                assertTrue(label, plan.tiles.all { it.shape in setOf("rect", "round", "ellipse") })
                if (video) {
                    assertTrue("$label seats the video", plan.tiles.any { videoTile(it.rect.w, it.rect.h) && it.shape in setOf("rect", "round") })
                }
                when (val music = plan.music) {
                    null -> assertFalse(label, sound)
                    else -> {
                        assertTrue(label, music.mode in GeneratorExpression.SONG_BAND_MODES)
                        if (music.mode == "plate") assertTrue(label, music.rect.h in 60.0..66.0 && music.rect.w >= (if (gid == 50) 248 else 290))
                        if (music.mode == "card") assertTrue(label, music.rect.w >= 56 && music.rect.h >= 200)
                    }
                }
            }
            assertTrue("g$gid offers at least one layout", layouts > 0)
        }
        // The frozen floor still holds for every frozen family and every pack grammar but g29, the slides, the trail and the airy g59.
        assertEquals(0.42, FrozenResolve.MIN_PHOTO_SHARE, 0.0)
        assertEquals(setOf(59, 52, 49, 29), PostcardPacks.GRAMMAR_IDS.filter { PostcardPacks.minPhotoShare(it) != 0.42 }.toSet())
    }

    // ---------------------------------------------------------------- styles

    private val perGrammar = mapOf(
        28 to listOf("aegean", "carbon-print", "salt-linen"),
        29 to listOf("celadon-mist", "clay-veil"),
        30 to listOf("kyoto-cedar", "violet-fog"),
        31 to listOf("fig-leaf", "red-sun", "silver-tide"),
        32 to listOf("olive-stone", "persimmon"),
        33 to listOf("daylight-blue", "porto-petrol", "turmeric-reel"),
        34 to listOf("pink-guava", "reflex-blue"),
        35 to listOf("apricot-press", "opera-wine"),
        36 to listOf("pine-velvet", "sunlit-travertine", "willow-chalk"),
        37 to listOf("coffee-flash", "violet-smoke"),
        38 to listOf("lacquer-cut", "polar-cut", "sumi-cut"),
        39 to listOf("celluloid-ink", "neon-reel"),
        40 to listOf("pistachio-step", "pool-step"),
        41 to listOf("mint-vinyl", "radio-iris", "rose-vinyl"),
        42 to listOf("iris-proof", "volcanic-proof"),
        43 to listOf("amalfi-spritz", "fondente", "marina-signal"),
        44 to listOf("camellia-screen", "dusk-orchid", "station-sodium"),
        45 to listOf("arnica-lens", "glacier-rust"),
        46 to listOf("fuchsia-line", "limoncello", "malachite"),
        47 to listOf("rain-check", "vermilion-press"),
        48 to listOf("fig-serif", "four-inks", "lipstick"),
        49 to listOf("lightbox", "safelight"),
        50 to listOf("cherry-sky", "lilac-axis"),
        51 to listOf("midnight-chrome", "petrol-pink", "soot-orange", "street-lamp", "violet-lime"),
        52 to listOf("black-white", "burgundy-brass", "pine-mint", "soot-orange-trail", "violet-lime-trail"),
        53 to listOf("alfama-atlantic", "alfama-cobalt", "alfama-graphite", "alfama-green-tile", "alfama-miradouro", "alfama-night-tejo", "alfama-pink-facade"),
        54 to listOf("gracht-brick", "gracht-delft", "gracht-gable-paper", "gracht-green-shutters", "gracht-night-canal", "gracht-tulip", "gracht-wet-cobble"),
        55 to listOf("vltava-danube-morning", "vltava-evening-sky", "vltava-golden-roofs", "vltava-graphite", "vltava-secession", "vltava-theatre-green", "vltava-velvet-box"),
        56 to listOf("koto-indigo", "koto-matcha", "koto-morning-mist", "koto-persimmon", "koto-rice-paper", "koto-sumi", "koto-temple-red"),
        57 to listOf("marmo-carrara-sea", "marmo-green-marble", "marmo-lapis", "marmo-night-duomo", "marmo-pietra-serena", "marmo-siena-sunset", "marmo-verona-rose"),
        58 to listOf("matinee-developing", "matinee-golden-hour", "matinee-olive-velvet", "matinee-pool", "matinee-red-title", "matinee-silver-screen", "matinee-white-screen", "matinee-yellow-title"),
        59 to listOf("pause-apricot", "pause-butter", "pause-graphite", "pause-paper", "pause-plum", "pause-sage", "pause-sea-morning"),
    )

    @Test
    fun registersEveryPackStyleWithBundledFaces() {
        val packs = StyleRegistry.ids.mapNotNull { StyleRegistry.style(it) }
            .filter { it.version in setOf(PACK1_VERSION, PACK2_VERSION, PACK3_VERSION, PACK4_VERSION, PACK5_VERSION, PACK6_VERSION, PACK7_VERSION) }
        assertEquals(116, packs.size)
        assertEquals(50, packs.count { it.version == PACK7_VERSION })
        assertEquals(10, packs.count { it.version == PACK6_VERSION })
        assertEquals(12, packs.count { it.version == PACK5_VERSION })
        assertEquals(8, packs.count { it.version == PACK4_VERSION })
        // 33 frozen, 29 character, 12 refined, 116 pack styles.
        assertEquals(190, StyleRegistry.ids.size)
        assertEquals(12, packs.count { it.version == PACK1_VERSION })
        assertEquals(12, packs.count { it.version == PACK3_VERSION })
        // Live for senders in every build, not only debug.
        assertTrue(PostcardPacks.enabled)
        assertEquals(perGrammar, packs.groupBy { it.grammar }.mapValues { (_, v) -> v.map { it.id }.sorted() }.toSortedMap())
        for (style in packs) {
            assertTrue(style.id, (style.version == PACK1_VERSION) == (style.grammar in 28..32))
            assertTrue(style.id, (style.version == PACK3_VERSION) == (style.grammar in 38..42))
            assertTrue(style.id, (style.version == PACK4_VERSION) == (style.grammar in 43..45))
            assertTrue(style.id, (style.version == PACK5_VERSION) == (style.grammar in 46..50))
            assertTrue(style.id, (style.version == PACK6_VERSION) == (style.grammar in 51..52))
            assertTrue(style.id, (style.version == PACK7_VERSION) == (style.grammar in 53..59))
            assertEquals(style.id, style.grammar in 51..52, style.back != null)
            assertTrue(style.id, style.id.length <= 32 && Regex("[a-z0-9]+(-[a-z0-9]+)*").matches(style.id))
            assertTrue(style.id, style.accents.all { Regex("#[0-9a-f]{6}").matches(it) })
            if (style.version != PACK7_VERSION) assertEquals(style.id, style.grammar in listOf(49, 51, 52) || style.id == "four-inks", style.accents.isNotEmpty())
            for (role in style.rolesInCanonicalOrder) {
                assertNotNull("${style.id} ${role.font}/${role.weight}/${role.italic}",
                    FontRegistry.resourceFor(role.font, role.weight, role.italic))
            }
            assertTrue(style.id, Regex("#[0-9a-f]{6}").matches(style.palette.paper))
            assertTrue(style.id, style.palette.valuesInCanonicalOrder().all { Regex("#[0-9a-f]{6}").matches(it) })
            assertTrue(style.id, style.tracking in -0.1..0.1)
            assertTrue(style.id, style.surfaceMode in setOf("flat", "soft", "edge", "raised") || style.id == "vermilion-press" && style.surfaceMode == "mono")
            val mark = requireNotNull(style.wordmark) { style.id }
            assertTrue(style.id, Regex("#[0-9a-f]{6}").matches(mark.ink!!))
            assertEquals(style.id, PostcardPacks.enabled, style.offeredToSenders)
            val axis = when (style.grammar) {
                30, 43 -> GeneratorExpression.MarkOrientation.VERTICAL_UP
                38, 50, 51, 56 -> GeneratorExpression.MarkOrientation.VERTICAL_DOWN
                else -> null
            }
            assertEquals(style.id, axis, mark.orientation)
        }
        for ((gid, ids) in perGrammar) {
            assertEquals(ids, AllFamilyV4Adapter.stylesForGrammar(gid).map { it.id })
        }
    }

    @Test
    fun pack4DigestsAreThePublishedOnes() {
        val published = mapOf(
            "amalfi-spritz" to "f410c15820a9e7b1d73fcb24a6ff6aa62e47fc410e4f1fc6e2e8c437c344b11c",
            "marina-signal" to "a52a434cac11d051da0177fb2643c34335d895737551d385cbf52564deccd4f3",
            "fondente" to "87b4d5aa7fe61e8aa6cfd155a5bc996d3beec562fb750b6e2a267f6c4c3e3689",
            "dusk-orchid" to "3a7d93c016b99aa442cb55d6ea416e115b7d4b1c4a2d2af474dbabec8b01b6fc",
            "camellia-screen" to "6d17042402c7afe599d123f3614e99fabf73599079cf42b9505787e898584f61",
            "station-sodium" to "347d66f1a30b149867086e09debb548dfe1682047f12b694abcf81fe3dcfb715",
            "arnica-lens" to "131657fc78202d7daf024aaf636b7a0be900bd6dd2af8f6d123609d764642b16",
            "glacier-rust" to "ca8250f0dc7829191ca4bce79158eda17aeabfaee7d74c9176a4579fe1a92b02",
        )
        for ((id, hex) in published) {
            assertEquals(id, hex, requireNotNull(StyleRegistry.digest(id)).joinToString("") { "%02x".format(it) })
        }
    }

    @Test
    fun pack3DigestsAreThePublishedOnes() {
        val published = mapOf(
            "lacquer-cut" to "3afb1904e7a49f4fae09cf4ecad3231f175b880fe6115f15142ffebae56b5695",
            "polar-cut" to "4680d74ef2bec903be287314f8d80fd922f7681853567cabcac31ad96696ddc9",
            "sumi-cut" to "9d8fd22628bfc01115d5bf07f6026112cc611bd1a20f6f06c220d9c78c8bfa6d",
            "celluloid-ink" to "233237aafbf44601e28c2d1a50eb7da1e4660f118cb3c7bee2ad2a6e5f6bf11a",
            "neon-reel" to "b01fd7247d13d9cd3f5c40fb3ac377546cf06bc47c92eba4510e2e7e7d2e317a",
            "pool-step" to "49afda6a05dc5cab2293757b173c2e3203cf09a61d5adca88bef6a8c60f78490",
            "pistachio-step" to "ca15d6022efe67155c97c796bf7317b67261683d63075f78e6be30a5dff53309",
            "radio-iris" to "6d0bff17ba451a2c2e2cf89815f3cf3a396d32c28f84c96eb3454403e2800b97",
            "mint-vinyl" to "bdee7e49faad4b77bcc6d63e988ce8471d4097fb924ac2fd4b8641cf5a4cf56d",
            "rose-vinyl" to "c37301bf9458405b30789b23dd332641a9e0dc30aa81bba8907b997163b34d79",
            "volcanic-proof" to "ec6cd5785c101ae668151bc0e0d339a911ebef84b089798aadde78385c16cedf",
            "iris-proof" to "68489161cbf8d47be6457df3385cf412353baf5961b50dc0dde752a284e50422",
        )
        for ((id, hex) in published) {
            assertEquals(id, hex, requireNotNull(StyleRegistry.digest(id)).joinToString("") { "%02x".format(it) })
        }
    }

    @Test
    fun pack2DigestsAreThePublishedOnes() {
        val published = mapOf(
            "porto-petrol" to "a45768503e0829326a0fe888f4773c0030bf3a5ed9ca313d0c4cb37d80bdb88f",
            "turmeric-reel" to "9100916954326c19baa23df53061f084e12d4bccd672838e36f9570d49c8ad50",
            "daylight-blue" to "a38b46f45192ae854265302d9de41396418e97360f3a490486852977a38abacd",
            "reflex-blue" to "a31c35af27c9ed0212043ed60995a94319c02f229ff71c72267c3d455fce6316",
            "pink-guava" to "fa03db564c82b3c445934dc4da4cf676b4e22ae38f01d70056aeeb968fa8ac39",
            "opera-wine" to "be769406ba85e17f6f19915021276e059551957a6e6985bbc0f583f7da9ba489",
            "apricot-press" to "93d72bdb7662c840f29555c7dee243da17b56364e69f818d5e2c24e0f1b7d8af",
            "willow-chalk" to "2e60bfbf06cc5ba83f1340b157e49df59c957281174fd57bb87ffc70639d9637",
            "sunlit-travertine" to "ff3a0c64b7525355aee229de234e8cfe271c62cb4d2c49ff04a3b4d9da5254e6",
            "pine-velvet" to "b72bf3448ed2f00681c87dfd1db052ee26145e629592360d1ee917f38a964c24",
            "coffee-flash" to "cb4b27157b69bbd757c740475b09c5c1f236d1b6adbdf2efe43320e4d1f53d54",
            "violet-smoke" to "5ea482529cd9f714bf4353e2f7de0b66fb195f915d2bd482215e5e9b2f90024d",
        )
        for ((id, hex) in published) {
            assertEquals(id, hex, requireNotNull(StyleRegistry.digest(id)).joinToString("") { "%02x".format(it) })
        }
    }

    // ----------------------------------------------------------- eligibility

    private fun photo(id: String, w: Int, h: Int) = FrozenGrammarPlans.Photo(id, w.toDouble(), h.toDouble())

    private fun d(photos: List<FrozenGrammarPlans.Photo>, note: String? = "Утро на море", music: Boolean = false) =
        FrozenGrammarPlans.Input("pack", "mila", photos, note, if (music) FrozenGrammarPlans.MusicInput(false) else null)

    private val wide = listOf(photo("a", 2000, 1000), photo("b", 2100, 1000), photo("c", 1800, 1000))
    private val mixed = listOf(photo("a", 1000, 1500), photo("b", 1500, 1000), photo("c", 1000, 1400))

    @Test
    fun specialistsActivateOnlyForTheirContent() {
        // Pack 1 applies to any 3–5 photos (g28 to 3–4) with or without note and sound.
        assertEquals(listOf(28, 29, 30, 31, 32), PostcardPacks.eligible(d(mixed, note = null), null).filter { it <= 32 })
        assertEquals(listOf(29, 30, 31, 32), PostcardPacks.eligible(d(mixed + photo("d", 1, 1) + photo("e", 1, 1), note = null), null))
        // g33: three panoramas, a note, sound optional; never with video.
        assertTrue(33 in PostcardPacks.eligible(d(wide), null))
        assertTrue(33 in PostcardPacks.eligible(d(wide, music = true), null))
        // A note is optional in g33–g42 (owner, 13 December 2026): no text keeps the layout.
        assertTrue(33 in PostcardPacks.eligible(d(wide, note = null), null))
        assertEquals(null, PostcardPacks.plans(33, d(wide, note = null), null).single().note)
        assertFalse(33 in PostcardPacks.eligible(d(mixed), null))
        // g34: only with the exactly square video frame and wide photos, silent.
        val poster = photo("v", 1080, 1080)
        assertTrue(34 in PostcardPacks.eligible(d(listOf(poster) + wide.take(2)), "v"))
        assertTrue(34 in PostcardPacks.eligible(d(listOf(poster, wide[0], photo("p", 1000, 1500), wide[1])), "v"))
        assertFalse(34 in PostcardPacks.eligible(d(listOf(poster) + wide.take(2)), null))
        assertFalse(34 in PostcardPacks.eligible(d(listOf(photo("v", 1080, 1000)) + wide.take(2)), "v"))
        assertFalse(34 in PostcardPacks.eligible(d(listOf(poster) + wide.take(2), music = true), "v"))
        assertEquals(listOf(52, 48, 49, 50, 44, 34, 28, 29, 30, 31, 32), PostcardPacks.eligible(d(listOf(poster) + wide.take(2)), "v").filter { it < 53 })
        // g35: two portraits or squares, sound required.
        val duet = listOf(photo("a", 1000, 1400), photo("b", 1000, 1300), photo("c", 1500, 1000))
        assertTrue(35 in PostcardPacks.eligible(d(duet, music = true), null))
        assertFalse(35 in PostcardPacks.eligible(d(duet), null))
        // The Diptych's text block is half its composition: without a note it is not offered.
        assertFalse(35 in PostcardPacks.eligible(d(duet, note = null, music = true), null))
        assertFalse(35 in PostcardPacks.eligible(d(wide, music = true), null))
        // g36: a portrait and a landscape, silent; the video square seats top right / bottom left.
        assertTrue(36 in PostcardPacks.eligible(d(mixed), null))
        assertFalse(36 in PostcardPacks.eligible(d(mixed, music = true), null))
        assertFalse(36 in PostcardPacks.eligible(d(wide), null))
        assertTrue(36 in PostcardPacks.eligible(d(listOf(poster) + mixed.take(2)), "v"))
        assertEquals("salon-three-video", PostcardPacks.plans(36, d(listOf(poster) + mixed.take(2)), "v").single().branch)
        assertEquals("salon-four-video", PostcardPacks.plans(36, d(listOf(poster) + mixed), "v").single().branch)
        assertEquals("salon-three", PostcardPacks.plans(36, d(mixed), null).single().branch)
        // g37: four photos, or three with a landscape; silent, no video.
        assertTrue(37 in PostcardPacks.eligible(d(mixed), null))
        assertTrue(37 in PostcardPacks.eligible(d(mixed + photo("d", 1000, 1500)), null))
        assertFalse(37 in PostcardPacks.eligible(d(listOf(photo("a", 1000, 1500), photo("b", 1000, 1400), photo("c", 1000, 1300))), null))
        assertFalse(37 in PostcardPacks.eligible(d(mixed, music = true), null))
        // Specialists need a sender and a note.
        assertTrue(PostcardPacks.eligible(d(mixed).copy(sender = " "), null).none { it in 33..42 })
        // Plans carry the authored ids in tile order.
        assertEquals(listOf("a", "b", "c"), PostcardPacks.plans(33, d(wide), null).single().tiles.map { it.photoId })
    }

    @Test
    fun pack3ActivatesOnlyForItsThreeOrFourMedia() {
        val poster = photo("v", 1080, 1080)
        val portrait = photo("p", 1000, 1400)
        val landscape = photo("l", 1200, 1000)
        // g38 and g41: a portrait, a near-square landscape, the video square and sound.
        val live = d(listOf(poster, portrait, landscape), music = true)
        assertTrue(38 in PostcardPacks.eligible(live, "v"))
        assertTrue(41 in PostcardPacks.eligible(live, "v"))
        assertEquals("monolith-cut", PostcardPacks.plans(38, live, "v").single().branch)
        assertEquals("disc-live", PostcardPacks.plans(41, live, "v").single().branch)
        assertFalse(38 in PostcardPacks.eligible(live, null))
        assertFalse(38 in PostcardPacks.eligible(d(listOf(poster, portrait, landscape)), "v"))
        assertFalse(41 in PostcardPacks.eligible(d(listOf(photo("v", 1080, 1000), portrait, landscape), music = true), "v"))
        // g39: three slim verticals, silent or scored, never with video.
        val slim = listOf(photo("a", 400, 1000), photo("b", 500, 1000), photo("c", 300, 1000))
        assertEquals("pillars-silent", PostcardPacks.plans(39, d(slim), null).single().branch)
        assertEquals("pillars-score", PostcardPacks.plans(39, d(slim, music = true), null).single().branch)
        assertFalse(39 in PostcardPacks.eligible(d(listOf(poster) + slim.take(2)), "v"))
        assertFalse(39 in PostcardPacks.eligible(d(mixed), null))
        // g40: two landscapes 1.08–1.65 and a third frame or the video square; silent.
        val steps = listOf(photo("a", 1500, 1000), photo("b", 1300, 1000), photo("c", 1000, 1000))
        assertEquals("steps-still", PostcardPacks.plans(40, d(steps), null).single().branch)
        assertEquals("steps-motion", PostcardPacks.plans(40, d(listOf(poster) + steps.take(2)), "v").single().branch)
        assertFalse(40 in PostcardPacks.eligible(d(steps, music = true), null))
        assertFalse(40 in PostcardPacks.eligible(d(wide), null))
        // g42: a tall lead and narrow sides among three, or sides up to 1.3 among four (video among four only).
        val proof = listOf(photo("a", 500, 1000), photo("b", 700, 1000), photo("c", 800, 1000))
        assertEquals("proof-pair", PostcardPacks.plans(42, d(proof), null).single().branch)
        assertEquals("proof-trio", PostcardPacks.plans(42, d(proof + photo("d", 1200, 1000)), null).single().branch)
        assertEquals("proof-motion", PostcardPacks.plans(42, d(listOf(poster) + proof), "v").single().branch)
        assertFalse(42 in PostcardPacks.eligible(d(listOf(poster) + proof.take(2)), "v"))
        assertFalse(42 in PostcardPacks.eligible(d(proof, music = true), null))
        // A note and a sender are required; five photos never apply.
        assertTrue(39 in PostcardPacks.eligible(d(slim, note = null), null))
        assertEquals(null, PostcardPacks.plans(39, d(slim, note = null), null).single().note)
        assertTrue(PostcardPacks.eligible(d(slim).copy(sender = " "), null).none { it in 38..42 })
        assertTrue(PostcardPacks.eligible(d(proof + photo("d", 1200, 1000) + photo("e", 1000, 1000)), null).none { it >= 38 })
        // Pack 3 comes right after pack 4 in enumeration order.
        assertEquals(38, PostcardPacks.eligible(live, "v").first { it < 43 })
    }

    @Test
    fun pack4ActivatesForThreeOrFourMediaAndG44OnlyWithTheVideoSquare() {
        val poster = photo("v", 1080, 1080)
        val three = listOf(photo("a", 1000, 1400), photo("b", 1500, 1000), photo("c", 1200, 1000))
        // g43 and g45: any three or four photos, note and sound optional; never a poster.
        for (content in listOf(d(three), d(three, note = null), d(three, music = true), d(three + photo("d", 1000, 1000), note = null, music = true))) {
            assertEquals(listOf(43, 45), PostcardPacks.eligible(content, null).filter { it in 43..45 })
        }
        assertEquals("headland-3-quiet", PostcardPacks.plans(43, d(three), null).single().branch)
        assertEquals("headland-4-band", PostcardPacks.plans(43, d(three + photo("d", 1000, 1000), music = true), null).single().branch)
        assertEquals("twin-lens-3-band", PostcardPacks.plans(45, d(three, note = null, music = true), null).single().branch)
        assertEquals(null, PostcardPacks.plans(45, d(three, note = null), null).single().note)
        assertEquals(listOf("ellipse", "ellipse", "rect"), PostcardPacks.plans(45, d(three), null).single().tiles.map { it.shape })
        // g44: the exactly square video frame in its 258 × 258 tile; g43 and g45 step aside.
        val corner = d(listOf(poster) + three.take(2), music = true)
        assertEquals(44, PostcardPacks.eligible(corner, "v").first { it < 46 })
        assertFalse(43 in PostcardPacks.eligible(corner, "v"))
        assertFalse(45 in PostcardPacks.eligible(corner, "v"))
        assertEquals("corner-light-3-band", PostcardPacks.plans(44, corner, "v").single().branch)
        assertEquals("corner-light-4-quiet", PostcardPacks.plans(44, d(listOf(poster) + three, note = null), "v").single().branch)
        assertFalse(44 in PostcardPacks.eligible(d(three), null))
        assertFalse(44 in PostcardPacks.eligible(d(listOf(photo("v", 1080, 1000)) + three.take(2)), "v"))
        // Five media never apply; the sender may be blank.
        assertTrue(PostcardPacks.eligible(d(three + photo("d", 1, 1) + photo("e", 1, 1)), null).none { it >= 43 })
        assertTrue(43 in PostcardPacks.eligible(d(three).copy(sender = " "), null))
    }

    @Test
    fun pack5ActivatesForThreeOrFourMediaAndSeatsTheVideoFromG48() {
        val poster = photo("v", 1080, 1080)
        val three = listOf(photo("a", 1000, 1400), photo("b", 1500, 1000), photo("c", 1200, 1000))
        val four = three + photo("d", 1000, 1000)
        for (content in listOf(d(three), d(three, note = null), d(three, music = true), d(four), d(four, note = null, music = true))) {
            assertEquals(listOf(46, 47, 48, 49, 50), PostcardPacks.eligible(content, null).filter { it in 46..50 })
        }
        assertEquals("leporello-3-note", PostcardPacks.plans(46, d(three), null).single().branch)
        assertEquals("slant-4-band", PostcardPacks.plans(47, d(four, note = null, music = true), null).single().branch)
        // The video square: g46 and g47 have none, and only the exactly square frame sits in the others.
        val film = d(listOf(poster) + three.take(2))
        assertEquals(listOf(48, 49, 50), PostcardPacks.eligible(film, "v").filter { it in 46..50 })
        assertEquals("slides-3-note-video", PostcardPacks.plans(49, film, "v").single().branch)
        assertTrue(PostcardPacks.eligible(d(listOf(photo("v", 1080, 1000)) + three.take(2)), "v").none { it >= 46 })
        // Four slides or blades hold one narrow frame, which needs an upright photo.
        val lying = listOf(photo("a", 1500, 1000), photo("b", 1500, 1000), photo("c", 1200, 1000), photo("d", 1000, 1000))
        assertEquals(listOf(46, 47, 48), PostcardPacks.eligible(d(lying), null).filter { it in 46..50 })
        assertEquals(listOf(46, 47, 48, 49, 50), PostcardPacks.eligible(d(lying.take(3)), null).filter { it in 46..50 })
        // Five media never apply; the sender may be blank.
        assertTrue(PostcardPacks.eligible(d(four + photo("e", 1000, 1400)), null).none { it >= 46 })
        assertTrue(46 in PostcardPacks.eligible(d(three).copy(sender = " "), null))
        assertEquals(null, PostcardPacks.cardLayout("g46", "leporello-9"))
    }

    @Test
    fun pack6ActivatesForThreeOrFourMediaAndSeatsTheVideoInTileZero() {
        val poster = photo("v", 1080, 1080)
        val upright = listOf(photo("a", 1000, 1400), photo("b", 1000, 1000), photo("c", 1500, 1000))
        val wide = listOf(photo("d", 2000, 1000), photo("e", 2100, 1000), photo("f", 1800, 1000))
        fun pack6(content: FrozenGrammarPlans.Input, video: String?) = PostcardPacks.eligible(content, video).filter { it in 51..52 }
        for (content in listOf(d(upright), d(upright, note = null), d(upright, music = true), d(upright).copy(sender = " "))) {
            assertEquals(listOf(51, 52), pack6(content, null))
        }
        // The signs hold narrow photos: lying ones would be cut to a slit.
        assertEquals(listOf(52), pack6(d(wide), null))
        assertEquals(listOf(52), pack6(d(upright.take(1) + wide.take(2)), null))
        assertEquals(listOf(51, 52), pack6(d(upright.take(1) + wide), null))
        assertEquals(listOf(51, 52), pack6(d(listOf(poster) + upright), "v"))
        assertEquals(listOf(52), pack6(d(listOf(poster) + wide.take(2)), "v"))
        assertTrue(pack6(d(listOf(photo("v", 1080, 1000)) + upright), "v").isEmpty())
        assertTrue(pack6(d(upright + wide.take(2)), null).isEmpty())
        for (gid in 51..52) for (count in 3..4) for (note in listOf(true, false)) for (sound in listOf(true, false)) {
            val plan = PostcardPacks.geometry(gid, count, note, sound, true)!!
            assertEquals(plan.branch, listOf(true) + List(count - 1) { false }, plan.tiles.map { videoTile(it.rect.w, it.rect.h) })
            // Nothing is ever drawn over the photos.
            assertTrue(plan.branch, plan.art!!.over.isEmpty())
        }
        assertEquals("signs-3-note-band-video", PostcardPacks.plans(51, d(listOf(poster) + upright.take(2), music = true), "v").single().branch)
        assertEquals("trail-3", PostcardPacks.plans(52, d(upright, note = null), null).single().branch)
        assertEquals(null, PostcardPacks.cardLayout("g52", "trail-9"))
    }

    // --------------------------------------------------------- producer e2e

    private val grid = CollageAnalysis.GRID_SIZE

    private fun field(value: Double) = DoubleArray(grid * grid) { value }

    private fun analysis(width: Int, height: Int) = CollageAnalysis(
        width = width, height = height, faces = emptyList(), objects = emptyList(), protectedRegions = emptyList(),
        importance = field(0.5), baselineField = field(0.5), objectField = field(0.0), saliency = field(0.5),
        edgeEnergy = field(0.4), structureField = field(0.5),
    )

    private val feasible = CollageCropMatrixSource { _, requests -> requests.associateWith { CropMatrixCell(true, null, 1.0) } }

    private class Measurer : CollageRenderer.TextMeasurer {
        override fun measure(request: CollageRenderer.TextMeasureRequest): CollageRenderer.TextMeasurement =
            CollageRenderer.TextMeasurement(
                width = minOf(request.maxWidth, request.text.length * request.size / 2),
                height = request.line,
                hasVisualOverflow = false,
            )
    }

    private fun track() = CapsuleTrackSnapshotV1.parse(
        trackId = "be30e36b-1111-4111-8111-000000000001",
        title = "Luce d’agosto", artistDisplay = "Porto Lento", version = null, durationMs = 253000L,
    )

    private data class Content(val photos: List<Pair<Int, Int>>, val music: Boolean, val poster: Boolean = false)

    private fun produceSealAndPrepare(content: Content, expected: Set<Int>, among: IntRange = 28..45) = runBlocking {
        val note = "Ещё один тоннель, и снова море."
        val ids = content.photos.indices.map { if (content.poster && it == 0) "v" else "p$it" }
        val photos = content.photos.mapIndexed { i, (w, h) -> AllFamilyPhoto(ids[i], w, h, false, analysis(w, h)) }
        val input = AllFamilyInput("pack", "mila", note, content.music, false, photos, if (content.poster) "v" else null)
        val outcome = AllFamilyCandidateProducer(feasible, cropPolicy = CropAdmissionPolicy.BALANCED, postcardPacks = true).produce(input)
        val result = outcome as AllFamilyOutcome.Candidates
        val packs = result.candidates.filter { it.grammarId in PostcardPacks.GRAMMAR_IDS }
        assertEquals("$content", expected, packs.map { it.grammarId }.filter { it in among }.toSet())
        // The frozen families keep their own cap of twelve.
        assertTrue(result.candidates.count { it.grammarId !in PostcardPacks.GRAMMAR_IDS } <= FrozenCandidatePolicy.MAX_TOTAL)
        val generator = GeneratorExpression.GeneratorInput(
            ownerId = "owner", epoch = 1L,
            photos = photos.mapIndexed { i, p -> GeneratorExpression.PhotoRef(p.contentId, i, p.widthPx, p.heightPx, ('a' + i).toString().repeat(64)) },
            note = note,
            music = if (content.music) GeneratorExpression.MusicRef("track", null) else null,
        )
        val measurer = Measurer()
        val fits = AllFamilyV4Adapter.MarkFits { mark, shown, tracking -> CollageRenderer.markFits(measurer, mark, shown, tracking) }
        var sealedCount = 0
        for (candidate in packs) {
            assertTrue(candidate.placements.all { it.crop.width > 0 && it.crop.height > 0 })
            if (content.poster) {
                val seat = candidate.placements.first { it.contentId == "v" }
                assertTrue("video square seat ${candidate.branchId}", videoTile(seat.width.toDouble(), seat.height.toDouble()))
            }
            for (style in AllFamilyV4Adapter.stylesForGrammar(candidate.grammarId)) {
                val sealed = AllFamilyV4Adapter.seal(candidate, generator, "mila", style, null, fits,
                    SongBand.Words("Luce d’agosto", "Porto Lento"), CollageRenderer.runWidth(measurer))
                assertTrue("${style.id} ${candidate.branchId}: $sealed", sealed is AllFamilyV4Adapter.Outcome.Sealed)
                val expression = (sealed as AllFamilyV4Adapter.Outcome.Sealed).expression
                assertEquals("g${candidate.grammarId}", expression.grammarId)
                if (content.music) {
                    // The packs keep the band they were drawn with; the 9 November caption rule is for g1–g27 only.
                    val designed = when (candidate.grammarId) { 29, 31 -> "caption"; 30 -> "card"; else -> "plate" }
                    assertEquals("${style.id} ${candidate.branchId}", designed, expression.musicRegion?.mode)
                }
                val scene = CollageRenderer.prepare(
                    expression, note, if (content.music) track() else null,
                    photos.associate { it.contentId to CollageRenderer.SourcePhoto(it.widthPx, it.heightPx) }, measurer,
                )
                assertTrue("${style.id} ${candidate.branchId}: $scene", scene is CollageRenderer.SceneResult.Ready)
                val ready = (scene as CollageRenderer.SceneResult.Ready).scene
                assertEquals(style.id, candidate.grammarId >= 46, ready.art != null)
                if (ready.art != null) {
                    // The drawing comes from the branch name alone: another name or a moved photo is refused.
                    fun refused(changed: GeneratorExpression.ResolvedExpression) = CollageRenderer.prepare(
                        changed, note, if (content.music) track() else null,
                        photos.associate { it.contentId to CollageRenderer.SourcePhoto(it.widthPx, it.heightPx) }, measurer,
                    ) is CollageRenderer.SceneResult.Rejected
                    assertTrue(style.id, refused(expression.copy(branchId = "unknown-3")))
                    val moved = expression.placements.mapIndexed { i, p -> if (i == 0) p.copy(width = p.width - 1) else p }
                    assertTrue(style.id, refused(expression.copy(placements = moved)))
                }
                sealedCount++
            }
        }
        sealedCount
    }

    @Test
    fun producerMountsSealsAndPreparesEveryPackStyle() {
        var sealed = 0
        // Pack 1 with note and song (g32 has no three-photo layout with both; two portrait/square photos bring g35),
        // then four photos with a note and no sound (g30 has no such four-photo layout).
        sealed += produceSealAndPrepare(Content(listOf(1000 to 1500, 1500 to 1000, 1000 to 1000), music = true), setOf(28, 29, 30, 31, 35, 43, 45))
        sealed += produceSealAndPrepare(Content(listOf(1000 to 1500, 1500 to 1000, 1000 to 1000, 1200 to 1000), music = false), setOf(28, 29, 31, 32, 36, 37, 43, 45))
        // Specialists.
        sealed += produceSealAndPrepare(Content(listOf(2000 to 1000, 2100 to 1000, 1800 to 1000), music = true), setOf(28, 29, 30, 31, 33, 43, 45))
        // g44 is eligible here but its 96 × 226 portrait cannot crop a panorama: the solver drops it (the site's matcher keeps it).
        sealed += produceSealAndPrepare(Content(listOf(1080 to 1080, 2000 to 1000, 2100 to 1000), music = false, poster = true), setOf(28, 29, 30, 31, 32, 34))
        sealed += produceSealAndPrepare(Content(listOf(1000 to 1400, 1000 to 1300, 1500 to 1000), music = true), setOf(28, 29, 30, 31, 35, 43, 45))
        sealed += produceSealAndPrepare(Content(listOf(1000 to 1500, 1500 to 1000, 1000 to 1400), music = false), setOf(28, 29, 30, 31, 32, 36, 37, 43, 45))
        // g34 is eligible here (one wide photo) but its wide lower strips cannot crop the portraits: the solver drops it.
        sealed += produceSealAndPrepare(Content(listOf(1080 to 1080, 1000 to 1500, 1500 to 1000, 1000 to 1400), music = false, poster = true), setOf(28, 29, 31, 32, 36, 44))
        assertTrue("every pack 1/2 style sealed and prepared at least once", sealed >= 24)
    }

    @Test
    fun producerMountsSealsAndPreparesEveryPack3Style() {
        var sealed = 0
        // g38 + g41: the video square, a portrait and a landscape, with sound.
        sealed += produceSealAndPrepare(Content(listOf(1080 to 1080, 1000 to 1400, 1200 to 1000), music = true, poster = true), setOf(28, 29, 30, 31, 38, 41, 44))
        // g39 silent and scored.
        // Slim verticals cannot fill g45's wide lower frame, so the solver drops it here (the site's matcher keeps it).
        sealed += produceSealAndPrepare(Content(listOf(400 to 1000, 500 to 1000, 300 to 1000), music = false), setOf(30, 39, 43))
        sealed += produceSealAndPrepare(Content(listOf(400 to 1000, 500 to 1000, 300 to 1000), music = true), setOf(30, 39, 43))
        // g40 still and with the video square.
        sealed += produceSealAndPrepare(Content(listOf(1500 to 1000, 1300 to 1000, 1000 to 1000), music = false), setOf(28, 29, 30, 31, 32, 37, 40, 43, 45))
        sealed += produceSealAndPrepare(Content(listOf(1080 to 1080, 1500 to 1000, 1300 to 1000), music = false, poster = true), setOf(28, 29, 30, 31, 32, 40, 44))
        // g42 of three, of four, and of four with the video square.
        sealed += produceSealAndPrepare(Content(listOf(500 to 1000, 700 to 1000, 800 to 1000), music = false), setOf(28, 29, 30, 31, 32, 42, 43, 45))
        sealed += produceSealAndPrepare(Content(listOf(500 to 1000, 700 to 1000, 800 to 1000, 1200 to 1000), music = false), setOf(28, 29, 31, 32, 36, 37, 42, 43, 45))
        sealed += produceSealAndPrepare(Content(listOf(1080 to 1080, 500 to 1000, 700 to 1000, 800 to 1000), music = false, poster = true), setOf(28, 29, 31, 32, 36, 42, 44))
        assertTrue("every pack 3 style sealed and prepared", sealed >= 12)
    }

    @Test
    fun producerMountsSealsAndPreparesEveryPack5Style() {
        // All upright: [feasible] ignores shapes, so any photo may land in the narrow frame of g49 and g50.
        val photos = listOf(1000 to 1500, 1000 to 1400, 1000 to 1480, 1000 to 1450)
        var sealed = 0
        for (music in listOf(true, false)) for (count in 3..4) {
            sealed += produceSealAndPrepare(Content(photos.take(count), music), setOf(46, 47, 48, 49, 50), 46..50)
            sealed += produceSealAndPrepare(Content(listOf(1080 to 1080) + photos.take(count - 1), music, poster = true), setOf(48, 49, 50), 46..50)
        }
        assertTrue("every pack 5 style sealed and prepared", sealed >= 4 * 12 + 4 * 7)
    }

    @Test
    fun producerMountsSealsAndPreparesEveryPack6Style() {
        val photos = listOf(1000 to 1500, 1000 to 1400, 1000 to 1480, 1000 to 1450)
        var sealed = 0
        for (music in listOf(true, false)) for (count in 3..4) {
            sealed += produceSealAndPrepare(Content(photos.take(count), music), setOf(51, 52), 51..52)
            sealed += produceSealAndPrepare(Content(listOf(1080 to 1080) + photos.take(count - 1), music, poster = true), setOf(51, 52), 51..52)
        }
        assertTrue("every pack 6 style sealed and prepared", sealed >= 8 * 10)
    }

    @Test
    fun pack7ActivatesForThreeOrFourMediaAndMatineeOnlyWhereEnoughPhotosLieDown() {
        val poster = photo("v", 1080, 1080)
        val upright = listOf(photo("a", 1000, 1400), photo("b", 1000, 1000), photo("c", 1000, 1300))
        val lying = listOf(photo("d", 1500, 1000), photo("e", 1600, 1000), photo("f", 1200, 1000))
        fun pack7(content: FrozenGrammarPlans.Input, video: String?) = PostcardPacks.eligible(content, video).filter { it >= 53 }.sorted()
        assertEquals(listOf(53, 54, 55, 56, 57, 59), pack7(d(upright), null))
        assertEquals(listOf(53, 54, 55, 56, 57, 58, 59), pack7(d(lying), null))
        assertEquals(listOf(53, 54, 55, 56, 57, 59), pack7(d(upright + lying[0]), null))
        // Four lying photos have none for a canal house.
        assertEquals(listOf(53, 55, 56, 57, 58, 59), pack7(d(lying + photo("g", 1300, 1000)), null))
        assertEquals(listOf(53, 54, 55, 56, 57, 58, 59), pack7(d(listOf(poster, upright[0], lying[0])), "v"))
        assertEquals(listOf(53, 54, 55, 56, 57, 59), pack7(d(listOf(poster) + upright), "v"))
        // A video that is not square, or five media, never.
        assertTrue(pack7(d(listOf(photo("v", 1080, 1000)) + upright.take(2)), "v").isEmpty())
        assertTrue(pack7(d(upright + photo("d", 1, 1) + photo("e", 1, 1)), null).isEmpty())
    }

    /** 7 layouts × 4 compositions × voice, song and silence × a note or none × every palette. */
    @Test
    fun pack7HoldsEveryCompositionWithRemanenceOnItAndNoPlaceOrDate() = runBlocking {
        // Lying, upright and mixed sets: the solver leaves out a layout that would cut a set's photos too hard.
        val sets = listOf(
            listOf(1500 to 1000, 1600 to 1000, 1000 to 1300, 1400 to 1000), listOf(1500 to 1000, 1600 to 1000, 1400 to 1000, 1000 to 1300),
            listOf(1000 to 1400, 1000 to 1000, 1000 to 1300, 1000 to 1500),
        )
        val compositions = listOf(3 to false, 2 to true, 4 to false, 3 to true)
        val measurer = Measurer()
        val fits = AllFamilyV4Adapter.MarkFits { mark, shown, tracking -> CollageRenderer.markFits(measurer, mark, shown, tracking) }
        var cards = 0
        for ((count, video) in compositions) for (sound in listOf("silent", "song", "voice")) for (note in listOf("Утро на море.", null)) {
            val offers = sets.map { set ->
                val sizes = (if (video) listOf(1080 to 1080) else emptyList()) + set.take(count)
                val photos = sizes.mapIndexed { i, (w, h) -> AllFamilyPhoto(if (video && i == 0) "v" else "p$i", w, h, false, analysis(w, h)) }
                photos to (AllFamilyCandidateProducer(feasible, cropPolicy = CropAdmissionPolicy.BALANCED, postcardPacks = true).produce(
                    AllFamilyInput("pack", "mila", note, sound != "silent", false, photos, if (video) "v" else null)) as AllFamilyOutcome.Candidates).candidates
            }
            for (gid in 53..59) {
                val at = "g$gid $count video=$video $sound note=${note != null}"
                val (photos, candidate) = requireNotNull(offers.firstNotNullOfOrNull { (photos, all) -> all.firstOrNull { it.grammarId == gid }?.let { photos to it } }) { at }
                val generator = GeneratorExpression.GeneratorInput(
                    ownerId = "owner", epoch = 1L,
                    photos = photos.mapIndexed { i, p -> GeneratorExpression.PhotoRef(p.contentId, i, p.widthPx, p.heightPx, ('a' + i).toString().repeat(64)) },
                    note = note, music = if (sound == "song") GeneratorExpression.MusicRef("track", null) else null,
                )
                assertEquals(at, photos.size, candidate.placements.size)
                if (video) candidate.placements.first { it.contentId == "v" }.let { assertTrue(at, videoTile(it.width.toDouble(), it.height.toDouble())) }
                for (style in AllFamilyV4Adapter.stylesForGrammar(gid)) {
                    val sealed = AllFamilyV4Adapter.seal(candidate, generator, "mila", style, null, fits,
                        if (sound == "song") SongBand.Words("Luce d’agosto", "Porto Lento") else null, CollageRenderer.runWidth(measurer), voice = sound == "voice")
                    assertTrue("$at ${style.id}: $sealed", sealed is AllFamilyV4Adapter.Outcome.Sealed)
                    val expression = (sealed as AllFamilyV4Adapter.Outcome.Sealed).expression
                    val result = CollageRenderer.prepare(expression, note, if (sound == "song") track() else null,
                        photos.associate { it.contentId to CollageRenderer.SourcePhoto(it.widthPx, it.heightPx) }, measurer,
                        voice = if (sound == "voice") SongBand.VoiceWords(IntArray(48) { 90 }, 12_000) else null)
                    assertTrue("$at ${style.id}: $result", result is CollageRenderer.SceneResult.Ready)
                    val scene = (result as CollageRenderer.SceneResult.Ready).scene
                    // Every word on the front: the wordmark, the sender, the sender's note and the sound's own line.
                    assertEquals(at, listOf("REMANENCE", "FROM MILA"), scene.provenance.map { it.text.uppercase() })
                    assertEquals(at, note, scene.note?.text)
                    assertEquals(at, sound != "silent", scene.music != null)
                    cards++
                }
            }
        }
        assertEquals(4 * 3 * 2 * 50, cards)
    }

    @Test
    fun producerWithoutPacksKeepsTheFrozenFamilies() = runBlocking {
        val photos = listOf(1000 to 1500, 1500 to 1000, 1000 to 1000).mapIndexed { i, (w, h) -> AllFamilyPhoto("p$i", w, h, false, analysis(w, h)) }
        val input = AllFamilyInput("pack", "mila", "note", true, false, photos)
        val off = AllFamilyCandidateProducer(feasible).produce(input) as AllFamilyOutcome.Candidates
        val on = AllFamilyCandidateProducer(feasible, postcardPacks = true).produce(input) as AllFamilyOutcome.Candidates
        assertTrue(off.attempted.none { it in PostcardPacks.GRAMMAR_IDS })
        assertEquals(
            off.candidates.map { it.grammarId to it.branchId },
            on.candidates.filter { it.grammarId !in PostcardPacks.GRAMMAR_IDS }.map { it.grammarId to it.branchId },
        )
    }
}
