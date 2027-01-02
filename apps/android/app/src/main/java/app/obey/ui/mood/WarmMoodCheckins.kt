package app.obey.ui.mood

import app.obey.ui.common.formatClock
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Battery0Bar
import androidx.compose.material.icons.filled.Battery2Bar
import androidx.compose.material.icons.filled.Battery4Bar
import androidx.compose.material.icons.filled.Battery5Bar
import androidx.compose.material.icons.filled.BatteryFull
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.SentimentDissatisfied
import androidx.compose.material.icons.outlined.SentimentNeutral
import androidx.compose.material.icons.outlined.AddReaction
import androidx.compose.material.icons.outlined.HourglassEmpty
import androidx.compose.material.icons.outlined.SentimentSatisfied
import androidx.compose.material.icons.outlined.SentimentVeryDissatisfied
import androidx.compose.material.icons.outlined.SentimentVerySatisfied
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import app.obey.api.MoodCheckin
import app.obey.api.MoodAlertsInput
import app.obey.api.MoodCheckinChange
import app.obey.api.MoodCheckinInput
import app.obey.api.MOOD_CHANGE_MINUTES
import app.obey.api.MoodCheckinSetting
import app.obey.api.MoodCheckinSettingInput
import app.obey.api.MoodCheckins
import app.obey.api.MoodReplyInput
import app.obey.api.MoodWordsInput
import app.obey.api.MOOD_WORDS
import app.obey.api.feelingLine
import app.obey.api.uniqueWords
import app.obey.api.ObeyApi
import app.obey.api.Role as MemberRole
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.ui.common.BaseViewModel
import app.obey.ui.kit.Chips
import app.obey.ui.kit.Field
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.Group
import app.obey.ui.kit.GroupTitle
import app.obey.ui.kit.KitType
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.Panel
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.RowDivider
import app.obey.ui.kit.RowValue
import app.obey.ui.kit.Rows
import app.obey.ui.kit.Status
import app.obey.ui.kit.SwitchRow
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.kit.ToggleChip
import app.obey.ui.kit.Tone
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/*
 * Mood and energy check-ins, round 3 (mockups redesign-2026-12c/mood-energy, approved as drawn): the setting (a
 * Dominant can turn it on for their submissive), the card on Today until it's answered, the partner's answer, a low
 * mood in Needs you (low energy alone isn't), and the "Mood and energy" chart. Not a task: nothing is missed or counted.
 */

val MOODS = listOf("Low", "Meh", "Okay", "Good", "Great")
val ENERGIES = listOf("Drained", "Tired", "Okay", "Good", "Energized")
private val FACES = listOf(
    Icons.Outlined.SentimentVeryDissatisfied,
    Icons.Outlined.SentimentDissatisfied,
    Icons.Outlined.SentimentNeutral,
    Icons.Outlined.SentimentSatisfied,
    Icons.Outlined.SentimentVerySatisfied,
)
private val BATTERIES = listOf(Icons.Filled.Battery0Bar, Icons.Filled.Battery2Bar, Icons.Filled.Battery4Bar, Icons.Filled.Battery5Bar, Icons.Filled.BatteryFull)
private val DAYS = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")
private val clock = DateTimeFormatter.ofPattern("h:mm a")
private fun fmt(t: String) = runCatching { LocalTime.parse(t).format(clock) }.getOrDefault(t)

/** "Good, but tired", "Low and drained", or just the mood. */
fun moodWords(mood: Int, energy: Int?): String {
    val m = MOODS[mood - 1]
    if (energy == null || energy == 3) return m
    val e = ENERGIES[energy - 1].lowercase()
    // Not "Good and good".
    if (e == m.lowercase()) return "$m, with $e energy"
    return if ((mood >= 3) == (energy >= 3)) "$m and $e" else "$m, but $e"
}

private fun partOfDay(slot: String?) = when {
    slot == null -> null
    slot < "12:00" -> "morning"
    slot < "17:00" -> "afternoon"
    else -> "evening"
}

fun checkinName(slot: String?) = partOfDay(slot)?.let { "${it.replaceFirstChar(Char::uppercase)} check-in" } ?: "Check-in"

/** "Today, 9:02 AM" / "Yesterday, 9:14 PM" / "Mon, 9:14 PM". */
private fun whenText(iso: String): String {
    val at = runCatching { Instant.parse(iso).atZone(ZoneId.systemDefault()) }.getOrNull() ?: return ""
    val t = at.toLocalTime().format(clock)
    val d = at.toLocalDate()
    val today = LocalDate.now()
    return when (d) {
        today -> "Today, $t"
        today.minusDays(1) -> "Yesterday, $t"
        else -> "${d.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.getDefault())}, $t"
    }
}

@HiltViewModel
class MoodCheckinViewModel @Inject constructor(private val api: ObeyApi, private val sessions: SessionRepository) : BaseViewModel() {
    val session: Session? get() = sessions.session
    private val _data = MutableStateFlow<MoodCheckins?>(null)
    val data: StateFlow<MoodCheckins?> = _data.asStateFlow()
    private var days = 7

