package app.obey.ui.plans

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.unit.dp
import app.obey.api.CalendarEvent
import app.obey.api.Member
import app.obey.api.Relationship
import app.obey.api.Role

/** A plan's colours: its container, the text on it, and a solid dot or bar. */
data class PlanTone(val container: Color, val onContainer: Color, val dot: Color)

private val ROLE_ORDER = mapOf(Role.Dominant to 0, Role.Switch to 1, Role.Submissive to 2)

/** Members in a fixed order (Dominant first), so each person's plans are the same colour for everyone. */
fun planPeople(rel: Relationship?): List<Member> = rel?.members.orEmpty().sortedBy { ROLE_ORDER[it.role] ?: 3 }

@Composable
private fun warmTone(dot: Color): PlanTone {
    val c = MaterialTheme.colorScheme
    return PlanTone(dot.copy(alpha = 0.16f).compositeOver(c.surfaceContainerLowest), c.onSurface, dot)
}

/** A person's solid colour (their plans' dot), by their place in [planPeople]: the mood chart's line for them. */
@Composable
fun personDot(index: Int): Color = personTone(index).dot

@Composable
private fun personTone(index: Int): PlanTone {
    val colors = MaterialTheme.colorScheme
    val dark = colors.surface.luminance() < 0.5f
    return when (index % 2) {
        0 -> warmTone(if (dark) app.obey.ui.theme.WarmPlanDomDark else app.obey.ui.theme.WarmPlanDom)
        else -> warmTone(colors.primary)
    }
}

@Composable
private fun bothWarm(): PlanTone = warmTone(if (MaterialTheme.colorScheme.surface.luminance() < 0.5f) app.obey.ui.theme.WarmPlanBothDark else app.obey.ui.theme.WarmPlanBoth)

/** Plans for both are ink; a "Just me" plan takes its author's colour. */
@Composable
fun planTone(e: CalendarEvent, rel: Relationship?): PlanTone {
    val i = if (e.withPartner) -1 else planPeople(rel).indexOfFirst { it.userId == e.authorId }
    if (i < 0) return bothWarm()
    if (i < 0) {
        val colors = MaterialTheme.colorScheme
        return PlanTone(colors.tertiaryContainer, colors.onTertiaryContainer, colors.onSurface)
    }
    return personTone(i)
}

/** The key under the calendar: each person, then "Both". */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PlanLegend(rel: Relationship?, myId: String?, modifier: Modifier = Modifier) {
    val people = planPeople(rel)
    if (people.size < 2) return
    val colors = MaterialTheme.colorScheme
    val both = bothWarm().dot
    val entries = people.mapIndexed { i, m -> (if (m.userId == myId) "You" else m.displayName) to personTone(i).dot } + ("Both" to both)
    FlowRow(modifier, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        entries.forEach { (label, dot) ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.width(16.dp).height(2.dp).background(dot))
                Spacer(Modifier.width(6.dp))
                Text(label, style = MaterialTheme.typography.labelMedium, color = colors.onSurfaceVariant)
            }
        }
    }
}
