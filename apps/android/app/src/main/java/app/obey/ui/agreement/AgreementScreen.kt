package app.obey.ui.agreement

import androidx.compose.material3.HorizontalDivider
import androidx.compose.foundation.border
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.height
import androidx.compose.material.icons.outlined.Link
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import app.obey.ui.common.inkButtonColors
import app.obey.ui.common.Eyebrow
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Edit
import app.obey.ui.common.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import app.obey.api.Agreement
import app.obey.api.AgreementFeedbackInput
import app.obey.api.AgreementInput
import app.obey.api.AgreementLine
import app.obey.api.AgreementSection
import app.obey.api.AgreementSectionInput
import app.obey.api.AgreementVersion
import app.obey.api.ObeyApi
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.ui.AgreementRoute
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.Load
import app.obey.ui.common.LocalFeatures
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.loadCatching
import app.obey.ui.common.local
import app.obey.ui.common.parseInstant
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

private val longDate = DateTimeFormatter.ofPattern("MMM d, yyyy")

internal fun dayOf(iso: String): LocalDate = parseInstant(iso).local().toLocalDate()

/** A signature's date: "Today" or "Oct 12, 2026". */
private fun signedDay(iso: String): String = dayOf(iso).let { if (it == LocalDate.now()) "Today" else it.format(longDate) }

/** A plain YYYY-MM-DD date as "Jan 12, 2027". */
private fun plainDate(date: String): String = runCatching { LocalDate.parse(date).format(longDate) }.getOrDefault(date)

private fun plural(n: Int, one: String, many: String = one + "s") = "$n ${if (n == 1) one else many}"

internal val OPEN = setOf("proposed", "changes_requested")

/** The agreed version a version is compared against: the latest one numbered before it. */
internal fun previousAgreed(a: Agreement, number: Int): Int? =
    a.versions.filter { it.number < number && (it.status == "agreed" || it.status == "superseded") }.maxOfOrNull { it.number }

/** The number the next proposal gets: the open one's, or one past the newest. */
internal fun nextNumber(a: Agreement): Int = a.proposal?.number ?: ((a.versions.maxOfOrNull { it.number } ?: 0) + 1)

/** Everyone in the dynamic but you, for "Send to Kitten". */
internal fun othersOf(session: Session): String = session.partners.joinToString(" and ") { it.displayName }.ifEmpty { "your partner" }

/** Who in the dynamic hasn't agreed to [v] yet. */
internal fun waitingFor(v: AgreementVersion, session: Session): String =
    session.relationship?.members.orEmpty().filter { m -> v.agreements.none { it.userId == m.userId } }.joinToString(" and ") { it.displayName }.ifEmpty { "everyone" }

internal fun proposer(v: AgreementVersion, session: Session): String = v.proposedBy?.let { session.nameOf(it) } ?: "A former member"

@HiltViewModel
class AgreementViewModel @Inject constructor(private val api: ObeyApi, private val sessions: SessionRepository, savedState: SavedStateHandle) : BaseViewModel() {
    val session get() = sessions.session
    private val route = savedState.toRoute<AgreementRoute>()
    private var startHandled = false

    /** What Today asked to open, once: "edit", "review" or null. */
    fun takeStart(): String? {
        if (startHandled) return null
        startHandled = true
        return if (route.edit) "edit" else if (route.review) "review" else null
    }

    private val _state = MutableStateFlow<Load<Agreement>>(Load.Loading)
    val state: StateFlow<Load<Agreement>> = _state.asStateFlow()

    /** A version opened from the list; null when none is. */
    private val _version = MutableStateFlow<Load<AgreementVersion>?>(null)
    val version: StateFlow<Load<AgreementVersion>?> = _version.asStateFlow()
    private var versionId: String? = null

    /** How many rules and protocols there are now, for the editor's "The current list from Rules, 4 rules". */
    private val _counts = MutableStateFlow<Pair<Int?, Int?>>(null to null)
    val counts: StateFlow<Pair<Int?, Int?>> = _counts.asStateFlow()

    fun load() {
        val rel = sessions.requireRelationshipId()
        viewModelScope.launch { _state.value = loadCatching { api.agreement(rel) } }
    }

