package app.keepside.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.*
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import app.keepside.core.*
import app.keepside.core.Page
import app.keepside.core.Words.Companion.natural

// One statement: it is read, and then a person looks at each line. Nothing here saves a figure but the last button of a line.

@Composable fun Ui.Statement() {
    val d = st.statement; val l = st.line; val r = d?.reading; val id = d?.documentId
    val paper: (@Composable () -> Unit)? = if (d != null && !d.deleted && !st.reading) ({ CornerButton(Glyph.Paper, w("docs.paper"), "paper") { open(Page.Paper(id!!)) } }) else null
    when {
        st.reading -> Screen(null, "", middle = true) { Sheet(reading = true, width = 144.dp); Gap(40); Title(w("reading.title")); Gap(8); Quiet(w("reading.why")) }
        d == null -> Screen(::back, w("back"), middle = true) { if (st.error != null) { Badge(Glyph.Offline, true); Gap(24); Title(st.error!!) } else Spinner() }
        d.deleted && r == null -> Screen(::back, w("back"), middle = true) { Sheet(); Gap(32); Title(w("docs.gone")) }
        r == null -> Screen(::back, w("back"), middle = true, corner = paper, actions = { if (st.isOwner) MainButton(w("docs.read"), tag = "read") { go { read() } } }) { Stale(); Sheet(); Gap(32); Title(w("docs.toread")); Gap(8); Quiet(w("reading.why")) }
        r.lines.isEmpty() -> Screen(::back, w("back"), middle = true, corner = paper, actions = { if (st.isOwner) { MainButton(w("docs.byhand"), tag = "hand") { open(Page.ByHand) }; QuietButton(w("trace.again")) { go { read() } } } }) { Badge(Glyph.Warn, true); Gap(24); Title(w("docs.nothing")); Gap(8); Quiet(w("fields.none")) }
        l != null -> LineView(l, paper, r.flags.isNotEmpty())
        else -> Screen(::back, w("back"), corner = paper) {
            Title(natural(d.fileName), START); Gap(8); Quiet(w("docs.count", "done" to r.lines.count { it.entryId != null }, "all" to r.lines.size), align = START); Gap(24); Stale()
            Rows(r.lines) { x -> LinkRow(natural(x.description), x.date?.let(w::date) ?: w("blank.date"), x.amount?.let { a -> if (x.currency != null) w.amount(Money(a, x.currency!!), x.direction == "out") else Words.ltr(a) } ?: "", arrow = x.entryId != null, tag = "read.line") { x.entryId?.let { open(Page.One(it)) } } }
            Gap(16); Small(w("docs.keep", "date" to w.date(d.deleteAfter)), Modifier0)
        }
    }
}