    fun load(days: Int = this.days) {
        this.days = days
        viewModelScope.launch {
            // The zone lets my own check-in times follow my clock when I travel.
            runCatching { api.moodCheckins(sessions.requireRelationshipId(), days, ZoneId.systemDefault().id) }.onSuccess { if (days == this@MoodCheckinViewModel.days) _data.value = it }
        }
    }

    private val zone get() = ZoneId.systemDefault().id

    fun set(userId: String, on: Boolean, times: List<String>, days: List<Int>?, energy: Boolean) = action {
        api.setMoodCheckin(sessions.requireRelationshipId(), userId, MoodCheckinSettingInput(on, times.sorted(), days, energy, zone))
        load()
    }

    fun answer(mood: Int, energy: Int?, words: List<String>, note: String?, slot: String?, onDone: () -> Unit) = action {
        api.answerMood(sessions.requireRelationshipId(), MoodCheckinInput(mood, energy, note?.trim()?.ifEmpty { null }, words = words, slot = slot, timezone = zone))
        onDone()
        load()
    }

    fun change(id: String, mood: Int, energy: Int?, words: List<String>, note: String?, onDone: () -> Unit) = action {
        api.changeMood(sessions.requireRelationshipId(), id, MoodCheckinChange(mood, energy, note?.trim()?.ifEmpty { null }, words))
        onDone()
        load()
    }

    fun setAlerts(alerts: String) = action {
        _data.value = _data.value?.copy(alerts = alerts)
        api.setMoodAlerts(sessions.requireRelationshipId(), MoodAlertsInput(alerts))
        load()
    }

    /** My own feeling words to pick from. */
    fun setWords(words: List<String>, onDone: () -> Unit) = action {
        api.setMoodWords(sessions.requireRelationshipId(), MoodWordsInput(words))
        onDone()
        load()
    }

    /** A Dominant's alert words: the partner's words that always tell them and wait in Needs you. */
    fun setAlertWords(words: List<String>) = action {
        _data.value = _data.value?.copy(alertWords = words)
        api.setMoodAlertWords(sessions.requireRelationshipId(), MoodWordsInput(words))
        load()
    }

    fun seen(id: String) = action {
        api.moodSeen(sessions.requireRelationshipId(), id)
        load()
    }

    fun reply(id: String, text: String, onDone: () -> Unit) = action {
        api.moodReply(sessions.requireRelationshipId(), id, MoodReplyInput(text.trim()))
        onDone()
        load()
    }
}

// ---------- The five faces and batteries

@Composable
internal fun Scale(energy: Boolean, value: Int?, onPick: (Int) -> Unit, size: Dp = 48.dp) {
    val c = MaterialTheme.colorScheme
    val labels = if (energy) ENERGIES else MOODS
    val icons: List<ImageVector> = if (energy) BATTERIES else FACES
    Row(Modifier.fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.SpaceBetween) {
        labels.forEachIndexed { i, l ->
            val on = value == i + 1
            Column(
                Modifier.weight(1f).selectable(selected = on, role = Role.RadioButton, onClick = { onPick(i + 1) }),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Box(
                    Modifier.size(size).clip(CircleShape)
                        .then(if (on) Modifier.background(c.primary) else Modifier.background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, CircleShape)),
                    contentAlignment = Alignment.Center,
                ) { Icon(icons[i], null, tint = if (on) c.onPrimary else c.primary, modifier = Modifier.size(size * 0.56f)) }
                Text(l, style = KitType.rowSub, color = if (on) c.onSurface else c.outline, maxLines = 1)
            }
        }
    }
}

/**
 * The faces, the batteries if asked, and once one is tapped a word for the partner and Send, all in the card (Jake,
 * Jan 1 2027: the panel over the card was jarring). [start] fills it in to change an answer.
 */
@Composable
private fun AnswerForm(askEnergy: Boolean, start: MoodCheckin?, action: String, busy: Boolean, partner: String?, myWords: List<String>, onSend: (Int, Int?, List<String>, String?) -> Unit, onCancel: (() -> Unit)? = null) {
    var mood by remember { mutableStateOf(start?.mood) }
    var energy by remember { mutableStateOf(start?.energy) }
    var note by remember { mutableStateOf(start?.note ?: "") }
    var words by remember { mutableStateOf(start?.words ?: emptyList()) }
    val c = MaterialTheme.colorScheme
    Field("Mood") { Scale(false, mood, { mood = it }, size = 44.dp) }
    if (askEnergy) Field("Energy") { Scale(true, energy, { energy = it }, size = 44.dp) }
    if (mood != null || energy != null) {
        // Feeling words (Jake, Jan 2 2027): optional, any number, all of them whatever the face.
        val offered = uniqueWords(myWords + words)
        if (offered.isNotEmpty()) WordChips("Feeling", offered, words) { w -> words = if (words.any { it.equals(w, true) }) words.filterNot { it.equals(w, true) } else words + w }
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            TextInput(note, { if (it.length <= 300) note = it }, "A note", placeholder = partner?.let { "A note for $it (optional)" } ?: "A note (optional)")
            PrimaryButton(action, enabled = mood != null && (!askEnergy || energy != null), busy = busy, onClick = { onSend(mood!!, if (askEnergy) energy else null, words, note) })
            if (onCancel != null) Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { TextAction("Cancel", onCancel) }
        }
    } else if (partner != null || onCancel != null) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(partner?.let { "$it sees your answers." } ?: "", style = KitType.rowSub, color = c.outline, modifier = Modifier.weight(1f))
            if (onCancel != null) TextAction("Cancel", onCancel)
        }
    }
}

