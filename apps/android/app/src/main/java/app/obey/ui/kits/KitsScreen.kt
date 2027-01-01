package app.obey.ui.kits

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Widgets
import app.obey.ui.common.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import app.obey.ui.common.TonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.viewModelScope
import app.obey.BuildConfig
import app.obey.api.ApplyKitInput
import app.obey.api.ApplyKitResult
import app.obey.api.Consequence
import app.obey.api.Features
import app.obey.api.Frequency
import app.obey.api.Kit
import app.obey.api.KitInput
import app.obey.api.KitItem
import app.obey.api.KitPatch
import app.obey.api.ObeyApi
import app.obey.api.Protocol
import app.obey.api.Reward
import app.obey.api.Role
import app.obey.api.Rule
import app.obey.api.Schedule
import app.obey.api.SharedKit
import app.obey.api.StarterKit
import app.obey.api.Task
import app.obey.api.Weekday
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.recurrence.describe
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.Load
import app.obey.ui.common.LocalFeatures
import app.obey.ui.common.loadCatching
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import javax.inject.Inject
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** Where a kit's items come from when adding them: a starter kit or one of your own (by id), or a shared code. */
sealed interface KitSource {
    data class Saved(val id: String) : KitSource
    data class Shared(val code: String) : KitSource
}

/** What this dynamic has, to pick a new kit from. */
data class KitLibrary(val tasks: List<Task>, val rules: List<Rule>, val protocols: List<Protocol>, val rewards: List<Reward>, val consequences: List<Consequence>)

/**
 * Kits: the starter catalog and your own, saved from a dynamic and shareable by a code. One view model for the
 * list, a kit, a new kit and a shared kit; each screen loads what it needs.
 */
@HiltViewModel
class KitsViewModel @Inject constructor(private val api: ObeyApi, private val sessions: SessionRepository) : BaseViewModel() {
    private val _state = MutableStateFlow<Load<List<StarterKit>>>(Load.Loading)
    val state: StateFlow<Load<List<StarterKit>>> = _state.asStateFlow()
    private val _mine = MutableStateFlow<Load<List<Kit>>>(Load.Loading)
    val mine: StateFlow<Load<List<Kit>>> = _mine.asStateFlow()
    private val _shared = MutableStateFlow<Load<SharedKit>>(Load.Loading)
    val shared: StateFlow<Load<SharedKit>> = _shared.asStateFlow()
    private val _library = MutableStateFlow<Load<KitLibrary>>(Load.Loading)
    val library: StateFlow<Load<KitLibrary>> = _library.asStateFlow()
    private val _added = MutableStateFlow<ApplyKitResult?>(null)
    /** Set once a kit is added, so the screen can move on to what was added. */
    val added: StateFlow<ApplyKitResult?> = _added.asStateFlow()
    private val _opened = MutableStateFlow<String?>(null)
    /** A kit just saved or copied: the screen opens it. */
    val opened: StateFlow<String?> = _opened.asStateFlow()
    private val _deleted = MutableStateFlow(false)
    val deleted: StateFlow<Boolean> = _deleted.asStateFlow()
    val session: Session? get() = sessions.session

    init { refresh() }

    fun refresh() {
        viewModelScope.launch {
            _state.value = Load.Loading
            _state.value = loadCatching { api.kits() }
        }
        refreshMine()
    }

    private fun refreshMine() {
        viewModelScope.launch { _mine.value = loadCatching { api.myKits() } }
    }

    fun loadShared(code: String) {
        viewModelScope.launch {
            _shared.value = Load.Loading
            _shared.value = loadCatching { api.sharedKit(code) }
        }
    }

    fun loadLibrary() {
        viewModelScope.launch {
            val rel = sessions.requireRelationshipId()
            val f = session?.relationship?.features ?: Features()
            _library.value = loadCatching {
                coroutineScope {
                    val tasks = async { api.tasks(rel) }
                    val rules = async { if (f.rules) api.rules(rel) else emptyList() }
                    val protocols = async { if (f.protocols) api.protocols(rel) else emptyList() }
                    val rewards = async { if (f.points) api.rewards(rel) else emptyList() }
                    val consequences = async { if (f.consequences) api.consequences(rel) else emptyList() }
                    KitLibrary(tasks.await().filter { it.active && !it.draft && it.assignedConsequenceId == null }, rules.await(), protocols.await(), rewards.await(), consequences.await())
                }
            }
        }
    }

    fun apply(source: KitSource, items: List<String>, assigneeId: String?) = action {
        val rel = sessions.requireRelationshipId()
        val body = ApplyKitInput(items = items, assigneeId = assigneeId, timezone = ZoneId.systemDefault().id, start = LocalDate.now().toString())
        _added.value = when (source) {
            is KitSource.Saved -> api.applyKit(rel, source.id, body)
            is KitSource.Shared -> api.applySharedKit(rel, source.code, body)
        }
    }

    fun save(input: KitInput) = action {
        _opened.value = api.saveKit(sessions.requireRelationshipId(), input).id
    }

    fun update(kit: Kit, title: String, description: String, keep: List<String>) = action {
        api.updateKit(kit.id, KitPatch(title, description, keep))
        refreshMine()
    }

