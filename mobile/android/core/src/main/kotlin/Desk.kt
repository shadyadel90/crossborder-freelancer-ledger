package app.keepside.core

import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

enum class Phase { STARTING, STUCK, SIGNED_OUT, CODE, READY }
enum class Door { WELCOME, SIGN_IN, SIGN_UP, RECOVER, INVITED }
enum class Tab { HOME, LEDGER, DATES }
/** A page on top of the tabs. */
sealed interface Page {
    data object Made : Page
    data object How : Page
    data object Income : Page
    /** The way the tax is counted, and the person's own percentage. */
    data object Choice : Page
    data object Sources : Page
    /** One question to the team, and the accountant they offer. */
    data object Help : Page
    data object Add : Page
    data object Statements : Page
    /** One statement: read it, then its lines, one after the other. */
    data class Statement(val id: String) : Page
    data class Paper(val id: String) : Page
    data object ByHand : Page
    data class Saved(val lines: Int) : Page
    data class One(val entry: String) : Page
    data class Correct(val entry: String) : Page
    data class Remove(val entry: String) : Page
    data class Question(val entry: String) : Page
    data class Date(val id: String, val date: String) : Page
    data object Account : Page
    data object Password : Page
    data object Invite : Page
    data object Close : Page
    data object Csv : Page
}

data class State(
    val lang: Lang, val phase: Phase = Phase.STARTING, val door: Door = Door.WELCOME, val sample: Boolean = false, val me: Me? = null, val code: String? = null,
    val tab: Tab = Tab.HOME, val pages: List<Page> = emptyList(),
    val overview: Overview? = null, val dates: Deadlines? = null, val entries: List<Entry> = emptyList(), val older: String? = null, val statements: List<PageRow> = emptyList(), val olderStatements: String? = null,
    /** The statement that is open, and the line that a person is looking at. */
    val statement: PageDetail? = null, /** An entry that is open and not in the part of the ledger that is loaded. */ val entry: Entry? = null, val line: Line? = null, val saved: Int = 0, val paper: Paper? = null, val paperAt: Int = 1,
    val kept: List<Kept> = emptyList(), val sending: Boolean = false, val canKeep: Boolean = true,
    /** Every country for the sign-up page, and why it is not here. */ val places: List<Place>? = null, val placesProblem: String? = null, val rules: RuleNotes? = null,
    /** Missing from an older server, and then the screens leave that part out. */ val tips: Suggestions? = null, val help: Help? = null, val reminders: Reminders? = null,
    /** Whether this phone gives notices of the dates, and whether Android refused them just now. */ val notices: Boolean = false, val refused: Boolean = false,
    val invitation: Invitation? = null, val loaded: Boolean = false, val offline: Boolean = false, val busy: Boolean = false, val reading: Boolean = false, val note: String? = null, val error: String? = null,
) {
    val words get() = Words(lang, me?.country)
    val isOwner get() = me?.role == Role.owner
    val page get() = pages.lastOrNull()
}

/** What differs between the phone, the sample and a test. */
class Services(
    val server: Server?, val sample: (String) -> Server, val saveSession: (Session?) -> Unit = {}, val session: () -> Session? = { null },
    /** One shelf for each person. Null when the phone cannot keep a page safely. */
    val shelf: (email: String) -> Shelf?, val saveLang: (Lang) -> Unit = {}, val now: () -> Instant = Instant::now,
    val bell: Bell = NoBell, /** The clock on the wall, for the notices. */ val clock: () -> LocalDateTime = LocalDateTime::now,
)

/** Everything the app knows and does, without a single view. Runs on one thread, so nothing here is locked. */
class Desk(private val s: Services, lang: Lang) {
    private val flow = MutableStateFlow(State(lang))
    val state: StateFlow<State> = flow.asStateFlow()
    private val st get() = flow.value
    private val w get() = st.words
    private var api: Api? = null
    private var outbox: Outbox? = null
    private inline fun set(f: (State) -> State) = flow.update(f)
    /** Without an address, only the sample can be opened. */
    val hasServer get() = s.server != null
    val today: LocalDate get() = day(st.overview?.today) ?: LocalDate.now()

