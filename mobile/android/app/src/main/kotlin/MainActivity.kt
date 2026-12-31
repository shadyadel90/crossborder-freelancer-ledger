package app.keepside

import android.Manifest
import android.app.Application
import android.app.NotificationManager
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.OpenDocument
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.activity.result.contract.ActivityResultContracts.TakePicture
import androidx.activity.viewModels
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.core.content.FileProvider
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import app.keepside.core.Desk
import app.keepside.core.HttpServer
import app.keepside.core.Lang
import app.keepside.core.Phase
import app.keepside.core.SealedFile
import app.keepside.core.SealedShelf
import app.keepside.core.Sealer
import app.keepside.core.Services
import app.keepside.core.Session
import app.keepside.core.UPLOAD_LIMIT
import app.keepside.core.hash
import app.keepside.core.json
import app.keepside.core.nameFor
import app.keepside.core.upTo
import app.keepside.ui.App
import app.keepside.ui.Look
import app.keepside.ui.Phone
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.URI
import java.security.KeyStore
import java.util.Locale
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Holds the sample, so that a person who changes role finds the same ledger. It is made only when somebody asks for it. */
class KeepsideApp : Application() { val sample by lazy { SampleWeb(this) } }

/** AES with a key in the phone's keystore. The key cannot be read out, not even by this app. */
class KeystoreSealer(private val alias: String = "keepside.files") : Sealer {
    private val key: SecretKey by lazy {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        store.getKey(alias, null) as? SecretKey ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build()); generateKey()
        }
    }
    private fun cipher() = Cipher.getInstance("AES/GCM/NoPadding")
    override fun seal(plain: ByteArray): ByteArray = cipher().run { init(Cipher.ENCRYPT_MODE, key); iv + doFinal(plain) }
    override fun open(sealed: ByteArray): ByteArray = cipher().run { init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, sealed, 0, 12)); doFinal(sealed, 12, sealed.size - 12) }
}

class Home(private val app: Application) : AndroidViewModel(app) {
    private val files = File(app.noBackupFilesDir, "keepside")
    private val sealer = KeystoreSealer()
    private val session = SealedFile(File(files, "session"), sealer)
    private val settings = app.getSharedPreferences("settings", Context.MODE_PRIVATE)
    /** What the person chose before, or Arabic on an Arabic phone, or English. */
    private val lang = settings.getString("lang", null)?.let { runCatching { Lang.valueOf(it) }.getOrNull() } ?: if (Locale.getDefault().language == "ar") Lang.ar else Lang.en
    val desk = Desk(Services(
        server = BuildConfig.SERVER.takeIf { it.isNotEmpty() }?.also { check(URI(it).run { scheme == "https" || (BuildConfig.DEBUG && host in setOf("10.0.2.2", "localhost")) }) { "keepside.server needs an https address" } }?.let { HttpServer(it) },
        sample = { country -> (app as KeepsideApp).sample.of(country) },
        saveSession = { s -> session.write(s?.let { json.encodeToString(Session.serializer(), it).encodeToByteArray() }) }, session = { session.read()?.let { json.decodeFromString(Session.serializer(), it.decodeToString()) } },
        shelf = { email -> SealedShelf(File(files, "pages-${hash(email.lowercase().encodeToByteArray())}"), sealer) }, saveLang = { settings.edit().putString("lang", it.name).apply() }, bell = PhoneBell(app),
    ), lang)
    /** The photo stays: a phone short of memory closes this app behind the camera, and starts it again to hand over what was taken. */
    init {
        clearHanded { it.name != PHOTO || it.lastModified() < System.currentTimeMillis() - 86_400_000 }; viewModelScope.launch { desk.start() }
        viewModelScope.launch { desk.state.map { it.phase }.distinctUntilChanged().collect { if (it == Phase.SIGNED_OUT) clearHanded { true } } }
    }
    private fun clearHanded(which: (File) -> Boolean) { File(app.cacheDir, "handed").listFiles()?.filter(which)?.forEach { it.delete() } }

    /** The camera and the share sheet are handed one file each. The photo is gone once it is kept, and the other when the person signs out or the next time the app opens. */
    fun handed(name: String): File = File(File(app.cacheDir, "handed").apply { mkdirs() }, name)
    fun link(file: File): Uri = FileProvider.getUriForFile(app, "${app.packageName}.files", file)
    fun work(run: suspend Desk.() -> Unit) = viewModelScope.launch { desk.run() }

