package app.obey.ui.kits

import android.content.Intent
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.BookmarkAdd
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.IosShare
import androidx.compose.material.icons.outlined.LinkOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.api.ApplyKitResult
import app.obey.api.Kit
import app.obey.api.KitInput
import app.obey.api.KitItem
import app.obey.api.Role
import app.obey.data.Session
import app.obey.ui.common.Load
import app.obey.ui.common.BackLink
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.LoadingBox
import app.obey.ui.common.LocalFeatures
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.PageHeader
import app.obey.ui.kit.Check
import app.obey.ui.kit.Chips
import app.obey.ui.kit.Confirm
import app.obey.ui.kit.EmptyState
import app.obey.ui.kit.Field
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.Group
import app.obey.ui.kit.KitType
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.Panel
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.RowDivider
import app.obey.ui.kit.Rows
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

/*
 * Kits, round 3 (boards 103, 104). Starter kits and your own as rows, then a field for a shared link or code. A kit
 * opens with who its tasks are for, its items ticked, and one button to add them. Same as the web's screens/KitsScreen.
 */

/** "6 tasks · 3 rules" */
private fun warmCounts(items: List<KitItem>) =
    ORDER.mapNotNull { k -> items.count { it.kind == k }.takeIf { it > 0 }?.let { plural(it, k) } }.joinToString(" · ")

@Composable
private fun TickRow(on: Boolean, title: String, sub: String?, locked: Boolean = false, onChange: (Boolean) -> Unit) =
    ListRow(
        title = title,
        sub = sub,
        lead = { Check(on) },
        trailing = {},
        onClick = if (locked) null else ({ onChange(!on) }),
        label = "${if (on) "Untick" else "Tick"} $title",
    )

@Composable
private fun KitScaffold(
    title: String,
    sub: String? = null,
    navigation: @Composable () -> Unit = { app.obey.ui.common.MenuButton() },
    snackbar: SnackbarHostState,
    actions: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit = {},
    content: @Composable () -> Unit,
) {
    Scaffold(topBar = { PageHeader(title, sub, navigation = navigation, actions = actions) }, snackbarHost = { SnackbarHost(snackbar) }) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) { content() }
    }
}

@Composable
fun WarmKitsScreen(onAdded: (ApplyKitResult) -> Unit, onOpenKit: (String) -> Unit, onNewKit: () -> Unit, onOpenShared: (String) -> Unit, vm: KitsViewModel) {
    val state by vm.state.collectAsStateWithLifecycle()
    val mine by vm.mine.collectAsStateWithLifecycle()
    val added by vm.added.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    LaunchedEffect(added) { added?.let(onAdded) }
    var open by remember { mutableStateOf<app.obey.api.StarterKit?>(null) }
    var text by rememberSaveable { mutableStateOf("") }
    val session = vm.session
    val code = shareCodeFrom(text)

    if (session == null || !session.canManage) {
        KitScaffold("Kits", snackbar = snackbar) { Group { EmptyState(Icons.Outlined.Inventory2, "Kits are for your Dominant") } }
        return
    }
    KitScaffold("Kits", snackbar = snackbar, actions = { IconButton(onClick = onNewKit) { Icon(Icons.Outlined.Add, "New kit") } }) {
        when (val s = state) {
            Load.Loading -> LoadingBox()
            is Load.Failed -> ErrorBox(s.message, vm::refresh)
            is Load.Ready -> {
                Group("Starter kits") {
                    usable(s.value).forEachIndexed { i, k ->
                        if (i > 0) RowDivider()
                        ListRow(k.title, warmCounts(k.items), onClick = { open = k })
                    }
                }
                val own = (mine as? Load.Ready)?.value.orEmpty()
                if (own.isNotEmpty()) {
                    Group("Yours") {
                        own.forEach { k ->
                            ListRow(k.title, listOfNotNull(warmCounts(k.items), if (k.shareCode != null) "shared" else null).joinToString(" · "), onClick = { onOpenKit(k.id) })
                        }
                    }
                }
                Box(Modifier.padding(horizontal = PageGutter)) {
                    Field("Add from a link or code") {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(Modifier.weight(1f)) { TextInput(text, { text = it.take(200) }, "Add from a link or code", placeholder = "fealty.me/kit/… or code") }
                            if (code != null) GhostButton("Open", { onOpenShared(code) }, label = "Open the kit")
                        }
                    }
                }
            }
        }
    }
    open?.let { k ->
        Panel(k.title, onDismiss = { open = null }) {
            AddKit(k.description, k.items, session, busy) { items, who -> vm.apply(KitSource.Saved(k.id), items, who); open = null }
        }
    }
}

