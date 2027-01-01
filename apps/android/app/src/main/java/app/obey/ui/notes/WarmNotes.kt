package app.obey.ui.notes

import androidx.compose.foundation.layout.Box
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.material3.Text
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoStories
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.automirrored.outlined.ShowChart
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material.icons.outlined.StickyNote2
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.obey.api.Note
import app.obey.api.NoteKind
import app.obey.api.NoteVisibility
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.Load
import app.obey.ui.common.LoadingBox
import app.obey.ui.kit.Chips
import app.obey.ui.kit.EmptyState
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.Panel
import app.obey.ui.kit.RowButton
import app.obey.ui.kit.TextInput
import app.obey.ui.kit.ToggleView
import app.obey.ui.kit.ViewToggle
import app.obey.ui.kit.rowSlice

private val VIEWS = ToggleView(false, Icons.Outlined.StickyNote2, "Notes") to ToggleView(true, Icons.Outlined.AutoStories, "Journal")

/**
 * Round 3 Notes and Journal (boards 078, 081): search and filter chips over a card of rows. Notes show shared or
 * private and when they changed; journal entries show the day, mood and any reply over their first line. The header
 * switches between the two and opens the mood chart in a Panel.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun WarmNotes(
    journal: Boolean,
    vm: NotesViewModel,
    state: Load<List<Note>>,
    replies: Map<String, app.obey.api.NoteComment>,
    snackbar: SnackbarHostState,
    onOpen: (String) -> Unit,
    onNew: () -> Unit,
    onSwitch: (() -> Unit)?,
) {
    var query by rememberSaveable { mutableStateOf("") }
    var searching by rememberSaveable { mutableStateOf(false) }
    var filter by rememberSaveable { mutableStateOf("all") }
    var chart by rememberSaveable { mutableStateOf(false) }
    val session = vm.session

    Scaffold(
        topBar = {
            app.obey.ui.common.PageHeader(if (journal) "Journal" else "Notes") {
                IconButton(onClick = { searching = !searching; if (!searching) query = "" }) { Icon(Icons.Outlined.Search, "Search") }
                if (journal) IconButton(onClick = { chart = true }) { Icon(Icons.AutoMirrored.Outlined.ShowChart, "Mood") }
                if (onSwitch != null) ViewToggle(journal, VIEWS) { onSwitch() }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(state.message, vm::refresh, Modifier.padding(padding))
            is Load.Ready -> {
                val kind = if (journal) NoteKind.Journal else NoteKind.Note
                val mine = state.value.filter { it.kind == kind }
                val ordered = if (journal) mine.sortedByDescending { it.createdAt } else mine
                val tags = mine.flatMap { it.tags }.distinct().sorted()
                val q = query.trim().lowercase()
                val shown = ordered.filter { n ->
                    val byFilter = when (filter) {
                        "all" -> true
                        "shared" -> n.visibility == NoteVisibility.Shared
                        "private" -> n.visibility == NoteVisibility.Private
                        else -> filter in n.tags
                    }
                    byFilter && (q.isEmpty() || n.title.lowercase().contains(q) || n.bodyMd.lowercase().contains(q) || n.tags.any { it.lowercase().contains(q) })
                }
                LazyColumn(Modifier.padding(padding).fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
                    if (searching) item(key = "search") {
                        Box(Modifier.padding(horizontal = PageGutter).padding(bottom = 12.dp)) {
                            TextInput(query, { query = it }, "Search", placeholder = if (journal) "Search entries and tags" else "Search notes and tags")
                        }
                    }
                    if (mine.isNotEmpty()) item(key = "filter") {
                        Box(Modifier.padding(horizontal = PageGutter).padding(bottom = 16.dp)) {
                            Chips(filter, listOf("all" to "All", "shared" to "Shared", "private" to "Private") + tags.map { it to it }) { filter = it }
                        }
                    }
                    if (shown.isEmpty()) item(key = "empty") {
                        when {
                            q.isNotEmpty() || filter != "all" -> EmptyState(Icons.Outlined.SearchOff, "Nothing matches")
                            journal -> EmptyState(Icons.Outlined.AutoStories, "No entries yet", action = if (vm.canWrite(true)) ({ RowButton("Write one", onNew) }) else null)
                            else -> EmptyState(Icons.Outlined.StickyNote2, "No notes yet", action = if (vm.canWrite(false)) ({ RowButton("Add one", onNew) }) else null)
                        }
                    }
                    itemsIndexed(shown, key = { _, n -> n.id }) { i, n ->
                        val author = session?.let { if (n.authorId == it.userId) null else it.nameOf(n.authorId) }
                        Box(Modifier.rowSlice(i == 0, i == shown.lastIndex)) {
                            if (journal) {
                                val reply = replies[n.id]?.let { r -> session?.nameOf(r.authorId) }
                                ListRow(
                                    listOfNotNull(
                                        journalDayWarm(n.createdAt),
                                        n.mood?.let { m -> moods.firstOrNull { it.first == m }?.second?.lowercase() },
                                        author,
                                        reply?.takeIf { it.isNotBlank() }?.let { "$it replied" },
                                    ).joinToString(" · "),
                                    sub = journalExcerptWarm(n).let { if (it.length > 140) it.take(140).trimEnd() + "…" else it },
                                    trailing = if (n.visibility == NoteVisibility.Private) ({ Icon(Icons.Outlined.Lock, "Private", Modifier.size(20.dp), tint = MaterialTheme.colorScheme.outline) }) else null,
                                    chevron = true,
                                    onClick = { onOpen(n.id) },
                                )
                            } else {
                                ListRow(
                                    n.title.ifBlank { "Untitled" },
                                    sub = listOfNotNull(
                                        if (n.visibility == NoteVisibility.Private) "Private" else "Shared",
                                        author,
                                        app.obey.ui.common.dayWord(n.updatedAt),
                                    ).joinToString(" · "),
                                    lead = when {
                                        n.pinned -> ({ Icon(Icons.Outlined.PushPin, "Pinned", Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary) })
                                        n.visibility == NoteVisibility.Private -> ({ Icon(Icons.Outlined.Lock, "Private", Modifier.size(20.dp), tint = MaterialTheme.colorScheme.outline) })
                                        else -> null
                                    },
                                    onClick = { onOpen(n.id) },
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (chart) WarmMoodPanel { chart = false }
}

/** "Tue, Nov 24" in the reader's time zone. */
private fun journalDayWarm(iso: String): String =
    java.time.OffsetDateTime.parse(iso).atZoneSameInstant(java.time.ZoneId.systemDefault()).format(java.time.format.DateTimeFormatter.ofPattern("EEE, MMM d"))

