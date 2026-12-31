package app.keepside.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import app.keepside.core.*
import app.keepside.core.Page
import app.keepside.core.State
import app.keepside.core.Words.Companion.natural
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** What only the phone can do. */
interface Phone { fun photograph(); fun pickPicture(); fun pickFile(); fun openLink(url: String); fun share(csv: ByteArray); fun shareText(text: String); fun askForNotices() }

/** What a screen may touch: the state it draws, the desk that changes it, and the phone. */
class Ui(val desk: Desk, val st: State, val phone: Phone, private val scope: CoroutineScope) {
    val w = st.words
    fun go(work: suspend Desk.() -> Unit) { scope.launch { desk.work() } }
    fun open(page: Page) = go { open(page) }
    fun back() { desk.back() }
    fun otherLang() = go { setLang(if (st.lang == Lang.ar) Lang.en else Lang.ar) }
    val otherLangName get() = if (st.lang == Lang.ar) "English" else "العربية"
}

@Composable fun Look(lang: Lang, font: FontFamily, still: Boolean, dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) =
    CompositionLocalProvider(LocalPalette provides if (dark) Dark else Light, LocalFont provides font, LocalStill provides still, LocalLayoutDirection provides if (lang == Lang.ar) LayoutDirection.Rtl else LayoutDirection.Ltr, content = content)

@Composable fun App(desk: Desk, st: State, phone: Phone, scope: CoroutineScope) {
    val ui = Ui(desk, st, phone, scope)
    Turn(ui, { x -> x.st.let { s -> listOf(s.phase, s.door, s.tab, s.pages, s.lang, s.loaded, s.reading, s.statement?.reading == null, s.line?.index, s.line?.asking, s.line?.editing, s.line?.confirmed != null, s.line?.alike?.map { it.entryId }) } }) { x ->
        when (x.st.phase) {
            Phase.STARTING -> Screen(null, "", middle = true) { Spinner() }
            Phase.STUCK -> Screen(null, "", middle = true, actions = { MainButton(x.w("common.retry"), tag = "retry") { x.go { retry() } }; QuietButton(x.w("account.signout")) { x.go { signOut() } } }) { Badge(Glyph.Offline, true); Gap(24); Title(x.st.error ?: x.w("err.FAILED")) }
            Phase.SIGNED_OUT -> x.Doorway()
            Phase.CODE -> x.RecoveryCode()
            Phase.READY -> when (val page = x.st.page) {
                null -> when (x.st.tab) { Tab.HOME -> x.Home(); Tab.LEDGER -> x.Ledger(); Tab.DATES -> x.Dates() }
                Page.Made -> x.Made(); Page.How -> x.How(); Page.Income -> x.Income(); Page.Choice -> x.Choice(); Page.Sources -> x.Sources(); Page.Help -> x.HelpPage(); Page.Add -> x.AddWays(); Page.Statements -> x.Statements()
                is Page.Statement -> x.Statement(); is Page.Paper -> x.PaperView(page.id); Page.ByHand -> x.st.line?.let { l -> x.LineView(l) } ?: Unit; is Page.Saved -> x.Saved(page.lines)
                is Page.One -> x.OneEntry(page.entry); is Page.Correct -> x.st.line?.let { l -> x.LineView(l) } ?: Unit; is Page.Remove -> x.Remove(page.entry); is Page.Question -> x.Question(page.entry); is Page.Date -> x.OneDate(page)
                Page.Account -> x.Account(); Page.Password -> x.Password(); Page.Invite -> x.Invite(); Page.Close -> x.Close(); Page.Csv -> x.Csv()
            }
        }
    }
}

internal val START = TextAlign.Start
private val plainKeys = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, keyboardType = KeyboardType.Email, imeAction = ImeAction.Next)
private val codeKeys = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, autoCorrectEnabled = false, imeAction = ImeAction.Next)
private val secretKeys = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false, imeAction = ImeAction.Done)

// Before somebody is signed in

