package app.keepside.core

import java.io.IOException
import java.net.ConnectException
import java.nio.file.Files
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

private fun answers(country: String): JsonObject = json.parseToJsonElement(Desk::class.java.classLoader.getResource("sample-$country.json")!!.readText()).jsonObject
private val gb = answers("GB")
private val now = Instant.parse("2026-12-23T12:00:00Z")
private val whole = Proposed("2026-12-10", "Oxbow Lane Ltd", "in", "100.00", "GBP")
private fun no(status: Int, code: String, more: String = "") = Answer(status, """{"error":{"code":"$code"}$more}""")

/** A server that answers from what the real one answered once, and writes down what it was asked. */
private class Fake(var lines: List<Proposed> = listOf(whole), var viewer: Boolean = false) : Server {
    val asked = mutableListOf<Ask>(); val read = mutableSetOf<String>(); val done = mutableMapOf<Int, Proposed>(); var next: MutableMap<String, ArrayDeque<() -> Answer>> = mutableMapOf(); var expires = "2027-01-22T12:00:00.000Z"
    fun reply(path: String, vararg a: () -> Answer) { next[path] = ArrayDeque(a.toList()) }
    override suspend fun send(ask: Ask): Answer {
        asked += ask; val p = ask.path.removePrefix("/v1/"); next.entries.find { p.startsWith(it.key) }?.value?.removeFirstOrNull()?.let { return it() }
        val reading = """{"extractionId":"x1","provider":"offline-mock","mode":"mock","lines":${lines.mapIndexed { i, l -> json.encodeToString(Proposed.serializer(), l.copy(entryId = if (i in done) "e$i" else null)) }}}"""
        return when {
            p == "sessions" && ask.method == "POST" || p == "sessions/renew" -> Answer(201, """{"token":"t${asked.size}","expiresAt":"$expires"}"""); p == "me" -> Answer(200, gb.getValue(if (viewer) "accountant" else "me").toString())
            p == "overview" -> Answer(200, gb.getValue("overview").toString()); p == "deadlines" -> Answer(200, gb.getValue("deadlines").toString()); p == "entries" && ask.method == "GET" -> Answer(200, gb.getValue("entries").toString())
            p == "documents" && ask.method == "POST" -> Answer(201, """{"documentId":"d1"}"""); p.startsWith("documents?") || p == "documents" -> Answer(200, """{"documents":[],"next":null}""")
            p == "documents/d1/extract" -> { read += "d1"; Answer(201, "{}") }
            p == "documents/d1" -> Answer(200, """{"documentId":"d1","fileName":"page.jpg","mediaType":"image/jpeg","uploadedAt":"2026-12-23T12:00:00Z","deleteAfter":"2027-12-23","reading":${if ("d1" in read) reading else "null"}}""")
            p == "preview" -> Answer(200, gb.getValue("preview").toString()); p.endsWith("/lock") -> { done[p.split("/")[3].toInt()] = whole; Answer(201, gb.getValue("locked").toString()) }; p == "entries" -> Answer(201, gb.getValue("locked").toString())
            else -> Answer(204, "")
        }
    }
    fun saves() = asked.filter { it.method == "POST" && (it.path.endsWith("/lock") || it.path == "/v1/entries" || it.path.endsWith("/correct")) }
}
private fun desk(f: Fake, shelf: Shelf? = MemoryShelf(), lang: Lang = Lang.en, clock: () -> Instant = { now }) = Desk(Services(f, { f }, shelf = { shelf }, now = clock), lang).also { runBlocking { it.signIn("robin@example.test", "long enough password"); assertEquals(Phase.READY, it.state.value.phase, it.state.value.error) } }
private val photo = byteArrayOf(-1, -40, -1, 0, 1)

