package app.obey.ui.settings

import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material3.DatePicker
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.api.DynamicDate
import app.obey.api.Member
import app.obey.api.Relationship
import app.obey.api.ReportReason
import app.obey.api.ReschedulePolicy
import app.obey.api.Role
import app.obey.api.SubTasks
import app.obey.data.Session
import app.obey.data.SessionState
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.PageHeader
import app.obey.ui.common.formatClock
import app.obey.ui.common.formatDateTime
import app.obey.ui.kit.Chips
import app.obey.ui.kit.Confirm
import app.obey.ui.kit.Field
import app.obey.ui.kit.Group
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.KitType
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.Panel
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.RowDivider
import app.obey.ui.kit.RowValue
import app.obey.ui.kit.Rows
import app.obey.ui.kit.SelectBox
import app.obey.ui.kit.SwitchRow
import app.obey.ui.kit.SwitchRows
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.onboarding.label
import app.obey.ui.plans.personDot
import app.obey.ui.plans.planPeople
import app.obey.ui.roles.PauseViewModel
import app.obey.ui.roles.RoleSwapViewModel
import app.obey.ui.roles.formatPauseStart
import app.obey.ui.roles.formatSwapEnd
import app.obey.ui.roles.swapPartner
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.time.temporal.TemporalAdjusters

/*
 * Your dynamic, round 3 (boards 105–107, 110, 111), as on the web's screens/DynamicScreen: who's in it, its dates, both
 * moods, then Together and Leaving. An ended dynamic shows what's kept and the way to delete it. How it works (board 106)
 * is a page of fields.
 */

private val WARM_DATE_PRESETS = listOf("Anniversary", "Together since", "Collaring", "First met")
private val medium = DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)

/** "In 5 days", "Tomorrow", "Today": only when the date (or its anniversary) is within two weeks. */
private fun soon(date: String, today: LocalDate): String? {
    val d = runCatching { LocalDate.parse(date) }.getOrNull() ?: return null
    val days = daysUntilNext(d, today)
    return when {
        days > 14 -> null
        days == 0L -> "Today"
        days == 1L -> "Tomorrow"
        else -> "In $days days"
    }
}

