package app.obey.ui.upcoming

import app.obey.ui.plans.NewPlanRequest
import java.time.YearMonth
import androidx.compose.ui.semantics.heading
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ViewWeek
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.material3.HorizontalDivider
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.sp
import app.obey.ui.common.Diamond
import app.obey.ui.common.DiamondState
import app.obey.ui.common.formatTime
import app.obey.ui.today.diamondState
import app.obey.ui.today.needsDoneDialog
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.List
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.api.Occurrence
import app.obey.ui.tasks.asHistoryEntry
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.Load
import app.obey.ui.common.LoadingBox
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.MenuButton
import app.obey.ui.common.SafeWordAction
import app.obey.ui.common.formatDate
import app.obey.ui.today.OccurrenceActions
import app.obey.ui.today.OccurrenceRow
import app.obey.ui.today.RescheduleSheet
import androidx.compose.foundation.lazy.LazyListScope
import app.obey.api.CalendarEvent
import app.obey.ui.common.parseInstant
import app.obey.ui.plans.PlanChip
import app.obey.ui.plans.PlanDialog
import app.obey.ui.plans.PlanRow
import app.obey.ui.plans.PlanSpanRow
import app.obey.ui.plans.firstDay
import app.obey.ui.plans.lastDay
import app.obey.ui.plans.PlanLegend
import app.obey.ui.plans.planTone
import app.obey.ui.plans.isLong
import java.time.Instant
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters
import java.time.format.DateTimeFormatter

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun UpcomingScreen(
    onNewTask: (LocalDate?) -> Unit,
    onEditTask: (String) -> Unit,
    onOpenTask: (String) -> Unit,
    onAllTasks: () -> Unit,
    onOpenSettings: () -> Unit,
    vm: UpcomingViewModel = hiltViewModel(),
) {
    val state by vm.state.collectAsStateWithLifecycle()
    val view by vm.view.collectAsStateWithLifecycle()
    val anchor by vm.anchor.collectAsStateWithLifecycle()
    val selected by vm.selected.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    // Load on first show and whenever we come back (e.g. from the task editor).
    LifecycleResumeEffect(Unit) {
        vm.refresh()
        onPauseOrDispose { }
    }
    var rescheduling by remember { mutableStateOf<Occurrence?>(null) }
    var running by remember { mutableStateOf<Occurrence?>(null) }
    var changing by remember { mutableStateOf<Occurrence?>(null) }
    var counting by remember { mutableStateOf<Occurrence?>(null) }
    var noting by remember { mutableStateOf<Occurrence?>(null) }
    // A plan to show, or a day to add one on.
    var plan by remember { mutableStateOf<Pair<CalendarEvent?, LocalDate>?>(null) }
    val session = vm.session
    val today = LocalDate.now()
    val canManage = session?.canManage == true
    // Week rows start closed, as in the mockup; tap a day to open it.
    // Round 3 opens today's row, as on board 056.
    var openDays by remember { mutableStateOf(if (app.obey.ui.theme.Design.warm) setOf(LocalDate.now()) else emptySet()) }
    // The + menu's "Plan" lands here and opens a new plan.
    val planAsked by NewPlanRequest.pending.collectAsStateWithLifecycle()
    LaunchedEffect(planAsked) {
        if (planAsked) {
            NewPlanRequest.pending.value = false
            plan = null to today
        }
    }
    // A notification about a plan: go to its day, then open it once that week or month has loaded.
    val planLink by NewPlanRequest.open.collectAsStateWithLifecycle()
    LaunchedEffect(planLink) { planLink?.day?.let(vm::goTo) }
    LaunchedEffect(planLink, state) {
        val link = planLink ?: return@LaunchedEffect
        val data = (state as? Load.Ready)?.value ?: return@LaunchedEffect
        if (link.day != null && (link.day < data.from || link.day > data.to)) return@LaunchedEffect
        NewPlanRequest.open.value = null
        data.events.firstOrNull { it.id == link.planId }?.let { plan = it to (link.day ?: today) }
    }

    // Tasks that run into a plan and haven't been sorted out yet (moved, or kept as they are).
    val clashing = (state as? Load.Ready)?.value?.events?.flatMap { it.conflictIds }?.toSet().orEmpty()
    val occurrenceRow: @Composable (Occurrence) -> Unit = { o ->
        val mine = o.assigneeId == session?.userId
        OccurrenceRow(
            o,
            // Round 3 rows carry no names (board 056): partners know whose is whose.
            if (mine || app.obey.ui.theme.Design.warm) null else session?.nameOf(o.assigneeId),
            OccurrenceActions(
                onComplete = if (mine) ({ if (o.isRitual) running = o else if (o.needsDoneDialog) noting = o else vm.complete(o) }) else null,
                onUndo = if (mine && !o.isPlaced && !o.isCounted) ({ vm.undoComplete(o) }) else null,
                onReschedule = { rescheduling = o },
                onSkip = if (o.status == app.obey.api.OccurrenceStatus.Pending && (mine || canManage)) ({ vm.skip(o) }) else null,
                skipAsks = !canManage,
                onEditTask = if (canManage) ({ onEditTask(o.seriesId) }) else null,
                onChange = if (canManage && !mine && o.status in listOf(app.obey.api.OccurrenceStatus.Completed, app.obey.api.OccurrenceStatus.Excused, app.obey.api.OccurrenceStatus.Missed)) ({ changing = o }) else null,
                onCount = if (mine && o.canCount(true, canManage)) ({ if (o.readyToSend) noting = o else vm.count(o, by = 1) { noting = it } }) else null,
                onCountHold = if (o.canCount(mine, canManage)) ({ counting = o }) else null,
            ),
            onOpen = { onOpenTask(o.seriesId) },
            clash = o.id in clashing,
            dense = app.obey.ui.theme.Design.warm,
        )
    }

    val planRow: @Composable (CalendarEvent, LocalDate) -> Unit = { e, day ->
        PlanRow(e, day, planTone(e, session?.relationship)) { plan = e to day }
    }
    val planChip: @Composable (CalendarEvent, LocalDate) -> Unit = { e, day ->
        PlanChip(e, day, planTone(e, session?.relationship), onOpen = { plan = e to day })
    }

    val weekStart = session?.weekStart ?: DayOfWeek.SUNDAY
    val thisWeek = today.with(TemporalAdjusters.previousOrSame(weekStart))
    val shownWeek = anchor.with(TemporalAdjusters.previousOrSame(weekStart))
    // "Nov 22–28", or "Nov 29–Dec 5" across a month.
    val range = shownWeek.plusDays(6).let { end ->
        shownWeek.format(DateTimeFormatter.ofPattern("MMM d")) + "–" +
            end.format(DateTimeFormatter.ofPattern(if (end.month == shownWeek.month) "d" else "MMM d"))
    }
    val warm = app.obey.ui.theme.Design.warm
    val title = when {
        warm -> "Calendar"
        view == CalendarView.Month -> anchor.format(DateTimeFormatter.ofPattern("MMMM"))
        shownWeek == thisWeek -> "This week"
        shownWeek == thisWeek.plusWeeks(1) -> "Next week"
        shownWeek == thisWeek.minusWeeks(1) -> "Last week"
        else -> range
    }
    val away = if (view == CalendarView.Month) YearMonth.from(anchor) != YearMonth.from(today) else shownWeek != thisWeek
    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = { MenuButton() },
                title = {},
                actions = {
                    // Away from the current week or month, "Current" sits in the top bar so the calendar doesn't move down (Jake).
                    if (away) TextButton(
                        onClick = vm::goToday,
                        modifier = Modifier.semantics { contentDescription = if (view == CalendarView.Month) "Back to this month" else "Back to this week" },
                    ) { Text("Current") }
                    IconButton(onClick = onAllTasks) { Icon(Icons.AutoMirrored.Outlined.List, "All tasks") }
                    IconButton(onClick = { vm.setView(if (view == CalendarView.Week) CalendarView.Month else CalendarView.Week) }) {
                        if (view == CalendarView.Week) Icon(Icons.Outlined.CalendarMonth, "Show the month")
                        else Icon(Icons.Outlined.ViewWeek, "Show the week")
                    }
                    SafeWordAction()
                },
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 8.dp, bottom = 16.dp),
                verticalAlignment = Alignment.Bottom,
            ) {
                Text(
                    title,
                    style = if (warm) app.obey.ui.kit.KitType.pageTitle else MaterialTheme.typography.displayMedium.copy(fontSize = 46.sp, lineHeight = 50.sp),
                    modifier = Modifier.weight(1f).semantics { heading() },
                )
                if (!warm && view == CalendarView.Week && title != range) Text(
                    range,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(bottom = 12.dp, end = 4.dp),
                )
                val unit = if (view == CalendarView.Week) "week" else "month"
                IconButton(onClick = { vm.step(-1) }) { Icon(Icons.Outlined.ChevronLeft, "Previous $unit") }
                IconButton(onClick = { vm.step(1) }) { Icon(Icons.Outlined.ChevronRight, "Next $unit") }
            }
            if (warm) Text(
                if (view == CalendarView.Month) anchor.format(DateTimeFormatter.ofPattern("MMMM yyyy")) else range,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 20.dp, bottom = 12.dp),
            )
            if (!warm && (state as? Load.Ready)?.value?.events?.isNotEmpty() == true) {
                PlanLegend(session?.relationship, session?.userId, Modifier.padding(start = 24.dp, end = 24.dp, bottom = 8.dp))
            }
            when (val s = state) {
                Load.Loading -> LoadingBox()
                is Load.Failed -> ErrorBox(s.message, vm::refresh)
                is Load.Ready -> if (s.value.view == CalendarView.Month) {
                    val sel = selected
                    val items = sel?.let { d -> s.value.days.firstOrNull { it.first == d }?.second }.orEmpty()
                    val events = sel?.let { s.value.eventsOn(it) }.orEmpty()
                    LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 88.dp)) {
                        item(key = "grid") {
                            MonthGrid(s.value, selected, today, session?.relationship, onSelect = { vm.select(if (it == sel) null else it) }, Modifier.padding(horizontal = 12.dp))
                        }
                        item(key = "h-selected") {
                            HorizontalDivider(Modifier.padding(start = 16.dp, end = 16.dp, top = 20.dp), color = MaterialTheme.colorScheme.outlineVariant)
                            // The month opens on all of it; tap a day for just that day, and tap it again or "All month" to go back.
                            Row(
                                Modifier.fillMaxWidth().heightIn(min = 40.dp).padding(start = 16.dp, end = 4.dp, top = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    (sel?.format(DateTimeFormatter.ofPattern("EEEE, MMM d")) ?: "All month").uppercase(),
                                    style = MaterialTheme.typography.labelMedium.copy(letterSpacing = 1.2.sp),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.weight(1f),
                                )
                                if (sel != null) TextButton(onClick = { vm.select(null) }) { Text("All month") }
                            }
                        }
                        if (sel == null) monthOverview(
                            s.value,
                            planRow = { e -> PlanSpanRow(e, planTone(e, session?.relationship)) { plan = e to e.firstDay() } },
                            onOpenTask = onOpenTask,
                        ) else if (items.isEmpty() && events.isEmpty()) item(key = "e-selected") {
                            Text(
                                "Nothing that day",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                            )
                        }
                        if (sel != null) dayItems(sel, items, events, occurrenceRow, planRow, planChip)
                    }
                } else if (warm) LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 88.dp)) {
                    warmWeek(
                        s.value,
                        today,
                        openDays,
                        session?.relationship,
                        onToggle = { day -> openDays = if (day in openDays) openDays - day else openDays + day },
                        onOpenPlan = { e, day -> plan = e to day },
                        occurrenceRow = occurrenceRow,
                    )
                    if ((state as? Load.Ready)?.value?.events?.isNotEmpty() == true) item(key = "legend") {
                        PlanLegend(session?.relationship, session?.userId, Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
                    }
                } else LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 88.dp)) {
                    // Letters: one hairline row per day, a diamond for each task and a word on how it went. Tap a day to open it.
                    item(key = "top") { HorizontalDivider(Modifier.padding(horizontal = 16.dp), color = MaterialTheme.colorScheme.outlineVariant) }
                    s.value.days.forEach { (day, all) ->
                        val occs = all.filter { it.status != app.obey.api.OccurrenceStatus.Cancelled }
                        val events = s.value.eventsOn(day)
                        val isOpen = day in openDays
                        item(key = "h-$day") {
                            WeekDayRow(day, today, occs, events, isOpen) { openDays = if (isOpen) openDays - day else openDays + day }
                        }
                        if (isOpen) {
                            dayItems(day, occs, events, occurrenceRow, planRow, planChip)
                            if (session?.addsTasks == true && !day.isBefore(today)) item(key = "add-$day") {
                                TextButton(onClick = { onNewTask(day) }, modifier = Modifier.padding(start = 64.dp)) { Text(if (session.suggestsTasks) "Suggest a task" else "Add a task") }
                            }
                        }
                        item(key = "rule-$day") { HorizontalDivider(Modifier.padding(horizontal = 16.dp), color = MaterialTheme.colorScheme.outlineVariant) }
                    }
                }
            }
        }
    }

    plan?.let { (e, day) ->
        PlanDialog(e, day, onDismiss = { plan = null }, onChanged = vm::refresh)
    }

    changing?.let { o ->
        val entry = o.asHistoryEntry()
        app.obey.ui.tasks.EditHistoryDialog(entry, onDismiss = { changing = null }) { fix -> vm.edit(entry, fix); changing = null }
    }
    running?.let { o -> app.obey.ui.today.RitualSheet(o, onDismiss = { running = null; vm.refresh() }, onNeedsProof = { running = null; noting = it }) }
    counting?.let { o -> app.obey.ui.today.CountDialog(o, onDismiss = { counting = null }, onSave = { n -> vm.count(o, to = n); counting = null }) }
    noting?.let { o -> app.obey.ui.today.DoneDialog(o, onDismiss = { noting = null }, onDone = { note, mood, entry -> vm.complete(o, note, mood, entry); noting = null }) }
    rescheduling?.let { o ->
        RescheduleSheet(o, onDismiss = { rescheduling = null }, onSubmit = { vm.reschedule(o, it) }, session = vm.session)
    }
}