    // Signing in

    suspend fun start() {
        val kept = if (s.server == null) null else try { s.session() } catch (_: Exception) { set { it.copy(phase = Phase.STUCK, error = w("auth.locked")) }; return }
        if (kept == null) { quiet(); set { it.copy(phase = Phase.SIGNED_OUT) }; return } // the sample of the last time may have left notices
        val a = Api(s.server!!, kept, s.now) { runCatching { s.saveSession(it) } }; api = a
        if (kept.unsavedCode != null) set { it.copy(phase = Phase.CODE, code = kept.unsavedCode) } else enter(a)
    }
    fun go(door: Door) = set { it.copy(door = door, error = null, note = null) }
    /** Asked once. The form stays as it is when this does not work, and the list says why. */
    suspend fun loadPlaces() {
        if (st.places != null) return; val server = s.server ?: return; set { it.copy(placesProblem = null) }
        try { val all = Doors(server).countries(); set { it.copy(places = all) } } catch (e: ApiError) { set { it.copy(placesProblem = w.problem(e)) } }
    }
    suspend fun signIn(email: String, password: String) = begin(email) { it.signIn(email.trim(), password) }
    suspend fun signUp(email: String, password: String, name: String, country: String) = begin(email) { it.signUp(email.trim(), password, name.trim(), country) }
    suspend fun recover(email: String, code: String, password: String) = begin(email) { it.recover(email.trim(), code.trim(), password) }
    suspend fun accept(code: String, email: String, password: String, name: String) = begin(email) { it.accept(code.trim(), email.trim(), password, name.trim()) }
    private suspend fun begin(email: String, open: suspend (Doors) -> Issued) = busy {
        val issued = open(Doors(s.server ?: return@busy)); val session = Session(issued.token, issued.expiresAt, email.trim(), unsavedCode = issued.recoveryCode)
        runCatching { s.saveSession(session) } // without the store the session still works until the app closes. Failing here would throw away a code that the server will not show again.
        val a = Api(s.server!!, session, s.now) { runCatching { s.saveSession(it) } }; api = a
        if (issued.recoveryCode != null) set { it.copy(phase = Phase.CODE, code = issued.recoveryCode) } else enter(a)
    }
    suspend fun codeIsSaved() { val a = api ?: return; a.remember { it.copy(unsavedCode = null) }; set { it.copy(code = null, phase = Phase.STARTING) }; enter(a) }
    /** The sample: invented people on a server inside the app. */
    suspend fun openSample(country: String, role: Role = Role.owner) = busy {
        leave(null); val server = s.sample(country); val issued = Doors(server).signIn(role.name, "sample"); val a = Api(server, Session(issued.token, issued.expiresAt, role.name), { SAMPLE_NOW }) {}; api = a
        set { it.copy(sample = true) }; enter(a)
    }
    private suspend fun enter(a: Api) = guard {
        val me = a.session.me ?: a.me(); if (a !== api) return@guard; a.remember { it.copy(me = me) }
        val shelf = if (st.sample) MemoryShelf() else runCatching { s.shelf(a.session.email) }.getOrNull(); outbox = shelf?.let { Outbox(it, a, s.now) }
        set { it.copy(me = me, phase = Phase.READY, canKeep = shelf != null, kept = shelf?.all().orEmpty(), tab = Tab.HOME, pages = emptyList()) }
        refresh(); send(false)
    }
    /** Pages that were not sent stay on the phone, for when the same person signs in again. */
    suspend fun signOut() { val a = api; leave(null); a?.end() }
    private fun leave(note: String?) {
        if (!st.sample) runCatching { s.saveSession(null) }
        quiet()
        api = null; outbox = null; flow.value = State(st.lang, Phase.SIGNED_OUT, places = st.places, note = note, busy = st.busy)
    }
    suspend fun setLang(lang: Lang) { if (lang == st.lang) return; s.saveLang(lang); set { it.copy(lang = lang, note = null, error = null) }; ring() }

