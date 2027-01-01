package app.obey.ui.tasks

import app.obey.ui.today.skipLabel
import androidx.compose.material.icons.outlined.AutoStories
import app.obey.ui.comments.CommentsSheet
import app.obey.ui.comments.SendBackDialog
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material3.AlertDialog
import app.obey.ui.common.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import app.obey.ui.common.LettersField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import app.obey.api.CompleteOccurrenceInput
import app.obey.api.EditOccurrenceInput
import app.obey.api.HistoryEntry
import app.obey.api.ObeyApi
import app.obey.api.Occurrence
import app.obey.api.OccurrenceStatus
import app.obey.api.RescheduleInput
import app.obey.api.Role
import app.obey.api.Task
import app.obey.api.TaskStats
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.ui.TaskDetailRoute
import app.obey.ui.TaskHistoryRoute
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.Load
import app.obey.ui.common.LoadingBox
import app.obey.ui.common.LocalFeatures
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.SectionHeader
import app.obey.ui.common.formatClock
import app.obey.ui.common.formatDate
import app.obey.ui.common.formatDue
import app.obey.ui.common.loadCatching
import app.obey.ui.common.local
import app.obey.ui.common.parseInstant
import app.obey.ui.common.signed
import app.obey.ui.notes.MarkdownPreview
import app.obey.ui.today.needsDoneDialog
import app.obey.ui.today.OccurrenceActions
import app.obey.ui.today.OccurrenceRow
import app.obey.ui.today.RescheduleSheet
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.Instant
import java.time.LocalDate
import javax.inject.Inject
import kotlinx.coroutines.async
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch

data class TaskDetail(val task: Task, val stats: TaskStats?, val current: List<Occurrence>, val week: List<Occurrence> = emptyList())