/**
 * The whole month at a glance, before a day is picked: its plans with their dates, then each task once, with how often it
 * comes up ("every day", "4 times", or its date) or how many were missed.
 */
private fun LazyListScope.monthOverview(
    data: CalendarData,
    planRow: @Composable (CalendarEvent) -> Unit,
    onOpenTask: (String) -> Unit,
) {
    val month = YearMonth.from(data.anchor)
    val first = month.atDay(1)
    val last = month.atEndOfMonth()
    val plans = data.events.filter { !it.firstDay().isAfter(last) && !it.lastDay().isBefore(first) }.sortedBy { it.startsAt }
    val tasks = data.days.filter { YearMonth.from(it.first) == month }
        .flatMap { (day, occs) -> occs.filter { it.status != app.obey.api.OccurrenceStatus.Cancelled }.map { day to it } }
        .groupBy { it.second.seriesId }.values
        .map { list -> list.sortedBy { it.second.dueAt } }
        .sortedBy { it.first().second.dueAt }
    if (plans.isEmpty() && tasks.isEmpty()) {
        item(key = "e-month") {
            Text(
                "Nothing this month",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
            )
        }
        return
    }
    items(plans, key = { "mp-${it.id}-${it.startsAt}" }) { e ->
        planRow(e)
        HorizontalDivider(Modifier.padding(horizontal = 16.dp), color = MaterialTheme.colorScheme.outlineVariant)
    }
    items(tasks, key = { "mt-${it.first().second.seriesId}" }) { list ->
        MonthTaskRow(list, month.lengthOfMonth(), last = list === tasks.last(), onOpen = { onOpenTask(list.first().second.seriesId) })
    }
}