    /** Runs one piece of work and says what went wrong. An answer to somebody who has signed out is dropped. */
    private suspend inline fun guard(work: () -> Unit) {
        val mine = api
        try { work() } catch (e: CancellationException) { throw e } catch (e: ApiError) {
            when { mine != null && mine !== api -> {}; e.endsSession && api != null -> leave(w("auth.ended")); st.phase == Phase.STARTING -> set { it.copy(phase = Phase.STUCK, error = w.problem(e), offline = e.isOffline) }; else -> set { it.copy(error = w.problem(e), offline = it.offline || e.isOffline) } }
        }
    }
    private suspend inline fun busy(work: () -> Unit) { if (st.busy) return; set { it.copy(busy = true, error = null, note = null) }; try { guard(work) } finally { set { it.copy(busy = false) } } }

    // Moving about

    fun show(tab: Tab) = set { it.copy(tab = tab, pages = emptyList(), statement = null, line = null, error = null, note = null) }
    suspend fun open(page: Page) {
        set { it.copy(pages = it.pages + page, error = null, note = null, invitation = null) }
        when (page) {
            is Page.Statement -> { set { it.copy(statement = null, line = null, saved = 0) }; loadStatement(page.id) }
            is Page.Paper -> { set { it.copy(paper = null, paperAt = 1) }; loadPaper(page.id, 1) }
            Page.ByHand -> set { it.copy(line = Line.byHand(it.me!!.homeCurrency)) }
            is Page.One -> loadEntry()
            is Page.Correct -> set { it.copy(line = entry(page.entry)?.let(Line::fixing)) }
            Page.Made -> loadRules()
            Page.Help -> guard { loadHelp() }
            Page.Statements -> guard { val p = api!!.pages(); set { it.copy(statements = p.documents, olderStatements = p.next) } }
            else -> {}
        }
    }
    /** One step back: out of a question, then out of the page. Returns false when there is nothing to go back from. */
    fun back(): Boolean {
        if (st.phase != Phase.READY) { if (st.phase == Phase.SIGNED_OUT && st.door != Door.WELCOME) { go(Door.WELCOME); return true }; return false }
        val l = st.line; val p = st.page
        if (l != null && (p is Page.Statement || p is Page.Correct || p == Page.ByHand)) stepBack(l)?.let { back -> set { it.copy(line = back) }; return true }
        if (p == null) { if (st.tab == Tab.HOME) return false; show(Tab.HOME); return true }
        // The statement stays while something is open on top of it, and so does its question while the person looks at the paper.
        val under = st.pages.dropLast(1); val on = under.lastOrNull() is Page.Statement
        set { it.copy(pages = under, statement = if (under.any { x -> x is Page.Statement }) it.statement else null, line = if (on && p is Page.Paper) it.line else null, error = null, note = null, invitation = null) }
        return true
    }
    private fun stepBack(l: Line): Line? = when {
        l.alike.isNotEmpty() -> l.copy(alike = emptyList(), problem = null)
        l.fixes != null -> if (l.editing) null else l.copy(asking = null, editing = true, confirmed = null, problem = null)
        l.confirmed != null -> l.copy(confirmed = null, problem = null, editing = false)
        l.asking != null && l.byHand && !l.answered(Field.DESCRIPTION) -> Field.entries.takeWhile { it != l.asking }.lastOrNull()?.let { l.copy(asking = it, problem = null) }
        l.asking != null && (l.byHand || l.missing() == null) -> l.copy(asking = null, editing = true, problem = null)
        l.editing -> l.ask()
        else -> null
    }

    // Lists

