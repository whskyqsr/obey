package app.obey.ui.limits

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.HelpOutline
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.ThumbUp
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.FrontHand
import androidx.compose.material.icons.outlined.IosShare
import androidx.compose.material.icons.outlined.ThumbUp
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.obey.api.LimitItem
import app.obey.api.LimitSides
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.Load
import app.obey.ui.common.LoadingBox
import app.obey.ui.kit.Chips
import app.obey.ui.kit.Field
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.KitType
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.Panel
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.RowDivider
import app.obey.ui.kit.Rows
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.kit.warn
import androidx.compose.material.icons.outlined.Check

/** Round 3's five answers as icons: heart, thumbs up, question, raised hand, block. */
private data class Mark(val filled: ImageVector, val outlined: ImageVector)

private fun markOf(r: Rating) = when (r) {
    Rating.Love -> Mark(Icons.Filled.Favorite, Icons.Outlined.FavoriteBorder)
    Rating.Like -> Mark(Icons.Filled.ThumbUp, Icons.Outlined.ThumbUp)
    Rating.Curious -> Mark(Icons.AutoMirrored.Outlined.HelpOutline, Icons.AutoMirrored.Outlined.HelpOutline)
    Rating.Soft -> Mark(Icons.Outlined.FrontHand, Icons.Outlined.FrontHand)
    Rating.Hard -> Mark(Icons.Outlined.Block, Icons.Outlined.Block)
}

@Composable
private fun toneOf(r: Rating): Color {
    val c = MaterialTheme.colorScheme
    return when (r) {
        Rating.Love -> c.primary
        Rating.Like -> c.primary.copy(alpha = 0.6f)
        Rating.Curious -> c.outline
        Rating.Soft -> c.warn
        Rating.Hard -> c.error
    }
}

/** An answer in the results: its icon in its colour; no answer is a short grey dash. */
@Composable
internal fun WarmRatingIcon(rating: String?, size: Dp = 20.dp) {
    val r = Rating.of(rating)
    val m = Modifier.semantics { contentDescription = r?.label ?: "Not answered" }
    if (r == null) {
        Box(m.size(size), contentAlignment = Alignment.Center) { Box(Modifier.size(width = size * 0.5f, height = 2.dp).clip(CircleShape).background(MaterialTheme.colorScheme.outlineVariant)) }
    } else {
        Icon(markOf(r).filled, null, m.size(size), tint = toneOf(r))
    }
}

/** The key, on one line. */
@Composable
private fun WarmKey() {
    Row(Modifier.fillMaxWidth().padding(horizontal = PageGutter + 4.dp), horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
        Rating.entries.forEach { r ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                WarmRatingIcon(r.key, 14.dp)
                Text(r.label, style = KitType.meta, color = MaterialTheme.colorScheme.outline, maxLines = 1, softWrap = false)
            }
        }
    }
}

/**
 * Round 3 Limits results (board 085): a status line, Start / Carry on / Review, tabs Yes / Maybe / No / All with counts,
 * then a card of rows with your icon and your partner's, and the key on one line.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun WarmLimitsResults(
    state: Load<*>,
    snackbar: SnackbarHostState,
    status: String?,
    startLabel: String?,
    onStart: () -> Unit,
    both: Boolean,
    partnerName: String?,
    rows: List<LimitRow>,
    answered: List<LimitRow>,
    counts: Map<Verdict, Int>,
    tab: String,
    onTab: (String) -> Unit,
    finished: Boolean,
    onOpen: (String?) -> Unit,
    onShare: (() -> Unit)?,
    onRetry: () -> Unit,
) {
    Scaffold(
        topBar = {
            app.obey.ui.common.PageHeader("Limits", sub = status) {
                if (onShare != null) IconButton(onClick = onShare) { Icon(Icons.Outlined.IosShare, "Save as an image") }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(state.message, onRetry, Modifier.padding(padding))
            is Load.Ready -> Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) {
                if (startLabel != null) Box(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp)) { PrimaryButton(startLabel, onStart) }
                if (both) Box(Modifier.padding(horizontal = PageGutter).padding(bottom = 16.dp)) {
                    Chips(tab, Verdict.entries.map { it.name to "${it.label} ${counts[it]}" } + ("All" to "All ${answered.size}"), onTab)
                }
                val shown = if (!both || tab == "All") answered else rows.filter { verdict(it)?.name == tab }
                if (shown.isNotEmpty()) {
                    // Column heads over the icons: You, then your partner.
                    Row(Modifier.fillMaxWidth().padding(horizontal = PageGutter + 16.dp).padding(bottom = 8.dp)) {
                        Spacer(Modifier.weight(1f))
                        (listOf("You") + listOfNotNull(if (both) partnerName else null)).forEach { n ->
                            Text(n, style = KitType.group, color = MaterialTheme.colorScheme.outline, maxLines = 1, textAlign = TextAlign.Center, modifier = Modifier.width(48.dp))
                        }
                    }
                    Rows {
                        shown.forEachIndexed { i, r ->
                            if (i > 0) RowDivider()
                            Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable { onOpen(r.item.key) }.padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(r.text, style = KitType.row, color = MaterialTheme.colorScheme.onSurface)
                                    listOfNotNull(
                                        r.mine?.note?.takeIf { it.isNotEmpty() }?.let { "You: \u201C$it\u201D" },
                                        r.theirs?.note?.takeIf { it.isNotEmpty() && both }?.let { "$partnerName: \u201C$it\u201D" },
                                    ).forEach { Text(it, style = KitType.rowSub, color = MaterialTheme.colorScheme.outline) }
                                }
                                listOf(r.mine, r.theirs).take(if (both) 2 else 1).forEach { a -> Box(Modifier.width(48.dp), contentAlignment = Alignment.Center) { WarmRatingIcon(a?.rating) } }
                            }
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    WarmKey()
                }
                Row(Modifier.padding(horizontal = PageGutter).padding(top = 20.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    if (finished) TextAction("Change your answers", { onOpen(null) })
                }
            }
        }
    }
}

/**
 * One item while filling in (board 084): its category and name, then a card for each side with the five answers as round
 * icon buttons and their labels; Previous, then Next or Skip.
 */
