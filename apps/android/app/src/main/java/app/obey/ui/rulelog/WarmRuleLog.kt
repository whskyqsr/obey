package app.obey.ui.rulelog

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.Error
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Gavel
import androidx.compose.material.icons.outlined.IndeterminateCheckBox
import androidx.compose.material3.DatePicker
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.api.Consequence
import app.obey.api.OccurrenceStatus
import app.obey.api.RuleLogConsequence
import app.obey.api.RuleLogEntry
import app.obey.api.RuleLogInput
import app.obey.data.Session
import app.obey.ui.common.DatePickerSheet
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.Load
import app.obey.ui.common.LoadingBox
import app.obey.ui.common.LocalFeatures
import app.obey.ui.common.PageHeader
import app.obey.ui.kit.Chips
import app.obey.ui.kit.Confirm
import app.obey.ui.kit.EmptyState
import app.obey.ui.kit.Field
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.KitType
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.Panel
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.RowButton
import app.obey.ui.kit.RowDivider
import app.obey.ui.kit.Rows
import app.obey.ui.kit.SelectBox
import app.obey.ui.kit.SwitchRow
import app.obey.ui.kit.SwitchRows
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.kit.rowSlice
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

private val dayLabel = DateTimeFormatter.ofPattern("EEE, MMM d")
private fun day(iso: String) = runCatching { LocalDate.parse(iso).format(dayLabel) }.getOrDefault(iso)

private enum class Tone { Owed, Done, None }
private data class Outcome(val text: String?, val tone: Tone)

/**
 * Round 3 Broken rules (boards 075, 076): one list of what was broken, when and what came of it, with a filter. A
 * Dominant logs one with a consequence in the same step; anyone owns up to their own. Both forms are Panels.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun WarmRuleLog(vm: RuleLogViewModel, snackbar: SnackbarHostState, onBack: () -> Unit, onOpenTask: (String) -> Unit) {
    val state by vm.state.collectAsStateWithLifecycle()
    val outcomes by vm.outcomes.collectAsStateWithLifecycle()
    val session = vm.session
    val me = session?.userId
    val readOnly = session?.readOnly == true
    val isDom = session?.canManage == true
    val features = LocalFeatures.current
    var adding by remember { mutableStateOf(false) }
    var open by remember { mutableStateOf<RuleLogEntry?>(null) }
    var filter by remember { mutableStateOf("all") }
    fun name(id: String) = if (id == me) "You" else session?.nameOf(id) ?: "Someone"
    fun outcome(e: RuleLogEntry): Outcome {
        val owned = if (e.loggedBy == e.subjectId) "owned up" else null
        val taskId = e.consequenceTaskId ?: return Outcome(owned, Tone.None)
        val o = outcomes[taskId] ?: return Outcome("consequence given", Tone.Owed)
        val title = o.title.lowercase()
        return when (o.status) {
            OccurrenceStatus.Completed -> Outcome(title, Tone.Done)
            OccurrenceStatus.Submitted -> Outcome("$title · ${if (isDom) "needs your approval" else "sent for approval"}", Tone.Owed)
            OccurrenceStatus.Missed -> Outcome("$title · not done", Tone.Owed)
            OccurrenceStatus.Excused -> Outcome("$title · excused", Tone.None)
            OccurrenceStatus.Cancelled -> Outcome("$title · skipped", Tone.None)
            OccurrenceStatus.Pending -> Outcome(title, Tone.Owed)
        }
    }

    Scaffold(
        topBar = {
            val month = LocalDate.now().toString().take(7)
            val count = (state as? Load.Ready)?.value?.let { l -> if (l.isEmpty()) null else l.count { it.occurredOn.startsWith(month) } }
            PageHeader(
                "Broken rules",
                sub = count?.let { "$it this month" },
                navigation = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back") } },
            ) {
                if (!readOnly) IconButton(onClick = { adding = true }) { Icon(Icons.Outlined.Add, if (isDom) "Log a broken rule" else "Own up to one") }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (val s = state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(s.message, vm::refresh, Modifier.padding(padding))
            is Load.Ready -> {
                val people = s.value.map { it.subjectId }.distinct()
                val options = listOf("all" to "All") +
                    (if (features.rules && features.protocols) listOf("rules" to "Rules", "protocols" to "Protocols") else emptyList()) +
                    (if (people.size > 1) people.map { it to name(it) } else emptyList())
                val shown = s.value.filter {
                    when (filter) {
                        "all" -> true
                        "rules" -> it.protocolId == null
                        "protocols" -> it.protocolId != null
                        else -> it.subjectId == filter
                    }
                }
                LazyColumn(Modifier.padding(padding).fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
                    if (s.value.isEmpty()) item(key = "empty") {
                        EmptyState(Icons.Outlined.Gavel, "Nothing logged", action = if (!readOnly) ({ RowButton(if (isDom) "Log one" else "Own up to one", { adding = true }) }) else null)
                    }
                    if (options.size > 1 && s.value.isNotEmpty()) item(key = "filter") {
                        Box(Modifier.padding(horizontal = PageGutter).padding(bottom = 16.dp)) { Chips(filter, options) { filter = it } }
                    }
                    if (s.value.isNotEmpty() && shown.isEmpty()) item(key = "none") {
                        Text("Nothing logged here", style = KitType.rowSub, color = MaterialTheme.colorScheme.outline, modifier = Modifier.padding(horizontal = PageGutter + 4.dp))
                    }
                    itemsIndexed(shown, key = { _, e -> e.id }) { i, e ->
                        val o = outcome(e)
                        val who = if (people.size > 1) name(e.subjectId) else null
                        Box(Modifier.rowSlice(i == 0, i == shown.lastIndex)) {
                            ListRow(
                                e.title,
                                sub = listOfNotNull(who, day(e.occurredOn), o.text).joinToString(" · "),
                                lead = { OutcomeIcon(o.tone) },
                                onClick = { open = e },
                            )
                        }
                    }
                }
            }
        }
    }

    open?.let { e ->
        EntryPanel(e, outcome(e).text, me, isDom, readOnly, ::name, onDismiss = { open = null }, onOpenTask = onOpenTask, onRemove = { vm.delete(e); open = null })
    }
    if (adding && session != null) LogPanel(vm, session, onDismiss = { adding = false })
}

/** Owed or not done: red; done: a filled check; nothing came of it: a grey dash (board 075). */
@Composable
private fun OutcomeIcon(tone: Tone) {
    val c = MaterialTheme.colorScheme
    when (tone) {
        Tone.Owed -> Icon(Icons.Filled.Error, null, Modifier.size(22.dp), tint = c.error)
        Tone.Done -> Icon(Icons.Filled.CheckBox, null, Modifier.size(22.dp), tint = c.primary)
        Tone.None -> Icon(Icons.Outlined.IndeterminateCheckBox, null, Modifier.size(22.dp), tint = c.outline)
    }
}