@HiltViewModel
class TaskDetailViewModel @Inject constructor(
    savedState: SavedStateHandle,
    private val api: ObeyApi,
    private val sessions: SessionRepository,
) : BaseViewModel() {
    val taskId: String = savedState.toRoute<TaskDetailRoute>().taskId
    /** The one a notification was about: shown first even once it's settled, e.g. yesterday's done. */
    private val occurrenceId: String? = savedState.toRoute<TaskDetailRoute>().occurrenceId

    private val _state = MutableStateFlow<Load<TaskDetail>>(Load.Loading)
    val state: StateFlow<Load<TaskDetail>> = _state.asStateFlow()
    val session: Session? get() = sessions.session

    private val _deleted = Channel<Unit>(Channel.CONFLATED)
    val deleted = _deleted.receiveAsFlow()

    fun refresh() {
        viewModelScope.launch {
            if (_state.value !is Load.Ready) _state.value = Load.Loading
            _state.value = loadCatching { fetch() }
        }
    }

    private suspend fun fetch(): TaskDetail = coroutineScope {
        val relId = sessions.requireRelationshipId()
        val today = LocalDate.now()
        val stats = async { runCatching { api.taskStats(taskId) }.getOrNull() }
        // This week's days, for the row of tick boxes (round 3, board 052).
        val firstDay = today.with(java.time.temporal.TemporalAdjusters.previousOrSame(sessions.session?.weekStart ?: java.time.DayOfWeek.SUNDAY))
        val week = async { runCatching { api.occurrences(relId, firstDay.toString(), firstDay.plusDays(6).toString()).filter { it.seriesId == taskId } }.getOrDefault(emptyList()) }
        val occ = async { api.occurrences(relId, today.minusDays(CURRENT_DAYS_BACK).toString(), today.plusDays(CURRENT_DAYS_AHEAD).toString()) }
        val task = api.tasks(relId).firstOrNull { it.id == taskId } ?: error("That task doesn't exist any more.")
        val mine = occ.await().filter { it.seriesId == taskId }
        val due = currentByTask(mine)[taskId].orEmpty()
        val linked = occurrenceId?.takeIf { id -> due.none { it.id == id } }?.let { id -> mine.firstOrNull { it.id == id } }
        TaskDetail(task, stats.await(), listOfNotNull(linked) + due, week.await())
    }

    /** A count task: [by] 1 for a tap, or [to] to set the count outright. */
    fun count(o: Occurrence, by: Int? = null, to: Int? = null, onMet: ((Occurrence) -> Unit)? = null) = action {
        val r = api.count(o.id, app.obey.api.CountChange(by = by, to = to)).copy(title = o.title)
        // A count that's sent with approval, proof, a mood or an entry opens the send dialog once it's met.
        if (onMet != null && r.readyToSend && !o.readyToSend) onMet(r) else say("${o.title}: ${r.countLine}")
        refresh()
    }

    fun undoComplete(o: Occurrence) = action {
        api.undoComplete(o.id)
        say("Marked not done")
        refresh()
    }

    fun complete(o: Occurrence, note: String? = null, mood: Int? = null, entry: String? = null) = action {
        val r = api.complete(o.id, CompleteOccurrenceInput(noteMd = note?.takeIf { it.isNotBlank() }, mood = mood, journal = entry?.let { app.obey.api.JournalEntryInput(o.title, it) }))
        say(if (r.status == OccurrenceStatus.Submitted) "Sent for approval" else if (mood != null) "Checked in" else "Marked done")
        refresh()
    }

    fun review(o: Occurrence, approve: Boolean, comment: String? = null, dueAt: String? = null) = action {
        api.review(o.id, app.obey.api.ReviewOccurrenceInput(approve = approve, comment = comment))
        // Round 3: sent back with a new deadline (board 033).
        if (!approve && dueAt != null) runCatching { api.reschedule(o.id, RescheduleInput(dueAt = dueAt)) }
        say(if (approve) "Approved" else "Sent back")
        refresh()
    }

    /** A Dominant changing this due date's result from the task page, as from the history. */
    fun edit(entry: HistoryEntry, fix: HistoryFix) = action {
        api.editOccurrence(entry.id, fix.toInput(entry))
        say(if (fix.status == OccurrenceStatus.Pending) "Marked not done" else "Changed")
        refresh()
    }

    fun excuse(o: Occurrence) = action {
        api.editOccurrence(o.id, app.obey.api.EditOccurrenceInput(status = OccurrenceStatus.Excused))
        say("Excused")
        refresh()
    }

    fun skip(o: Occurrence) = action {
        val r = api.skip(o.id)
        say(if (r.applied) (if (o.skipLabel(asks = false) == "Skip") "Skipped" else "Excused") else "Asked to ${o.skipLabel(asks = false).lowercase()} “${o.title}”")
        refresh()
    }

    fun reschedule(o: Occurrence, input: RescheduleInput) = action {
        val r = api.reschedule(o.id, input)
        say(if (r.applied) "Moved to ${formatDue(r.occurrence.dueAt)}" else "Extension requested; waiting for approval")
        refresh()
    }

    /** A Dominant pauses the task until they resume it, or resumes it. */
    fun setPaused(paused: Boolean) = action {
        if (paused) api.pauseTask(taskId) else api.resumeTask(taskId)
        say(if (paused) "Paused" else "Resumed")
        refresh()
    }

    fun delete() = action {
        api.deleteTask(taskId)
        _deleted.trySend(Unit)
    }

    /** A Dominant approves or declines the task a submissive suggested. */
    fun decide(approve: Boolean, note: String? = null) = action {
        val t = api.decideSuggestion(taskId, app.obey.api.DecideSuggestionInput(approve, note))
        if (approve) {
            say("Approved")
            refresh()
        } else {
            say("Declined: ${t.title}")
            _deleted.trySend(Unit)
        }
    }
}

