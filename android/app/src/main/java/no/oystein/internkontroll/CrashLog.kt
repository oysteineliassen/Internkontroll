package no.oystein.internkontroll

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.time.Instant

/**
 * Enkel krasjlogg: ved ukontrollert unntak lagres feilen til fil, og neste gang appen
 * åpnes vises den i [CrashActivity] med «Kopier»/«Del». Ingen data sendes noe sted.
 */
object CrashLog {
    private const val FILE = "last_crash.txt"

    fun file(context: Context) = File(context.filesDir, FILE)

    fun install(context: Context) {
        val app = context.applicationContext ?: context
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            runCatching { file(app).writeText(describe(error, thread.name)) }
            previous?.uncaughtException(thread, error)
        }
    }

    fun describe(error: Throwable, thread: String = Thread.currentThread().name): String {
        val sw = StringWriter()
        error.printStackTrace(PrintWriter(sw))
        return buildString {
            appendLine("Internkontroll ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
            appendLine("Tid: ${Instant.now()}")
            appendLine("Enhet: ${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
            appendLine("Tråd: $thread")
            appendLine("Supabase konfigurert: ${BuildConfig.SUPABASE_URL.isNotBlank() && BuildConfig.SUPABASE_ANON_KEY.isNotBlank()}")
            appendLine()
            append(sw.toString())
        }
    }

    fun read(context: Context): String? = file(context).takeIf { it.exists() }?.readText()

    fun clear(context: Context) { file(context).delete() }
}

/** Viser forrige krasj. Bruker vanlige Android-views (ikke Compose/Hilt) for å være robust. */
class CrashActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val report = CrashLog.read(this) ?: run { openApp(); return }
        val pad = (16 * resources.displayMetrics.density).toInt()

        val title = TextView(this).apply {
            text = "Appen krasjet sist gang"
            textSize = 20f
            setPadding(0, 0, 0, pad / 2)
        }
        val info = TextView(this).apply {
            text = "Trykk «Kopier» og lim teksten inn i chatten, så kan feilen rettes."
            setPadding(0, 0, 0, pad / 2)
        }
        val body = TextView(this).apply {
            text = report
            textSize = 11f
            setTextIsSelectable(true)
            typeface = android.graphics.Typeface.MONOSPACE
        }
        val copy = Button(this).apply {
            text = "Kopier"
            setOnClickListener {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("Krasjlogg", report))
                Toast.makeText(this@CrashActivity, "Kopiert", Toast.LENGTH_SHORT).show()
            }
        }
        val share = Button(this).apply {
            text = "Del"
            setOnClickListener {
                startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_SUBJECT, "Krasjlogg Internkontroll")
                    putExtra(Intent.EXTRA_TEXT, report)
                }, "Del krasjlogg"))
            }
        }
        val proceed = Button(this).apply {
            text = "Fortsett til appen"
            setOnClickListener { CrashLog.clear(this@CrashActivity); openApp() }
        }
        val buttons = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            addView(copy); addView(share); addView(proceed)
        }
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad * 3, pad, pad)
            addView(title); addView(info); addView(buttons); addView(body)
        }
        setContentView(ScrollView(this).apply { addView(column) })
    }

    private fun openApp() {
        startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TASK or Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }
}
