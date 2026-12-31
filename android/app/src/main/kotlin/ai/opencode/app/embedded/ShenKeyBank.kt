package ai.opencode.app.embedded

import ai.opencode.core.dependencies.AppContext
import ai.opencode.core.dependencies.dependency
import android.content.Context
import android.system.Os
import java.io.File

/**
 * SHΞN key bank: the user's own OpenCode account keys, rotated by the
 * oc-keybank plugin inside the embedded server (Full) or on their external
 * server (Universal — same plugin + keys file installed there).
 *
 * Keys live only in app-private storage, in the embedded HOME so they survive
 * flavor switches and updates: `files/embedded/home/.config/opencode-keys.env`
 * (mode 0600), the exact file the plugin hot-reloads. Nothing is logged and
 * the UI only ever shows masked keys.
 */
object ShenKeyBank {
    private val context: Context get() = dependency(AppContext)

    val homeDir: File get() = File(context.filesDir, "embedded/home")
    val keysFile: File get() = File(homeDir, ".config/opencode-keys.env")
    val stateFile: File
        get() = File(homeDir, ".local/share/opencode/oc-keybank-state.json")

    /** Masked keys in pool order (file keys; the signed-in account is adopted by the plugin). */
    fun maskedKeys(): List<String> = readKeys().map(::mask)

    fun count(): Int = readKeys().size

    /** Adds one key (trimmed, de-duplicated). Returns false for blank/duplicate input. */
    fun addKey(raw: String): Boolean {
        val key = raw.trim()
        if (key.length < 8 || key.any { it.isWhitespace() || it == ',' || it == '"' }) return false
        val keys = readKeys()
        if (key in keys) return false
        writeKeys(keys + key)
        return true
    }

    fun removeAt(index: Int) {
        val keys = readKeys().toMutableList()
        if (index in keys.indices) {
            keys.removeAt(index)
            writeKeys(keys)
        }
    }

    /** Raw status JSON written by the plugin (masked keys only), or null before first run. */
    fun statusJson(): String? = runCatching { stateFile.readText() }.getOrNull()

    fun readKeys(): List<String> {
        val text = runCatching { keysFile.readText() }.getOrNull() ?: return emptyList()
        val body = Regex("""KEYS\s*=\s*"([^"]*)"""").find(text)?.groupValues?.get(1)
            ?: text.lineSequence().filter { !it.trimStart().startsWith("#") }.joinToString(",")
        return body.split(',', '\n').map { it.trim().trim('"') }.filter { it.isNotEmpty() }
    }

    private fun writeKeys(keys: List<String>) {
        val file = keysFile
        file.parentFile?.mkdirs()
        val tmp = File(file.parentFile, "opencode-keys.env.tmp")
        tmp.writeText("# SHΞN key bank — your own OpenCode account keys. Keep private.\nKEYS=\"${keys.joinToString(",")}\"\n")
        runCatching { Os.chmod(tmp.absolutePath, 0b110_000_000) } // 0600
        if (!tmp.renameTo(file)) {
            file.writeText(tmp.readText())
            tmp.delete()
        }
        runCatching { Os.chmod(file.absolutePath, 0b110_000_000) }
    }

    fun mask(key: String): String =
        if (key.length <= 14) "••••" else key.take(10) + "…" + key.takeLast(4)
}
