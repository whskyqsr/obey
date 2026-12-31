package app.obey.ui.stats

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Insights
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.api.DynamicStats
import app.obey.api.MonthFocus
import app.obey.api.MonthReview
import app.obey.api.MonthReviewInput
import app.obey.api.MonthSummary
import app.obey.api.Role as MemberRole
import app.obey.api.Tally
import app.obey.api.Task
import app.obey.data.Session
import app.obey.ui.common.Avatar
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.Load
import app.obey.ui.common.LoadingBox
import app.obey.ui.common.LocalFeatures
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.MoodCard
import app.obey.ui.common.PageHeader
import app.obey.ui.common.parseInstant
import app.obey.ui.kit.Chips
import app.obey.ui.kit.EmptyState
import app.obey.ui.kit.Field
import app.obey.ui.kit.Figure
import app.obey.ui.kit.Figures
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
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.kit.ToggleChip
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.math.abs
import kotlin.math.roundToInt

private const val WARM_MONTH = 0
private val WARM_RANGES = listOf(Triple(7, "Week", "the week before"), Triple(WARM_MONTH, "Month", "the month before"), Triple(90, "3 months", "the 3 months before"), Triple(365, "Year", "the year before"))
private val DAY_NAMES = listOf("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")
private fun percent(rate: Double?) = rate?.let { "${(it * 100).roundToInt()}%" } ?: "–"

