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
internal fun toneOf(r: Rating): Color {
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
    val dirty = app.obey.ui.kit.rememberDirty(note)
    Panel(title, onDismiss, footer = { PrimaryButton("Save", { onSave(note.trim()) }) }, dirty = dirty) {
        Field("Note") { TextInput(note, { note = it.take(500) }, "Note", lines = 2, placeholder = "Only soft ones, and not for long") }
    }
}

/** Adding your own item, in a Panel: what, and a category from a list of rows. */
@Composable
internal fun WarmAddPanel(busy: Boolean, onDismiss: () -> Unit, onAdd: (category: String, title: String) -> Unit) {
    var title by remember { mutableStateOf("") }
    var category by remember { mutableStateOf(LIMIT_CATEGORIES.last()) }
    val dirty = app.obey.ui.kit.rememberDirty(title, category)
    Panel("Add your own", onDismiss, footer = { PrimaryButton("Add", { onAdd(category, title.trim()) }, enabled = title.isNotBlank() && !busy) }, dirty = dirty) {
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

/** After changing Your limits: which dynamics to update too. Finished ones start off, since the partner would see the change. */
@Composable
internal fun WarmUpdatePanel(matches: List<app.obey.api.LimitProfileMatch>, changes: Int, busy: Boolean, onDismiss: () -> Unit, onApply: (List<String>) -> Unit) {
    var picked by remember(matches) { mutableStateOf(matches.filter { !it.finished }.map { it.relationshipId }.toSet()) }
    Panel(
        "Update them too?",
        onDismiss,
        footer = {
            PrimaryButton("Update", { onApply(picked.toList()) }, enabled = picked.isNotEmpty(), busy = busy)
            app.obey.ui.kit.GhostButton("Not now", onDismiss)
        },
    ) {
        Text("You changed $changes ${if (changes == 1) "answer" else "answers"}.", style = KitType.rowSub, color = MaterialTheme.colorScheme.outline)
        app.obey.ui.kit.SwitchRows {
            matches.sortedBy { it.finished }.forEach { m ->
                app.obey.ui.kit.SwitchRow(m.name, m.relationshipId in picked, { on -> picked = if (on) picked + m.relationshipId else picked - m.relationshipId }, sub = "${m.differ} differ${if (m.finished) " · finished" else ""}")
            }
        }
    }
}

/** Each answer's filled Material Symbols Rounded icon (viewBox 0 -960 960 960), for the saved image. Same as the web. */
internal val RATING_ICON_PATHS: Map<Rating, String> = mapOf(
    Rating.Love to "M451.5-152q-14.5-5-25.5-16l-69-63q-106-97-191.5-192.5T80-634q0-94 63-157t157-63q53 0 100 22.5t80 61.5q33-39 80-61.5T660-854q94 0 157 63t63 157q0 115-85 211T602-230l-68 62q-11 11-25.5 16t-28.5 5q-14 0-28.5-5Z",
    Rating.Like to "M840-640q32 0 56 24t24 56v80q0 7-1.5 15t-4.5 15L794-168q-9 20-30 34t-44 14H400q-33 0-56.5-23.5T320-200v-407q0-16 6.5-30.5T344-663l217-216q15-14 35.5-17t39.5 7q19 10 27.5 28t3.5 37l-45 184h218ZM160-120q-33 0-56.5-23.5T80-200v-360q0-33 23.5-56.5T160-640q33 0 56.5 23.5T240-560v360q0 33-23.5 56.5T160-120Z",
    Rating.Curious to "M513.5-254.5Q528-269 528-290t-14.5-35.5Q499-340 478-340t-35.5 14.5Q428-311 428-290t14.5 35.5Q457-240 478-240t35.5-14.5ZM480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm4-572q25 0 43.5 16t18.5 40q0 22-13.5 39T502-525q-23 20-40.5 44T444-427q0 14 10.5 23.5T479-394q15 0 25.5-10t13.5-25q4-21 18-37.5t30-31.5q23-22 39.5-48t16.5-58q0-51-41.5-83.5T484-720q-38 0-72.5 16T359-655q-7 12-4.5 25.5T368-609q14 8 29 5t25-17q11-15 27.5-23t34.5-8Z",
    Rating.Soft to "M259-139q-99-99-99-241v-380q0-17 11.5-28.5T200-800q17 0 28.5 11.5T240-760v240h80v-320q0-17 11.5-28.5T360-880q17 0 28.5 11.5T400-840v320h80v-360q0-17 11.5-28.5T520-920q17 0 28.5 11.5T560-880v360h80v-280q0-17 11.5-28.5T680-840q17 0 28.5 11.5T720-800v230q-29 21-44.5 53T660-450v50h-50q-63 0-106.5 43.5T460-250v50q0 13 8.5 21.5T490-170q13 0 21.5-8.5T520-200v-50q0-38 26-64t64-26h70q17 0 28.5-11.5T720-380v-70q0-38 26-64t64-26q13 0 21.5 8.5T840-510v130q0 142-99 241T500-40q-142 0-241-99Z",
    Rating.Hard to "M324-111.5Q251-143 197-197t-85.5-127Q80-397 80-480t31.5-156Q143-709 197-763t127-85.5Q397-880 480-880t156 31.5Q709-817 763-763t85.5 127Q880-563 880-480t-31.5 156Q817-251 763-197t-127 85.5Q563-80 480-80t-156-31.5ZM677-227q16-12 30-26t26-30L283-733q-16 12-30 26t-26 30l450 450Z",
)