    suspend fun refresh() {
        val a = api ?: return; if (st.me == null) return
        try {
            coroutineScope {
                val o = async { a.overview() }; val e = async { a.entries() }; val d = async { a.deadlines() }
                val (over, list, dates) = Triple(o.await(), e.await(), d.await()); if (a !== api) return@coroutineScope
                set { it.copy(overview = over, entries = list.entries, older = list.next, dates = dates, loaded = true, offline = false) }; loadEntry(); loadMore(a)
            }
        } catch (e: ApiError) { if (a !== api) return; if (e.endsSession) leave(w("auth.ended")) else set { it.copy(offline = e.isOffline, error = if (it.loaded) it.error else w.problem(e)) } }
    }
    /** The ledger is loaded from its newest end. An older entry that is open, from a statement or further down, is fetched by itself. */
    private suspend fun loadEntry() {
        val id = when (val p = st.page) { is Page.One -> p.entry; is Page.Correct -> p.entry; is Page.Remove -> p.entry; is Page.Question -> p.entry; else -> null } ?: return
        if (st.entries.none { it.entryId == id }) guard { val e = api!!.entry(id); set { it.copy(entry = e) } }
    }
    /** What was loaded last stays on the screen, and says so, until the network is back. */
    suspend fun reconnected() { if (st.phase == Phase.STUCK) { set { it.copy(phase = Phase.STARTING, error = null) }; start(); return }; if (st.phase != Phase.READY) return; send(true); refresh() }
    suspend fun retry() { set { it.copy(error = null) }; if (st.phase == Phase.READY) refresh() else { set { it.copy(phase = Phase.STARTING) }; start() } }
    suspend fun loadOlder() = guard { val p = api!!.entries(st.older ?: return); set { it.copy(entries = (it.entries + p.entries).distinctBy { e -> e.entryId }, older = p.next) } }
    suspend fun loadOlderStatements() = guard { val p = api!!.pages(st.olderStatements ?: return); set { it.copy(statements = (it.statements + p.documents).distinctBy { d -> d.documentId }, olderStatements = p.next) } }

    // Suggestions, and asking an accountant

    /** What an older server does not have. Without it the rest of the screens still stand. */
    private suspend fun loadMore(a: Api) = coroutineScope {
        val t = async { optional { a.suggestions() } }; val r = async { optional { a.reminders() } }; val (tips, reminders) = t.await() to r.await(); if (a !== api) return@coroutineScope
        set { it.copy(tips = tips ?: it.tips, reminders = reminders ?: it.reminders) }; ring()
    }
    private suspend fun <T> optional(ask: suspend () -> T): T? = try { ask() } catch (e: ApiError) { if (e.endsSession) throw e; null }
    /** Out of sight for this tax year. */
    suspend fun putAway(id: String) = busy { val tips = st.tips ?: return@busy; api!!.putAway(id, tips.taxYear); set { it.copy(tips = tips.copy(suggestions = tips.suggestions.map { x -> if (x.id == id) x.copy(away = true) else x }), note = w("tip.gone")) } }
    private suspend fun loadHelp() { val h = api!!.help(); set { it.copy(help = h) } }
    /** The question goes to the team and nowhere else. Without a connection it is not kept to be sent later. Gives whether it arrived. */
    suspend fun ask(question: String): Boolean { var sent = false; busy { current { val h = api!!.ask(question.trim(), st.lang); set { it.copy(help = h) }; sent = true } }; return sent }
    /** Lets in the accountant who is on the screen. The code is shown once, and nothing is sent to anyone. */
    suspend fun letIn() = busy { current { val r = st.help?.request ?: return@busy; val i = api!!.letIn(r.id, r.accountant?.id ?: return@busy); set { it.copy(invitation = i, help = it.help?.copy(request = r.copy(state = HelpRequest.Step.accepted))) } } }
    suspend fun decline() = busy { current { val r = st.help?.request ?: return@busy; api!!.decline(r.id, r.accountant?.id ?: return@busy); loadHelp() } }
    suspend fun closeHelp() = busy { current { val r = st.help?.request ?: return@busy; api!!.closeHelp(r.id); set { it.copy(invitation = null, help = it.help?.copy(request = null)) } } }
    /** The team works on the same request, so a refusal means that the screen is old. */
    private suspend inline fun current(work: () -> Unit) = try { work() } catch (e: ApiError) { if (e.code in setOf("HELP_STEP", "ONE_REQUEST", "NOT_FOUND")) optional { loadHelp() }; throw e }