/**
 * Round 3 Stats (board 100): the range as chips, three figures, the bars over time, then each task as a row with its
 * rate. Weekdays, points and mood follow, and the way to the monthly review closes it.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WarmStatsScreen(onOpenTask: (String) -> Unit, onOpenCurfew: () -> Unit, onOpenReview: () -> Unit, vm: StatsViewModel) {
    LaunchedEffect(Unit) {
        vm.load()
        vm.loadReview()
        vm.loadLedger()
    }
    val state by vm.state.collectAsStateWithLifecycle()
    val days by vm.days.collectAsStateWithLifecycle()
    val month by vm.month.collectAsStateWithLifecycle()
    val who by vm.who.collectAsStateWithLifecycle()
    val review by vm.review.collectAsStateWithLifecycle()
    val ledger by vm.ledger.collectAsStateWithLifecycle()
    val session = vm.session ?: return
    val members = session.relationship?.members.orEmpty()
    val current = YearMonth.now()
    val shown = YearMonth.parse(month)
    val byMonth = days == WARM_MONTH
    val zone = ZoneId.systemDefault()
    val from = if (byMonth) shown.atDay(1) else LocalDate.now().minusDays(days.toLong() - 1)
    val to = if (byMonth) shown.atEndOfMonth() else LocalDate.now()
    val points = ledger.filter { e ->
        val d = parseInstant(e.createdAt).atZone(zone).toLocalDate()
        e.userId == who && !d.isBefore(from) && !d.isAfter(to)
    }
    val spending = setOf(app.obey.api.LedgerKind.Redemption, app.obey.api.LedgerKind.Delay)
    val monthName = shown.format(DateTimeFormatter.ofPattern(if (shown.year != current.year) "MMMM yyyy" else "MMMM"))
    val features = LocalFeatures.current

    Scaffold(
        topBar = {
            PageHeader(
                "Stats",
                sub = if (byMonth) (if (shown == current) "$monthName so far" else monthName) else "Last ${WARM_RANGES.first { it.first == days }.second.lowercase()}",
            ) {
                if (byMonth) {
                    IconButton(onClick = { vm.load(month = shown.minusMonths(1).toString()) }) { Icon(Icons.AutoMirrored.Outlined.KeyboardArrowLeft, "The month before") }
                    IconButton(onClick = { vm.load(month = shown.plusMonths(1).toString()) }, enabled = shown < current) {
                        Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, "The month after")
                    }
                }
            }
        },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 32.dp)) {
            Column(Modifier.padding(horizontal = PageGutter).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Chips(days, WARM_RANGES.map { it.first to it.second }) { vm.load(days = it) }
                if (members.size > 1) Chips(who, members.map { it.userId to if (it.userId == session.userId) "You" else it.displayName }) { vm.load(who = it) }
            }
            review?.takeIf { it.reviewOpen && session.userId in it.waitingOn }?.let { m ->
                Group {
                    ListRow("${YearMonth.parse(m.month).format(DateTimeFormatter.ofPattern("MMMM"))}'s review is open", sub = "Look back together", onClick = onOpenReview)
                }
            }
            when (val s = state) {
                Load.Loading -> LoadingBox()
                is Load.Failed -> ErrorBox(s.message, { vm.load() })
                is Load.Ready -> {
                    val st = s.value
                    val t = st.totals
                    if (t.done + t.missed + t.excused == 0) {
                        EmptyState(Icons.Outlined.Insights, if (byMonth && shown != current) "Nothing was due in $monthName" else "Nothing finished yet")
                        Spacer(Modifier.height(24.dp))
                    } else {
                        val before = if (byMonth) shown.minusMonths(1).format(DateTimeFormatter.ofPattern("MMMM")) else WARM_RANGES.first { it.first == days }.third
                        val due = t.done + t.missed
                        Figures {
                            Figure(if (due > 0) percent(t.onTime.toDouble() / due) else "–", "on time")
                            Figure("${st.tasks.maxOfOrNull { it.streak } ?: 0}", "best streak")
                            Figure("${t.missed}", "missed")
                        }
                        val line = listOfNotNull(
                            trendLine(t.rate, st.previous.rate, before),
                            if (t.excused > 0) "${t.excused} excused" else null,
                            if (t.moved > 0) "${t.moved} ${if (t.moved == 1) "deadline" else "deadlines"} moved" else null,
                        ).joinToString(" · ")
                        if (line.isNotEmpty()) Text(line, style = KitType.rowSub, color = MaterialTheme.colorScheme.outline, modifier = Modifier.padding(start = PageGutter + 4.dp, end = PageGutter, bottom = 24.dp).padding(top = 0.dp))
                        Group { WarmBars(st) }
                        Group("By task") {
                            val sorted = st.tasks.sortedWith(compareBy<app.obey.api.TaskTally> { it.rate ?: 2.0 }.thenByDescending { it.done + it.missed })
                            sorted.forEachIndexed { i, task ->
                                if (i > 0) RowDivider()
                                ListRow(
                                    task.title,
                                    sub = listOfNotNull(
                                        "${task.done} of ${task.done + task.missed}" + if (task.curfew) " nights" else "",
                                        if (task.excused > 0) "${task.excused} excused" else null,
                                        if (!task.active) "ended" else null,
                                    ).joinToString(" · "),
                                    trailing = { RowValue(percent(task.rate)) },
                                    onClick = if (task.active) ({ if (task.curfew) onOpenCurfew() else onOpenTask(task.taskId) }) else null,
                                )
                            }
                        }
                        Group("By weekday") { WarmWeekdays(st.weekdays, session.weekStart) }
                    }
                }
            }
            if (features.points && points.isNotEmpty()) Group("Points") {
                ListRow("Earned", trailing = { RowValue("${points.filter { it.delta > 0 }.sumOf { it.delta }}") })
                RowDivider()
                ListRow("Spent", trailing = { RowValue("${-points.filter { it.delta < 0 && it.kind in spending }.sumOf { it.delta }}") })
                RowDivider()
                ListRow("Lost", trailing = { RowValue("${-points.filter { it.delta < 0 && it.kind !in spending }.sumOf { it.delta }}") })
            }
            if (!byMonth || shown == current) {
                MoodCard(
                    Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp),
                    header = { GroupTitle("Mood") },
                    days = if (byMonth) 30 else days,
                    person = who,
                )
            }
            if (features.review) Box(Modifier.padding(horizontal = PageGutter - 8.dp)) { TextAction("Monthly review", onOpenReview) }
        }
    }
}

private fun trendLine(rate: Double?, previous: Double?, before: String): String? {
    if (rate == null || previous == null) return null
    val diff = ((rate - previous) * 100).roundToInt()
    return if (diff == 0) "Same as $before" else "${if (diff > 0) "Up" else "Down"} ${abs(diff)} ${if (abs(diff) == 1) "point" else "points"} on $before"
}

/** A bar per day, week or month: done in the accent with missed in red above it, excused in grey on top. */
@Composable
private fun WarmBars(s: DynamicStats) {
    val c = MaterialTheme.colorScheme
    val first = s.buckets.indexOfFirst { it.done + it.missed + it.excused > 0 }
    val buckets = if (s.bucket == "day") s.buckets else s.buckets.drop(maxOf(0, first))
    val max = maxOf(1, buckets.maxOfOrNull { it.done + it.missed + it.excused } ?: 1)
    Row(
        Modifier.fillMaxWidth().height(136.dp).padding(vertical = 16.dp).semantics { contentDescription = "Done and missed by ${s.bucket}" },
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.Bottom,
    ) {
        buckets.forEach { b ->
            val total = b.done + b.missed + b.excused
            Column(Modifier.weight(1f).fillMaxHeight(), verticalArrangement = Arrangement.Bottom) {
                if (total > 0) Column(Modifier.fillMaxWidth().fillMaxHeight(total.toFloat() / max).clip(MaterialTheme.shapes.extraSmall)) {
                    if (b.excused > 0) Box(Modifier.fillMaxWidth().weight(b.excused.toFloat()).background(c.outlineVariant))
                    if (b.missed > 0) Box(Modifier.fillMaxWidth().weight(b.missed.toFloat()).background(c.error))
                    if (b.done > 0) Box(Modifier.fillMaxWidth().weight(b.done.toFloat()).background(c.primary))
                }
            }
        }
    }
}

