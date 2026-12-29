package dev.hryshyn.remanence.ui.collage

/**
 * Which layouts the sender sees first, and in what company. The site's
 * `stylePicker.ts` is the same code with the same table and constants, and both
 * read `protocol/fixtures/style-picker-v1.json`.
 *
 * The chooser shows five layouts at a time. Every five come from five different
 * families, so no two look alike; the next five are always ones not seen yet.
 * The first five hold at most one country layout, and only when the sender
 * named a city there: it stands where its score puts it, never lower than third.
 */
internal object StylePicker {
    /** Layouts on screen at once. */
    const val SIZE = 5

    /** A sheet lying down, for the wide layouts. */
    const val LANDSCAPE_ASPECT = 1.2

    /** What the photos and the draft say about the layouts. */
    data class Signals(
        /** Photos and the video square together. */
        val media: Int,
        /** How many of them lie (width over height at least 1.2). */
        val landscape: Int = 0,
        val mood: PhotoMood? = null,
        /** Photos with a prominent face, and photos of a thing or a table; 0 without analysis. */
        val faces: Int = 0,
        val things: Int = 0,
        /** The country layout of the sender's city, or null. */
        val country: String? = null,
    )

    /** A layout as the picker weighs it. */
    data class Entry(
        val grammar: String,
        /** How well its best palette suits the photos, 0…1; 0.5 when unknown. */
        val fit: Double,
        /** The draft's own seeded place, 0…1. */
        val chance: Double,
    )

    private val FAMILIES = mapOf(
        "country" to listOf(53, 54, 55, 56, 57),
        "cinema" to listOf(58, 33, 39, 12),
        "quiet" to listOf(59, 29, 45),
        "folded" to listOf(46, 47),
        "slides" to listOf(49, 25, 28, 42),
        "word" to listOf(48, 31, 5, 35),
        "night" to listOf(51, 52),
        "stage" to listOf(34, 38, 41, 44),
        "journal" to listOf(21, 30, 32, 36),
        "mass" to listOf(17, 27, 43, 11),
        "mount" to listOf(18, 40, 50),
        "music" to listOf(6, 20, 24),
        "windows" to listOf(22, 23, 26, 37),
    )

    private val FAMILY_OF = FAMILIES.flatMap { (family, ids) -> ids.map { "g$it" to family } }.toMap()

    /** Layouts of one family look alike at a thumbnail's size; an unknown one is a family of its own. */
    fun family(grammar: String): String = FAMILY_OF[grammar] ?: grammar

    fun isCountry(grammar: String): Boolean = FAMILY_OF[grammar] == "country"

    /** The layouts the owner likes best among the older ones. */
    private val LIKED = setOf("g49", "g48", "g43", "g17", "g37", "g47", "g46", "g28", "g21", "g45", "g52", "g5", "g50")

    /** Crowded with four photos: never among the first five there. */
    private val CROWDED = setOf("g6", "g51")

    /** Frames narrow enough to be hard on a face. */
    private val NARROW = setOf("g39", "g42", "g33", "g12")

    private val COUNTRY_BY_NATION = mapOf(
        "PORTUGAL" to "g53",
        "NEDERLAND" to "g54", "BELGIË" to "g54", "BELGIQUE" to "g54",
        "ČESKO" to "g55", "ÖSTERREICH" to "g55", "MAGYARORSZÁG" to "g55", "SLOVENSKO" to "g55",
        "NIPPON" to "g56",
        "ITALIA" to "g57",
    )

    /** The country layout for a stamp city's nation, as the stamp index writes it. */
    fun countryGrammar(nation: String?): String? = nation?.let(COUNTRY_BY_NATION::get)

    /** Lower comes first. */
    fun score(entry: Entry, signals: Signals): Double {
        val grammar = entry.grammar
        val mood = signals.mood
        val lying = if (signals.media > 0) signals.landscape.toDouble() / signals.media else 0.0
        var score = 0.45 * (1 - entry.fit) + 0.35 * entry.chance
        if (grammar in LIKED) score -= 0.12
        if (isCountry(grammar)) score += if (grammar == signals.country) -0.12 else 0.3
        if (grammar == "g58") score += if (lying >= 0.5) -0.25 else 0.1
        if ((grammar == "g12" || grammar == "g33") && lying >= 0.75) score -= 0.08
        if (grammar == "g59") score -= 0.06
        if (mood != null) {
            val night = StyleMood.nightness(mood)
            if (grammar == "g51" || grammar == "g52") score += if (night >= 0.5) -0.25 else 0.08
            if (grammar == "g59" || grammar == "g29") score += if (night >= 0.5) 0.12 else -0.06 * (1 - mood.vividness)
            if (StyleMood.goldenHour(mood) && (grammar == "g58" || grammar == "g43" || grammar == "g46")) score -= 0.05
        }
        if (signals.faces > 0) {
            if (grammar == "g22" || grammar == "g27") score -= 0.06
            if (grammar in NARROW) score += 0.1
        }
        if (signals.things > 0 && (grammar == "g59" || grammar == "g49" || grammar == "g21")) score -= 0.05
        return score
    }

    /** Every layout, in the order the chooser deals them out five by five. */
    fun order(entries: List<Entry>, signals: Signals): List<String> {
        val scores = entries.associate { it.grammar to score(it, signals) }
        var left = entries.map { it.grammar }.sortedWith(compareBy({ scores.getValue(it) }, { it.drop(1).toInt() }))
        val out = ArrayList<String>()
        while (left.isNotEmpty()) {
            val first = out.isEmpty()
            fun held(grammar: String): Boolean = first &&
                (signals.media >= 4 && grammar in CROWDED || isCountry(grammar) && grammar != signals.country)
            val batch = ArrayList<String>()
            val families = HashSet<String>()
            for (grammar in left) {
                if (batch.size == SIZE) break
                if (!held(grammar) && families.add(family(grammar))) batch += grammar
            }
            if (first && signals.country != null && signals.country in left) {
                val at = batch.indexOf(signals.country)
                if (at < 0 && batch.size == SIZE) batch.removeAt(batch.lastIndex)
                if (at > 2) batch.removeAt(at)
                if (at < 0 || at > 2) batch.add(minOf(2, batch.size), signals.country)
            }
            // Too few families are left: the best of the rest, a repeated family before a held layout.
            for (pass in listOf(false, true)) for (grammar in left) {
                if (batch.size < SIZE && grammar !in batch && (pass || !held(grammar))) batch += grammar
            }
            out += batch
            left = left.filter { it !in batch }
        }
        return out
    }

    /** The five layouts of one page; pages go round, so «more» never runs dry. */
    fun <T> page(items: List<T>, page: Int): List<T> {
        val pages = pages(items.size)
        if (pages == 0) return emptyList()
        val at = page.mod(pages)
        return items.subList(at * SIZE, minOf(items.size, (at + 1) * SIZE))
    }

    fun pages(count: Int): Int = (count + SIZE - 1) / SIZE
}
