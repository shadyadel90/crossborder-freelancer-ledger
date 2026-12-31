package app.keepside.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import app.keepside.core.*
import app.keepside.core.Page
import app.keepside.core.Words.Companion.natural

// The ledger

@Composable fun Ui.Ledger() = Screen(null, "", middle = st.entries.isEmpty(), bar = { Bar() }, corner = if (st.entries.isEmpty() || st.sample) null else ({ CornerButton(Glyph.Share, w("ledger.csv"), "csv") { open(Page.Csv) } })) {
    if (st.entries.isEmpty()) { Stale(); if (st.loaded) { Sheet(); Gap(32); Title(w("nav.ledger")); Gap(8); Quiet(w("ledger.empty")) } else Spinner(); return@Screen }
    Title(w("nav.ledger"), START); Gap(24); Stale()
    for ((month, all) in st.entries.groupBy { it.date.take(7) }) {
        Small(w.month("$month-01"), Modifier0); Gap(8)
        Rows(all) { e -> LinkRow(natural(e.description), if (e.voided != null) w("ledger.removed") else if (e.replaced) w("ledger.replaced") else if (e.check?.state == "question") w("check.question") else w.short(e.date), w.figure(e.home, e.isOut), warn = !e.replaced && e.check?.state == "question", faded = e.replaced, tag = "entry") { open(Page.One(e.entryId)) } }; Gap(24)
    }
    if (st.older != null) QuietButton(w("ledger.older")) { go { loadOlder() } }
    Small(w("ledger.sub"), Modifier0, TextAlign.Center)
}