/** A task in the month's list: its diamond for the month, its name, and how often it comes up or how many were missed. */
@Composable
private fun MonthTaskRow(list: List<Pair<LocalDate, Occurrence>>, daysInMonth: Int, last: Boolean, onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val now = Instant.now()
    val occs = list.map { it.second }
    val missed = occs.count { it.diamondState(now) == DiamondState.Owed }
    val days = list.map { it.first }.toSet()
    val how = when {
        missed > 0 -> "$missed missed"
        days.size == daysInMonth -> "every day"
        occs.size == 1 -> list.first().first.format(DateTimeFormatter.ofPattern("EEE, MMM d"))
        else -> "${occs.size} times"
    }
    Column {
        Row(
            Modifier.fillMaxWidth()
                .clickable(onClick = onOpen)
                .semantics(mergeDescendants = true) {}
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Diamond(monthState(occs, now) ?: DiamondState.Open, size = 16.dp)
            Text(occs.first().title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
            Text(how, style = MaterialTheme.typography.bodyMedium, color = if (missed > 0) c.error else c.onSurfaceVariant)
        }
        if (!last) HorizontalDivider(Modifier.padding(horizontal = 16.dp), color = c.outlineVariant)
    }
}

/** A day's plans and tasks: all-day and long plans first, then timed plans and tasks in time order. */
private fun LazyListScope.dayItems(
    day: LocalDate,
    occs: List<Occurrence>,
    events: List<CalendarEvent>,
    occurrenceRow: @Composable (Occurrence) -> Unit,
    planRow: @Composable (CalendarEvent, LocalDate) -> Unit,
    planChip: @Composable (CalendarEvent, LocalDate) -> Unit,
) {
    val (long, timed) = events.partition { it.isLong }
    items(long, key = { "pl-$day-${it.id}" }) { planChip(it, day) }
    val rows: List<Pair<Instant, Any>> = (timed.map { parseInstant(it.startsAt) to it } + occs.map { parseInstant(it.dueAt) to it }).sortedBy { it.first }
    items(rows, key = { (_, v) -> if (v is CalendarEvent) "pt-$day-${v.id}" else (v as Occurrence).id }) { (_, v) ->
        if (v is CalendarEvent) planRow(v, day) else occurrenceRow(v as Occurrence)
    }
}

/** A day in the week: short weekday over the date in the serif, a diamond per task, then "1 missed", "all done", "2 of 6", a plan or "Off day". */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WeekDayRow(day: LocalDate, today: LocalDate, occs: List<Occurrence>, events: List<CalendarEvent>, open: Boolean, onToggle: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val now = Instant.now()
    val states = occs.map { it.diamondState(now) }
    val missed = states.count { it == DiamondState.Owed }
    val done = occs.count { it.status == app.obey.api.OccurrenceStatus.Completed || it.status == app.obey.api.OccurrenceStatus.Excused }
    val plan = events.firstOrNull()?.let { e -> e.title + if (e.allDay) "" else " " + formatTime(e.startsAt) }
    val summary = when {
        occs.isEmpty() -> plan ?: "Off day"
        missed > 0 -> "$missed missed"
        done == occs.size -> "all done"
        day == today -> "$done of ${occs.size}"
        else -> plan ?: if (day.isBefore(today)) "$done of ${occs.size}" else ""
    }
    val isToday = day == today
    Row(
        Modifier.fillMaxWidth()
            .then(if (isToday) Modifier.background(c.surfaceContainerLowest).drawBehind { drawRect(c.primary, size = androidx.compose.ui.geometry.Size(2.dp.toPx(), size.height)) } else Modifier)
            .clickable(onClickLabel = if (open) "Close" else "Open") { onToggle() }
            .semantics { stateDescription = if (open) "Open" else "Closed"; contentDescription = "${formatDate(day)}, ${occs.size} tasks, $summary" }
            .heightIn(min = 68.dp)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Column(Modifier.width(40.dp)) {
            Text(day.format(DateTimeFormatter.ofPattern("EEE")), style = MaterialTheme.typography.labelMedium, color = c.onSurfaceVariant)
            Text("${day.dayOfMonth}", style = MaterialTheme.typography.headlineMedium.copy(fontSize = 28.sp, lineHeight = 28.sp), color = if (isToday) c.primary else c.onSurface)
        }
        FlowRow(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            states.forEach { Diamond(it, size = 12.dp) }
        }
        Text(summary, style = MaterialTheme.typography.bodyMedium, color = if (missed > 0) c.error else c.onSurfaceVariant)
    }
}
