package app.keepside.core

import java.io.IOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.URLEncoder
import java.net.UnknownHostException
import java.time.Duration
import java.time.Instant
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

/** One request to the API. `file` is a page, and everything else is JSON. */
class Ask(val method: String, val path: String, val token: String? = null, val body: JsonElement? = null, val file: ByteArray? = null, val fileName: String? = null)
class Answer(val status: Int, val body: ByteArray, val type: String = "application/json", val retryAfter: Int? = null) { constructor(status: Int, body: String, type: String = "application/json") : this(status, body.encodeToByteArray(), type); val text get() = body.decodeToString() }
/** The real server, the sample inside the app and the tests each have their own. Throws IOException when no answer came. */
fun interface Server { suspend fun send(ask: Ask): Answer }

class HttpServer(base: String, private val client: OkHttpClient = OkHttpClient.Builder().callTimeout(60, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).build()) : Server {
    private val base = base.trimEnd('/')
    override suspend fun send(ask: Ask): Answer {
        val body = when { ask.file != null -> ask.file.toRequestBody("application/octet-stream".toMediaType()); ask.body != null -> ask.body.toString().toRequestBody("application/json".toMediaType()); ask.method == "GET" -> null; else -> ByteArray(0).toRequestBody() } // an empty body never claims to be JSON, or the server refuses it
        val request = Request.Builder().url(base + ask.path).method(ask.method, body)
        ask.token?.let { request.header("Authorization", "Bearer $it") }; ask.fileName?.let { request.header("X-File-Name", encoded(it)) }
        return suspendCancellableCoroutine { go ->
            val call = client.newCall(request.build()); go.invokeOnCancellation { call.cancel() }
            call.enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) { if (go.isActive) go.resumeWithException(e) }
                override fun onResponse(call: Call, response: Response) { val got = runCatching { response.use { Answer(it.code, it.body?.bytes() ?: ByteArray(0), it.header("content-type").orEmpty(), it.header("retry-after")?.toIntOrNull()) } }; if (go.isActive) got.fold({ go.resume(it) }, { go.resumeWithException(it) }) }
            })
        }
    }
}
private fun encoded(s: String) = URLEncoder.encode(s, "UTF-8").replace("+", "%20")

/** `code` is the server's own word for what went wrong. OFFLINE: the request never left. NO_REPLY: it may have been carried out. SIGN_IN: the session is over. */
class ApiError(val code: String, val status: Int = 0, val retryAfter: Int? = null, val documentId: String? = null, /** What a SAME_PAYMENT looks like. */ val alike: List<Alike> = emptyList()) : Exception(code) {
    val isOffline get() = code == "OFFLINE" || code == "NO_REPLY"
    val endsSession get() = code == "SIGN_IN"
    /** 502 and 504 come from something in front of the server, which can give up while the server goes on. */
    val mayHaveHappened get() = code == "NO_REPLY" || code == "UNCLEAR" || status == 502 || status == 504
}
@Serializable private class Refusal(val error: Code? = null, val documentId: String? = null, val entries: List<Alike> = emptyList()) { @Serializable class Code(val code: String) }
private fun refused(a: Answer) = runCatching { json.decodeFromString(Refusal.serializer(), a.text) }.getOrNull().let { ApiError(it?.error?.code ?: "FAILED", a.status, a.retryAfter, it?.documentId, it?.entries.orEmpty()) }
private suspend fun Server.ask(a: Ask): Answer = try { send(a) } catch (e: IOException) { throw ApiError(if (e is ConnectException || e is UnknownHostException || e is NoRouteToHostException) "OFFLINE" else "NO_REPLY") }
private fun <T> read(kind: DeserializationStrategy<T>, a: Answer): T = runCatching { json.decodeFromString(kind, a.text) }.getOrElse { throw ApiError("UNCLEAR", a.status) }
private fun text(vararg xs: Pair<String, String>): JsonObject = buildJsonObject { xs.forEach { (k, v) -> put(k, v) } }

