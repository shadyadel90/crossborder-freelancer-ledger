package app.keepside.core

import java.io.IOException
import java.net.ConnectException
import java.nio.file.Files
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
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
            p == "preview" -> Answer(200, gb.getValue("preview").toString()); p.endsWith("/lock") -> { done[p.split("/")[3].toInt()] = whole; Answer(201, gb.getValue("locked").toString()) }; p == "entries" || p.endsWith("/correct") -> Answer(201, gb.getValue("locked").toString())
            else -> Answer(204, "")
        }
    }
    fun saves() = asked.filter { it.method == "POST" && (it.path.endsWith("/lock") || it.path == "/v1/entries" || it.path.endsWith("/correct") || it.path.endsWith("/void")) }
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
        assertEquals(listOf("Desk.kt"), files.filter { Regex("api!!\\.(lock|add|correct|remove)\\(").containsMatchIn(it.readText()) }.map { it.name })
        val calls = files.flatMap { f -> f.readLines().filter { Regex("(?<!fun )\\block\\(\\)").containsMatchIn(it) } }; assertEquals(1, calls.size, calls.joinToString("\n")); assertTrue("Button(" in calls.single())
        val answers = files.filter { it.name != "Desk.kt" }.flatMap { f -> f.readLines().filter { Regex("(?<!Ui\\.)\\b(same|another)\\(").containsMatchIn(it) } }; assertEquals(2, answers.size, answers.joinToString("\n")); assertTrue(answers.all { "Button(" in it })
    }
}

/** Any field of an entry, an entry that should not be there, and the question before one payment counts twice. */
class RightTest {
    private val all = json.decodeFromJsonElement<Api.Entries>(gb.getValue("entries")).entries
    private val pounds = all.first { !it.replaced && it.isHome }; private val foreign = all.first { !it.replaced && !it.isHome }
    private fun alike(vararg ids: String) = no(409, "SAME_PAYMENT", ""","entries":[${ids.joinToString(",") { """{"entryId":"$it","date":"2026-12-09","description":"Oxbow Lane Ltd","direction":"in","amount":{"amount":"100.00","currency":"GBP"},"home":{"amount":"100.00","currency":"GBP"},"page":{"documentId":"d0","fileName":"payout.pdf","kind":"payout"}}""" }}]""")
    private fun Fake.sent() = saves().map { it.path.removePrefix("/v1/") to it.body.toString() }
    private fun Fake.list(vararg e: String) = Answer(200, """{"entries":[${e.joinToString(",")}],"next":null}""")
    private fun Entry.json(more: String = "") = json.encodeToString(Entry.serializer(), this).dropLast(1) + more + "}"
    private suspend fun fixing(f: Fake, e: Entry): Desk { val d = desk(f); d.show(Tab.LEDGER); d.open(Page.One(e.entryId)); d.open(Page.Correct(e.entryId)); return d }