@Composable
fun WarmDynamicScreen(onBack: () -> Unit, startInvite: Boolean, startFeatures: Boolean, vm: SettingsViewModel, startPage: String? = null) {
    val sessionState by vm.session.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    val s = (sessionState as? SessionState.Ready)?.session
    val rel = s?.relationship
    var page by rememberSaveable { mutableStateOf(startPage ?: if (startFeatures) "how" else "main") }
    BackHandler(page != "main" && page != startPage) { page = "main" }
    var panel by rememberSaveable { mutableStateOf(if (startInvite) "invite" else null) }
    var editingDate by remember { mutableStateOf<DynamicDate?>(null) }
    val pauses: PauseViewModel = hiltViewModel(key = "warm-pause")
    val swaps: RoleSwapViewModel = hiltViewModel(key = "warm-swap")

    val back: @Composable () -> Unit = { IconButton(onClick = { if (page == "main" || page == startPage) onBack() else page = "main" }) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back") } }
    Scaffold(
        topBar = {
            when {
                rel == null || s == null -> PageHeader("Your dynamic", navigation = back)
                page == "how" -> PageHeader("How it works", navigation = back)
                page == "ai" -> PageHeader("AI access", navigation = back)
                page == "checkins" -> PageHeader("Mood check-ins", navigation = back)
                page == "mood" -> PageHeader("Mood and energy", navigation = back)
                rel.ended -> PageHeader(dynamicTitle(rel, s.userId), sub = "This dynamic has ended.", navigation = back, eyebrow = endedOn(rel))
                else -> PageHeader(dynamicTitle(rel, s.userId), navigation = back, eyebrow = "Your dynamic")
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        if (s == null || rel == null) return@Scaffold
        Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            when (page) {
                "how" -> WarmHowItWorks(s, rel, vm)
                "ai" -> Column(Modifier.widthIn(max = 720.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(top = 8.dp, bottom = 32.dp)) { WarmAiAccess(s, rel) }
                "checkins" -> Column(Modifier.widthIn(max = 720.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(top = 8.dp, bottom = 32.dp)) { app.obey.ui.mood.WarmMoodSettings() }
                "mood" -> Column(Modifier.widthIn(max = 720.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 32.dp)) { app.obey.ui.mood.WarmMoodChart() }
                else -> Column(Modifier.widthIn(max = 720.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 32.dp)) {
                    if (rel.ended) EndedBody(s, rel, onAi = { page = "ai" }, onPanel = { panel = it })
                    else LiveBody(s, rel, onHow = { page = "how" }, onAi = { page = "ai" }, onPage = { page = it }, onDate = { editingDate = it }, onPanel = { panel = it }, vm = vm)
                }
            }
        }
    }

    if (s == null || rel == null) return
    val dismiss = { panel = null }
    val p = panel
    when {
        p == "invite" -> WarmInvitePanel(vm, s.myRole, dismiss)
        p == "pause" -> WarmPausePanel(s, pauses, busy, dismiss)
        p == "swap" -> WarmSwapPanel(s, swaps, dismiss)
        p == "resume" -> Confirm(
            if (rel.pause?.active == true) "Resume the dynamic?" else "Take back your request?",
            if (rel.pause?.active == true) "Resume" else "Take back",
            onConfirm = { pauses.end { }; panel = null },
            onDismiss = dismiss,
        )
        p == "end-swap" -> Confirm(
            if (rel.roleSwap?.active == true) "End the swap now?" else "Take back your request?",
            if (rel.roleSwap?.active == true) "End swap" else "Take back",
            onConfirm = { swaps.end(); panel = null },
            onDismiss = dismiss,
        )
        p == "end" -> Confirm(
            s.partners.singleOrNull()?.let { "End your dynamic with ${it.displayName}?" } ?: if (s.partners.isEmpty()) "Leave this dynamic?" else "End this dynamic?",
            "End it",
            body = "Everything waiting is dismissed. You can both still read it under Past dynamics.",
            danger = true,
            onConfirm = { vm.leave(emptyList(), blockOnly = false); panel = null },
            onDismiss = dismiss,
        )
        p == "delete" -> Confirm(
            "Delete this dynamic?",
            "Delete",
            body = "It goes from your list, with your private notes in it. This can't be undone.",
            danger = true,
            onConfirm = { vm.deleteDynamic(); panel = null },
            onDismiss = dismiss,
        )
        p?.startsWith("block:") == true -> s.partners.firstOrNull { it.userId == p.removePrefix("block:") }?.let { m ->
            Confirm(
                "Block ${m.displayName}?",
                "Block",
                body = "${if (rel.ended) "" else "This ends the dynamic. "}${m.displayName} won't be able to pair with you again. They aren't told you blocked them.",
                danger = true,
                onConfirm = { vm.leave(listOf(m.userId), blockOnly = true); panel = null },
                onDismiss = dismiss,
            )
        }
        p?.startsWith("report:") == true -> s.partners.firstOrNull { it.userId == p.removePrefix("report:") }?.let { m -> WarmReportPanel(m, dismiss) }
    }
    editingDate?.let { d ->
        WarmDatePanel(
            d,
            onDismiss = { editingDate = null },
            onSave = { vm.saveDate(it); editingDate = null },
            onDelete = { vm.saveDate(null, removeId = d.id); editingDate = null },
        )
    }
}

/** "Ended Aug 3" */
internal fun endedOn(rel: Relationship): String =
    rel.endedAt?.let { runCatching { "Ended " + OffsetDateTime.parse(it).atZoneSameInstant(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("MMM d")) }.getOrNull() } ?: "Ended"

@Composable
private fun LiveBody(s: Session, rel: Relationship, onHow: () -> Unit, onAi: () -> Unit, onPage: (String) -> Unit, onDate: (DynamicDate) -> Unit, onPanel: (String) -> Unit, vm: SettingsViewModel) {
    val c = MaterialTheme.colorScheme
    val people = planPeople(rel)
    Column(Modifier.fillMaxWidth().padding(bottom = 24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        AvatarStack(people, vm::loadAvatar, size = 56.dp, ring = c.surface)
        Text(people.joinToString("  ·  ") { "${it.displayName} · ${it.role.label}" }, style = KitType.meta, color = c.outline, textAlign = TextAlign.Center)
    }
    val today = LocalDate.now()
    val dates = rel.dates.sortedBy { d -> runCatching { daysUntilNext(LocalDate.parse(d.date), today) }.getOrDefault(Long.MAX_VALUE) }
    if (s.canManage || dates.isNotEmpty()) {
        Group {
            dates.forEachIndexed { i, d ->
                if (i > 0) RowDivider()
                ListRow(
                    d.label,
                    soon(d.date, today),
                    trailing = { RowValue(runCatching { LocalDate.parse(d.date).format(medium) }.getOrDefault(d.date)) },
                    onClick = if (s.canManage) ({ onDate(d) }) else null,
                )
            }
            if (s.canManage) {
                if (dates.isNotEmpty()) RowDivider()
                ListRow("Add a date", trailing = {}, onClick = { onDate(DynamicDate("", "", "")) })
            }
        }
    }
    WarmBothMoods(rel, s.userId, onSeeAll = { onPage("mood") })
    val swapWith = swapPartner(s)
    val swap = rel.roleSwap
    val inSwap = swap != null && (swap.requestedBy == s.userId || swap.partnerId == s.userId)
    val pause = rel.pause
    Group("Together") {
        ListRow("How it works", onClick = onHow)
        RowDivider()
        app.obey.ui.mood.WarmMoodCheckinsRow(onClick = { onPage("checkins") })
        if (swapWith != null || inSwap) {
            RowDivider()
            ListRow(
                when {
                    swap?.active == true -> "Roles swapped"
                    swap != null -> "Swap asked for"
                    else -> "Swap roles"
                },
                when {
                    swap == null -> null
                    swap.active -> swap.endsAt?.let { "Until ${formatSwapEnd(it)}" } ?: "Until one of you swaps back"
                    swap.requestedBy == s.userId -> "Waiting for ${s.nameOf(swap.partnerId)}"
                    else -> "${s.nameOf(swap.requestedBy)} asked; answer on Today"
                },
                onClick = when {
                    swap == null -> ({ onPanel("swap") })
                    swap.active || swap.requestedBy == s.userId -> ({ onPanel("end-swap") })
                    else -> null
                },
            )
        }
        RowDivider()
        ListRow(
            when {
                pause?.active == true -> "Paused"
                pause != null -> "Pause asked for"
                else -> "Pause the dynamic"
            },
            when {
                pause == null -> null
                pause.active -> listOfNotNull("Since ${formatPauseStart(pause.startedAt ?: pause.createdAt)}", pause.reason?.let { "“$it”" }).joinToString(" · ")
                pause.requestedBy == s.userId -> "Waiting for an answer"
                else -> "${pause.requestedBy?.let(s::nameOf) ?: "Someone"} asked; answer on Today"
            },
            onClick = when {
                pause == null -> ({ onPanel("pause") })
                pause.active || pause.requestedBy == s.userId -> ({ onPanel("resume") })
                else -> null
            },
        )
        if (!s.solo) {
            RowDivider()
            ListRow("AI access", aiAccessState(rel, s.userId), onClick = onAi)
        }
        RowDivider()
        ListRow("Invite someone", onClick = { vm.clearInvite(); onPanel("invite") })
    }
    Group("Leaving") {
        ListRow(if (s.partners.isEmpty()) "Leave" else "End the dynamic", trailing = {}, danger = true, onClick = { onPanel("end") })
        s.partners.forEach { m ->
            RowDivider()
            ListRow("Block ${m.displayName}", trailing = {}, danger = true, onClick = { onPanel("block:${m.userId}") })
        }
        s.partners.forEach { m ->
            RowDivider()
            ListRow("Report ${m.displayName}", trailing = {}, onClick = { onPanel("report:${m.userId}") })
        }
    }
}

@Composable
private fun EndedBody(s: Session, rel: Relationship, onAi: () -> Unit, onPanel: (String) -> Unit) {
    Group {
        ListRow(
            "Delete for me",
            if (s.partners.isNotEmpty()) "It's erased once both of you delete it." else null,
            trailing = {},
            danger = true,
            onClick = { onPanel("delete") },
        )
        s.partners.forEach { m ->
            RowDivider()
            ListRow("Block ${m.displayName}", trailing = {}, danger = true, onClick = { onPanel("block:${m.userId}") })
        }
        s.partners.forEach { m ->
            RowDivider()
            ListRow("Report ${m.displayName}", trailing = {}, onClick = { onPanel("report:${m.userId}") })
        }
        if (rel.members.any { it.userId == s.userId && it.aiAccess }) {
            RowDivider()
            ListRow("AI access", onClick = onAi)
        }
    }
}

/** Everyone's mood over the last month, one line each in their calendar colour, with a key. */
@Composable
private fun WarmBothMoods(rel: Relationship, myId: String, onSeeAll: () -> Unit) {
    val vm: app.obey.ui.common.MoodViewModel = hiltViewModel(key = "moods-both")
    LaunchedEffect(Unit) { vm.load(30) }
    val all by vm.entries.collectAsStateWithLifecycle()
    val list = all.orEmpty()
    if (list.isEmpty()) return
    val people = planPeople(rel).mapIndexed { i, m -> m to i }.filter { (m, _) -> list.any { it.userId == m.userId } }
    val colors = people.map { (_, i) -> personDot(i) }
    val c = MaterialTheme.colorScheme
    Group(if (people.size > 1) "Mood, both of you" else "Mood", action = { TextAction("See all", onClick = onSeeAll) }) {
        val end = System.currentTimeMillis()
        val start = end - 30L * 86_400_000L
        Canvas(Modifier.padding(horizontal = PageGutter).fillMaxWidth().height(90.dp)) {
            val y = { m: Int -> 6.dp.toPx() + ((5 - m) / 4f) * (size.height - 12.dp.toPx()) }
            people.forEachIndexed { k, (m, _) ->
                // One point a day (that day's average), so several check-ins in a day don't draw a cliff.
                val zone = java.time.ZoneId.systemDefault()
                val pts = list.filter { it.userId == m.userId }
                    .groupBy { runCatching { Instant.parse(it.at).atZone(zone).toLocalDate() }.getOrNull() }
                    .filterKeys { it != null }.toSortedMap(compareBy { it })
                    .map { (day, es) ->
                        val t = day!!.atTime(12, 0).atZone(zone).toInstant().toEpochMilli().coerceIn(start, end)
                        val avg = es.map { it.mood }.average().toFloat()
                        Offset(((t - start).toFloat() / (end - start)) * size.width, 6.dp.toPx() + ((5 - avg) / 4f) * (size.height - 12.dp.toPx()))
                    }
                val path = Path()
                if (pts.size == 1) {
                    path.moveTo(0f, pts[0].y); path.lineTo(size.width, pts[0].y)
                } else pts.forEachIndexed { j, p -> if (j == 0) path.moveTo(p.x, p.y) else path.lineTo(p.x, p.y) }
                drawPath(path, colors[k], style = Stroke(width = 2.dp.toPx(), join = StrokeJoin.Round))
            }
        }
        if (people.size > 1) {
            Row(Modifier.padding(horizontal = PageGutter, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                people.forEachIndexed { k, (m, _) ->
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Box(Modifier.size(8.dp).clip(MaterialTheme.shapes.extraSmall).background(colors[k]))
                        Text(if (m.userId == myId) "You" else m.displayName, style = KitType.meta, color = c.outline)
                    }
                }
            }
        }
    }
}

/** Board 107: pausing, or asking to, with an optional reason. */
@Composable
private fun WarmPausePanel(s: Session, vm: PauseViewModel, busy: Boolean, onDismiss: () -> Unit) {
    var reason by rememberSaveable { mutableStateOf("") }
    val direct = s.canManage
    val dirty = app.obey.ui.kit.rememberDirty(reason)
    Panel(
        if (direct) "Pause the dynamic?" else "Ask to pause the dynamic?",
        onDismiss = onDismiss,
        footer = { PrimaryButton(if (direct) "Pause" else "Ask", { vm.start(reason) { onDismiss() } }, busy = busy) }, dirty = dirty,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(20.dp)) {
            Text(
                "Nothing is due and no reminders go out until ${if (s.solo) "you resume" else "one of you resumes"}. Chastity, safe calls and scenes carry on.",
                style = KitType.rowSub,
                color = MaterialTheme.colorScheme.outline,
            )
            Field("Say why (optional)") { TextInput(reason, { reason = it.take(120) }, "Say why (optional)") }
        }
    }
}

/** The coming Sunday at 8 PM. */
private fun defaultEnd(): LocalDateTime = LocalDate.now().with(TemporalAdjusters.next(DayOfWeek.SUNDAY)).atTime(20, 0)

/** Asking to swap: who becomes what, for how long, and whether the submissive's tasks are skipped meanwhile. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun WarmSwapPanel(s: Session, vm: RoleSwapViewModel, onDismiss: () -> Unit) {
    val partner = swapPartner(s) ?: return
    val self = s.myMember ?: return
    val busy by vm.busy.collectAsStateWithLifecycle()
    var timed by remember { mutableStateOf("timed") }
    var at by remember { mutableStateOf(defaultEnd()) }
    var pause by remember { mutableStateOf(true) }
    var picking by remember { mutableStateOf<String?>(null) }
    val endsAt = if (timed == "timed") at.atZone(ZoneId.systemDefault()).toInstant() else null
    val valid = endsAt == null || endsAt.isAfter(Instant.now())
    val sub = if (self.role == Role.Submissive) "your" else "${partner.displayName}'s"
    fun flip(r: Role) = if (r == Role.Dominant) Role.Submissive else Role.Dominant
    // Before the pickers below, which return early: the starting point must be taken once, when the panel opens.
    val dirty = app.obey.ui.kit.rememberDirty(timed, at, pause)

    when (picking) {
        "date" -> {
            val state = rememberDatePickerState(initialSelectedDateMillis = at.toLocalDate().atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
            Panel("Swap back on", onDismiss = { picking = null }, footer = {
                PrimaryButton("Set", {
                    // DatePicker reports midnight UTC of the chosen day.
                    state.selectedDateMillis?.let { at = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().atTime(at.toLocalTime()) }
                    picking = null
                })
            }) { DatePicker(state = state, title = null, headline = null, showModeToggle = false) }
            return
        }
        "time" -> {
            val state = rememberTimePickerState(initialHour = at.hour, initialMinute = at.minute)
            Panel("Swap back at", onDismiss = { picking = null }, footer = {
                PrimaryButton("Set", { at = at.toLocalDate().atTime(LocalTime.of(state.hour, state.minute)); picking = null })
            }) { Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { TimePicker(state = state) } }
            return
        }
    }
    Panel(
        "Swap roles with ${partner.displayName}",
        onDismiss = onDismiss,
        footer = { PrimaryButton("Ask ${partner.displayName}", { vm.ask(endsAt, pause, onDismiss) }, enabled = valid, busy = busy) }, dirty = dirty,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(20.dp)) {
            Rows(inset = false) {
                listOf(self, partner).forEach { m ->
                    ListRow(if (m.userId == s.userId) "You" else m.displayName, "${m.role.label} → ${flip(m.role).label}")
                }
            }
            Chips(timed, listOf("timed" to "Until a set time", "open" to "Until we swap back")) { timed = it }
            if (timed == "timed") {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(Modifier.weight(1f)) { Field("Swap back on") { SelectBox(at.format(DateTimeFormatter.ofPattern("EEE, MMM d")), { picking = "date" }, "Swap back on") } }
                    Box(Modifier.weight(1f)) { Field("At") { SelectBox(formatClock(at.toLocalTime().toString().take(5)), { picking = "time" }, "At") } }
                }
            }
            SwitchRows { SwitchRow("Skip $sub tasks meanwhile", pause, { pause = it }) }
            Text("${partner.displayName} has to accept first.", style = KitType.rowSub, color = MaterialTheme.colorScheme.outline)
        }
    }
}

/** Board 004: who they'll join as, then a fresh link for that choice to share or copy. */
@Composable
internal fun WarmInvitePanel(vm: SettingsViewModel, myRole: Role?, onDismiss: () -> Unit, title: String = "Invite someone", onMade: () -> Unit = {}) {
    val invite by vm.invite.collectAsStateWithLifecycle()
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    val suggested = if (myRole == Role.Submissive) Role.Dominant else Role.Submissive
    var role by rememberSaveable { mutableStateOf(inviteDefault(myRole)?.name ?: "any") }
    // A fresh link for each choice, so what's shown always matches it.
    LaunchedEffect(role) {
        vm.clearInvite()
        vm.createInvite(if (role == "any") null else Role.valueOf(role))
    }
    val inv = invite
    LaunchedEffect(inv) { if (inv != null) onMade() }
    val copy = {
        inv?.let {
            clipboard.setText(AnnotatedString(it.link))
            android.widget.Toast.makeText(context, "Link copied", android.widget.Toast.LENGTH_SHORT).show()
        }
    }
    val c = MaterialTheme.colorScheme
    Panel(
        title,
        onDismiss = onDismiss,
        footer = {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) {
                    PrimaryButton("Share link", {
                        inv?.let {
                            val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, it.link)
                            context.startActivity(Intent.createChooser(send, "Join me on Fealty"))
                        }
                    }, enabled = inv != null)
                }
                GhostButton("Copy", { copy() }, enabled = inv != null)
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Field("They'll join as") {
                Chips(
                    role,
                    listOfNotNull(suggested.name to suggested.label, (Role.Switch.name to Role.Switch.label).takeIf { myRole != Role.Switch }, "any" to "Let them choose"),
                ) { role = it }
            }
            Row(
                Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, MaterialTheme.shapes.large).padding(start = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(inv?.link?.removePrefix("https://")?.removePrefix("http://") ?: "Making a link…", Modifier.weight(1f), style = KitType.row, maxLines = 1)
                IconButton(onClick = { copy() }, enabled = inv != null) { Icon(Icons.Outlined.ContentCopy, "Copy the link") }
            }
            if (inv != null) Text(
                "Code ${inv.code} · expires ${formatDateTime(inv.expiresAt)}",
                Modifier.fillMaxWidth(),
                style = KitType.rowSub,
                color = c.outline,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/** Adding or changing one of the dynamic's dates. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun WarmDatePanel(value: DynamicDate, onDismiss: () -> Unit, onSave: (DynamicDate) -> Unit, onDelete: () -> Unit) {
    var kind by remember { mutableStateOf(if (value.label.isEmpty()) "Anniversary" else if (value.label in WARM_DATE_PRESETS) value.label else "Other") }
    var other by remember { mutableStateOf(if (value.label in WARM_DATE_PRESETS) "" else value.label) }
    val initial = runCatching { LocalDate.parse(value.date) }.getOrNull()
    val state = rememberDatePickerState(initialSelectedDateMillis = initial?.atStartOfDay(ZoneOffset.UTC)?.toInstant()?.toEpochMilli())
    val label = if (kind == "Other") other.trim() else kind
    val date = state.selectedDateMillis?.let { Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate() }
    val dirty = app.obey.ui.kit.rememberDirty(kind, other, state.selectedDateMillis)
    Panel(
        if (value.id.isEmpty()) "Add a date" else value.label,
        onDismiss = onDismiss,
        footer = {
            PrimaryButton("Save", { onSave(DynamicDate(value.id, label, date.toString())) }, enabled = label.isNotEmpty() && date != null)
            if (value.id.isNotEmpty()) Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { TextAction("Remove date", onDelete, danger = true) }
        }, dirty = dirty,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Chips(kind, (WARM_DATE_PRESETS + "Other").map { it to it }) { kind = it }
            if (kind == "Other") Field("Name") { TextInput(other, { other = it.take(40) }, "Name") }
            DatePicker(state = state, title = null, headline = null, showModeToggle = false)
        }
    }
}

/** Reporting someone to the Fealty team. */
@Composable
private fun WarmReportPanel(person: Member, onDismiss: () -> Unit, vm: app.obey.ui.proof.ProofViewModel = hiltViewModel(key = "proof-report")) {
    var reason by remember { mutableStateOf(ReportReason.Other) }
    var details by remember { mutableStateOf("") }
    val busy by vm.busy.collectAsStateWithLifecycle()
    val dirty = app.obey.ui.kit.rememberDirty(reason, details)
    Panel(
        "Report ${person.displayName}",
        onDismiss = onDismiss,
        footer = { PrimaryButton("Report", { vm.report(person.userId, null, reason, details.trim()); onDismiss() }, busy = busy) }, dirty = dirty,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text("Reports go to the Fealty team, not to ${person.displayName}.", style = KitType.rowSub, color = MaterialTheme.colorScheme.outline)
            Rows(inset = false) {
                listOf(ReportReason.NonConsensual, ReportReason.Minor, ReportReason.Illegal, ReportReason.Other).forEach { r ->
                    ListRow(
                        r.label,
                        trailing = { if (reason == r) Icon(Icons.Outlined.Check, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary) },
                        onClick = { reason = r },
                    )
                }
            }
            Field("Anything else (optional)") { TextInput(details, { details = it.take(1000) }, "Anything else (optional)", lines = 2) }
        }
    }
}

/** Board 106: how the app works for this dynamic. A Dominant changes it; everyone else reads it. */
@Composable
private fun WarmHowItWorks(s: Session, rel: Relationship, vm: SettingsViewModel) {
    val manage = s.canManage && !rel.ended
    val sub = rel.members.firstOrNull { it.role == Role.Submissive }
    val subName = sub?.displayName ?: "The submissive"
    val asker = if (sub != null && sub.userId != s.userId) sub.displayName else "They"
    val policies = listOf(
        ReschedulePolicy.DominantOnly to "Only a Dominant",
        ReschedulePolicy.Request to if (manage) "$asker asks, you decide" else "You ask, a Dominant decides",
        ReschedulePolicy.Allowance to "A few free moves a week",
    )
    val adding = listOf(
        SubTasks.Off to "Only a Dominant",
        SubTasks.Ask to if (manage) "$asker suggests, you approve" else "Suggest, a Dominant approves",
        SubTasks.On to if (manage) "$asker adds their own" else "Add your own",
    )
    val proof = listOf<Int?>(null, 1, 7, 30)
    fun proofLabel(d: Int?) = when (d) {
        null -> "Until you delete them"
        1 -> "A day after review"
        else -> "$d days after review"
    }
    var picking by remember { mutableStateOf<String?>(null) }
    var name by remember(rel.name) { mutableStateOf(rel.name.orEmpty()) }
    var allowance by remember(rel.weeklyDelayAllowance) { mutableStateOf(rel.weeklyDelayAllowance.toString()) }

    Column(Modifier.widthIn(max = 720.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 32.dp)) {
        if (!manage) {
            Group {
                rel.name?.let {
                    ListRow("Name", trailing = { RowValue(it) })
                    RowDivider()
                }
                ListRow("Who moves deadlines", trailing = { RowValue(policies.first { it.first == rel.reschedulePolicy }.second) })
                if (rel.reschedulePolicy == ReschedulePolicy.Allowance) {
                    RowDivider()
                    ListRow("Free moves a week", trailing = { RowValue(rel.weeklyDelayAllowance.toString()) })
                }
                RowDivider()
                ListRow("$subName adds tasks", trailing = { RowValue(adding.first { it.first == rel.subTasks }.second) })
                RowDivider()
                ListRow("Reminder for tasks with no time", trailing = { RowValue(formatClock(rel.anytimeReminder)) })
                RowDivider()
                ListRow("$subName can write notes", trailing = { RowValue(if (rel.subNotes) "Yes" else "No") })
            }
            // Anyone in it may set how long proof photos stay.
            if (!rel.ended) Box(Modifier.padding(horizontal = PageGutter)) {
                Field("Keep proof photos", "A reported photo stays until it's reviewed.") { SelectBox(proofLabel(rel.proofDays), { picking = "proof" }, "Keep proof photos") }
            }
        } else {
            Column(Modifier.padding(horizontal = PageGutter), verticalArrangement = Arrangement.spacedBy(20.dp)) {
                Field("Name") {
                    TextInput(name, { name = it.take(80) }, "Name", placeholder = s.partners.joinToString(", ") { it.displayName }.ifEmpty { null })
                }
                if (name.trim() != rel.name.orEmpty()) TextAction("Save name", { vm.renameRelationship(name) })
                Field("Who moves deadlines") { SelectBox(policies.first { it.first == rel.reschedulePolicy }.second, { picking = "policy" }, "Who moves deadlines") }
                if (rel.reschedulePolicy == ReschedulePolicy.Allowance) {
                    Field("Free moves a week") { TextInput(allowance, { allowance = it.filter(Char::isDigit).take(2) }, "Free moves a week", number = true) }
                    val n = allowance.toIntOrNull()?.coerceIn(0, 50)
                    if (n != null && n != rel.weeklyDelayAllowance) TextAction("Save", { vm.updatePolicy(allowance = n) })
                }
                Field("$subName adds tasks") { SelectBox(adding.first { it.first == rel.subTasks }.second, { picking = "adding" }, "$subName adds tasks") }
                Field("Reminder for tasks with no time") { SelectBox(formatClock(rel.anytimeReminder), { picking = "anytime" }, "Reminder for tasks with no time") }
                Field("Keep proof photos", "A reported photo stays until it's reviewed.") { SelectBox(proofLabel(rel.proofDays), { picking = "proof" }, "Keep proof photos") }
                SwitchRows { SwitchRow("$subName can write notes", rel.subNotes, vm::setSubNotes) }
            }
        }
    }

    @Composable
    fun <T> pick(title: String, options: List<Pair<T, String>>, current: T, onPick: (T) -> Unit) {
        Panel(title, onDismiss = { picking = null }) {
            Rows(inset = false) {
                options.forEach { (v, l) ->
                    ListRow(l, trailing = { if (v == current) Icon(Icons.Outlined.Check, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary) }, onClick = { onPick(v); picking = null })
                }
            }
        }
    }
    when (picking) {
        "policy" -> pick("Who moves deadlines", policies, rel.reschedulePolicy) { vm.updatePolicy(policy = it) }
        "adding" -> pick("$subName adds tasks", adding, rel.subTasks) { vm.setSubTasks(it) }
        "anytime" -> pick("Reminder for tasks with no time", anytimeTimes(rel.anytimeReminder).map { it to formatClock(it) }, rel.anytimeReminder) { vm.setAnytimeReminder(it) }
        "proof" -> pick("Keep proof photos", proof.map { it to proofLabel(it) }, rel.proofDays) { vm.setProofDays(it) }
    }
}