/** What nobody has to be signed in for. */
class Doors(private val server: Server) {
    private suspend fun open(path: String, vararg fields: Pair<String, String>): Issued { val a = server.ask(Ask("POST", "/v1/$path", body = text(*fields, "device" to "phone"))); if (a.status !in 200..299) throw refused(a); return read(Issued.serializer(), a) }
    suspend fun signUp(email: String, password: String, name: String, country: String) = open("accounts", "email" to email, "password" to password, "name" to name, "country" to country)
    @Serializable private class Places(val countries: List<Place>)
    suspend fun countries(): List<Place> { val a = server.ask(Ask("GET", "/v1/countries")); if (a.status !in 200..299) throw refused(a); return read(Places.serializer(), a).countries }
    suspend fun signIn(email: String, password: String) = open("sessions", "email" to email, "password" to password)
    suspend fun recover(email: String, code: String, password: String) = open("recovery", "email" to email, "code" to code, "password" to password)
    suspend fun accept(code: String, email: String, password: String, name: String) = open("invitations/accept", "code" to code, "email" to email, "password" to password, "name" to name)
}

/** Everything the phone keeps about a sign-in. The recovery code stays until the person says it is saved, so a crash on that screen does not lose it. */
@Serializable data class Session(val token: String, val expiresAt: String, val email: String, val me: Me? = null, val unsavedCode: String? = null)

/**
 * The calls of one signed-in person. Once `end` is called, every call here fails, also one that was already on its way.
 * Otherwise a page or an entry of the last person could be sent in the name of the next one.
 */
class Api(private val server: Server, session: Session, private val now: () -> Instant, private val keep: (Session) -> Unit) {
    var session = session; private set
    private var over = false
    private val renewing = Mutex()
    private var tryAgainAt = Instant.MIN

    fun remember(change: (Session) -> Session) { if (over) return; session = change(session); keep(session) }
    /** Signs out here at once, and tells the server if it can. */
    suspend fun end() { if (over) return; over = true; bye(session.token) }
    private suspend fun bye(token: String) { runCatching { server.send(Ask("DELETE", "/v1/sessions", token)) } }

    /** A phone token lasts 30 days. A week after it was made it is swapped for a new one. A renewal ends the old token, so it happens once however many callers wait. */
    private suspend fun token(): String = renewing.withLock {
        if (over) throw ApiError("SIGN_IN")
        val left = runCatching { Duration.between(now(), Instant.parse(session.expiresAt)) }.getOrDefault(Duration.ZERO)
        if (left < Duration.ofDays(23) && now() >= tryAgainAt) try {
            val a = server.ask(Ask("POST", "/v1/sessions/renew", session.token)); if (a.status !in 200..299) throw refused(a); val issued = read(Issued.serializer(), a)
            if (over) { bye(issued.token); throw ApiError("SIGN_IN") } // signing out wins over a renewal that was still running
            remember { it.copy(token = issued.token, expiresAt = issued.expiresAt) }
        } catch (e: ApiError) { if (e.endsSession) throw e; tryAgainAt = now().plusSeconds(300) } // the old token is good for weeks
        session.token
    }
    private suspend fun raw(ask: (String) -> Ask): Answer {
        repeat(2) { again ->
            val token = token(); val a = server.ask(ask(token)); if (over) throw ApiError("SIGN_IN")
            if (a.status in 200..299) return a
            val no = refused(a) // a wrong password is also a 401, and does not end the session
            // Another call may have renewed the token while this one was on its way. The server did nothing with a refused one, so sending once more is safe.
            if (!(a.status == 401 && no.endsSession) || again == 1 || session.token == token) throw no
        }
        throw ApiError("SIGN_IN")
    }
    private suspend fun <T> get(kind: DeserializationStrategy<T>, path: String): T = read(kind, raw { Ask("GET", "/v1/$path", it) })
    private suspend fun post(path: String, body: JsonElement? = null): Answer = raw { Ask("POST", "/v1/$path", it, body) }
    private fun from(before: String?) = before?.let { "?before=${encoded(it)}" } ?: ""

    @Serializable class Pages(val documents: List<PageRow>, val next: String? = null)
    @Serializable class Entries(val entries: List<Entry>, val next: String? = null)
    @Serializable private class Made(val documentId: String)

    suspend fun me() = get(Me.serializer(), "me")
    suspend fun changePassword(current: String, fresh: String) { post("me/password", text("current" to current, "password" to fresh)) }
    suspend fun close(password: String) { post("me/close", text("password" to password)) }
    suspend fun invite() = read(Invitation.serializer(), post("invitations"))

