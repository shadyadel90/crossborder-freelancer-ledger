package app.keepside.core

import java.time.LocalDateTime
import kotlinx.serialization.Serializable

/** One notice that the phone gives by itself. It has the name of a duty and its date, and never an amount. `at` is the clock of the phone, with no zone in it. */
@Serializable data class DateNotice(/** The rule, its date and the days ahead, so another choice of days is another notice. */ val id: String, val at: String, val due: String, val title: String, val text: String) {
    val time: LocalDateTime get() = LocalDateTime.parse(at)
}

/** Decides which notices to set. It reads no clock and touches no phone, so all of it can be tested. */
object NoticePlan {
    val CHOICES = listOf(1, 3, 7, 14, 30)
    const val USUAL = 7
    const val HOUR = 9
    /** The same as on the iPhone, which keeps 64 and drops the rest without a word. */
    const val LIMIT = 60

    /** One notice for each date, the nearest first. When the chosen day is already behind, it comes on the next morning that is not after the date. `told` holds the ids that were already given, so nothing is said twice. */
    fun of(dates: List<Deadline>, daysAhead: Int?, words: Words, now: LocalDateTime, told: Set<String> = emptySet()): List<DateNotice> {
        if (daysAhead == null) return emptyList()
        val first = if (now.hour < HOUR) now.toLocalDate() else now.toLocalDate().plusDays(1)
        return dates.mapNotNull { d ->
            val due = day(d.date) ?: return@mapNotNull null; val wanted = due.minusDays(daysAhead.toLong()); val on = if (wanted < first) first else wanted; val id = "${d.id}|$due|$daysAhead"
            if (on > due || id in told) null else DateNotice(id, on.atTime(HOUR, 0).toString(), due.toString(), words.named(d.name, d.labelKey), words.date(due))
        }.distinctBy { it.id }.sortedWith(compareBy({ it.time }, { it.id })).take(LIMIT)
    }
}

/** What gives the notices: the phone, or a stand-in in a test. */
interface Bell {
    /** Whether this phone gives notices. It is kept on the phone and starts off. */
    var on: Boolean
    /** Whether Android lets this app show them. */
    fun allowed(): Boolean
    /** The ids that were already given. */
    fun told(): Set<String>
    /** Sets these and takes away all the others. `name` is what the settings of the phone call them. */
    fun set(notices: List<DateNotice>, name: String)
    /** Takes everything away, also what was told. */
    fun clear()
}
/** A phone that gives none. */
object NoBell : Bell {
    override var on: Boolean
        get() = false
        set(_) {}
    override fun allowed() = false
    override fun told() = emptySet<String>()
    override fun set(notices: List<DateNotice>, name: String) {}
    override fun clear() {}
}
