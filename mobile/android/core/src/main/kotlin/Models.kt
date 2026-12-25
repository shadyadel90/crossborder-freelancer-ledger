package app.keepside.core

import java.time.LocalDate
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

val json = Json { ignoreUnknownKeys = true; explicitNulls = false }

@Serializable enum class Lang { en, ar }
@Serializable enum class Country { EG, GB, US }
@Serializable enum class Role { owner, viewer }

/** An amount as the server wrote it. It stays text: the phone shows amounts and never adds them. */
@Serializable data class Money(val amount: String, val currency: String)
/** The currencies the server knows. A code that is missing here can still arrive from a page, and is shown as it is. */
val CURRENCIES = listOf("AED", "BHD", "EGP", "EUR", "GBP", "JOD", "JPY", "KWD", "SAR", "TND", "USD")
/** Whether an amount is anything but zero. It looks at the digits and does not make a number. */
val String.isSomeMoney get() = any { it in '1'..'9' }
fun day(text: String?): LocalDate? = runCatching { LocalDate.parse(text!!.take(10)) }.getOrNull()

@Serializable data class Me(val email: String, val name: String, val role: Role, val country: Country, val region: String, val homeCurrency: String)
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

data class Rate(val rate: String, val source: String, val asOf: String, /** Sent only after the server asked for one. */ val reason: String? = null)
/** The five fields as a person confirmed them, with a rate when the currency is not the home one. */
data class Input(val date: String?, val description: String, val direction: String?, val amount: String?, val currency: String?, val rate: Rate? = null) {
    /** The server wants all five fields every time, so a blank one is sent as null and not left out. */
    fun body(key: String? = null): JsonObject = buildJsonObject {
        put("date", date); put("description", description); put("direction", direction); put("amount", amount); put("currency", currency)
        rate?.let { r -> put("rate", buildJsonObject { put("rate", r.rate); put("source", r.source); put("asOf", r.asOf); r.reason?.let { put("reason", it) } }) }
        key?.let { put("key", it) }
    }
}
@Serializable data class Preview(val amount: Money, val home: Money, val rate: String, val taxYear: Int, val setAside: Money, val change: Money)
@Serializable data class Locked(val entryId: String? = null, val amount: Money, val home: Money, val rate: String)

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
    val pack: Pack, val taxYear: Int, val currency: String, val entries: Int, val receipts: String, val expenses: String, val profit: String, val setAside: String, val yours: String, val buckets: List<Bucket>,
) {
    @Serializable data class Pack(val id: String, val version: String)
    @Serializable data class Band(val from: String, val to: String? = null, val inBand: String, val basisPoints: Int)
    @Serializable data class Bucket(val id: String, val labelKey: String, val amount: String, val bands: List<Band> = emptyList())
    fun money(amount: String) = Money(amount, currency)
}
@Serializable data class Deadline(val id: String, val labelKey: String, val taxYear: Int, val date: String, val movedFrom: String? = null, val appliesWhen: String = "", val confidence: String? = null, val source: Source) {
    @Serializable data class Source(val title: String, val publisher: String, val url: String, val checkedOn: String)
}
@Serializable data class Deadlines(val today: String, val deadlines: List<Deadline>)
@Serializable data class Overview(val today: String, val setAside: SetAside, val waiting: Waiting, val pages: Pages, val questions: Int = 0, val income: Income) {
    @Serializable data class Line(val documentId: String, val extractionId: String, val line: Int, val fields: Proposed)
    @Serializable data class Waiting(val count: Int, val lines: List<Line> = emptyList())
    @Serializable data class Pages(val unread: Int = 0, val unreadable: Int = 0)
    /** One amount for each of `months`, in the home currency. `waiting` counts unconfirmed lines, whose amounts are in no figure. */
    @Serializable data class Row(val currency: String, val original: String, val home: String, val byMonth: List<String> = emptyList(), val waiting: List<Int> = emptyList())
    @Serializable data class Income(val months: List<String> = emptyList(), val rows: List<Row> = emptyList())
}