    /** A duplicate is a delivery: it is what a second try looks like when the first answer was lost. */
    suspend fun upload(bytes: ByteArray, name: String): String? = try { read(Made.serializer(), raw { Ask("POST", "/v1/documents", it, file = bytes, fileName = name) }).documentId } catch (e: ApiError) { if (e.status == 409 && e.code == "DUPLICATE") e.documentId else throw e }
    suspend fun pages(before: String? = null) = get(Pages.serializer(), "documents${from(before)}")
    suspend fun page(id: String) = get(PageDetail.serializer(), "documents/$id")
    suspend fun paper(id: String, number: Int): Paper { val a = raw { Ask("GET", "/v1/documents/$id/page?page=$number", it) }; return if (a.type.startsWith("text/")) Paper.Text(a.text) else Paper.Picture(a.body) }
    suspend fun extract(id: String) { post("documents/$id/extract") }

    @Serializable private class Offered(val offer: Offer? = null)
    /** The published rate for a day, or null when there is none. */
    suspend fun offer(currency: String, home: String, day: String) = get(Offered.serializer(), "rates?from=${encoded(currency)}&to=${encoded(home)}&day=${encoded(day)}").offer
    /** Stores nothing. */
    suspend fun preview(input: Input) = read(Preview.serializer(), post("preview", input.body()))
    suspend fun lock(input: Input, extraction: String, line: Int, said: Said? = null) = read(Locked.serializer(), post("extractions/$extraction/lines/$line/lock", input.body(said = said)))
    /** `key` is made up once per entry. The server refuses it the second time, so an entry cannot be added twice. */
    suspend fun add(input: Input, key: String, said: Said? = null) = read(Locked.serializer(), post("entries", input.body(key, said)))
    /** Sends only what is different. */
    suspend fun correct(entry: Entry, input: Input, said: Said? = null) = read(Locked.serializer(), post("entries/${entry.entryId}/correct", input.fixes(entry, said)))
    /** The entry stays in the list with the reason, and stops counting. */
    suspend fun remove(entry: String, reason: String) { post("entries/$entry/void", text("reason" to reason)) }
    suspend fun check(entry: String, question: String?) { post("entries/$entry/checks", buildJsonObject { put("state", if (question == null) "checked" else "question"); put("note", question) }) }
    suspend fun entries(before: String? = null) = get(Entries.serializer(), "entries${from(before)}")
    suspend fun entry(id: String) = get(Entry.serializer(), "entries/$id")
    suspend fun csv(): ByteArray = raw { Ask("GET", "/v1/entries.csv", it) }.body

    suspend fun overview() = get(Overview.serializer(), "overview")
    suspend fun deadlines() = get(Deadlines.serializer(), "deadlines")
    suspend fun rules() = get(RuleNotes.serializer(), "rules")

    suspend fun suggestions() = get(Suggestions.serializer(), "suggestions")
    suspend fun putAway(suggestion: String, taxYear: Int) { post("suggestions/$suggestion/away?taxYear=$taxYear") }
    suspend fun help() = get(Help.serializer(), "help")
    /** Sent once and kept nowhere on the phone, also when it does not arrive. */
    suspend fun ask(question: String, lang: Lang) = read(Help.serializer(), post("help", text("question" to question, "language" to lang.name)))
    /** The accountant who was on the screen. If the team has offered another one since, nobody is let in. */
    suspend fun letIn(request: String, accountant: String) = read(Invitation.serializer(), post("help/$request/accept", text("accountantId" to accountant)))
    suspend fun decline(request: String, accountant: String) { post("help/$request/decline", text("accountantId" to accountant)) }
    suspend fun closeHelp(request: String) { post("help/$request/close") }

    suspend fun reminders() = get(Reminders.serializer(), "reminders")
    suspend fun remind(daysAhead: Int, web: Boolean) = read(Reminders.serializer(), raw { Ask("PUT", "/v1/reminders", it, buildJsonObject { put("daysAhead", daysAhead); put("web", web) }) })

    /** One of the ways the country has, a percentage of the person's own, or neither to go back to the first way. It answers with the new figure. */
    suspend fun choose(taxYear: Int, scheme: String?, percent: String?) = read(SetAside.serializer(), post("tax-choice", buildJsonObject { put("taxYear", taxYear); scheme?.let { put("scheme", it) }; percent?.let { put("percent", it) } }))
}
