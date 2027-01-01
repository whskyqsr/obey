package app.obey.ui.scenes

import androidx.compose.runtime.Composable
import app.obey.api.AftercarePlan
import app.obey.api.Scene
import app.obey.data.Session
import app.obey.ui.common.parseInstant
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

/** Today's scenes and everyone's aftercare plans, while scenes are on and the dynamic isn't read-only. */
data class TodayScenes(val scenes: List<Scene>, val plans: List<AftercarePlan>)

private val DAY = Duration.ofDays(1)

/** "last night" for an evening scene, "yesterday" otherwise, as the server words the push. */
internal fun whenWas(s: Scene): String {
    val zone = runCatching { ZoneId.of(s.timezone) }.getOrDefault(ZoneId.systemDefault())
    val hour = parseInstant(s.occurredAt).atZone(zone).hour
    return if (hour >= 17 || hour < 4) "last night" else "yesterday"
}

/** The newest scene logged in the last day whose aftercare I haven't closed. */
fun freshScene(scenes: List<Scene>, now: Instant = Instant.now()): Scene? =
    scenes.firstOrNull { Duration.between(parseInstant(it.createdAt), now) < DAY && !it.aftercareDone }

/** The newest scene whose next-day check-in opened in the last three days and that I haven't answered. */
fun sceneToCheck(scenes: List<Scene>, me: String, now: Instant = Instant.now()): Scene? = scenes.firstOrNull { s ->
    val from = parseInstant(s.checkFrom)
    !now.isBefore(from) && now.isBefore(from.plus(DAY.multipliedBy(3))) && s.checks.none { it.userId == me }
}

/**
 * On Today, right after a scene: the others' aftercare plans until closed (for a day), and the next morning the check-in
 * until answered (for three days). Only the latest scene of each shows.
 */
@Composable
fun SceneCards(data: TodayScenes, session: Session, busy: Boolean, onAftercareDone: (Scene) -> Unit, onOpen: (String) -> Unit, onCheck: (Scene, Int, String) -> Unit) {
    val me = session.userId
    val fresh = freshScene(data.scenes)
    val theirs = data.plans.filter { it.userId != me && (it.needs.isNotEmpty() || it.note.isNotBlank()) }
    val check = sceneToCheck(data.scenes, me)
    if ((fresh == null || theirs.isEmpty()) && check == null) return
    // Round 3 draws these as Needs you cards (board 026).
    WarmSceneCards(fresh.takeIf { theirs.isNotEmpty() }, theirs, check, session, busy, onAftercareDone, onOpen, onCheck)
}