/** Done rate for each weekday, with the day that slips most in red. */
@Composable
private fun WarmWeekdays(days: List<Tally>, weekStart: java.time.DayOfWeek) {
    val c = MaterialTheme.colorScheme
    val order = if (weekStart == java.time.DayOfWeek.MONDAY) listOf(1, 2, 3, 4, 5, 6, 0) else listOf(0, 1, 2, 3, 4, 5, 6)
    var worst = -1
    days.forEachIndexed { i, d -> if (d.missed > (days.getOrNull(worst)?.missed ?: 0)) worst = i }
    Row(Modifier.fillMaxWidth().padding(vertical = 16.dp)) {
        order.forEach { i ->
            val d = days[i]
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Box(Modifier.height(56.dp).fillMaxWidth(), contentAlignment = Alignment.BottomCenter) {
                    d.rate?.let { r ->
                        Box(Modifier.width(8.dp).fillMaxHeight(maxOf(0.06f, r.toFloat())).clip(MaterialTheme.shapes.extraSmall).background(if (i == worst) c.error else c.primary))
                    }
                }
                Text(DAY_NAMES[i].take(3), style = KitType.meta, color = if (i == worst) c.error else c.outline)
                Text(percent(d.rate), style = KitType.meta, color = c.outline)
            }
        }
    }
}

