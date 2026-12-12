package dev.hryshyn.remanence.ui.create

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FrontRecipientLabelTest {
    @Test fun handleWinsOverFrozenDestination() =
        assertEquals("@anna", frontRecipientLabel("@anna", "+31612345678"))

    @Test fun phoneRouteShowsTheNumber() =
        assertEquals("+31612345678", frontRecipientLabel(null, "+31612345678"))

    @Test fun nothingKnownShowsNoLine() = assertNull(frontRecipientLabel(null, " "))
}
