package app.obey.push

import java.net.URLDecoder
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId

/**
 * Where a tapped notification should land: the push's `url`, a path in the web app worked out by the API (links.ts),
 * so web and Android share one map. Android reads the path and opens its own screen for it.
 */
data class PushLink(val path: String, val query: Map<String, String>) {
    /** The path's parts: "/tasks/abc" is ["tasks", "abc"]. */
    val segments: List<String> get() = path.split('/').filter { it.isNotEmpty() }

    /** The dynamic it belongs to, so someone in two dynamics lands in the right one. */
    val relationshipId: String? get() = query["rel"]

    /** A plan's first day, from `at`: a date for an all-day plan, otherwise an instant put on this phone's day. */
    fun day(zone: ZoneId = ZoneId.systemDefault()): LocalDate? = query["at"]?.let { at ->
        runCatching { if (at.length == 10) LocalDate.parse(at) else OffsetDateTime.parse(at).atZoneSameInstant(zone).toLocalDate() }.getOrNull()
    }

    companion object {
        fun parse(url: String): PushLink {
            val bare = url.substringBefore('#')
            val query = bare.substringAfter('?', "").split('&').filter { it.isNotEmpty() }
                .associate { decode(it.substringBefore('=')) to decode(it.substringAfter('=', "")) }
            return PushLink(bare.substringBefore('?').trimEnd('/').ifEmpty { "/" }, query)
        }

        private fun decode(s: String) = URLDecoder.decode(s, "UTF-8")
    }
}
