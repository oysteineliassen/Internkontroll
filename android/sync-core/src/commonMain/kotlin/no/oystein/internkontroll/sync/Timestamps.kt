package no.oystein.internkontroll.sync

import kotlinx.datetime.Instant
import kotlin.time.Duration

/**
 * Tidsstempler utveksles som ISO-8601-strenger. Postgres sender f.eks. "2026-11-27T18:55:00.123456+00:00".
 * Bruker kotlinx-datetime, som virker på både Android (JVM) og iPhone (Kotlin/Native).
 */
object Timestamps {
    fun parse(value: String): Instant = try {
        Instant.parse(value)
    } catch (e: IllegalArgumentException) {
        // Postgres kan sende "+00" uten minutter
        Instant.parse(value.replace(Regex("([+-]\\d{2})$"), "$1:00"))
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

    fun minus(value: String, duration: Duration): String = format(parse(value) - duration)
}

/** Klokke som kan byttes ut i tester. */
fun interface Clock {
    fun now(): Instant

    companion object {
        val SYSTEM = Clock { kotlinx.datetime.Clock.System.now() }
    }
}
