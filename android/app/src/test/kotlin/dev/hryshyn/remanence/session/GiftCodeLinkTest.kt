package dev.hryshyn.remanence.session

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class GiftCodeLinkTest {
    @Test fun shortAddressOpensTheCodeStep() {
        for (link in listOf("https://remanence.to/c", "https://remanence.to/c/", "https://REMANENCE.to/c?from=mail"))
            assertEquals(link, "", GiftCodeLink.parse(link))
    }

    @Test fun codeInTheAddressIsTidiedForTheField() {
        for (link in listOf("https://remanence.to/c/X4T-P9R-K12", "https://remanence.to/c/x4tp9rk12/", "https://remanence.to/c/x4t%20p9r%20k12"))
            assertEquals(link, "X4TP9RK12", GiftCodeLink.parse(link))
    }

    @Test fun unreadableCodeStillOpensAnEmptyStep() {
        for (link in listOf("https://remanence.to/c/hello", "https://remanence.to/c/X4T-P9R-K12/more", "https://remanence.to/c/%D0%B0"))
            assertEquals(link, "", GiftCodeLink.parse(link))
    }

    @Test fun otherLinksAreNotOurs() {
        for (link in listOf(null, "", "not a link %", "http://remanence.to/c", "https://remanence.to/", "https://remanence.to/cat",
            "https://remanence.to/@c", "https://evil.example/c/X4T-P9R-K12", "https://remanence.to.evil.example/c"))
            assertNull(link, GiftCodeLink.parse(link))
    }
}
