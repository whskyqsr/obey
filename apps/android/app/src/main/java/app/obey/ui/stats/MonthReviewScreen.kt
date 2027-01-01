package app.obey.ui.stats

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import app.obey.ui.common.LettersField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.viewModelScope
import androidx.compose.ui.graphics.ImageBitmap
import android.graphics.BitmapFactory
import androidx.compose.ui.graphics.asImageBitmap
import app.obey.api.MonthFocus
import app.obey.api.MonthFocusInput
import app.obey.api.MonthReviewInput
import app.obey.api.MonthSummary
import app.obey.api.ObeyApi
import app.obey.api.PastMonth
import app.obey.api.Role
import app.obey.api.Task
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.Load
import app.obey.ui.common.loadCatching
import app.obey.ui.common.local
import app.obey.ui.common.parseInstant
import app.obey.ui.common.Eyebrow
import app.obey.ui.common.FormScreen
import app.obey.ui.common.LettersChip
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import javax.inject.Inject
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private fun zone() = ZoneId.systemDefault().id
internal fun currentMonth() = YearMonth.now().toString()
private fun ym(month: String) = YearMonth.parse(month)
internal fun monthName(month: String, year: Boolean = false) = ym(month).format(DateTimeFormatter.ofPattern(if (year) "MMMM yyyy" else "MMMM"))
internal fun nextMonth(month: String) = ym(month).plusMonths(1).toString()
internal fun shortDate(date: String) = LocalDate.parse(date).format(DateTimeFormatter.ofPattern("MMM d"))
private fun pct(rate: Double?) = rate?.let { "${(it * 100).roundToInt()}%" } ?: "–"

@HiltViewModel
class MonthReviewViewModel @Inject constructor(private val api: ObeyApi, private val sessions: SessionRepository) : BaseViewModel() {
    val session get() = sessions.session
    private val _month = MutableStateFlow(currentMonth())
    val month: StateFlow<String> = _month.asStateFlow()
    private val _state = MutableStateFlow<Load<MonthSummary>>(Load.Loading)
    val state: StateFlow<Load<MonthSummary>> = _state.asStateFlow()
    private val _past = MutableStateFlow<List<PastMonth>>(emptyList())
    val past: StateFlow<List<PastMonth>> = _past.asStateFlow()
    private val _tasks = MutableStateFlow<List<Task>>(emptyList())
    val tasks: StateFlow<List<Task>> = _tasks.asStateFlow()
    /** Next month's focus, which the Dominant sets from here once the review is open. */
    private val _next = MutableStateFlow<Load<MonthSummary>>(Load.Loading)
    val next: StateFlow<Load<MonthSummary>> = _next.asStateFlow()

    fun load(month: String = _month.value) {
        if (month != _month.value) _state.value = Load.Loading
        _month.value = month
        val rel = sessions.requireRelationshipId()
        viewModelScope.launch {
            val result = loadCatching { api.month(rel, month, zone()) }
            if (month == _month.value) _state.value = result
            val open = (result as? Load.Ready)?.value?.reviewOpen == true
            if (open && month == currentMonth()) _next.value = loadCatching { api.month(rel, nextMonth(month), zone()) }
        }
        viewModelScope.launch { runCatching { api.pastMonths(rel, zone()) }.onSuccess { _past.value = it } }
        viewModelScope.launch { runCatching { api.tasks(rel) }.onSuccess { _tasks.value = it } }
    }

    fun setFocus(month: String, goal: String, taskIds: List<String>, done: () -> Unit) = action {
        api.setMonthFocus(sessions.requireRelationshipId(), month, MonthFocusInput(goal.trim(), taskIds))
        if (month != _month.value) say("${monthName(month)}'s focus is set")
        done()
        load()
    }

    fun saveReview(month: String, input: MonthReviewInput, done: () -> Unit) = action {
        api.saveMonthReview(sessions.requireRelationshipId(), month, input, zone())
        done()
        load()
    }

    private val avatarCache = mutableMapOf<String, ImageBitmap>()

    suspend fun loadAvatar(userId: String, version: String): ImageBitmap? {
        val key = "$userId@$version"
        avatarCache[key]?.let { return it }
        return runCatching {
            withContext(Dispatchers.IO) {
                val bytes = api.avatar(userId, version).bytes()
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
            }
        }.getOrNull()?.also { avatarCache[key] = it }
    }
}

/** "You" for yourself, otherwise their name. */
private fun Session.who(userId: String) = if (userId == this.userId) "You" else nameOf(userId)

/** The sub's own regular tasks; the month's numbers are about them. */
internal fun pickable(session: Session, tasks: List<Task>): List<Task> {
    val members = session.relationship?.members.orEmpty()
    val sub = members.firstOrNull { it.role == Role.Submissive }?.userId ?: members.firstOrNull { it.role == Role.Switch && it.userId != session.userId }?.userId
    return tasks.filter { it.active && it.assignedConsequenceId == null && it.assigneeId == sub }
}