@Composable fun Ui.LineView(l: Line, paper: (@Composable () -> Unit)? = null, flagged: Boolean = false) {
    val part = if (l.of > 1) (l.index + 1f) / l.of else null
    val warned: @Composable () -> Unit = { if (flagged && l.confirmed == null) { Notice(w("fields.flag"), null); Gap(24) }; Troubled(l); if (st.note != null) { Notice(null, st.note); Gap(24) } }
    when {
        l.alike.isNotEmpty() && l.confirmed != null -> SamePayment(l, l.confirmed!!, part, paper)
        l.asking != null -> AskOne(l, l.asking!!, part, paper, warned)
        l.editing -> Screen(::back, w("back"), progress = part, corner = paper, actions = { if (l.fixes != null) MainButton(w("ask.go"), !st.busy && l.missing() == null && l.changed, "edited") { go { confirm() } } else MainButton(w("ask.go"), l.missing() == null, "edited") { desk.line { copy(editing = false) } } }) {
            Title(w(if (l.fixes != null) "ledger.correct" else "act.correct"), START); if (l.fixes != null) { Gap(8); Quiet(w("ledger.sub"), align = START) }; Gap(24); warned(); Rows(Field.entries.filter { it != Field.REASON && (it != Field.RATE || (l.needsRate && l.rate.isNotEmpty())) }) { f -> Fact(w(name(f, l)), shown(f, l) ?: w("blank.${f.name.lowercase()}".takeIf(w::has) ?: "field.choose"), shown(f, l) == null, "edit.$f") { desk.askFor(f) } }
            if (l.byHand && l.fixes == null) { Gap(16); Small(w("line.byhand.note"), Modifier0) }
        }
        l.confirmed != null -> Figures(l, l.confirmed!!, part, paper, warned)
        else -> Screen(::back, w("back"), middle = true, progress = part, corner = paper, actions = { MainButton(w("act.right"), !st.busy, "right") { go { confirm() } }; QuietButton(w("act.correct"), !st.busy, "edit") { desk.edit() } }) {
            warned(); val m = Money(Typed.number(l.amount), l.currency ?: ""); Quiet(w("line.ask"), Modifier0.testTag("title")); Gap(8); Big(m, l.direction == "out", w("line.ask") + " " + w.amount(m, l.direction == "out")); Gap(40)
            Rows(listOf(Field.DESCRIPTION, Field.DATE).filter { l.answered(it) }) { f -> Fact(w(name(f, l)), shown(f, l)!!) }
        }
    }
}
@Composable private fun Ui.Troubled(l: Line) {
    val e = l.problem ?: return; Notice(if (l.unanswered != null && e.mayHaveHappened) w("line.unsure") else w.problem(e), null); Gap(24)
}
private fun name(f: Field, l: Line) = when (f) { Field.DESCRIPTION -> if (l.direction == "out") "line.from.out" else "line.from.in"; Field.RATE -> "line.rate.row"; Field.REASON -> "rate.reason"; else -> "field.${f.name.lowercase()}" }
private fun Ui.shown(f: Field, l: Line): String? = if (!l.answered(f)) null else when (f) { Field.DIRECTION -> w("field.${l.direction}"); Field.AMOUNT -> Words.ltr(Words.grouped(Typed.number(l.amount))); Field.CURRENCY -> l.currency; Field.DATE -> w.date(l.date!!); Field.DESCRIPTION -> natural(l.description); Field.RATE -> w.rate(l.currency!!, Typed.number(l.rate), l.home); Field.REASON -> natural(l.reason) }

/** What the entry would be, worked out by the server. The button under it is the only one that saves. */
@Composable private fun Ui.Figures(l: Line, c: Line.Confirmed, part: Float?, paper: (@Composable () -> Unit)?, warned: @Composable () -> Unit) {
    val p = c.preview; val out = l.direction == "out"; val same = p.amount.currency == p.home.currency; val on = l.rateDay ?: l.date!!; val title = w(if (l.fixes != null) "line.home" else "home.preview")
    Screen(::back, w("back"), middle = true, progress = part, corner = paper, actions = { MainButton(w(if (l.fixes != null) "ledger.save" else "act.lock"), !st.busy, "lock") { go { lock() } }; QuietButton(w("act.edit"), !st.busy, "edit") { desk.edit() } }) {
        warned(); Quiet(title); Gap(8); Big(p.home, out, title + " " + w.amount(p.home, out), "home"); Gap(32)
        Rows(buildList { if (l.description.isNotBlank()) add(w(name(Field.DESCRIPTION, l)) to natural(l.description)); add(w("field.date") to w.date(l.date!!)); if (!same) { add(w(if (l.byHand) "field.amount" else "line.read") to w.amount(p.amount, out)); add(w("line.rate.row") to w.rate(p.amount.currency, p.rate, p.home.currency)) } }) { (k, v) -> Fact(k, v) }
        Gap(16); Small((if (same) w("line.same") else if (c.input.rate == null || l.fixes?.fx?.isSample == true && l.rateSource == l.fixes!!.fx.source) w("line.sample", "date" to w.date(on)) else w("line.from", "source" to natural(l.rateSource), "date" to w.date(on))) + (p.change?.takeIf { l.fixes == null && p.figure && it.amount.isSomeMoney }?.let { "\n" + w("line.effect", "amount" to w.amount(it)) } ?: ""), align = TextAlign.Center)
    }
}