/** One task: what it is, how it's going and what's due now. History and editing live under the ⋮ menu. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun TaskDetailScreen(
    onBack: () -> Unit,
    onEdit: (String) -> Unit,
    onHistory: (String) -> Unit,
    onOpenJournal: (String) -> Unit = {},
    /** After a delete: the list of tasks, not back through history (DESIGN.md). */
    onDeleted: () -> Unit = onBack,
    vm: TaskDetailViewModel = hiltViewModel(),
) {
    val state by vm.state.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    LaunchedEffect(Unit) { vm.deleted.collect { onDeleted() } }
    // Reload on return from the editor or history.
    LifecycleResumeEffect(Unit) {
        vm.refresh()
        onPauseOrDispose { }
    }
    val session = vm.session
    val canManage = session?.canManage == true
    val features = LocalFeatures.current
    var menu by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }
    var rescheduling by remember { mutableStateOf<Occurrence?>(null) }
    var noting by remember { mutableStateOf<Occurrence?>(null) }
    var running by remember { mutableStateOf<Occurrence?>(null) }
    var counting by remember { mutableStateOf<Occurrence?>(null) }
    var commenting by remember { mutableStateOf<Occurrence?>(null) }
    var sendingBack by remember { mutableStateOf<Occurrence?>(null) }
    var changing by remember { mutableStateOf<Occurrence?>(null) }
    val title = (state as? Load.Ready)?.value?.task?.title.orEmpty()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val loaded = (state as? Load.Ready)?.value?.task
    val editable = loaded != null && session?.canEditTask(loaded) == true
    // A submissive takes back a suggestion rather than deleting a task.
    val withdraw = loaded?.suggested == true && !canManage

    Scaffold(
        topBar = {
            TopAppBar(
                // Letters: the title is set large in the page itself, under its eyebrow.
                title = {},
                navigationIcon = { app.obey.ui.common.BackLink("Back", onBack) },
                actions = {
                    IconButton(onClick = { onHistory(vm.taskId) }) { Icon(Icons.Outlined.History, "History") }
                    if (editable) Box {
                        IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreHoriz, "More options") }
                        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                            DropdownMenuItem(
                                text = { Text("Edit") },
                                leadingIcon = { Icon(Icons.Outlined.Edit, null) },
                                onClick = { menu = false; onEdit(vm.taskId) },
                            )
                            val paused = loaded?.pausedAt != null
                            if (canManage && loaded?.suggested != true) DropdownMenuItem(
                                text = { Text(if (paused) "Resume" else "Pause") },
                                leadingIcon = { Icon(if (paused) Icons.Outlined.PlayArrow else Icons.Outlined.Pause, null) },
                                onClick = { menu = false; vm.setPaused(!paused) },
                            )
                            run {
                                DropdownMenuItem(
                                    text = { Text(if (withdraw) "Withdraw" else "Delete", color = MaterialTheme.colorScheme.error) },
                                    leadingIcon = { Icon(Icons.Outlined.Delete, null, tint = MaterialTheme.colorScheme.error) },
                                    onClick = { menu = false; confirmDelete = true },
                                )
                            }
                        }
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (val s = state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(s.message, vm::refresh, Modifier.padding(padding))
            is Load.Ready -> Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.TopCenter) {
                val (task, stats, current, week) = s.value
                Column(Modifier.widthIn(max = 720.dp).fillMaxWidth().verticalScroll(rememberScrollState())) {
                    val eyebrow = listOfNotNull(
                        task.summary + (task.dueTime?.let { " by ${formatClock(it)}" } ?: ", all day"),
                        if (task.assigneeId != session?.userId) session?.nameOf(task.assigneeId) else null,
                        if (features.points && task.points != 0) signed(task.points) else null,
                        if (task.assignedConsequenceId != null) "consequence" else null,
                        if (task.approvalRequired) "approved by you" else null,
                        if (task.proofRequired) "with a photo" else null,
                        if (task.pausedAt != null) "paused" else null,
                        if (task.suggested) "suggested" else null,
                    )
                    if (app.obey.ui.theme.Design.warm) {
                        WarmTaskTitle(task, session, features.points)
                    } else {
                    Text(
                        eyebrow.joinToString(" · ").uppercase(),
                        style = MaterialTheme.typography.labelMedium,
                        letterSpacing = androidx.compose.ui.unit.TextUnit(1.4f, androidx.compose.ui.unit.TextUnitType.Sp),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 16.dp),
                    )
                    Text(task.title, style = MaterialTheme.typography.displayMedium, modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp))
                    }
                    if (task.suggested) {
                        Box(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                            if (canManage) {
                                app.obey.ui.today.SuggestionCard(
                                    task,
                                    who = session?.nameOf(task.createdBy) ?: "They",
                                    busy = busy,
                                    onApprove = { vm.decide(true) },
                                    onChange = { onEdit(task.id) },
                                    onDecline = { vm.decide(false, it) },
                                    onPage = true,
                                    padded = false,
                                )
                            } else {
                                val dom = session?.relationship?.members?.firstOrNull { it.role != Role.Submissive && it.userId != session?.userId }
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                    app.obey.ui.common.Diamond(app.obey.ui.common.DiamondState.Waiting)
                                    Text(
                                        "Waiting for ${dom?.displayName ?: "a Dominant"} to approve it.",
                                        style = MaterialTheme.typography.bodyLarge,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    } else if (task.pausedAt != null) {
                        Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                "Paused since ${formatDate(parseInstant(task.pausedAt).atZone(java.time.ZoneId.systemDefault()).toLocalDate())}.",
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.weight(1f),
                            )
                            if (canManage) androidx.compose.material3.OutlinedButton(onClick = { vm.setPaused(false) }) { Text("Resume") }
                        }
                    } else if (current.isEmpty()) {
                        Text(
                            "Nothing due in the next week.",
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                        )
                    }
                    val warmFirst = current.firstOrNull()?.takeIf { app.obey.ui.theme.Design.warm && !task.suggested && !it.isCounted && !it.isPlaced }
                    current.forEachIndexed { i, o ->
                        val mine = o.assigneeId == session?.userId
                        // Round 3 (board 052): a tick box and "Due tonight, 9:00 PM", then the week and the figures, then the actions.
                        if (i == 0 && warmFirst != null) {
                            WarmDueRow(o)
                            WarmWeekChecks(week, sessions = session)
                            stats?.let { WarmTaskFigures(it) }
                            WarmDueActions(
                                o,
                                mine = mine,
                                canManage = canManage,
                                readOnly = session?.readOnly == true,
                                onDone = { if (o.needsDoneDialog) noting = o else vm.complete(o) },
                                onStart = { running = o },
                                onApprove = { vm.review(o, true) },
                                onSendBack = { sendingBack = o },
                                onMoreTime = { rescheduling = o },
                                onSkip = { vm.skip(o) },
                                onExcuse = { vm.excuse(o) },
                                onChange = { changing = o },
                                onUndo = { vm.undoComplete(o) },
                            )
                        } else OccurrenceRow(
                            o,
                            // The page already says whose task it is.
                            null,
                            if (canManage && o.status == OccurrenceStatus.Submitted) {
                                OccurrenceActions(onApprove = { vm.review(o, true) }, onReject = { sendingBack = o }, onComments = { commenting = o })
                            } else {
                                OccurrenceActions(
                                    onComplete = if (mine) ({ if (o.isRitual) running = o else if (o.needsDoneDialog) noting = o else vm.complete(o) }) else null,
                                    onUndo = if (mine && !o.isPlaced && !o.isCounted) ({ vm.undoComplete(o) }) else null,
                                    onCompleteWithNote = if (mine) ({ noting = o }) else null,
                                    onReschedule = { rescheduling = o },
                                    // A Dominant settles a miss here too: excuse it, or move it, which reopens it.
                                    onExcuseInMenu = if (canManage && !mine && o.status == OccurrenceStatus.Missed) ({ vm.excuse(o) }) else null,
                                    onChange = if (canManage && o.status in listOf(OccurrenceStatus.Completed, OccurrenceStatus.Excused, OccurrenceStatus.Missed)) ({ changing = o }) else null,
                                    onSkip = if (o.status == OccurrenceStatus.Pending && (mine || canManage)) ({ vm.skip(o) }) else null,
                                    skipAsks = !canManage,
                                    onComments = { commenting = o },
                                    onCount = if (mine && o.canCount(true, canManage)) ({ if (o.readyToSend) noting = o else vm.count(o, by = 1) { noting = it } }) else null,
                                    onCountHold = if (o.canCount(mine, canManage)) ({ counting = o }) else null,
                                )
                            },
                        )
                        if (o.isRitual && o.status == OccurrenceStatus.Pending) app.obey.ui.today.StepList(o, Modifier.padding(start = 72.dp, end = 16.dp, bottom = 8.dp))
                        o.journalNoteId?.let { id ->
                            TextButton(onClick = { onOpenJournal(id) }, modifier = Modifier.padding(start = 60.dp)) {
                                Icon(Icons.Outlined.AutoStories, null)
                                Text("  Read the journal entry")
                            }
                        }
                    }

                    if (warmFirst != null) WarmComments(warmFirst)
                    if (app.obey.ui.theme.Design.warm && !task.suggested && warmFirst == null) {
                        WarmWeekChecks(week, sessions = session)
                        stats?.let { WarmTaskFigures(it) }
                    }
                    stats?.takeIf { !task.suggested && !app.obey.ui.theme.Design.warm }?.let { st ->
                        Row(Modifier.padding(16.dp).padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            StatCard("done", st.rate?.let { "${Math.round(it * 100)}%" } ?: "–", "${st.done} of ${st.done + st.missed}", Modifier.weight(1f))
                            StatCard("streak", st.streak.toString(), "best ${st.bestStreak}", Modifier.weight(1f))
                            StatCard(
                                "missed",
                                st.missed.toString(),
                                st.lastDoneAt?.let { "last done ${formatDate(parseInstant(it).local().toLocalDate())}" } ?: "never done yet",
                                Modifier.weight(1f),
                            )
                        }
                    }

                    if (task.bodyMd.isNotBlank()) {
                        SectionHeader("Details")
                        MarkdownPreview(task.bodyMd, onToggleCheck = null, modifier = Modifier.padding(horizontal = 16.dp))
                    }
                    Spacer(Modifier.height(32.dp))
                }
            }
        }
    }

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text(if (withdraw) "Withdraw this suggestion?" else "Delete this task?") },
            text = if (withdraw) null else ({ Text("Upcoming occurrences are removed. Finished ones stay in the history.") }),
            confirmButton = { TextButton(onClick = { confirmDelete = false; vm.delete() }) { Text(if (withdraw) "Withdraw" else "Delete", color = MaterialTheme.colorScheme.error) } },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel") } },
        )
    }
    commenting?.let { o -> CommentsSheet(o, onDismiss = { commenting = null }, onChanged = vm::refresh) }
    changing?.let { o ->
        val entry = o.asHistoryEntry()
        EditHistoryDialog(entry, onDismiss = { changing = null }) { fix -> vm.edit(entry, fix); changing = null }
    }
    sendingBack?.let { o ->
        SendBackDialog(o, onDismiss = { sendingBack = null }, onConfirm = { comment, dueAt -> vm.review(o, false, comment, dueAt); sendingBack = null })
    }
    rescheduling?.let { o -> RescheduleSheet(o, onDismiss = { rescheduling = null }, onSubmit = { vm.reschedule(o, it) }, session = vm.session) }
    running?.let { o -> app.obey.ui.today.RitualSheet(o, onDismiss = { running = null; vm.refresh() }, onNeedsProof = { running = null; noting = it }) }
    counting?.let { o -> app.obey.ui.today.CountDialog(o, onDismiss = { counting = null }, onSave = { n -> vm.count(o, to = n); counting = null }) }
    noting?.let { o -> app.obey.ui.today.DoneDialog(o, onDismiss = { noting = null }, onDone = { note, mood, entry -> vm.complete(o, note, mood, entry); noting = null }) }
}