@Composable fun Ui.Doorway() {
    var picking by rememberSaveable { mutableStateOf(!desk.hasServer) }
    when {
        st.door != Door.WELCOME -> Enter()
        picking -> Screen(if (desk.hasServer) ({ picking = false }) else null, w("back"), actions = { QuietButton(otherLangName, tag = "lang") { otherLang() } }) {
            Gap(24); Sheet(); Gap(32); Title(w(if (desk.hasServer) "sample.title" else "app.name")); Gap(8); Quiet(w("sample.why")); Gap(32); Notice(st.error, st.note)
            if (st.busy) Spinner() else Rows(SAMPLE_COUNTRIES) { x -> LinkRow(w.country(x), tag = "sample.$x") { go { openSample(x) } } }
        }
        else -> Screen(null, "", middle = true, actions = { MainButton(w("in.go"), tag = "door.in") { desk.go(Door.SIGN_IN) }; QuietButton(w("sample.title"), tag = "sample") { picking = true }; QuietButton(otherLangName, tag = "lang") { otherLang() } }) {
            Sheet(); Gap(32); Title(w("app.name")); Gap(8); Quiet(w("over.fresh")); Gap(32); Notice(st.error, st.note); if (st.note != null) Gap(16)
            Rows(listOf(Door.SIGN_UP to "up.title", Door.INVITED to "auth.invited")) { (door, text) -> LinkRow(w(text), tag = "door.$door") { desk.go(door) } }
        }
    }
}
@Composable private fun Ui.Enter() {
    val door = st.door; var email by rememberSaveable { mutableStateOf("") }; var name by rememberSaveable { mutableStateOf("") }; var code by rememberSaveable { mutableStateOf("") }; var password by remember { mutableStateOf("") }; var country by rememberSaveable { mutableStateOf<String?>(null) }; var choosing by rememberSaveable { mutableStateOf(false) }
    if (door == Door.SIGN_UP) LaunchedEffect(Unit) { desk.loadPlaces() }
    if (door == Door.SIGN_UP && choosing) { Countries(country, { choosing = false }) { country = it; choosing = false }; return }
    val fresh = door != Door.SIGN_IN
    val ready = !st.busy && Typed.isEmail(email) && (if (fresh) Typed.isNewPassword(password) else password.isNotEmpty()) && (door != Door.SIGN_UP || country != null) && (door !in setOf(Door.SIGN_UP, Door.INVITED) || name.isNotBlank()) && (door !in setOf(Door.RECOVER, Door.INVITED) || code.isNotBlank())
    fun enter() { if (ready) go { when (door) { Door.SIGN_IN -> signIn(email, password); Door.SIGN_UP -> signUp(email, password, name, country!!); Door.RECOVER -> recover(email, code, password); else -> accept(code, email, password, name) } } }
    val (title, send) = when (door) { Door.SIGN_IN -> "in.title" to "in.go"; Door.SIGN_UP -> "up.title" to "up.go"; Door.RECOVER -> "back.title" to "back.go"; else -> "join.title" to "join.go" }
    Screen(::back, w("back"), actions = { MainButton(w(send), ready, "enter", ::enter); if (door == Door.SIGN_IN) QuietButton(w("in.forgot")) { desk.go(Door.RECOVER) } }) {
        Title(w(title), START); if (fresh) { Gap(8); Quiet(w(when (door) { Door.SIGN_UP -> "auth.nomail"; Door.RECOVER -> "auth.recover.note"; else -> "join.why" }), align = START) }; Gap(24)
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Notice(st.error, st.note)
            if (door == Door.INVITED || door == Door.RECOVER) Field(code, { code = it }, w(if (door == Door.INVITED) "join.code" else "back.code"), tag = "code", latin = true, keyboard = codeKeys)
            if (door == Door.SIGN_UP || door == Door.INVITED) Field(name, { name = it }, w("up.name"), tag = "name", keyboard = KeyboardOptions(imeAction = ImeAction.Next))
            Field(email, { email = it }, w("in.email"), tag = "email", latin = true, keyboard = plainKeys)
            Field(password, { password = it }, w(if (door == Door.RECOVER) "back.password" else "in.password"), tag = "password", secret = true, latin = true, keyboard = secretKeys, onDone = ::enter); if (fresh) Small(w("up.password.hint"))
            if (door == Door.SIGN_UP) { Small(w("up.country")); Rows(listOf(country)) { x -> LinkRow(if (x == null) w("up.place") else w.country(x), st.places?.find { it.code == x }?.let { w.level(it.level) }?.ifEmpty { null }, tag = "country") { choosing = true } }; Small(w("up.country.hint")) }
        }
    }
}
/** Every country by its name in the language of the app, with how far its rules are. */
@Composable private fun Ui.Countries(chosen: String?, onBack: () -> Unit, onPick: (String) -> Unit) {
    var typed by rememberSaveable { mutableStateOf("") }; val all = remember(st.places, st.lang) { w.places(st.places.orEmpty()) }; val found = remember(all, typed) { w.find(all, typed) }
    BackHandler(onBack = onBack)
    ListScreen(onBack, w("back"), found, { it.place.code }, head = { Title(w("up.country"), START); Gap(16); Field(typed, { typed = it }, "", w("up.find"), "find", keyboard = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Search)); Gap(16) }, none = {
        val problem = st.placesProblem
        if (st.places != null) Quiet(w("up.nofind")) else if (problem != null) { Notice(problem, null); Gap(16); QuietButton(w("common.retry"), tag = "retry") { go { loadPlaces() } } } else Spinner()
    }) { x -> ChoiceRow(x.name, chosen == x.place.code, "country.${x.place.code}", w.level(x.place.level), Words.ltr(x.place.currency)) { onPick(x.place.code) } }
}
@Composable fun Ui.RecoveryCode() = Screen(null, "", middle = true, actions = { MainButton(w("code.saved"), !st.busy, "code.saved") { go { codeIsSaved() } } }) {
    Title(w("code.title")); Gap(8); Quiet(w("code.why")); Gap(32); Card { Box(Modifier0.padding(vertical = 24.dp), androidx.compose.ui.Alignment.Center) { androidx.compose.foundation.text.selection.SelectionContainer { Txt(Words.ltr(st.code.orEmpty()), Modifier0, Type.Title, align = TextAlign.Center) } } }
}
internal val Modifier0 = androidx.compose.ui.Modifier.fillMaxWidth()