/** Two payments, one under the other. The app says that they look alike, and only the person says what they are. */
@Composable private fun Ui.SamePayment(l: Line, c: Line.Confirmed, part: Float?, paper: (@Composable () -> Unit)?) {
    val fix = l.fixes != null; val yes = w(if (fix) "same.yes.fix" else "same.yes"); val one = l.alike.singleOrNull()
    val facts: @Composable (String, Money, Boolean, String, String, String?) -> Unit = { title, m, out, what, on, where ->
        Small(w(title), Modifier0); Gap(8); Rows(listOfNotNull(w("field.amount") to w.amount(m, out), if (what.isBlank()) null else w(if (out) "line.from.out" else "line.from.in") to natural(what), w("field.date") to w.date(on), where?.let { w("same.where") to it })) { (k, v) -> Fact(k, v) }
    }
    Screen(::back, w("back"), progress = part, corner = paper, actions = { if (one != null) MainButton(yes, !st.busy, "same.yes") { go { same(one.entryId) } }; QuietButton(w("same.no"), !st.busy, "same.no") { go { another() } } }) {
        Title(w("same.title"), START); Gap(8); Quiet(w(if (fix) "same.why.fix" else "same.why"), align = START); Gap(24); Troubled(l)
        facts("same.new", c.preview.amount, l.direction == "out", l.description, c.input.date!!, null)
        for (e in l.alike) { Gap(24); facts("same.old", e.amount, e.direction == "out", e.description, e.date, e.page?.let { natural(it.fileName.orEmpty()) } ?: w("same.hand")); if (one == null) QuietButton(yes + ": " + natural(e.description) + w.comma + w.date(e.date), !st.busy, "same.yes") { go { same(e.entryId) } } }
    }
}

/** One question on the screen, with what is already known above it. A guess is never offered. */
@Composable private fun Ui.AskOne(l: Line, f: Field, part: Float?, paper: (@Composable () -> Unit)?, warned: @Composable () -> Unit) {
    var dayOpen by remember(f) { mutableStateOf(false) }; val next = { go { answer() } }
    val quick = f == Field.DIRECTION || f == Field.CURRENCY // picking is the answer
    val number = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done)
    if (f == Field.RATE) LaunchedEffect(l.key, l.currency, l.date) { go { findRate() } }
    Screen(::back, w("back"), progress = part, corner = paper, actions = { if (!quick) MainButton(w("ask.go"), !st.busy && l.answered(f), "next") { next() }; if (!l.byHand) QuietButton(w("act.correct"), !st.busy, "edit") { desk.edit() } }) {
        Title(if (f == Field.RATE) w("rate.rate", "quote" to Words.ltr(l.home), "base" to Words.ltr(l.currency ?: "")) else w(if (f == Field.REASON) "ask.reason" else "ask.${f.name.lowercase()}"), START)
        if (!l.byHand && !l.answered(f) && f != Field.RATE && f != Field.REASON) { Gap(8); Quiet(w("ask.why"), align = START) }; Gap(24); warned()
        val known = Field.entries.filter { !l.byHand && it != f && it != Field.RATE && it != Field.REASON && it != Field.DIRECTION && l.answered(it) && !(it == Field.CURRENCY) }
        if (known.isNotEmpty() && f != Field.REASON) { Rows(known) { k -> Fact(w(name(k, l)), if (k == Field.AMOUNT && l.currency != null) w.amount(Money(Typed.number(l.amount), l.currency!!), l.direction == "out") else shown(k, l)!!) }; Gap(24) }
        when (f) {
            Field.DIRECTION -> TwoWays(w("field.in"), w("field.out"), l.direction?.let { it == "in" }, "direction") { yes -> desk.line { copy(direction = if (yes) "in" else "out") }; next() }
            Field.AMOUNT -> Field(l.amount, { v -> desk.line { copy(amount = v) } }, "", w("ask.type"), "amount", latin = true, keyboard = number, onDone = { if (l.answered(f)) next() })
            Field.CURRENCY -> Rows((listOf(l.home) + st.entries.map { it.amount.currency } + CURRENCIES).distinct()) { x -> ChoiceRow(x, l.currency == x, "currency.$x") { desk.line { copy(currency = x) }; next() } }
            Field.DATE -> Month(l.date, desk.today, { w.month(it.toString()) }, w::date, w("date.less"), w("date.more")) { v -> desk.line { copy(date = v) } }
            Field.DESCRIPTION -> Field(l.description, { v -> desk.line { copy(description = v) } }, "", w("field.description"), "description", keyboard = KeyboardOptions(imeAction = ImeAction.Done), onDone = { if (l.answered(f)) next() })
            Field.REASON -> Field(l.reason, { v -> desk.line { copy(reason = v) } }, "", w("ledger.reason"), "reason", lines = 3)
            Field.RATE -> Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                l.offer?.let { Offered(l, it) }
                Field(l.rate, { v -> desk.line { copy(rate = v) } }, w("line.rate.row"), tag = "rate", latin = true, keyboard = number.copy(imeAction = ImeAction.Next)); Field(l.rateSource, { v -> desk.line { copy(rateSource = v) } }, w("rate.source"), w("rate.source.hint"), "source", keyboard = KeyboardOptions(imeAction = ImeAction.Done))
                val on = l.rateDay ?: l.date; Rows(listOf(on)) { x -> Fact(w("rate.asof"), x?.let(w::date) ?: w("field.choose"), x == null, "rateDay") { dayOpen = !dayOpen } }
                if (dayOpen) Month(on, desk.today, { w.month(it.toString()) }, w::date, w("date.less"), w("date.more")) { v -> desk.line { copy(rateDay = v) }; dayOpen = false }
            }
        }
    }
}

