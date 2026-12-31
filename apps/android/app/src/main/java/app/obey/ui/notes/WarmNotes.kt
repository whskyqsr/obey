package app.obey.ui.notes

import androidx.compose.foundation.layout.Box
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
                                    journalExcerptWarm(n),
                                    sub = listOfNotNull(
                                        journalDayWarm(n.createdAt),
                                        n.mood?.let { m -> moods.firstOrNull { it.first == m }?.second?.lowercase() },
                                        author,
                                        reply?.takeIf { it.isNotBlank() }?.let { "$it replied" },
                                    ).joinToString(" · "),
                                    lead = if (n.visibility == NoteVisibility.Private) ({ Icon(Icons.Outlined.Lock, "Private", Modifier.size(20.dp), tint = MaterialTheme.colorScheme.outline) }) else null,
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

    if (chart) Panel("Mood", { chart = false }) { app.obey.ui.common.MoodCard(Modifier) }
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
