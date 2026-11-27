package no.oystein.internkontroll.sync

import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException

/** Tidsstempler utveksles som ISO-8601-strenger. Postgres sender f.eks. "2026-11-27T18:55:00.123456+00:00". */
object Timestamps {
    fun parse(value: String): Instant = try {
        OffsetDateTime.parse(value).toInstant()
    } catch (e: DateTimeParseException) {
        // Postgres kan sende "+00" uten minutter
        OffsetDateTime.parse(value.replace(Regex("([+-]\\d{2})$"), "$1:00")).toInstant()
    }

    fun format(instant: Instant): String = instant.toString()

    /** Sammenlign to tidsstempler. null regnes som eldst. */
    fun compare(a: String?, b: String?): Int = when {
        a == null && b == null -> 0
        a == null -> -1
        b == null -> 1
        else -> parse(a).compareTo(parse(b))
    }

    fun max(a: String?, b: String): String = if (compare(a, b) >= 0) a!! else b

    fun minus(value: String, duration: Duration): String = format(parse(value).minus(duration))
}

/** Klokke som kan byttes ut i tester. */
fun interface Clock {
    fun now(): Instant

    companion object {
        val SYSTEM = Clock { Instant.now() }
    }
}