@Composable fun Ui.OneEntry(id: String) {
    val e = desk.entry(id) ?: run { Screen(::back, w("back"), middle = true) { Title(w("err.NOT_FOUND")) }; return }; val open = !e.replaced
    Screen(::back, w("back"), actions = {
        if (open && st.isOwner) QuietButton(w("ledger.correct"), !st.busy, "correct") { open(Page.Correct(id)) }; if (open && st.isOwner) QuietButton(w("remove.open"), !st.busy, "remove") { open(Page.Remove(id)) }
        if (open && !st.isOwner) { MainButton(w("check.ok"), !st.busy && e.check?.state != "checked", "check") { go { check(id, null) } }; QuietButton(w("check.ask"), !st.busy, "question") { open(Page.Question(id)) } }
    }) {
        Stale(); Quiet(w(if (e.isOut) "field.out" else "field.in")); Gap(8); Big(e.home, e.isOut, w.amount(e.home, e.isOut), struck = e.replaced); if (e.replaced) { Gap(8); Small(e.voided?.let { w("ledger.removed") + ": " + natural(it.reason) } ?: w("ledger.replaced"), align = TextAlign.Center) }; Gap(32)
        if (e.check != null || open) {
            val k = e.check; Card { Row(Modifier0.padding(vertical = 16.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) { Column(Modifier0.weight(1f)) { Txt(w(when (k?.state) { "checked" -> "check.checked"; "question" -> "check.question"; else -> "check.none" }), type = Type.Row, color = if (k?.state == "question") c.warn else c.text); k?.note?.let { Txt(natural(it), type = Type.Row) }; if (k != null) Small(w("check.by", "name" to natural(k.by ?: w("ledger.nobody")), "time" to w.time(k.at))) } } }; Gap(24)
        }
        Rows(buildList {
            add(w(if (e.isOut) "line.from.out" else "line.from.in") to natural(e.description)); add(w("field.date") to w.date(e.date))
            if (!e.isHome) { add(w("field.amount") to w.amount(e.amount, e.isOut)); add(w("ledger.rate") to w.rate(e.amount.currency, e.fx.rate, e.home.currency)); add(w("ledger.source") to if (e.fx.isSample) w("ledger.sample") else natural(e.fx.source)); add(w("ledger.asof") to w.date(e.fx.asOf)); e.fx.reason?.let { add(w("ledger.reason") to natural(it)) } }
            add(w("ledger.assist") to if (e.readBy == null) w("ledger.assist.none") else if (e.readBy == "offline-mock") w("trace.mock") else natural(e.readBy!!)); add(w("ledger.captured") to w.time(e.lockedAt))
        }) { (k, v) -> Fact(k, v) }
        if (!e.isHome) { Gap(16); Small(w("home.keeps"), align = TextAlign.Center) }
    }
}
/** The entry stays in the list, and the reason stays with it. */
@Composable fun Ui.Remove(id: String) {
    val e = desk.entry(id) ?: return; var reason by rememberSaveable { mutableStateOf("") }; val send = { go { remove(id, reason) } }
    Screen(::back, w("back"), actions = { MainButton(w("remove.go"), !st.busy && reason.isNotBlank(), "remove.go") { send() } }) {
        Title(w("remove.open"), START); Gap(8); Quiet(w("remove.what"), align = START); Gap(24); Notice(st.error, null); if (st.error != null) Gap(16)
        Rows(listOf(natural(e.description) to w.amount(e.amount, e.isOut))) { (k, v) -> Fact(k, v) }; Gap(24); Field(reason, { reason = it.take(200) }, w("remove.why"), tag = "reason", keyboard = KeyboardOptions(imeAction = ImeAction.Done), onDone = { if (reason.isNotBlank()) send() })
    }
}
@Composable fun Ui.Question(id: String) {
    val e = desk.entry(id) ?: return; var note by rememberSaveable { mutableStateOf("") }
    Screen(::back, w("back"), actions = { MainButton(w("check.send"), !st.busy && note.isNotBlank(), "ask") { go { check(id, note) } } }) { Title(w("check.ask"), START); Gap(8); Quiet(natural(e.description) + w.comma + w.amount(e.amount, e.isOut), align = START); Gap(24); Notice(st.error, null); if (st.error != null) Gap(16); Field(note, { note = it }, "", w("note.write"), "note", lines = 3) }
}

@Composable fun Ui.Csv() = Screen(::back, w("back"), actions = { MainButton(w("account.csv.share"), !st.busy, "share") { go { csv()?.let(phone::share) } } }) { Title(w("account.csv"), START); Gap(8); Quiet(w("account.csv.note"), align = START); Gap(24); Notice(st.error, null) }

// Dates

@Composable fun Ui.Dates() {
    val d = st.dates; val first = d?.deadlines?.firstOrNull()
    Screen(null, "", middle = first == null || d.deadlines.size < 4, bar = { Bar() }) {
        Stale(); if (d == null) { Spinner(); return@Screen }; if (first == null) { if (d.level.isEmpty()) Title(w("cal.empty")) else { Title(w("cal.title")); Gap(8); Quiet(w("cal.none")) }; return@Screen }
        Gap(24); Quiet(w.named(first.name, first.labelKey)); Gap(8); Title(w.short(first.date)); Gap(4); Quiet(w.daysLeft(d.today, first.date)); Gap(32)
        Rows(listOf(first)) { x -> LinkRow(w("cal.who"), tag = "date") { open(Page.Date(x.id, x.date)) } }
        if (d.deadlines.size > 1) { Gap(24); Rows(d.deadlines.drop(1)) { x -> LinkRow(w.named(x.name, x.labelKey), w.date(x.date), tag = "date") { open(Page.Date(x.id, x.date)) } } }
        Gap(24); Remind(); Small(w("cal.noremind") + " " + w("notice"), align = TextAlign.Center)
    }
}
@Composable fun Ui.OneDate(p: Page.Date) {
    val all = st.dates ?: return; val x = all.deadlines.find { it.id == p.id && it.date == p.date } ?: return
    Screen(::back, w("back"), actions = { if (x.source.url.startsWith("https://")) QuietButton(w("cal.source") + ": " + Words.natural(x.source.publisher), tag = "source") { phone.openLink(x.source.url) } }) {
        Quiet(w.named(x.name, x.labelKey)); Gap(8); Title(w.date(x.date)); Gap(4); Quiet(w.daysLeft(all.today, x.date)); Gap(32)
        Rows(listOfNotNull(w("cal.year", "year" to w.taxYear(x.taxYear, all.taxYearStart)), x.movedFrom?.let { w("cal.moved", "date" to w.date(it)) }, if (x.confidence != null && x.confidence != "confirmed") w("cal.unconfirmed") else null)) { t -> Box(Modifier0.padding(vertical = 18.dp)) { Txt(t, type = Type.Row) } }
        val whom = w.whom(x); if (whom.isNotEmpty()) { Gap(24); Small(w("cal.who"), Modifier0); Gap(8); Card { Box(Modifier0.padding(vertical = 18.dp)) { Txt(whom, type = Type.Row) } } }
        Gap(24); Small(Words.natural(x.source.title) + "\n" + w("set.checked", "date" to w.date(x.source.checkedOn)), align = TextAlign.Center)
    }
}

// The account

@Composable fun Ui.Account() {
    val me = st.me ?: return
    Screen(::back, w("back"), actions = { QuietButton(w(if (st.sample) "sample.leave" else "account.signout"), !st.busy, "out") { go { signOut() } } }) {
        Title(w("nav.account"), START); Gap(24); Stale()
        Rows(buildList { add(w("up.name") to natural(me.name)); if (!st.sample) add(w("in.email") to Words.ltr(me.email)); add(w("country.pick") to w.country(me.country)); add(w("account.region") to Words.ltr(me.region)) }) { (k, v) -> Fact(k, v) }
        if (!st.isOwner) { Gap(8); Small(w("account.viewer"), Modifier0) }; Gap(24)
        Rows(buildList<Triple<String, String, () -> Unit>> {
            add(Triple(w("lang.pick"), "lang") { otherLang() })
            if (st.sample) add(Triple(w(if (st.isOwner) "sample.viewer" else "sample.owner"), "other") { go { openSample(me.country, if (st.isOwner) Role.viewer else Role.owner) } })
            else { if (st.isOwner) add(Triple(w("account.invite"), "invite") { open(Page.Invite) }); add(Triple(w("account.password"), "password") { open(Page.Password) }); add(Triple(w("account.close"), "close") { open(Page.Close) }) }
        }) { (text, tag, act) -> LinkRow(text, end = if (tag == "lang") otherLangName else null, tag = "account.$tag", onClick = act) }
        if (st.kept.isNotEmpty()) { Gap(16); Small(w("account.signout.waiting", "n" to st.kept.size), Modifier0) }
        Gap(24); Small((if (st.sample) w("sample.on") + ". " else "") + w("notice"), align = TextAlign.Center)
    }
}
private val secret = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false, imeAction = ImeAction.Done)
@Composable fun Ui.Password() {
    var old by remember { mutableStateOf("") }; var fresh by remember { mutableStateOf("") }
    Screen(::back, w("back"), actions = { MainButton(w("account.password"), !st.busy && old.isNotEmpty() && Typed.isNewPassword(fresh), "save") { go { changePassword(old, fresh) } } }) { Title(w("account.password"), START); Gap(24); Column(verticalArrangement = Arrangement.spacedBy(16.dp)) { Notice(st.error, null); Field(old, { old = it }, w("account.password.current"), secret = true, latin = true, keyboard = secret, tag = "old"); Field(fresh, { fresh = it }, w("auth.password.new"), secret = true, latin = true, keyboard = secret, tag = "fresh"); Small(w("up.password.hint")) } }
}
@Composable fun Ui.Invite() {
    val i = st.invitation
    Screen(::back, w("back"), actions = { if (i == null) MainButton(w("account.invite.make"), !st.busy, "make") { go { invite() } } else MainButton(w("common.done"), onClick = ::back) }) {
        Title(w("account.invite"), START); Gap(8); Quiet(w("account.invite.note"), align = START); Gap(24); Notice(st.error, null)
        if (i != null) { Card { Box(Modifier0.padding(vertical = 24.dp), Alignment.Center) { androidx.compose.foundation.text.selection.SelectionContainer { Txt(Words.ltr(i.code), type = Type.Label, align = TextAlign.Center) } } }; Gap(16); Small(w("people.code", "date" to w.date(i.expiresAt)), Modifier0) }
    }
}
@Composable fun Ui.Close() {
    var password by remember { mutableStateOf("") }; var sure by remember { mutableStateOf(false) }
    Box { Screen(::back, w("back"), actions = { QuietButton(w("account.close"), !st.busy && password.isNotEmpty(), "close") { sure = true } }) { Title(w("account.close"), START); Gap(8); Quiet(w("account.close.note"), align = START); Gap(24); Column(verticalArrangement = Arrangement.spacedBy(16.dp)) { Notice(st.error, null); Field(password, { password = it }, w("in.password"), secret = true, latin = true, keyboard = secret, tag = "password") } }
        if (sure) Sure(w("account.close") + "?", w("cancel"), w("account.close"), { sure = false }) { sure = false; go { close(password) } } }
}