    /** A photo is made as small as a reader can still read, and any kind of picture becomes a JPEG. */
    fun addPicture(uri: Uri) = work {
        val bytes = withContext(Dispatchers.IO) { runCatching { shrunk(uri) }.getOrNull() }
        handed(PHOTO).delete(); if (bytes == null) couldNotOpen("docs.notopened") else add(bytes)
    }
    fun addFile(uri: Uri) = work {
        val found = withContext(Dispatchers.IO) { runCatching { app.contentResolver.openInputStream(uri)!!.use { it.upTo(UPLOAD_LIMIT + 1) } to app.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } }.getOrNull() }
        if (found == null) { couldNotOpen("docs.notopened"); return@work }
        val (bytes, name) = found; add(bytes, name?.takeIf { it.substringAfterLast('.').lowercase() in setOf("pdf", "png", "jpg", "jpeg", "csv") } ?: nameFor(bytes))
    }
    private fun shrunk(uri: Uri): ByteArray {
        if (Build.VERSION.SDK_INT < 28) return app.contentResolver.openInputStream(uri)!!.use { it.upTo(UPLOAD_LIMIT + 1) }
        val picture = ImageDecoder.decodeBitmap(ImageDecoder.createSource(app.contentResolver, uri)) { d, info, _ -> d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE; val long = maxOf(info.size.width, info.size.height); if (long > LONG_SIDE) d.setTargetSize(maxOf(1, info.size.width * LONG_SIDE / long), maxOf(1, info.size.height * LONG_SIDE / long)) }
        return ByteArrayOutputStream().also { picture.compress(Bitmap.CompressFormat.JPEG, 88, it) }.toByteArray()
    }
    companion object { private const val LONG_SIDE = 2600; const val PHOTO = "page.jpg" }
}

private val plex = FontFamily(Font(R.font.plex_arabic_regular), Font(R.font.plex_arabic_medium, FontWeight.Medium))

class MainActivity : ComponentActivity(), Phone {
    internal val home by viewModels<Home>()
    private val camera = registerForActivityResult(TakePicture()) { taken -> val page = home.handed(Home.PHOTO); if (taken && page.length() > 0) home.addPicture(home.link(page)) else page.delete() }
    private val pictures = registerForActivityResult(PickVisualMedia()) { it?.let(home::addPicture) }
    private val documents = registerForActivityResult(OpenDocument()) { it?.let(home::addFile) }
    private val asking = registerForActivityResult(RequestPermission()) { yes -> home.work { notices(true, yes) } }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false) // money stays out of the picture of open apps, and people can still take their own
        val still = Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        setContent {
            val st by home.desk.state.collectAsStateWithLifecycle()
            // The code takes over the account, so no picture of it is made at all.
            DisposableEffect(st.phase == Phase.CODE) { if (st.phase == Phase.CODE) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE); onDispose { window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) } }
            BackHandler { if (!home.desk.back()) finish() }
            Look(st.lang, plex, still) { App(home.desk, st, this, home.viewModelScope) }
        }
        lifecycleScope.launch { repeatOnLifecycle(Lifecycle.State.STARTED) { watchNetwork() } }
    }
    /** The phone's own camera app takes the picture, so this app asks for no permission to use it. */
    override fun photograph() = trying("docs.nocamera") { camera.launch(home.link(home.handed(Home.PHOTO))) }
    override fun pickPicture() = trying("docs.notopened") { pictures.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) }
    override fun pickFile() = trying("docs.notopened") { documents.launch(arrayOf("application/pdf", "image/png", "image/jpeg", "text/csv", "text/comma-separated-values", "text/plain")) }
    override fun openLink(url: String) { if (url.startsWith("https://")) runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } }
    override fun share(csv: ByteArray) {
        val uri = home.link(home.handed("keepside-ledger.csv").apply { writeBytes(csv) })
        runCatching { startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/csv").putExtra(Intent.EXTRA_STREAM, uri).apply { clipData = ClipData.newRawUri(null, uri) }.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null)) }
    }
    override fun shareText(text: String) { runCatching { startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)) } }
    /** Android asks from version 13 on, and only once the person has turned the switch on. Before that there is only what its settings say. */
    override fun askForNotices() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) { asking.launch(Manifest.permission.POST_NOTIFICATIONS); return }
        val yes = getSystemService(NotificationManager::class.java).areNotificationsEnabled(); home.work { notices(true, yes) }
    }
    private fun trying(key: String, open: () -> Unit) { try { open() } catch (_: RuntimeException) { home.desk.couldNotOpen(key) } }

    private suspend fun watchNetwork() {
        val net = getSystemService(ConnectivityManager::class.java)
        val back = object : ConnectivityManager.NetworkCallback() { override fun onAvailable(network: Network) { home.work { reconnected() } } }
        net.registerDefaultNetworkCallback(back)
        try { kotlinx.coroutines.awaitCancellation() } finally { net.unregisterNetworkCallback(back) }
    }
}