/** Words to toggle, as chips that wrap. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WordChips(label: String, words: List<String>, on: List<String>, onFlip: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = KitType.fieldLabel, color = MaterialTheme.colorScheme.onSurfaceVariant)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            words.forEach { w -> ToggleChip(w, on = on.any { it.equals(w, true) }, onClick = { onFlip(w) }) }
        }
    }
}

/** The badges' column, which the rows under them line up with: wide enough for "Energized". */
private val BADGE_W = 120.dp

/** An answer's face and battery, each with its word under it (Jake picked "Icons with labels", Jan 1 2027). */
@Composable
private fun Badges(a: MoodCheckin, quiet: Boolean) {
    val c = MaterialTheme.colorScheme
    val tint = if (quiet) c.outline else c.primary
    Row(Modifier.width(BADGE_W)) {
        listOfNotNull(FACES[a.mood - 1] to MOODS[a.mood - 1], a.energy?.let { BATTERIES[it - 1] to ENERGIES[it - 1] }).forEach { (icon, word) ->
            Column(Modifier.width(60.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Icon(icon, null, tint = tint, modifier = Modifier.size(28.dp))
                Text(word, style = KitType.rowSub, color = c.outline, maxLines = 1)
            }
        }
    }
}

/** One answer as a line: the badges, who, when and the note. Mine for an hour after sending, and the partner's on Today. */
@Composable
private fun MoodLine(a: MoodCheckin, who: String, showName: Boolean = true, quiet: Boolean = false, hideNote: Boolean = false, onClick: () -> Unit, trailing: (@Composable RowScope.() -> Unit)? = null) {
    // The name leads only when it tells people apart (Jake, Jan 2 2027): with one partner, the next line moves up.
    val lines = listOfNotNull(
        who.takeIf { showName },
        a.words.takeIf { it.isNotEmpty() }?.let(::feelingLine),
        listOfNotNull(whenText(a.createdAt), a.note?.takeIf { !hideNote }?.let { "“$it”" }).joinToString(" · "),
    )
    ListRow(
        lines.first(),
        lines.drop(1).joinToString("\n").ifEmpty { null },
        lead = { Badges(a, quiet) },
        trailing = trailing,
        chevron = trailing == null,
        dim = quiet,
        label = "$who: ${moodWords(a.mood, a.energy)}",
        onClick = onClick,
    )
}

/** Ticks once the hour to change an answer is up, so the line goes away on its own. */
@Composable
private fun rememberNow(until: Long?): Long {
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    LaunchedEffect(until) {
        val left = (until ?: return@LaunchedEffect) - System.currentTimeMillis()
        if (left > 0) { kotlinx.coroutines.delay(left + 500); now = System.currentTimeMillis() }
    }
    return now
}

/** What the icon beside "Today" opened: my last answer to change (within the hour), a new one, or nothing. */
private enum class MoodOpen { Change, New }
private val moodOpen = MutableStateFlow<MoodOpen?>(null)

/** One view model for the icon and the card, so an answer sent from one shows on the other. */
private const val MOOD_TODAY = "mood-ask"

private fun isToday(iso: String) = runCatching { Instant.parse(iso).atZone(ZoneId.systemDefault()).toLocalDate() == LocalDate.now() }.getOrDefault(false)

/**
 * My mood beside "Today", all day (Jake, Jan 1 2027: a line on Today clutters it): today's latest answer as a face
 * and battery, or an empty face before the first one (a check-in that's due shows its own card below; Jake: no dot). Tapping changes the answer
 * within the hour it can be changed, or else adds a new one. While one is due, its card is already just below.
 */
@Composable
fun WarmMoodHeaderButton(vm: MoodCheckinViewModel = hiltViewModel(key = MOOD_TODAY)) {
    // Again whenever the app comes back (say, from a check-in's notification): a check-in that opened meanwhile shows.
    LifecycleResumeEffect(Unit) {
        vm.load(2)
        onPauseOrDispose { }
    }
    val data by vm.data.collectAsStateWithLifecycle()
    val open by moodOpen.collectAsStateWithLifecycle()
    val s = vm.session ?: return
    if (s.readOnly) return
    val mine = data?.settings?.firstOrNull { it.userId == s.userId }
    val last = data?.recent?.firstOrNull { it.userId == s.userId }
    val todays = last?.takeIf { isToday(it.createdAt) }
    val until = last?.let { runCatching { Instant.parse(it.createdAt).toEpochMilli() + MOOD_CHANGE_MINUTES * 60_000 }.getOrNull() }
    val changeable = until != null && until > rememberNow(until)
    // Hidden only while the card below is open. A change left open when its hour ran out draws no card, so the icon
    // comes back (it used to vanish until the app was closed).
    if (open == MoodOpen.New || (open == MoodOpen.Change && changeable)) return
    if (mine == null && todays == null) return
    val due = data?.due
    val c = MaterialTheme.colorScheme
    val words = todays?.let { moodWords(it.mood, it.energy) }
    val label = when {
        due != null -> "${checkinName(due)} is due"
        changeable && words != null -> "Your mood: $words. Change it"
        words != null -> "Your mood: $words. Update it"
        else -> "How are you feeling?"
    }
    val tint = if (todays != null) c.primary else c.outline
    Box {
        Row(
            Modifier.height(40.dp).clip(CircleShape).border(1.dp, c.outlineVariant, CircleShape)
                .clickable(onClickLabel = label) { if (due == null) moodOpen.value = if (changeable) MoodOpen.Change else MoodOpen.New }
                .semantics { contentDescription = label }
                .padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            // Before today's first answer, a face with a plus: the plain neutral face is the "Okay" answer.
            Icon(if (todays != null) FACES[todays.mood - 1] else Icons.Outlined.AddReaction, null, tint = tint, modifier = Modifier.size(22.dp))
            todays?.energy?.let { Icon(BATTERIES[it - 1], null, tint = tint, modifier = Modifier.size(22.dp)) }
        }
    }
}

/**
 * Board C, answered in place: while a check-in is due, or when the icon beside "Today" opens it (to change my answer
 * within the hour, or to add a new one). Draws nothing otherwise.
 */
@Composable
fun WarmMoodAskCard(vm: MoodCheckinViewModel = hiltViewModel(key = MOOD_TODAY)) {
    // Again whenever the app comes back (say, from a check-in's notification): a check-in that opened meanwhile shows.
    LifecycleResumeEffect(Unit) {
        vm.load(2)
        onPauseOrDispose { }
    }
    val data by vm.data.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val open by moodOpen.collectAsStateWithLifecycle()
    val s = vm.session ?: return
    if (s.readOnly) return
    val due = data?.due
    val mine = data?.settings?.firstOrNull { it.userId == s.userId }
    val last = data?.recent?.firstOrNull { it.userId == s.userId }
    val until = last?.let { runCatching { Instant.parse(it.createdAt).toEpochMilli() + MOOD_CHANGE_MINUTES * 60_000 }.getOrNull() }
    val now = rememberNow(until)
    val recent = last?.takeIf { until != null && until > now }
    // The hour to change my answer ran out with the card open: forget it, so a later answer doesn't pop it open.
    LaunchedEffect(open, recent) { if (open == MoodOpen.Change && recent == null) moodOpen.value = null }
    val c = MaterialTheme.colorScheme
    val partner = s.partners.firstOrNull()?.displayName
    val myWords = data?.words?.get(s.userId) ?: MOOD_WORDS
    val close = { moodOpen.value = null }
    @Composable
    fun AskCard(eyebrow: String, body: @Composable () -> Unit) = Rows(Modifier.padding(bottom = 24.dp)) {
        Column(Modifier.padding(vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Column {
                Text(eyebrow.uppercase(), style = KitType.group, color = c.primary)
                Text("How are you feeling?", style = KitType.panelTitle, color = c.onSurface, modifier = Modifier.padding(top = 4.dp))
            }
            body()
        }
    }
    when {
        recent != null && open == MoodOpen.Change -> AskCard("Your answer") {
            AnswerForm(mine?.energy ?: (recent.energy != null), recent, "Save", busy, partner, myWords, onSend = { m, e, w, n -> vm.change(recent.id, m, e, w, n) { close() } }, onCancel = close)
        }
        due != null && mine != null -> AskCard(checkinName(due)) {
            androidx.compose.runtime.key(due) { AnswerForm(mine.energy, null, "Send", busy, partner, myWords, onSend = { m, e, w, n -> vm.answer(m, e, w, n, due) { close() } }) }
        }
        open == MoodOpen.New -> AskCard("Your mood") {
            AnswerForm(mine?.energy ?: true, null, "Send", busy, partner, myWords, onSend = { m, e, w, n -> vm.answer(m, e, w, n, null) { close() } }, onCancel = close)
        }
    }
}

/** "at 12:00 PM", "tomorrow at 9:00 AM" or "Mon at 9:00 AM", for the next check-in. */
private fun nextWhen(iso: String): String {
    val at = runCatching { Instant.parse(iso).atZone(ZoneId.systemDefault()) }.getOrNull() ?: return ""
    val t = at.toLocalTime().format(clock)
    val today = LocalDate.now()
    return when (at.toLocalDate()) {
        today -> "at $t"
        today.plusDays(1) -> "tomorrow at $t"
        else -> "${at.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.getDefault())} at $t"
    }
}

/** A Dominant's view of their partner's next task on Today: its name and time, or none left. */
data class PartnerTask(val title: String?, val at: String?)

/**
 * The partner at a glance, near the top of Today (Jake, Jan 1 2027): their latest mood and energy as icons with labels,
 * then, for a Dominant, their next task, in one card. Before today's answer it says when they're asked next, or that
 * one is open and not answered yet. A low one that's waiting in my Needs you leaves its note to that card.
 */
@Composable
fun WarmPartnerCard(onOpen: () -> Unit, task: PartnerTask? = null, vm: MoodCheckinViewModel = hiltViewModel(key = "mood-partner")) {
    // Again whenever the app comes back (say, from a check-in's notification): a check-in that opened meanwhile shows.
    LifecycleResumeEffect(Unit) {
        vm.load(30)
        onPauseOrDispose { }
    }
    val data by vm.data.collectAsStateWithLifecycle()
    val s = vm.session ?: return
    val rel = s.relationship ?: return
    if (rel.endedAt != null) return
    val d = data
    val people = if (d == null) emptyList() else rel.members.filter { m -> m.userId != s.userId && (d.settings.any { it.userId == m.userId } || d.recent.any { it.userId == m.userId }) }
    if (people.isEmpty() && task == null) return
    val today = LocalDate.now()
    val isDom = s.canManage
    val c = MaterialTheme.colorScheme
    Rows(Modifier.padding(bottom = 24.dp)) {
        people.forEachIndexed { i, m ->
            if (i > 0) RowDivider()
            val latest = d!!.recent.firstOrNull { it.userId == m.userId }
            val setting = d.settings.firstOrNull { it.userId == m.userId }
            val day = latest?.let { runCatching { Instant.parse(it.createdAt).atZone(ZoneId.systemDefault()).toLocalDate() }.getOrNull() }
            if (latest != null && (day == today || setting == null)) {
                MoodLine(latest, m.displayName, showName = people.size > 1, quiet = day != today, hideNote = latest.flagged && !latest.seen, onClick = onOpen)
            } else {
                val waiting = setting?.open != null && !setting.openAnswered
                val title = if (waiting) "No answer yet" else "Not checked in yet"
                val next = setting?.nextAt?.let(::nextWhen)
                val sub = if (waiting) listOfNotNull("Asked at ${formatClock(setting!!.open!!)}", next?.let { "next $it" }).joinToString(" · ") else next?.let { "Next check-in $it" }
                ListRow(
                    if (people.size > 1) "${m.displayName}: ${title.lowercase()}" else title,
                    sub,
                    lead = {
                        Box(Modifier.width(BADGE_W), contentAlignment = Alignment.Center) {
                            // Waiting, not a face: the neutral face is the "Okay" answer.
                            Icon(Icons.Outlined.HourglassEmpty, null, tint = c.outline, modifier = Modifier.size(28.dp))
                        }
                    },
                    chevron = true,
                    label = "${m.displayName}: $title",
                    onClick = onOpen,
                )
            }
        }
        if (task != null) {
            if (people.isNotEmpty()) RowDivider()
            Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                // Lined up with the mood row's words: the badge column, then ListRow's 12 dp gap.
                Text("Next task", style = KitType.rowSub, color = c.outline, modifier = Modifier.width(BADGE_W))
                Text(task.title ?: "Nothing left today", style = KitType.row, color = c.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                Text(if (task.title == null) "All done" else task.at.orEmpty(), style = KitType.rowSub, color = c.outline)
            }
        }
    }
}

/**
 * Board E, Needs you: a partner's low mood (1 or 2), or one with a word I chose to be told about (Jake, Jan 2 2027),
 * until it's replied to or marked seen. Low energy alone isn't here.
 */
@Composable
fun WarmMoodNeedsYou(vm: MoodCheckinViewModel = hiltViewModel(key = "mood-needs")) {
    // Again whenever the app comes back (say, from a check-in's notification): a check-in that opened meanwhile shows.
    LifecycleResumeEffect(Unit) {
        vm.load(7)
        onPauseOrDispose { }
    }
    val data by vm.data.collectAsStateWithLifecycle()
    val s = vm.session ?: return
    val low = data?.recent.orEmpty().filter { it.userId != s.userId && it.flagged && !it.seen }
    if (low.isEmpty()) return
    var replying by remember { mutableStateOf<MoodCheckin?>(null) }
    val c = MaterialTheme.colorScheme
    low.forEach { a ->
        Rows(Modifier.padding(bottom = 12.dp)) {
            Column(Modifier.padding(vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Column {
                    Text("Felt ${moodWords(a.mood, a.energy).lowercase()}.", style = KitType.row, color = c.onSurface)
                    if (a.words.isNotEmpty()) Text(feelingLine(a.words), style = KitType.rowSub, color = c.onSurfaceVariant)
                    Text(listOfNotNull(checkinName(a.slot), whenText(a.createdAt), a.note?.let { "“$it”" }).joinToString(" · "), style = KitType.rowSub, color = c.outline)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GhostButton("Reply", onClick = { replying = a })
                    GhostButton("Seen", onClick = { vm.seen(a.id) })
                }
            }
        }
    }
    replying?.let { a ->
        var text by remember { mutableStateOf("") }
        val name = s.relationship?.members?.firstOrNull { it.userId == a.userId }?.displayName ?: ""
        val dirty = app.obey.ui.kit.rememberDirty(text)
        Panel("Reply to $name", onDismiss = { replying = null }, footer = {
            PrimaryButton("Send", enabled = text.isNotBlank(), onClick = { vm.reply(a.id, text) { replying = null } })
        }, dirty = dirty) { TextInput(text, { if (it.length <= 300) text = it }, "Reply", lines = 3) }
    }
}

// ---------- Setting (board A)

/** Mood check-ins: for each person, on or off, times, days and energy. A Dominant sets their submissive's. */
@Composable
fun WarmMoodSettings(vm: MoodCheckinViewModel = hiltViewModel(key = "mood-settings")) {
    LaunchedEffect(Unit) { vm.load(1) }
    val data by vm.data.collectAsStateWithLifecycle()
    val s = vm.session ?: return
    val rel = s.relationship ?: return
    val c = MaterialTheme.colorScheme
    val subs = rel.members.filter { it.userId != s.userId && it.role == MemberRole.Submissive }
    val me = rel.members.filter { it.userId == s.userId }
    val others = rel.members.filter { it.userId != s.userId && it.role != MemberRole.Submissive }
    val isDom = s.canManage
    (subs + me).forEach { m ->
        val mine = m.userId == s.userId
        val setting = data?.settings?.firstOrNull { it.userId == m.userId }
        val locked = if (mine) setting?.setBy?.takeIf { it != s.userId } else if (!isDom) "" else null
        val lockText = locked?.let { by ->
            rel.members.firstOrNull { it.userId == by }?.displayName?.let { "Only $it can change it" } ?: "Only a Dominant can change it"
        }
        PersonSetting(
            vm,
            m.userId,
            title = if (mine) "You" else m.displayName,
            label = if (mine) (if (subs.isNotEmpty()) "Ask me too" else "Ask me") else "Ask ${m.displayName} how they're feeling",
            setting = setting,
            lock = lockText,
        )
    }
    others.forEach { m ->
        val setting = data?.settings?.firstOrNull { it.userId == m.userId }
        Group(m.displayName) { ListRow(setting?.let { "Asked at ${it.times.joinToString(", ") { t -> fmt(t) }}" } ?: "Not asked") }
    }
    // My own feeling words (Jake, Jan 2 2027): hide any of the standard ones, add my own.
    data?.let { d ->
        val myWords = d.words[s.userId] ?: MOOD_WORDS
        var editing by remember { mutableStateOf(false) }
        Rows(Modifier.padding(bottom = 24.dp)) {
            ListRow("Your feeling words", trailing = { RowValue(if (myWords.isEmpty()) "None" else "${myWords.size}") }, chevron = true, onClick = { editing = true })
        }
        if (editing) WordsPanel(vm, myWords) { editing = false }
    }
    // My own setting: when I'm told a partner answered (Jake, Jan 1 2027). A low mood always tells me.
    val partners = rel.members.filter { it.userId != s.userId }
    if (partners.isNotEmpty() && data != null) {
        val d = data!!
        Column(Modifier.padding(bottom = 24.dp)) {
            GroupTitle("When ${partners.joinToString(" or ") { it.displayName }} checks in")
            Column(Modifier.padding(horizontal = PageGutter), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Chips(d.alerts, listOf("all" to "Every check-in", "low" to "Only when low", "off" to "Off")) { vm.setAlerts(it) }
                Text("A low mood always notifies you.", style = KitType.rowSub, color = c.outline)
                // Only a Dominant picks words that always tell them (Jake, Jan 2 2027), from the partners' own lists.
                if (isDom) {
                    val offered = uniqueWords(partners.flatMap { d.words[it.userId] ?: MOOD_WORDS } + d.alertWords)
                    if (offered.isNotEmpty()) Box(Modifier.padding(top = 8.dp)) {
                        WordChips("Always notify me for", offered, d.alertWords) { w ->
                            vm.setAlertWords(if (d.alertWords.any { it.equals(w, true) }) d.alertWords.filterNot { it.equals(w, true) } else d.alertWords + w)
                        }
                    }
                }
            }
        }
    }
    Row(Modifier.padding(horizontal = PageGutter + 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(Icons.Outlined.Visibility, null, tint = c.outline, modifier = Modifier.size(16.dp))
        Text("Answers always show for both of you.", style = KitType.rowSub, color = c.outline)
    }
}

@Composable
private fun WordsPanel(vm: MoodCheckinViewModel, words: List<String>, onClose: () -> Unit) {
    var on by remember { mutableStateOf(words) }
    var extra by remember { mutableStateOf(emptyList<String>()) }
    var add by remember { mutableStateOf("") }
    val busy by vm.busy.collectAsStateWithLifecycle()
    val dirty = app.obey.ui.kit.rememberDirty(on)
    // The standard words, then my own, so a hidden one can come back.
    val all = uniqueWords(MOOD_WORDS + words + extra)
    fun addWord() {
        val w = add.trim().replaceFirstChar(Char::uppercase)
        if (w.isEmpty()) return
        extra = extra + w
        on = uniqueWords(on + w)
        add = ""
    }
    Panel("Feeling words", onDismiss = onClose, dirty = dirty, footer = {
        PrimaryButton("Save", busy = busy, onClick = { vm.setWords(all.filter { w -> on.any { it.equals(w, true) } }, onClose) })
    }) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            WordChips("Offer these", all, on) { w -> on = if (on.any { it.equals(w, true) }) on.filterNot { it.equals(w, true) } else on + w }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.weight(1f)) { TextInput(add, { if (it.length <= 24) add = it }, "Add a word", placeholder = "Add a word") }
                GhostButton("Add", onClick = ::addWord, enabled = add.isNotBlank())
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
private fun PersonSetting(vm: MoodCheckinViewModel, userId: String, title: String, label: String, setting: MoodCheckinSetting?, lock: String?) {
    val c = MaterialTheme.colorScheme
    val on = setting?.on == true
    val times = setting?.times ?: listOf("09:00", "21:00")
    val days = setting?.days
    val energy = setting?.energy ?: true
    var picking by remember { mutableStateOf<String?>(null) } // "" = a new time
    var choosingDays by remember { mutableStateOf(false) }
    fun save(on: Boolean = setting?.on == true, times: List<String> = setting?.times ?: listOf("09:00", "21:00"), days: List<Int>? = setting?.days, energy: Boolean = setting?.energy ?: true) =
        vm.set(userId, on, times, days, energy)
    // Only when the two clocks differ: whose time the times are in.
    val s = vm.session
    val zoneNote = setting?.timezone?.takeIf { it != ZoneId.systemDefault().id }?.let {
        val of = setting?.zoneOf?.takeIf { o -> o != s?.userId } ?: return@let null
        val name = s?.relationship?.members?.firstOrNull { m -> m.userId == of }?.displayName ?: return@let null
        "Times are in $name's time zone"
    }
    val dayText = when {
        days == null || days.size == 7 -> "Every day"
        days.size == 5 && (1..5).all { it in days } -> "Weekdays"
        else -> days.sorted().joinToString(", ") { DAYS[it] }
    }
    GroupTitle(title)
    Rows(Modifier.padding(bottom = 24.dp)) {
        SwitchRow(label, checked = on, onChange = { save(on = it) }, sub = lock, enabled = lock == null)
        if (on) {
            RowDivider()
            Column(Modifier.padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Times", style = KitType.rowSub, color = c.outline)
                zoneNote?.let { Text(it, style = KitType.rowSub, color = c.outline) }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    times.forEach { t -> ToggleChip(fmt(t), on = false, onClick = { if (lock == null) picking = t }) }
                    if (lock == null && times.size < 6) ToggleChip("Add", on = false, onClick = { picking = "" }, icon = Icons.Outlined.Add)
                }
            }
            RowDivider()
            ListRow("Days", dayText, onClick = if (lock == null) ({ choosingDays = true }) else null, chevron = lock == null)
            RowDivider()
            SwitchRow("Ask about energy too", checked = energy, onChange = { save(energy = it) }, enabled = lock == null)
        }
    }
    picking?.let { editing ->
        val at = runCatching { LocalTime.parse(editing.ifEmpty { "13:00" }) }.getOrDefault(LocalTime.NOON)
        val state = rememberTimePickerState(initialHour = at.hour, initialMinute = at.minute)
        Panel(if (editing.isEmpty()) "Add a time" else "Change the time", onDismiss = { picking = null }, footer = {
            PrimaryButton(if (editing.isEmpty()) "Add" else "Save", onClick = {
                val t = LocalTime.of(state.hour, state.minute).format(DateTimeFormatter.ofPattern("HH:mm"))
                save(times = (if (editing.isEmpty()) times + t else times.map { if (it == editing) t else it }).distinct())
                picking = null
            })
            if (editing.isNotEmpty() && times.size > 1) TextAction("Remove this time", onClick = { save(times = times - editing); picking = null }, danger = true)
        }) { TimePicker(state = state) }
    }
    if (choosingDays) {
        var picked by remember { mutableStateOf(days ?: (0..6).toList()) }
        Panel("Days", onDismiss = { choosingDays = false }, footer = {
            PrimaryButton("Done", enabled = picked.isNotEmpty(), onClick = {
                save(days = if (picked.size == 7) null else picked.sorted())
                choosingDays = false
            })
        }) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                DAYS.forEachIndexed { i, d -> ToggleChip(d, on = i in picked, onClick = { picked = if (i in picked) picked - i else picked + i }) }
            }
        }
    }
}

// ---------- Chart (board F)

/** Mood (solid) and energy (dashed) for one person, then their check-ins. */
@Composable
fun WarmMoodChart(vm: MoodCheckinViewModel = hiltViewModel(key = "mood-chart")) {
    val s = vm.session ?: return
    val rel = s.relationship ?: return
    val partner = s.partners.firstOrNull()
    var who by remember { mutableStateOf(partner?.userId ?: s.userId) }
    var days by remember { mutableStateOf(7) }
    LaunchedEffect(days) { vm.load(days) }
    val data by vm.data.collectAsStateWithLifecycle()
    val c = MaterialTheme.colorScheme
    val list = data?.recent.orEmpty().filter { it.userId == who }
    val name = if (who == s.userId) "You" else rel.members.firstOrNull { it.userId == who }?.displayName.orEmpty()
    Text(
        "$name · last ${if (days == 90) "3 months" else "$days days"}",
        style = KitType.rowSub,
        color = c.outline,
        modifier = Modifier.padding(horizontal = PageGutter, vertical = 4.dp),
    )
    Column(Modifier.padding(horizontal = PageGutter, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (partner != null) Chips(who, listOf(partner.userId to partner.displayName, s.userId to "You")) { who = it }
        Chips(days, listOf(7 to "7 days", 30 to "30 days", 90 to "3 months")) { days = it }
    }
    Rows(Modifier.padding(bottom = 24.dp)) {
        if (list.isEmpty()) {
            Text("No check-ins yet.", style = KitType.rowSub, color = c.outline, modifier = Modifier.fillMaxWidth().padding(vertical = 32.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        } else {
            val end = System.currentTimeMillis()
            val start = end - days * 86_400_000L
            val sorted = list.sortedBy { it.createdAt }
            val grid = c.outlineVariant
            val moodColor = c.primary
            val energyColor = c.tertiary
            Canvas(Modifier.padding(top = 16.dp).fillMaxWidth().height(140.dp)) {
                val y = { v: Int -> 8.dp.toPx() + ((5 - v) / 4f) * (size.height - 16.dp.toPx()) }
                val x = { iso: String -> ((runCatching { Instant.parse(iso).toEpochMilli() }.getOrDefault(end) - start).toFloat() / (end - start)) * size.width }
                (1..5).forEach { v -> drawLine(grid, Offset(0f, y(v)), Offset(size.width, y(v)), strokeWidth = 1f) }
                fun line(points: List<Offset>, color: androidx.compose.ui.graphics.Color, dashed: Boolean) {
                    if (points.size == 1) return drawCircle(color, 3.dp.toPx(), points[0])
                    val path = Path()
                    points.forEachIndexed { i, p -> if (i == 0) path.moveTo(p.x, p.y) else path.lineTo(p.x, p.y) }
                    drawPath(path, color, style = Stroke(2.dp.toPx(), join = StrokeJoin.Round, pathEffect = if (dashed) PathEffect.dashPathEffect(floatArrayOf(8f, 8f)) else null))
                }
                line(sorted.filter { it.energy != null }.map { Offset(x(it.createdAt), y(it.energy!!)) }, energyColor, true)
                line(sorted.map { Offset(x(it.createdAt), y(it.mood)) }, moodColor, false)
            }
            if (days == 7) Row(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                (6 downTo 0).forEach { back ->
                    Text(
                        LocalDate.now().minusDays(back.toLong()).dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.getDefault()),
                        style = KitType.rowSub, color = c.outline, modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                    )
                }
            }
            Row(Modifier.padding(vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Key("Mood", moodColor, false)
                if (list.any { it.energy != null }) Key("Energy", energyColor, true)
            }
        }
    }
    // Mood and energy first, by day (Jake, Jan 2 2027: "the mood and energy are more important to me than the check-ins").
    val zone = ZoneId.systemDefault()
    val today = LocalDate.now()
    list.groupBy { runCatching { Instant.parse(it.createdAt).atZone(zone).toLocalDate() }.getOrDefault(today) }.forEach { (day, answers) ->
        val title = when (day) {
            today -> "Today"
            today.minusDays(1) -> "Yesterday"
            else -> day.format(DateTimeFormatter.ofPattern("EEE, MMM d"))
        }
        Group(title) {
            answers.forEachIndexed { i, a ->
                if (i > 0) RowDivider()
                val t = runCatching { Instant.parse(a.createdAt).atZone(zone).toLocalTime().format(clock) }.getOrDefault("")
                val line = listOfNotNull(t, a.note?.let { "“$it”" }).joinToString(" · ")
                Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Badges(a, quiet = false)
                    Column(Modifier.weight(1f)) {
                        if (a.words.isNotEmpty()) {
                            Text(feelingLine(a.words), style = KitType.row, color = c.onSurface)
                            Text(line, style = KitType.rowSub, color = c.outline)
                        } else Text(line, style = KitType.row, color = c.onSurfaceVariant)
                        if (a.reply != null) Text("Replied", style = KitType.rowSub, color = c.outline)
                    }
                }
            }
        }
    }
}

@Composable
private fun Key(text: String, color: androidx.compose.ui.graphics.Color, dashed: Boolean) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Canvas(Modifier.width(16.dp).height(2.dp)) {
            drawLine(color, Offset(0f, size.height / 2), Offset(size.width, size.height / 2), strokeWidth = size.height, pathEffect = if (dashed) PathEffect.dashPathEffect(floatArrayOf(4f, 3f)) else null)
        }
        Text(text, style = KitType.rowSub, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** The row in Your dynamic > Together: whether it's on, and my times. */
@Composable
fun WarmMoodCheckinsRow(onClick: () -> Unit, vm: MoodCheckinViewModel = hiltViewModel(key = "mood-row")) {
    LaunchedEffect(Unit) { vm.load(1) }
    val data by vm.data.collectAsStateWithLifecycle()
    val mine = data?.settings?.firstOrNull { it.userId == vm.session?.userId }
    val anyOn = data?.settings.orEmpty().any { it.on }
    ListRow("Mood check-ins", if (mine?.on == true) mine.times.joinToString(", ") { fmt(it) } else if (anyOn) "On" else "Off", onClick = onClick)
}