/** Who the tasks are for, the kit's items ticked, and the button that adds what's ticked (board 104). */
@Composable
private fun AddKit(description: String, kitItems: List<KitItem>, session: Session, busy: Boolean, onAdd: (List<String>, String?) -> Unit) {
    val me = session.userId
    val items = sorted(usableItems(kitItems, LocalFeatures.current))
    val people = session.partners.sortedBy { if (it.role == Role.Submissive) 0 else 1 } + session.relationship?.members.orEmpty().filter { it.userId == me }
    var picked by remember(kitItems) { mutableStateOf(items.map { it.key }.toSet()) }
    var assignee by remember { mutableStateOf(people.firstOrNull()?.userId ?: me) }
    val chosen = items.filter { it.key in picked }
    val hasTasks = chosen.any { it.kind == "task" }
    fun toggle(i: KitItem, on: Boolean) {
        val n = picked.toMutableSet()
        if (on) n += i.key else n -= i.key
        // A protocol goes with the rule it spells out; a task with its reward and consequence.
        if (!on) items.filter { i.key in listOf(it.ruleKey, it.consequenceKey, it.rewardKey) }.forEach { n -= it.key }
        if (on) listOfNotNull(i.ruleKey, i.consequenceKey, i.rewardKey).filter { k -> items.any { it.key == k } }.forEach { n += it }
        picked = n
    }
    Column(verticalArrangement = Arrangement.spacedBy(20.dp)) {
        if (description.isNotBlank()) Text(description, style = KitType.rowSub, color = MaterialTheme.colorScheme.outline)
        if (people.size > 1 && items.any { it.kind == "task" }) {
            Chips(assignee, people.map { it.userId to if (it.userId == me) "For me" else "For ${it.displayName}" }) { assignee = it }
        }
        Rows(inset = false) { items.forEach { i -> TickRow(i.key in picked, i.title, i.summary(items)) { toggle(i, it) } } }
        PrimaryButton("Add ${chosen.size}", { onAdd(chosen.map { it.key }, if (hasTasks) assignee else null) }, enabled = chosen.isNotEmpty(), busy = busy)
    }
}

/** One of your own kits: add it, share it, rename or trim it. */
@Composable
fun WarmKitScreen(kitId: String, onBack: () -> Unit, onAdded: (ApplyKitResult) -> Unit, vm: KitsViewModel) {
    val mine by vm.mine.collectAsStateWithLifecycle()
    val added by vm.added.collectAsStateWithLifecycle()
    val deleted by vm.deleted.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    LaunchedEffect(added) { added?.let(onAdded) }
    LaunchedEffect(deleted) { if (deleted) onBack() }
    var panel by remember { mutableStateOf<String?>(null) }
    val kit = (mine as? Load.Ready)?.value?.firstOrNull { it.id == kitId }
    val session = vm.session
    val saved = kit?.let { k -> runCatching { OffsetDateTime.parse(k.createdAt).toLocalDate().format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)) }.getOrNull() }

    KitScaffold(
        title = kit?.title ?: "Kit",
        sub = kit?.let { listOfNotNull(saved?.let { "Saved $it" }, if (it.shareCode != null) "shared" else null).joinToString(" · ") },
        navigation = { BackLink("Kits", onBack) },
        snackbar = snackbar,
        actions = {
            if (kit != null) {
                IconButton(onClick = { panel = "share" }) { Icon(Icons.Outlined.IosShare, "Share") }
                IconButton(onClick = { panel = "edit" }) { Icon(Icons.Outlined.Edit, "Edit") }
            }
        },
    ) {
        when (val s = mine) {
            Load.Loading -> LoadingBox()
            is Load.Failed -> ErrorBox(s.message, vm::refresh)
            is Load.Ready -> if (kit == null) {
                Group { EmptyState(Icons.Outlined.Inventory2, "Kit not found") }
            } else {
                Column(Modifier.padding(horizontal = PageGutter)) {
                    if (session != null && session.canManage) {
                        AddKit(kit.description, kit.items, session, busy) { items, who -> vm.apply(KitSource.Saved(kit.id), items, who) }
                    } else {
                        Rows(inset = false) { sorted(kit.items).forEach { ListRow(it.title, it.summary(kit.items)) } }
                    }
                    Spacer(Modifier.height(12.dp))
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { TextAction("Delete kit", { panel = "delete" }, danger = true) }
                }
            }
        }
    }
    if (kit != null) when (panel) {
        "share" -> WarmSharePanel(kit, busy, onShare = { vm.share(kit, it) }, onDismiss = { panel = null })
        "edit" -> WarmEditPanel(kit, onDismiss = { panel = null }, onSave = { t, d, keep -> vm.update(kit, t, d, keep); panel = null })
        "delete" -> Confirm("Delete “${kit.title}”?", "Delete", onConfirm = { panel = null; vm.delete(kit) }, onDismiss = { panel = null }, danger = true)
    }
}