/** A focus for each month, how it's going, and a look back on it together at the end. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MonthReviewScreen(onOpenSettings: () -> Unit, onOpenStats: (month: String, who: String) -> Unit, vm: MonthReviewViewModel = hiltViewModel()) {
    WarmReviewScreen(onOpenStats, vm)
}

/** The month's focus and how its tasks are going. */
@Composable
private fun Focus(s: MonthSummary, session: Session, pick: List<Task>, busy: Boolean, save: (String, List<String>, () -> Unit) -> Unit) {
    var editing by rememberSaveable { mutableStateOf(false) }
    val canEdit = session.canManage
    val f = s.focus
    val colors = MaterialTheme.colorScheme
    if (editing) FocusSheet(s.month, f, pick, busy, onDismiss = { editing = false }) { goal, ids -> save(goal, ids) { editing = false } }
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Eyebrow("Focus", Modifier.weight(1f))
            if (f != null && canEdit) IconButton(onClick = { editing = true }) { Icon(Icons.Outlined.Edit, "Change the focus") }
        }
        if (f == null) {
            if (canEdit) {
                Text("Set ${monthName(s.month)}'s focus", style = MaterialTheme.typography.bodyLarge, color = colors.primary, modifier = Modifier.padding(top = 8.dp).clickable { editing = true })
            } else {
                Text("No focus set for ${monthName(s.month)}.", style = MaterialTheme.typography.bodyLarge, color = colors.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
            }
            return@Column
        }
        val isCurrent = s.month == currentMonth()
        val setBy = f.setBy?.let { if (it == session.userId) "you" else session.nameOf(it) } ?: "a former member"
        val end = ym(s.month).atEndOfMonth()
        val left = ChronoUnit.DAYS.between(LocalDate.now(), end).toInt() + 1
        Text(f.goal, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(top = 4.dp))
        Text(
            "Set by $setBy" + when {
                !isCurrent -> ""
                s.reviewOpen -> " · ends ${end.format(DateTimeFormatter.ofPattern("MMM d"))}"
                else -> " · $left days left"
            },
            style = MaterialTheme.typography.bodyMedium,
            color = colors.onSurfaceVariant,
            modifier = Modifier.padding(top = 4.dp),
        )
        s.focusTasks.forEach { t ->
            Column(Modifier.padding(top = 12.dp)) {
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(t.title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Text(pct(t.rate), style = MaterialTheme.typography.bodyMedium, color = colors.onSurfaceVariant)
                }
                Box(Modifier.padding(top = 8.dp).fillMaxWidth().height(3.dp).background(colors.outlineVariant.copy(alpha = 0.6f))) {
                    Box(Modifier.fillMaxWidth((t.rate ?: 0.0).toFloat().coerceIn(0f, 1f)).fillMaxHeight().background(colors.onSurface))
                }
                HorizontalDivider(Modifier.padding(top = 12.dp), color = colors.outlineVariant)
            }
        }
    }
}

/** The goal and up to ten of the sub's tasks that count towards it. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FocusFields(goal: String, onGoal: (String) -> Unit, picked: List<String>, onPicked: (List<String>) -> Unit, tasks: List<Task>) {
    LettersField(
        value = goal,
        onValueChange = { onGoal(it.take(200)) },
        label = { Text("Focus") },
        placeholder = { Text("Be on time without being reminded") },
        modifier = Modifier.fillMaxWidth(),
    )
    if (tasks.isNotEmpty()) {
        Eyebrow("Tasks that count towards it")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            tasks.forEach { t ->
                val on = t.id in picked
                LettersChip(t.title, on, { onPicked(if (on) picked - t.id else (picked + t.id).take(10)) })
            }
        }
    }
}

@Composable
private fun FocusSheet(month: String, focus: MonthFocus?, tasks: List<Task>, busy: Boolean, onDismiss: () -> Unit, onSave: (String, List<String>) -> Unit) {
    var goal by rememberSaveable { mutableStateOf(focus?.goal ?: "") }
    var picked by remember { mutableStateOf(focus?.taskIds ?: emptyList()) }
    FormScreen("${monthName(month)}'s focus", onCancel = onDismiss, onSave = { onSave(goal, picked) }, canSave = goal.isNotBlank() && !busy) {
        FocusFields(goal, { goal = it }, picked, { picked = it }, tasks)
    }
}

/** The sub's moods across the month as a line; no average and no comparison with last month, so it never reads as a score. */
@Composable
internal fun MonthMoodLine(month: String, moods: List<app.obey.api.MoodPoint>) {
    val ink = MaterialTheme.colorScheme.onSurface
    val days = ym(month).lengthOfMonth()
    androidx.compose.foundation.Canvas(
        Modifier.fillMaxWidth().padding(top = 16.dp, bottom = 6.dp).height(72.dp).semantics { contentDescription = "${moods.size} moods this month" },
    ) {
        val w = size.width
        val h = size.height
        val pad = 6.dp.toPx()
        val pts = moods.map { e ->
            val at = parseInstant(e.at).local()
            val dayFrac = (at.dayOfMonth - 1 + (at.hour * 60 + at.minute) / 1440f) / days
            androidx.compose.ui.geometry.Offset(dayFrac * w, h - pad - (e.mood - 1) / 4f * (h - 2 * pad))
        }
        if (pts.size > 1) {
            val path = androidx.compose.ui.graphics.Path().apply {
                moveTo(pts[0].x, pts[0].y)
                pts.drop(1).forEach { lineTo(it.x, it.y) }
            }
            drawPath(path, ink, style = androidx.compose.ui.graphics.drawscope.Stroke(width = 1.5.dp.toPx(), join = androidx.compose.ui.graphics.StrokeJoin.Round))
        } else {
            drawCircle(ink, 3.dp.toPx(), pts[0])
        }
    }
}

private enum class Question(val q: String) { WentWell("What went well?"), WorkOn("What to work on"), Rating("How well was the focus kept?") }

