package app.keepside.core

import java.time.LocalDate
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

val json = Json { ignoreUnknownKeys = true; explicitNulls = false }

@Serializable enum class Lang { en, ar }
@Serializable enum class Role { owner, viewer }

/** An amount as the server wrote it. It stays text: the phone shows amounts and never adds them. */
@Serializable data class Money(val amount: String, val currency: String)
/** The currencies the server knows, from its own table. A code that is missing here can still arrive from a page, and is shown as it is. */
val CURRENCIES: List<String> by lazy { json.parseToJsonElement(file("currencies.json")).jsonObject.keys.toList() }
/** The people of the sample. A real account can be in any country of `GET /v1/countries`. */
val SAMPLE_COUNTRIES = listOf("EG", "GB", "US")
/** Text of a rule file, in both languages. */
@Serializable data class Both(val en: String, val ar: String)
/** A country as the server lists it: a code, its currency and how far its rules are. Its name comes from the phone. */
@Serializable data class Place(val code: String, val currency: String = "", val level: String = "basic")
/** The day a tax year starts on. One that crosses January is written with both years. */
@Serializable data class YearStart(val month: Int = 1, val day: Int = 1)
/** Whether an amount is anything but zero. It looks at the digits and does not make a number. */
val String.isSomeMoney get() = any { it in '1'..'9' }
fun day(text: String?): LocalDate? = runCatching { LocalDate.parse(text!!.take(10)) }.getOrNull()

@Serializable data class Me(val email: String, val name: String, val role: Role, val country: String, val region: String, val homeCurrency: String)
/** The answer to signing up, signing in, renewing, recovering and accepting an invitation. */
@Serializable data class Issued(val token: String, val expiresAt: String, val recoveryCode: String? = null)
@Serializable data class Invitation(val code: String, val expiresAt: String)

@Serializable enum class PageState { TOREAD, NOTHING, WAITING, LOCKED }
/** `lines` is missing before the first reading, and 0 when a reading found none. */
@Serializable data class PageRow(val documentId: String, val fileName: String, val mediaType: String, val uploadedAt: String, val deleted: Boolean = false, val lines: Int? = null, val done: Int? = null) {
    val state get() = when { lines == null -> PageState.TOREAD; lines == 0 -> PageState.NOTHING; (done ?: 0) >= lines -> PageState.LOCKED; else -> PageState.WAITING }
}
/** What a reader copied from a page. Any part it could not settle is missing. `entryId` is set once a person has put the line in the ledger. */
@Serializable data class Proposed(val date: String? = null, val description: String = "", val direction: String? = null, val amount: String? = null, val currency: String? = null, val entryId: String? = null)
@Serializable data class Reading(val extractionId: String, val provider: String, val mode: String, val flags: List<String> = emptyList(), val lines: List<Proposed> = emptyList(), val text: String = "")
@Serializable data class PageDetail(val documentId: String, val fileName: String, val mediaType: String, val uploadedAt: String, val deleteAfter: String, val deleted: Boolean = false, val pages: Int = 1, val reading: Reading? = null)
sealed interface Paper { class Picture(val bytes: ByteArray) : Paper; data class Text(val text: String) : Paper }