@Composable
private fun WarmSharePanel(kit: Kit, busy: Boolean, onShare: (Boolean) -> Unit, onDismiss: () -> Unit) {
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    val code = kit.shareCode
    val link = code?.let(::kitLink)
    Panel(
        "Share “${kit.title}”",
        onDismiss = onDismiss,
        footer = {
            if (link == null) {
                PrimaryButton("Create link", { onShare(true) }, busy = busy)
            } else {
                PrimaryButton("Send link", {
                    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, link)
                    context.startActivity(Intent.createChooser(send, "Share kit link"))
                })
                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { TextAction("Stop sharing", { onShare(false); onDismiss() }, danger = true) }
            }
        },
    ) {
        Text(
            "Anyone with the link can see this kit and save a copy. They don't see your name, your dynamic, or who the tasks were for.",
            style = KitType.rowSub,
            color = MaterialTheme.colorScheme.outline,
        )
        if (link != null && code != null) {
            Spacer(Modifier.height(16.dp))
            Rows(inset = false) {
                ListRow(
                    link.removePrefix("https://"),
                    "Code ${dashed(code)}",
                    trailing = { Icon(Icons.Outlined.ContentCopy, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary) },
                    onClick = { clipboard.setText(AnnotatedString(link)) },
                    label = "Copy the link",
                )
            }
        }
    }
}

@Composable
private fun WarmEditPanel(kit: Kit, onDismiss: () -> Unit, onSave: (String, String, List<String>) -> Unit) {
    var title by rememberSaveable { mutableStateOf(kit.title) }
    var description by rememberSaveable { mutableStateOf(kit.description) }
    var keep by remember { mutableStateOf(kit.items.map { it.key }.toSet()) }
    val items = sorted(kit.items)
    val dirty = app.obey.ui.kit.rememberDirty(title, description, keep)
    Panel(
        "Edit kit",
        onDismiss = onDismiss,
        footer = { PrimaryButton("Save", { onSave(title.trim(), description.trim(), keep.toList()) }, enabled = title.isNotBlank() && keep.isNotEmpty()) }, dirty = dirty,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(20.dp)) {
            Field("Name") { TextInput(title, { title = it.take(60) }, "Name") }
            Field("Description") { TextInput(description, { description = it.take(200) }, "Description") }
            Rows(inset = false) {
                items.forEach { i -> TickRow(i.key in keep, i.title, i.summary(items)) { on -> keep = if (on) keep + i.key else keep - i.key } }
            }
        }
    }
}

