package app.obey.ui.agreement

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DragHandle
import androidx.compose.material.icons.outlined.Handshake
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Remove
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.DatePicker
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.api.Agreement
import app.obey.api.AgreementDrift
import app.obey.api.AgreementInput
import app.obey.api.AgreementLine
import app.obey.api.AgreementSection
import app.obey.api.AgreementSectionInput
import app.obey.api.AgreementVersion
import app.obey.data.Session
import app.obey.ui.common.DatePickerSheet
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.Load
import app.obey.ui.common.LoadingBox
import app.obey.ui.common.LocalFeatures
import app.obey.ui.kit.Confirm
import app.obey.ui.kit.EmptyState
import app.obey.ui.kit.Field
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.Group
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
import app.obey.ui.kit.SwitchRow
import app.obey.ui.kit.SwitchRows
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.kit.rowSlice
import app.obey.ui.kit.warn
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.UUID
import sh.calvin.reorderable.ReorderableItem
import sh.calvin.reorderable.rememberReorderableLazyListState

private fun fmtDay(d: LocalDate): String = d.format(DateTimeFormatter.ofPattern(if (d.year == LocalDate.now().year) "MMM d" else "MMM d, yyyy"))
private fun day(iso: String) = fmtDay(dayOf(iso))
private fun plainDay(date: String) = runCatching { fmtDay(LocalDate.parse(date)) }.getOrDefault(date)

/**
 * Round 3 Agreement (boards 086-089). The version in force reads as plain text with its sections under small titles; an
 * open proposal shows what changed (added lines tinted, removed ones struck through) with Agree and Ask for changes;
 * proposing is a page with the sections as rows, each edited in a Panel; Versions is a Panel.
 */