@Composable
internal fun WarmItemStep(
    item: LimitItem,
    answers: LimitSides,
    sides: List<String>,
    optional: String?,
    partnerName: String?,
    onRate: (side: String, rating: String?) -> Unit,
    onNote: (side: String) -> Unit,
    onPrevious: (() -> Unit)?,
    onNext: () -> Unit,
) {
    val c = MaterialTheme.colorScheme
    val rated = answers.dom[item.key]?.rating != null || answers.sub[item.key]?.rating != null
    Text(item.category.uppercase(), style = KitType.group, color = c.primary, modifier = Modifier.padding(top = 24.dp))
    Text(item.title, style = KitType.pageTitle, color = c.onSurface, modifier = Modifier.padding(top = 4.dp, bottom = 16.dp))
    sides.forEach { side ->
        val a = answers[side][item.key]
        val said = limitSentence(if (side == "dom") item.sentences.dom else item.sentences.sub, partnerName)
        Rows(inset = false, modifier = Modifier.padding(bottom = 12.dp)) {
            Column(Modifier.padding(vertical = 16.dp)) {
                if (side == optional) Text("The other way round · optional", style = KitType.meta, color = c.outline)
                Text(said, style = KitType.row, color = c.onSurface)
                Row(Modifier.padding(top = 14.dp).fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Rating.entries.forEach { r ->
                        val on = a?.rating == r.key
                        Column(
                            Modifier.width(56.dp).selectable(selected = on, role = Role.RadioButton) { onRate(side, if (on) null else r.key) },
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Box(
                                Modifier.size(48.dp).clip(CircleShape)
                                    .then(if (on) Modifier.background(c.primary) else Modifier.border(1.dp, c.outlineVariant, CircleShape)),
                                contentAlignment = Alignment.Center,
                            ) {
                                val m = markOf(r)
                                Icon(if (on) m.filled else m.outlined, null, Modifier.size(22.dp), tint = if (on) c.onPrimary else toneOf(r))
                            }
                            Text(r.label, style = KitType.meta, color = c.onSurfaceVariant, maxLines = 1, softWrap = false, modifier = Modifier.padding(top = 6.dp))
                        }
                    }
                }
                a?.note?.takeIf { it.isNotEmpty() }?.let { Text("\u201C$it\u201D", style = KitType.rowSub, color = c.outline, modifier = Modifier.padding(top = 10.dp)) }
                Box(Modifier.padding(top = 8.dp)) { TextAction(if (a?.note.isNullOrEmpty()) "Add a note" else "Change the note", { onNote(side) }) }
            }
        }
    }
    Row(Modifier.padding(top = 8.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        onPrevious?.let { GhostButton("Previous", it) }
        Spacer(Modifier.weight(1f))
        GhostButton(if (rated) "Next" else "Skip", onNext)
    }
}

/** A note on one side of an item, in a Panel. */
@Composable
internal fun WarmNotePanel(title: String, initial: String, onDismiss: () -> Unit, onSave: (String) -> Unit) {
    var note by remember { mutableStateOf(initial) }
    Panel(title, onDismiss, footer = { PrimaryButton("Save", { onSave(note.trim()) }) }) {
        Field("Note") { TextInput(note, { note = it.take(500) }, "Note", lines = 2, placeholder = "Only soft ones, and not for long") }
    }
}

/** Adding your own item, in a Panel: what, and a category from a list of rows. */
@Composable
internal fun WarmAddPanel(busy: Boolean, onDismiss: () -> Unit, onAdd: (category: String, title: String) -> Unit) {
    var title by remember { mutableStateOf("") }
    var category by remember { mutableStateOf(LIMIT_CATEGORIES.last()) }
    Panel("Add your own", onDismiss, footer = { PrimaryButton("Add", { onAdd(category, title.trim()) }, enabled = title.isNotBlank() && !busy) }) {
        Field("What") { TextInput(title, { title = it.take(80) }, "What") }
        Field("Category") {
            Rows(inset = false) {
                LIMIT_CATEGORIES.forEachIndexed { i, cat ->
                    if (i > 0) RowDivider()
                    ListRow(cat, onClick = { category = cat }, trailing = { if (category == cat) Icon(Icons.Outlined.Check, null, tint = MaterialTheme.colorScheme.primary) })
                }
            }
        }
    }
}