/** Nothing gets into the ledger by itself. */
class NobodySavesButAPersonTest {
    @Test fun `a page that was read has saved nothing, whatever the app does next`() = runBlocking {
        val f = Fake(listOf(whole, whole.copy(amount = null))); val d = desk(f); d.add(photo)
        assertTrue("d1" in f.read); assertNotNull(d.state.value.line); d.refresh(); d.reconnected(); d.send(true); d.edit(); d.back(); d.open(Page.Paper("d1")); d.back(); d.show(Tab.LEDGER); d.setLang(Lang.ar)
        assertEquals(emptyList(), f.saves().map { it.path })
    }
    @Test fun `confirming only asks what would happen, and locking before it does nothing`() = runBlocking {
        val f = Fake(); val d = desk(f); d.add(photo); d.lock(); assertTrue(f.saves().isEmpty())
        d.confirm(); assertNotNull(d.state.value.line!!.confirmed); assertTrue(f.saves().isEmpty()); assertEquals(1, f.asked.count { it.path == "/v1/preview" })
        d.lock(); assertEquals(listOf("/v1/extractions/x1/lines/0/lock"), f.saves().map { it.path })
    }
    @Test fun `what is saved is exactly what the person confirmed`() = runBlocking {
        val f = Fake(); val d = desk(f); d.add(photo); d.line { copy(amount = "١٢٠٫٥٠") }; d.confirm(); d.lock()
        val seen = f.asked.first { it.path == "/v1/preview" }.body; assertEquals(seen, f.saves().single().body); assertEquals("120.50", seen!!.jsonObject.getValue("amount").jsonPrimitive.content)
    }
    @Test fun `a change after confirming means confirming again`() = runBlocking {
        val f = Fake(); val d = desk(f); d.add(photo); d.confirm(); d.line { copy(amount = "999.00") }; assertNull(d.state.value.line!!.confirmed); d.lock(); assertTrue(f.saves().isEmpty())
        d.confirm(); d.edit(); d.lock(); assertTrue(f.saves().isEmpty())
    }
    @Test fun `a blank stays a question for the person, and is never filled in`() {
        for ((p, asks) in listOf(whole.copy(amount = null) to Field.AMOUNT, whole.copy(date = null) to Field.DATE, whole.copy(date = "2026-02-30") to Field.DATE, whole.copy(currency = null) to Field.CURRENCY, whole.copy(direction = null) to Field.DIRECTION, whole to null)) assertEquals(asks, Line.of(p, "x", 0, 1, "GBP").asking)
        val body = Line.of(whole.copy(amount = null, date = null), "x", 0, 1, "GBP").input().body(); assertEquals(JsonNull, body["amount"]); assertEquals(JsonNull, body["date"]); assertEquals(setOf("date", "description", "direction", "amount", "currency"), body.keys)
    }
    @Test fun `an accountant is offered no line and no way to save`() = runBlocking { val f = Fake(viewer = true); f.read += "d1"; val d = desk(f); d.open(Page.Statement("d1")); assertFalse(d.state.value.isOwner); assertNull(d.state.value.line); d.lock(); assertTrue(f.saves().isEmpty()) }
    @Test fun `only a press locks a line, and only the desk can send it`() {
        val root = java.io.File("..").canonicalFile; val files = listOf("core/src/main/kotlin", "app/src/main/kotlin").flatMap { d -> java.io.File(root, d).walk().filter { it.extension == "kt" }.toList() }; assertTrue(files.size > 8)
        assertEquals(listOf("Desk.kt"), files.filter { Regex("api!!\\.(lock|add)\\(").containsMatchIn(it.readText()) }.map { it.name })
        val calls = files.flatMap { f -> f.readLines().filter { Regex("(?<!fun )\\block\\(\\)").containsMatchIn(it) } }; assertEquals(1, calls.size, calls.joinToString("\n")); assertTrue("Button(" in calls.single())
    }
}

