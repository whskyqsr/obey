package app.obey.ui.rules

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Assignment
import androidx.compose.material.icons.outlined.AssignmentLate
import androidx.compose.material.icons.outlined.FactCheck
import androidx.compose.material.icons.outlined.Gavel
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import app.obey.api.Protocol
import app.obey.api.Rule
import app.obey.api.RuleInput
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.Load
import app.obey.ui.common.LoadingBox
import app.obey.ui.common.ReorderableList
import app.obey.ui.kit.Chips
import app.obey.ui.kit.Confirm
import app.obey.ui.kit.EmptyState
import app.obey.ui.kit.Field
import app.obey.ui.kit.KitType
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.Panel
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.RowButton
import app.obey.ui.kit.RowValue
import app.obey.ui.kit.Rows
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.kit.ToggleView
import app.obey.ui.kit.ViewToggle
import app.obey.ui.notes.MarkdownPreview
import app.obey.ui.protocols.ProtocolsData

private enum class RulesView { Rules, Protocols }

private val VIEWS = ToggleView(RulesView.Rules, Icons.Outlined.Gavel, "Rules") to ToggleView(RulesView.Protocols, Icons.Outlined.Assignment, "Protocols")

/**
 * Round 3 Rules (board 072): numbered rules straight on the page, category chips, "Broken this month", and the editor
 * in a Panel. The header has the broken-rules log and the switch to Protocols.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun WarmRules(
    state: Load<List<Rule>>,
    protocols: Map<String, List<Protocol>>,
    showProtocols: Boolean,
    broken: Int?,
    canManage: Boolean,
    snackbar: SnackbarHostState,
    onOpenProtocol: (String) -> Unit,
    onOpenLog: () -> Unit,
    onProtocols: (() -> Unit)?,
    onRetry: () -> Unit,
    onSave: (Rule?, RuleInput) -> Unit,
    onDelete: (Rule) -> Unit,
    onReorder: (List<Rule>) -> Unit,
) {
    var editing by remember { mutableStateOf<Rule?>(null) }
    var adding by remember { mutableStateOf(false) }
    var sorting by remember { mutableStateOf(false) }
    var category by remember { mutableStateOf("") }

    Scaffold(
        topBar = {
            app.obey.ui.common.PageHeader(if (sorting) "Reorder rules" else "Rules") {
                if (sorting) {
                    RowButton("Done", { sorting = false })
                } else {
                    IconButton(onClick = onOpenLog) { Icon(Icons.Outlined.AssignmentLate, "Broken rules") }
                    if (onProtocols != null) ViewToggle(RulesView.Rules, VIEWS) { onProtocols() }
                }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(state.message, onRetry, Modifier.padding(padding))
            is Load.Ready -> {
                val rules = state.value
                val number = rules.withIndex().associate { (i, r) -> r.id to i + 1 }
                if (sorting) {
                    ReorderableList(rules, key = { it.id }, enabled = true, onReorder = onReorder, modifier = Modifier.padding(padding).fillMaxSize()) { r, i, handle ->
                        Row(Modifier.fillMaxWidth().padding(horizontal = PageGutter - 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            handle?.invoke()
                            RuleText(r, i + 1, showCategory = true, modifier = Modifier.weight(1f).padding(vertical = 12.dp))
                        }
                    }
                    return@Scaffold
                }
                val categories = rules.mapNotNull { it.category?.takeIf(String::isNotBlank) }.distinct().sorted()
                val shown = rules.filter { category.isEmpty() || it.category == category }
                LazyColumn(Modifier.padding(padding).fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
                    if (categories.isNotEmpty()) item(key = "cats") {
                        Box(Modifier.padding(horizontal = PageGutter).padding(bottom = 16.dp)) {
                            Chips(category, listOf("" to "All") + categories.map { it to it }) { category = it }
                        }
                    }
                    if (rules.isEmpty()) item(key = "empty") {
                        EmptyState(Icons.Outlined.Gavel, "No rules yet", action = if (canManage) ({ RowButton("Add one", { adding = true }) }) else null)
                    }
                    // Board 072: the rules sit on the page as a numbered list, not in a card.
                    itemsIndexed(shown, key = { _, r -> r.id }) { i, r ->
                        Column(Modifier.padding(horizontal = PageGutter)) {
                            Column(
                                Modifier.fillMaxWidth().then(if (canManage) Modifier.clickable { editing = r } else Modifier).padding(vertical = 12.dp),
                            ) {
                                RuleText(r, number[r.id] ?: 0, showCategory = category.isEmpty())
                                if (showProtocols) protocols[r.id].orEmpty().forEach { p -> ProtocolLink(p) { onOpenProtocol(p.id) } }
                            }
                            if (i < shown.lastIndex) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                        }
                    }
                    if (canManage && rules.isNotEmpty()) item(key = "actions") {
                        Row(Modifier.padding(horizontal = PageGutter).padding(top = 4.dp, bottom = 24.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            TextAction("Add a rule", { adding = true })
                            if (rules.size > 1) TextAction("Reorder", { category = ""; sorting = true })
                        }
                    }
                    if (rules.isNotEmpty() && broken != null) item(key = "broken") {
                        if (!canManage) Spacer(Modifier.height(16.dp))
                        Rows {
                            ListRow(
                                "Broken this month",
                                lead = { Icon(Icons.Outlined.AssignmentLate, null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant) },
                                trailing = { RowValue("$broken") },
                                chevron = true,
                                onClick = onOpenLog,
                            )
                        }
                    }
                }
            }
        }
    }

    if (adding || editing != null) {
        RuleEditorPanel(editing, defaultCategory = category, onDismiss = { adding = false; editing = null }, onSave = { input -> onSave(editing, input); adding = false; editing = null }, onDelete = { r -> onDelete(r); editing = null })
    }
}

@Composable
private fun RuleText(r: Rule, n: Int, showCategory: Boolean, modifier: Modifier = Modifier) {
    val c = MaterialTheme.colorScheme
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("$n", style = KitType.row, color = c.primary, modifier = Modifier.width(20.dp))
        Column(Modifier.weight(1f)) {
            Text(r.title, style = KitType.row, color = c.onSurface)
            val sub = listOfNotNull(if (showCategory) r.category?.takeIf(String::isNotBlank) else null, r.bodyMd.takeIf(String::isNotBlank)).joinToString(" · ")
            if (sub.isNotEmpty()) Text(sub, style = KitType.rowSub, color = c.outline)
        }
    }
}

@Composable
private fun ProtocolLink(p: Protocol, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.padding(start = 32.dp, top = 4.dp).clickable(onClick = onClick), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Icon(Icons.Outlined.Assignment, null, Modifier.size(16.dp), tint = c.outline)
        Text(
            buildAnnotatedString {
                append("Protocol: ")
                withStyle(SpanStyle(color = c.primary, fontWeight = FontWeight.SemiBold)) { append(p.title) }
            },
            style = KitType.rowSub,
            color = c.outline,
        )
    }
}

/** The rule form in a Panel: the rule, its details and a category; Delete under Save. */
@Composable
private fun RuleEditorPanel(rule: Rule?, defaultCategory: String, onDismiss: () -> Unit, onSave: (RuleInput) -> Unit, onDelete: (Rule) -> Unit) {
    var title by remember(rule) { mutableStateOf(rule?.title.orEmpty()) }
    var body by remember(rule) { mutableStateOf(rule?.bodyMd.orEmpty()) }
    var category by remember(rule) { mutableStateOf(rule?.category ?: defaultCategory) }
    var confirmDelete by remember { mutableStateOf(false) }
    val dirty = app.obey.ui.kit.rememberDirty(title, body, category)
    Panel(
        if (rule == null) "New rule" else "Edit rule",
        onDismiss,
        footer = {
            PrimaryButton("Save", { onSave(RuleInput(title.trim(), body, category.trim().ifEmpty { null })) }, enabled = title.isNotBlank())
            if (rule != null) TextAction("Delete this rule", { confirmDelete = true }, danger = true)
        }, dirty = dirty,
    ) {
        Field("Rule") { TextInput(title, { title = it.take(200) }, "Rule") }
        Field("Details") { TextInput(body, { body = it.take(5000) }, "Details", lines = 3, placeholder = "Optional") }
        Field("Category") { TextInput(category, { category = it.take(60) }, "Category", placeholder = "Optional") }
    }
    if (confirmDelete && rule != null) {
        Confirm("Delete this rule?", "Delete", onConfirm = { confirmDelete = false; onDelete(rule) }, onDismiss = { confirmDelete = false }, danger = true)
    }
}