// Home

@Composable internal fun Ui.Bar() = BottomBar(listOf(Triple(Tab.HOME, Glyph.Home, "nav.overview"), Triple(Tab.LEDGER, Glyph.Book, "nav.ledger"), Triple(Tab.DATES, Glyph.Dates, "nav.calendar")).map { (tab, glyph, text) -> Tabbed(glyph, w(text), "tab.$tab", st.tab == tab) { desk.show(tab) } })
/** The first load, or that it did not work. */
@Composable private fun Ui.NotYet() = Screen(null, "", middle = true, bar = { Bar() }, actions = { if (st.error != null) { MainButton(w("common.retry"), !st.busy, "retry") { go { retry() } }; if (st.isOwner && !st.sample) QuietButton(w("docs.camera"), st.canKeep) { phone.photograph() } } }) { if (st.error != null) { Badge(Glyph.Offline, true); Gap(24); Title(st.error!!) } else Spinner() }
/** What was loaded last stays, and says so. */
@Composable internal fun Ui.Stale() { if (st.offline) { Notice(w("err.OFFLINE") + ". " + w("common.stale"), null); Gap(16) } else if (st.error != null || st.note != null) { Notice(st.error, st.note); Gap(16) } }

@Composable fun Ui.Home() {
    val o = st.overview; if (!st.loaded || o == null) { NotYet(); return }
    val s = o.setAside; val fresh = s.entries == 0 && st.entries.isEmpty() && o.waiting.count == 0
    Screen(null, "", middle = true, corner = { CornerButton(Glyph.Person, w("nav.account"), "account") { open(Page.Account) } }, bar = { Bar() }, actions = {
        if (st.isOwner) { if (st.sample) MainButton(w("home.sampleDoc"), !st.busy, "add") { go { addSample() } } else MainButton(w("docs.camera"), st.canKeep, "add") { phone.photograph() }; QuietButton(w(if (st.sample) "docs.byhand" else "home.add"), tag = "ways") { open(if (st.sample) Page.ByHand else Page.Add) } }
    }) {
        Stale()
        if (fresh) { Sheet(); Gap(32); Title(w("home.none")); Gap(8); Quiet(w("over.fresh")); if (st.kept.isEmpty()) return@Screen; Gap(32) }
        else { Headline(s, "aside"); if (s.figure) { Gap(4); Small(w("over.of", "amount" to w.amount(s.money(s.receipts)), "year" to w.taxYear(s.taxYear, s.taxYearStart)), align = TextAlign.Center); if (s.own != null) Small(w("tax.own.on", "percent" to Words.ltr(Words.percent(s.own!!))), align = TextAlign.Center) else if (s.level == "estimate") Small(w("level.estimate"), align = TextAlign.Center) }; Gap(40) }
        val first = o.waiting.lines.firstOrNull()
        Rows(buildList<Triple<String, String, () -> Unit>> {
            if (o.waiting.count > 0) add(Triple(w(if (o.waiting.count == 1) "over.wait.one" else "over.wait.other", "n" to o.waiting.count), "waiting") { open(if (first != null) Page.Statement(first.documentId) else Page.Statements) })
            if (st.kept.isNotEmpty()) add(Triple(w("file.waiting", "n" to st.kept.size), "kept") { open(Page.Statements) })
            if (o.questions > 0) add(Triple(w("over.questions", "n" to o.questions), "questions") { st.entries.firstOrNull { it.check?.state == "question" && !it.replaced }?.let { open(Page.One(it.entryId)) } ?: desk.show(Tab.LEDGER) })
            val tips = st.tips?.standing.orEmpty().size; if (!fresh && tips > 0) add(Triple(w("tip.home", "n" to tips), "tips") { open(Page.Made) })
            if (!fresh) { if (!s.figure && s.canChoose && st.isOwner) add(Triple(w("${w.why(s)}.go"), "choose") { open(Page.Made) }) else add(Triple(w("home.made"), "made") { open(Page.Made) }) }
            add(Triple(w("nav.documents"), "statements") { open(Page.Statements) })
        }) { (text, tag, open) -> LinkRow(text, tag = tag, onClick = open) }
    }
}

