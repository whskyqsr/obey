package app.obey.ui.today

import app.obey.ui.kit.rowSlice

import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.filterNotNull
import app.obey.ui.comments.CommentsSheet
import app.obey.ui.common.Sheet
import app.obey.ui.comments.SendBackDialog
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.items
import app.obey.ui.plans.PlanDialog
import app.obey.ui.plans.PlanHeadsUp
import app.obey.ui.plans.planTone
import app.obey.ui.plans.firstDay
import app.obey.ui.plans.iso
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.RemoveCircleOutline
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.SkipNext
import androidx.compose.material.icons.outlined.EventBusy
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Gavel
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Handshake
import androidx.compose.material.icons.outlined.MoreTime
import androidx.compose.material.icons.outlined.Lightbulb
import androidx.compose.material.icons.outlined.Redeem
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.SentimentDissatisfied
import androidx.compose.material.icons.outlined.TaskAlt
import app.obey.ui.common.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import app.obey.ui.common.TonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import app.obey.ui.common.LettersField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.api.CalendarEvent
import app.obey.api.Occurrence
import app.obey.api.OccurrenceStatus
import app.obey.ui.tasks.asHistoryEntry
import app.obey.ui.common.EmptyBox
import app.obey.ui.kits.KitPrompt
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.Load
import app.obey.ui.common.LoadingBox
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.SectionHeader
import app.obey.ui.common.MenuButton
import app.obey.ui.common.SafeWordAction
import app.obey.ui.common.local
import app.obey.ui.proof.ProofPhotos
import app.obey.ui.proof.proofViewModel
import app.obey.ui.common.parseInstant
import app.obey.ui.common.formatTime
import app.obey.ui.common.formatDue
import app.obey.ui.location.canCheckIn
import java.time.LocalDate
import java.time.format.DateTimeFormatter

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TodayScreen(
    onNewTask: () -> Unit,
    onEditTask: (String) -> Unit,
    onOpenTask: (String) -> Unit,
    onOpenSettings: () -> Unit,
    onKits: () -> Unit,
    onInvite: () -> Unit = {},
    onOpenTasks: () -> Unit = {},
    onOpenLocation: () -> Unit = {},
    onOpenAgreement: (edit: Boolean) -> Unit = {},
    onOpenRules: () -> Unit = {},
    onOpenProtocol: (String) -> Unit = {},
    onOpenScene: (String) -> Unit = {},
    onOpenChastity: () -> Unit = {},
    onOpenMood: () -> Unit = {},
    vm: TodayViewModel = hiltViewModel(),
) {
    val state by vm.state.collectAsStateWithLifecycle()
    val refreshing by vm.refreshing.collectAsStateWithLifecycle()
    val offlineSince by vm.offlineSince.collectAsStateWithLifecycle()
    val locationReady by vm.locationReady.collectAsStateWithLifecycle()
    val curfew by vm.curfew.collectAsStateWithLifecycle()
    var askingMore by remember { mutableStateOf<app.obey.api.CurfewNight?>(null) }
    var approvingOther by remember { mutableStateOf<app.obey.api.CurfewRequest?>(null) }
    var changingEnd by remember { mutableStateOf<app.obey.api.CurfewClash?>(null) }
    val planChanges by vm.planChanges.collectAsStateWithLifecycle()
    val pauseAsks by vm.pauseAsks.collectAsStateWithLifecycle()
    val delays by vm.delays.collectAsStateWithLifecycle()
    val redemptions by vm.redemptions.collectAsStateWithLifecycle()
    val agreement by vm.agreement.collectAsStateWithLifecycle()
    val libraryChanges by vm.libraryChanges.collectAsStateWithLifecycle()
    val updates by vm.updates.collectAsStateWithLifecycle()
    val scenes by vm.scenes.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    var telling by remember { mutableStateOf<app.obey.api.CurfewNight?>(null) }
    var wasHome by remember { mutableStateOf<app.obey.api.CurfewNight?>(null) }
    var redeeming by remember { mutableStateOf<app.obey.api.LedgerEntry?>(null) }
    var replying by remember { mutableStateOf<NoteTarget?>(null) }
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    // Load on first show and whenever we come back (e.g. from the task editor).
    LifecycleResumeEffect(Unit) {
        vm.refresh()
        onPauseOrDispose { }
    }

    var rescheduling by remember { mutableStateOf<Occurrence?>(null) }
    // Round 3: a tap on a row opens its panel of actions, and More time opens the one-tap choices before the full sheet.
    var panel by remember { mutableStateOf<Occurrence?>(null) }
    var pickingTime by remember { mutableStateOf<Occurrence?>(null) }
    val warmPanels = app.obey.ui.theme.Design.warm
    val openRow: (Occurrence) -> Unit = { o -> if (warmPanels) panel = o else onOpenTask(o.seriesId) }
    var noting by remember { mutableStateOf<Occurrence?>(null) }
    var running by remember { mutableStateOf<Occurrence?>(null) }
    var changing by remember { mutableStateOf<Occurrence?>(null) }
    // "Mark done" on a missed ritual or counted task opens the change dialog already on Done, to say which steps or how many.
    var changingTo by remember { mutableStateOf<OccurrenceStatus?>(null) }
    var counting by remember { mutableStateOf<Occurrence?>(null) }
    var commenting by remember { mutableStateOf<Occurrence?>(null) }
    var sendingBack by remember { mutableStateOf<Occurrence?>(null) }
    var plan by remember { mutableStateOf<CalendarEvent?>(null) }
    var dayTasks by remember { mutableStateOf<List<Occurrence>?>(null) }
    var instead by remember { mutableStateOf<app.obey.api.RescheduleRequest?>(null) }
    val session = vm.session
    val partnerNames = session?.partners.orEmpty().joinToString(" and ") { it.displayName }.ifEmpty { "them" }
    val askWho = session?.partners.orEmpty().filter { it.role != app.obey.api.Role.Submissive }.let { if (it.size == 1) it[0].displayName else "your Dominant" }

    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = { MenuButton() },
                title = {},
                actions = { SafeWordAction() },
            )
        },
        // New tasks start from the + in the tab bar.
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (val s = state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(s.message, vm::refresh, Modifier.padding(padding))
            is Load.Ready -> PullToRefreshBox(
                isRefreshing = refreshing,
                onRefresh = vm::refresh,
                modifier = Modifier.padding(padding).fillMaxSize(),
            ) {
                val d = s.value
                val me = session?.userId
                // Whose a task is only needs saying when more than one other person has tasks.
                fun nameFor(o: Occurrence) = if (o.assigneeId == me || (session?.partners?.size ?: 0) < 2) null else session?.nameOf(o.assigneeId)
                fun actionsFor(o: Occurrence) = OccurrenceActions(
                    // A task that needs proof opens the Done sheet instead of completing in one tap.
                    onComplete = if (o.assigneeId == me && !o.isPlaced) ({ if (o.isRitual) running = o else if (o.needsDoneDialog) noting = o else vm.complete(o) }) else null,
                    onUndo = if (o.assigneeId == me && !o.isPlaced && !o.isCounted) ({ vm.undoComplete(o) }) else null,
                    onChange = if (session?.canManage == true && o.assigneeId != me && o.status in listOf(OccurrenceStatus.Completed, OccurrenceStatus.Excused, OccurrenceStatus.Missed)) ({ changing = o }) else null,
                    onCompleteWithNote = if (o.assigneeId == me) ({ noting = o }) else null,
                    onReschedule = { rescheduling = o },
                    onEditTask = if (session?.canManage == true) ({ onEditTask(o.seriesId) }) else null,
                    onComments = { commenting = o },
                    onSkip = if (o.status == OccurrenceStatus.Pending && (o.assigneeId == me || session?.canManage == true)) ({ vm.skip(o) }) else null,
                    skipAsks = session?.canManage != true,
                    onCount = if (o.assigneeId == me && o.canCount(true, session?.canManage == true)) ({ if (o.readyToSend) noting = o else vm.count(o, by = 1) { noting = it } }) else null,
                    onCountHold = if (o.canCount(o.assigneeId == me, session?.canManage == true)) ({ counting = o }) else null,
                    onCheckIn = if (o.canCheckIn(o.assigneeId == me)) ({ vm.checkIn(o) }) else null,
                )

                val isDom = session?.canManage == true
                val reviewIds = d.awaitingReview.map { it.id }.toSet()
                val missIds = d.recentMisses.map { it.id }.toSet()
                // A Dominant's own tasks get a "Yours" list under Needs you, so the partner's day and its progress are only theirs.
                val splitMine = isDom && session?.solo != true && session?.partners?.firstOrNull() != null
                // Whoever else has tasks of their own is led by the next one, which then leaves the list below. A Dominant
                // with a partner isn't: what needs them comes first, and their own tasks sit in Yours.
                val next = if (splitMine) null else pickNext(d.today, me)
                val restOfToday = (if (isDom) d.today.filter { it.id !in reviewIds && it.id !in missIds } else d.today).filter { it.id != next?.id }
                fun row(o: Occurrence, actions: OccurrenceActions = actionsFor(o)): @Composable () -> Unit = {
                    val mineRow = o.assigneeId == me
                    val doneTap: (() -> Unit)? = if (o.isPlaced) {
                        if (o.canCheckIn(mineRow)) ({ vm.checkIn(o) }) else null
                    } else if (o.isCounted) {
                        if (mineRow && o.canCount(true, isDom)) ({ if (o.readyToSend) noting = o else vm.count(o, by = 1) { noting = it } }) else null
                    } else if (mineRow && o.status == OccurrenceStatus.Pending && o.isOpen()) ({ if (o.isRitual) running = o else if (o.needsDoneDialog) noting = o else vm.complete(o) }) else null
                    val missed = o.status == OccurrenceStatus.Missed
                    // Right: Done on your own; on someone else's, a Dominant skips it or, once missed, excuses it.
                    val start = when {
                        doneTap != null -> SwipeAction("Done", Icons.Outlined.Check, ink = true, run = doneTap)
                        isDom && !mineRow && missed -> SwipeAction("Excuse", Icons.Outlined.RemoveCircleOutline) { vm.excuse(o) }
                        isDom && !mineRow && o.status == OccurrenceStatus.Pending -> SwipeAction(o.skipLabel(asks = false), Icons.Outlined.EventBusy) { vm.skip(o) }
                        else -> null
                    }
                    // Left: more time on your own, and a Dominant moves anyone's, a miss included (moving it reopens it).
                    val end = when {
                        o.status == OccurrenceStatus.Pending && (mineRow || isDom) -> SwipeAction(if (mineRow) "More time" else "Reschedule", Icons.Outlined.MoreTime) { rescheduling = o }
                        missed && isDom && !mineRow -> SwipeAction("Reschedule", Icons.Outlined.MoreTime) { rescheduling = o }
                        else -> null
                    }
                    SwipeableRow(start, end) {
                        OccurrenceRow(o, nameFor(o), actions, onOpen = { openRow(o) }, streak = d.streaks[o.seriesId])
                    }
                }

                fun nameOr(userId: String?) = userId?.let { session?.nameOf(it) } ?: "Someone"
                // Everything waiting on this person, one row per kind, in the same order as the web.
                val inbox = buildList {
                    if (d.requests.isNotEmpty()) add(
                        InboxGroup(
                            key = "requests",
                            icon = Icons.Outlined.MoreTime,
                            tone = InboxTone.Tertiary,
                            title = if (isDom) "${plural(d.requests.size, "request")} for more time" else "Waiting for approval",
                            subtitle = d.requests.joinToString(", ") { rows -> if (rows.size == 1) rows.first().title else plural(rows.size, "task") },
                            count = d.requests.size,
                            body = {
                                d.requests.forEach { rows ->
                                    ExtensionRequestCard(
                                        rows = rows,
                                        requester = if (rows.first().requestedBy == me) null else session?.nameOf(rows.first().requestedBy),
                                        canDecide = isDom && rows.first().requestedBy != me,
                                        onDecide = { vm.decide(rows, it) },
                                        onInstead = { instead = it },
                                    )
                                }
                            },
                        ),
                    )
                    if (isDom && d.awaitingReview.isNotEmpty()) add(
                        InboxGroup(
                            key = "review",
                            icon = Icons.Outlined.TaskAlt,
                            tone = InboxTone.Primary,
                            title = "Approve ${plural(d.awaitingReview.size, "task")}",
                            subtitle = d.awaitingReview.joinToString(", ") { it.title },
                            count = d.awaitingReview.size,
                            action = if (d.awaitingReview.size > 1) "Approve all" to { vm.approveAll(d.awaitingReview) } else null,
                            from = d.awaitingReview.map { o -> NeedsFrom(o.assigneeId, session?.nameOf(o.assigneeId) ?: "Your partner", o.completedAt?.let { formatTime(it) }) },
                            cards = d.awaitingReview.map { o ->
                                o.id to @Composable {
                                    ReviewCard(
                                        o,
                                        who = session?.nameOf(o.assigneeId) ?: "They",
                                        busy = busy,
                                        onApprove = { vm.review(o, true) },
                                        onSendBack = { sendingBack = o },
                                        onAddWord = { commenting = o },
                                        onOpen = { openRow(o) },
                                        padded = false,
                                    )
                                }
                            },
                            body = {
                                InboxRows {
                                    d.awaitingReview.forEach { o ->
                                        ReviewCard(
                                            o,
                                            who = session?.nameOf(o.assigneeId) ?: "They",
                                            busy = busy,
                                            onApprove = { vm.review(o, true) },
                                            onSendBack = { sendingBack = o },
                                            onAddWord = { commenting = o },
                                            onOpen = { openRow(o) },
                                        )
                                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                                    }
                                }
                            },
                        ),
                    )
                    if (d.suggestions.isNotEmpty()) add(
                        InboxGroup(
                            key = "suggestions",
                            icon = Icons.Outlined.Lightbulb,
                            tone = InboxTone.Primary,
                            title = plural(d.suggestions.size, "suggested task"),
                            subtitle = d.suggestions.joinToString(", ") { it.title },
                            count = d.suggestions.size,
                            from = d.suggestions.map { t -> NeedsFrom(t.createdBy, session?.nameOf(t.createdBy) ?: "Your partner", app.obey.ui.common.ago(t.createdAt)) },
                            cards = d.suggestions.map { t ->
                                t.id to @Composable {
                                    SuggestionCard(
                                        t,
                                        who = session?.nameOf(t.createdBy) ?: "They",
                                        busy = busy,
                                        onApprove = { vm.decideSuggestion(t, true) },
                                        onChange = { onEditTask(t.id) },
                                        onDecline = { vm.decideSuggestion(t, false, it) },
                                        onOpen = { onOpenTask(t.id) },
                                        padded = false,
                                    )
                                }
                            },
                        ),
                    )
                    if (d.mySuggestions.isNotEmpty()) add(
                        InboxGroup(
                            key = "mySuggestions",
                            icon = Icons.Outlined.Lightbulb,
                            tone = InboxTone.Neutral,
                            title = if (d.mySuggestions.size == 1) "Your suggestion is waiting for approval" else "${plural(d.mySuggestions.size, "suggestion")} waiting for approval",
                            subtitle = d.mySuggestions.joinToString(", ") { it.title },
                            count = d.mySuggestions.size,
                            body = {
                                InboxRows {
                                    d.mySuggestions.forEach { t ->
                                        Column(Modifier.fillMaxWidth().clickable { onOpenTask(t.id) }.padding(vertical = 10.dp)) {
                                            Text(t.title, style = MaterialTheme.typography.bodyLarge)
                                            Text(
                                                t.summary + (t.dueTime?.let { " by ${app.obey.ui.common.formatClock(it)}" } ?: ""),
                                                style = MaterialTheme.typography.bodyMedium,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                                    }
                                }
                            },
                        ),
                    )
                    if (isDom && d.recentMisses.isNotEmpty()) add(
                        InboxGroup(
                            key = "missed",
                            icon = Icons.Outlined.Close,
                            tone = InboxTone.Error,
                            title = plural(d.recentMisses.size, "missed task"),
                            subtitle = d.recentMisses.joinToString(", ") { o ->
                                o.title + if (parseInstant(o.dueAt).local().toLocalDate() != LocalDate.now()) ", yesterday" else ""
                            },
                            count = d.recentMisses.size,
                            from = d.recentMisses.map { o ->
                                val y = if (parseInstant(o.dueAt).local().toLocalDate() != LocalDate.now()) "yesterday " else ""
                                NeedsFrom(o.assigneeId, session?.nameOf(o.assigneeId) ?: "Your partner", listOfNotNull("Due $y${formatTime(o.dueAt)}", o.missConsequence).joinToString(" · "), missed = true)
                            },
                            cards = d.recentMisses.map { o ->
                                o.id to @Composable {
                                    MissCard(
                                        o,
                                        who = session?.nameOf(o.assigneeId) ?: "They",
                                        busy = busy,
                                        onKeep = { vm.confirmMiss(o) },
                                        onExcuse = { vm.excuse(o) },
                                        onMarkDone = { if (o.isRitual || o.isCounted) { changingTo = OccurrenceStatus.Completed; changing = o } else vm.markDone(o) },
                                        onDropConsequence = if (o.missConsequence != null) ({ vm.dropConsequence(o) }) else null,
                                        onOpen = { openRow(o) },
                                    )
                                }
                            },
                            body = {
                                InboxRows {
                                    d.recentMisses.forEach { o ->
                                        OccurrenceRow(o, nameFor(o), OccurrenceActions(onExcuse = { vm.excuse(o) }, onConfirmMiss = { vm.confirmMiss(o) }, onDropConsequence = if (o.missConsequence != null) ({ vm.dropConsequence(o) }) else null, onComments = { commenting = o }), onOpen = { openRow(o) }, streak = d.streaks[o.seriesId])
                                    }
                                }
                            },
                        ),
                    )
                    val curfewClashes = if (isDom) curfew?.clashes.orEmpty() else emptyList()
                    if (curfewClashes.isNotEmpty()) add(
                        InboxGroup(
                            key = "curfew",
                            icon = Icons.Outlined.EventBusy,
                            tone = InboxTone.Secondary,
                            title = if (curfewClashes.size == 1) "1 plan runs past curfew" else "${curfewClashes.size} plans run past curfew",
                            subtitle = curfewClashes.joinToString(", ") { it.eventTitle },
                            count = curfewClashes.size,
                            body = {
                                curfewClashes.forEach { c ->
                                    CurfewClashCard(c, onExcuse = { vm.excuseCurfew(c.occurrenceId, "Curfew excused that night") }, onChangeEnd = { changingEnd = c }, onLeave = { vm.leaveClash(c) })
                                }
                            },
                        ),
                    )
                    if (d.clashingPlans.isNotEmpty()) add(
                        InboxGroup(
                            key = "clashes",
                            icon = Icons.Outlined.EventBusy,
                            tone = InboxTone.Secondary,
                            title = if (d.clashingPlans.size == 1) "1 plan overlaps tasks" else "${d.clashingPlans.size} plans overlap tasks",
                            subtitle = d.clashingPlans.joinToString(", ") { it.title },
                            count = d.clashingPlans.size,
                            body = {
                                d.clashingPlans.forEach { e -> PlanHeadsUp(e, planTone(e, session?.relationship)) { plan = e } }
                            },
                        ),
                    )
                    agreement?.let { v ->
                        val mine = v.proposedBy == me
                        val quote = (if (mine) v.feedback?.note else v.note)?.takeIf { it.isNotBlank() }?.let { " · “$it”" } ?: ""
                        add(
                            InboxGroup(
                                key = "agreement",
                                icon = Icons.Outlined.Handshake,
                                tone = InboxTone.Secondary,
                                title = "Agreement version ${v.number}",
                                subtitle = (if (mine) "${nameOr(v.feedback?.userId)} asked for changes" else "Proposed by ${v.proposedBy?.let { session?.nameOf(it) } ?: "someone"}") + quote,
                                count = 1,
                                onOpen = { onOpenAgreement(mine) },
                            ),
                        )
                    }
                    // Scene check-ins that ask for the others reach anyone, not just a Dominant.
                    val sceneChecks = scenes?.scenes.orEmpty()
                        .flatMap { s -> s.checks.map { s to it } }
                        .filter { (_, c) ->
                            c.userId != me && !c.seen && c.wantsPartner &&
                                !parseInstant(c.at).local().toLocalDate().isBefore(LocalDate.now().minusDays(1))
                        }
                        .sortedByDescending { it.second.at }
                    if (sceneChecks.isNotEmpty()) add(
                        InboxGroup(
                            key = "sceneChecks",
                            icon = Icons.Outlined.FavoriteBorder,
                            tone = InboxTone.Error,
                            title = if (sceneChecks.size == 1) "Check in with ${nameOr(sceneChecks[0].second.userId)}" else plural(sceneChecks.size, "check-in") + " after a scene",
                            subtitle = sceneChecks.joinToString(", ") { (_, c) ->
                                if (c.note.isNotBlank()) "${nameOr(c.userId)} still needs something" else "${nameOr(c.userId)} felt ${app.obey.ui.common.moodLabel(c.mood).lowercase()}"
                            },
                            count = sceneChecks.size,
                            body = {
                                InboxRows {
                                    sceneChecks.forEach { (s, c) ->
                                        val who = nameOr(c.userId)
                                        SceneCheckRow(
                                            s,
                                            c,
                                            who,
                                            onSeen = { vm.sceneCheckSeen(s, c) },
                                            onReply = { replying = NoteTarget("", "", who, "$who feeling ${app.obey.ui.common.moodLabel(c.mood).lowercase()} after ${s.title.ifBlank { "the scene" }}", sceneId = s.id) },
                                        )
                                    }
                                }
                            },
                        ),
                    )
                    if (isDom && d.lowMoods.isNotEmpty()) add(
                        InboxGroup(
                            key = "moods",
                            icon = Icons.Outlined.SentimentDissatisfied,
                            tone = InboxTone.Error,
                            title = plural(d.lowMoods.size, "low check-in"),
                            subtitle = d.lowMoods.joinToString(", ") { o ->
                                "${session?.nameOf(o.assigneeId) ?: "Your partner"} felt ${app.obey.ui.common.moodLabel(o.mood ?: 1).lowercase()} after ${o.title}"
                            },
                            count = d.lowMoods.size,
                            body = {
                                InboxRows {
                                    d.lowMoods.forEach { o ->
                                        val who = session?.nameOf(o.assigneeId) ?: "Your partner"
                                        MoodRow(
                                            o,
                                            who,
                                            onSeen = { vm.moodSeen(o) },
                                            onReply = { replying = NoteTarget("", o.id, who, "$who feeling ${app.obey.ui.common.moodLabel(o.mood ?: 1).lowercase()} (${o.title})") },
                                        )
                                    }
                                }
                            },
                        ),
                    )
                    if (isDom && redemptions.isNotEmpty()) add(
                        InboxGroup(
                            key = "rewards",
                            icon = Icons.Outlined.Redeem,
                            tone = InboxTone.Primary,
                            title = "${plural(redemptions.size, "reward")} to give",
                            subtitle = redemptions.joinToString(", ") { it.note },
                            count = redemptions.size,
                            from = redemptions.map { e -> NeedsFrom(e.userId, session?.nameOf(e.userId) ?: "Your partner", app.obey.ui.common.ago(e.createdAt)) },
                            cards = redemptions.map { e -> e.id to @Composable { RedemptionCard(e, session?.nameOf(e.userId) ?: "Your partner") { redeeming = e } } },
                        ),
                    )
                    // Updates: nothing to decide, so each kind clears in one tap.
                    if (isDom && delays.isNotEmpty()) add(
                        InboxGroup(
                            key = "delays",
                            icon = Icons.Outlined.Schedule,
                            tone = InboxTone.Neutral,
                            title = if (delays.map { it.requestedBy }.toSet().size == 1) {
                                "${session?.nameOf(delays.first().requestedBy) ?: "Your partner"} used ${plural(delays.size, "delay")}"
                            } else {
                                plural(delays.size, "delay used", "delays used")
                            },
                            subtitle = delays.flatMap { it.items }.joinToString(", ") { it.title },
                            count = delays.size,
                            action = "Mark all seen" to { vm.seenDelays(delays) },
                            body = {
                                delays.forEach { x -> DelayCard(x, session?.nameOf(x.requestedBy) ?: "Your partner") { vm.seenDelay(x) } }
                            },
                        ),
                    )
                    if (pauseAsks.isNotEmpty()) add(
                        InboxGroup(
                            key = "pause",
                            icon = Icons.Outlined.SkipNext,
                            tone = InboxTone.Tertiary,
                            title = if (pauseAsks.map { it.authorId }.toSet().size == 1) "${nameOr(pauseAsks[0].authorId)} asks to skip tasks" else "Asks to skip tasks",
                            subtitle = pauseAsks.joinToString(", ") { it.title },
                            count = pauseAsks.size,
                            body = { pauseAsks.forEach { e -> PauseAskCard(e) { approve, keep -> vm.answerPause(e, approve, keep) } } },
                        ),
                    )
                    if (planChanges.isNotEmpty()) add(
                        InboxGroup(
                            key = "plans",
                            icon = Icons.Outlined.Event,
                            tone = InboxTone.Neutral,
                            title = if (planChanges.size == 1) "1 plan changed" else "${planChanges.size} plans changed",
                            subtitle = planChanges.joinToString(", ") { e -> if (e.previousEndsAt != null) "${e.title} now ends ${app.obey.ui.common.formatTime(e.endsAt)}" else e.title },
                            count = planChanges.size,
                            action = "Mark all seen" to { vm.seenPlanChanges(planChanges) },
                            body = {
                                planChanges.forEach { e -> PlanChangeCard(e, nameOr(e.changedBy)) { vm.seenPlanChange(e) } }
                            },
                        ),
                    )
                    if (libraryChanges.isNotEmpty()) {
                        val kinds = libraryChanges.map { it.kind }.toSet()
                        add(
                            InboxGroup(
                                key = "library",
                                icon = Icons.Outlined.Gavel,
                                tone = InboxTone.Neutral,
                                title = if (kinds.size == 2) "Rules and protocols changed" else if ("rules" in kinds) "Rules changed" else "Protocols changed",
                                subtitle = librarySummary(libraryChanges) { nameOr(it) },
                                count = libraryChanges.size,
                                action = "Mark all seen" to { vm.seenLibraryChanges(libraryChanges.map { it.id }, "Marked seen") },
                                body = {
                                    InboxRows {
                                        libraryChanges.forEach { c ->
                                            LibraryChangeRow(
                                                c,
                                                nameOr(c.changedBy),
                                                onOpen = when {
                                                    c.verb == "removed" -> null
                                                    c.kind == "protocols" -> ({ onOpenProtocol(c.itemId) })
                                                    else -> onOpenRules
                                                },
                                                onSeen = { vm.seenLibraryChanges(listOf(c.id)) },
                                            )
                                        }
                                    }
                                },
                            ),
                        )
                    }
                    if (updates.isNotEmpty()) add(
                        InboxGroup(
                            key = "updates",
                            icon = Icons.Outlined.Notifications,
                            tone = InboxTone.Neutral,
                            title = if (updates.size == 1) "1 update" else "${updates.size} updates",
                            subtitle = updates.first().body,
                            count = updates.size,
                            action = "Clear all" to { vm.hideUpdates(updates.map { it.id }) },
                            body = {
                                InboxRows {
                                    updates.forEach { u ->
                                        UpdateRow(u, onOpen = u.taskId?.let { id -> { onOpenTask(id) } }, onHide = { vm.hideUpdates(listOf(u.id)) })
                                    }
                                }
                            },
                        ),
                    )
                }
                // Updates are news, not something to do.
                val waiting = inbox.filter { it.key != "updates" }.sumOf { it.count }
                val solo = session?.solo == true
                val partner = session?.partners?.firstOrNull()
                val part = dayPart(java.time.LocalTime.now().hour)
                val tonight = if (part == "evening" || part == "night") "tonight" else "today"
                val theirToday = if (splitMine) restOfToday.filter { it.assigneeId != me } else restOfToday
                val yours = if (splitMine) d.overdue.filter { it.assigneeId == me } + restOfToday.filter { it.assigneeId == me } else emptyList()
                val overdue = if (splitMine) d.overdue.filter { it.assigneeId != me } else d.overdue
                val todays = d.today.filter { it.status != OccurrenceStatus.Excused && (!splitMine || it.assigneeId != me) }
                val doneToday = todays.count { it.status == OccurrenceStatus.Completed || it.status == OccurrenceStatus.Submitted }
                val myLeft = d.today.count { it.status == OccurrenceStatus.Pending && it.assigneeId == me }
                val theirLeft = d.today.count { it.status == OccurrenceStatus.Pending && it.assigneeId != me }
                val greeting = if (isDom && !solo) {
                    "Good ${if (part == "night") "evening" else part}${session?.me?.user?.displayName?.substringBefore(' ')?.let { ", $it" } ?: ""}."
                } else "${LocalDate.now().format(DateTimeFormatter.ofPattern("EEEE"))} $part."
                // One line under the greeting: what's waiting, then what's left of the day.
                val summary = if (isDom && !solo) {
                    listOfNotNull(
                        if (waiting > 0) "${countWord(waiting).replaceFirstChar { it.uppercase() }} ${if (waiting == 1) "thing is" else "things are"} waiting on you." else null,
                        if (theirLeft > 0) "${partner?.displayName ?: "They"} has ${tasksWord(theirLeft)} left $tonight." else null,
                        if (myLeft > 0) "You have ${tasksWord(myLeft)} left${if (theirLeft > 0) "" else " $tonight"}." else null,
                        when {
                            theirLeft > 0 || myLeft > 0 -> null
                            waiting > 0 -> "After that, nothing until tomorrow."
                            else -> "Nothing else until tomorrow."
                        },
                    ).joinToString(" ")
                } else when {
                    todays.isEmpty() -> "Nothing due today."
                    myLeft == 0 -> "All done for today."
                    else -> "${tasksWord(myLeft).replaceFirstChar { it.uppercase() }} left $tonight."
                }

                val warm = app.obey.ui.theme.Design.warm
                val cardFill = MaterialTheme.colorScheme.surfaceContainerLowest
                val cardLine = MaterialTheme.colorScheme.outlineVariant
                // Round 3: a list's rows share one card.
                fun androidx.compose.foundation.lazy.LazyListScope.rows(prefix: String, list: List<Occurrence>) {
                    if (!warm) {
                        items(list, key = { prefix + it.id }) { o -> row(o)() }
                        return
                    }
                    itemsIndexed(list, key = { _, o -> prefix + o.id }) { i, o ->
                        androidx.compose.foundation.layout.Box(Modifier.rowSlice(i == 0, i == list.lastIndex)) { row(o)() }
                    }
                }
                val finished = { o: Occurrence -> o.status == OccurrenceStatus.Completed || o.status == OccurrenceStatus.Submitted || o.status == OccurrenceStatus.Excused }
                val doneList = if (warm) theirToday.filter(finished) else emptyList()
                val openList = if (warm) theirToday.filterNot(finished) else theirToday
                LazyColumn(Modifier.fillMaxSize()) {
                    // While paused, the pause line says it all.
                    item(key = "greeting") {
                        val quiet = session?.relationship?.pause?.active == true
                        if (warm) WarmGreeting(if (isDom && !solo && !quiet) doneToday to todays.size else null, if (quiet) "" else summary) { app.obey.ui.mood.WarmMoodHeaderButton() }
                        else Greeting(greeting, if (quiet) "" else summary)
                    }
                    offlineSince?.let { at -> item(key = "offline") { OfflineBanner(at) } }
                    // The partner's latest mood and energy, always near the top (Jake, Jan 1 2027).
                    if (warm) item(key = "mood-partner") {
                        // A Dominant's card adds their partner's next task still to come (an overdue one only when nothing else is left).
                        val task = if (isDom && !solo && partner != null) {
                            val pending = theirToday.filter { it.status == OccurrenceStatus.Pending }.sortedBy { it.dueAt }
                            val now = java.time.Instant.now()
                            val o = pending.firstOrNull { runCatching { java.time.Instant.parse(it.dueAt).isAfter(now) }.getOrDefault(false) || formatTime(it.dueAt) == "All day" } ?: pending.firstOrNull()
                            app.obey.ui.mood.PartnerTask(o?.title, o?.let { formatTime(it.dueAt).let { t -> if (t == "All day") "Today" else t } })
                        } else null
                        app.obey.ui.mood.WarmPartnerCard(onOpen = onOpenMood, task = task)
                    }
                    // Round 3: the setup list (boards 003–008) or "hasn't joined yet" (011), then today's mood check-in.
                    if (warm && session != null && !session.readOnly) {
                        // My check-in: while one is due, or opened from the icon beside "Today", so it sits right under it.
                        item(key = "mood-ask") { app.obey.ui.mood.WarmMoodAskCard() }
                        item(key = "setup") { app.obey.ui.onboarding.WarmSetupCard() }
                    }
                    session?.relationship?.takeIf { it.ended }?.let { rel -> item(key = "ended") { EndedBanner(rel, onOpenSettings, vm::closePast) } }
                    if (session?.relationship?.pause != null) item(key = "pause") { app.obey.ui.roles.PauseCard(session, onChanged = vm::refresh) }
                    if (session?.relationship?.roleSwap != null) item(key = "role-swap") { app.obey.ui.roles.RoleSwapCard(session) }
                    if (session?.relationship?.members?.any { it.userId != session.userId && it.aiAccess } == true) item(key = "ai-ask") { app.obey.ui.settings.AiAccessAsk(session) }
                    if (session?.readOnly != true) {
                        item(key = "countdown") {
                            val other = session?.partners?.firstOrNull()
                            CountdownCard(
                                list = d.today + d.later.flatMap { it.second },
                                me = me,
                                isDom = isDom,
                                who = { o ->
                                    when {
                                        session?.solo == true -> null
                                        o.assigneeId == me -> other?.let { "From ${it.displayName}" }
                                        else -> "For ${session?.nameOf(o.assigneeId)}"
                                    }
                                },
                                onDone = { o -> if (o.isRitual) running = o else if (o.needsDoneDialog) noting = o else vm.complete(o) },
                                onMoreTime = { o -> rescheduling = o },
                                onOpen = { o -> onOpenTask(o.seriesId) },
                                skip = next?.id,
                            )
                        }
                    }
                    if (session != null && !session.readOnly && !(warm && session.solo)) item(key = "solo") { SoloCards(session, onInvite, onOpenTasks) }
                    if (session != null && session.relationship?.features?.chastity == true && !session.readOnly && !session.solo) item(key = "chastity") { app.obey.ui.chastity.ChastityTodayCard(session, onOpenChastity) }
                    curfew?.night?.let { n ->
                        item(key = "curfew") {
                            val mine = n.assigneeId == me
                            val asked = curfew?.requests?.firstOrNull { it.occurrenceId == n.occurrenceId }
                            val beforeCurfew = runCatching { java.time.Instant.parse(n.dueAt).isAfter(java.time.Instant.now()) }.getOrDefault(false)
                            CurfewStrip(
                                night = n,
                                mine = mine,
                                name = session?.nameOf(n.assigneeId) ?: "Your partner",
                                canDecide = session?.canManage == true,
                                cost = curfew?.cost,
                                onHome = { if (n.reportHome) telling = n else vm.homeForCurfew(n) },
                                askWho = askWho,
                                onTell = { telling = n },
                                onReply = {
                                    val who = session?.nameOf(n.assigneeId) ?: "them"
                                    replying = NoteTarget("", n.occurrenceId, who, "$who getting home tonight")
                                },
                                onExcuse = { vm.excuseCurfew(n.occurrenceId, "Excused", session?.nameOf(n.assigneeId)) },
                                onConfirm = { vm.confirmCurfewMiss(n) },
                                onWasHome = { wasHome = n },
                                waiting = if (asked != null && beforeCurfew) " · asked ${if (mine) askWho else "you"} for ${app.obey.ui.common.formatTime(asked.untilAt)}" else "",
                                note = n.note?.takeIf { mine }?.let { " · $askWho: “$it”" } ?: "",
                                onMoreTime = if (mine && beforeCurfew && n.arrivedAt == null && n.status == OccurrenceStatus.Pending && asked == null) ({ askingMore = n }) else null,
                            )
                        }
                    }
                    if (session != null) scenes?.let { t ->
                        item(key = "scenes") { app.obey.ui.scenes.SceneCards(t, session, busy, onAftercareDone = vm::aftercareDone, onOpen = onOpenScene, onCheck = vm::checkInOnScene) }
                    }
                    if (isDom) items(curfew?.requests.orEmpty(), key = { "ask-${it.id}" }) { r ->
                        CurfewAskCard(
                            r,
                            session?.nameOf(r.requestedBy) ?: "Your partner",
                            onApprove = { vm.approveCurfew(r, null) },
                            onChange = { approvingOther = r },
                            onDecline = { vm.declineCurfew(r) },
                        )
                    }
                    if (isDom && d.noTasks && session?.readOnly != true) item(key = "kits") { KitPrompt(onKits) }
                    // Someone with location tasks whose phone can't notice them arriving.
                    val paused = session?.myMember?.locationPaused == true
                    if (!locationReady && !paused && (d.overdue + d.today + d.later.flatMap { it.second }).any { it.assigneeId == me && it.isPlaced && it.status == OccurrenceStatus.Pending }) {
                        item(key = "location") { app.obey.ui.location.LocationSetupPrompt(onOpenLocation) }
                    }
                    next?.let { o ->
                        item(key = "next") {
                            NextUp(
                                o,
                                by = if (!isDom) session?.partners?.firstOrNull()?.displayName else null,
                                onDone = { if (o.isRitual) running = o else if (o.needsDoneDialog) noting = o else vm.complete(o) },
                                onMoreTime = { rescheduling = o },
                                onOpen = { openRow(o) },
                            )
                        }
                    }
                    if (warm && isDom && session?.readOnly != true && session?.relationship?.ended != true) item(key = "mood-needs") { app.obey.ui.mood.WarmMoodNeedsYou() }
                    if (isDom && inbox.isNotEmpty() && session?.readOnly != true) item(key = "inbox") { NeedsYouCards(inbox, busy) }
                    // Whole-day extension: the user's own open tasks for today, plus today's that already slipped.
                    val mine = myOpenToday(d, me)
                    if (yours.isNotEmpty()) {
                        item(key = "h-yours") { SectionHeader("Yours", action = if (mine.size > 1) ("More time for today" to { dayTasks = mine }) else null) }
                        rows("y-", yours)
                    }
                    if (overdue.isNotEmpty()) {
                        item(key = "h-over") { SectionHeader("Overdue") }
                        rows("o-", overdue)
                    }
                    if (warm) {
                        if (openList.isNotEmpty()) item(key = "h-today") {
                            SectionHeader(
                                if (isDom && !solo && partner != null) "${partner.displayName}, later $tonight" else "Later $tonight",
                                action = if (mine.size > 1 && !splitMine) ("More time for today" to { dayTasks = mine }) else null,
                                trailing = if (todays.isNotEmpty()) "$doneToday of ${todays.size} done" else null,
                            )
                        }
                    } else if (isDom && !solo && partner != null) {
                        item(key = "h-today") { PartnerDayHeader("${partner.displayName}'s ${if (part == "night") "evening" else part}", doneToday, todays.size) }
                    } else {
                        item(key = "h-today") {
                            SectionHeader(if (next != null) "Later $tonight" else "Today", action = if (mine.size > 1) ("More time for today" to { dayTasks = mine }) else null)
                        }
                    }
                    if (warm) {
                        if (openList.isEmpty() && doneList.isEmpty() && yours.isEmpty()) item(key = "e-today") { EmptyBox("Nothing due today.") }
                        rows("t-", openList)
                        if (doneList.isNotEmpty()) item(key = "done-fold") {
                            var open by remember { mutableStateOf(false) }
                            DoneFold(doneList, open, { open = !open }) { o -> row(o)() }
                        }
                    } else if (theirToday.isEmpty()) {
                        item(key = "e-today") {
                            EmptyBox("Nothing else due today")
                        }
                    } else {
                        items(theirToday, key = { "t-" + it.id }) { o -> row(o)() }
                    }
                    if (!isDom && inbox.isNotEmpty() && session?.readOnly != true) item(key = "inbox") { TodayInbox("For you", inbox, busy) }
                    val coming = if (warm) comingUp(d.later, d.dailySeries, d.upcomingPlans) else emptyList()
                    if (warm && coming.isNotEmpty()) {
                        item(key = "h-coming") { SectionHeader("Coming up") }
                        itemsIndexed(coming, key = { _, it -> "c-" + it.key }) { i, it ->
                            androidx.compose.foundation.layout.Box(Modifier.cardSlice(i == 0, i == coming.lastIndex, cardFill, cardLine)) {
                                ComingUpRow(
                                    it,
                                    showDay = i == 0 || coming[i - 1].day != it.day,
                                    dot = it.event?.let { e -> app.obey.ui.plans.planTone(e, session?.relationship).dot },
                                    onOpen = it.task?.let { o -> { onOpenTask(o.seriesId) } },
                                )
                            }
                        }
                    } else if (!warm && d.later.isNotEmpty()) {
                        item(key = "h-later") { SectionHeader("Later") }
                        items(d.later, key = { "l-" + it.first }) { (day, list) ->
                            LaterDay(day, list) { o -> OccurrenceRow(o, if (splitMine && o.assigneeId == me) "yours" else nameFor(o), actionsFor(o), onOpen = { openRow(o) }, streak = d.streaks[o.seriesId]) }
                        }
                    }
                    item(key = "spacer") { androidx.compose.foundation.layout.Spacer(Modifier.padding(48.dp)) }
                }
            }
        }
    }

    // A completion gets a snackbar with Undo, like a swipe in Gmail.
    // Each of these listens for good and marks the event seen before showing it. Keying the effect on the value instead
    // cancelled it the moment the value was cleared, so the snackbar, and its Undo, vanished before anyone saw it.
    LaunchedEffect(vm) { vm.completed.filterNotNull().collectLatest { o ->
        vm.completedShown()
        val sent = o.status == OccurrenceStatus.Submitted
        val result = snackbar.showSnackbar(
            if (o.waitingToSync) "Done offline: ${o.title}. It'll sync when you're back online." else "${if (sent) "Sent for approval" else "Done"}: ${o.title}",
            actionLabel = "Undo",
            duration = SnackbarDuration.Long,
        )
        if (result == SnackbarResult.ActionPerformed) vm.undoComplete(o)
    } }

    // A one-tap move gets Undo, which puts the deadline back and gives the delay back.
    LaunchedEffect(vm) { vm.moved.filterNotNull().collectLatest { (o, r) ->
        vm.movedShown()
        val text = if (r.applied) "${o.title}, moved to ${formatDue(r.occurrence.dueAt)}." else "Asked for more time on ${o.title}."
        if (snackbar.showSnackbar(text, actionLabel = "Undo", duration = SnackbarDuration.Long) == SnackbarResult.ActionPerformed) r.request?.let { vm.undoMove(it.id) }
    } }

    // A Dominant's skip gets Undo too, since a swipe is easy to make by accident.
    LaunchedEffect(vm) { vm.skipped.filterNotNull().collectLatest { o ->
        vm.skippedShown()
        val word = if (o.skipLabel(asks = false) == "Skip") "Skipped" else "Excused"
        if (snackbar.showSnackbar("$word: ${o.title}", actionLabel = "Undo", duration = SnackbarDuration.Long) == SnackbarResult.ActionPerformed) vm.unskip(o)
    } }

    commenting?.let { o -> CommentsSheet(o, onDismiss = { commenting = null }, onChanged = vm::refresh) }
    instead?.let { r ->
        val from = parseInstant(if (r.kind == "cancel") r.fromDueAt else r.toDueAt).local()
        DeadlinePicker(
            initial = if (r.kind == "cancel") from.plusDays(1) else from,
            onPicked = { vm.decideInstead(r, it.iso()); instead = null },
            onDismiss = { instead = null },
        )
    }
    sendingBack?.let { o ->
        SendBackDialog(o, onDismiss = { sendingBack = null }, who = session?.nameOf(o.assigneeId), onConfirm = { comment, dueAt -> vm.review(o, false, comment, dueAt); sendingBack = null })
    }
    rescheduling?.let { o ->
        val mine = (state as? Load.Ready)?.value?.let { myOpenToday(it, session?.userId) }.orEmpty()
        val dueToday = parseInstant(o.dueAt).local().toLocalDate() == LocalDate.now()
        val wholeDay: (() -> Unit)? = if (dueToday && mine.size > 1 && o.assigneeId == session?.userId) ({ dayTasks = mine }) else null
        if (warmPanels) {
            MoreTimePanel(o, session, onDismiss = { rescheduling = null }, onQuickMove = { vm.quickMove(o, it) }, onPickTime = { pickingTime = o }, onWholeDay = wholeDay)
        } else {
            RescheduleSheet(
                o,
                onDismiss = { rescheduling = null },
                onSubmit = { vm.reschedule(o, it) },
                session = session,
                onWholeDay = wholeDay,
            )
        }
    }
    pickingTime?.let { o ->
        RescheduleSheet(o, onDismiss = { pickingTime = null }, onSubmit = { vm.reschedule(o, it) }, session = session)
    }
    panel?.let { o ->
        val me = session?.userId
        val isDomHere = session?.canManage == true
        TaskPanel(
            o,
            OccurrenceActions(
                onComplete = if (o.assigneeId == me && !o.isPlaced && !o.isCounted) ({ if (o.isRitual) running = o else if (o.needsDoneDialog) noting = o else vm.complete(o) }) else null,
                onUndo = if (o.assigneeId == me && !o.isPlaced && !o.isCounted) ({ vm.undoComplete(o) }) else null,
                onEditTask = if (isDomHere) ({ onEditTask(o.seriesId) }) else null,
                onComments = { commenting = o },
                onSkip = if (o.status == OccurrenceStatus.Pending && (o.assigneeId == me || isDomHere)) ({ vm.skip(o) }) else null,
                skipAsks = !isDomHere,
                onExcuse = { vm.excuse(o) },
                onConfirmMiss = { vm.confirmMiss(o) },
            ),
            session,
            onDismiss = { panel = null },
            onQuickMove = { vm.quickMove(o, it) },
            onPickTime = { pickingTime = o },
            onDoneFor = if (isDomHere && o.assigneeId != me && !o.isPlaced && !o.isCounted) ({ vm.complete(o) }) else null,
            onHistory = { onOpenTask(o.seriesId) },
            onPause = if (isDomHere) ({ vm.pauseTask(o.seriesId) }) else null,
            onSteps = if (o.isRitual && o.status == OccurrenceStatus.Pending && o.assigneeId == me) ({ running = o }) else null,
        )
    }

    plan?.let { e ->
        PlanDialog(e, e.firstDay(), onDismiss = { plan = null }, onChanged = vm::refresh)
    }

    dayTasks?.let { tasks ->
        DayRescheduleSheet(
            tasks = tasks,
            onDismiss = { dayTasks = null },
            onSubmit = { ids, hours, reason -> vm.rescheduleDay(ids, hours, reason) },
        )
    }

    changing?.let { o ->
        val entry = o.asHistoryEntry()
        app.obey.ui.tasks.EditHistoryDialog(entry, initial = changingTo, onDismiss = { changing = null; changingTo = null }) { fix -> vm.edit(entry, fix); changing = null; changingTo = null }
    }
    running?.let { o -> RitualSheet(o, onDismiss = { running = null; vm.refresh() }, onNeedsProof = { running = null; noting = it }) }
    counting?.let { o ->
        CountDialog(
            o,
            onDismiss = { counting = null },
            onSave = { n -> vm.count(o, to = n); counting = null },
            partner = askWho,
            onSend = { n -> if (n != o.count) vm.count(o, to = n); counting = null; noting = o.copy(count = n) },
        )
    }
    // "I'm here" needs the phone's location once; the full setup lives on the Location screen.
    val askLocation by vm.askLocation.collectAsStateWithLifecycle()
    val locationPermission = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.RequestMultiplePermissions()) {
        askLocation?.let { o -> vm.checkIn(o, afterAsking = true) }
    }
    if (askLocation != null) {
        app.obey.ui.location.LocationDisclosure(
            partners = session?.partners.orEmpty().joinToString(" and ") { it.displayName }.ifEmpty { null },
            once = true,
            onDismiss = vm::dismissLocationAsk,
        ) { locationPermission.launch(arrayOf(android.Manifest.permission.ACCESS_FINE_LOCATION, android.Manifest.permission.ACCESS_COARSE_LOCATION)) }
    }

    noting?.let { o -> DoneDialog(o, onDismiss = { noting = null }, sendTo = askWho, onDone = { note, mood, entry -> vm.complete(o, note, mood, entry); noting = null }) }
    askingMore?.let { n ->
        MoreTimeSheet(n, askWho, busy, onDismiss = { askingMore = null }) { until, reason -> vm.askCurfew(n, until, reason, askWho) { askingMore = null } }
    }
    approvingOther?.let { r ->
        ApproveOtherTimeSheet(r, session?.nameOf(r.requestedBy) ?: "They", busy, onDismiss = { approvingOther = null }) { until, note -> vm.approveCurfew(r, until, note) { approvingOther = null } }
    }
    changingEnd?.let { c ->
        PlanEndSheet(c, partnerNames, busy, onDismiss = { changingEnd = null }) { endsAt, note -> vm.changePlanEnd(c, endsAt, note) { changingEnd = null } }
    }

    // The "I'm home" app shortcut: once tonight's curfew has loaded, do what its I'm home button does.
    val pending by app.obey.push.PendingNav.target.collectAsStateWithLifecycle()
    LaunchedEffect(pending, curfew) {
        if (pending != app.obey.push.PendingNav.HOME) return@LaunchedEffect
        val located = session?.relationship?.features?.location == true
        val c = curfew
        if (located && c == null) return@LaunchedEffect
        app.obey.push.PendingNav.target.value = null
        val n = c?.night?.takeIf { it.assigneeId == session?.userId }
        when {
            n != null && n.arrivedAt == null && n.canTap -> if (n.reportHome) telling = n else vm.homeForCurfew(n)
            n != null && n.arrivedAt != null && n.reportHome && n.toldAt == null -> telling = n
            else -> vm.nothingToReport(n?.arrivedAt != null)
        }
    }

    // A one-tap decision's snackbar offers "Add a note" for a few seconds.
    var writingNote by remember { mutableStateOf<NoteTarget?>(null) }
    LaunchedEffect(vm) { vm.noteFor.filterNotNull().collectLatest { t ->
        vm.noteForShown()
        if (snackbar.showSnackbar(t.text, actionLabel = "Add a note", duration = SnackbarDuration.Long) == SnackbarResult.ActionPerformed) writingNote = t
    } }
    replying?.let { t -> NoteDialog(t, busy, title = "Reply to ${t.to}", onDismiss = { replying = null }) { body -> vm.addNote(t, body) { replying = null } } }
    wasHome?.let { n ->
        // When they got home, on the night's own evening: a time well after curfew is the night before's small hours.
        val due = app.obey.ui.common.parseInstant(n.dueAt).atZone(java.time.ZoneId.systemDefault())
        val state = androidx.compose.material3.rememberTimePickerState(initialHour = due.hour, initialMinute = due.minute)
        Sheet(
            onDismissRequest = { wasHome = null },
            title = { Text("${session?.nameOf(n.assigneeId) ?: "They"} was home by") },
            text = { androidx.compose.material3.TimePicker(state = state) },
            confirmButton = {
                androidx.compose.material3.TextButton(onClick = {
                    var at = due.with(java.time.LocalTime.of(state.hour, state.minute))
                    if (at.isAfter(due.plusHours(12))) at = at.minusDays(1)
                    if (at.isBefore(due.minusHours(12))) at = at.plusDays(1)
                    vm.curfewWasHome(n, at.toInstant())
                    wasHome = null
                }) { Text("Save") }
            },
            dismissButton = { androidx.compose.material3.TextButton(onClick = { wasHome = null }) { Text("Cancel") } },
        )
    }
    telling?.let { n ->
        TellHomeDialog(askWho, busy, onDismiss = { telling = null }) { note ->
            if (n.arrivedAt != null) vm.tellHome(n, note, askWho) { telling = null } else vm.homeForCurfew(n, note, askWho) { telling = null }
        }
    }
    redeeming?.let { e ->
        RedeemedDialog(e, session?.nameOf(e.userId) ?: "them", busy, onDismiss = { redeeming = null }) { note -> vm.markRedeemed(e, note) { redeeming = null } }
    }
    writingNote?.let { t -> NoteDialog(t, busy, onDismiss = { writingNote = null }) { body -> vm.addNote(t, body) { writingNote = null } } }
}

