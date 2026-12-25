package app.keepside

import android.annotation.SuppressLint
import android.app.Application
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import app.keepside.core.Answer
import app.keepside.core.Server
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject

/**
 * The sample: the ledger, the arithmetic and the reader of this repository, in a web view that nobody sees and that may not reach the network.
 * It runs only the file that this app was built with, so no rule had to be written a second time in Kotlin.
 */
@SuppressLint("SetJavaScriptEnabled")
class SampleWeb(private val app: Application) {
    private val waiting = ConcurrentHashMap<String, CompletableDeferred<Answer>>()
    private val next = AtomicInteger()
    private val ready = CompletableDeferred<Unit>()
    private val web by lazy {
        WebView(app).apply {
            settings.javaScriptEnabled = true
            settings.blockNetworkLoads = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            addJavascriptInterface(Bridge(), "Bridge")
            webViewClient = object : WebViewClient() { override fun onPageFinished(view: WebView, url: String?) { ready.complete(Unit) } }
            val script = app.assets.open("sample.js").use { it.readBytes().decodeToString() }.replace("</script", "<\\/script")
            // An https address, because the reader needs `crypto.subtle`, and a page without one is not given it. Nothing is fetched from it.
            loadDataWithBaseURL("https://localhost/", "<!doctype html><meta charset=utf-8><script>$script</script>", "text/html", "utf-8", null)
        }
    }
    inner class Bridge {
        /** Called on a thread of the web view, with text that the script made. */
@JavascriptInterface fun answer(id: String, json: String) { val a = JSONObject(json); val body = a.opt("body"); waiting.remove(id)?.complete(Answer(a.getInt("status"), if (body == null || body == JSONObject.NULL) "" else body.toString(), if (body is String) "text/plain" else "application/json")) }
    }
    /** A page goes to the sample without its bytes: the sample has statements of its own, so nobody's real one gets in. */
    fun of(country: String) = Server { ask ->
        val id = next.incrementAndGet().toString(); val answer = CompletableDeferred<Answer>().also { waiting[id] = it }
        withContext(Dispatchers.Main) {
            val view = web; withTimeoutOrNull(10_000) { ready.await() } ?: throw IOException("The sample did not start")
            view.evaluateJavascript("sample(${listOf(id, country, ask.method, ask.path, ask.token, ask.body?.toString()).joinToString(",") { if (it == null) "null" else JSONObject.quote(it) }})", null)
        }
        withTimeoutOrNull(15_000) { answer.await() } ?: run { waiting.remove(id); throw IOException("The sample did not answer") }
    }
}