    @Test fun `a correction starts from the present values and sends only what is different`() = runBlocking {
        val f = Fake(); val d = fixing(f, pounds); val l = d.state.value.line!!; assertTrue(l.editing); assertFalse(l.changed); assertEquals(Input.of(pounds), l.input())
        d.confirm(); assertEquals("NOTHING_CHANGED", d.state.value.line!!.problem!!.code); assertTrue(f.asked.none { it.path == "/v1/preview" })
        d.askFor(Field.DESCRIPTION); d.line { copy(description = "Another name") }; d.answer(); assertTrue(d.state.value.line!!.editing); d.askFor(Field.DIRECTION); d.line { copy(direction = "out") }; d.answer(); d.confirm(); assertTrue(f.saves().isEmpty())
        d.lock(); d.lock(); assertEquals(listOf("entries/${pounds.entryId}/correct" to """{"description":"Another name","direction":"out"}"""), f.sent()); assertEquals(listOf<Page>(Page.One(json.decodeFromJsonElement<Locked>(gb.getValue("locked")).entryId!!)), d.state.value.pages); assertNull(d.state.value.line)
    }
    @Test fun `the rate stays with its day and currency, and goes along when one of them is another`() = runBlocking {
        val f = Fake(); val d = fixing(f, foreign); val was = foreign.fx.rate; assertEquals(was, d.state.value.line!!.rate)
        d.line { copy(amount = "7.00") }; assertEquals("""{"amount":"7.00"}""", d.state.value.line!!.input().fixes(foreign).toString())
        d.line { copy(date = LocalDate.parse("2026-11-02")) }; assertEquals("", d.state.value.line!!.rate); f.reply("preview", { no(422, "RATE_NEEDED") }); d.confirm(); assertEquals(Field.RATE, d.state.value.line!!.asking)
        d.line { copy(rate = "0.75", rateSource = "Bank") }; d.answer(); d.lock(); assertEquals("""{"date":"2026-11-02","amount":"7.00","rate":{"rate":"0.75","source":"Bank","asOf":"2026-11-02"}}""", f.sent().single().second)
        val l = Line.fixing(foreign).change { copy(currency = "GBP") }.change { copy(currency = foreign.amount.currency) }; assertEquals(was, l.rate); assertFalse(l.changed); assertEquals(setOf("rate"), l.change { copy(rate = "0.5") }.input().fixes(foreign).keys)
    }
    @Test fun `a page may have left out what the money was for, and the rest can still be put right`() { val l = Line.fixing(pounds.copy(description = "")).change { copy(amount = "8.00") }; assertNull(l.missing()); assertEquals(setOf("amount"), l.input().fixes(l.fixes!!).keys) }
    @Test fun `going back from a correction passes the figures and the fields, and saves nothing`() = runBlocking {
        val f = Fake(); val d = fixing(f, pounds); d.line { copy(amount = "8.00") }; d.confirm(); assertNotNull(d.state.value.line!!.confirmed); d.back(); assertTrue(d.state.value.line!!.editing); assertEquals("8.00", d.state.value.line!!.amount); d.back(); assertEquals(Page.One(pounds.entryId), d.state.value.page); assertNull(d.state.value.line); assertTrue(f.saves().isEmpty())
    }
    @Test fun `a correction whose answer was lost is found in the ledger, and not made twice`() = runBlocking {
        val f = Fake(); val d = fixing(f, pounds); d.line { copy(amount = "8.00") }; d.confirm(); f.reply("entries/${pounds.entryId}/correct", { throw IOException("cut") }, { alike("new") }); d.lock(); assertNotNull(d.state.value.line!!.unanswered)
        f.reply("entries", { f.list(pounds.copy(replaced = true).json(), pounds.copy(entryId = "new", correctsEntryId = pounds.entryId, amount = Money("8.00", "GBP")).json()) }); f.next = linkedMapOf("entries/${pounds.entryId}" to ArrayDeque(listOf({ alike("new") })), "entries" to f.next.getValue("entries"))
        d.lock(); assertEquals(Page.One("new"), d.state.value.page); assertNull(d.state.value.line); assertEquals(2, f.saves().size)
    }
    @Test fun `a correction that was saved without an answer is found down the list, and same does not remove its old entry`() = runBlocking {
        val f = Fake(); val other = all.first { it.entryId != pounds.entryId && !it.replaced }.entryId; val d = fixing(f, pounds); d.line { copy(amount = "100.00") }; d.confirm()
        f.reply("entries/${pounds.entryId}/correct", { alike(other) }, { throw IOException("cut") }); d.lock(); d.another(); assertNotNull(d.state.value.line!!.unanswered)
        f.next = linkedMapOf("entries" to ArrayDeque(listOf({ Answer(200, """{"entries":[${pounds.copy(replaced = true).json()}],"next":"p2"}""") }, { f.list(pounds.copy(entryId = "new", correctsEntryId = pounds.entryId).json()) })))
        d.same(other); assertEquals("FIRST_SAVED", d.state.value.line!!.problem?.code); assertTrue(f.saves().none { it.path.endsWith("/void") })
    }
    @Test fun `an entry is removed with a reason, once, and stays in the list`() = runBlocking {
        val f = Fake(); val d = desk(f); d.open(Page.One(pounds.entryId)); d.open(Page.Remove(pounds.entryId)); d.remove(pounds.entryId, "  "); assertTrue(f.saves().isEmpty())
        f.reply("entries/${pounds.entryId}/void", { throw ConnectException() }, { no(409, "ALREADY_VOIDED") }); d.remove(pounds.entryId, "Typed twice"); assertEquals(Page.Remove(pounds.entryId), d.state.value.page); assertNotNull(d.state.value.error)
        f.next = linkedMapOf("entries/${pounds.entryId}/void" to f.next.getValue("entries/${pounds.entryId}/void"), "entries" to ArrayDeque(listOf({ f.list(pounds.copy(replaced = true, voided = Entry.Voided("Typed twice", at = "2026-12-23T12:00:00Z")).json()) })))
        val twice = listOf(async { d.remove(pounds.entryId, " Typed twice ") }, async { d.remove(pounds.entryId, "Typed twice") }); twice.forEach { it.await() }
        assertEquals(List(2) { "entries/${pounds.entryId}/void" to """{"reason":"Typed twice"}""" }, f.sent()); assertEquals(Page.One(pounds.entryId), d.state.value.page); assertEquals("Typed twice", d.entry(pounds.entryId)!!.voided!!.reason); assertNull(d.state.value.error)
    }
    @Test fun `a line that looks like another payment is asked about, and a second press sends nothing more`() = runBlocking {
        val f = Fake(listOf(whole, whole)); val d = desk(f); d.add(photo); d.confirm(); f.reply("extractions", { alike("a", "b") }, { alike("c") }); d.lock()
        val l = d.state.value.line!!; assertEquals(listOf("a", "b"), l.alike.map { it.entryId }); assertEquals("payout.pdf", l.alike[0].page!!.fileName); assertNotNull(l.confirmed); assertNull(l.problem); assertNull(d.state.value.error)
        d.lock(); d.same("z"); assertEquals(1, f.saves().size) // only one of the two answers goes on from here
        d.another(); assertEquals(listOf("c"), d.state.value.line!!.alike.map { it.entryId }); listOf(async { d.another() }, async { d.another() }).forEach { it.await() }
        assertEquals(3, f.saves().size); assertTrue(f.sent()[1].second.endsWith(""","notSameAs":["a","b"]}""")); assertTrue(f.sent()[2].second.endsWith(""","notSameAs":["a","b","c"]}""")); assertEquals(1, d.state.value.saved); assertEquals(1, d.state.value.line!!.index); assertTrue(d.state.value.line!!.alike.isEmpty())
    }
    @Test fun `the same payment closes the line and is not counted as saved`() = runBlocking {
        val f = Fake(); val d = desk(f); d.add(photo); d.confirm(); f.reply("extractions", { alike("a") }, { f.done[0] = whole; Answer(201, """{"entryId":"a","repeats":true}""") }); d.lock(); d.same("a"); d.same("a")
        assertEquals(2, f.saves().size); assertTrue(f.sent()[1].second.endsWith(""","sameAs":"a"}""")); assertEquals(Page.Saved(0), d.state.value.page); assertNull(d.state.value.line); assertNull(d.state.value.error)
    }
    @Test fun `without a connection the payment and its question stay on the screen, and the answer can be sent again`() = runBlocking {
        val f = Fake(); val d = desk(f); d.add(photo); d.confirm(); f.reply("extractions", { alike("a") }, { throw ConnectException() }, { throw IOException("cut") }, { f.done[0] = whole; no(409, "ALREADY_DONE") }); d.lock()
        repeat(2) { d.another(); val l = d.state.value.line!!; assertEquals("a", l.alike.single().entryId); assertNotNull(l.confirmed); assertTrue(l.problem!!.isOffline) }
        d.another(); assertEquals(Page.Saved(1), d.state.value.page); assertEquals(1, f.saves().drop(1).map { it.body }.toSet().size); assertEquals(emptyList(), d.state.value.kept)
    }
    @Test fun `another answer than the one that arrived is not shown as saved`() = runBlocking {
        val f = Fake(); val d = desk(f); d.add(photo); d.confirm(); f.reply("extractions", { alike("a") }, { throw IOException("cut") }, { no(409, "ALREADY_DONE") }); d.lock(); d.another(); d.same("a"); assertEquals("FIRST_SAVED", d.state.value.line!!.problem!!.code)
    }
    @Test fun `an entry typed by hand is asked about too, and keeps its key`() = runBlocking {
        for (same in listOf(true, false)) {
            val f = Fake(); val d = desk(f); d.open(Page.ByHand); d.line { copy(direction = "in", amount = "100.00", currency = "GBP", date = LocalDate.parse("2026-12-10"), description = "Oxbow Lane Ltd", asking = null) }; d.confirm()
            f.next = linkedMapOf("entries/" to ArrayDeque(listOf({ Answer(200, pounds.copy(entryId = "a").json()) })), "entries" to ArrayDeque(listOf({ alike("a") }, { if (same) Answer(201, """{"entryId":"a","repeats":true}""") else Answer(201, gb.getValue("locked").toString()) }))); d.lock(); if (same) d.same("a") else d.another()
            val keys = f.saves().map { it.body!!.jsonObject.getValue("key") }; assertEquals(2, keys.size); assertEquals(1, keys.toSet().size); assertEquals(if (same) Page.One("a") else Page.Saved(1), d.state.value.page); if (same) { assertNotNull(d.entry("a")); assertEquals(Words(Lang.en)("line.repeat"), d.state.value.note) }
        }
    }
    @Test fun `a correction that looks like another entry is asked about, and the same payment removes it`() = runBlocking {
        for (same in listOf(true, false)) {
            val f = Fake(); val other = all.first { it.entryId != pounds.entryId && !it.replaced }.entryId; val d = fixing(f, pounds); d.line { copy(amount = "100.00") }; d.confirm(); f.reply("entries/${pounds.entryId}/correct", { alike(other) }); d.lock(); assertEquals(1, d.state.value.line!!.alike.size); if (same) d.same(other) else d.another()
            assertEquals(if (same) "entries/${pounds.entryId}/void" to """{"reason":"${Words(Lang.en)("same.reason")}"}""" else "entries/${pounds.entryId}/correct" to """{"amount":"100.00","notSameAs":["$other"]}""", f.sent().last()); if (same) assertEquals(Page.One(other), d.state.value.page); assertNull(d.state.value.line); assertEquals(2, f.saves().size)
        }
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
    private fun offer(day: String = "2026-12-09", more: String = "") = Answer(200, """{"offer":{"rate":"0.64","source":"ecb","name":"European Central Bank","day":"$day","quarterly":false,"through":"EUR"$more},"reason":null}""")
    private suspend fun dollars(f: Fake): Desk { val d = desk(f); d.add(photo); f.reply("preview", { no(422, "RATE_NEEDED") }); d.confirm(); assertEquals(Field.RATE, d.state.value.line!!.asking); return d }
    private fun Fake.rates() = asked.filter { it.path.startsWith("/v1/rates") }.map { it.path }
    private val usd = whole.copy(currency = "USD")
    @Test fun `a published rate is shown, fills the fields only on a press, and is still confirmed by the person`() = runBlocking {
        val f = Fake(listOf(usd)); val d = dollars(f); f.reply("rates", { offer() }); d.findRate(); d.findRate(); assertEquals(listOf("/v1/rates?from=USD&to=GBP&day=2026-12-10"), f.rates())
        val shown = d.state.value.line!!; assertEquals(Offer("0.64", Offer.Source.ecb, "European Central Bank", "2026-12-09", through = "EUR"), shown.offer); assertEquals("", shown.rate + shown.rateSource); assertNull(shown.rateDay); assertFalse(shown.holds(shown.offer!!))
        d.takeRate(); val l = d.state.value.line!!; assertTrue(l.holds(l.offer!!)); assertEquals(Rate("0.64", "European Central Bank", "2026-12-09"), l.input().rate); assertEquals(Field.RATE, l.asking); assertNull(l.confirmed); d.lock(); assertTrue(f.saves().isEmpty())
        d.line { copy(rate = "0.65") }; assertFalse(d.state.value.line!!.let { it.holds(it.offer!!) }); d.answer(); assertNotNull(d.state.value.line!!.confirmed); assertTrue(f.saves().isEmpty())
        d.lock(); assertEquals("0.65", f.saves().single().body!!.jsonObject.getValue("rate").jsonObject.getValue("rate").jsonPrimitive.content)
    }
    @Test fun `a rate that comes after the day or the currency has changed is dropped, and what was typed meanwhile stays`() = runBlocking {
        val f = Fake(listOf(usd)); val d = dollars(f)
        f.reply("rates", { d.line { copy(date = LocalDate.parse("2026-11-02")) }; offer() }, { d.line { copy(currency = "EUR") }; offer() }, { d.line { copy(rate = "0.7") }; offer() })
        d.findRate(); assertNull(d.state.value.line!!.offer); d.findRate(); assertNull(d.state.value.line!!.offer); d.findRate(); assertNotNull(d.state.value.line!!.offer); assertEquals("0.7", d.state.value.line!!.rate)
        d.line { copy(date = LocalDate.parse("2026-11-03")) }; assertNull(d.state.value.line!!.offer); assertEquals(3, f.rates().size)
    }
    @Test fun `without a rate to offer nothing is said, and the person types as always`() = runBlocking {
        val f = Fake(listOf(usd)); val d = dollars(f); val before = d.state.value
        f.reply("rates", { Answer(200, """{"offer":null,"reason":"NO_RATE"}""") }, { no(422, "FUTURE_DATE") }, { no(404, "NOT_FOUND") }, { Answer(200, "<p>") }, { throw ConnectException("no network") }, { throw IOException("cut") }, { offer("soon") }, { Answer(200, """{"offer":{"rate":"1","source":"other","name":"Other","day":"2026-12-09"}}""") })
        repeat(8) { d.findRate(); assertEquals(before, d.state.value) }; assertEquals(8, f.rates().size); d.takeRate(); assertEquals("", d.state.value.line!!.rate)
    }
    @Test fun `only a line that needs a rate asks for one, and the sample never does`() = runBlocking {
        val f = Fake(); val d = desk(f); d.findRate(); d.add(photo); d.findRate(); assertTrue(f.rates().isEmpty()); val old = json.decodeFromJsonElement<Api.Entries>(gb.getValue("entries")).entries.first { !it.replaced && !it.isHome }
        val fix = Line.fixing(old); assertFalse(fix.wantsOffer); assertTrue(fix.change { copy(date = LocalDate.parse("2026-11-02")) }.wantsOffer); assertTrue(fix.change { copy(currency = "JPY") }.wantsOffer); assertFalse(fix.change { copy(currency = "GBP") }.wantsOffer)
        val s = Fake(listOf(usd)); val e = desk(s); e.openSample("GB"); s.read += "d1"; e.open(Page.Statement("d1")); assertTrue(e.state.value.line!!.wantsOffer); e.findRate(); assertTrue(s.rates().isEmpty())
    }
    @Test fun `the rate that the server really offers can be read`() { for (c in listOf("GB", "EG", "US")) { val o = json.decodeFromJsonElement<Offer>(answers(c).getValue("rate").jsonObject.getValue("offer")); assertEquals("European Central Bank", o.name); assertEquals("EUR", o.through); assertNotNull(day(o.day)) } }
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
    @Test fun `a file over the limit is neither read whole, kept nor sent`() = runBlocking {
        val f = Fake(); val d = desk(f); val asked = f.asked.size; d.add(ByteArray(UPLOAD_LIMIT + 1), "large.pdf"); assertEquals("This file is over 10 MB", d.state.value.error); assertTrue(d.state.value.kept.isEmpty()); assertEquals(asked, f.asked.size)
        d.add(ByteArray(UPLOAD_LIMIT), "full.pdf"); assertTrue("d1" in f.read)
        val much = ByteArray(200_000) { it.toByte() }; assertEquals(150_000, much.inputStream().upTo(150_000).size); assertTrue(much.contentEquals(much.inputStream().upTo(300_000)))
    }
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
        Desk(s, Lang.en).signUp("a@example.test", "long enough password", "A", "GB"); val again = Desk(s, Lang.en); again.start(); assertEquals("AAAAA-BBBBB", again.state.value.code); again.codeIsSaved(); assertNull(kept!!.unsavedCode); assertEquals(Phase.READY, again.state.value.phase)
    }
}