    // Notices on this phone

    /** `allowed` is what Android said when it was asked, right after the person turned the switch on. */
    suspend fun notices(on: Boolean, allowed: Boolean = true) = busy {
        set { it.copy(refused = false) }; if (!on) { s.bell.on = false; ring(); return@busy }
        if (!allowed) { set { it.copy(refused = true) }; return@busy }
        if (st.reminders?.daysAhead == null) saveDays(NoticePlan.USUAL); s.bell.on = true; ring()
    }
    suspend fun remind(daysAhead: Int) = busy { saveDays(daysAhead); ring() }
    /** The choice of the web app is read right before, and goes back as it is. */
    private suspend fun saveDays(n: Int) { val a = api!!; val r = a.remind(n, a.reminders().web); if (a !== api) throw ApiError("SIGN_IN"); set { it.copy(reminders = r) } }
    /** Sets every notice again, from the dates that are here. Before they are here, what was set the last time stays. */
    private fun ring() {
        if (st.phase != Phase.READY) return; val bell = s.bell; val on = bell.on && bell.allowed(); set { it.copy(notices = on, refused = it.refused || (bell.on && !on)) }
        if (!on) bell.set(emptyList(), "") else { val d = st.dates ?: return; val r = st.reminders ?: return; bell.set(NoticePlan.of(d.deadlines, r.daysAhead, w, s.clock(), bell.told()), w("rem.title")) }
    }
    /** Whoever signs in next starts with the switch off. */
    private fun quiet() { s.bell.on = false; s.bell.clear() }

    // How the tax is counted

    /** Where the rules come from. A server that does not have them yet refuses, and then the screen leaves that part out. */
    private suspend fun loadRules() { val a = api ?: return; try { val r = a.rules(); if (a === api) set { it.copy(rules = r) } } catch (e: ApiError) { if (a === api) { if (e.endsSession) leave(w("auth.ended")) else set { it.copy(offline = it.offline || e.isOffline) } } } }
    /** The server keeps the choice and answers with the new figure. With neither, it goes back to the first way. */
    suspend fun choose(scheme: String? = null, percent: String? = null) = busy {
        val year = st.overview?.setAside?.taxYear ?: return@busy
        val s = try { api!!.choose(year, scheme, percent?.let { Typed.number(it) }) } catch (e: ApiError) { throw if (e.code == "BAD_REQUEST") ApiError("BAD_PERCENT", e.status) else e }
        set { it.copy(overview = it.overview?.copy(setAside = s), pages = if (it.page == Page.Choice) it.pages.dropLast(1) else it.pages) }
    }

    // A page of paper

