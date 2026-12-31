package app.keepside

import android.graphics.Bitmap
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.platform.app.InstrumentationRegistry
import app.keepside.core.Field
import app.keepside.core.Page
import app.keepside.core.State
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.AssumptionViolatedException
import org.junit.Rule
import org.junit.Test

/** Whole runs in the real app on an emulator, touched the way a person would. Each step can leave a picture of the screen. */
@OptIn(ExperimentalTestApi::class)
class RunTest {
    @get:Rule val app = createAndroidComposeRule<MainActivity>()
    private val phone = InstrumentationRegistry.getInstrumentation()
    private val password = InstrumentationRegistry.getArguments().getString("password")

    /** Runs one story. When it stops, the picture and the words of the last screen say where. */
    private fun story(name: String, run: () -> Unit) = try {
        until { has("lang") || has("tab.HOME") }; if (has("tab.HOME")) { tap("account"); tap("out") } // so is a sign-in, when a story stopped halfway
        see("lang"); if (app.onAllNodes(hasText("English")).fetchSemanticsNodes().isNotEmpty()) tap("lang") // the language of the last story is kept
        run()
    } catch (e: AssumptionViolatedException) { throw e } catch (e: Throwable) {
        runCatching { shot("stopped-$name") }
        val words = runCatching { app.onAllNodes(hasText("", substring = true)).fetchSemanticsNodes().mapNotNull { it.config.getOrNull(SemanticsProperties.Text)?.joinToString(" ") { t -> t.text } } }.getOrDefault(emptyList())
        throw AssertionError("$name stopped at: ${words.joinToString(" | ")}", e)
    }
    private fun state(): State = app.activity.home.desk.state.value
    private fun until(ok: () -> Boolean) = app.waitUntil(30_000) { ok() }
    private fun calm() { until { !state().busy && !state().reading }; app.waitForIdle() }
    private fun has(tag: String) = app.onAllNodesWithTag(tag).fetchSemanticsNodes().isNotEmpty()
    private fun see(tag: String) = app.waitUntilAtLeastOneExists(hasTestTag(tag), 30_000)
    /** Taps a thing that has come to rest, as a person does. The first screen settles under the bars of the phone and the keyboard slides in after typing, and a tap in that moment can be lost. */
    private fun SemanticsNodeInteraction.tap() {
        runCatching { performScrollTo() }; var was: Any? = null
        app.waitUntil(30_000) { val now = runCatching { fetchSemanticsNode().boundsInWindow }.getOrNull(); val rests = now != null && now == was; was = now; if (!rests) Thread.sleep(150); rests }
        performClick()
    }
    private fun tap(tag: String) { app.waitUntilAtLeastOneExists(hasTestTag(tag) and isEnabled(), 30_000); app.onAllNodesWithTag(tag).onFirst().tap() }
    /** The first press after a cold start can still land while the page moves. A person presses again when nothing happens, and so does this. A phone that has just started can also stop the first screen, which then takes the press and does not show it. So after two presses the screen is opened afresh, once. */
    private fun tapUntil(tag: String, next: String) {
        for (i in 1..5) {
            if (has(next)) break
            if (i == 3) { println("Two presses on $tag did nothing, so the screen is opened afresh"); app.activityRule.scenario.recreate(); until { has(tag) || has(next) }; if (has(next)) break }
            tap(tag); val end = System.currentTimeMillis() + 5_000; while (!has(next) && System.currentTimeMillis() < end) Thread.sleep(150)
        }
        see(next)
    }
    private fun type(tag: String, text: String) { see(tag); app.onNodeWithTag(tag).performTextInput(text) }
    private fun home() { while (!has("tab.HOME")) { tap(if (has("done")) "done" else "back"); app.waitForIdle() }; tap("tab.HOME") }
    private fun shot(name: String) {
        app.waitForIdle(); phone.waitForIdleSync(); Thread.sleep(500)
        val dir = File(phone.targetContext.getExternalFilesDir(null), "shots").apply { mkdirs() }
        phone.uiAutomation.takeScreenshot().run { File(dir, "$name.png").outputStream().use { compress(Bitmap.CompressFormat.PNG, 100, it) } }
    }
    /** Looks at the open line as a careful person would, up to the figures. Nothing may be in the ledger before the last button. */
    private fun toFigures(shots: String? = null, amount: String = "100.00", currency: String = "USD") {
        val before = state().overview!!.setAside
        repeat(12) {
            calm(); val l = state().line!!; if (l.confirmed != null) { see("lock"); assertEquals("Nothing is saved before a person locks it", before, state().overview!!.setAside); if (shots != null) shot("$shots-figures"); return }
            if (shots != null) shot("$shots-${l.asking ?: "check"}")
            when (l.asking) {
                null -> tap("right"); Field.DIRECTION -> tap("direction.yes"); Field.CURRENCY -> tap("currency.$currency"); Field.AMOUNT -> { type("amount", amount); tap("next") }
                Field.DATE -> { tap("day.${state().overview!!.today}"); tap("next") }; Field.DESCRIPTION -> { type("description", "Typed in a test"); tap("next") }
                Field.RATE -> { type("rate", "0.87"); type("source", "Test bank"); tap("next") }; Field.REASON -> { type("reason", "The bank used it"); tap("next") }
            }
            until { val now = state().line; now == null || now.asking != l.asking || (now.confirmed != null) != (l.confirmed != null) || now.problem !== l.problem }
        }
        throw AssertionError("The line never got to its figures: ${state().line?.asking} ${state().line?.problem?.code}")
    }
    private fun lock() { val key = state().line!!.key; tap("lock"); until { state().line?.key != key || state().line?.problem != null }; calm(); assertEquals(null, state().line?.problem?.code) }