/** What the real server answered about the sample people. The same files are read by the tests of the iPhone app. */
class ContractTest {
    @Test fun `the app reads every answer of the server, in every country`() {
        for (country in SAMPLE_COUNTRIES) { val a = answers(country)
            json.decodeFromJsonElement<Me>(a.getValue("me")); json.decodeFromJsonElement<Me>(a.getValue("accountant")); val o = json.decodeFromJsonElement<Overview>(a.getValue("overview")); assertEquals(12, o.income.months.size); json.decodeFromJsonElement<SetAside>(a.getValue("setAside"))
            assertTrue(json.decodeFromJsonElement<Deadlines>(a.getValue("deadlines")).deadlines.all { it.source.url.startsWith("https://") }); json.decodeFromJsonElement<Api.Pages>(a.getValue("documents")); a.getValue("pages").jsonArray.forEach { json.decodeFromJsonElement<PageDetail>(it) }
            json.decodeFromJsonElement<Preview>(a.getValue("preview")); json.decodeFromJsonElement<Locked>(a.getValue("locked")); json.decodeFromJsonElement<Invitation>(a.getValue("invitation")); assertTrue(json.decodeFromJsonElement<Api.Entries>(a.getValue("entries")).entries.any { it.replaced }); json.decodeFromJsonElement<Api.Entries>(a.getValue("afterTheAccountantLeft"))
            val tips = json.decodeFromJsonElement<Suggestions>(a.getValue("suggestions")); assertTrue(tips.standing.isNotEmpty() && tips.standing.any { it.ask != null } && tips.standing.all { it.source.url.startsWith("https://") }); val rules = json.decodeFromJsonElement<RuleNotes>(a.getValue("rules")); assertNotNull(rules.version); assertFalse(rules.checked)
            val help = json.decodeFromJsonElement<Help>(a.getValue("help")); assertFalse(help.listed); assertEquals(mapOf("EG" to HelpRequest.Step.open, "GB" to HelpRequest.Step.offered)[country], help.request?.state); help.request?.accountant?.let { assertTrue(it.sample); json.decodeFromJsonElement<Invitation>(a.getValue("letIn")); assertEquals(HelpRequest.Step.accepted, json.decodeFromJsonElement<Help>(a.getValue("accepted")).request!!.state) }
            assertEquals(Reminders(), json.decodeFromJsonElement<Reminders>(a.getValue("reminders"))); assertEquals(Reminders(7), json.decodeFromJsonElement<Reminders>(a.getValue("reminded"))) }
    }
    @Test fun `every refusal has words of its own, and the ones about a field open it`() {
        val w = Words(Lang.en); val codes = gb.getValue("refusals").jsonObject.mapValues { it.value.jsonObject.getValue("error").jsonObject.getValue("code").jsonPrimitive.content }
        for ((name, code) in codes) assertTrue(w.has("err.$code"), "$name $code"); assertEquals(Field.DATE, Line.FIELD[codes["noDate"]]); assertEquals(Field.RATE, Line.FIELD[codes["noRate"]]); assertEquals(Field.REASON, Line.FIELD[codes["otherRate"]])
    }
}