@Composable
private fun EntryPanel(
    e: RuleLogEntry,
    outcome: String?,
    me: String?,
    isDom: Boolean,
    readOnly: Boolean,
    name: (String) -> String,
    onDismiss: () -> Unit,
    onOpenTask: (String) -> Unit,
    onRemove: () -> Unit,
) {
    val canRemove = !readOnly && (e.loggedBy == me || isDom)
    var confirm by remember { mutableStateOf(false) }
    val by = if (e.loggedBy == e.subjectId) "Owned up" else "Logged by ${if (e.loggedBy == me) "you" else name(e.loggedBy)}"
    Panel(
        e.title,
        onDismiss,
        footer = {
            e.consequenceTaskId?.let { id -> GhostButton("See the consequence", { onDismiss(); onOpenTask(id) }) }
            if (canRemove) TextAction("Remove from the log", { confirm = true }, danger = true)
        },
    ) {
        Rows(inset = false) {
            ListRow(name(e.subjectId), sub = "${day(e.occurredOn)} · $by")
            RowDivider()
            ListRow(if (e.consequenceTaskId != null) "Consequence" else "No consequence", sub = if (e.consequenceTaskId != null) outcome else null)
        }
        if (e.note.isNotBlank()) Text(e.note, style = KitType.row, color = MaterialTheme.colorScheme.onSurface)
    }
    if (confirm) Confirm("Take \u201C${e.title}\u201D off the log?", "Remove", onConfirm = { confirm = false; onRemove() }, onDismiss = { confirm = false }, danger = true)
}

private data class Choice(val label: String, val ruleId: String? = null, val protocolId: String? = null)

