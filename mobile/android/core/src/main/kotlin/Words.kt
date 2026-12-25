package app.keepside.core

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer

private val table = MapSerializer(String.serializer(), String.serializer())
private fun file(name: String) = Words::class.java.classLoader!!.getResourceAsStream(name)!!.use { it.readBytes().decodeToString() }

/** Every word on the screens. The file is made from the words of the web app and the iPhone app, so nothing is translated twice. */
class Words(val lang: Lang, private val country: Country? = null) {
    private val words = all.getValue(lang.name)
    private val arabic = lang == Lang.ar
    fun has(key: String) = key in words
    /** Fills `{name}` in one pass, so a value with braces in it is never read as a gap. A key from a newer server is shown as it is. */
    operator fun invoke(key: String, vararg values: Pair<String, Any>): String { val v = values.toMap(); return gap.replace(words[key] ?: key) { v[it.groupValues[1]]?.toString() ?: it.value } }
    fun note(english: String) = if (arabic) notes[english] ?: english else english
    val comma = if (arabic) "، " else ", "

    fun problem(e: ApiError): String = when (e.code) {
        "WAIT" -> (e.retryAfter ?: 60).coerceAtLeast(1).let { if (it < 120) this("err.WAIT", "n" to it) else this("err.WAIT_LONG", "n" to (it + 59) / 60) }
        "PAGE_SETTLED" -> this("docs.settled"); "FILE_DELETED" -> this("docs.deleted")
        else -> this(if (has("err.${e.code}")) "err.${e.code}" else "err.FAILED")
    }

    // Amounts. They are text from the server, and stay text.

    fun amount(m: Money, out: Boolean = false) = ltr("${if (out) MINUS else ""}${grouped(m.amount)} ${m.currency}")
    /** The minus sign comes from the direction of the entry, not from a sum. */
    fun figure(m: Money, out: Boolean = false) = ltr((if (out) MINUS else "") + grouped(m.amount))
    fun rate(from: String, rate: String, to: String) = ltr("1 $from = $rate $to")

    // Dates

    private val locale: Locale = Locale.forLanguageTag(if (arabic) "ar-EG" else if (country == Country.US) "en-US" else "en-GB")
    private val american = country == Country.US && !arabic
    private fun say(pattern: String, d: java.time.temporal.TemporalAccessor) = western(DateTimeFormatter.ofPattern(pattern, locale).format(d))
    fun date(text: String): String = day(text)?.let(::date) ?: ltr(text)
    fun date(d: LocalDate) = say(if (american) "MMMM d, uuuu" else "d MMMM uuuu", d)
    fun short(text: String): String = day(text)?.let { say(if (american) "MMMM d" else "d MMMM", it) } ?: ltr(text)
    fun month(text: String): String = day(text)?.let { say("LLLL uuuu", it) } ?: ltr(text)
    /** A UTC time from the server, on this phone's clock. */
    fun time(text: String, zone: ZoneId = ZoneId.systemDefault()) = runCatching { say(if (american) "MMM d, uuuu, h:mm a" else if (arabic) "d MMMM uuuu، h:mm a" else "d MMM uuuu, HH:mm", Instant.parse(text).atZone(zone)) }.getOrDefault(ltr(text))
    fun daysLeft(today: String, date: String): String { val n = ChronoUnit.DAYS.between(day(today) ?: return "", day(date) ?: return "").toInt(); return if (n == 0) this("cal.today") else this(when { n == 1 -> "cal.days.one"; arabic && n == 2 -> "cal.days.two"; arabic && n % 100 in 3..10 -> "cal.days.few"; else -> "cal.days.other" }, "n" to n) }
    /** The UK year runs from April to April and is written with both years. */
    fun taxYear(y: Int) = if (country == Country.GB) ltr("$y/${(y + 1).toString().takeLast(2)}") else y.toString()

    companion object {
        const val MINUS = "\u2212"
        private val gap = Regex("\\{(\\w+)\\}")
        val all: Map<String, Map<String, String>> by lazy { json.decodeFromString(MapSerializer(String.serializer(), table), file("words.json")) }
        private val notes by lazy { json.decodeFromString(table, file("notes.json")) }
        private fun western(s: String) = s.map { c -> c.digitToIntOrNull()?.let { '0' + it } ?: c }.joinToString("")
        /** Keeps an amount, a code or a file name in its own direction. Without the marks, a minus sign beside Arabic words can land on the wrong side. */
        fun ltr(s: String) = "\u2066$s\u2069"
        /** For names and descriptions, whose language is not known. */
        fun natural(s: String) = "\u2068$s\u2069"
        /** Puts commas between thousands. It works on the text, so no digit can be lost. Anything that is not a plain amount comes back unchanged. */
        fun grouped(a: String): String { val m = Regex("(-?)(\\d+)(\\.\\d+)?").matchEntire(a) ?: return a; val (sign, whole, rest) = m.destructured; return (if (sign.isEmpty()) "" else MINUS) + whole.reversed().chunked(3).joinToString(",").reversed() + rest }
        /** A rate in hundredths of a percent, as the server sends it: 1700 is 17%. */
        fun percent(basisPoints: Int): String { val w = basisPoints / 100; val r = basisPoints % 100; return if (r == 0) "$w%" else "$w." + r.toString().padStart(2, '0').trimEnd('0') + "%" }
    }
}