@Composable
internal fun WarmAgreement(vm: AgreementViewModel, session: Session, snackbar: SnackbarHostState, onOpenNote: (String) -> Unit, onOpenLimits: () -> Unit) {
    val state by vm.state.collectAsStateWithLifecycle()
    val counts by vm.counts.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    var editing by remember { mutableStateOf<Draft?>(null) }
    var versionsOpen by remember { mutableStateOf(false) }
    val me = session.userId
    val a = (state as? Load.Ready)?.value

    fun edit(d: Draft) {
        vm.loadCounts()
        editing = d
    }
    fun editFrom(a: Agreement) {
        val base = a.proposal ?: a.current
        if (base == null) {
            edit(Draft(nextNumber(a), listOf(DraftSection("why", "text", "Why we're doing this", "", null)), null, ""))
            return
        }
        val note = if (base == a.proposal && base.proposedBy == me) base.note else ""
        edit(Draft(nextNumber(a), base.sections.map { it.draft() }, base.reviewBy, note))
    }
    LaunchedEffect(a) {
        if (a != null && vm.takeStart() == "edit" && a.proposal?.proposedBy == me) editFrom(a)
    }

    editing?.let { d ->
        WarmEditor(d, othersOf(session), counts, busy, snackbar, onDismiss = { editing = null }) { input -> vm.propose(input) { editing = null } }
        return
    }

    val subtitle = a?.let { ag ->
        val p = ag.proposal
        val cur = ag.current
        when {
            p != null && p.status == "changes_requested" && p.feedback != null ->
                "${p.feedback.userId?.let { if (it == me) "You" else session.nameOf(it) } ?: "Someone"} asked for changes to version ${p.number}"
            p != null -> "${if (p.proposedBy == me) "You" else proposer(p, session)} proposed version ${p.number}"
            cur != null -> listOfNotNull(cur.agreedAt?.let { "In force since ${day(it)}" }, cur.reviewBy?.let { "review by ${plainDay(it)}" }).joinToString(" · ")
            else -> "Not written yet"
        }
    }

    Scaffold(
        topBar = {
            app.obey.ui.common.PageHeader("Agreement", sub = subtitle) {
                if (a?.current != null || a?.proposal != null) IconButton(onClick = { versionsOpen = true }) { Icon(Icons.Outlined.History, "Versions") }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (val s = state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(s.message, vm::load, Modifier.padding(padding))
            is Load.Ready -> {
                val ag = s.value
                val cur = ag.current
                val p = ag.proposal
                LazyColumn(Modifier.padding(padding).fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
                    if (p != null) item(key = "proposal") { WarmProposal(vm, p, cur, session, busy, onOpenNote, onOpenLimits, onEdit = { editFrom(ag) }) }
                    if (cur != null && p == null) {
                        if (ag.drift.isNotEmpty()) item(key = "drift") { WarmDriftNote(ag.drift, if (session.readOnly) null else ({ editFrom(ag) })) }
                        warmBody(cur, marked = false, onOpenNote, onOpenLimits)
                        item(key = "sig") { WarmSignatures(cur, session) }
                        if (!session.readOnly) item(key = "ask") {
                            Box(Modifier.padding(horizontal = PageGutter)) { GhostButton("Ask for changes", { editFrom(ag) }) }
                        }
                    }
                    if (cur == null && p == null) item(key = "empty") {
                        Group {
                            EmptyState(
                                Icons.Outlined.Handshake,
                                "No agreement yet",
                                action = if (session.readOnly) null else ({
                                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        RowButton("Start from our template", { vm.template { sections -> edit(Draft(nextNumber(ag), sections.map { it.draft() }, null, "")) } }, enabled = !busy)
                                        TextAction("Start blank", { edit(Draft(nextNumber(ag), listOf(DraftSection("why", "text", "Why we're doing this", "", null)), null, "")) })
                                    }
                                }),
                            )
                        }
                    }
                }
            }
        }
    }
    if (versionsOpen && a != null) WarmVersionsPanel(vm, a, session, onOpenNote, onOpenLimits) { versionsOpen = false }
}

/** An open proposal (board 087): what changed, the proposer's note, then Agree and Ask for changes (or Edit and Withdraw). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WarmProposal(
    vm: AgreementViewModel,
    v: AgreementVersion,
    current: AgreementVersion?,
    session: Session,
    busy: Boolean,
    onOpenNote: (String) -> Unit,
    onOpenLimits: () -> Unit,
    onEdit: () -> Unit,
) {
    val c = MaterialTheme.colorScheme
    val me = session.userId
    var agreeing by remember { mutableStateOf(false) }
    var asking by remember { mutableStateOf(false) }
    var all by remember(v.id) { mutableStateOf(current == null) }
    val mine = v.proposedBy == me
    val agreed = v.agreements.any { it.userId == me }
    val waiting = session.partners.filter { p -> v.agreements.none { it.userId == p.userId } }.map { it.displayName }
    val changed = v.sections.filter { it.change != "same" }
    val words: Pair<String?, String>? = when {
        v.status == "changes_requested" && v.feedback != null -> v.feedback.userId to v.feedback.note
        v.note.isNotBlank() -> v.proposedBy to v.note
        else -> null
    }
    Column {
        if (current != null && !all) {
            Column(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                changed.forEach { s -> s.lines.filter { it.op != "same" }.forEach { l -> ChangedLine(l.op, l.text.removePrefix("- ")) } }
                changed.filter { s -> s.change == "new" && s.lines.none { it.op != "same" } }.forEach { ChangedLine("add", it.title) }
                v.removed.forEach { ChangedLine("del", it) }
            }
        }
        if (all) Column { v.sections.forEachIndexed { i, s -> WarmSection(s, i, marked = current != null, onOpenNote, onOpenLimits) }; RemovedGroup(v, current != null) }
        words?.let { (who, text) ->
            Row(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                val name = who?.let { session.nameOf(it) } ?: "?"
                Box(Modifier.size(28.dp).clip(CircleShape).background(c.surfaceContainerHigh), contentAlignment = Alignment.Center) {
                    Text(name.take(1), style = KitType.meta, color = c.onSurfaceVariant)
                }
                Column(Modifier.weight(1f)) {
                    Text(text, style = KitType.row, color = c.onSurface)
                    Text(if (who == me) "You" else name, style = KitType.meta, color = c.outline)
                }
            }
        }
        if (!session.readOnly) {
            FlowRow(
                Modifier.padding(horizontal = PageGutter).padding(bottom = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (!mine && v.status == "proposed" && !agreed) Box(Modifier.weight(1f)) { PrimaryButton("Agree", { agreeing = true }) }
                if (!mine && v.status == "proposed") GhostButton("Ask for changes", { asking = true })
                if (mine || v.status == "changes_requested") GhostButton("Edit", onEdit)
                if (mine) TextAction("Withdraw", { vm.withdraw(v) })
            }
        }
        if (mine && waiting.isNotEmpty() && v.status == "proposed") {
            Text("Waiting for ${waiting.joinToString(" and ")}", style = KitType.rowSub, color = c.outline, modifier = Modifier.padding(horizontal = PageGutter).padding(bottom = 16.dp))
        }
        if (current != null) {
            Box(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp)) { TextAction(if (all) "Only what changed" else "Read all of version ${v.number}", { all = !all }) }
        }
    }
    if (agreeing) {
        val last = session.relationship?.members.orEmpty().all { m -> m.userId == me || v.agreements.any { it.userId == m.userId } }
        WarmAgreePanel(v, current, last, busy, { agreeing = false }) { vm.agree(v) { agreeing = false } }
    }
    if (asking) WarmAskPanel(proposer(v, session), current, busy, { asking = false }) { note -> vm.requestChanges(v, note) { asking = false } }
}

@Composable
private fun ChangedLine(op: String, text: String) {
    val c = MaterialTheme.colorScheme
    val add = op == "add"
    Row(
        Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(if (add) c.tertiaryContainer else c.errorContainer).padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        val tint = if (add) c.onTertiaryContainer else c.onErrorContainer
        Icon(if (add) Icons.Outlined.Add else Icons.Outlined.Remove, null, Modifier.size(20.dp), tint = tint)
        Text(text, style = KitType.row, color = tint, textDecoration = if (add) null else TextDecoration.LineThrough, modifier = Modifier.weight(1f))
    }
}

/** Rules or protocols changed after the version in force was agreed. */
@Composable
private fun WarmDriftNote(drift: List<AgreementDrift>, onPropose: (() -> Unit)?) {
    val added = drift.filter { it.verb == "added" }.map { it.title }
    val removed = drift.filter { it.verb == "removed" }.map { it.title }
    val what = drift.map { if (it.kind == "rules") "Rules" else "Protocols" }.distinct().joinToString(" and ")
    Group {
        ListRow(
            "$what changed since you agreed",
            sub = listOfNotNull(added.takeIf { it.isNotEmpty() }?.let { "Added: ${it.joinToString(", ")}" }, removed.takeIf { it.isNotEmpty() }?.let { "Removed: ${it.joinToString(", ")}" })
                .joinToString(" · ").ifEmpty { null },
            lead = { Icon(Icons.Outlined.Info, null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.warn) },
            trailing = if (onPropose != null) ({ RowButton("Update", onPropose) }) else null,
        )
    }
}

/** A version's sections as page items (board 086). */
private fun LazyListScope.warmBody(v: AgreementVersion, marked: Boolean, onOpenNote: (String) -> Unit, onOpenLimits: () -> Unit) {
    v.sections.forEachIndexed { i, s -> item(key = "s-${v.id}-${s.id}") { WarmSection(s, i, marked, onOpenNote, onOpenLimits) } }
    if (marked && v.removed.isNotEmpty()) item(key = "removed-${v.id}") { RemovedGroup(v, marked) }
}

@Composable
private fun RemovedGroup(v: AgreementVersion, marked: Boolean) {
    if (!marked || v.removed.isEmpty()) return
    Column(Modifier.padding(bottom = 24.dp)) {
        GroupTitle("Removed")
        Text(v.removed.joinToString(", "), style = KitType.row, color = MaterialTheme.colorScheme.outline, textDecoration = TextDecoration.LineThrough, modifier = Modifier.padding(horizontal = PageGutter + 4.dp))
    }
}

/** One section: the first one untitled as opening words, the rest under small titles. Rules and protocols are numbered. */
@Composable
private fun WarmSection(s: AgreementSection, index: Int, marked: Boolean, onOpenNote: (String) -> Unit, onOpenLimits: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val limits = s.kind == "text" && s.id == "limits" && LocalFeatures.current.limits
    val lines = (if (s.lines.isEmpty()) (if (s.kind == "text") s.body.split("\n").filter { it.isNotBlank() } else s.items).map { AgreementLine("same", it) } else s.lines)
        .let { if (marked) it else it.filter { l -> l.op != "del" } }
    fun marks(op: String, t: String) = buildAnnotatedString {
        when {
            !marked || op == "same" -> append(t)
            op == "add" -> withStyle(SpanStyle(background = c.tertiaryContainer)) { append(t) }
            else -> withStyle(SpanStyle(color = c.outline, textDecoration = TextDecoration.LineThrough)) { append(t) }
        }
    }
    Column(Modifier.padding(bottom = 24.dp)) {
        if (!(index == 0 && s.kind == "text")) GroupTitle(s.title + if (marked && s.change == "new") " · new" else "")
        Column(Modifier.padding(horizontal = PageGutter + 4.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (s.kind != "text") {
                lines.forEachIndexed { i, l ->
                    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        Text("${i + 1}", style = KitType.row, color = c.primary, modifier = Modifier.width(16.dp))
                        Text(marks(l.op, l.text), style = KitType.row, color = c.onSurface, modifier = Modifier.weight(1f))
                    }
                }
                if (s.items.isEmpty()) Text("No ${s.kind} yet", style = KitType.rowSub, color = c.outline)
            } else {
                lines.forEach { l ->
                    if (l.text.startsWith("- ")) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("•", style = KitType.row, color = c.onSurface)
                            Text(marks(l.op, l.text.removePrefix("- ")), style = KitType.row, color = c.onSurface)
                        }
                    } else Text(marks(l.op, l.text), style = KitType.row, color = c.onSurface)
                }
            }
        }
        val noteId = s.noteId
        val noteTitle = s.noteTitle
        if ((noteId != null && noteTitle != null) || limits) {
            Rows(Modifier.padding(top = 12.dp)) {
                if (noteId != null && noteTitle != null) ListRow(noteTitle, onClick = { onOpenNote(noteId) })
                if (noteId != null && noteTitle != null && limits) RowDivider()
                if (limits) ListRow("Your limits list", onClick = onOpenLimits)
            }
        }
    }
}