    @Test fun sampleRun() = story("sampleRun") {
        if (has("sample")) tap("sample"); see("sample.GB"); shot("01-start"); tapUntil("sample.GB", "aside"); shot("02-home"); tap("made"); shot("03-made"); tap("help"); see("question"); shot("03-help"); tap("back"); tap("back"); tap("tab.LEDGER"); shot("04-ledger"); tap("tab.DATES"); shot("05-dates"); tap("tab.HOME")
        val locked = state().overview!!.setAside.entries; tap("add"); until { state().line != null }; calm(); assertEquals("The reader saves nothing", locked, state().overview!!.setAside.entries)
        val lines = state().statement!!.reading!!.lines.size; for (i in 1..lines) { toFigures(if (i == 1) "06" else null); lock() }
        see("done"); shot("07-saved"); assertEquals(Page.Saved(lines), state().page); assertEquals(locked + lines, state().overview!!.setAside.entries); tap("done")
        tap("ways"); toFigures(); tap("back"); home(); assertEquals("A figure that nobody locked is not kept", locked + lines, state().overview!!.setAside.entries)
        tap("account"); tap("account.other"); until { state().loaded && state().me?.role?.name == "viewer" }; tap("tab.LEDGER"); app.waitForIdle(); app.onAllNodesWithTag("entry").onFirst().tap(); see("check"); shot("08-accountant"); assertTrue(!has("correct"))
    }
    @Test fun arabicRunsFromTheRight() = story("arabicRunsFromTheRight") {
        if (has("sample")) tap("sample"); see("lang"); tap("lang"); see("sample.EG"); app.waitForIdle(); shot("20-ar-start"); tap("sample.EG"); see("aside"); shot("21-ar-home"); tap("add"); until { state().line != null }; calm(); toFigures("22-ar"); lock(); home(); tap("tab.LEDGER"); shot("23-ar-ledger")
    }
    @Test fun signingOutLeavesNoSharedFile() = story("signingOutLeavesNoSharedFile") {
        if (has("sample")) tap("sample"); tap("sample.GB"); see("aside"); val shared = app.activity.home.handed("keepside-ledger.csv").apply { writeText("a ledger") }
        tap("account"); tap("out"); see("lang"); until { !shared.exists() }
    }
    /** A run against the real API and its database, which the workflow starts beside the emulator. */
    @Test fun realServer() = story("realServer") {
        assumeTrue("No server", !password.isNullOrEmpty() && BuildConfig.SERVER.isNotEmpty())
        see("door.in"); shot("30-real-start"); tapUntil("door.in", "email"); type("email", "robin@example.test"); type("password", password!!); shot("31-real-sign-in"); tap("enter"); see("aside"); until { state().loaded }; shot("32-real-home")
        val locked = state().overview!!.setAside.entries; tap("waiting"); until { state().line != null }; calm(); toFigures("33-real"); lock(); until { state().overview!!.setAside.entries == locked + 1 }; home()
        // A page of its own, sent from this phone and read by the server. It has to be new to the server each time.
        val sum = "${1000 + System.currentTimeMillis() / 1000 % 8000}.40"; val page = "SYNTHETIC SAMPLE,,,,\nDate,Description,Type,Amount,Currency\n${state().overview!!.today},Invoice ${System.nanoTime()} from Test Client,Received,$sum,GBP\n"
        app.activity.runOnUiThread { app.activity.home.work { add(page.encodeToByteArray()) } }; until { state().line?.amount == sum }; calm(); assertEquals(locked + 1, state().overview!!.setAside.entries); assertTrue(state().kept.isEmpty())
        toFigures(); lock(); see("done"); shot("34-real-saved"); tap("done"); assertEquals(locked + 2, state().overview!!.setAside.entries)
        // What it was for is put right. The entry of a moment ago is the first one, and the text goes beside what is there.
        fun ledger() { tapUntil("tab.LEDGER", "entry"); calm() }
        ledger(); val first = state().entries.first(); assertEquals(sum, first.amount.amount); tapUntil("entry", "correct"); tapUntil("correct", "edit.DESCRIPTION"); shot("35-real-correct"); tapUntil("edit.DESCRIPTION", "description"); type("description", "Put right "); tap("next"); tapUntil("edited", "lock"); tap("lock")
        until { state().entries.any { it.correctsEntryId == first.entryId } || state().line?.problem != null }; calm(); val right = state().entries.first { it.correctsEntryId == first.entryId }; assertTrue(right.description, "Put right" in right.description); assertEquals(first.amount, right.amount); home()
        // The same amount on the same day, by hand: the server asks, and the person says that it is another payment.
        tapUntil("ways", "add.hand"); tap("add.hand"); until { state().line != null }; toFigures(amount = sum, currency = "GBP"); tapUntil("lock", "same.no"); shot("36-real-same"); assertEquals(right.entryId, state().line!!.alike.first().entryId); tap("same.no"); see("done"); assertEquals(locked + 3, state().overview!!.setAside.entries); tap("done")
        // It should not have been there, so it is removed. It stays in the list and no longer counts.
        ledger(); val typed = state().entries.first { !it.replaced && it.amount == first.amount && it.entryId != right.entryId }; app.activity.runOnUiThread { app.activity.home.work { open(Page.One(typed.entryId)) } }; tapUntil("remove", "reason"); type("reason", "Typed in a test"); tap("remove.go")
        until { state().entries.any { it.entryId == typed.entryId && it.voided != null } }; calm(); shot("37-real-removed"); assertTrue(!has("remove")); assertEquals(locked + 2, state().overview!!.setAside.entries); home()
        tap("account"); tap("out"); see("door.in"); assertEquals(null, state().me)
    }
}