    fun openVersion(id: String) {
        versionId = id
        _version.value = Load.Loading
        viewModelScope.launch {
            val result = loadCatching { api.agreementVersion(id) }
            if (versionId == id) _version.value = result
        }
    }

    fun retryVersion() {
        versionId?.let { openVersion(it) }
    }

    fun closeVersion() {
        versionId = null
        _version.value = null
    }

    fun loadCounts() {
        val rel = sessions.requireRelationshipId()
        val f = sessions.session?.relationship?.features
        viewModelScope.launch {
            val rules = if (f?.rules == true) runCatching { api.rules(rel).size }.getOrNull() else null
            val protocols = if (f?.protocols == true) runCatching { api.protocols(rel).size }.getOrNull() else null
            _counts.value = rules to protocols
        }
    }

    fun template(onReady: (List<AgreementSectionInput>) -> Unit) = action {
        onReady(api.agreementTemplate(sessions.requireRelationshipId()).sections)
    }

    fun propose(input: AgreementInput, done: () -> Unit) = action {
        val v = api.proposeAgreement(sessions.requireRelationshipId(), input)
        say(if (v.status == "agreed") "Version ${v.number} is in force" else "Sent to ${sessions.session?.let { othersOf(it) } ?: "your partner"}")
        done()
        load()
    }

    fun agree(v: AgreementVersion, done: () -> Unit) = action {
        val r = api.agreeToAgreement(v.id)
        say(if (r.status == "agreed") "Version ${r.number} is in force" else "You agreed to version ${r.number}")
        done()
        load()
    }

    fun requestChanges(v: AgreementVersion, note: String, done: () -> Unit) = action {
        api.requestAgreementChanges(v.id, AgreementFeedbackInput(note.trim()))
        say("${sessions.session?.let { proposer(v, it) } ?: "They"} is told")
        done()
        load()
    }

    fun withdraw(v: AgreementVersion) = action {
        api.withdrawAgreement(v.id)
        say("Version ${v.number} withdrawn")
        load()
    }
}

/** A section while it's being written. */
internal data class DraftSection(val id: String, val kind: String, val title: String, val body: String, val noteId: String?, val noteTitle: String? = null)

/** What the editor opens with. */
internal data class Draft(val number: Int, val sections: List<DraftSection>, val reviewBy: String?, val note: String)

internal fun AgreementSection.draft() = DraftSection(id, kind, title, body, noteId, noteTitle)
internal fun AgreementSectionInput.draft() = DraftSection(id, kind, title, body, noteId)

/** The agreement: one versioned page everyone in the dynamic signs, proposals to change it, and every version before. */
/** Opens the limits list from the agreement's limits section. */
private val LocalOpenLimits = staticCompositionLocalOf<() -> Unit> { {} }