/** The published rate above the fields. The button goes once they hold it. */
@Composable private fun Ui.Offered(l: Line, o: Offer) = Card(Modifier0.testTag("offer")) {
    Column(Modifier0.semantics(mergeDescendants = true) {}.padding(vertical = 16.dp), Arrangement.spacedBy(4.dp)) {
        Txt(w("offer.title"), type = Type.Label); Txt(w.rate(l.currency ?: "", o.rate, l.home), type = Type.Row); Small(w("offer.from", "source" to w("offer.${o.source}"), "date" to w.date(o.day)))
        if (o.quarterly) Small(w("offer.quarterly")); o.through?.let { Small(w("offer.through", "currency" to Words.ltr(it))) }
    }
    if (!l.holds(o)) { Rule(); QuietButton(w("offer.use"), tag = "offer.use") { desk.takeRate() } }
}

@Composable fun Ui.Saved(n: Int) = Screen(null, "", middle = true, actions = { MainButton(w("saved.done"), tag = "done") { desk.finish(Tab.HOME) }; QuietButton(w("saved.ledger"), tag = "ledger") { desk.finish(Tab.LEDGER) } }) {
    val s = st.overview?.setAside; Badge(Glyph.Check, false); Gap(32); Title(if (n == 0) w("line.repeat") else w(if (n == 1) "saved.one" else "saved.other", "n" to n)); if (n > 0 && st.note != null) { Gap(8); Quiet(st.note!!) }
    if (s != null && s.figure && !st.offline) { Gap(32); Quiet(w("saved.total")); Gap(8); Big(s.money(s.setAside), said = w("saved.total") + " " + w.amount(s.money(s.setAside)), tag = "aside") }
}

/** The page itself, to hold a line against. */
@Composable fun Ui.PaperView(id: String) {
    val d = st.statement; val p = st.paper; val n = st.paperAt; val all = d?.pages ?: 1
    Screen(::back, w("back"), actions = { if (all > 1) TwoWays(w("docs.previous"), w("docs.next"), tag = "turn") { less -> val to = n + if (less) -1 else 1; if (to in 1..all) go { loadPaper(id, to) } } }) {
        if (all > 1) { Quiet(w("docs.page", "n" to n, "all" to all)); Gap(16) }; Stale()
        when (p) { null -> Spinner(); is Paper.Picture -> Picture(p.bytes, w("docs.paper")); is Paper.Text -> Card { Column(Modifier0.padding(vertical = 20.dp), Arrangement.spacedBy(10.dp)) { for (x in p.text.lines()) if (x.isNotBlank()) Txt(natural(x.trim(',', ';').replace(Regex("[,;]{2,}"), ", ")), type = Type.Small) } } }
    }
}