/** Pick from what this dynamic already has; the kit is a copy. */
@Composable
fun WarmNewKitScreen(onBack: () -> Unit, onSaved: (String) -> Unit, vm: KitsViewModel) {
    val library by vm.library.collectAsStateWithLifecycle()
    val opened by vm.opened.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    LaunchedEffect(Unit) { vm.loadLibrary() }
    LaunchedEffect(opened) { opened?.let { vm.openedShown(); onSaved(it) } }
    var title by rememberSaveable { mutableStateOf("") }
    var description by rememberSaveable { mutableStateOf("") }
    var picked by remember { mutableStateOf(setOf<String>()) }
    val lib = (library as? Load.Ready)?.value

    // What comes along without being ticked: a task's reward and consequence, a rule's protocols.
    val along = buildMap {
        lib?.tasks?.filter { it.id in picked }?.forEach { t ->
            t.consequenceId?.let { put(it, "Comes with ${t.title}") }
            t.rewardId?.let { put(it, "Comes with ${t.title}") }
        }
        lib?.protocols?.filter { it.ruleId != null && it.ruleId in picked }?.forEach { put(it.id, "Comes with its rule") }
    }
    val total = (picked + along.keys).size

    KitScaffold("New kit", navigation = { IconButton(onClick = onBack) { Icon(Icons.Outlined.Close, "Close") } }, snackbar = snackbar) {
        when (val s = library) {
            Load.Loading -> LoadingBox()
            is Load.Failed -> ErrorBox(s.message, vm::loadLibrary)
            is Load.Ready -> {
                val l = s.value
                @Composable
                fun row(id: String, headline: String, supporting: String) {
                    val forced = along[id]
                    TickRow(id in picked || forced != null, headline, forced ?: supporting, locked = forced != null) { on -> picked = if (on) picked + id else picked - id }
                }
                @Composable
                fun group(label: String, show: Boolean, content: @Composable () -> Unit) {
                    if (show) Group(label) { content() }
                }
                Column(Modifier.padding(horizontal = PageGutter).padding(bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
                    Field("Name") { TextInput(title, { title = it.take(60) }, "Name", placeholder = "Weeknight routine") }
                    Field("Description") { TextInput(description, { description = it.take(200) }, "Description") }
                }
                group("Tasks", l.tasks.isNotEmpty()) {
                    l.tasks.forEach { t ->
                        row(t.id, t.title, listOfNotNull(t.summary, t.dueTime?.let { "by ${clock(it)}" }, if (t.placeId != null) "its place isn't copied" else null).joinToString(" · "))
                    }
                }
                group("Rules", l.rules.isNotEmpty()) {
                    l.rules.forEach { r ->
                        val n = l.protocols.count { it.ruleId == r.id }
                        row(r.id, r.title, if (n > 0) "Rule · with ${plural(n, "protocol")}" else "Rule")
                    }
                }
                group("Protocols", l.protocols.isNotEmpty()) { l.protocols.forEach { row(it.id, it.title, "Protocol") } }
                group("Rewards", l.rewards.isNotEmpty()) { l.rewards.forEach { row(it.id, it.title, plural(it.cost, "point")) } }
                group("Consequences", l.consequences.isNotEmpty()) { l.consequences.forEach { row(it.id, it.title, "Consequence") } }
                Column(Modifier.padding(horizontal = PageGutter), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Kits never include who a task is for, places, photos, comments or history.", style = KitType.rowSub, color = MaterialTheme.colorScheme.outline)
                    PrimaryButton(
                        "Save kit",
                        {
                            fun ids(list: List<String>) = list.filter { it in picked }
                            vm.save(
                                KitInput(
                                    title = title.trim(),
                                    description = description.trim(),
                                    tasks = ids(l.tasks.map { it.id }),
                                    rules = ids(l.rules.map { it.id }),
                                    protocols = ids(l.protocols.map { it.id }),
                                    rewards = ids(l.rewards.map { it.id }),
                                    consequences = ids(l.consequences.map { it.id }),
                                ),
                            )
                        },
                        enabled = title.isNotBlank() && total > 0,
                        busy = busy,
                    )
                }
            }
        }
    }
}

/** A kit someone shared: save a copy, or add it straight to this dynamic. */
@Composable
fun WarmSharedKitScreen(code: String, onBack: () -> Unit, onAdded: (ApplyKitResult) -> Unit, onSaved: (String) -> Unit, vm: KitsViewModel) {
    val shared by vm.shared.collectAsStateWithLifecycle()
    val added by vm.added.collectAsStateWithLifecycle()
    val opened by vm.opened.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    LaunchedEffect(code) { vm.loadShared(code) }
    LaunchedEffect(added) { added?.let(onAdded) }
    LaunchedEffect(opened) { opened?.let { vm.openedShown(); onSaved(it) } }
    val kit = (shared as? Load.Ready)?.value
    val session = vm.session

    KitScaffold(
        title = kit?.title ?: "Kit",
        sub = kit?.let { "Shared · ${warmCounts(it.items)}" },
        navigation = { BackLink("Kits", onBack) },
        snackbar = snackbar,
        actions = { if (kit != null) IconButton(onClick = { vm.copy(code) }, enabled = !busy) { Icon(Icons.Outlined.BookmarkAdd, "Save to your kits") } },
    ) {
        when (val s = shared) {
            Load.Loading -> LoadingBox()
            is Load.Failed -> Group { EmptyState(Icons.Outlined.LinkOff, "This kit isn't shared any more") }
            is Load.Ready -> Column(Modifier.padding(horizontal = PageGutter)) {
                val k = s.value
                if (session != null && session.canManage) {
                    AddKit(k.description, k.items, session, busy) { items, who -> vm.apply(KitSource.Shared(code), items, who) }
                } else {
                    Rows(inset = false) { sorted(k.items).forEach { ListRow(it.title, it.summary(k.items)) } }
                }
            }
        }
    }
}