    /** Written to the phone first, and only then sent, so a lost signal never loses a photo. Then it is read, and a person looks at every line. */
    suspend fun add(bytes: ByteArray, name: String = nameFor(bytes)) {
        val box = outbox ?: return set { it.copy(error = w("docs.notsaved")) }
        if (bytes.size > UPLOAD_LIMIT) return set { it.copy(error = w.problem(ApiError("TOO_LARGE"))) }
        val item = try { box.add(bytes, name) } catch (_: Exception) { return set { it.copy(error = w("docs.notsaved")) } }
        set { it.copy(kept = box.all(), pages = it.pages.filter { p -> p != Page.Add }, error = null, note = null) }
        val id = send(true)[item.key]
        if (id != null) { open(Page.Statement(id)); if (st.statement?.reading == null) read() }
        else if (box.all().any { it.key == item.key && it.refusal != null }) set { it.copy(error = w.problem(ApiError(box.all().first { k -> k.key == item.key }.refusal!!))) }
        else if (st.page == null) open(Page.Statements)
    }
    fun couldNotOpen(key: String) = set { it.copy(error = w(key)) }
    /** The sample has statements of its own, so nobody has to photograph one. */
    suspend fun addSample() = busy { val id = try { api!!.upload(ByteArray(0), "sample") } catch (e: ApiError) { if (e.code != "NOT_FOUND") throw e; null }; if (id == null) { set { it.copy(note = w("sample.no")) }; return@busy }; open(Page.Statement(id)); read() }
    suspend fun send(everything: Boolean): Map<String, String?> {
        val box = outbox ?: return emptyMap(); val a = api; if (box.all().none { it.refusal == null }) return emptyMap()
        var taken = emptyMap<String, String?>(); set { it.copy(sending = true) }
        try { guard { taken = box.send(everything) } } finally { if (a === api) set { it.copy(sending = false, kept = box.all()) } }
        if (taken.isNotEmpty() && a === api) { refresh(); if (st.page == Page.Statements) guard { val p = api!!.pages(); set { it.copy(statements = p.documents, olderStatements = p.next) } } }
        return taken
    }
    fun drop(key: String) { val box = outbox ?: return; box.remove(key); set { it.copy(kept = box.all()) } }

    private suspend fun loadStatement(id: String) = guard { val d = api!!.page(id); if (st.page == Page.Statement(id)) set { it.copy(statement = d, line = next(d), statements = listed(it.statements, d)) } }
    /** The list under a statement says what has been done with it since. */
    private fun listed(all: List<PageRow>, d: PageDetail) = all.map { if (it.documentId == d.documentId) it.copy(lines = d.reading?.lines?.size, done = d.reading?.lines?.count { l -> l.entryId != null }) else it }
    /** The next line that nobody has put in the ledger. */
    private fun next(d: PageDetail, after: Int = -1): Line? { val r = d.reading ?: return null; if (!st.isOwner) return null; val left = r.lines.withIndex().filter { it.value.entryId == null }; val (i, p) = left.firstOrNull { it.index > after } ?: left.firstOrNull() ?: return null; return Line.of(p, r.extractionId, i, r.lines.size, st.me!!.homeCurrency) }
    /** The reader copies lines from the page. It saves no entry, and has no way to. */
    suspend fun read() {
        val id = (st.page as? Page.Statement)?.id ?: return; if (st.reading) return; set { it.copy(reading = true, error = null) }
        try { guard { api!!.extract(id); loadStatement(id); refresh() } } finally { set { it.copy(reading = false) } }
    }
    suspend fun loadPaper(id: String, n: Int) = guard { val p = api!!.paper(id, n); if (st.page == Page.Paper(id)) set { it.copy(paper = p, paperAt = n) } }

    // One line, looked at by a person