@Composable
fun AgreementScreen(onOpenSettings: () -> Unit, onOpenNote: (String) -> Unit, onOpenLimits: () -> Unit) {
    CompositionLocalProvider(LocalOpenLimits provides onOpenLimits) { AgreementContent(onOpenSettings, onOpenNote) }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AgreementContent(onOpenSettings: () -> Unit, onOpenNote: (String) -> Unit, vm: AgreementViewModel = hiltViewModel()) {
    LaunchedEffect(Unit) { vm.load() }
    val state by vm.state.collectAsStateWithLifecycle()
    val version by vm.version.collectAsStateWithLifecycle()
    val counts by vm.counts.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    val session = vm.session ?: return
    WarmAgreement(vm, session, snackbar, onOpenNote, LocalOpenLimits.current)
}

/** The open proposal, on the one box the mockup keeps: what it needs from you, or who it's waiting for. */
@Composable
private fun ProposalBanner(
    p: AgreementVersion,
    inForce: Int?,
    session: Session,
    onAgree: () -> Unit,
    onAsk: () -> Unit,
    onRead: () -> Unit,
    onEdit: () -> Unit,
    onWithdraw: () -> Unit,
) {
    val me = session.userId
    val mine = p.proposedBy == me
    val agreed = p.agreements.any { it.userId == me }
    val asked = p.status == "changes_requested"
    val everyone = if (session.partners.size > 1) "all" else "both"
    val stays = inForce?.let { " Version $it stays in force until you $everyone agree." } ?: ""
    val text = buildAnnotatedString {
        if (asked) {
            append(p.feedback?.userId?.let { if (it == me) "You" else session.nameOf(it) } ?: "Someone")
            append(" asked for changes to ")
        } else {
            append(if (mine) "You" else proposer(p, session))
            append(" proposed ")
        }
        withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append("version ${p.number}") }
        append(".$stays")
        if (mine && !asked) append(" Waiting for ${waitingFor(p, session)}.")
        if (agreed && !mine) append(" You've agreed; waiting for ${waitingFor(p, session)}.")
    }
    val quote = (if (asked) p.feedback?.note else p.note)?.takeIf { it.isNotBlank() }
    val c = MaterialTheme.colorScheme
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, RoundedCornerShape(12.dp)).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(text, style = MaterialTheme.typography.bodyLarge)
        quote?.let { Text("“$it”", style = serifBody.copy(fontStyle = FontStyle.Italic)) }
        if (!session.readOnly) {
            Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                when {
                    !mine && p.status == "proposed" && !agreed -> {
                        Button(onClick = onAgree, colors = inkButtonColors()) { Text("Agree") }
                        OutlinedButton(onClick = onAsk) { Text("Ask for changes") }
                    }
                    mine || asked -> {
                        OutlinedButton(onClick = onEdit) { Text("Edit") }
                        if (mine) TextButton(onClick = onWithdraw) { Text("Withdraw") }
                    }
                    else -> TextButton(onClick = onRead) { Text("Read it") }
                }
            }
        }
    }
}

/** A proposal to read in full, with what changed marked. */
@Composable
private fun Review(
    p: AgreementVersion,
    a: Agreement,
    session: Session,
    onOpenNote: (String) -> Unit,
    onAgree: () -> Unit,
    onAsk: () -> Unit,
    onEdit: () -> Unit,
    onWithdraw: () -> Unit,
) {
    val prev = previousAgreed(a, p.number)
    ProposalBanner(p, a.current?.number, session, onAgree, onAsk, {}, onEdit, onWithdraw)
    PageCard(p, marked = prev != null, onlyChanged = false, prevNumber = prev, onOpenNote = onOpenNote)
    Signatures(p, session)
}

private val serifBody @Composable get() = MaterialTheme.typography.titleLarge.copy(fontSize = 22.sp, lineHeight = 31.sp)

/** A section's lines as they stand, with nothing marked. */
private fun plainLines(s: AgreementSection): List<AgreementLine> =
    (if (s.kind == "text") s.body.split("\n").map { it.trimEnd() }.filter { it.isNotBlank() } else s.items).map { AgreementLine("same", it) }

/** The whole page as eyebrowed sections; [marked] shows what was added and removed, [onlyChanged] folds away the sections that didn't change. */
@Composable
private fun PageCard(v: AgreementVersion, marked: Boolean, onlyChanged: Boolean, prevNumber: Int?, onOpenNote: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    var showAll by rememberSaveable(v.id) { mutableStateOf(false) }
    val unchanged = v.sections.count { it.change == "same" }
    val sections = if (onlyChanged && !showAll) v.sections.filter { it.change != "same" } else v.sections
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(28.dp)) {
        sections.forEach { s -> key(s.id) { SectionView(s, marked, prevNumber, onOpenNote) } }
        if (marked) v.removed.forEach { t -> Text(t.uppercase(), style = MaterialTheme.typography.labelMedium.copy(letterSpacing = 1.5.sp), color = c.onSurfaceVariant, textDecoration = TextDecoration.LineThrough) }
        v.reviewBy?.let { date ->
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Eyebrow("Review")
                Text("We'll read this again together by ${plainDate(date)}.", style = serifBody)
            }
        }
        if (onlyChanged && unchanged > 0) {
            TextButton(onClick = { showAll = !showAll }, contentPadding = PaddingValues(0.dp)) {
                Text(if (showAll) "Show only what changed" else "${plural(unchanged, "section")} unchanged · Show all", color = c.primary)
            }
        }
    }
}

