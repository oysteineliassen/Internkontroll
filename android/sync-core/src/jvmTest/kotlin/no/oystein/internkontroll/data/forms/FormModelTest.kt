package no.oystein.internkontroll.data.forms

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FormModelTest {
    private fun j(s: String) = Json.parseToJsonElement(s).jsonObject

    @Test
    fun `leser JSON fra nettsiden, tall blir tekst`() {
        val def = Forms.definition("table", j("""{"columns":[{"key":"nr","label":"Nr","type":"text"},{"key":"t","label":"Temp","type":"number","unit":"°C"}]}"""))
        assertEquals(listOf("nr", "t"), def.fields.map { it.key })
        val d = Forms.data(j("""{"rows":[{"id":"r1","values":{"nr":"1","t":42.5},"status":"avvik"}],"ukjent":1}"""))
        assertEquals("42.5", d.rows.single().values["t"])
        assertEquals("avvik", d.rows.single().status)
    }

    @Test
    fun `skriver og leser rundtur`() {
        val d = FormData(rows = listOf(FormRow("r1", mapOf("a" to "x"), null)))
        assertEquals(d.rows, Forms.data(Forms.toJson("table", d)).rows)
        val c = FormData(answers = mapOf("q" to ChecklistAnswer("ja", "ok")))
        assertEquals(c.answers, Forms.data(Forms.toJson("checklist", c)).answers)
    }

    @Test
    fun `kopi til ny kontroll nullstiller status og svar`() {
        val t = Forms.data(Forms.dataForNewInspection("table", j("""{"rows":[{"id":"r1","values":{"a":"x"},"status":"ok"}]}""")))
        assertEquals("x", t.rows.single().values["a"])
        assertNull(t.rows.single().status)
        assertNotEquals("r1", t.rows.single().id)
        assertTrue(Forms.isEmpty("checklist", Forms.dataForNewInspection("checklist", j("""{"answers":{"q":{"answer":"ja","comment":""}}}"""))))
    }

    @Test
    fun `tomme vedlegg og visning`() {
        assertTrue(Forms.isEmpty("fields", j("""{"values":{"a":" "}}""")))
        assertFalse(Forms.isEmpty("table", j("""{"rows":[{"id":"r","values":{},"status":null}]}""")))
        assertEquals("Ja", Forms.displayValue(FormField("k", "K", "yesno"), "ja"))
        assertEquals("29.11.2026", Forms.displayValue(FormField("k", "K", "date"), "2026-11-29"))
    }
}