    fun line(f: Line.() -> Line) = set { it.copy(line = it.line?.change(f), error = null) }
    fun askFor(field: Field) = set { it.copy(line = it.line?.copy(asking = field, editing = false, problem = null)) }
    fun edit() = set { it.copy(line = it.line?.copy(editing = true, asking = null, confirmed = null, problem = null, alike = emptyList())) }
    /** From a question to the next one, and from the last one to "Is this right?". */
    suspend fun answer() { val l = st.line ?: return; val asked = l.asking; if (asked == Field.RATE || asked == Field.REASON) { set { it.copy(line = l.copy(asking = null)) }; confirm() } else set { it.copy(line = if (l.fixes != null) l.copy(asking = null, editing = true, problem = null) else l.ask()) } }
    /** Looks for a published rate while the person can already type. Without one, or without an answer, nothing is said. One for another day or currency is dropped. */
    suspend fun findRate() {
        val a = api ?: return; val l = st.line ?: return; if (st.sample || l.offer != null || !l.wantsOffer) return
        val found = try { a.offer(l.currency ?: return, l.home, l.date.toString()) } catch (_: ApiError) { null }
        if (found == null || day(found.day) == null || a !== api) return
        set { it.copy(line = it.line?.let { now -> if (now.key == l.key && now.currency == l.currency && now.date == l.date) now.copy(offer = found) else now }) }
    }
    fun takeRate() = set { it.copy(line = it.line?.let { l -> l.offer?.let(l::take) ?: l }, error = null) }
    /** Asks the server what the entry would do. Nothing is stored. */
    suspend fun confirm() = line { l -> if (!l.changed) return@line l.copy(asking = null, editing = true, problem = ApiError("NOTHING_CHANGED")); val input = l.input(); val p = api!!.preview(input); l.copy(confirmed = Line.Confirmed(input, p), problem = null, asking = null, editing = false) }
    /** The only way into the ledger for a line. It sends exactly what the person confirmed, and there is no call to it outside a press. */
    suspend fun lock() { if (st.line?.alike?.isEmpty() == true) save(null) }
    /** It is the payment of this entry. Nothing is added, and an entry that was being corrected is removed. */
    suspend fun same(entry: String) { if (st.line?.alike.orEmpty().any { it.entryId == entry }) save(Said.Same(entry)) }
    /** It is another payment. The answer names every entry the person was shown. */
    suspend fun another() { val l = st.line ?: return; if (l.alike.isNotEmpty()) save(Said.Another((l.others + l.alike.map { it.entryId }).distinct())) }
    private suspend fun save(said: Said?) {
        val fixes = st.line?.also { if (it.confirmed == null || it.settled) return }?.fixes; var done = false; var id: String? = null
        line { l ->
            val c = l.confirmed!!; val now = Line.Sent(c.input, said); val asked = if (said is Said.Another) l.copy(others = said.entries) else l
            try {
                if (fixes == null) id = (if (l.byHand) api!!.add(c.input, l.key, said) else api!!.lock(c.input, l.extraction!!, l.index, said)).entryId
                // A correction whose answer was lost may be in the ledger. Removing the old entry would then say "removed" while the new one counts.
                else if (said is Said.Same && l.unanswered.let { it != null && it.said !is Said.Same } && made(fixes.entryId) != null) { refresh(); throw ApiError("FIRST_SAVED") }
                else if (said is Said.Same) { api!!.remove(fixes.entryId, w("same.reason")); id = said.entry }
                else id = api!!.correct(fixes, c.input, said).entryId
                done = true; l.copy(settled = true)
            } catch (e: ApiError) {
                // The first try arrived. Its figures are in the ledger, so nothing else may be shown as saved.
                val first = if (l.unanswered != null && e.status == 409) arrived(l, e) else null
                if (first != null) { if (l.unanswered != now) { refresh(); throw if (e.code == "ALREADY_VOIDED") e else ApiError("FIRST_SAVED") }; id = if (said is Said.Same) said.entry else first.entry; done = true; l.copy(settled = true) }
                else if (e.code == "SAME_PAYMENT" && e.alike.isNotEmpty()) asked.copy(alike = e.alike, unanswered = null, problem = null)
                else if (e.mayHaveHappened) asked.copy(unanswered = l.unanswered ?: now, problem = e) else throw e
            }
        }
        if (!done) return
        val repeats = said is Said.Same; val saved = if (repeats) st.saved else st.saved + 1; set { it.copy(saved = saved) }; refresh()
        if (fixes != null) { if (st.page == Page.Correct(fixes.entryId)) shown(2, id, if (repeats) w("ledger.removed") else null); return }
        if (repeats && st.page == Page.ByHand) return shown(1, id, w("line.repeat"))
        if (repeats) set { it.copy(note = w("line.repeat")) }
        val p = st.page as? Page.Statement ?: return set { it.copy(line = null, pages = it.pages.dropLast(1) + Page.Saved(1), saved = 0) }
        // The line is saved. If the next one cannot be fetched, the button that saved it must not stand there again.
        val at = st.line?.index ?: -1; var found = false; guard { val d = api!!.page(p.id); set { it.copy(statement = d, line = next(d, at), statements = listed(it.statements, d)) }; found = true }
        if (st.phase != Phase.READY) return; if (!found) set { it.copy(line = null) }
        if (st.line == null) set { it.copy(pages = it.pages.dropLast(1) + Page.Saved(saved), saved = 0) }
    }
    /** The entry that replaced this one, looked for in the whole ledger, since the replacement of an old entry can be far down the list. */
    private suspend fun made(from: String): String? { var before: String? = null; do { val p = api!!.entries(before); p.entries.find { it.correctsEntryId == from }?.let { return it.entryId }; before = p.next } while (before != null); return null }
    private class Arrived(val entry: String?)
    /** What a try that got no answer left behind, or null when it left nothing. A correction has no key, so the ledger is asked for it. */
    private suspend fun arrived(l: Line, e: ApiError): Arrived? = when {
        l.fixes == null -> if (e.code == "ALREADY_DONE") Arrived(null) else null
        e.code == "ALREADY_VOIDED" -> if (l.unanswered?.said is Said.Same) Arrived(null) else null
        else -> made(l.fixes.entryId)?.let(::Arrived)
    }
    /** Opens the entry that holds the payment now, in place of the pages that led there. */
    private suspend fun shown(pages: Int, id: String?, note: String?) { set { it.copy(line = null, saved = 0, pages = it.pages.dropLast(pages) + listOfNotNull(id?.let(Page::One)), note = note) }; loadEntry() }
    private suspend fun line(work: suspend (Line) -> Line) {
        val l = st.line ?: return; if (st.busy) return; set { it.copy(busy = true, error = null, note = null) }
        try { val done = try { work(l) } catch (e: ApiError) { if (e.endsSession) throw e; l.refused(e) }; set { it.copy(line = if (it.line?.key == l.key) done else it.line) } } catch (_: ApiError) { leave(w("auth.ended")) } finally { set { it.copy(busy = false) } }
    }
    fun finish(tab: Tab) = show(tab)