/** The entry's first words, plain: markdown marks dropped. */
private fun journalExcerptWarm(n: Note): String = n.bodyMd.lineSequence()
    .map { it.trim().replace(Regex("^(#+|[-*+]|\\d+\\.|- \\[[ xX]\\])\\s+"), "").replace(Regex("[*_`~]"), "") }
    .filter { it.isNotBlank() }
    .joinToString(" ")
    .take(200)
    .ifBlank { n.title.ifBlank { "Untitled" } }

private val MOOD_RANGES = listOf(30 to "Month", 90 to "3 months", 365 to "Year")

/** Mood over time (board 083): a line per person, a key, and two figures: the usual mood and the low days. Same as the web. */
@androidx.compose.runtime.Composable
private fun WarmMoodPanel(vm: app.obey.ui.common.MoodViewModel = androidx.hilt.navigation.compose.hiltViewModel(key = "moods-warm"), onDismiss: () -> Unit) {
    var range by rememberSaveable { mutableStateOf(30) }
    androidx.compose.runtime.LaunchedEffect(range) { vm.load(range) }
    val entries by vm.entries.collectAsStateWithLifecycle()
    val shown by vm.days.collectAsStateWithLifecycle()
    val session = vm.session
    val c = MaterialTheme.colorScheme
    val dark = c.surface.luminance() < 0.5f
    val all = entries?.takeIf { shown == range }
    val people = all.orEmpty().map { it.userId }.distinct()
    val members = session?.relationship?.members.orEmpty()
    fun isSub(id: String) = members.firstOrNull { it.userId == id }?.role == app.obey.api.Role.Submissive
    val hasSub = people.any(::isSub)
    fun color(id: String, i: Int) = if (isSub(id) || (!hasSub && i == 0)) c.primary else if (dark) app.obey.ui.theme.WarmPlanDomDark else app.obey.ui.theme.WarmPlanDom
    Panel("Mood", onDismiss) {
        Chips(range, MOOD_RANGES) { range = it }
        when {
            all == null -> LoadingBox()
            all.isEmpty() -> EmptyState(Icons.AutoMirrored.Outlined.ShowChart, "No moods in this stretch")
            else -> {
                val end = System.currentTimeMillis()
                val start = end - range * 86_400_000L
                androidx.compose.foundation.Canvas(androidx.compose.ui.Modifier.fillMaxWidth().height(160.dp)) {
                    val w = size.width
                    val h = size.height
                    fun x(iso: String) = 4f + ((app.obey.ui.common.parseInstant(iso).toEpochMilli() - start).toFloat() / (end - start)) * (w - 8f)
                    fun y(m: Int) = 8f + ((5 - m) / 4f) * (h - 16f)
                    people.forEachIndexed { i, id ->
                        val pts = all.filter { it.userId == id }.sortedBy { it.at }
                        val col = color(id, i)
                        if (pts.size == 1) {
                            drawCircle(col, 4.dp.toPx(), androidx.compose.ui.geometry.Offset(x(pts[0].at), y(pts[0].mood)), style = androidx.compose.ui.graphics.drawscope.Stroke(2.5.dp.toPx()))
                        } else {
                            val path = androidx.compose.ui.graphics.Path()
                            pts.forEachIndexed { j, p -> if (j == 0) path.moveTo(x(p.at), y(p.mood)) else path.lineTo(x(p.at), y(p.mood)) }
                            drawPath(path, col, style = androidx.compose.ui.graphics.drawscope.Stroke(2.5.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round))
                        }
                    }
                }
                androidx.compose.foundation.layout.Row(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(16.dp)) {
                    people.forEachIndexed { i, id ->
                        androidx.compose.foundation.layout.Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically, horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(6.dp)) {
                            Box(Modifier.size(10.dp).clip(MaterialTheme.shapes.extraSmall).background(color(id, i)))
                            Text(if (id == session?.userId) "You" else session?.nameOf(id).orEmpty(), style = app.obey.ui.kit.KitType.meta, color = c.outline)
                        }
                    }
                }
                val counts = IntArray(5).also { a -> all.forEach { a[(it.mood - 1).coerceIn(0, 4)]++ } }
                val usual = app.obey.ui.common.MOOD_LABELS[counts.indices.maxBy { counts[it] }].lowercase()
                val zone = java.time.ZoneId.systemDefault()
                val lowDays = all.filter { it.mood <= 2 }.map { it.userId + ":" + app.obey.ui.common.parseInstant(it.at).atZone(zone).toLocalDate() }.toSet().size
                androidx.compose.foundation.layout.Row(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(12.dp)) {
                    listOf(usual to "most days", "$lowDays" to "low days").forEach { (v, l) ->
                        Box(Modifier.weight(1f)) {
                            app.obey.ui.kit.Rows(inset = false) {
                                androidx.compose.foundation.layout.Column(Modifier.padding(vertical = 16.dp)) {
                                    Text(v, style = app.obey.ui.kit.KitType.panelTitle, color = c.onSurface)
                                    Text(l, style = app.obey.ui.kit.KitType.rowSub, color = c.outline)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