@Composable
private fun WarmSignatures(v: AgreementVersion, session: Session) {
    val c = MaterialTheme.colorScheme
    val members = session.relationship?.members.orEmpty()
    if (members.isEmpty()) return
    Group("Agreed by") {
        members.forEachIndexed { i, m ->
            if (i > 0) RowDivider()
            val sig = v.agreements.firstOrNull { it.userId == m.userId }
            ListRow(
                if (m.userId == session.userId) "You" else m.displayName,
                sub = sig?.let { day(it.agreedAt) } ?: "Waiting",
                lead = {
                    if (sig != null) Icon(Icons.Filled.CheckCircle, null, Modifier.size(22.dp), tint = c.primary)
                    else Icon(Icons.Outlined.Schedule, null, Modifier.size(22.dp), tint = c.warn)
                },
            )
        }
    }
}

/** Agreeing needs the "read all of it" switch, so it's a Panel rather than a yes/no box. */
@Composable
private fun WarmAgreePanel(v: AgreementVersion, current: AgreementVersion?, last: Boolean, busy: Boolean, onDismiss: () -> Unit, onAgree: () -> Unit) {
    var read by remember { mutableStateOf(false) }
    Panel("Agree to version ${v.number}", onDismiss, footer = { PrimaryButton("Agree", onAgree, enabled = read, busy = busy) }) {
        Text(
            (if (last) "It takes effect now" else "It takes effect once everyone has agreed") + (current?.let { ", and replaces version ${it.number}" } ?: "") + ".",
            style = KitType.row,
            color = MaterialTheme.colorScheme.onSurface,
        )
        SwitchRows { SwitchRow("I've read all of version ${v.number}", read, { read = it }) }
    }
}

