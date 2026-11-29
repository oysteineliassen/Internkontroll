package no.oystein.internkontroll.platform

import kotlinx.datetime.Clock
import kotlinx.datetime.Instant
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import okio.FileSystem
import okio.Path.Companion.toPath

/** Innstillinger som Android-/iPhone-appen gir den felles koden. */
data class AppConfig(
    val supabaseUrl: String,
    val supabaseAnonKey: String,
    /** Sendes som x-ik-client; serveren låser synkede avvik for endring fra mobilappene. */
    val clientName: String,
) {
    val isSupabaseConfigured: Boolean get() = supabaseUrl.isNotBlank() && supabaseAnonKey.isNotBlank()
}

/** Bildekomprimering med plattformens bildebibliotek. */
interface ImageProcessor {
    data class Result(val width: Int, val height: Int, val sizeBytes: Long)

    /** Lengste side ≤ 2000 px, JPEG 80 %, riktig rotasjon, uten EXIF/GPS. */
    fun compress(sourcePath: String, targetPath: String): Result
}

/** Starter synk (Android: WorkManager, iPhone: i appens prosess). Synk skjer kun manuelt. */
interface SyncScheduler {
    fun syncNow()
    fun cancelAll()
}

// ---------------------------------------------------------------- filer (okio)

val fs: FileSystem get() = FileSystem.SYSTEM

fun fileExists(path: String?): Boolean = path != null && runCatching { fs.exists(path.toPath()) }.getOrDefault(false)

fun fileSize(path: String): Long = runCatching { fs.metadata(path.toPath()).size ?: 0L }.getOrDefault(0L)

fun deleteFile(path: String) {
    runCatching { fs.delete(path.toPath()) }
}

// ---------------------------------------------------------------- dato og tall

fun pad2(n: Int): String = n.toString().padStart(2, '0')

/** "2026-11-29" → "29.11.2026". */
fun LocalDate.norsk(): String = "${pad2(dayOfMonth)}.${pad2(monthNumber)}.$year"

fun Instant.norskDatoTid(zone: TimeZone = TimeZone.currentSystemDefault()): String {
    val t = toLocalDateTime(zone)
    return "${t.date.norsk()} ${pad2(t.hour)}:${pad2(t.minute)}"
}

fun nowMillis(): Long = Clock.System.now().toEpochMilliseconds()

/** Tråder for fil- og databasearbeid (IoDispatcher finnes ikke i felles kode). */
expect val IoDispatcher: kotlinx.coroutines.CoroutineDispatcher