/**
 * Round 3 monthly review (boards 101, 102). While it's open: the questions as ticked rows, the open one's answer under
 * them, the focus rating as five boxes, then Send. Once everyone has sent: each person's words with their picture.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WarmReviewScreen(onOpenStats: (month: String, who: String) -> Unit, vm: MonthReviewViewModel) {
    LaunchedEffect(Unit) { vm.load() }
    val state by vm.state.collectAsStateWithLifecycle()
    val month by vm.month.collectAsStateWithLifecycle()
    val past by vm.past.collectAsStateWithLifecycle()
    val tasks by vm.tasks.collectAsStateWithLifecycle()
    val next by vm.next.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    val session = vm.session ?: return
    val current = currentMonth()
    val viewingPast = month != current
    val scroll = rememberScrollState()
    val summary = (state as? Load.Ready)?.value
    val pick = remember(tasks, session) { pickable(session, tasks) }
    var changing by remember(month) { mutableStateOf(false) }
    var editingFocus by remember { mutableStateOf<Pair<String, MonthFocus?>?>(null) }
    val mine = summary?.reviews?.firstOrNull { it.userId == session.userId }
    val revealed = summary != null && summary.reviewOpen && mine != null && summary.waitingOn.isEmpty() && summary.reviews.size > 1 && !changing
    val name = monthName(month, viewingPast && month.take(4) != current.take(4))
    val title = when {
        revealed -> name
        summary?.reviewOpen == true && mine == null -> "Looking back on $name"
        viewingPast || summary?.reviewOpen == true -> name
        else -> "$name so far"
    }
    val eyebrow = when {
        summary == null -> "Monthly review"
        revealed -> "Monthly review · ${if (summary.reviews.size > 2) "all sent" else "both sent"}"
        summary.reviewOpen -> "Monthly review"
        else -> "Monthly review · opens ${shortDate(summary.reviewOpensOn)}"
    }
    val c = MaterialTheme.colorScheme

    Scaffold(
        topBar = {
            PageHeader(title) {
                if (viewingPast) TextAction("This month", { vm.load(current) })
                val subject = summary?.subjectId
                if (LocalFeatures.current.stats && subject != null) IconButton(onClick = { onOpenStats(month, subject) }) { Icon(Icons.Outlined.Insights, "See $name in Stats") }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().verticalScroll(scroll).padding(bottom = 32.dp)) {
            Text(eyebrow.uppercase(), style = KitType.meta, color = c.primary, modifier = Modifier.padding(start = PageGutter, bottom = 16.dp))
            when (val s = state) {
                Load.Loading -> LoadingBox()
                is Load.Failed -> ErrorBox(s.message, { vm.load() })
                is Load.Ready -> {
                    val m = s.value
                    if (revealed) WarmTogether(m, session, vm) { changing = true }
                    else if (m.reviewOpen) WarmQuestions(m, session, mine, busy) { input -> vm.saveReview(m.month, input) { changing = false } }
                    if (!revealed && (m.focus != null || session.canManage)) Group("Focus") {
                        val f = m.focus
                        if (f != null) ListRow(
                            f.goal,
                            sub = listOfNotNull(
                                f.setBy?.let { if (it == session.userId) "Set by you" else "Set by ${session.nameOf(it)}" },
                                if (m.month == current && !m.reviewOpen) "${YearMonth.parse(m.month).atEndOfMonth().toEpochDay() - LocalDate.now().toEpochDay() + 1} days left" else null,
                            ).joinToString(" · "),
                            onClick = if (session.canManage) ({ editingFocus = m.month to f }) else null,
                        ) else ListRow("Set ${monthName(m.month)}'s focus", onClick = { editingFocus = m.month to null })
                        m.focusTasks.forEach { t ->
                            RowDivider()
                            ListRow(t.title, trailing = { RowValue(percent(t.rate)) })
                        }
                    }
                    if (m.reviewOpen && !viewingPast && session.canManage) (next as? Load.Ready)?.let { n ->
                        Group("Focus for ${monthName(n.value.month)}") {
                            ListRow(n.value.focus?.goal ?: "Set ${monthName(n.value.month)}'s focus", onClick = { editingFocus = n.value.month to n.value.focus })
                        }
                    }
                    m.subjectId?.let { subject ->
                        val t = m.totals
                        val any = t.done + t.missed + t.excused > 0
                        Group(if (subject == session.userId) "You" else session.nameOf(subject)) {
                            ListRow(
                                when {
                                    any -> "${percent(t.rate)} of tasks done" + if (m.month == current) " so far" else ""
                                    m.month == current -> "Nothing finished yet"
                                    else -> "No tasks were due in ${monthName(m.month)}"
                                },
                                sub = if (any) "${t.done} done · ${t.missed} missed" else null,
                                onClick = if (LocalFeatures.current.stats) ({ onOpenStats(m.month, subject) }) else null,
                            )
                            if (m.moods.isNotEmpty()) Box(Modifier.padding(bottom = 8.dp)) { MonthMoodLine(m.month, m.moods) }
                        }
                    }
                }
            }
            if (past.isNotEmpty()) Group("Past months") {
                past.forEachIndexed { i, p ->
                    if (i > 0) RowDivider()
                    ListRow(
                        monthName(p.month, p.month.take(4) != current.take(4)),
                        sub = p.goal ?: "No focus set",
                        trailing = { RowValue(listOfNotNull(p.myRating?.let { "$it/5" }, percent(p.rate)).joinToString(" · ")) },
                        chevron = true,
                        onClick = { vm.load(p.month) },
                    )
                }
            }
        }
    }
    LaunchedEffect(month) { scroll.scrollTo(0) }
    editingFocus?.let { (m, f) ->
        WarmFocusPanel(m, f, pick, busy, onDismiss = { editingFocus = null }) { goal, ids -> vm.setFocus(m, goal, ids) { editingFocus = null } }
    }
}

/** A rounded square, ticked once done. */
@Composable
private fun TickBox(on: Boolean) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.small
    Box(
        Modifier.size(24.dp).clip(shape).then(if (on) Modifier.background(c.primary) else Modifier.border(1.dp, c.outline, shape)),
        contentAlignment = Alignment.Center,
    ) { if (on) Icon(Icons.Outlined.Check, null, Modifier.size(16.dp), tint = c.onPrimary) }
}

