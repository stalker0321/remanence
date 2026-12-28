package dev.hryshyn.remanence.opened

import android.app.Application
import android.app.NotificationManager
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.NetworkType
import androidx.work.testing.WorkManagerTestInitHelper
import androidx.work.WorkInfo
import androidx.work.WorkManager
import dev.hryshyn.remanence.MainActivity
import dev.hryshyn.remanence.core.data.network.HistoryFailure
import dev.hryshyn.remanence.core.data.network.HistoryResult
import dev.hryshyn.remanence.core.data.network.OpenedEvent
import dev.hryshyn.remanence.core.data.network.OpenedEventsPort
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.session.SessionBoundary
import dev.hryshyn.remanence.sync.AccountWorkCancellation
import dev.hryshyn.remanence.sync.AccountWorkIdentity
import java.time.Instant
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], application = Application::class)
class OpenedPostcardsTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val manager = context.getSystemService(NotificationManager::class.java)
    private val boundary = SessionBoundary()
    private var answer: () -> HistoryResult<List<OpenedEvent>> = { HistoryResult.Loaded(emptyList()) }
    private val feed = object : OpenedEventsPort {
        override suspend fun opened(owner: UserId, since: Instant?) = answer()
    }

    /** A new instance each time: what is remembered must come from the disk store. */
    private fun postcards() = OpenedPostcards(feed, OpenedSeenStore(context), boundary)
    private fun event(n: Int, handle: String? = "friend_$n") =
        OpenedEvent("20000000-0000-4000-8000-00000000000$n", handle, "2026-12-0${n}T10:00:00Z")
    private fun serve(vararg events: OpenedEvent) { answer = { HistoryResult.Loaded(events.toList()) } }

    @Test fun theFirstLookIsSilentThenEachOpeningIsToldOnce() = runTest {
        serve(event(2), event(1))
        assertTrue(postcards().takeNew(A).isEmpty())
        serve(event(3), event(2), event(1))
        assertEquals(listOf(event(3)), postcards().takeNew(A))
        assertTrue(postcards().takeNew(A).isEmpty())
    }

    @Test fun anEmptyFirstLookIsABaselineToo() = runTest {
        assertTrue(postcards().takeNew(A).isEmpty())
        serve(event(1))
        assertEquals(listOf(event(1)), postcards().takeNew(A))
    }

    @Test fun anotherAccountAndANewSignInStartFromTheirOwnBaseline() = runTest {
        serve(event(1)); postcards().takeNew(A)
        serve(event(3), event(2))
        assertTrue(postcards().takeNew(B).isEmpty())
        assertTrue("A was replaced, not mixed with B", postcards().takeNew(A).isEmpty())
        postcards().forget()
        serve(event(4), event(3))
        assertTrue(postcards().takeNew(A).isEmpty())
    }

    @Test fun failuresSayNothingAndMarkNothing() = runTest {
        postcards().takeNew(A)
        for (reason in HistoryFailure.entries) {
            answer = { HistoryResult.Failed(reason) }
            assertTrue(postcards().takeNew(A).isEmpty())
        }
        answer = { error("broken") }
        assertTrue(postcards().takeNew(A).isEmpty())
        serve(event(1))
        assertEquals(listOf(event(1)), postcards().takeNew(A))
    }

    @Test fun anAnswerThatOutlivedItsSessionIsDropped() = runTest {
        postcards().takeNew(A)
        answer = { boundary.invalidate(); HistoryResult.Loaded(listOf(event(1))) }
        assertTrue(postcards().takeNew(A).isEmpty())
        serve(event(1))
        assertEquals("it was not marked as told", listOf(event(1)), postcards().takeNew(A))
    }

    @Test fun theTextNamesOnePersonOrCounts() {
        val r = context.resources
        assertEquals("@friend_1 opened your postcard", openedText(r, listOf(event(1))))
        assertEquals("your postcard was opened", openedText(r, listOf(event(1, handle = null))))
        assertEquals("your postcards were opened: 2", openedText(r, listOf(event(1), event(2))))
    }

    @Test @Config(sdk = [35], application = Application::class, qualifiers = "ru")
    fun theRussianTextGuessesNoGender() {
        assertEquals("вашу открытку открыли: @friend_1", openedText(context.resources, listOf(event(1))))
        assertEquals("ваши открытки открыли: 2", openedText(context.resources, listOf(event(1), event(2))))
    }

    @Test fun oneQuietNotificationCoversAllNewOpeningsAndOpensTheApp() = runTest {
        shadowOf(manager).setNotificationsEnabled(true)
        notifyNewlyOpened(context, postcards(), A) { false }
        assertEquals(0, shadowOf(manager).size())
        serve(event(2), event(1))
        notifyNewlyOpened(context, postcards(), A) { false }
        notifyNewlyOpened(context, postcards(), A) { false }
        val shown = shadowOf(manager).allNotifications.single()
        assertEquals("your postcards were opened: 2", shown.extras.getString("android.title"))
        assertTrue("no reply or any other button", shown.actions.isNullOrEmpty())
        assertEquals(NotificationManager.IMPORTANCE_LOW, manager.getNotificationChannel(shown.channelId).importance)
        assertEquals(MainActivity::class.java.name, shadowOf(shown.contentIntent).savedIntent.component?.className)
        assertTrue("told already, Home stays quiet", postcards().takeNew(A).isEmpty())
        OpenedNotification.cancel(context)
        assertEquals(0, shadowOf(manager).size())
    }

    @Test fun withNotificationsOffOrTheAppOpenHomeStillTells() = runTest {
        shadowOf(manager).setNotificationsEnabled(true)
        postcards().takeNew(A)
        serve(event(1))
        notifyNewlyOpened(context, postcards(), A) { true }
        shadowOf(manager).setNotificationsEnabled(false)
        notifyNewlyOpened(context, postcards(), A) { false }
        assertEquals(0, shadowOf(manager).size())
        assertEquals(listOf(event(1)), postcards().takeNew(A))
    }

    @Test fun theBackgroundLookIsOnePeriodicWorkThatEndsWithTheAccount() {
        WorkManagerTestInitHelper.initializeTestWorkManager(context)
        val work = WorkManager.getInstance(context)
        val a = AccountWorkIdentity.openedPostcards(UserId.parseRest(A)).uniqueName
        val b = AccountWorkIdentity.openedPostcards(UserId.parseRest(B)).uniqueName
        repeat(2) { OpenedPostcardsWorker.schedule(context, A) }
        OpenedPostcardsWorker.schedule(context, B)
        OpenedPostcardsWorker.schedule(context, "not an account")
        val planned = work.getWorkInfosForUniqueWork(a).get().single()
        assertEquals(WorkInfo.State.ENQUEUED, planned.state)
        assertEquals(NetworkType.CONNECTED, planned.constraints.requiredNetworkType)
        assertEquals(3 * 60 * 60 * 1000L, planned.periodicityInfo?.repeatIntervalMillis)
        runBlocking { AccountWorkCancellation(work).cancelForAccount(UserId.parseRest(A)) }
        assertTrue(work.getWorkInfosForUniqueWork(a).get().all { it.state == WorkInfo.State.CANCELLED })
        assertEquals(WorkInfo.State.ENQUEUED, work.getWorkInfosForUniqueWork(b).get().single().state)
    }

    private companion object {
        const val A = "10000000-0000-4000-8000-000000000001"
        const val B = "10000000-0000-4000-8000-000000000002"
    }
}
