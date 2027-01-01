package app.obey.ui.scenes

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.obey.api.AFTERCARE
import app.obey.api.AftercarePlan
import app.obey.api.AftercarePlanInput
import app.obey.api.Role
import app.obey.api.Scene
import app.obey.api.SceneInput
import app.obey.api.SceneSide
import app.obey.api.SceneSideInput
import app.obey.data.Session
import app.obey.ui.comments.SceneCommentsSection
import app.obey.ui.common.DatePickerSheet
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.Load
import app.obey.ui.common.LoadingBox
import app.obey.ui.common.MOOD_LABELS
import app.obey.ui.common.formatDateTime
import app.obey.ui.common.local
import app.obey.ui.common.moodLabel
import app.obey.ui.common.parseInstant
import app.obey.ui.kit.Chips
import app.obey.ui.kit.Confirm
import app.obey.ui.kit.EmptyState
import app.obey.ui.kit.Field
import app.obey.ui.kit.GroupTitle
import app.obey.ui.kit.KitType
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.Panel
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.RowButton
import app.obey.ui.kit.RowDivider
import app.obey.ui.kit.Rows
import app.obey.ui.kit.SelectBox
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.kit.ToggleChip
import app.obey.ui.kit.rowSlice
import app.obey.ui.kit.warn
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

private val dayFmt = DateTimeFormatter.ofPattern("EEE, MMM d")
private val timeFmt = DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)

/** "Mon, Dec 28", with the year when it isn't this one. */
private fun sceneDay(s: Scene): String {
    val d = parseInstant(s.occurredAt).local().toLocalDate()
    return d.format(DateTimeFormatter.ofPattern(if (d.year == LocalDate.now().year) "EEE, MMM d" else "MMM d, yyyy"))
}

private fun planLine(p: AftercarePlan): String = (listOf(p.needs.joinToString(", ")) + p.note).filter { it.isNotBlank() }.joinToString(", ").lowercase().replaceFirstChar { it.uppercase() }