    fun delete(kit: Kit) = action {
        api.deleteKit(kit.id)
        _deleted.value = true
    }

    fun share(kit: Kit, on: Boolean) = action {
        if (on) api.shareKit(kit.id) else api.unshareKit(kit.id)
        refreshMine()
    }

    fun copy(code: String) = action {
        _opened.value = api.copySharedKit(code).id
    }

    fun openedShown() {
        _opened.value = null
    }
}

internal fun plural(n: Int, word: String) = "$n $word${if (n == 1) "" else "s"}"
private val WEEKDAYS = listOf(Weekday.MO, Weekday.TU, Weekday.WE, Weekday.TH, Weekday.FR)
internal val ORDER = listOf("task", "rule", "protocol", "reward", "consequence")
internal fun sorted(items: List<KitItem>) = items.sortedBy { ORDER.indexOf(it.kind) }

internal fun clock(time: String) = runCatching { LocalTime.parse(time).format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)) }.getOrDefault(time)

/** "Every day by 9:00 PM · 5 points · photo proof · Write lines if missed"; rules, rewards and the rest say what they are. */
fun KitItem.summary(all: List<KitItem> = emptyList()): String {
    fun title(key: String?) = all.firstOrNull { it.key == key }?.title
    return when (kind) {
        "rule" -> all.count { it.ruleKey == key }.let { if (it > 0) "Rule · with ${plural(it, "protocol")}" else "Rule" }
        "protocol" -> title(ruleKey)?.let { "Protocol for “$it”" } ?: "Protocol"
        "reward" -> "Reward · ${plural(cost ?: 0, "point")}"
        "consequence" -> "Consequence"
        else -> {
            val r = repeat
            val whenText = when {
                r == null -> "Once"
                r.freq == Frequency.Daily && (r.interval ?: 1) == 1 -> "Every day"
                r.freq == Frequency.Weekly && (r.interval ?: 1) == 1 && r.byWeekday?.toSet() == WEEKDAYS.toSet() -> "Weekdays"
                else -> describe(Schedule(start = LocalDate.now().toString(), rule = r, anchor = anchor))
            }
            listOfNotNull(
                dueTime?.let { "$whenText by ${clock(it)}" } ?: whenText,
                points?.takeIf { it != 0 }?.let { plural(it, "point") },
                if (proofRequired == true) "photo proof" else null,
                steps?.takeIf { it.isNotEmpty() }?.let { plural(it.size, "step") },
                title(consequenceKey)?.let { "$it if missed" },
            ).joinToString(" · ")
        }
    }
}

/** Only what this dynamic has switched on; a task whose reward or consequence is off still comes, without it. */
internal fun usableItems(items: List<KitItem>, f: Features) = items.filter {
    when (it.kind) {
        "task" -> true
        "rule" -> f.rules
        "protocol" -> f.protocols
        "reward" -> f.points
        else -> f.consequences
    }
}

/** The starter kits and items this dynamic can use. */
@Composable
internal fun usable(kits: List<StarterKit>): List<StarterKit> {
    val features = LocalFeatures.current
    return kits.map { k -> k.copy(items = usableItems(k.items, features)) }.filter { it.items.isNotEmpty() }
}

internal fun kitLink(code: String) = "${BuildConfig.WEB_URL.trimEnd('/')}/kit/$code"
internal fun dashed(code: String) = "${code.take(3)}-${code.drop(3)}"