class LineTest {
    @Test fun `the lines of a page come one after the other, and the last one says what was saved`() = runBlocking {
        val f = Fake(listOf(whole, whole, whole)); val d = desk(f); d.add(photo)
        for (i in 0..2) { assertEquals(i, d.state.value.line!!.index); d.confirm(); d.lock() }; assertEquals(Page.Saved(3), d.state.value.page); assertNull(d.state.value.line)
    }
    @Test fun `a refusal about one field opens that field`() = runBlocking {
        val f = Fake(listOf(whole.copy(currency = "USD"))); val d = desk(f); d.add(photo); f.reply("preview", { no(422, "RATE_NEEDED") }, { no(422, "RATE_REASON") }); d.confirm(); assertEquals(Field.RATE, d.state.value.line!!.asking)
        d.line { copy(rate = "0.75", rateSource = "Bank") }; d.answer(); assertEquals(Field.REASON, d.state.value.line!!.asking); assertNull((f.asked.last { it.path == "/v1/preview" }.body!!.jsonObject.getValue("rate") as JsonObject)["reason"])
        d.line { copy(reason = "The bank used it") }; d.answer(); assertNotNull(d.state.value.line!!.confirmed); assertEquals("The bank used it", f.asked.last { it.path == "/v1/preview" }.body!!.jsonObject.getValue("rate").jsonObject.getValue("reason").jsonPrimitive.content)
    }
    @Test fun `a lost answer can be tried again and is never saved twice`() = runBlocking {
        val f = Fake(); val d = desk(f); d.add(photo); d.confirm(); f.reply("extractions", { throw IOException("cut") }, { no(409, "ALREADY_DONE") }); d.lock(); assertNotNull(d.state.value.line!!.unanswered); assertEquals("NO_REPLY", d.state.value.line!!.problem!!.code)
        d.lock(); assertEquals(f.saves()[0].body, f.saves()[1].body); assertTrue(d.state.value.page is Page.Saved || d.state.value.line != null)
    }
    @Test fun `when the first try arrived and the person has changed it since, the app says which one was saved`() = runBlocking {
        val f = Fake(); val d = desk(f); d.add(photo); d.confirm(); f.reply("extractions", { Answer(504, "") }, { no(409, "ALREADY_DONE") }); d.lock(); d.line { copy(amount = "5.00") }; d.confirm(); d.lock(); assertEquals("FIRST_SAVED", d.state.value.line!!.problem!!.code)
    }
    @Test fun `going back to a statement finds it there, from an entry, from typing by hand and from its paper`() = runBlocking {
        val f = Fake(); val d = desk(f); d.add(photo); d.confirm(); d.lock(); d.finish(Tab.HOME); d.open(Page.Statements); d.open(Page.Statement("d1")); assertNull(d.state.value.line); val open = assertNotNull(d.state.value.statement)
        for (page in listOf(Page.One("e0"), Page.ByHand, Page.Paper("d1"))) { d.open(page); assertTrue(d.back()); assertEquals(Page.Statement("d1"), d.state.value.page); assertEquals(open, d.state.value.statement); assertNull(d.state.value.line) }
        d.back(); assertNull(d.state.value.statement)
    }
    @Test fun `a saved line is not offered again when the next one cannot be fetched`() = runBlocking {
        val f = Fake(listOf(whole, whole)); val d = desk(f); d.add(photo); d.confirm(); f.reply("documents/d1", { throw ConnectException() }); d.lock()
        assertEquals(Page.Saved(1), d.state.value.page); assertNull(d.state.value.line); assertEquals(1, f.saves().size)
    }
    @Test fun `an entry older than the loaded part of the ledger can be opened, and stays after a refresh`() = runBlocking {
        val f = Fake(viewer = true); val old = gb.getValue("entries").jsonObject.getValue("entries").jsonArray[0].jsonObject; val one = JsonObject(old + ("entryId" to kotlinx.serialization.json.JsonPrimitive("old"))).toString()
        val d = desk(f); assertNull(d.entry("old")); f.reply("entries/old", { Answer(200, one) }, { Answer(201, "{}") }, { Answer(200, one) }); d.open(Page.One("old")); assertNotNull(d.entry("old"))
        d.check("old", null); assertNotNull(d.entry("old")); assertNull(d.state.value.error); assertEquals(2, f.asked.count { it.path == "/v1/entries/old" })
    }
    @Test fun `the list of statements knows what was read and saved since it was loaded`() = runBlocking {
        val f = Fake(listOf(whole, whole)); val d = desk(f); f.reply("documents", { Answer(200, """{"documents":[{"documentId":"d1","fileName":"a.csv","mediaType":"text/csv","uploadedAt":"2026-12-23T12:00:00Z"}],"next":null}""") }); d.open(Page.Statements)
        assertEquals(PageState.TOREAD, d.state.value.statements.single().state); d.open(Page.Statement("d1")); d.read(); d.confirm(); d.lock(); d.back(); assertEquals(Page.Statements, d.state.value.page); assertEquals(1, d.state.value.statements.single().done); assertEquals(PageState.WAITING, d.state.value.statements.single().state)
    }
    @Test fun `an entry typed by hand is asked for one thing at a time, and its key stays the same`() = runBlocking {
        val f = Fake(); val d = desk(f); d.open(Page.ByHand); val asked = mutableListOf<Field?>()
        fun at() = d.state.value.line!!.asking.also { asked += it }
        at(); d.line { copy(direction = "out") }; d.answer(); at(); d.line { copy(amount = "5.00") }; d.answer(); at(); d.line { copy(currency = "GBP") }; d.answer(); at(); d.line { copy(date = LocalDate.parse("2026-12-10")) }; d.answer(); at(); d.line { copy(description = "Paper") }; d.answer(); at()
        assertEquals(listOf(Field.DIRECTION, Field.AMOUNT, Field.CURRENCY, Field.DATE, Field.DESCRIPTION, null), asked)
        d.confirm(); f.reply("entries", { throw IOException("cut") }); d.lock(); d.lock(); val keys = f.saves().map { it.body!!.jsonObject.getValue("key").jsonPrimitive.content }; assertEquals(2, keys.size); assertEquals(1, keys.toSet().size); assertEquals(Page.Saved(1), d.state.value.page)
    }
    @Test fun `typed numbers are tidied and never guessed`() { assertEquals("1250.50", Typed.number(" ١٢٥٠٫٥٠ ")); assertEquals("1,250", Typed.number("1,250")); assertTrue(Typed.isNewPassword("1234567890")); assertFalse(Typed.isNewPassword("123456789")) }
}