/** Five boxes, one picked: how well the focus was kept. */
@Composable
private fun RatingBoxes(value: Int, label: String, onChange: ((Int) -> Unit)?) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().padding(horizontal = PageGutter).selectableGroup().semantics { contentDescription = label }, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        (1..5).forEach { n ->
            val on = value == n
            Box(
                Modifier.weight(1f).height(44.dp).clip(MaterialTheme.shapes.medium).background(if (on) c.primary else c.surfaceContainerHigh)
                    .selectable(selected = on, enabled = onChange != null, role = Role.RadioButton) { onChange?.invoke(n) },
                contentAlignment = Alignment.Center,
            ) { Text("$n", style = KitType.row, color = if (on) c.onPrimary else c.onSurface, textAlign = TextAlign.Center) }
        }
    }
}

private enum class Ask(val q: String) { WentWell("What went well?"), WorkOn("What to work on?") }

@Composable
private fun WarmQuestions(s: MonthSummary, session: Session, mine: MonthReview?, busy: Boolean, onSave: (MonthReviewInput) -> Unit) {
    var rating by remember(mine, s.month) { mutableStateOf(mine?.rating ?: 0) }
    var wentWell by remember(mine, s.month) { mutableStateOf(mine?.wentWell.orEmpty()) }
    var workOn by remember(mine, s.month) { mutableStateOf(mine?.workOn.orEmpty()) }
    var open by remember(s.month) { mutableStateOf(if (mine == null) Ask.WentWell else null) }
    val readOnly = session.readOnly
    val text = { q: Ask -> if (q == Ask.WentWell) wentWell else workOn }
    Group {
        Ask.entries.forEachIndexed { i, q ->
            if (i > 0) RowDivider()
            ListRow(
                q.q,
                sub = if (text(q).isNotBlank()) "Answered" else null,
                lead = { TickBox(text(q).isNotBlank()) },
                trailing = { Icon(if (open == q) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null, tint = MaterialTheme.colorScheme.outline) },
                onClick = if (readOnly) null else ({ open = if (open == q) null else q }),
            )
        }
    }
    open?.let { q ->
        Box(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp)) {
            TextInput(text(q), { v -> if (q == Ask.WentWell) wentWell = v.take(2000) else workOn = v.take(2000) }, q.q, lines = 3)
        }
    }
    GroupTitle(if (s.focus != null) "How did ${monthName(s.month)}'s focus go?" else "How did ${monthName(s.month)} go?")
    RatingBoxes(rating, "How well was the focus kept", if (readOnly) null else ({ rating = it }))
    Spacer(Modifier.height(24.dp))
    if (readOnly) return
    val others = session.partners.map { it.displayName }
    val waiting = s.waitingOn.filter { it != session.userId }.map { session.nameOf(it) }
    val dirty = rating != (mine?.rating ?: 0) || wentWell.trim() != mine?.wentWell.orEmpty() || workOn.trim() != mine?.workOn.orEmpty()
    Column(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val note = when {
            mine != null && waiting.isNotEmpty() -> "Waiting on ${waiting.joinToString(" and ")}."
            mine == null && others.isNotEmpty() -> "${others.joinToString(" and ")} won't see your answers until you ${if (others.size > 1) "all" else "both"} send."
            else -> null
        }
        note?.let { Text(it, style = KitType.rowSub, color = MaterialTheme.colorScheme.outline) }
        if (dirty || mine == null) PrimaryButton(if (mine != null) "Save" else "Send", { onSave(MonthReviewInput(rating, wentWell.trim(), workOn.trim())) }, enabled = rating > 0, busy = busy)
    }
}

