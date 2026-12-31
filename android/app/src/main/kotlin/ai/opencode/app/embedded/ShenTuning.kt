package ai.opencode.app.embedded

import ai.opencode.core.dependencies.AppContext
import ai.opencode.core.dependencies.dependency
import ai.opencode.core.log.AppLog
import android.content.Context
import java.io.File
import java.security.MessageDigest
import java.util.zip.ZipInputStream

/**
 * SHΞN Tuning pack: Android_Opencode_Tuning skills + setups bundled as
 * `assets/shen-tuning.zip` in BOTH flavors (~1 MB of text; Belendershen ships
 * as skill+setup only and downloads its binary on demand with permission).
 *
 * Full: [installIntoEmbeddedHome] copies skills into the embedded server's
 * config dir before launch so the agent discovers them natively, and setups
 * alongside for the agent to run when asked.
 * Universal: the pack is extracted to app storage and the Servers screen
 * explains how to install the same pack + oc-keybank plugin on the external
 * server; the client alone cannot inject skills into a remote server.
 */
object ShenTuning {
    private const val ZIP_ASSET = "shen-tuning.zip"
    private const val MANIFEST_ASSET = "shen-tuning.json"

    private val context: Context get() = dependency(AppContext)

    data class Manifest(
        val sourceCommit: String?,
        val skills: List<String>,
        val setups: List<String>,
        val zipSha256: String?,
    )

    fun manifest(): Manifest? {
        val text = runCatching {
            context.assets.open(MANIFEST_ASSET).bufferedReader().use { it.readText() }
        }.getOrNull() ?: return null
        fun stringList(name: String): List<String> {
            val body = Regex(""""$name"\s*:\s*\[([^\]]*)]""").find(text)?.groupValues?.get(1) ?: return emptyList()
            return Regex(""""([^"]+)"""").findAll(body).map { it.groupValues[1] }.toList()
        }
        fun string(name: String): String? =
            Regex(""""$name"\s*:\s*"([^"]+)"""").find(text)?.groupValues?.get(1)
        return Manifest(
            sourceCommit = string("sourceCommit"),
            skills = stringList("skills"),
            setups = stringList("setups"),
            zipSha256 = string("zipSha256"),
        )
    }

    /** Extracts the pack to `files/tuning-<sha12>/` once; returns the `tuning/` root inside. */
    fun extract(): File? {
        val manifest = manifest() ?: return null
        val tag = (manifest.zipSha256 ?: "dev").take(12)
        val target = File(context.filesDir, "tuning-$tag")
        val root = File(target, "tuning")
        if (File(target, ".complete").exists()) return root
        val expected = manifest.zipSha256
        if (expected != null) {
            val digest = MessageDigest.getInstance("SHA-256")
            context.assets.open(ZIP_ASSET).use { input ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    digest.update(buffer, 0, read)
                }
            }
            val actual = digest.digest().joinToString("") { "%02x".format(it) }
            check(actual.equals(expected, ignoreCase = true)) { "Tuning pack checksum mismatch." }
        }
        val tmp = File(context.filesDir, "tuning-$tag.tmp")
        tmp.deleteRecursively()
        tmp.mkdirs()
        ZipInputStream(context.assets.open(ZIP_ASSET)).use { zip ->
            while (true) {
                val entry = zip.nextEntry ?: break
                val out = File(tmp, entry.name)
                require(out.canonicalPath.startsWith(tmp.canonicalPath + File.separator)) {
                    "Tuning pack entry escapes its directory: ${entry.name}"
                }
                if (entry.isDirectory) out.mkdirs() else {
                    out.parentFile?.mkdirs()
                    out.outputStream().use { zip.copyTo(it) }
                }
                zip.closeEntry()
            }
        }
        File(tmp, ".complete").writeText(tag)
        target.deleteRecursively()
        check(tmp.renameTo(target)) { "Could not install the tuning pack." }
        context.filesDir.listFiles()
            ?.filter { it.name.startsWith("tuning-") && it != target }
            ?.forEach { it.deleteRecursively() }
        AppLog.app.notice { "SHΞN tuning pack extracted" }
        return root
    }

    /**
     * Copies bundled skills/setups into the embedded HOME config. Existing user
     * files win: a skill the user edited on-device is never overwritten, only
     * missing ones are added. Returns how many skills are present afterwards.
     */
    fun installIntoEmbeddedHome(homeDir: File): Int {
        val root = runCatching { extract() }.getOrNull() ?: return 0
        val configDir = File(homeDir, ".config/opencode")
        var present = 0
        File(root, "skills").listFiles()?.filter { it.isDirectory }?.forEach { skill ->
            val dest = File(configDir, "skills/${skill.name}")
            if (!dest.exists()) copyTree(skill, dest)
            if (dest.exists()) present++
        }
        File(root, "setups").listFiles()?.filter { it.isDirectory }?.forEach { setup ->
            val dest = File(configDir, "shen-setups/${setup.name}")
            if (!dest.exists()) copyTree(setup, dest)
        }
        val strategies = File(root, "strategies")
        if (strategies.isDirectory) {
            val dest = File(configDir, "shen-strategies")
            if (!dest.exists()) copyTree(strategies, dest)
        }
        return present
    }

    private fun copyTree(src: File, dest: File) {
        src.walkTopDown().forEach { file ->
            val rel = file.relativeTo(src).path
            val out = if (rel.isEmpty()) dest else File(dest, rel)
            if (file.isDirectory) out.mkdirs() else {
                out.parentFile?.mkdirs()
                file.inputStream().use { input -> out.outputStream().use { input.copyTo(it) } }
            }
        }
    }
}
