package app.keepside.ui

import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import app.keepside.core.*
import app.keepside.core.Page
import app.keepside.core.Words.Companion.natural

// Suggestions, and asking an accountant

/** Who signed the rules. A sample says that it is one, and never takes away the line that nobody has checked. */
@Composable internal fun Ui.SignedBy() {
    val r = st.rules ?: return; val s = r.signed ?: return
    Small(w.signed(s, r.version.orEmpty()), Modifier0); Gap(8); if (s.sample) { Notice(w("help.sample"), null); Gap(8) }; Gap(8)
}
/** What the law of the country may ask at this income, and the way to a person who may give advice. An older server has none, and then this is left out. */
@Composable internal fun Ui.Tips(showsError: Boolean) {
    val left = st.tips?.standing ?: return
    Small(w(if (left.isEmpty()) "tip.ask" else "tip.title"), Modifier0); Gap(8)
    if (st.note != null || (showsError && st.error != null)) { Notice(if (showsError) st.error else null, st.note); Gap(8) }
    for (x in left) {
        Card { Column(Modifier0.padding(top = 18.dp), Arrangement.spacedBy(8.dp)) { Txt(w.both(x.text), type = Type.Row); x.ask?.let { Txt(w.both(it), type = Type.Label) }; Small(w("tip.general")) }
            val web = x.source.url.startsWith("https://"); LinkRow(w("tip.source", "source" to natural(x.source.publisher)), natural(x.source.title), arrow = web, tag = "tip.source") { if (web) phone.openLink(x.source.url) }
            if (st.isOwner) { Rule(); QuietButton(w("tip.away"), !st.busy, "away.${x.id}") { go { putAway(x.id) } } } }; Gap(8)
    }
    if (left.isEmpty()) { Small(w("tip.ask.why"), Modifier0); Gap(8) }
    Rows(listOf(if (st.isOwner) "tip.ask" else "tip.see")) { x -> LinkRow(w(x), tag = "help") { open(Page.Help) } }; Gap(24)
}

/** One question to the team, the accountant they offer, and the code that lets that person in. */
@Composable fun Ui.HelpPage() {
    // Not kept with the state of the screen, because Android writes that to the phone.
    var question by remember { mutableStateOf("") }; val h = st.help; val r = h?.request; val me = st.me ?: return; val offered = r?.state == HelpRequest.Step.offered
    Screen(::back, w("back"), actions = {
        if (st.isOwner && h != null) {
            if (r == null) MainButton(w("help.send"), !st.busy && question.isNotBlank(), "send") { go { if (ask(question)) question = "" } }
            else { if (offered) { MainButton(w("help.accept"), !st.busy, "help.accept") { go { letIn() } }; QuietButton(w("help.decline"), !st.busy, "help.decline") { go { decline() } } }; QuietButton(w("help.close"), !st.busy, "help.close") { go { closeHelp() } } }
        }
    }) {
        Title(w("nav.help"), START); Gap(24); if (st.error != null) { Notice(st.error, null); Gap(16) }
        if (h == null) { if (st.error == null) Spinner() else QuietButton(w("common.retry"), !st.busy, "retry") { back(); open(Page.Help) }; return@Screen }
        val nobody = !h.listed && (r == null || r.state == HelpRequest.Step.open)
        if (r == null) {
            if (!st.isOwner) { Quiet(w("help.none"), align = START); return@Screen }
            Quiet(w("help.goes", "country" to w.country(me.country)), align = START); Gap(16); if (nobody) { Nobody(me); Gap(16) }
            Field(question, { question = it.take(1000) }, w("help.question"), tag = "question", lines = 5); return@Screen
        }
        if (nobody) { Nobody(me); Gap(16) }
        r.accountant?.let { a ->
            Small(w("help.who"), Modifier0); Gap(8); if (a.sample) { Notice(w("help.sample"), null); Gap(8) }
            Rows(listOf(w("help.name") to natural(a.name), w("adm.country") to w.country(a.country), w("help.licence") to Words.ltr(a.licence), w("help.issuer") to natural(a.issuer), w("help.languages") to w.languages(a.languages), w("help.checked") to w("ledger.named", "name" to natural(a.checkedBy), "date" to w.date(a.checkedOn)))) { (k, v) -> Fact(k, v) }; Gap(16)
            if (st.isOwner && offered) { Quiet(w("help.means"), align = START); Gap(24) }
            if (st.isOwner && r.state == HelpRequest.Step.accepted) Code(a)
        }
        Rows(listOf(w("help.state") to w("help.state.${r.state.name}"), w("help.asked") to w.date(r.askedAt), w("help.year") to r.taxYear.toString())) { (k, v) -> Fact(k, v) }; Gap(24)
        Small(w("help.question"), Modifier0); Gap(8); Card { Box(Modifier0.padding(vertical = 18.dp)) { Txt(natural(r.question), type = Type.Row) } }
    }
}
@Composable private fun Ui.Nobody(me: Me) = Small(w("help.nobody", "country" to w.country(me.country)), Modifier0)
/** Shown once. It leaves the phone only when the person passes it on. */
@Composable private fun Ui.Code(a: Accountant) {
    val i = st.invitation
    if (i == null) { Small(w("help.lost"), Modifier0); Gap(8); if (!st.sample) Rows(listOf("nav.account")) { x -> LinkRow(w(x), tag = "help.account") { open(Page.Account) } }; Gap(24); return }
    Quiet(w("help.code", "name" to natural(a.name), "date" to w.date(i.expiresAt)), align = START); Gap(16)
    Card { Box(Modifier0.padding(vertical = 24.dp), Alignment.Center) { androidx.compose.foundation.text.selection.SelectionContainer { Txt(Words.ltr(i.code), type = Type.Label, align = TextAlign.Center) } } }; Gap(8)
    QuietButton(w("help.share"), tag = "help.share") { phone.shareText(i.code) }; Gap(24)
}

// Notices on this phone

/** The switch of this phone and the days ahead. An older server keeps no days, and then this is left out. */
@Composable internal fun Ui.Remind() {
    val r = st.reminders ?: return
    Small(w("rem.title"), Modifier0); Gap(8)
    Rows(listOf(st.notices)) { on -> CheckRow(w("rem.phone"), on, "notices") { if (!st.busy) { if (on) go { notices(false) } else phone.askForNotices() } } }; Gap(8)
    Small(w("rem.phone.why"), Modifier0); Gap(16)
    if (st.refused) { Notice(w("rem.phone.no"), null); Gap(16) }
    if (st.notices) { Small(w("rem.days"), Modifier0); Gap(8); Rows(NoticePlan.CHOICES) { n -> ChoiceRow(w.days(n), r.daysAhead == n, "days.$n") { if (!st.busy && r.daysAhead != n) go { remind(n) } } }; Gap(16) }
}