/** Every country, and not only the three of the sample. */
class EveryCountryTest {
    private val en = Words(Lang.en, "KW"); private val ar = Words(Lang.ar, "KW")
    /** What the server says about a country whose rules nobody has read, with a currency of three digits. */
    private val basic = """{"disclaimer":"x","pack":{"id":"KW-2026","version":"0"},"taxYear":2026,"taxYearStart":{"month":1,"day":1},"currency":"KWD","entries":1,"receipts":"1250.125","expenses":"0.000","profit":"1250.125","setAside":"0.000","yours":"1250.125","buckets":[],"figure":false,"why":"NO_RULES","level":"basic","borrowed":null,"readOn":null,"scheme":null,"schemes":[],"own":null,"notCounted":[{"en":"Every tax.","ar":"كل الضرائب."}],"was":null}"""
    private fun figures(text: String) = json.decodeFromString(SetAside.serializer(), text)
    private fun gbWith(vararg more: Pair<String, String>) = figures(JsonObject(gb.getValue("setAside").jsonObject + more.associate { (k, v) -> k to json.parseToJsonElement(v) }).toString())

    @Test fun `a country without rules has no figure, and three decimals stay three`() {
        val s = figures(basic); assertFalse(s.figure); assertTrue(s.canChoose); assertEquals("tax.none", en.why(s)); assertTrue(en.has("tax.none.go")); assertEquals("\u20661,250.125 KWD\u2069", en.amount(s.money(s.receipts))); assertEquals("كل الضرائب.", ar.both(s.notCounted.single()))
        assertEquals(listOf(en("tax.grouping")), en.levelLines(s)); assertEquals("tax.closed", en.why(s.copy(why = "CLOSED"))); assertEquals("tax.which", en.why(s.copy(why = "CHOOSE"))); assertEquals("1,250", Words.grouped("1250"))
    }
    @Test fun `a newer server and an older one are both understood`() {
        val newer = figures(basic.replace("\"NO_RULES\"", "\"MOONLIGHT\"").replace("\"basic\"", "\"certain\"").replace("\"was\":null", "\"was\":null,\"extra\":{\"a\":[1]}")); assertEquals("tax.none", en.why(newer)); assertTrue(en.levelLines(newer).isEmpty()); assertEquals("", en.level(newer.level))
        val old = figures("""{"pack":{"id":"gb","version":"1"},"taxYear":2026,"currency":"GBP","entries":0,"receipts":"1.00","expenses":"0.00","profit":"1.00","setAside":"0.10","yours":"0.90","buckets":[{"id":"income-tax","labelKey":"bucket.gb.income","amount":"0.10","bands":[]}]}""")
        assertTrue(old.figure); assertFalse(old.canChoose); assertNull(old.why); assertTrue(en.levelLines(old).isEmpty()); assertEquals("Income tax", en.named(old.buckets[0].name, old.buckets[0].labelKey))
        assertNull(json.decodeFromString(Preview.serializer(), """{"amount":{"amount":"1.000","currency":"KWD"},"home":{"amount":"1.000","currency":"KWD"},"rate":"1","taxYear":2026,"figure":false,"change":null,"setAside":null}""").change)
    }
    @Test fun `the lines beside a figure say how sure it is`() {
        val w = Words(Lang.en, "GB"); assertTrue("27 December 2026" in w.levelLines(gbWith()).single()); assertEquals(listOf(w("level.estimate")), w.levelLines(gbWith("level" to "\"estimate\"")))
        val borrowed = w.levelLines(gbWith("borrowed" to "2025")); assertEquals(2, borrowed.size); assertTrue("2025/26" in borrowed[1] && "2026/27" in borrowed[1])
        assertTrue(w.levelLines(gbWith("own" to "2250", "borrowed" to "2025")).isEmpty()); assertTrue("10.00 GBP" in w.levelLines(gbWith("was" to """{"version":"GB-2026 1","setAside":"10.00"}"""))[1]); assertEquals(w("tax.was.gone"), w.levelLines(gbWith("was" to """{"version":"GB-2026 1","setAside":null}"""))[1])
    }
    @Test fun `names and whom a date is for come from the server in both languages`() {
        val d = json.decodeFromString(Deadline.serializer(), """{"id":"a","labelKey":"cal.title","name":{"en":"File it","ar":"قدّمه"},"when":{"en":"Everyone.","ar":"الكل."},"taxYear":2026,"date":"2027-01-31","source":{"title":"t","publisher":"p","url":"https://example.test","checkedOn":"2026-12-01","official":true}}""")
        assertEquals("File it", en.named(d.name, d.labelKey)); assertEquals("قدّمه", ar.named(d.name, d.labelKey)); assertEquals("الكل.", ar.whom(d)); assertEquals("Old note", en.whom(d.copy(whom = null, appliesWhen = "Old note")))
        assertEquals("\u20662026/27\u2069", en.taxYear(2026, YearStart(4, 6))); assertEquals("2026", en.taxYear(2026, YearStart()))
    }
    @Test fun `countries are named by the phone, sorted by that name, and found in either language`() {
        val all = listOf(Place("US", "USD", "estimate"), Place("KW", "KWD", "basic"), Place("DE", "EUR", "estimate"), Place("CI", "XOF"))
        val list = en.places(all); assertEquals(listOf("DE", "KW", "US"), list.map { it.place.code } - "CI"); assertEquals("Germany", list.first { it.place.code == "DE" }.name); assertEquals("الكويت", ar.country("KW"))
        assertEquals(listOf("KW"), en.find(list, " kuw ").map { it.place.code }); assertEquals(listOf("KW"), en.find(list, "الكويت").map { it.place.code }); assertEquals(listOf("CI"), en.find(list, "cote").map { it.place.code }); assertEquals(listOf("US"), en.find(list, "us").filter { it.place.code == "US" }.map { it.place.code }); assertTrue(en.find(list, "nowhere").isEmpty()); assertEquals(4, en.find(list, "").size)
        assertEquals("no tax figure yet", en.level("basic")); assertEquals("not a code", en.country("not a code"))
    }
    @Test fun `the currencies are those of the server`() { assertEquals(155, CURRENCIES.size); assertTrue(CURRENCIES.containsAll(listOf("KWD", "JPY", "NGN", "EGP"))) }
    @Test fun `a person of any country signs up, and the list waits for a connection`() = runBlocking {
        val f = Fake(); val d = Desk(Services(f, { f }, shelf = { MemoryShelf() }, now = { now }), Lang.en); f.reply("countries", { throw ConnectException() }, { Answer(200, """{"countries":[{"code":"KW","currency":"KWD","level":"basic"},{"code":"DE","currency":"EUR","level":"estimate","new":1}]}""") })
        d.loadPlaces(); assertNull(d.state.value.places); assertEquals(Words(Lang.en)("err.OFFLINE"), d.state.value.placesProblem); d.loadPlaces(); assertEquals(listOf("KW", "DE"), d.state.value.places!!.map { it.code }); assertNull(d.state.value.placesProblem)
        d.loadPlaces(); assertEquals(2, f.asked.count { it.path == "/v1/countries" })
        f.reply("accounts", { Answer(201, """{"token":"t","expiresAt":"2027-01-22T12:00:00Z"}""") }); f.reply("me", { Answer(200, """{"email":"a@example.test","name":"A","role":"owner","country":"KW","region":"eu","homeCurrency":"KWD"}""") }); f.reply("overview", { Answer(200, JsonObject(gb.getValue("overview").jsonObject + ("setAside" to json.parseToJsonElement(basic))).toString()) })
        d.signUp("a@example.test", "long enough password", "A", "KW"); assertEquals(Phase.READY, d.state.value.phase, d.state.value.error); assertEquals("KW", f.asked.first { it.path == "/v1/accounts" }.body!!.jsonObject.getValue("country").jsonPrimitive.content); assertEquals("KW", d.state.value.me!!.country); assertFalse(d.state.value.overview!!.setAside.figure)
    }
    @Test fun `a choice is sent once and its answer is the new figure`() = runBlocking {
        val f = Fake(); val d = desk(f); val made = gb.getValue("setAside").jsonObject; fun answer(own: String) = Answer(201, JsonObject(made + mapOf("own" to json.parseToJsonElement(own), "setAside" to json.parseToJsonElement("\"225.00\""))).toString())
        f.reply("rules", { Answer(200, """{"sources":[{"title":"t","publisher":"p","url":"https://example.test","checkedOn":"2026-12-01","supports":"s"}],"open":[{"en":"a","ar":"ب"}],"schemes":[1]}""") }); d.open(Page.Made); assertEquals("p", d.state.value.rules!!.sources.single().publisher); d.open(Page.Choice)
        f.reply("tax-choice", { no(422, "BAD_PERCENT") }, { answer("2250") }, { answer("null") }, { answer("null") }); d.choose(percent = "101"); assertEquals(Words(Lang.en)("err.BAD_PERCENT"), d.state.value.error); assertEquals(Page.Choice, d.state.value.page)
        d.choose(percent = "٢٢٫٥"); assertEquals(Page.Made, d.state.value.page); assertEquals(2250, d.state.value.overview!!.setAside.own); assertEquals("225.00", d.state.value.overview!!.setAside.setAside); d.choose(scheme = "normal"); d.choose()
        assertEquals(listOf("""{"taxYear":2026,"percent":"101"}""", """{"taxYear":2026,"percent":"22.5"}""", """{"taxYear":2026,"scheme":"normal"}""", """{"taxYear":2026}"""), f.asked.filter { it.path == "/v1/tax-choice" }.map { it.body.toString() })
    }
    @Test fun `signing out while the kept session cannot be opened forgets it`() = runBlocking {
        val f = Fake(); var kept: Session? = Session("t", "2027-01-22T12:00:00Z", "a@example.test"); var locked = true
        fun make() = Desk(Services(f, { f }, saveSession = { kept = it }, session = { if (locked) throw IOException("locked") else kept }, shelf = { MemoryShelf() }, now = { now }), Lang.en)
        val d = make(); d.start(); assertEquals(Phase.STUCK, d.state.value.phase); d.signOut(); assertNull(kept)
        locked = false; val next = make(); next.start(); assertEquals(Phase.SIGNED_OUT, next.state.value.phase)
    }
    @Test fun `a server without rules leaves that part out, and says nothing of it`() = runBlocking { val f = Fake(); val d = desk(f); f.reply("rules", { no(404, "NOT_FOUND") }); d.open(Page.Made); assertNull(d.state.value.rules); assertNull(d.state.value.error); assertFalse(d.state.value.offline) }
}