data class Rate(val rate: String, val source: String, val asOf: String, /** Sent only after the server asked for one. */ val reason: String? = null) {
    fun body() = buildJsonObject { put("rate", rate); put("source", source); put("asOf", asOf); reason?.let { put("reason", it) } }
}
/** The five fields as a person confirmed them, with a rate when the currency is not the home one. */
data class Input(val date: String?, val description: String, val direction: String?, val amount: String?, val currency: String?, val rate: Rate? = null) {
    /** The server wants all five fields every time, so a blank one is sent as null and not left out. */
    fun body(key: String? = null, said: Said? = null): JsonObject = buildJsonObject {
        for ((k, v) in five()) put(k, v); rate?.let { put("rate", it.body()) }; key?.let { put("key", it) }; said?.into(this)
    }
    private fun five() = listOf("date" to date, "description" to description, "direction" to direction, "amount" to amount, "currency" to currency)
    /** What is different from the entry. The rate goes along when it, the day or the currency is another one, and otherwise the server keeps the first one. */
    fun fixes(e: Entry, said: Said? = null): JsonObject = buildJsonObject {
        val was = of(e); for ((new, old) in five().zip(was.five())) if (new != old) put(new.first, new.second)
        if (rate != null && (rate != was.rate || date != was.date || currency != was.currency)) put("rate", rate.body()); said?.into(this)
    }
    companion object { fun of(e: Entry) = Input(e.date, e.description, e.direction, e.amount.amount, e.amount.currency, if (e.isHome) null else Rate(e.fx.rate, e.fx.source, e.fx.asOf.take(10), e.fx.reason)) }
}
/** What a person answered when the server asked whether two payments are one. */
sealed interface Said {
    data class Same(val entry: String) : Said
    data class Another(val entries: List<String>) : Said
    fun into(to: JsonObjectBuilder) { when (this) { is Same -> to.put("sameAs", entry); is Another -> to.put("notSameAs", buildJsonArray { entries.forEach { add(it) } }) } }
}
/** A published rate for a currency and a day. `name` goes into the ledger as its source, and `day` as its day. It is shown, and only a press uses it. */
@Serializable data class Offer(val rate: String, val source: Source, val name: String, val day: String, /** It can be weeks old. */ val quarterly: Boolean = false, /** The third currency it was worked out with. */ val through: String? = null) { @Serializable enum class Source { ecb, treasury } }
/** An entry that counts already and looks like the one that was sent. `page` is missing for one typed by hand. */
@Serializable data class Alike(val entryId: String, val date: String, val description: String, val direction: String, val amount: Money, val page: From? = null) { @Serializable data class From(val fileName: String? = null) }
@Serializable data class Preview(val amount: Money, val home: Money, val rate: String, val taxYear: Int, val setAside: Money? = null, val change: Money? = null, /** False when there is no tax figure. The two amounts then mean nothing. */ val figure: Boolean = true)
/** Where the payment is now. The figures are missing when it was one that counted already. */
@Serializable data class Locked(val entryId: String? = null, val amount: Money? = null, val home: Money? = null, val rate: String? = null)

@Serializable data class Entry(
    val entryId: String, val date: String, val description: String, val direction: String, val correctsEntryId: String? = null, val replaced: Boolean = false, val lockedAt: String, val readBy: String? = null,
    val amount: Money, val home: Money, val fx: Exchange, val check: Check? = null, val voided: Voided? = null,
) {
    @Serializable data class Exchange(val rate: String, val source: String, val isSample: Boolean = false, val asOf: String, val capturedAt: String, val reason: String? = null)
    /** What an accountant left on an entry. It changes nothing in the ledger. `by` is missing once that person has left. */
    @Serializable data class Check(val state: String, val note: String? = null, val by: String? = null, val at: String)
    @Serializable data class Voided(val reason: String, val by: String? = null, val at: String)
    val isOut get() = direction == "out"
    val isHome get() = amount.currency == home.currency
}