/** The part of the day a greeting names. */
internal fun dayPart(hour: Int) = when {
    hour < 5 -> "night"
    hour < 12 -> "morning"
    hour < 17 -> "afternoon"
    hour < 22 -> "evening"
    else -> "night"
}

private val WORDS = listOf("no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten")
internal fun countWord(n: Int) = WORDS.getOrNull(n) ?: n.toString()

/** "two tasks", "one task": the noun stays, so the line reads as a sentence. */
internal fun tasksWord(n: Int) = "${countWord(n)} ${if (n == 1) "task" else "tasks"}"

/** Today's greeting: the large serif line, and one line on what's waiting. */
@Composable
private fun Greeting(title: String, summary: String) {
    androidx.compose.foundation.layout.Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp)) {
        Text(title, style = MaterialTheme.typography.displayMedium.copy(fontSize = 46.sp, lineHeight = 50.sp))
        if (summary.isNotEmpty()) Text(summary, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 10.dp))
    }
}

/** "Kitten's evening   2 of 6", with a short bar for each task, done ones in ink. */
@Composable
private fun PartnerDayHeader(title: String, done: Int, total: Int) {
    androidx.compose.foundation.layout.Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 24.dp, bottom = 8.dp)) {
        androidx.compose.foundation.layout.Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
            Text(
                title.uppercase(),
                style = MaterialTheme.typography.labelMedium.copy(letterSpacing = 1.2.sp),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.weight(1f),
            )
            if (total > 0) Text("$done of $total", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (total > 0) {
            val bars = minOf(total, 12)
            val filled = Math.round(done.toFloat() / total * bars)
            androidx.compose.foundation.layout.Row(Modifier.padding(top = 8.dp), horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(6.dp)) {
                repeat(bars) { i ->
                    androidx.compose.foundation.layout.Box(
                        Modifier.weight(1f).height(3.dp).background(if (i < filled) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.outlineVariant),
                    )
                }
            }
        }
    }
}

/** Whole-day extension: the user's own open tasks for today, plus today's that already slipped. Ones with a request waiting aren't offered again. */
private fun myOpenToday(d: TodayData, me: String?): List<Occurrence> {
    val asked = d.requests.flatten().map { it.occurrenceId }.toSet()
    return (d.overdue + d.today).filter {
        it.assigneeId == me && it.status == OccurrenceStatus.Pending && it.id !in asked &&
            parseInstant(it.dueAt).local().toLocalDate() == LocalDate.now()
    }
}