/** Which notices are set, without a phone. */
class NoticePlanTest {
    private val en = Words(Lang.en, "GB"); private val ar = Words(Lang.ar, "EG"); private val ten = LocalDateTime.parse("2026-12-23T10:00")
    private fun duty(id: String, date: String) = Deadline(id = id, name = Both("File $id", "قدّم $id"), taxYear = 2026, date = date, source = Source("t", "p", "https://example.test", "2026-12-01"))
    @Test fun `a notice has the duty and its date, and no amount`() {
        assertEquals(listOf(DateNotice("a|2027-01-31|7", "2027-01-24T09:00", "2027-01-31", "File a", "31 January 2027")), NoticePlan.of(listOf(duty("a", "2027-01-31")), 7, en, ten)); assertTrue(NoticePlan.of(listOf(duty("a", "2027-01-31")), null, en, ten).isEmpty())
    }
    @Test fun `nothing is in the past, and a day that is behind comes the next morning`() {
        val dates = listOf(duty("gone", "2026-12-22"), duty("today", "2026-12-23"), duty("near", "2026-12-25"), duty("far", "2027-03-31"))
        for (n in NoticePlan.CHOICES) { val all = NoticePlan.of(dates, n, en, ten); assertEquals(listOf("File near", "File far"), all.map { it.title }); assertTrue(all.all { it.time > ten && it.time.hour == NoticePlan.HOUR }) }
        assertEquals("2026-12-24T09:00", NoticePlan.of(dates, 30, en, ten).first().at); assertEquals(listOf("File far"), NoticePlan.of(dates, 30, en, ten, setOf("near|2026-12-25|30")).map { it.title })
        assertEquals("2026-12-23T09:00", NoticePlan.of(listOf(duty("today", "2026-12-23")), 1, en, LocalDateTime.parse("2026-12-23T08:59")).single().at); assertTrue(NoticePlan.of(listOf(duty("today", "2026-12-23")), 1, en, LocalDateTime.parse("2026-12-23T09:00")).isEmpty())
    }
    @Test fun `the nearest come first, each once, and never more than the limit`() {
        val many = (0..99).map { duty("d$it", LocalDate.parse("2027-02-01").plusDays(99L - it).toString()) }; val all = NoticePlan.of(many + many, 7, en, ten)
        assertEquals(NoticePlan.LIMIT, all.size); assertTrue(NoticePlan.LIMIT < 64); assertEquals(all.size, all.map { it.id }.toSet().size); assertEquals("File d99", all.first().title); assertEquals(all.map { it.time }.sorted(), all.map { it.time })
    }
    @Test fun `other days and another language make other notices`() {
        val dates = listOf(duty("a", "2027-01-31")); assertEquals("2027-01-30T09:00", NoticePlan.of(dates, 1, en, ten).single().at); assertEquals(NoticePlan.CHOICES.size, NoticePlan.CHOICES.map { NoticePlan.of(dates, it, en, ten).single().id }.toSet().size)
        val said = NoticePlan.of(dates, 7, ar, ten).single(); assertEquals("قدّم a", said.title); assertEquals(ar.date("2027-01-31"), said.text); assertEquals("1 day", en.days(1)); assertEquals("30 days", en.days(30)); assertEquals(3, setOf(ar.days(1), ar.days(7), ar.days(30)).map { it.filter { c -> !c.isDigit() } }.toSet().size)
    }
}
/** Stands in for Android. */
private class TestBell(var allows: Boolean = true) : Bell {
    override var on = false; val rung = mutableListOf<List<DateNotice>>(); var cleared = 0; var name = ""
    override fun allowed() = allows; override fun told() = emptySet<String>(); override fun set(notices: List<DateNotice>, name: String) { rung += notices; this.name = name }; override fun clear() { cleared++; rung += emptyList<DateNotice>() }
}
class RemindTest {
    private fun kept(days: Int?) = Answer(200, """{"daysAhead":$days,"web":true,"calendar":null}""")
    private fun desk(f: Fake, bell: Bell): Desk { f.reply("reminders", { kept(null) }, { kept(null) }, { kept(7) }, { kept(7) }, { kept(14) }); return Desk(Services(f, { f }, shelf = { MemoryShelf() }, now = { now }, bell = bell, clock = { LocalDateTime.parse("2026-12-23T12:00") }), Lang.en).also { runBlocking { it.signIn("robin@example.test", "long enough password") } } }
    @Test fun `the switch starts off, and every change sets the notices again`() = runBlocking {
        val f = Fake(); val bell = TestBell(); val d = desk(f, bell); assertFalse(d.state.value.notices); assertTrue(bell.rung.all { it.isEmpty() })
        d.notices(true); assertNull(d.state.value.error); assertTrue(d.state.value.notices); assertTrue(bell.rung.last().isNotEmpty()); assertTrue(bell.rung.last().all { it.id.endsWith("|7") }); assertEquals("""{"daysAhead":7,"web":true}""", f.asked.last { it.method == "PUT" }.body.toString())
        d.remind(14); assertTrue(bell.rung.last().all { it.id.endsWith("|14") }); val english = bell.rung.last(); d.setLang(Lang.ar); assertEquals(english.map { it.id }, bell.rung.last().map { it.id }); assertFalse(english.map { it.title } == bell.rung.last().map { it.title }); assertEquals(Words(Lang.ar)("rem.title"), bell.name)
        d.notices(false); assertFalse(bell.on); assertTrue(bell.rung.last().isEmpty())
    }
    @Test fun `a refusal puts the switch back and says so`() = runBlocking {
        val f = Fake(); val bell = TestBell(allows = false); val d = desk(f, bell); d.notices(true, allowed = false); assertFalse(d.state.value.notices); assertTrue(d.state.value.refused); assertFalse(bell.on); assertTrue(f.asked.none { it.method == "PUT" })
    }
    @Test fun `signing out and closing the account take every notice away`() = runBlocking {
        for (leave in listOf<suspend Desk.() -> Unit>({ signOut() }, { close("long enough password") })) { val bell = TestBell(); val d = desk(Fake(), bell); d.notices(true); assertTrue(bell.on); val before = bell.cleared; d.leave(); assertEquals(Phase.SIGNED_OUT, d.state.value.phase); assertFalse(bell.on); assertEquals(before + 1, bell.cleared); assertTrue(bell.rung.last().isEmpty()) }
    }
}
class HelpTest {
    private fun saved(name: String, country: String = "GB") = Answer(200, answers(country).getValue(name).toString())
    @Test fun `a suggestion is put away for its year`() = runBlocking {
        val f = Fake(); f.reply("suggestions", { saved("suggestions") }, { Answer(204, "") }); val d = desk(f); val all = d.state.value.tips!!.standing; d.putAway(all.first().id); assertEquals(all.drop(1), d.state.value.tips!!.standing); assertEquals("/v1/suggestions/${all.first().id}/away?taxYear=2026", f.asked.last().path)
    }
    @Test fun `the offered accountant is let in with a code that is shown once`() = runBlocking {
        val f = Fake(); val d = desk(f); f.reply("help", { saved("help") }, { no(409, "HELP_STEP") }, { saved("help") }, { saved("letIn") }); d.open(Page.Help); val who = d.state.value.help!!.request!!.accountant!!
        d.letIn(); assertEquals(Words(Lang.en)("err.HELP_STEP"), d.state.value.error); assertNull(d.state.value.invitation); d.letIn(); assertNotNull(d.state.value.invitation); assertEquals(HelpRequest.Step.accepted, d.state.value.help!!.request!!.state); assertEquals("""{"accountantId":"${who.id}"}""", f.asked.last().body.toString())
        d.closeHelp(); assertNull(d.state.value.help!!.request); assertNull(d.state.value.invitation)
    }
    @Test fun `a question that did not arrive is not kept to be sent later`() = runBlocking {
        val f = Fake(); val d = desk(f); f.reply("help", { throw ConnectException() }); assertFalse(d.ask(" What about VAT? ")); assertEquals(Words(Lang.en)("err.OFFLINE"), d.state.value.error); assertTrue(d.state.value.kept.isEmpty()); assertEquals("""{"question":"What about VAT?","language":"en"}""", f.asked.last().body.toString()); d.reconnected(); assertEquals(1, f.asked.count { it.path == "/v1/help" })
    }
    @Test fun `a signature names the accountant and the version, and a sample one checks nothing`() {
        val r = json.decodeFromString(RuleNotes.serializer(), """{"version":"2026.1","signed":{"name":"Sample accountant","licence":"SAMPLE-1","on":"2026-12-20","sample":true}}"""); val line = Words(Lang.en, "GB").signed(r.signed!!, r.version!!)
        assertTrue("Sample accountant" in line && "20 December 2026" in line && "2026.1" in line); assertFalse(r.checked); assertTrue(r.copy(signed = r.signed!!.copy(sample = false)).checked)
    }
}

