package no.oystein.internkontroll.data.forms

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import java.util.UUID

/*
 * Vedlegg (skjema/tabell/sjekkliste) – samme JSON-format som nettsiden (web/src/lib/forms.ts):
 *   definition: {"fields":[...]} | {"columns":[...]} | {"items":[{"key","text"}]}
 *   data:       {"values":{key:verdi}} | {"rows":[{"id","values":{...},"status"}]} | {"answers":{key:{"answer","comment"}}}
 * Parses tolerant (ukjente felt ignoreres, tall gjøres om til tekst) og skrives tilbake uten å miste ukjente nøkler.
 */

object FormKind { const val FIELDS = "fields"; const val TABLE = "table"; const val CHECKLIST = "checklist" }

data class FormField(val key: String, val label: String, val type: String, val options: List<String> = emptyList(), val unit: String? = null)
data class ChecklistQuestion(val key: String, val text: String)
data class FormRow(val id: String, val values: Map<String, String>, val status: String?)
data class ChecklistAnswer(val answer: String?, val comment: String)

data class FormDefinition(val fields: List<FormField>, val items: List<ChecklistQuestion>)

data class FormData(
    val values: Map<String, String> = emptyMap(),
    val rows: List<FormRow> = emptyList(),
    val answers: Map<String, ChecklistAnswer> = emptyMap(),
)

private fun JsonElement?.str(): String? = (this as? JsonPrimitive)?.contentOrNull
private fun JsonElement?.obj(): JsonObject? = this as? JsonObject
private fun JsonElement?.arr(): JsonArray? = this as? JsonArray

object Forms {
    fun definition(kind: String, json: JsonObject): FormDefinition {
        fun fields(name: String) = json[name].arr().orEmpty().mapNotNull { e ->
            val o = e.obj() ?: return@mapNotNull null
            FormField(
                key = o["key"].str() ?: return@mapNotNull null,
                label = o["label"].str().orEmpty(),
                type = o["type"].str() ?: "text",
                options = o["options"].arr().orEmpty().mapNotNull { it.str() },
                unit = o["unit"].str(),
            )
        }
        val items = json["items"].arr().orEmpty().mapNotNull { e ->
            val o = e.obj() ?: return@mapNotNull null
            ChecklistQuestion(o["key"].str() ?: return@mapNotNull null, o["text"].str().orEmpty())
        }
        return FormDefinition(if (kind == FormKind.TABLE) fields("columns") else fields("fields"), items)
    }

    private fun stringMap(o: JsonObject?): Map<String, String> =
        o?.mapNotNull { (k, v) -> v.str()?.let { k to it } }?.toMap().orEmpty()

    fun data(json: JsonObject): FormData = FormData(
        values = stringMap(json["values"].obj()),
        rows = json["rows"].arr().orEmpty().mapNotNull { e ->
            val o = e.obj() ?: return@mapNotNull null
            FormRow(o["id"].str() ?: return@mapNotNull null, stringMap(o["values"].obj()), o["status"].str())
        },
        answers = json["answers"].obj()?.mapNotNull { (k, v) ->
            val o = v.obj() ?: return@mapNotNull null
            k to ChecklistAnswer(o["answer"].str(), o["comment"].str().orEmpty())
        }?.toMap().orEmpty(),
    )

    private fun strObj(m: Map<String, String>) = JsonObject(m.mapValues { JsonPrimitive(it.value) })

    /** Skriv data som JSON (kun delene som hører til typen). */
    fun toJson(kind: String, d: FormData): JsonObject = when (kind) {
        FormKind.FIELDS -> JsonObject(mapOf("values" to strObj(d.values)))
        FormKind.TABLE -> JsonObject(mapOf("rows" to JsonArray(d.rows.map { r ->
            JsonObject(mapOf("id" to JsonPrimitive(r.id), "values" to strObj(r.values), "status" to (r.status?.let { JsonPrimitive(it) } ?: JsonNull)))
        })))
        else -> JsonObject(mapOf("answers" to JsonObject(d.answers.mapValues { (_, a) ->
            JsonObject(mapOf("answer" to (a.answer?.let { JsonPrimitive(it) } ?: JsonNull), "comment" to JsonPrimitive(a.comment)))
        })))
    }

    fun emptyData(kind: String): JsonObject = toJson(kind, FormData())

    fun newRow() = FormRow(UUID.randomUUID().toString(), emptyMap(), null)

    /**
     * Kopi til ny kontroll («Kopier tidligere kontroll»): verdier og rader beholdes,
     * status per rad og svar i sjekklister nullstilles. Samme regel som nettsiden.
     */
    fun dataForNewInspection(kind: String, json: JsonObject): JsonObject {
        val d = data(json)
        return when (kind) {
            FormKind.FIELDS -> toJson(kind, FormData(values = d.values))
            FormKind.TABLE -> toJson(kind, FormData(rows = d.rows.map { it.copy(id = UUID.randomUUID().toString(), status = null) }))
            else -> toJson(kind, FormData())
        }
    }

    fun isEmpty(kind: String, json: JsonObject): Boolean {
        val d = data(json)
        return when (kind) {
            FormKind.FIELDS -> d.values.values.none { it.isNotBlank() }
            FormKind.TABLE -> d.rows.isEmpty()
            else -> d.answers.values.none { it.answer != null || it.comment.isNotBlank() }
        }
    }

    fun displayValue(f: FormField, v: String?): String = when {
        v.isNullOrBlank() -> ""
        f.type == "yesno" -> if (v == "ja") "Ja" else if (v == "nei") "Nei" else v
        f.type == "date" && Regex("""\d{4}-\d{2}-\d{2}""").matches(v) -> "${v.substring(8, 10)}.${v.substring(5, 7)}.${v.substring(0, 4)}"
        f.unit != null -> "$v ${f.unit}"
        else -> v
    }

    fun rowSummary(columns: List<FormField>, row: FormRow, max: Int = 3): String =
        columns.mapNotNull { c -> row.values[c.key]?.takeIf { it.isNotBlank() } }.take(max).joinToString(" · ").ifBlank { "Rad" }

    fun kindLabel(kind: String) = when (kind) { FormKind.FIELDS -> "Skjema"; FormKind.TABLE -> "Tabell"; else -> "Sjekkliste" }

    fun summary(kind: String, def: FormDefinition, json: JsonObject): String {
        if (isEmpty(kind, json)) return "Ikke utfylt"
        val d = data(json)
        return when (kind) {
            FormKind.FIELDS -> "${d.values.values.count { it.isNotBlank() }} av ${def.fields.size} felt utfylt"
            FormKind.TABLE -> {
                val tested = d.rows.count { it.status != null }
                val av = d.rows.count { it.status == "avvik" }
                "${d.rows.size} rader · $tested kontrollert" + if (av > 0) " · $av avvik" else ""
            }
            else -> "${d.answers.values.count { it.answer != null }} av ${def.items.size} besvart"
        }
    }
}