/** A share link or its code: `…/kit/7KQM2P`, `7KQ-M2P` or `7kqm2p`. */
fun shareCodeFrom(text: String): String? =
    Regex("""(?:/kit/)?([A-Za-z0-9]{3}-?[A-Za-z0-9]{3})/?\s*$""").find(text.trim())?.groupValues?.get(1)?.replace("-", "")?.uppercase()

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun KitsScreen(
    onAdded: (ApplyKitResult) -> Unit,
    onOpenKit: (String) -> Unit,
    onNewKit: () -> Unit,
    onOpenShared: (String) -> Unit,
    vm: KitsViewModel = hiltViewModel(),
) {
    WarmKitsScreen(onAdded, onOpenKit, onNewKit, onOpenShared, vm)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun KitSheet(title: String, description: String, kitItems: List<KitItem>, session: Session, onDismiss: () -> Unit, onAdd: (List<String>, String?) -> Unit) {
    val me = session.userId
    val items = usableItems(kitItems, LocalFeatures.current)
    val people = session.partners.sortedBy { if (it.role == Role.Submissive) 0 else 1 } + session.relationship?.members.orEmpty().filter { it.userId == me }
    var picked by remember { mutableStateOf(items.map { it.key }.toSet()) }
    var assignee by remember { mutableStateOf(people.firstOrNull()?.userId ?: me) }
    var choosing by remember { mutableStateOf(false) }
    val chosen = items.filter { it.key in picked }
    val hasTasks = chosen.any { it.kind == "task" }
    val colors = MaterialTheme.colorScheme

    fun toggle(i: KitItem, on: Boolean) {
        val n = picked.toMutableSet()
        if (on) n += i.key else n -= i.key
        // A protocol goes with the rule it spells out; a task with its reward and consequence.
        if (!on) items.filter { i.key in listOf(it.ruleKey, it.consequenceKey, it.rewardKey) }.forEach { n -= it.key }
        if (on) listOfNotNull(i.ruleKey, i.consequenceKey, i.rewardKey).filter { k -> items.any { it.key == k } }.forEach { n += it }
        picked = n
    }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.padding(horizontal = 24.dp).navigationBarsPadding().verticalScroll(rememberScrollState())) {
            Text(title, style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.height(8.dp))
            Text("${if (description.isNotBlank()) "$description " else ""}Untick anything you don't want.", style = MaterialTheme.typography.bodyMedium, color = colors.onSurfaceVariant)
            Spacer(Modifier.height(8.dp))
            items.forEach { i ->
                Row(Modifier.fillMaxWidth().clickable { toggle(i, i.key !in picked) }.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    app.obey.ui.common.DiamondCheckbox(checked = i.key in picked, onCheckedChange = { toggle(i, it) })
                    Spacer(Modifier.width(8.dp))
                    Column {
                        Text(i.title, style = MaterialTheme.typography.bodyLarge)
                        Text(i.summary(items), style = MaterialTheme.typography.bodySmall, color = colors.onSurfaceVariant)
                    }
                }
            }
            if (hasTasks) {
                Spacer(Modifier.height(12.dp))
                Box {
                    val label = people.firstOrNull { it.userId == assignee }?.let { if (it.userId == me) "Me" else it.displayName } ?: "Me"
                    OutlinedButton(onClick = { choosing = true }, modifier = Modifier.fillMaxWidth()) { Text("Tasks are for: $label") }
                    DropdownMenu(expanded = choosing, onDismissRequest = { choosing = false }) {
                        people.forEach { p ->
                            DropdownMenuItem(text = { Text(if (p.userId == me) "Me" else p.displayName) }, onClick = { assignee = p.userId; choosing = false })
                        }
                    }
                }
                if (session.partners.isEmpty()) {
                    Spacer(Modifier.height(8.dp))
                    Text("Your partner hasn't joined yet, so tasks would be yours. You can reassign them later.", style = MaterialTheme.typography.bodySmall, color = colors.onSurfaceVariant)
                }
            }
            Row(Modifier.fillMaxWidth().padding(vertical = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
                TextButton(onClick = onDismiss) { Text("Cancel") }
                Button(enabled = chosen.isNotEmpty(), onClick = { onAdd(chosen.map { it.key }, if (hasTasks) assignee else null) }) {
                    Text(if (chosen.isEmpty()) "Add" else "Add ${chosen.size}")
                }
            }
        }
    }
}

/** One of your own kits: add it, share it, edit or delete it. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun KitScreen(kitId: String, onBack: () -> Unit, onAdded: (ApplyKitResult) -> Unit, vm: KitsViewModel = hiltViewModel()) {
    WarmKitScreen(kitId, onBack, onAdded, vm)
}

/** Pick from what this dynamic already has; the kit is a copy. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NewKitScreen(onBack: () -> Unit, onSaved: (String) -> Unit, vm: KitsViewModel = hiltViewModel()) {
    WarmNewKitScreen(onBack, onSaved, vm)
}

/** A kit someone shared: save a copy, or add it straight to this dynamic. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun SharedKitScreen(code: String, onBack: () -> Unit, onAdded: (ApplyKitResult) -> Unit, onSaved: (String) -> Unit, vm: KitsViewModel = hiltViewModel()) {
    WarmSharedKitScreen(code, onBack, onAdded, onSaved, vm)
}

/** Shown to a Dominant with no tasks yet: a quick way into the kits. */
@Composable
fun KitPrompt(onBrowse: () -> Unit, modifier: Modifier = Modifier) {
    val colors = MaterialTheme.colorScheme
    Surface(
        color = colors.surfaceContainerLowest,
        border = androidx.compose.foundation.BorderStroke(1.dp, colors.outlineVariant),
        shape = androidx.compose.foundation.shape.RoundedCornerShape(8.dp),
        modifier = modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth(),
    ) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.Widgets, null, tint = colors.primary)
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f)) {
                Text("Start from a kit", style = MaterialTheme.typography.titleMedium)
                Text("Ready-made daily tasks and rules you can pick from and edit.", style = MaterialTheme.typography.bodyMedium, color = colors.onSurfaceVariant)
            }
            Spacer(Modifier.width(8.dp))
            TonalButton(onClick = onBrowse) { Text("Browse") }
        }
    }
}

/** "Added 3 tasks, 1 rule" for the snackbar after a kit is added. */
fun ApplyKitResult.describe(): String {
    fun n(count: Int, word: String) = if (count == 0) null else "$count $word${if (count == 1) "" else "s"}"
    return "Added " + listOfNotNull(n(tasks, "task"), n(rules, "rule"), n(protocols, "protocol"), n(rewards, "reward"), n(consequences, "consequence")).joinToString(", ") +
        if (drafts > 0) ". Look them over, then send" else ""
}