/** Log a broken rule (board 076): what, who, when, what happened, and for a Dominant a consequence with its due date. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LogPanel(vm: RuleLogViewModel, session: Session, onDismiss: () -> Unit) {
    val features = LocalFeatures.current
    val isDom = session.canManage
    val me = session.userId
    LifecycleResumeEffect(Unit) {
        vm.loadChoices(features.rules, features.protocols, isDom && features.consequences)
        onPauseOrDispose { }
    }
    val choices by vm.choices.collectAsStateWithLifecycle()
    val members = session.relationship?.members.orEmpty()
    var subject by remember { mutableStateOf(if (isDom) (session.partners.firstOrNull { it.role == app.obey.api.Role.Submissive } ?: session.partners.firstOrNull())?.userId ?: me else me) }
    var what by remember { mutableStateOf<Choice?>(null) }
    var on by remember { mutableStateOf(LocalDate.now()) }
    var note by remember { mutableStateOf("") }
    var consequence by remember { mutableStateOf<Consequence?>(null) }
    var due by remember { mutableStateOf(LocalDate.now().plusDays(1)) }
    var dueTime by remember { mutableStateOf(LocalTime.of(20, 0)) }
    var approval by remember { mutableStateOf(false) }
    var picking by remember { mutableStateOf<String?>(null) }
    val options = choices.rules.mapIndexed { i, r -> Choice("${i + 1}. ${r.title}", ruleId = r.id) } + choices.protocols.map { Choice(it.title, protocolId = it.id) }
    val whatLabel = if (features.rules && features.protocols) "Rule or protocol" else if (features.protocols) "Protocol" else "Rule"

    val dirty = app.obey.ui.kit.rememberDirty(subject, what, on, note, consequence, due, dueTime, approval)
    Panel(
        if (isDom) "Log a broken rule" else "Own up to one",
        onDismiss,
        footer = {
            PrimaryButton("Log it", {
                val w = what ?: return@PrimaryButton
                vm.add(
                    RuleLogInput(
                        subjectId = subject,
                        ruleId = w.ruleId,
                        protocolId = w.protocolId,
                        note = note.trim(),
                        occurredOn = on.toString(),
                        consequence = consequence?.let { RuleLogConsequence(it.id, due.toString(), dueTime.format(DateTimeFormatter.ofPattern("HH:mm")), ZoneId.systemDefault().id, approval) },
                    ),
                )
                onDismiss()
            }, enabled = what != null)
        }, dirty = dirty,
    ) {
        Field(whatLabel) { SelectBox(what?.label.orEmpty(), { picking = "what" }, whatLabel, placeholder = "Pick one") }
        if (isDom && members.size > 1) {
            Field("Who") {
                Chips(subject, members.map { it.userId to if (it.userId == me) "Me" else it.displayName }) { subject = it }
            }
        }
        Field("When") { SelectBox(on.format(dayLabel), { picking = "on" }, "When") }
        Field("What happened") { TextInput(note, { note = it.take(2000) }, "What happened", lines = 2, placeholder = "Optional") }
        if (isDom && features.consequences && subject != me) {
            Field("Consequence") { SelectBox(consequence?.title ?: "None", { picking = "consequence" }, "Consequence") }
            if (consequence != null) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f)) { Field("Due") { SelectBox(due.format(DateTimeFormatter.ofPattern("MMM d")), { picking = "due" }, "Due") } }
                    Column(Modifier.weight(1f)) { Field("By") { SelectBox(dueTime.format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)), { picking = "time" }, "By") } }
                }
                SwitchRows { SwitchRow("Needs your approval", approval, { approval = it }) }
            }
        }
    }

    when (picking) {
        "what" -> Panel(whatLabel, { picking = null }) {
            Rows(inset = false) {
                options.forEachIndexed { i, o ->
                    if (i > 0) RowDivider()
                    ListRow(o.label, onClick = { what = o; picking = null }, trailing = { if (what == o) Icon(Icons.Outlined.Check, null, tint = MaterialTheme.colorScheme.primary) })
                }
            }
        }
        "consequence" -> Panel("Consequence", { picking = null }) {
            Rows(inset = false) {
                ListRow("None", onClick = { consequence = null; picking = null }, trailing = { if (consequence == null) Icon(Icons.Outlined.Check, null, tint = MaterialTheme.colorScheme.primary) })
                choices.consequences.forEach { c ->
                    RowDivider()
                    ListRow(c.title, onClick = { consequence = c; picking = null }, trailing = { if (consequence?.id == c.id) Icon(Icons.Outlined.Check, null, tint = MaterialTheme.colorScheme.primary) })
                }
            }
        }
        "on", "due" -> {
            val initial = if (picking == "on") on else due
            val state = rememberDatePickerState(initialSelectedDateMillis = initial.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
            DatePickerSheet(
                onDismissRequest = { picking = null },
                confirmButton = {
                    TextButton(onClick = {
                        state.selectedDateMillis?.let { Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate() }?.let { d ->
                            if (picking == "on") on = minOf(d, LocalDate.now()) else due = maxOf(d, LocalDate.now())
                        }
                        picking = null
                    }) { Text("OK") }
                },
                dismissButton = { TextButton(onClick = { picking = null }) { Text("Cancel") } },
            ) { DatePicker(state) }
        }
        "time" -> {
            val state = rememberTimePickerState(initialHour = dueTime.hour, initialMinute = dueTime.minute)
            Panel("By", { picking = null }, footer = { PrimaryButton("Set", { dueTime = LocalTime.of(state.hour, state.minute); picking = null }) }) {
                TimePicker(state = state)
            }
        }
    }
}