@Composable
private fun WarmTogether(s: MonthSummary, session: Session, vm: MonthReviewViewModel, onChange: () -> Unit) {
    val members = session.relationship?.members.orEmpty()
    val isSub = { id: String -> members.firstOrNull { it.userId == id }?.role == MemberRole.Submissive }
    val order = s.reviews.sortedByDescending { isSub(it.userId) }
    val who = { id: String -> if (id == session.userId) "You" else session.nameOf(id) }
    val c = MaterialTheme.colorScheme
    listOf("What went well?" to { r: MonthReview -> r.wentWell }, "What to work on?" to { r: MonthReview -> r.workOn }).forEach { (title, pick) ->
        val said = order.filter { pick(it).isNotBlank() }
        if (said.isEmpty()) return@forEach
        GroupTitle(title)
        Column(Modifier.padding(horizontal = PageGutter + 4.dp).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            said.forEach { r ->
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Avatar(r.userId, session.nameOf(r.userId), members.firstOrNull { it.userId == r.userId }?.avatarVersion, vm::loadAvatar, size = 28.dp)
                    Column(Modifier.weight(1f)) {
                        Text(pick(r).trim(), style = KitType.row, color = c.onSurface)
                        Text(who(r.userId), style = KitType.rowSub, color = c.outline)
                    }
                }
            }
        }
    }
    s.focus?.let { f ->
        Group("Focus") { ListRow(f.goal, sub = s.totals.rate?.let { "${percent(it)} of tasks done" }) }
    }
    GroupTitle(if (s.focus != null) "How did ${monthName(s.month)}'s focus go?" else "How did ${monthName(s.month)} go?")
    order.forEach { r ->
        if (order.size > 1) Text(who(r.userId), style = KitType.rowSub, color = c.outline, modifier = Modifier.padding(start = PageGutter + 4.dp, bottom = 6.dp))
        RatingBoxes(r.rating, "${who(r.userId)}: how well the focus was kept", null)
        Spacer(Modifier.height(12.dp))
    }
    if (!session.readOnly) Box(Modifier.padding(horizontal = PageGutter - 8.dp).padding(bottom = 16.dp)) { TextAction("Change my answers", onChange) }
}

/** The Dominant picks the goal and up to ten of the submissive's tasks that count towards it. */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun WarmFocusPanel(month: String, focus: MonthFocus?, tasks: List<Task>, busy: Boolean, onDismiss: () -> Unit, onSave: (String, List<String>) -> Unit) {
    var goal by remember { mutableStateOf(focus?.goal.orEmpty()) }
    var picked by remember { mutableStateOf(focus?.taskIds.orEmpty()) }
    Panel("${monthName(month)}'s focus", onDismiss = onDismiss, footer = {
        PrimaryButton("Save", { onSave(goal, picked) }, enabled = goal.isNotBlank(), busy = busy)
    }) {
        Field("Focus") { TextInput(goal, { goal = it.take(200) }, "Focus", placeholder = "Be on time without being reminded") }
        if (tasks.isNotEmpty()) Field("Tasks that count towards it") {
            androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                tasks.forEach { t ->
                    ToggleChip(t.title, t.id in picked, { picked = if (t.id in picked) picked - t.id else (picked + t.id).take(10) })
                }
            }
        }
    }
}
