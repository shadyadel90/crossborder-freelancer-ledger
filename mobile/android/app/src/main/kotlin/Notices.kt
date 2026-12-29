package app.keepside

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import app.keepside.core.Bell
import app.keepside.core.DateNotice
import app.keepside.core.json
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.serialization.builtins.ListSerializer

/** The notices of the dates, set on this phone and sent by no server. What is kept here has the names of duties and their dates, and no amount. */
class PhoneBell(private val app: Context) : Bell {
    private val kept = app.getSharedPreferences("notices", Context.MODE_PRIVATE)
    private val kind = ListSerializer(DateNotice.serializer())
    private val alarms get() = app.getSystemService(AlarmManager::class.java)
    private val shown get() = app.getSystemService(NotificationManager::class.java)
    private var plan: List<DateNotice>
        get() = kept.getString("plan", null)?.let { runCatching { json.decodeFromString(kind, it) }.getOrNull() } ?: emptyList()
        set(value) { kept.edit().putString("plan", json.encodeToString(kind, value)).apply() }
    override var on: Boolean
        get() = kept.getBoolean("on", false)
        set(value) { kept.edit().putBoolean("on", value).apply() }

    override fun allowed() = shown.areNotificationsEnabled()
    override fun told(): Set<String> = kept.getStringSet("told", null).orEmpty().toSet()
    override fun set(notices: List<DateNotice>, name: String) {
        if (notices.isNotEmpty()) shown.createNotificationChannel(NotificationChannel(CHANNEL, name, NotificationManager.IMPORTANCE_DEFAULT))
        for (n in plan) alarms.cancel(alarm(n.id))
        plan = notices; notices.forEach(::arm)
    }
    override fun clear() { set(emptyList(), ""); kept.edit().remove("told").apply(); shown.cancelAll() }

    /** Alarms are gone after a restart, and they hold a moment and not a clock, so they are set again from what is kept. One that was missed comes now. */
    fun again() = plan.forEach(::arm)
    /** The moment has come. A notice that is late is left out once its date is over. */
    fun ring(id: String) {
        val n = plan.find { it.id == id } ?: return; plan = plan.filter { it.id != id }; kept.edit().putStringSet("told", told() + id).apply()
        if (!on || !allowed() || LocalDate.now() > LocalDate.parse(n.due)) return
        val open = PendingIntent.getActivity(app, 0, Intent(app, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        shown.notify(n.id, 0, Notification.Builder(app, CHANNEL).setSmallIcon(R.drawable.notice).setContentTitle(n.title).setContentText(n.text).setStyle(Notification.BigTextStyle().bigText(n.text)).setContentIntent(open).setAutoCancel(true).build())
    }
    /** Not to the minute: that would need a permission of its own, and a tax date does not. */
    private fun arm(n: DateNotice) = alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, n.time.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(), alarm(n.id))
    private fun alarm(id: String): PendingIntent = PendingIntent.getBroadcast(app, 0, Intent(app, NoticeReceiver::class.java).setAction(RING).setData(Uri.fromParts("keepside", id, null)), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    companion object { const val RING = "app.keepside.RING"; private const val CHANNEL = "dates" }
}

/** Woken by an alarm of this app, and by Android after a restart, an update, or a change of the clock or the time zone. */
class NoticeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val bell = PhoneBell(context.applicationContext)
        when (intent.action) {
            PhoneBell.RING -> intent.data?.schemeSpecificPart?.let(bell::ring)
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED, Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_TIME_CHANGED -> bell.again()
        }
    }
}