// Set aside, and where it comes from

/** The one large figure. Without a tax figure it is the income, and one quiet line says why. */
@Composable private fun Ui.Headline(s: SetAside, tag: String) {
    if (s.figure) { Quiet(w("over.aside")); Gap(8); Big(s.money(s.setAside), said = w("over.aside") + " " + w.amount(s.money(s.setAside)), tag = tag); return }
    val name = w("tax.received", "year" to w.taxYear(s.taxYear, s.taxYearStart)); Quiet(name); Gap(8); Big(s.money(s.receipts), said = name + " " + w.amount(s.money(s.receipts)), tag = "received"); Gap(8); Small(w(w.why(s)), align = TextAlign.Center)
}
@Composable fun Ui.Made() {
    val s = st.overview?.setAside ?: return; val may = st.isOwner && s.canChoose; val here = may && !s.figure; var percent by ownPercent(s)
    Screen(::back, w("back"), actions = { if (here) OwnButtons(s, percent) }) {
        if (st.offline) Stale()
        Gap(8); Headline(s, "big"); Gap(4); Small(w("set.sub", "year" to w.taxYear(s.taxYear, s.taxYearStart), "n" to s.entries), align = TextAlign.Center)
        if (s.own != null) Small(w("tax.own.on", "percent" to Words.ltr(Words.percent(s.own!!))), align = TextAlign.Center); for (line in w.levelLines(s)) Small(line, align = TextAlign.Center); Gap(32)
        // Without a figure the choice stands in plain view, because it is the one thing to do here.
        if (here) { Ways(s, percent) { percent = it }; Gap(24) }
        if (s.figure) { Rows(s.buckets.map { w.named(it.name, it.labelKey) to it.amount } + listOf(w("set.yours") to s.yours)) { (name, v) -> Fact(name, w.figure(s.money(v))) }; Gap(24) }
        Rows(listOf("set.receipts" to s.receipts, "set.expenses" to s.expenses, "set.profit" to s.profit)) { (name, v) -> Fact(w(name), w.figure(s.money(v))) }; Gap(24)
        Rows(buildList<Pair<String, Page>> { if (may && s.figure) add("tax.choose" to Page.Choice); if (s.figure) add("set.how" to Page.How); add("over.income" to Page.Income); if (!st.rules?.sources.isNullOrEmpty()) add("set.sources" to Page.Sources) }) { (name, page) -> LinkRow(w(name), tag = name) { open(page) } }; Gap(24)
        if (s.notCounted.isNotEmpty()) { Small(w("tax.missing"), Modifier0); Gap(8); Rows(s.notCounted) { x -> Sentence(w.both(x)) }; Gap(24) }
        Tips(showsError = !here); SignedBy()
        Small((if (s.level == "basic" || st.rules?.checked == true) "" else w("set.rates") + ". ") + w("notice"), align = TextAlign.Center)
    }
}
@Composable private fun Sentence(text: String) = Box(Modifier0.padding(vertical = 14.dp)) { Txt(text, type = Type.Row) }
@Composable private fun ownPercent(s: SetAside): MutableState<String> = rememberSaveable(s.own) { mutableStateOf(s.own?.let { Words.percent(it).dropLast(1) } ?: "") }
/** The ways of counting a country has, and the person's own percentage. Only the owner gets this. */
@Composable private fun Ui.Ways(s: SetAside, percent: String, onPercent: (String) -> Unit) = Column(Modifier0, Arrangement.spacedBy(8.dp)) {
    if (s.schemes.size > 1) { Rows(s.schemes) { x -> val on = x.id == s.scheme; ChoiceRow(w.both(x.name), on, "way.${x.id}", listOfNotNull(x.whom?.let(w::both), if (on) w("tax.inuse") else null).joinToString("\n")) { if (!on && !st.busy) go { choose(scheme = x.id) } } }; Gap(8) }
    Notice(st.error, null)
    Field(percent, onPercent, w("tax.own") + " (%)", tag = "percent", latin = true, keyboard = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done), onDone = { if (percent.isNotBlank()) go { choose(percent = percent) } })
    Small(w("tax.own.hint"))
}
@Composable private fun Ui.OwnButtons(s: SetAside, percent: String) { MainButton(w("tax.own.go"), !st.busy && percent.isNotBlank(), "own.use") { go { choose(percent = percent) } }; if (s.own != null) QuietButton(w("tax.own.off"), !st.busy, "own.off") { go { choose() } } }
@Composable fun Ui.Choice() {
    val s = st.overview?.setAside ?: return; var percent by ownPercent(s)
    Screen(::back, w("back"), actions = { if (st.isOwner) OwnButtons(s, percent) }) { Title(w("tax.choose"), START); Gap(24); if (st.isOwner) Ways(s, percent) { percent = it } }
}
@Composable fun Ui.Sources() {
    val s = st.overview?.setAside ?: return; val r = st.rules ?: return
    Screen(::back, w("back")) {
        Title(w("set.sources"), START); Gap(8); Quiet(w("set.pack", "id" to Words.ltr(s.pack.id), "version" to Words.ltr(s.pack.version)), align = START); Gap(24)
        Rows(r.sources) { x -> val web = x.url.startsWith("https://"); LinkRow(natural(x.title), listOf(natural(x.publisher), natural(x.supports), w("set.checked", "date" to w.date(x.checkedOn))).filter { it.length > 2 }.joinToString("\n"), arrow = web, tag = "source") { if (web) phone.openLink(x.url) } }
        if (r.open.isNotEmpty()) { Gap(24); Small(w("tax.open"), Modifier0); Gap(8); Rows(r.open) { x -> Sentence(w.both(x)) } }
        Gap(24); SignedBy(); if (!r.checked) Small(w("tax.unchecked"), Modifier0)
    }
}
@Composable fun Ui.How() {
    val s = st.overview?.setAside ?: return
    Screen(::back, w("back")) {
        Title(w("set.how"), START); Gap(24)
        for (b in s.buckets) { Small(w.named(b.name, b.labelKey), Modifier0); Gap(8); Rows(b.bands) { x -> LinkRowPlain(if (x.to == null) w("set.bandtop", "from" to w.figure(s.money(x.from))) else w("set.band", "from" to w.figure(s.money(x.from)), "to" to w.figure(s.money(x.to!!))), w("set.share", "rate" to Words.ltr(Words.percent(x.basisPoints)), "amount" to w.amount(s.money(x.inBand)))) }; Gap(24) }
        Small(w("set.pack", "id" to Words.ltr(s.pack.id), "version" to s.pack.version) + ". " + (if (st.rules?.checked == true) "" else w("set.rates") + "."), Modifier0)
    }
}
@Composable internal fun LinkRowPlain(title: String, more: String) = Column(Modifier0.padding(vertical = 14.dp)) { Txt(title, type = Type.Row); Small(more) }
@Composable fun Ui.Income() {
    val o = st.overview ?: return; val home = o.setAside.currency
    Screen(::back, w("back")) {
        Title(w("over.income"), START); Gap(8); Quiet(w("over.income.home", "currency" to Words.ltr(home)), align = START); Gap(24)
        if (o.income.rows.none { it.home.isSomeMoney }) Quiet(w("over.income.empty"))
        for (r in o.income.rows) { Small(w.amount(Money(r.original, r.currency)), Modifier0); Gap(8); Rows(listOf(w("set.receipts") to r.home) + o.income.months.zip(r.byMonth).filter { it.second.isSomeMoney }.map { w.month(it.first) to it.second }) { (name, v) -> Fact(name, w.figure(Money(v, home))) }; if (r.waiting.any { it > 0 }) { Gap(8); Small(w("over.dot"), Modifier0) }; Gap(24) }
    }
}

