package app.obey.ui.settings

import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.zIndex
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import app.obey.api.Features
import app.obey.api.Member
import app.obey.api.Relationship
import app.obey.api.Role
import app.obey.ui.common.Avatar
import app.obey.ui.onboarding.label

internal data class FeatureRow(val label: String, val help: String, val get: (Features) -> Boolean, val set: (Features, Boolean) -> Features)

internal val featureRows = listOf(
    FeatureRow("Points and rewards", "Tasks earn points that can be spent on rewards.", { it.points }, { f, on -> f.copy(points = on) }),
    FeatureRow("Consequences", "A list of consequences, and one per task if it's missed.", { it.consequences }, { f, on -> f.copy(consequences = on) }),
    FeatureRow("Rules", "A shared list of standing rules.", { it.rules }, { f, on -> f.copy(rules = on) }),
    FeatureRow("Protocols", "Exactly what's expected, and when and how it's done.", { it.protocols }, { f, on -> f.copy(protocols = on) }),
    FeatureRow("Journal", "Dated entries with a mood.", { it.journal }, { f, on -> f.copy(journal = on) }),
    FeatureRow("Stats", "How tasks are going: done and missed over time, by weekday and by task.", { it.stats }, { f, on -> f.copy(stats = on) }),
    FeatureRow("Monthly review", "A focus for each month, and a look back on it together at the end.", { it.review }, { f, on -> f.copy(review = on) }),
    FeatureRow("Location tasks", "Tasks done by getting somewhere, like the gym by 6, checked by the sub's phone.", { it.location }, { f, on -> f.copy(location = on) }),
    FeatureRow("Limits", "A shared list you each rate, from love to hard limit, seen side by side once you've both finished.", { it.limits }, { f, on -> f.copy(limits = on) }),
    FeatureRow("Agreement", "One page you both sign: why you're doing this, what each of you will do, limits and safewords.", { it.agreement }, { f, on -> f.copy(agreement = on) }),
    FeatureRow("Scenes", "Log scenes and how each of you felt about them, keep aftercare plans, and check in the day after.", { it.scenes }, { f, on -> f.copy(scenes = on) }),
    FeatureRow(
        "Chastity",
        "Locks with a set time or until released, a sealed keybox code, asks for a break or release, and consequences and rewards that add or take off time.",
        { it.chastity },
        { f, on -> f.copy(chastity = on) },
    ),
)

/** "Jake & Kitten": the relationship's own name, or everyone in it with you first. */
fun dynamicTitle(rel: Relationship, myId: String): String {
    rel.name?.let { return it }
    val names = rel.members.sortedByDescending { it.userId == myId }.map { it.displayName }
    return if (names.size > 1) names.dropLast(1).joinToString(", ") + " & " + names.last() else "${names.firstOrNull().orEmpty()} (waiting for a partner)"
}

/** The people in a dynamic as overlapping avatars. [ring] matches the surface behind them. */
@Composable
fun AvatarStack(members: List<Member>, load: suspend (String, String) -> androidx.compose.ui.graphics.ImageBitmap?, size: Dp, ring: Color, collared: (Member) -> Boolean = { false }, serif: Boolean = false) {
    Row {
        members.take(4).forEachIndexed { i, m ->
            val c = collared(m)
            Avatar(
                m.userId, m.displayName, m.avatarVersion, load,
                // A collared sub sits on top so the badge isn't hidden under the next picture.
                modifier = Modifier
                    .zIndex(if (c) 1f else 0f)
                    .offset(x = -(size / (if (serif) 4 else 5)) * i),
                size = size,
                collared = c,
                serif = serif,
                ring = ring,
                ringWidth = if (serif) 1.dp else 4.dp,
            )
        }
    }
}

internal fun inviteDefault(role: Role?): Role? = when (role) {
    Role.Dominant -> Role.Submissive
    Role.Submissive -> Role.Dominant
    else -> null
}

/** Everything about the relationship itself: who's in it, inviting, how it works, and which features are on. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun DynamicScreen(onBack: () -> Unit, startInvite: Boolean = false, startFeatures: Boolean = false, startPage: String? = null, onPlaces: () -> Unit = {}, onLocation: () -> Unit = {}, onCurfew: () -> Unit = {}, vm: SettingsViewModel = hiltViewModel()) {
    return WarmDynamicScreen(onBack, startInvite, startFeatures, vm, startPage)
}

/** Hourly from noon to 11 PM, plus whatever is stored if it's off the hour. Same list as on web. */
internal fun anytimeTimes(current: String): List<String> {
    val hours = (12..23).map { "%02d:00".format(it) }
    return if (current in hours) hours else (hours + current).sorted()
}

fun proofDaysLabel(days: Int) = when (days) {
    1 -> "A day after the task is done"
    7 -> "A week after the task is done"
    else -> "$days days after the task is done"
}