/**
 * Round 3 Protocols (board 073): each protocol as a card with its full text and the rule it spells out; tap opens it.
 * A Dominant adds one or reorders from the actions under the list.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun WarmProtocols(
    state: Load<ProtocolsData>,
    showRules: Boolean,
    canManage: Boolean,
    snackbar: SnackbarHostState,
    onOpen: (String) -> Unit,
    onNew: () -> Unit,
    onOpenLog: () -> Unit,
    onRules: (() -> Unit)?,
    onRetry: () -> Unit,
    onReorder: (List<Protocol>) -> Unit,
) {
    var sorting by remember { mutableStateOf(false) }
    Scaffold(
        topBar = {
            app.obey.ui.common.PageHeader(if (sorting) "Reorder protocols" else "Protocols") {
                if (sorting) RowButton("Done", { sorting = false })
                else if (onRules != null) ViewToggle(RulesView.Protocols, VIEWS) { onRules() }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(state.message, onRetry, Modifier.padding(padding))
            is Load.Ready -> {
                val rules = if (showRules) state.value.rules else emptyList()
                val list = state.value.protocols
                if (sorting) {
                    ReorderableList(list, key = { it.id }, enabled = true, onReorder = onReorder, modifier = Modifier.padding(padding).fillMaxSize()) { p, _, handle ->
                        Row(Modifier.fillMaxWidth().padding(horizontal = PageGutter - 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            handle?.invoke()
                            Text(p.title, style = KitType.row, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f).padding(vertical = 16.dp))
                        }
                    }
                    return@Scaffold
                }
                LazyColumn(Modifier.padding(padding).fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
                    if (list.isEmpty()) item(key = "empty") {
                        EmptyState(Icons.Outlined.FactCheck, "No protocols yet", action = if (canManage) ({ RowButton("Add one", onNew) }) else null)
                    }
                    itemsIndexed(list, key = { _, p -> p.id }) { _, p ->
                        val ruleIndex = rules.indexOfFirst { it.id == p.ruleId }
                        Box(Modifier.padding(bottom = 12.dp)) {
                            Rows(Modifier.clickable { onOpen(p.id) }) {
                                Column(Modifier.padding(vertical = 16.dp)) {
                                    Text(p.title, style = KitType.panelTitle, color = MaterialTheme.colorScheme.onSurface)
                                    if (ruleIndex >= 0) Text("Rule ${ruleIndex + 1} · ${rules[ruleIndex].title}", style = KitType.rowSub, color = MaterialTheme.colorScheme.outline, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                                    if (p.bodyMd.isNotBlank()) MarkdownPreview(p.bodyMd, onToggleCheck = null, modifier = Modifier.fillMaxWidth().padding(top = 6.dp))
                                }
                            }
                        }
                    }
                    if (canManage && list.isNotEmpty()) item(key = "actions") {
                        Row(Modifier.padding(horizontal = PageGutter).padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            TextAction("Add a protocol", onNew)
                            if (list.size > 1) TextAction("Reorder", { sorting = true })
                        }
                    }
                }
            }
        }
    }
}
