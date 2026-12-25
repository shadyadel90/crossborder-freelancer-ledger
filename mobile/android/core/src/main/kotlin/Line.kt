package app.keepside.core

import java.time.LocalDate
import java.util.UUID

enum class Field { DIRECTION, AMOUNT, CURRENCY, DATE, DESCRIPTION, RATE, REASON }

/**
 * One line on its way into the ledger: copied, then confirmed, then locked.
 *
 * Confirming asks the server what the entry would do and stores nothing. Locking sends exactly what was confirmed, and only `Desk.lock`, which a person presses, does it.
 * Every change to a field drops the confirmation, so nobody locks figures they did not see.
 */
data class Line(
    /** The page and the place on it. Both are missing for an entry typed by hand. */
    val extraction: String? = null, val index: Int = 0, val of: Int = 1, val proposed: Proposed? = null, val home: String,
    val date: LocalDate? = null, val description: String = "", val direction: String? = null, val amount: String = "", val currency: String? = null,
    val rate: String = "", val rateSource: String = "", /** Until the person picks one it follows the date of the entry. */ val rateDay: LocalDate? = null, val reason: String = "",
    /** The one question on the screen. */ val asking: Field? = null, /** All the fields, to pick one. */ val editing: Boolean = false,
    val confirmed: Confirmed? = null, /** The server knows another rate for this currency and day, and wants to hear why this one differs. */ val needsReason: Boolean = false,
    /** What was sent when no answer came. If the server has the entry, these are its figures. */ val unanswered: Confirmed? = null,
    val problem: ApiError? = null, val key: String = UUID.randomUUID().toString(),
) {
    data class Confirmed(val input: Input, val preview: Preview)
    val byHand get() = extraction == null
    val needsRate get() = currency != null && currency != home

    fun answered(f: Field) = when (f) { Field.DIRECTION -> direction != null; Field.AMOUNT -> amount.isNotBlank(); Field.CURRENCY -> currency != null; Field.DATE -> date != null; Field.DESCRIPTION -> description.isNotBlank(); Field.RATE -> !needsRate || (rate.isNotBlank() && rateSource.isNotBlank()); Field.REASON -> !needsReason || reason.isNotBlank() }
    /** What is still blank. A guess is never offered. A page may leave out what the money is for, and then it is not asked. */
    fun missing(): Field? = Field.entries.firstOrNull { it != Field.RATE && it != Field.REASON && !answered(it) && (byHand || it != Field.DESCRIPTION) }
    fun ask() = copy(asking = missing(), editing = false, problem = null)
    /** Any change means confirming again. */
    fun change(f: Line.() -> Line) = f().copy(confirmed = null, problem = null)

    /** Tidied, and never guessed: with no rate typed, the server says that one is needed, in the same way as for the other fields. */
    fun input(): Input {
        val r = Typed.number(rate); val on = rateDay ?: date
        return Input(date?.toString(), description.trim(), direction, Typed.number(amount).ifEmpty { null }, currency, if (!needsRate || r.isEmpty() || on == null) null else Rate(r, rateSource.trim(), on.toString(), reason.trim().takeIf { needsReason && it.isNotEmpty() }))
    }
    /** A refusal that is about one field opens that field again. */
    fun refused(e: ApiError): Line { val f = FIELD[e.code]; return copy(problem = e, asking = f ?: asking, editing = if (f != null) false else editing, needsReason = needsReason || e.code == "RATE_REASON", confirmed = if (f != null) null else confirmed) }

    companion object {
        val FIELD = mapOf("BAD_DATE" to Field.DATE, "FUTURE_DATE" to Field.DATE, "BAD_CURRENCY" to Field.CURRENCY, "BAD_AMOUNT" to Field.AMOUNT, "BAD_DIRECTION" to Field.DIRECTION, "RATE_NEEDED" to Field.RATE, "BAD_RATE" to Field.RATE, "RATE_SOURCE" to Field.RATE, "BAD_RATE_DATE" to Field.RATE, "RATE_REASON" to Field.REASON)
        fun of(p: Proposed, extraction: String, index: Int, of: Int, home: String) = Line(extraction, index, of, p, home, day(p.date), p.description, p.direction, p.amount.orEmpty(), p.currency).ask()
        fun byHand(home: String) = Line(home = home).ask()
    }
}

/** Tidies what a person typed before it is sent. It never guesses what a number means. */
object Typed {
    /** An Arabic keyboard types Arabic digits and its own decimal mark, and the server reads Western ones. A comma stays, because it means thousands in one country and decimals in another: the server refuses it and the person decides. */
    fun number(s: String): String = buildString { for (c in s) when { c in '٠'..'٩' -> append('0' + (c - '٠')); c in '۰'..'۹' -> append('0' + (c - '۰')); c == '٫' -> append('.'); c.isWhitespace() || Character.getType(c) == Character.FORMAT.toInt() || c == '\u00a0' -> {}; else -> append(c) } }
    fun isEmail(s: String) = Regex("\\s*[^\\s@]+@[^\\s@]+\\.[^\\s@]+\\s*").matches(s)
    /** The server counts characters the way JSON does. */
    fun isNewPassword(s: String) = s.codePointCount(0, s.length) in 10..200
}
