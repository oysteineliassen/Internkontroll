package no.oystein.internkontroll.ui

/** Argumentene fra navigasjonsruten (f.eks. id), gitt til ViewModel via Koin. */
class NavArgs(private val values: Map<String, String?>) {
    operator fun get(key: String): String? = values[key]
}