    // The ledger

    fun entry(id: String) = st.entries.find { it.entryId == id } ?: st.entry?.takeIf { it.entryId == id }
    /** For an entry that should not be there. It stays in the list with the reason, and no longer counts. One that is removed already is what the person asked for. */
    suspend fun remove(id: String, reason: String) = busy {
        if (reason.isBlank()) return@busy; try { api!!.remove(id, reason.trim()) } catch (e: ApiError) { if (e.code != "ALREADY_VOIDED") throw e }
        refresh(); set { it.copy(pages = if (it.page == Page.Remove(id)) it.pages.dropLast(1) else it.pages, note = w("ledger.removed")) }
    }
    /** An accountant's look at an entry. A question needs its words. */
    suspend fun check(id: String, question: String?) = busy { api!!.check(id, question?.trim()); refresh(); if (st.page is Page.Question) set { it.copy(pages = it.pages.dropLast(1)) } }
    suspend fun csv(): ByteArray? { var file: ByteArray? = null; busy { file = api!!.csv() }; return file }

    // The account

    suspend fun invite() = busy { val i = api!!.invite(); set { it.copy(invitation = i) } }
    suspend fun changePassword(current: String, fresh: String) = busy { mine { api!!.changePassword(current, fresh) }; set { it.copy(pages = it.pages.dropLast(1), note = w("account.password.done")) } }
    suspend fun close(password: String) = busy { mine { api!!.close(password) }; runCatching { outbox?.clear() }; leave(null) }

    /** The server uses one code for a wrong sign-in and for a wrong password of somebody who is signed in. */
    private inline fun mine(work: () -> Unit) = try { work() } catch (e: ApiError) { throw if (e.code == "WRONG_SIGN_IN") ApiError("WRONG_PASSWORD", e.status) else e }

    companion object { /** The clock of the sample stands still on this day. */ val SAMPLE_NOW: Instant = Instant.parse("2026-12-23T10:00:00Z") }
}