/**
 * Round 3 Scenes (board 090): the aftercare plans in a card, then each logged scene with "Both wrote · check-in good" or
 * a gold clock for "Your side waiting". Logging one opens a Panel.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun WarmScenes(
    state: Load<List<Scene>>,
    plans: List<AftercarePlan>,
    session: Session,
    busy: Boolean,
    snackbar: SnackbarHostState,
    onOpen: (String) -> Unit,
    onAftercare: () -> Unit,
    onRetry: () -> Unit,
    onLog: (SceneInput) -> Unit,
    onSavePlan: (AftercarePlanInput, () -> Unit) -> Unit,
    logging: Boolean,
    setLogging: (Boolean) -> Unit,
) {
    var editingPlan by remember { mutableStateOf<AftercarePlan?>(null) }
    val me = session.userId
    val mine = plans.firstOrNull { it.userId == me }
    val others = plans.filter { it.userId != me && (it.needs.isNotEmpty() || it.note.isNotBlank()) }
    val members = session.relationship?.members.orEmpty()

    fun rowSub(s: Scene): String {
        val all = members.isNotEmpty() && members.all { it.userId in s.shared }
        val myCheck = s.checks.firstOrNull { it.userId == me }
        return listOfNotNull(
            if (s.title.isNotBlank()) sceneDay(s) else null,
            if (s.safeword != "none") "${s.safeword.replaceFirstChar { it.uppercase() }} called" else null,
            if (all) (if (members.size > 1) "Both wrote" else "Written") else if (me in s.shared) "Waiting on theirs" else "Your side waiting",
            myCheck?.let { "check-in ${moodLabel(it.mood).lowercase()}" },
        ).joinToString(" · ")
    }

    Scaffold(
        topBar = { app.obey.ui.common.PageHeader("Scenes") },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
            if (mine != null) item(key = "plans") {
                Box(Modifier.padding(bottom = 24.dp)) {
                    Rows {
                        ListRow("Your aftercare plan", sub = planLine(mine).ifEmpty { "Not written yet" }, onClick = if (session.readOnly) null else ({ editingPlan = mine }))
                        if (others.isNotEmpty()) {
                            RowDivider()
                            ListRow(others.joinToString(" and ") { session.nameOf(it.userId) }, sub = others.joinToString(" · ") { planLine(it) }, onClick = onAftercare)
                        }
                    }
                }
            }
            item(key = "h") { GroupTitle("Logged") }
            when (state) {
                Load.Loading -> item(key = "load") { LoadingBox() }
                is Load.Failed -> item(key = "err") { ErrorBox(state.message, onRetry) }
                is Load.Ready -> {
                    if (state.value.isEmpty()) item(key = "empty") {
                        EmptyState(Icons.Outlined.FavoriteBorder, "No scenes yet", action = if (!session.readOnly) ({ RowButton("Log one", { setLogging(true) }) }) else null)
                    }
                    itemsIndexed(state.value, key = { _, s -> s.id }) { i, s ->
                        Box(Modifier.rowSlice(i == 0, i == state.value.lastIndex)) {
                            ListRow(
                                s.title.ifBlank { sceneDay(s) },
                                sub = rowSub(s),
                                lead = if (me !in s.shared) ({ Icon(Icons.Outlined.Schedule, null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.warn) }) else null,
                                onClick = { onOpen(s.id) },
                            )
                        }
                    }
                    if (state.value.isNotEmpty() && !session.readOnly) item(key = "log") {
                        Box(Modifier.padding(horizontal = PageGutter).padding(top = 12.dp)) { TextAction("Log a scene", { setLogging(true) }) }
                    }
                }
            }
        }
    }

    if (logging) WarmScenePanel(null, busy, { setLogging(false) }, onLog)
    editingPlan?.let { p -> WarmPlanPanel(p, busy, { editingPlan = null }) { onSavePlan(it) { editingPlan = null } } }
}

/** Aftercare to pick from: the usual ones plus anything already chosen, and a box for anything else. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WarmAftercarePicker(value: List<String>, onChange: (List<String>) -> Unit) {
    var text by remember { mutableStateOf("") }
    val options = AFTERCARE + value.filter { v -> AFTERCARE.none { it.equals(v, ignoreCase = true) } }
    fun on(a: String) = value.any { it.equals(a, ignoreCase = true) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            options.forEach { a -> ToggleChip(cap(a), on(a), { onChange(if (on(a)) value.filterNot { it.equals(a, ignoreCase = true) } else value + a) }) }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.weight(1f)) { TextInput(text, { text = it.take(60) }, "Something else", placeholder = "Something else") }
            if (text.isNotBlank()) RowButton("Add", {
                val t = text.trim()
                if (t.isNotEmpty() && !on(t) && value.size < 20) onChange(value + t)
                text = ""
            })
        }
    }
}

/** Logging a scene, or changing one (board 091). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun WarmScenePanel(scene: Scene?, busy: Boolean, onDismiss: () -> Unit, onSave: (SceneInput) -> Unit) {
    var title by remember { mutableStateOf(scene?.title ?: "") }
    var at by remember { mutableStateOf(scene?.let { parseInstant(it.occurredAt).local().toLocalDateTime() } ?: LocalDateTime.now().withSecond(0).withNano(0)) }
    var what by remember { mutableStateOf(scene?.what ?: "") }
    var safeword by remember { mutableStateOf(scene?.safeword ?: "none") }
    var aftercare by remember { mutableStateOf(scene?.aftercare ?: emptyList()) }
    var picking by remember { mutableStateOf<String?>(null) }
    val dirty = app.obey.ui.kit.rememberDirty(title, at, what, safeword, aftercare)
    Panel(
        if (scene == null) "Log a scene" else "Edit scene",
        onDismiss,
        footer = {
            PrimaryButton(if (scene == null) "Log it" else "Save", {
                onSave(
                    SceneInput(
                        title = title.trim(),
                        occurredAt = at.atZone(ZoneId.systemDefault()).toInstant().toString(),
                        timezone = scene?.timezone ?: ZoneId.systemDefault().id,
                        what = what.trim(),
                        safeword = safeword,
                        aftercare = aftercare,
                    ),
                )
            }, enabled = !busy)
        }, dirty = dirty,
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) { Field("When") { SelectBox(at.format(dayFmt), { picking = "date" }, "When") } }
            Column(Modifier.weight(1f)) { Field("At") { SelectBox(at.format(timeFmt), { picking = "time" }, "At") } }
        }
        Field("What we did") { TextInput(what, { what = it.take(4000) }, "What we did", lines = 2, placeholder = "Rope, light. Spanking.") }
        Field("Name") { TextInput(title, { title = it.take(120) }, "Name", placeholder = "Optional") }
        Field("Safeword") { Chips(safeword, listOf("none" to "None", "yellow" to "Yellow", "red" to "Red")) { safeword = it } }
        Field("Aftercare given") { WarmAftercarePicker(aftercare) { aftercare = it } }
    }
    when (picking) {
        "date" -> {
            val state = rememberDatePickerState(initialSelectedDateMillis = at.toLocalDate().atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
            DatePickerSheet(
                onDismissRequest = { picking = null },
                confirmButton = {
                    TextButton(onClick = {
                        state.selectedDateMillis?.let { at = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().atTime(at.toLocalTime()) }
                        picking = null
                    }) { Text("OK") }
                },
                dismissButton = { TextButton(onClick = { picking = null }) { Text("Cancel") } },
            ) { DatePicker(state = state) }
        }
        "time" -> {
            val state = rememberTimePickerState(initialHour = at.hour, initialMinute = at.minute)
            Panel("At", { picking = null }, footer = { PrimaryButton("Set", { at = at.toLocalDate().atTime(LocalTime.of(state.hour, state.minute)); picking = null }) }) {
                TimePicker(state = state)
            }
        }
    }
}

@Composable
internal fun WarmPlanPanel(plan: AftercarePlan, busy: Boolean, onDismiss: () -> Unit, onSave: (AftercarePlanInput) -> Unit) {
    var needs by remember { mutableStateOf(plan.needs) }
    var note by remember { mutableStateOf(plan.note) }
    val dirty = app.obey.ui.kit.rememberDirty(needs, note)
    Panel("Your aftercare", onDismiss, footer = { PrimaryButton("Save", { onSave(AftercarePlanInput(needs, note.trim())) }, enabled = !busy) }, dirty = dirty) {
        Field("What you need afterwards") { WarmAftercarePicker(needs) { needs = it } }
        Field("Anything else") { TextInput(note, { note = it.take(1000) }, "Anything else", lines = 3) }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MoodChips(value: Int?, onChange: (Int) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        MOOD_LABELS.forEachIndexed { i, label -> ToggleChip(label, value == i + 1, { onChange(i + 1) }) }
    }
}

/** A person's initial, the submissive in the accent. */
@Composable
private fun Initial(userId: String, session: Session) {
    val m = session.relationship?.members?.firstOrNull { it.userId == userId }
    val c = MaterialTheme.colorScheme
    Box(Modifier.size(28.dp).clip(CircleShape).background(c.surfaceContainerHigh), contentAlignment = Alignment.Center) {
        Text(
            (m?.displayName ?: session.nameOf(userId)).take(1),
            style = KitType.meta.copy(fontWeight = FontWeight.SemiBold),
            color = if (m?.role == Role.Submissive) c.primary else c.onSurfaceVariant,
        )
    }
}