@Composable
private fun WarmAskPanel(by: String, current: AgreementVersion?, busy: Boolean, onDismiss: () -> Unit, onSend: (String) -> Unit) {
    var note by remember { mutableStateOf("") }
    val dirty = app.obey.ui.kit.rememberDirty(note)
    Panel("Ask for changes", onDismiss, footer = { PrimaryButton("Send", { onSend(note.trim()) }, enabled = note.isNotBlank(), busy = busy) }, dirty = dirty) {
        Field("To $by", hint = current?.let { "Version ${it.number} stays in force meanwhile" }) { TextInput(note, { note = it.take(1000) }, "To $by", lines = 4) }
    }
}

/**
 * Versions (board 089) in a Panel: a row for each, then a note of what changed since the one in force. Tapping a past
 * version reads it in the same Panel; the open proposal is on the page already.
 */
@Composable
private fun WarmVersionsPanel(vm: AgreementViewModel, a: Agreement, session: Session, onOpenNote: (String) -> Unit, onOpenLimits: () -> Unit, onDismiss: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val version by vm.version.collectAsStateWithLifecycle()
    val me = session.userId
    fun by(id: String?) = if (id == me) "you" else id?.let { session.nameOf(it) } ?: "a former member"
    val reading = version
    BackHandler(enabled = reading != null) { vm.closeVersion() }
    val v = (reading as? Load.Ready)?.value
    Panel(if (reading != null) (v?.let { "Version ${it.number}" } ?: "Version") else "Versions", { if (reading != null) vm.closeVersion() else onDismiss() }) {
        if (reading != null) {
            when (reading) {
                Load.Loading -> LoadingBox()
                is Load.Failed -> ErrorBox(reading.message, vm::retryVersion)
                is Load.Ready -> {
                    val r = reading.value
                    Text(r.agreedAt?.let { "Agreed ${day(it)}" } ?: "Proposed ${day(r.proposedAt)}", style = KitType.rowSub, color = c.outline)
                    Column(Modifier.padding(horizontal = 0.dp)) {
                        r.sections.forEachIndexed { i, s -> WarmSection(s, i, marked = previousAgreed(a, r.number) != null, onOpenNote, onOpenLimits) }
                        RemovedGroup(r, previousAgreed(a, r.number) != null)
                    }
                }
            }
            TextAction("All versions", { vm.closeVersion() })
        } else {
            Rows(inset = false) {
                a.versions.forEachIndexed { i, x ->
                    if (i > 0) RowDivider()
                    val open = x.status in OPEN
                    val full = a.proposal?.takeIf { it.id == x.id }
                    val waitingOnMe = full != null && full.status == "proposed" && full.proposedBy != me && full.agreements.none { it.userId == me }
                    val until = a.versions.take(i).lastOrNull { it.agreedAt != null }?.agreedAt
                    val sub = when {
                        open -> "Proposed by ${by(x.proposedBy)} · ${day(x.proposedAt)} · " + when {
                            x.status == "changes_requested" -> "changes asked for"
                            waitingOnMe -> "waiting on you"
                            else -> "waiting"
                        }
                        x.status == "agreed" -> "Agreed ${x.agreedAt?.let(::day) ?: ""} · in force"
                        x.agreedAt != null -> "${day(x.agreedAt)} to ${until?.let(::day) ?: "replaced"}"
                        else -> "Proposed by ${by(x.proposedBy)} ${day(x.proposedAt)}"
                    }
                    ListRow(
                        "Version ${x.number}",
                        sub = sub,
                        lead = {
                            when {
                                open -> Icon(Icons.Outlined.Schedule, null, Modifier.size(22.dp), tint = c.warn)
                                x.status == "agreed" -> Icon(Icons.Filled.CheckBox, null, Modifier.size(22.dp), tint = c.primary)
                                else -> Icon(Icons.Outlined.History, null, Modifier.size(22.dp), tint = c.outline)
                            }
                        },
                        onClick = { if (x.id == a.proposal?.id) onDismiss() else vm.openVersion(x.id) },
                    )
                }
            }
            if (a.drift.isNotEmpty()) {
                Text(
                    a.drift.joinToString(". ") { "${if (it.kind == "rules") "Rule" else "Protocol"} “${it.title}” ${it.verb}" } + ", after the version in force was agreed.",
                    style = KitType.rowSub,
                    color = c.outline,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
            }
        }
    }
}

/** Proposing (board 088): close and Propose on top, the sections as rows to reorder and open, Review by, and a note. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun WarmEditor(
    start: Draft,
    other: String,
    counts: Pair<Int?, Int?>,
    busy: Boolean,
    snackbar: SnackbarHostState,
    onDismiss: () -> Unit,
    onSend: (AgreementInput) -> Unit,
) {
    val c = MaterialTheme.colorScheme
    val features = LocalFeatures.current
    var sections by remember { mutableStateOf(start.sections) }
    var reviewBy by remember { mutableStateOf(start.reviewBy) }
    var note by remember { mutableStateOf(start.note) }
    var dirty by remember { mutableStateOf(false) }
    var open by remember { mutableStateOf<Int?>(null) }
    var picking by remember { mutableStateOf(false) }
    var discarding by remember { mutableStateOf(false) }
    fun set(next: List<DraftSection>) {
        sections = next
        dirty = true
    }
    fun has(kind: String) = sections.any { it.kind == kind }
    val valid = sections.isNotEmpty() && sections.all { it.title.isNotBlank() }
    fun describe(s: DraftSection): String = when (s.kind) {
        "rules" -> "From Rules" + (counts.first?.let { " · $it" } ?: "")
        "protocols" -> "From Protocols" + (counts.second?.let { " · $it" } ?: "")
        else -> {
            val n = s.body.split(Regex("\\n\\s*\\n")).count { it.isNotBlank() }
            listOfNotNull(if (s.body.isNotBlank()) "$n paragraph${if (n == 1) "" else "s"}" else "Empty", if (s.noteId != null) "Linked note" else null).joinToString(" · ")
        }
    }
    val close = { if (dirty) discarding = true else onDismiss() }
    BackHandler(enabled = open == null) { close() }

    val haptics = LocalHapticFeedback.current
    val listState = rememberLazyListState()
    val reorder = rememberReorderableLazyListState(listState) { from, to ->
        val f = sections.indexOfFirst { it.id == from.key }
        val t = sections.indexOfFirst { it.id == to.key }
        if (f >= 0 && t >= 0) set(sections.toMutableList().apply { add(t, removeAt(f)) })
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {},
                navigationIcon = { IconButton(onClick = close) { Icon(Icons.Outlined.Close, "Close") } },
                actions = {
                    Box(Modifier.padding(end = 12.dp)) {
                        RowButton("Propose", {
                            onSend(
                                AgreementInput(
                                    sections = sections.map { AgreementSectionInput(it.id, it.kind, it.title.trim(), if (it.kind == "text") it.body.trimEnd() else "", it.noteId) },
                                    reviewBy = reviewBy,
                                    note = note.trim(),
                                ),
                            )
                        }, enabled = valid && !busy)
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).fillMaxSize().imePadding(), state = listState, contentPadding = PaddingValues(bottom = 24.dp)) {
            item(key = "title") {
                Text("Agreement", style = KitType.pageTitle, color = c.onSurface, modifier = Modifier.padding(horizontal = PageGutter).padding(top = 8.dp, bottom = 24.dp))
            }
            item(key = "h") { GroupTitle("Sections") }
            itemsIndexed(sections, key = { _, s -> s.id }) { i, s ->
                ReorderableItem(reorder, key = s.id) { dragging ->
                    Surface(color = c.surface, shadowElevation = if (dragging) 6.dp else 0.dp) {
                        Box(Modifier.rowSlice(i == 0, i == sections.lastIndex)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconButton(
                                    onClick = {},
                                    modifier = Modifier.draggableHandle(
                                        onDragStarted = { haptics.performHapticFeedback(HapticFeedbackType.LongPress) },
                                    ),
                                ) { Icon(Icons.Outlined.DragHandle, "Drag to reorder", tint = c.outline) }
                                Box(Modifier.weight(1f)) { ListRow(s.title.ifBlank { "Untitled" }, sub = describe(s), onClick = { open = i }) }
                            }
                        }
                    }
                }
            }
            item(key = "add") {
                FlowRow(
                    Modifier.fillMaxWidth().padding(horizontal = PageGutter).padding(top = 8.dp, bottom = 24.dp),
                    horizontalArrangement = Arrangement.spacedBy(20.dp, Alignment.CenterHorizontally),
                ) {
                    if (sections.size < 30) TextAction("Add a section", {
                        set(sections + DraftSection("s-" + UUID.randomUUID().toString().take(8), "text", "New section", "", null))
                        open = sections.lastIndex
                    })
                    if (features.rules && !has("rules")) TextAction("Add the rules", { set(sections + DraftSection("rules", "rules", "Rules", "", null)) })
                    if (features.protocols && !has("protocols")) TextAction("Add the protocols", { set(sections + DraftSection("protocols", "protocols", "Protocols", "", null)) })
                }
            }
            item(key = "fields") {
                Column(Modifier.padding(horizontal = PageGutter), verticalArrangement = Arrangement.spacedBy(20.dp)) {
                    Field("Review by") {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Box(Modifier.weight(1f)) { SelectBox(reviewBy?.let(::plainDay) ?: "", { picking = true }, "Review by", placeholder = "None") }
                            if (reviewBy != null) TextAction("Clear", { reviewBy = null; dirty = true })
                        }
                    }
                    Field("What changed, for $other") { TextInput(note, { note = it.take(500); dirty = true }, "What changed, for $other", lines = 2) }
                }
            }
        }
    }

    open?.let { i ->
        sections.getOrNull(i)?.let { s ->
            WarmSectionPanel(
                s,
                canRemove = sections.size > 1,
                onDismiss = { open = null },
                onSave = { changed -> set(sections.toMutableList().also { it[i] = changed }); open = null },
                onRemove = { set(sections.filterIndexed { j, _ -> j != i }); open = null },
            )
        }
    }
    if (discarding) Confirm("Discard this proposal?", "Discard", onConfirm = { discarding = false; onDismiss() }, onDismiss = { discarding = false }, danger = true)
    if (picking) {
        val initial = reviewBy?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: LocalDate.now().plusMonths(3)
        val state = rememberDatePickerState(initialSelectedDateMillis = initial.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
        DatePickerSheet(
            onDismissRequest = { picking = false },
            confirmButton = {
                TextButton(onClick = {
                    // DatePicker reports midnight UTC of the chosen day.
                    state.selectedDateMillis?.let { reviewBy = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString(); dirty = true }
                    picking = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { picking = false }) { Text("Cancel") } },
        ) { DatePicker(state = state) }
    }
}

@Composable
private fun WarmSectionPanel(s: DraftSection, canRemove: Boolean, onDismiss: () -> Unit, onSave: (DraftSection) -> Unit, onRemove: () -> Unit) {
    val c = MaterialTheme.colorScheme
    var title by remember { mutableStateOf(s.title) }
    var body by remember { mutableStateOf(s.body) }
    var noteId by remember { mutableStateOf(s.noteId) }
    val dirty = app.obey.ui.kit.rememberDirty(title, body, noteId)
    Panel(
        if (s.kind == "text") "Section" else s.title,
        onDismiss,
        footer = {
            PrimaryButton("Save", { onSave(s.copy(title = title, body = body, noteId = noteId)) }, enabled = title.isNotBlank())
            if (canRemove) Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { TextAction("Remove section", onRemove, danger = true) }
        }, dirty = dirty,
    ) {
        Field("Title") { TextInput(title, { title = it.take(80) }, "Title") }
        if (s.kind == "text") {
            Field("Words", hint = "Start a line with - for a bullet") { TextInput(body, { body = it.take(5000) }, "Words", lines = 8) }
        } else {
            Text("Taken from ${if (s.kind == "rules") "Rules" else "Protocols"} as they stand when you propose", style = KitType.rowSub, color = c.outline)
        }
        if (s.id == "limits" && LocalFeatures.current.limits) Text("Links to your limits list", style = KitType.rowSub, color = c.outline)
        if (noteId != null) SwitchRows { SwitchRow("Linked note", true, { noteId = null }) }
    }
}