@Composable
private fun StatCard(label: String, value: String, sub: String, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(value, style = MaterialTheme.typography.headlineLarge, maxLines = 1)
        Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(sub, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@HiltViewModel
class TaskHistoryViewModel @Inject constructor(
    savedState: SavedStateHandle,
    private val api: ObeyApi,
    private val sessions: SessionRepository,
) : BaseViewModel() {
    private val taskId: String = savedState.toRoute<TaskHistoryRoute>().taskId

    private val _state = MutableStateFlow<Load<Pair<String, List<HistoryEntry>>>>(Load.Loading)
    val state: StateFlow<Load<Pair<String, List<HistoryEntry>>>> = _state.asStateFlow()
    val canManage: Boolean get() = sessions.session?.canManage == true

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            _state.value = loadCatching {
                coroutineScope {
                    val history = async { api.taskHistory(taskId) }
                    val title = api.tasks(sessions.requireRelationshipId()).firstOrNull { it.id == taskId }?.title.orEmpty()
                    title to history.await()
                }
            }
        }
    }

    /** Points are rebooked by the server. */
    fun edit(entry: HistoryEntry, fix: HistoryFix) = action {
        api.editOccurrence(entry.id, fix.toInput(entry))
        say(if (fix.status == OccurrenceStatus.Pending) "Marked not done" else "History updated")
        refresh()
    }

    fun unskip(entry: HistoryEntry) = action {
        api.unskip(entry.id)
        say("Unskipped")
        refresh()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TaskHistoryScreen(onBack: () -> Unit, vm: TaskHistoryViewModel = hiltViewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    Scaffold(
        topBar = {
            TopAppBar(
                title = {},
                navigationIcon = { app.obey.ui.common.BackLink((state as? Load.Ready)?.value?.first.orEmpty().ifEmpty { "Back" }, onBack) },
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (val s = state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(s.message, vm::refresh, Modifier.padding(padding))
            is Load.Ready -> Column(
                Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
            ) {
                Text("History", style = if (app.obey.ui.theme.Design.warm) app.obey.ui.kit.KitType.pageTitle else MaterialTheme.typography.displayMedium, modifier = Modifier.padding(bottom = if (app.obey.ui.theme.Design.warm) 16.dp else 8.dp))
                TaskHistorySection(s.value.second, if (vm.canManage) vm::edit else null, if (vm.canManage) vm::unskip else null)
                Spacer(Modifier.height(32.dp))
            }
        }
    }
}