@Composable
private fun WarmSideView(side: SceneSide, session: Session) {
    val c = MaterialTheme.colorScheme
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Initial(side.userId, session)
        Column(Modifier.weight(1f)) {
            if (side.worked.isNotBlank()) Text(side.worked, style = KitType.row, color = c.onSurface)
            if (side.change.isNotBlank()) Text("Next time: ${side.change}", style = KitType.row, color = c.onSurface, modifier = Modifier.padding(top = 4.dp))
            if (side.need.isNotBlank()) Text("Still needs: ${side.need}", style = KitType.row, color = c.onSurface, modifier = Modifier.padding(top = 4.dp))
            Text("${if (side.userId == session.userId) "You" else session.nameOf(side.userId)} · ${moodLabel(side.mood).lowercase()}", style = KitType.meta, color = c.outline)
        }
    }
}

/** A scene (board 092): what you did as the eyebrow, each side as a short message, the morning after, then comments. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun WarmScene(vm: SceneViewModel, state: Load<Scene>, session: Session, busy: Boolean, snackbar: SnackbarHostState, onBack: () -> Unit) {
    val me = session.userId
    val scene = (state as? Load.Ready)?.value
    var editing by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    var writing by remember { mutableStateOf(false) }
    var checking by remember { mutableStateOf(false) }
    var menu by remember { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme

    Scaffold(
        topBar = {
            val eyebrow = scene?.let { s ->
                listOfNotNull(s.what.takeIf { it.isNotBlank() && it.length <= 40 }?.trimEnd('.'), if (s.safeword != "none") "${s.safeword} called" else null).joinToString(" · ").uppercase().ifEmpty { null }
            }
            app.obey.ui.common.PageHeader(
                scene?.let { it.title.ifBlank { sceneDay(it) } } ?: "",
                sub = scene?.takeIf { it.title.isNotBlank() }?.let { sceneDay(it) },
                eyebrow = eyebrow,
                navigation = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back") } },
            ) {
                if (scene != null && !session.readOnly) Box {
                    IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreHoriz, "More options") }
                    DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                        DropdownMenuItem(text = { Text("Edit") }, onClick = { menu = false; editing = true })
                        if (scene.loggedBy == me) DropdownMenuItem(text = { Text("Delete", color = c.error) }, onClick = { menu = false; deleting = true })
                    }
                }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(state.message, vm::load, Modifier.padding(padding))
            is Load.Ready -> {
                val s = state.value
                val mine = s.sides.firstOrNull { it.userId == me }
                val checkOpen = !Instant.now().isBefore(parseInstant(s.checkFrom))
                val myCheck = s.checks.firstOrNull { it.userId == me }
                val members = session.relationship?.members.orEmpty()
                Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) {
                    Column(Modifier.padding(horizontal = PageGutter), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        if (s.what.length > 40) Text(s.what, style = KitType.row, color = c.onSurface)
                        if (s.aftercare.isNotEmpty()) Text("Aftercare: ${s.aftercare.joinToString(", ").lowercase()}", style = KitType.rowSub, color = c.outline)
                        session.partners.forEach { m ->
                            val side = s.sides.firstOrNull { it.userId == m.userId }
                            if (side != null) WarmSideView(side, session)
                            else Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                Initial(m.userId, session)
                                Text(
                                    if (m.userId in s.shared) "${m.displayName} has written theirs. You'll see it once you share yours." else "${m.displayName} hasn't written theirs yet",
                                    style = KitType.row,
                                    color = c.outline,
                                )
                            }
                        }
                        if (mine != null) WarmSideView(mine, session)
                        else if (!session.readOnly) Box { RowButton("Write your side", { writing = true }) }
                    }
                    Spacer(Modifier.height(24.dp))
                    if (checkOpen || s.checks.isNotEmpty()) {
                        Rows {
                            ListRow(
                                "Morning after",
                                sub = members.joinToString(" · ") { m ->
                                    val ck = s.checks.firstOrNull { it.userId == m.userId }
                                    "${if (m.userId == me) "You" else m.displayName}: ${ck?.let { moodLabel(it.mood).lowercase() + if (it.note.isNotBlank()) ", \u201C${it.note}\u201D" else "" } ?: "not yet"}"
                                },
                                lead = {
                                    if (myCheck != null) Icon(Icons.Filled.CheckBox, null, Modifier.size(22.dp), tint = c.primary)
                                    else Icon(Icons.Outlined.Schedule, null, Modifier.size(22.dp), tint = c.warn)
                                },
                                trailing = if (myCheck == null && checkOpen && !session.readOnly) ({ RowButton("Answer", { checking = true }) }) else null,
                            )
                        }
                        Spacer(Modifier.height(24.dp))
                    }
                    SceneCommentsSection(s.id, Modifier.fillMaxWidth().padding(horizontal = PageGutter))
                }
            }
        }
    }

    if (editing && scene != null) WarmScenePanel(scene, busy, { editing = false }) { input -> vm.save(input) { editing = false } }
    if (deleting && scene != null) {
        Confirm("Delete this scene?", "Delete", onConfirm = { deleting = false; vm.delete(onBack) }, onDismiss = { deleting = false }, body = "Both sides, the check-ins and comments go with it.", danger = true)
    }
    if (writing && scene != null) WarmSidePanel(app.obey.ui.scenes.andList(session.partners.map { it.displayName }), busy, { writing = false }) { vm.share(it); writing = false }
    if (checking) WarmCheckPanel(busy, { checking = false }) { mood, note -> vm.check(mood, note); checking = false }
}

@Composable
private fun WarmSidePanel(to: String, busy: Boolean, onDismiss: () -> Unit, onShare: (SceneSideInput) -> Unit) {
    var mood by remember { mutableStateOf<Int?>(null) }
    var worked by remember { mutableStateOf("") }
    var change by remember { mutableStateOf("") }
    var need by remember { mutableStateOf("") }
    val dirty = app.obey.ui.kit.rememberDirty(mood, worked, change, need)
    Panel("Your side", onDismiss, footer = {
        PrimaryButton(if (to.isNotEmpty()) "Share with $to" else "Save", { mood?.let { onShare(SceneSideInput(it, worked.trim(), change.trim(), need.trim())) } }, enabled = mood != null && !busy)
    }, dirty = dirty) {
        Field("How you feel") { MoodChips(mood) { mood = it } }
        Field("What worked") { TextInput(worked, { worked = it.take(2000) }, "What worked", lines = 2) }
        Field("Next time") { TextInput(change, { change = it.take(2000) }, "Next time", lines = 2) }
        Field("Anything you still need") { TextInput(need, { need = it.take(2000) }, "Anything you still need", lines = 2) }
    }
}

@Composable
internal fun WarmCheckPanel(busy: Boolean, onDismiss: () -> Unit, onSave: (Int, String) -> Unit) {
    var mood by remember { mutableStateOf<Int?>(null) }
    var note by remember { mutableStateOf("") }
    val dirty = app.obey.ui.kit.rememberDirty(mood, note)
    Panel("The morning after", onDismiss, footer = { PrimaryButton("Send", { mood?.let { onSave(it, note.trim()) } }, enabled = mood != null && !busy) }, dirty = dirty) {
        Field("How you feel") { MoodChips(mood) { mood = it } }
        Field("Anything you still need") { TextInput(note, { note = it.take(500) }, "Anything you still need") }
    }
}

/** Everyone's aftercare plan; each person edits only their own. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun WarmAftercare(state: Load<List<AftercarePlan>>, session: Session, busy: Boolean, snackbar: SnackbarHostState, onBack: () -> Unit, onRetry: () -> Unit, onSave: (AftercarePlanInput, () -> Unit) -> Unit) {
    var editing by remember { mutableStateOf<AftercarePlan?>(null) }
    val me = session.userId
    Scaffold(
        topBar = { app.obey.ui.common.PageHeader("Aftercare", navigation = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back") } }) },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(state.message, onRetry, Modifier.padding(padding))
            is Load.Ready -> Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState())) {
                Rows {
                    state.value.sortedBy { it.userId != me }.forEachIndexed { i, p ->
                        if (i > 0) RowDivider()
                        val isMe = p.userId == me
                        val line = planLine(p).ifEmpty { if (isMe) "You haven't written yours yet" else "Not written yet" }
                        ListRow(
                            if (isMe) "You" else session.nameOf(p.userId),
                            sub = p.updatedAt?.let { "$line · updated ${formatDateTime(it)}" } ?: line,
                            onClick = if (isMe && !session.readOnly) ({ editing = p }) else null,
                        )
                    }
                }
            }
        }
    }
    editing?.let { p -> WarmPlanPanel(p, busy, { editing = null }) { onSave(it) { editing = null } } }
}