class OutboxTest {
    private fun api(f: Fake) = Api(f, Session("t", "2027-01-22T12:00:00Z", "a"), { now }) {}
    private object Plain : Sealer { override fun seal(plain: ByteArray) = plain.map { (it.toInt() xor 90).toByte() }.toByteArray(); override fun open(sealed: ByteArray) = seal(sealed) }
    @Test fun `a page leaves the phone only once the server has it`() = runBlocking {
        val f = Fake(); val box = Outbox(MemoryShelf(), api(f)) { now }; box.add(photo, "page.jpg"); f.reply("documents", { throw ConnectException() }); assertEquals(emptyMap(), box.send(true)); assertEquals(1, box.all().single().attempts)
        assertEquals(emptyMap(), box.send(false)); assertEquals(1, f.asked.size); f.reply("documents", { no(409, "DUPLICATE", ""","documentId":"d9"""") }); assertEquals(listOf<String?>("d9"), box.send(true).values.toList()); assertTrue(box.all().isEmpty())
    }
    @Test fun `a refused page stays and says why, and a wait stops the rest`() = runBlocking {
        val f = Fake(); val box = Outbox(MemoryShelf(), api(f)) { now }; box.add(photo, "a.jpg"); box.add(photo + 1, "b.jpg"); box.add(photo + 2, "c.jpg"); f.reply("documents", { no(422, "TYPE_MISMATCH") }, { Answer(429, ByteArray(0), "", 120) }); box.send(true)
        assertEquals(listOf("TYPE_MISMATCH", null, null), box.all().map { it.refusal }); assertEquals(now.toEpochMilli() + 120_000, box.all()[1].notBefore); assertEquals(2, f.asked.size)
    }
    @Test fun `pages are kept encrypted, and survive a restart`() {
        val dir = Files.createTempDirectory("shelf").toFile(); val f = Fake(); Outbox(SealedShelf(dir, Plain), api(f)) { now }.add("a secret statement".encodeToByteArray(), "page.csv")
        assertFalse(dir.walk().filter { it.isFile }.any { "secret" in it.readText() || "page.csv" in it.readText() }); val again = SealedShelf(dir, Plain); assertEquals("a secret statement", again.bytes(again.all().single().key)!!.decodeToString())
    }
    @Test fun `a photo taken without a signal waits, and is read once the network is back`() = runBlocking { val f = Fake(); val d = desk(f); f.reply("documents", { throw ConnectException() }); d.add(photo); assertEquals(1, d.state.value.kept.size); assertEquals(Page.Statements, d.state.value.page); d.reconnected(); assertTrue(d.state.value.kept.isEmpty()); assertTrue(f.read.isEmpty()) }
    @Test fun `a file is named by what is in it`() { assertEquals("page.jpg", nameFor(photo)); assertEquals("page.pdf", nameFor("%PDF-1.7".encodeToByteArray())); assertEquals("page.csv", nameFor("Date,Amount".encodeToByteArray())) }
}

class SessionTest {
    @Test fun `an old token is renewed once, however many calls wait for it`() = runBlocking {
        val f = Fake(); val kept = mutableListOf<Session>(); val a = Api(f, Session("old", "2027-01-05T12:00:00Z", "a"), { now }) { kept += it }
        listOf(async { a.me() }, async { a.overview() }, async { a.deadlines() }).forEach { it.await() }; assertEquals(1, f.asked.count { it.path == "/v1/sessions/renew" }); assertTrue(f.asked.filter { it.method == "GET" }.none { it.token == "old" }); assertEquals(1, kept.size)
    }
    @Test fun `a session that is over leads to the sign-in, and a wrong password does not`() = runBlocking {
        val d1 = Fake(); val a = desk(d1); d1.reply("me/password", { no(401, "WRONG_SIGN_IN") }); a.changePassword("x", "y"); assertEquals(Phase.READY, a.state.value.phase); assertEquals(Words(Lang.en)("err.WRONG_PASSWORD"), a.state.value.error)
        d1.reply("overview", { no(401, "SIGN_IN") }); a.refresh(); assertEquals(Phase.SIGNED_OUT, a.state.value.phase); assertEquals(Words(Lang.en)("auth.ended"), a.state.value.note)
    }
    @Test fun `after signing out every call of that person fails`() = runBlocking { val f = Fake(); val a = Api(f, Session("t", "2027-01-22T12:00:00Z", "a"), { now }) {}; a.end(); assertEquals("DELETE", f.asked.single().method); assertEquals("SIGN_IN", runCatching { a.lock(Line.of(whole, "x", 0, 1, "GBP").input(), "x", 0) }.exceptionOrNull()?.message); assertEquals(1, f.asked.size) }
    @Test fun `the recovery code stays until the person has saved it`() = runBlocking {
        val f = Fake(); var kept: Session? = null; val s = Services(f, { f }, { kept = it }, { kept }, { MemoryShelf() }, now = { now }); f.reply("accounts", { Answer(201, """{"token":"t","expiresAt":"2027-01-22T12:00:00Z","recoveryCode":"AAAAA-BBBBB"}""") })
        Desk(s, Lang.en).signUp("a@example.test", "long enough password", "A", Country.GB); val again = Desk(s, Lang.en); again.start(); assertEquals("AAAAA-BBBBB", again.state.value.code); again.codeIsSaved(); assertNull(kept!!.unsavedCode); assertEquals(Phase.READY, again.state.value.phase)
        f.reply("me/password", { Answer(201, """{"recoveryCode":"CCCCC-DDDDD"}""") }); again.changePassword("x", "y"); assertEquals(Phase.CODE, again.state.value.phase); assertEquals("CCCCC-DDDDD", again.state.value.code); assertEquals("CCCCC-DDDDD", kept!!.unsavedCode); again.codeIsSaved(); assertEquals(Phase.READY, again.state.value.phase)
    }
}

/** What the real server answered about the sample people. The same files are read by the tests of the iPhone app. */
class ContractTest {
    @Test fun `the app reads every answer of the server, in every country`() {
        for (country in Country.entries) { val a = answers(country.name)
            json.decodeFromJsonElement<Me>(a.getValue("me")); json.decodeFromJsonElement<Me>(a.getValue("accountant")); val o = json.decodeFromJsonElement<Overview>(a.getValue("overview")); assertEquals(12, o.income.months.size); json.decodeFromJsonElement<SetAside>(a.getValue("setAside"))
            assertTrue(json.decodeFromJsonElement<Deadlines>(a.getValue("deadlines")).deadlines.all { it.source.url.startsWith("https://") }); json.decodeFromJsonElement<Api.Pages>(a.getValue("documents")); a.getValue("pages").jsonArray.forEach { json.decodeFromJsonElement<PageDetail>(it) }
            json.decodeFromJsonElement<Preview>(a.getValue("preview")); json.decodeFromJsonElement<Locked>(a.getValue("locked")); json.decodeFromJsonElement<Invitation>(a.getValue("invitation")); assertTrue(json.decodeFromJsonElement<Api.Entries>(a.getValue("entries")).entries.any { it.replaced }); json.decodeFromJsonElement<Api.Entries>(a.getValue("afterTheAccountantLeft")) }
    }
    @Test fun `every refusal has words of its own, and the ones about a field open it`() {
        val w = Words(Lang.en); val codes = gb.getValue("refusals").jsonObject.mapValues { it.value.jsonObject.getValue("error").jsonObject.getValue("code").jsonPrimitive.content }
        for ((name, code) in codes) assertTrue(w.has("err.$code"), "$name $code"); assertEquals(Field.DATE, Line.FIELD[codes["noDate"]]); assertEquals(Field.RATE, Line.FIELD[codes["noRate"]]); assertEquals(Field.REASON, Line.FIELD[codes["otherRate"]])
    }
}

class WordsTest {
    private val en = Words(Lang.en, Country.GB); private val ar = Words(Lang.ar, Country.EG)
    @Test fun `amounts keep every digit, and their signs stay on the left`() { assertEquals("1,234,567.890", Words.grouped("1234567.890")); assertEquals("999", Words.grouped("999")); assertEquals("−1,000.00", Words.grouped("-1000.00")); assertEquals("12a", Words.grouped("12a")); assertEquals("\u2066−1,250.00 EGP\u2069", ar.amount(Money("1250.00", "EGP"), out = true)) }
    @Test fun `rates and years`() { assertEquals("17%", Words.percent(1700)); assertEquals("2.75%", Words.percent(275)); assertEquals("14.1%", Words.percent(1410)); assertEquals("\u20662026/27\u2069", en.taxYear(2026)); assertEquals("2026", ar.taxYear(2026)) }
    @Test fun `dates are the same day everywhere, with western digits`() { assertEquals("2 November 2026", en.date("2026-11-02")); assertEquals("November 2, 2026", Words(Lang.en, Country.US).date("2026-11-02")); assertTrue("2026" in ar.date("2026-11-02")); assertEquals("not a date", en.date("not a date").trim('\u2066', '\u2069')); assertTrue("14:00" in en.time("2026-11-02T12:00:00.000Z", ZoneId.of("Africa/Cairo"))) }
    @Test fun `Arabic counts its days`() { val at = "2026-12-23"; assertEquals(4, setOf(ar.daysLeft(at, "2026-12-24"), ar.daysLeft(at, "2026-12-25"), ar.daysLeft(at, "2026-12-28"), ar.daysLeft(at, "2027-01-20")).map { it.filter { c -> !c.isDigit() } }.toSet().size); assertEquals("in 98 days", en.daysLeft(at, "2027-03-31")) }
    @Test fun `a value with braces is not read as a gap`() { assertTrue("{n}" in en("line.rate", "amount" to "{n} \$1", "rate" to "2")) }
}