@Serializable data class SetAside(
    val pack: Pack, val taxYear: Int, val currency: String, val entries: Int, val receipts: String, val expenses: String, val profit: String, val setAside: String, val yours: String, val buckets: List<Bucket> = emptyList(),
    /** False when there is no tax figure. `setAside` is then a zero that means nothing, and no screen may show it. */ val figure: Boolean = true,
    /** NO_RULES, CLOSED or CHOOSE. */ val why: String? = null, /** official, estimate or basic. Empty from a server that does not know levels yet. */ val level: String = "",
    val taxYearStart: YearStart? = null, /** The year of the rules, when it is not `taxYear`. */ val borrowed: Int? = null, val readOn: String? = null,
    val scheme: String? = null, val schemes: List<Scheme> = emptyList(), /** The person's own percentage, in hundredths of a percent. */ val own: Int? = null, val notCounted: List<Both> = emptyList(), val was: Was? = null,
) {
    @Serializable data class Scheme(val id: String, val name: Both, @SerialName("when") val whom: Both? = null)
    /** What the last entry was made with, when the rules changed since. The amount is missing when it cannot be worked out any more. */
    @Serializable data class Was(val version: String = "", val setAside: String? = null)
    @Serializable data class Pack(val id: String, val version: String)
    @Serializable data class Band(val from: String, val to: String? = null, val inBand: String, val basisPoints: Int)
    @Serializable data class Bucket(val id: String, val labelKey: String = "", val amount: String, val name: Both? = null, val bands: List<Band> = emptyList())
    fun money(amount: String) = Money(amount, currency)
    /** A server that knows levels also takes a choice. */
    val canChoose get() = level.isNotEmpty()
}
@Serializable data class Source(val title: String, val publisher: String, val url: String, val checkedOn: String, val supports: String = "")
/** The part of a rule file that a screen shows as it is. */
@Serializable data class RuleNotes(val sources: List<Source> = emptyList(), val open: List<Both> = emptyList(), val version: String? = null, val signed: Signature? = null) {
    /** A sample signature never takes away the line that nobody has checked. */
    val checked get() = signed != null && !signed.sample
}
/** An accountant's name under one version of the rules. */
@Serializable data class Signature(val name: String, val licence: String, val on: String, val sample: Boolean = true)
/** General information from the country's file, with the page it rests on. Never advice. `ask` is something the app does not know, asked and never assumed. */
@Serializable data class Suggestion(val id: String, val text: Both, val ask: Both? = null, val source: Source, /** Put away for this tax year. */ val away: Boolean = false)
@Serializable data class Suggestions(val taxYear: Int, val suggestions: List<Suggestion> = emptyList()) { val standing get() = suggestions.filter { !it.away } }
/** Somebody the team checked, and offers for one question. `sample` means invented, and every screen says so. */
@Serializable data class Accountant(val id: String, val name: String, val country: String, val licence: String, val issuer: String, val languages: List<String> = emptyList(), val checkedBy: String, val checkedOn: String, val sample: Boolean = false)
@Serializable data class HelpRequest(val id: String, val taxYear: Int, val question: String, val state: Step, val askedAt: String, val accountant: Accountant? = null) { @Serializable enum class Step { open, offered, accepted } }
/** `listed` is whether the team knows a real accountant for the country, and `request` the one that is not closed. */
@Serializable data class Help(val listed: Boolean, val request: HelpRequest? = null)
/** What the server keeps about reminders. `web` is the choice of the web app, and the phone sends it back as it was. */
@Serializable data class Reminders(val daysAhead: Int? = null, val web: Boolean = false)
@Serializable data class Deadline(val id: String, val labelKey: String = "", val name: Both? = null, @SerialName("when") val whom: Both? = null, val taxYear: Int, val date: String, val movedFrom: String? = null, val appliesWhen: String = "", val confidence: String? = null, val source: Source)
@Serializable data class Deadlines(val today: String, val deadlines: List<Deadline> = emptyList(), val level: String = "", val taxYearStart: YearStart? = null)
@Serializable data class Overview(val today: String, val setAside: SetAside, val waiting: Waiting, val pages: Pages, val questions: Int = 0, val income: Income) {
    @Serializable data class Line(val documentId: String, val extractionId: String, val line: Int, val fields: Proposed)
    @Serializable data class Waiting(val count: Int, val lines: List<Line> = emptyList())
    @Serializable data class Pages(val unread: Int = 0, val unreadable: Int = 0)
    /** One amount for each of `months`, in the home currency. `waiting` counts unconfirmed lines, whose amounts are in no figure. */
    @Serializable data class Row(val currency: String, val original: String, val home: String, val byMonth: List<String> = emptyList(), val waiting: List<Int> = emptyList())
    @Serializable data class Income(val months: List<String> = emptyList(), val rows: List<Row> = emptyList())
}