// Pages of paper

@Composable fun Ui.AddWays() = Screen(::back, w("back")) {
    Title(w("home.add"), START); Gap(24); Stale()
    Rows(listOf(Triple("docs.library", "library") { phone.pickPicture() }, Triple("docs.files", "file") { phone.pickFile() }, Triple("docs.byhand", "hand") { open(Page.ByHand) })) { (text, tag, act) -> LinkRow(w(text), tag = "add.$tag", onClick = act) }
}
@Composable fun Ui.Statements() {
    var dropping by remember { mutableStateOf<Kept?>(null) }; val none = st.statements.isEmpty() && st.kept.isEmpty()
    Box { Screen(::back, w("back"), middle = none, actions = { if (st.kept.any { it.refusal == null }) MainButton(w(if (st.sending) "queue.sending" else "queue.send"), !st.sending, "send") { go { send(true) } } }) {
        if (none) { Stale(); Sheet(); Gap(32); Title(w("docs.empty")); return@Screen }
        Title(w("nav.documents"), START); Gap(24); Stale()
        if (st.kept.isNotEmpty()) { Small(w("docs.phone"), Modifier0); Gap(8); Rows(st.kept) { k -> LinkRow(w.time(java.time.Instant.ofEpochMilli(k.at).toString()), if (k.refusal != null) w.problem(ApiError(k.refusal!!)) else w("queue.waiting"), w("remove"), warn = k.refusal != null, arrow = false, tag = "kept") { dropping = k } }; Gap(8); Small(w("docs.phone.note"), Modifier0); Gap(24) }
        if (st.statements.isNotEmpty()) Rows(st.statements) { d -> LinkRow(natural(d.fileName), w(when (d.state) { PageState.TOREAD -> "docs.toread"; PageState.NOTHING -> "docs.nothing"; PageState.WAITING -> "docs.waiting"; PageState.LOCKED -> "docs.locked" }), w.short(d.uploadedAt), warn = d.state == PageState.NOTHING, tag = "statement.${d.state}") { open(Page.Statement(d.documentId)) } }
        if (st.olderStatements != null) { Gap(8); QuietButton(w("docs.older")) { go { loadOlderStatements() } } }
    }
        dropping?.let { k -> Sure(w("queue.remove.ask"), w("keep"), w("queue.remove"), { dropping = null }) { dropping = null; desk.drop(k.key) } } }
}