class WordsTest {
    private val en = Words(Lang.en, "GB"); private val ar = Words(Lang.ar, "EG")
    @Test fun `amounts keep every digit, and their signs stay on the left`() { assertEquals("1,234,567.890", Words.grouped("1234567.890")); assertEquals("999", Words.grouped("999")); assertEquals("−1,000.00", Words.grouped("-1000.00")); assertEquals("12a", Words.grouped("12a")); assertEquals("\u2066−1,250.00 EGP\u2069", ar.amount(Money("1250.00", "EGP"), out = true)) }
    @Test fun `rates and years`() { assertEquals("17%", Words.percent(1700)); assertEquals("2.75%", Words.percent(275)); assertEquals("14.1%", Words.percent(1410)); assertEquals("\u20662026/27\u2069", en.taxYear(2026)); assertEquals("2026", ar.taxYear(2026)) }
    @Test fun `dates are the same day everywhere, with western digits`() { assertEquals("2 November 2026", en.date("2026-11-02")); assertEquals("November 2, 2026", Words(Lang.en, "US").date("2026-11-02")); assertTrue("2026" in ar.date("2026-11-02")); assertEquals("not a date", en.date("not a date").trim('\u2066', '\u2069')); assertTrue("14:00" in en.time("2026-11-02T12:00:00.000Z", ZoneId.of("Africa/Cairo"))) }
    @Test fun `Arabic counts its days`() { val at = "2026-12-23"; assertEquals(4, setOf(ar.daysLeft(at, "2026-12-24"), ar.daysLeft(at, "2026-12-25"), ar.daysLeft(at, "2026-12-28"), ar.daysLeft(at, "2027-01-20")).map { it.filter { c -> !c.isDigit() } }.toSet().size); assertEquals("in 98 days", en.daysLeft(at, "2027-03-31")) }
    @Test fun `a value with braces is not read as a gap`() { assertTrue("{n}" in en("line.rate", "amount" to "{n} \$1", "rate" to "2")) }
}