@Composable
private fun SectionTitle(title: String, tag: String? = null) {
    Eyebrow(title + (tag?.let { " · $it" } ?: ""))
}

@Composable
private fun SectionView(s: AgreementSection, marked: Boolean, prevNumber: Int?, onOpenNote: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    val lines = if (marked) s.lines else plainLines(s)
    val list = s.kind != "text"
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        SectionTitle(s.title, if (marked && s.change == "new") "new" else null)
        val noteId = s.noteId
        val noteTitle = s.noteTitle
        if (noteId != null && noteTitle != null) {
            Text(
                buildAnnotatedString {
                    append("In the note ")
                    withStyle(SpanStyle(color = c.primary, textDecoration = TextDecoration.Underline)) { append(noteTitle) }
                },
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.clickable { onOpenNote(noteId) },
            )
        }
        lines.forEach { LineView(it, list) }
        if (s.kind == "text" && s.id == "limits" && LocalFeatures.current.limits) {
            val open = LocalOpenLimits.current
            TextButton(onClick = open, contentPadding = PaddingValues(horizontal = 0.dp)) {
                Icon(Icons.Outlined.Link, null, Modifier.size(18.dp), tint = c.onSurfaceVariant)
                Spacer(Modifier.width(6.dp))
                Text("Your limits list", color = c.onSurfaceVariant)
            }
        }
        if (list) {
            val from = if (s.kind == "rules") "Rules" else "Protocols"
            val added = lines.count { it.op == "add" }
            val removed = lines.count { it.op == "del" }
            val caption = when {
                lines.isEmpty() -> "Nothing in $from when this version was written"
                marked && prevNumber != null && added + removed > 0 ->
                    "From $from · " + listOfNotNull(added.takeIf { it > 0 }?.let { "$it added" }, removed.takeIf { it > 0 }?.let { "$it removed" }).joinToString(", ") + " since version $prevNumber"
                else -> "From $from, as of this version"
            }
            Text(caption, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
        }
    }
}

@Composable
private fun LineView(l: AgreementLine, list: Boolean) {
    val c = MaterialTheme.colorScheme
    val bullet = list || l.text.startsWith("- ")
    val text = if (!list && l.text.startsWith("- ")) l.text.removePrefix("- ") else l.text
    val added = l.op == "add"
    val removed = l.op == "del"
    Row {
        if (bullet) Text("– ", style = serifBody, color = if (removed) c.onSurfaceVariant else c.onSurface)
        Text(
            text,
            style = serifBody,
            color = if (removed) c.onSurfaceVariant else c.onSurface,
            textDecoration = if (removed) TextDecoration.LineThrough else null,
            modifier = if (added) Modifier.background(c.tertiaryContainer).padding(horizontal = 4.dp) else Modifier,
        )
    }
}

/** Each person on a hairline: their name in the serif italic once they've agreed. */
@Composable
private fun Signatures(v: AgreementVersion, session: Session) {
    val c = MaterialTheme.colorScheme
    val members = session.relationship?.members.orEmpty()
    if (members.isEmpty()) return
    Column {
        Eyebrow("Agreed by")
        Spacer(Modifier.height(8.dp))
        HorizontalDivider(color = c.outlineVariant)
        members.forEach { m ->
            val sig = v.agreements.firstOrNull { it.userId == m.userId }
            Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                if (sig != null) {
                    Text(m.displayName, style = serifBody.copy(fontStyle = FontStyle.Italic, fontSize = 24.sp), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Text(signedDay(sig.agreedAt), style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant)
                } else {
                    Text("Waiting for ${m.displayName}", style = MaterialTheme.typography.bodyLarge, color = c.onSurfaceVariant)
                }
            }
            HorizontalDivider(color = c.outlineVariant)
        }
    }
}

/** Whether [v] is waiting on [session]'s person: a partner's proposal they haven't agreed to, or changes asked of their own. */
fun agreementNeedsMe(v: AgreementVersion?, session: Session): Boolean {
    if (v == null || v.status !in OPEN) return false
    val me = session.userId
    return if (v.proposedBy == me) v.status == "changes_requested" else v.status == "proposed" && v.agreements.none { it.userId == me }
}
