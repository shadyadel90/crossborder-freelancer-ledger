package app.keepside.core

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest
import java.time.Instant
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer

/** Encrypts and decrypts with a key that never leaves the phone. */
interface Sealer { fun seal(plain: ByteArray): ByteArray; fun open(sealed: ByteArray): ByteArray }
/** A small encrypted file. It is written beside the old one and then moved over it, so a crash leaves one of the two whole. */
class SealedFile(private val file: File, private val sealer: Sealer) {
    fun read(): ByteArray? = if (file.exists()) sealer.open(file.readBytes()) else null
    fun write(plain: ByteArray?) {
        if (plain == null) { file.delete(); return }
        file.parentFile?.mkdirs(); val next = File(file.path + ".next"); next.outputStream().use { it.write(sealer.seal(plain)); it.fd.sync() }
        if (!next.renameTo(file)) throw IOException("Could not replace ${file.name}")
    }
}

/** A page kept on this phone until the server has it. Its key is the SHA-256 of its bytes, which the server uses to spot duplicates, so a second try after a lost answer is harmless.
 *  Only pages wait here. A figure is never kept to be saved later. */
@Serializable data class Kept(val key: String, val name: String, val at: Long, val attempts: Int = 0, val notBefore: Long = 0, /** Why the server will never take this file. */ val refusal: String? = null)

/** The server takes no more than this in one file. */
const val UPLOAD_LIMIT = 10 * 1024 * 1024
/** Reads no further than this, so a file of any size cannot fill the memory. */
fun InputStream.upTo(limit: Int): ByteArray {
    val out = ByteArrayOutputStream(); val part = ByteArray(64 * 1024)
    while (out.size() < limit) { val n = read(part, 0, minOf(part.size, limit - out.size())); if (n < 0) break; out.write(part, 0, n) }
    return out.toByteArray()
}
fun hash(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
/** The server compares name and content, so the name of a photo follows its first bytes. */
fun nameFor(b: ByteArray): String {
    fun starts(vararg x: Int) = b.size > x.size && x.withIndex().all { (i, v) -> b[i] == v.toByte() }
    return "page." + when { starts(0xFF, 0xD8, 0xFF) -> "jpg"; starts(0x89, 0x50, 0x4E, 0x47) -> "png"; starts(0x25, 0x50, 0x44, 0x46, 0x2D) -> "pdf"; else -> "csv" }
}

interface Shelf { fun all(): List<Kept>; fun put(items: List<Kept>); fun bytes(key: String): ByteArray?; fun save(key: String, bytes: ByteArray?) }
class MemoryShelf : Shelf { private var items = emptyList<Kept>(); private val files = mutableMapOf<String, ByteArray>(); override fun all() = items; override fun put(items: List<Kept>) { this.items = items }; override fun bytes(key: String) = files[key]; override fun save(key: String, bytes: ByteArray?) { if (bytes == null) files -= key else files[key] = bytes } }
/** One folder for each person, so a page of one is never sent in the name of another. */
class SealedShelf(private val dir: File, private val sealer: Sealer) : Shelf {
    private val kind = ListSerializer(Kept.serializer()); private val list = SealedFile(File(dir, "list"), sealer)
    init { all() } // a list that cannot be read must be known now, not after somebody has taken a photo
    override fun all() = list.read()?.let { json.decodeFromString(kind, it.decodeToString()) } ?: emptyList()
    override fun put(items: List<Kept>) = list.write(json.encodeToString(kind, items).encodeToByteArray())
    override fun bytes(key: String) = SealedFile(File(dir, key), sealer).read()
    override fun save(key: String, bytes: ByteArray?) = SealedFile(File(dir, key), sealer).write(bytes)
}

/** Sends what is waiting, one page at a time. A page leaves the phone only after the server said that it has it. It never becomes an entry here: that takes a person who looks. */
class Outbox(private val shelf: Shelf, private val api: Api, private val now: () -> Instant) {
    private val sending = Mutex()
    fun all(): List<Kept> = shelf.all()
    /** The same bytes twice are one page. If the server refused them before, they get another try. */
    fun add(bytes: ByteArray, name: String): Kept { val k = Kept(hash(bytes), name, now().toEpochMilli()); shelf.save(k.key, bytes); shelf.put(shelf.all().filter { it.key != k.key } + k); return k }
    fun remove(key: String) { shelf.put(shelf.all().filter { it.key != key }); shelf.save(key, null) }
    fun clear() { for (k in shelf.all()) remove(k.key) }

    /** Gives the server's id for each page it took. `everything` is for when the network is back or the person asks. */
    suspend fun send(everything: Boolean): Map<String, String?> = sending.withLock {
        val taken = mutableMapOf<String, String?>()
        for (k in shelf.all().filter { it.refusal == null && (everything || it.notBefore <= now().toEpochMilli()) }) {
            val bytes = runCatching { shelf.bytes(k.key) }.getOrNull() ?: continue
            try { taken[k.key] = api.upload(bytes, k.name); remove(k.key) } catch (e: ApiError) {
                when {
                    e.endsSession || e.status == 401 || e.status == 403 -> throw e
                    e.status == 413 -> change(k.key) { it.copy(refusal = "TOO_LARGE") }
                    e.status in listOf(400, 415, 422) -> change(k.key) { it.copy(refusal = e.code) }
                    // Half a minute, then twice as long each time, up to an hour. What stopped this page would stop the next one too.
                    else -> { change(k.key) { it.copy(attempts = it.attempts + 1, notBefore = now().toEpochMilli() + maxOf((e.retryAfter ?: 0) * 1000L, minOf(3_600_000L, 30_000L shl minOf(it.attempts, 10)))) }; break }
                }
            }
        }
        taken
    }
    private fun change(key: String, f: (Kept) -> Kept) = shelf.put(shelf.all().map { if (it.key == key) f(it) else it })
}
