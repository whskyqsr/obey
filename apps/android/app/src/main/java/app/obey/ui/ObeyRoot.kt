package app.obey.ui

import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.outlined.Bedtime
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.SwapHoriz
import androidx.compose.material.icons.outlined.PersonAddAlt
import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.Redeem
import androidx.compose.material.icons.outlined.StickyNote2
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Widgets
import androidx.compose.material.icons.outlined.Gavel
import androidx.compose.material.icons.outlined.Today
import app.obey.ui.common.rowClickable
import app.obey.ui.common.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.coerceAtLeast
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavDestination
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavDestination.Companion.hierarchy
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.lifecycle.flowWithLifecycle
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.dialog
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import androidx.compose.foundation.layout.height
import androidx.compose.material.icons.outlined.AutoStories
import androidx.compose.material.icons.outlined.Insights
import androidx.compose.material.icons.outlined.Mood
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.FactCheck
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.HorizontalDivider
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import app.obey.ui.common.LocalSafeWord
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AddTask
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.unit.sp
import app.obey.ui.common.LocalNavLead
import app.obey.api.SafeCall
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.obey.api.ApplyKitResult
import app.obey.api.Features
import app.obey.ui.common.LocalFeatures
import app.obey.auth.AuthState
import app.obey.data.Session
import app.obey.data.SessionState
import androidx.compose.foundation.layout.Spacer
import app.obey.ui.common.LoadingBox
import app.obey.ui.notes.NoteEditorScreen
import app.obey.ui.notes.NotesScreen
import app.obey.ui.onboarding.RelationshipSetupScreen
import app.obey.ui.onboarding.SignInScreen
import app.obey.ui.onboarding.VerifyEmailScreen
import app.obey.ui.onboarding.WelcomeScreen
import app.obey.ui.rewards.RewardsScreen
import app.obey.ui.protocols.ProtocolEditorScreen
import app.obey.ui.protocols.ProtocolsScreen
import app.obey.ui.rulelog.RuleLogScreen
import app.obey.ui.stats.StatsScreen
import app.obey.ui.stats.MonthReviewScreen
import app.obey.ui.agreement.AgreementScreen
import androidx.compose.material.icons.outlined.Handshake
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Tune
import app.obey.ui.chastity.ChastityScreen
import app.obey.ui.limits.LimitsEditScreen
import app.obey.ui.limits.LimitsScreen
import app.obey.ui.scenes.AftercareScreen
import app.obey.ui.scenes.SceneScreen
import app.obey.ui.scenes.ScenesScreen
import app.obey.ui.kits.KitScreen
import app.obey.ui.kits.KitsScreen
import app.obey.ui.kits.NewKitScreen
import app.obey.ui.kits.SharedKitScreen
import app.obey.ui.kits.describe
import app.obey.ui.rules.RulesScreen
import app.obey.ui.settings.DynamicScreen
import app.obey.ui.settings.SettingsScreen
import app.obey.ui.settings.SettingsViewModel
import app.obey.ui.tasks.TaskDetailScreen
import app.obey.ui.tasks.TaskEditorScreen
import app.obey.ui.tasks.TaskHistoryScreen
import app.obey.ui.tasks.TaskListScreen
import app.obey.ui.today.TodayScreen
import app.obey.ui.upcoming.UpcomingScreen

@Composable
fun ObeyRoot(vm: RootViewModel = hiltViewModel()) {
    val auth by vm.authState.collectAsStateWithLifecycle()
    val session by vm.session.collectAsStateWithLifecycle()
    val welcome by vm.welcome.collectAsStateWithLifecycle()
    val places by vm.places.collectAsStateWithLifecycle()

    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        when {
            auth == null -> LoadingBox()
            auth is AuthState.SignedOut -> SignInScreen()
            (auth as? AuthState.Firebase)?.needsVerification == true -> VerifyEmailScreen((auth as AuthState.Firebase).email)
            else -> when (val s = session) {
                SessionState.Loading -> LoadingBox()
                is SessionState.Error -> SessionError(s.message, vm::retry)
                is SessionState.Ready ->
                    if (s.session.relationship == null) {
                        RelationshipSetupScreen()
                    } else {
                        // A new NavHost (and fresh ViewModels) per relationship.
                        key(s.session.relationship.id) {
                            val byId = remember(places, s.session.relationship.id) { places[s.session.relationship.id].orEmpty().associateBy { it.id } }
                            // Someone on their own has nobody to sign an agreement with or hold a key, so those stay out of the way.
                            val features = s.session.relationship.features.let { f -> if (s.session.solo) f.copy(agreement = false, chastity = false) else f }
                            CompositionLocalProvider(LocalFeatures provides features, app.obey.ui.location.LocalPlaces provides byId) {
                                if (welcome == s.session.relationship.id) WelcomeScreen() else MainScaffold(s.session)
                            }
                        }
                    }
            }
        }
    }
}

@Composable
private fun SessionError(message: String, onRetry: () -> Unit, settingsVm: SettingsViewModel = hiltViewModel()) {
    Column(
        Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("Couldn't load your account", style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
        Text(message, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
        Button(onClick = onRetry) { Text("Try again") }
        OutlinedButton(onClick = settingsVm::signOut) { Text("Sign out") }
    }
}

internal data class TopLevel(
    val route: Any,
    val label: String,
    val icon: ImageVector,
    val hint: String? = null,
    val matches: (NavDestination) -> Boolean,
)

/** The three tabs. Week is the calendar; Us lists everything else. */
private val TodayTab = TopLevel(TodayRoute, "Today", Icons.Outlined.Today) { it.hasRoute<TodayRoute>() }
private val WeekTab = TopLevel(UpcomingRoute, "Week", Icons.Outlined.CalendarMonth) { it.hasRoute<UpcomingRoute>() }
private val UsTab = TopLevel(UsRoute, "Us", Icons.Outlined.FavoriteBorder) { it.hasRoute<UsRoute>() }

// Round 3 ("Warm", behind the preview switch): Today, Calendar, +, Rewards, More.
private val CalendarTab = TopLevel(UpcomingRoute, "Calendar", Icons.Outlined.CalendarMonth) { it.hasRoute<UpcomingRoute>() }
private val RewardsTab = TopLevel(RewardsRoute, "Rewards", Icons.Outlined.Redeem) { it.hasRoute<RewardsRoute>() }
private val MoreTab = TopLevel(MoreRoute, "More", Icons.Outlined.Menu) { it.hasRoute<MoreRoute>() }
private val WarmConsequences = TopLevel(ConsequencesRoute, "Consequences", Icons.Outlined.Bolt) { it.hasRoute<ConsequencesRoute>() }

/**
 * Round 3's sections, in More's order (board 070), with All tasks first as on the desktop sidebar. Consequences are
 * listed too: they sit under Rewards while points are on, and in More when they're off.
 */
/** [mood]: check-ins are on for someone here. [onMoodPage]: the open page is Your dynamic's Mood and energy. */
private fun warmSections(f: Features, mood: Boolean = false, onMoodPage: Boolean = false) = listOfNotNull(
    TopLevel(TaskListRoute, "All tasks", Icons.Outlined.Checklist) { it.hasRoute<TaskListRoute>() },
    if (f.rules) TopLevel(RulesRoute, "Rules", Icons.Outlined.Gavel) { it.hasRoute<RulesRoute>() } else null,
    if (f.protocols) TopLevel(ProtocolsRoute, "Protocols", Icons.Outlined.FactCheck) { it.hasRoute<ProtocolsRoute>() } else null,
    if (f.consequences) WarmConsequences else null,
    TopLevel(NotesRoute, "Notes", Icons.Outlined.StickyNote2) { it.hasRoute<NotesRoute>() },
    if (f.journal) TopLevel(JournalRoute, "Journal", Icons.AutoMirrored.Outlined.MenuBook) { it.hasRoute<JournalRoute>() } else null,
    if (f.limits) TopLevel(LimitsRoute, "Limits", Icons.Outlined.Tune) { it.hasRoute<LimitsRoute>() } else null,
    if (f.agreement) TopLevel(AgreementRoute(), "Agreement", Icons.Outlined.Handshake) { it.hasRoute<AgreementRoute>() } else null,
    if (f.scenes) TopLevel(ScenesRoute, "Scenes", Icons.Outlined.FavoriteBorder) { it.hasRoute<ScenesRoute>() } else null,
    if (f.location) TopLevel(LocationRoute, "Location", Icons.Outlined.LocationOn) { it.hasRoute<LocationRoute>() } else null,
    if (f.chastity) TopLevel(ChastityRoute, "Chastity", Icons.Outlined.Lock) { it.hasRoute<ChastityRoute>() } else null,
    if (f.stats) TopLevel(StatsRoute(), "Stats", Icons.Outlined.Insights) { it.hasRoute<StatsRoute>() } else null,
    if (mood) TopLevel(DynamicRoute(page = "mood"), "Mood", Icons.Outlined.Mood) { it.hasRoute<DynamicRoute>() && onMoodPage } else null,
    if (f.review) TopLevel(MonthReviewRoute, "Monthly review", Icons.Outlined.Flag) { it.hasRoute<MonthReviewRoute>() } else null,
    TopLevel(KitsRoute, "Kits", Icons.Outlined.Inventory2) { it.hasRoute<KitsRoute>() },
)

/** Everything the tabs don't cover, in the order Us lists it (the same as the web). Protocols are a tab inside Rules. */
private fun sections(f: Features) = listOfNotNull(
    when {
        f.rules -> TopLevel(RulesRoute, "Rules", Icons.Outlined.Gavel, if (f.protocols) "Rules and protocols" else null) { it.hasRoute<RulesRoute>() || it.hasRoute<ProtocolsRoute>() }
        // With rules off, Protocols take Rules' place.
        f.protocols -> TopLevel(ProtocolsRoute, "Protocols", Icons.Outlined.FactCheck, "How things are done") { it.hasRoute<ProtocolsRoute>() }
        else -> null
    },
    if (f.points) TopLevel(RewardsRoute, "Rewards", Icons.Outlined.Redeem, "Points and what they buy") { it.hasRoute<RewardsRoute>() } else null,
    if (f.consequences) TopLevel(ConsequencesRoute, "Consequences", Icons.Outlined.Bolt, "What's owed, and the list") { it.hasRoute<ConsequencesRoute>() } else null,
    TopLevel(NotesRoute, "Notes", Icons.Outlined.StickyNote2, "Shared and private notes") { it.hasRoute<NotesRoute>() },
    if (f.journal) TopLevel(JournalRoute, "Journal", Icons.Outlined.AutoStories, "Entries and replies") { it.hasRoute<JournalRoute>() } else null,
    if (f.limits) TopLevel(LimitsRoute, "Limits", Icons.Outlined.Tune, "Yes, no and maybe") { it.hasRoute<LimitsRoute>() } else null,
    if (f.agreement) TopLevel(AgreementRoute(), "Agreement", Icons.Outlined.Handshake, "What you've agreed to") { it.hasRoute<AgreementRoute>() } else null,
    if (f.scenes) TopLevel(ScenesRoute, "Scenes", Icons.Outlined.AutoAwesome, "Scenes and aftercare") { it.hasRoute<ScenesRoute>() } else null,
    if (f.chastity) TopLevel(ChastityRoute, "Chastity", Icons.Outlined.Lock) { it.hasRoute<ChastityRoute>() } else null,
    if (f.location) TopLevel(LocationRoute, "Location", Icons.Outlined.LocationOn, "Places and curfew") { it.hasRoute<LocationRoute>() } else null,
    if (f.stats) TopLevel(StatsRoute(), "Stats", Icons.Outlined.Insights, "How the weeks are going") { it.hasRoute<StatsRoute>() } else null,
    if (f.review) TopLevel(MonthReviewRoute, "Monthly review", Icons.Outlined.Flag, "Look back together") { it.hasRoute<MonthReviewRoute>() } else null,
    TopLevel(KitsRoute, "Kits", Icons.Outlined.Widgets, "Sets of tasks, rules and rewards") { it.hasRoute<KitsRoute>() },
    TopLevel(TaskListRoute, "All tasks", Icons.Outlined.Checklist, "Every task, paused ones too") { it.hasRoute<TaskListRoute>() },
)

/** What + can start (mockup 17). Each opens where it's made. */
private data class NewItem(override val label: String, override val icon: ImageVector, override val go: () -> Unit) : NewItemLike

@OptIn(ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun NewSheet(items: List<NewItem>, onSwap: (() -> Unit)?, onInvite: (() -> Unit)?, onDismiss: () -> Unit) {
    val c = MaterialTheme.colorScheme
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = c.surface) {
        Column(Modifier.padding(horizontal = 24.dp).padding(bottom = 24.dp)) {
            app.obey.ui.common.Eyebrow("New", Modifier.padding(bottom = 4.dp))
            items.forEachIndexed { i, item ->
                if (i > 0) HorizontalDivider(color = c.outlineVariant)
                Row(
                    Modifier.fillMaxWidth().rowClickable { onDismiss(); item.go() }.padding(vertical = 14.dp),
                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(item.icon, null, tint = c.onSurfaceVariant)
                    Text(item.label, style = MaterialTheme.typography.headlineSmall.copy(fontSize = 22.sp, lineHeight = 28.sp))
                }
            }
            if (onSwap != null || onInvite != null) {
                androidx.compose.foundation.layout.FlowRow(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    onSwap?.let { go ->
                        app.obey.ui.common.ChoiceChip(
                            selected = false,
                            onClick = { onDismiss(); go() },
                            label = { Text("Ask to swap roles") },
                            leadingIcon = { Icon(Icons.Outlined.SwapHoriz, null, Modifier.size(18.dp)) },
                        )
                    }
                    onInvite?.let { go ->
                        app.obey.ui.common.ChoiceChip(
                            selected = false,
                            onClick = { onDismiss(); go() },
                            label = { Text("Invite") },
                            leadingIcon = { Icon(Icons.Outlined.PersonAddAlt, null, Modifier.size(18.dp)) },
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MainScaffold(session: Session, settingsVm: SettingsViewModel = hiltViewModel(), safeVm: SafeCallViewModel = hiltViewModel(key = "safe-${session.relationship?.id}")) {
    val nav = rememberNavController()
    val top by nav.currentBackStackEntryAsState()
    // Round 3's task form is a panel over the page it came from (board 046): the shell keeps following that page.
    val entry = if (top?.destination?.navigatorName == "dialog") nav.previousBackStackEntry else top
    val destination = entry?.destination
    val features = LocalFeatures.current
    // The navigation follows the look: Classic keeps Today / Week / Us around the round 3 pages.
    val warm = app.obey.ui.theme.Design.warmLook
    // Mood sits under More while check-ins are on for either partner (Jake, Jan 1 2027).
    val moodVm: app.obey.ui.mood.MoodCheckinViewModel = hiltViewModel(key = "mood-nav-${session.relationship?.id}")
    LaunchedEffect(session.relationship?.id) { moodVm.load(1) }
    val moodData by moodVm.data.collectAsStateWithLifecycle()
    val moodOn = moodData?.settings?.any { it.on } == true
    val onMoodPage = entry?.destination?.hasRoute<DynamicRoute>() == true && runCatching { entry.toRoute<DynamicRoute>().page }.getOrNull() == "mood"
    val sections = remember(features, moodOn, onMoodPage) { if (warm) warmSections(features, moodOn, onMoodPage) else sections(features) }
    // With Rewards switched off, its spot goes to the first section that's on (Jake, Jan 1 2027), so the bar always has
    // five buttons counting +. All tasks is skipped: Calendar already leads to it. Rules keeps its Protocols view.
    val filler = remember(sections, features.points) {
        if (features.points || !warm) null
        else sections.firstOrNull { it.route != TaskListRoute }?.let { f ->
            if (f.route == RulesRoute) TopLevel(RulesRoute, f.label, f.icon) { it.hasRoute<RulesRoute>() || it.hasRoute<ProtocolsRoute>() } else f
        }
    }
    val tabs = if (warm) listOfNotNull(TodayTab, CalendarTab, if (features.points) RewardsTab else filler, MoreTab) else listOf(TodayTab, WeekTab, UsTab)
    // The tab a section page belongs to when nothing behind it says otherwise: Us, or in round 3 More (Rewards for Consequences).
    val onConsequences = destination?.hierarchy?.any { it.hasRoute<ConsequencesRoute>() } == true
    val listTab = if (!warm) UsTab else if (onConsequences && features.points) RewardsTab else MoreTab
    val onTab = destination != null && tabs.any { t -> destination.hierarchy.any(t.matches) }
    val onSection = destination != null && sections.any { t -> destination.hierarchy.any(t.matches) }
    // The tab bar stays on the tabs and the pages Us lists; anything opened from them has its own back arrow.
    val showBar = onTab || onSection
    val wide = LocalConfiguration.current.screenWidthDp >= 600
    // A page the dynamic just switched off (say, from Settings) shouldn't stay reachable underneath.
    val switchedOff = destination != null && !onTab && !onSection && destination.hierarchy.any {
        it.hasRoute<RewardsRoute>() || it.hasRoute<ConsequencesRoute>() || it.hasRoute<RulesRoute>() || it.hasRoute<ProtocolsRoute>() || it.hasRoute<JournalRoute>() || it.hasRoute<StatsRoute>() || it.hasRoute<MonthReviewRoute>() || it.hasRoute<AgreementRoute>() || it.hasRoute<ScenesRoute>() || it.hasRoute<ChastityRoute>() || it.hasRoute<LimitsRoute>() || it.hasRoute<LocationRoute>() ||
            // Limits' editor isn't listed either.
            (!features.limits && it.hasRoute<LimitsEditRoute>()) ||
            // A scene and the aftercare plans aren't listed, so they only go when scenes are off.
            (!features.scenes && (it.hasRoute<SceneRoute>() || it.hasRoute<AftercareRoute>()))
    }
    LaunchedEffect(switchedOff) { if (switchedOff) nav.navigate(TodayRoute) { popUpTo(nav.graph.findStartDestination().id) } }
    // A tapped push opens what it's about: the task that was done, the plan that was added, and so on.
    // Only while this screen is showing, so a screen that's going away can't take a link meant for the one replacing it.
    val lifecycle = androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle) {
        app.obey.push.PendingNav.target.flowWithLifecycle(lifecycle, androidx.lifecycle.Lifecycle.State.STARTED).collect { target ->
            if (target == null) return@collect
            // Today picks up "I'm home" itself, once it knows tonight's curfew.
            if (target == app.obey.push.PendingNav.HOME) {
                nav.navigate(TodayRoute) { popUpTo(nav.graph.findStartDestination().id) }
                return@collect
            }
            // The Quick widget's Safe call: the sheet below opens it.
            if (target == app.obey.push.PendingNav.SAFE_CALL) return@collect
            app.obey.push.PendingNav.target.value = null
            if (!target.startsWith(app.obey.push.PendingNav.LINK)) return@collect
            val link = app.obey.push.PushLink.parse(target.removePrefix(app.obey.push.PendingNav.LINK))
            // It's about another of their dynamics: switch, and the new one's screen picks the link up again.
            val other = link.relationshipId?.takeIf { id -> id != session.relationship?.id && session.me.relationships.any { it.id == id && !it.ended } }
            if (other != null) {
                app.obey.push.PendingNav.target.value = target
                settingsVm.selectRelationship(other)
                return@collect
            }
            openLink(nav, link, features)
        }
    }

    // Ask for notification permission once we're in the app (Android 13+).
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) permission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    fun go(route: Any) = nav.navigate(route) {
        popUpTo(nav.graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
    // Back to the Us list itself, not to whichever page under it was open last (as tapping a tab would restore).
    fun backToUs() {
        val route: Any = listTab.route
        if (!nav.popBackStack(route, inclusive = false)) nav.navigate(route) { popUpTo(nav.graph.findStartDestination().id); launchSingleTop = true }
    }
    fun selected(t: TopLevel) = destination?.hierarchy?.any(t.matches) == true
    // On a page under Us, the tab it was reached from stays marked: Week for All tasks opened from Week.
    val prev = remember(entry) { nav.previousBackStackEntry?.destination }
    val homeTab = if (!onSection) null else prev?.let { p -> tabs.firstOrNull { t -> p.hierarchy.any(t.matches) } } ?: listTab
    fun marked(t: TopLevel) = selected(t) || (onSection && !onTab && t === homeTab)
    // Tapping the marked tab from a page under it goes back to that tab (Week from All tasks), not to the saved page.
    fun tab(t: TopLevel) {
        when {
            t === listTab && onSection -> backToUs()
            onSection && t === homeTab -> if (!nav.popBackStack(t.route, inclusive = false)) go(t.route)
            else -> go(t.route)
        }
    }
    val activeCall by safeVm.active.collectAsStateWithLifecycle()
    var safeOpen by remember { mutableStateOf(false) }
    val openSafe = remember { { safeOpen = true } }
    if (safeOpen) SafeWordSheet(safeVm) { safeOpen = false }
    // The Quick widget (board 120) opens the Safe call sheet; a tap on the home screen never sends one by itself.
    LaunchedEffect(lifecycle) {
        app.obey.push.PendingNav.target.flowWithLifecycle(lifecycle, androidx.lifecycle.Lifecycle.State.STARTED).collect { target ->
            if (target != app.obey.push.PendingNav.SAFE_CALL) return@collect
            app.obey.push.PendingNav.target.value = null
            if (safeVm.canCall()) safeOpen = true
        }
    }
    // A failed call must never pass silently.
    val safeError by safeVm.message.collectAsStateWithLifecycle()
    val context = androidx.compose.ui.platform.LocalContext.current
    LaunchedEffect(safeError) {
        safeError?.let { android.widget.Toast.makeText(context, it, android.widget.Toast.LENGTH_LONG).show(); safeVm.messageShown() }
    }
    // Joining and starting another dynamic live on Your dynamic.
    val switcher = SwitcherActions(session, settingsVm::loadAvatar, { settingsVm.selectRelationship(it) }, { nav.navigate(DynamicRoute()) }, { nav.navigate(DynamicRoute()) })

    // What + can start, for this person in this dynamic.
    val manage = session.canManage
    val newItems = if (warm) buildList {
        if (session.readOnly) return@buildList
        // Round 3's type grid (boards 044 and 045).
        if (session.addsTasks) add(NewItem(if (session.suggestsTasks) "Suggest a task" else "Task", Icons.Outlined.TaskAlt) { nav.navigate(TaskEditorRoute(fromNew = true)) })
        add(NewItem("Plan", Icons.Outlined.Event) { app.obey.ui.plans.NewPlanRequest.pending.value = true; go(UpcomingRoute) })
        if (manage && features.rules) add(NewItem("Rule", Icons.Outlined.Gavel) { go(RulesRoute) })
        add(NewItem("Note", Icons.Outlined.StickyNote2) { nav.navigate(NoteEditorRoute()) })
        if (manage && features.points) add(NewItem("Reward", Icons.Outlined.Redeem) { go(RewardsRoute) })
        if (manage && features.consequences) add(NewItem("Consequence", Icons.Outlined.Bolt) { go(ConsequencesRoute) })
        if (features.journal) add(NewItem("Journal entry", Icons.AutoMirrored.Outlined.MenuBook) { nav.navigate(NoteEditorRoute(journal = true)) })
        if (features.scenes && !session.solo) add(NewItem("Scene", Icons.Outlined.FavoriteBorder) { go(ScenesRoute) })
        if (features.rules || features.protocols) add(
            NewItem(if (manage) "Broken rule" else "Own up to a rule", Icons.AutoMirrored.Outlined.ReceiptLong) { nav.navigate(RuleLogRoute) },
        )
        if (!manage && features.points) add(NewItem("Spend points", Icons.Outlined.Redeem) { go(RewardsRoute) })
    } else buildList {
        if (session.readOnly) return@buildList
        if (session.addsTasks) add(NewItem(if (session.suggestsTasks) "Suggest a task" else "Task", Icons.Outlined.CheckBox) { nav.navigate(TaskEditorRoute()) })
        add(NewItem("Plan", Icons.Outlined.Event) { app.obey.ui.plans.NewPlanRequest.pending.value = true; go(UpcomingRoute) })
        add(NewItem("Note", Icons.Outlined.EditNote) { nav.navigate(NoteEditorRoute()) })
        if (features.journal) add(NewItem("Journal entry", Icons.AutoMirrored.Outlined.MenuBook) { nav.navigate(NoteEditorRoute(journal = true)) })
        if (features.scenes && !session.solo) add(NewItem("Log a scene", Icons.Outlined.Bedtime) { go(ScenesRoute) })
        if (features.rules || features.protocols) add(
            NewItem(if (manage) "Log a broken rule" else "Own up to a rule", Icons.AutoMirrored.Outlined.ReceiptLong) { nav.navigate(RuleLogRoute) },
        )
        if (features.consequences && manage) add(NewItem("Assign a consequence", Icons.Outlined.Bolt) { go(ConsequencesRoute) })
        if (manage) add(NewItem("Start from a kit", Icons.Outlined.Layers) { go(KitsRoute) })
    }
    var newOpen by remember { mutableStateOf(false) }
    var swapping by remember { mutableStateOf(false) }
    val canSwap = !session.readOnly && session.relationship?.roleSwap == null && session.myRole != app.obey.api.Role.Switch && app.obey.ui.roles.swapPartner(session) != null
    if (newOpen && warm) app.obey.ui.WarmNewSheet(
        newItems,
        onKit = if (manage && !session.readOnly) ({ go(KitsRoute) }) else null,
        onSwap = if (canSwap) ({ swapping = true }) else null,
        onInvite = if (!session.readOnly) ({ nav.navigate(DynamicRoute(invite = true)) }) else null,
    ) { newOpen = false } else if (newOpen) NewSheet(
        newItems,
        onSwap = if (canSwap) ({ swapping = true }) else null,
        onInvite = if (!session.readOnly) ({ nav.navigate(DynamicRoute(invite = true)) }) else null,
    ) { newOpen = false }
    if (swapping) app.obey.ui.roles.SwapSheet(session, onDismiss = { swapping = false })

    val usItems = sections.map { t -> UsItem(t.label, t.icon) { nav.navigate(t.route) { launchSingleTop = true } } }
    // More lists everything but All tasks (reached from Calendar on phones) and, while Rewards is a tab, Consequences.
    // All tasks leads More, as on boards 070–071.
    val moreItems = if (!warm) emptyList() else sections.filter { !(features.points && it === WarmConsequences) }
        .map { t -> UsItem(t.label, t.icon) { nav.navigate(t.route) { launchSingleTop = true } } }

    // Phones: the switcher leads Today, Week and Us; the pages Us lists lead back to it. Tablets have the rail.
    val chipLead: @Composable () -> Unit = { DynamicSwitcherChip(switcher) }
    // Pages under Us go back to whatever they were opened from, as the system back does: "‹ Week" for All tasks opened
    // from Week, "‹ New task" for Kits opened from the task editor. Us only when there's nothing behind them.
    val prevLabel = remember(entry) { nav.previousBackStackEntry?.let { backLabel(it, tabs + sections) } }
    val backLead: @Composable () -> Unit = { app.obey.ui.common.BackLink(prevLabel ?: listTab.label) { if (prevLabel != null) nav.popBackStack() else backToUs() } }
    val onToday = destination?.hierarchy?.any { it.hasRoute<TodayRoute>() } == true
    val lead: (@Composable () -> Unit)? = if (wide) null else if (onTab) (if (!warm || onToday) chipLead else null) else if (onSection) backLead else null
    val host: @Composable () -> Unit = {
        SafeCallFrame(safeVm, activeCall) {
            ObeyNavHost(nav, usItems, switcher, onInvite = if (session.solo) ({ nav.navigate(DynamicRoute(invite = true)) }) else null, moreItems = moreItems, sessionKey = session.relationship?.id, onNewGrid = { newOpen = true })
        }
    }

    CompositionLocalProvider(LocalNavLead provides lead, LocalSafeWord provides openSafe.takeIf { safeVm.canCall() }) {
        if (wide) {
            Row(Modifier.fillMaxSize()) {
                NavigationRail(
                    containerColor = MaterialTheme.colorScheme.surface,
                    header = {
                        DynamicSwitcherCompact(switcher)
                        if (newItems.isNotEmpty()) NewButton { newOpen = true }
                    },
                ) {
                    tabs.forEach { t ->
                        NavigationRailItem(
                            selected = marked(t),
                            onClick = { tab(t) },
                            icon = { Icon(t.icon, null) },
                            label = { Text(t.label) },
                        )
                    }
                }
                Box(Modifier.weight(1f)) { host() }
            }
        } else {
            Scaffold(
                bottomBar = {
                    if (showBar && warm) app.obey.ui.WarmTabBar(tabs.map { app.obey.ui.WarmTab(it.label, it.icon) }, { i -> marked(tabs[i]) }, { i -> tab(tabs[i]) }, if (newItems.isNotEmpty()) ({ newOpen = true }) else null)
                    else if (showBar) TabBar(tabs, { t -> marked(t) }, { tab(it) }, if (newItems.isNotEmpty()) ({ newOpen = true }) else null)
                },
            ) { padding ->
                // Only the bar's space is reserved here; each screen's own Scaffold handles the top insets.
                // The strip the + rises into is left to the page, so content runs under it rather than ending at a line.
                val rise = if (showBar && newItems.isNotEmpty() && !warm) TAB_BAR_RISE else 0.dp
                val bottomOnly = androidx.compose.foundation.layout.PaddingValues(bottom = (padding.calculateBottomPadding() - rise).coerceAtLeast(0.dp))
                Box(Modifier.padding(bottomOnly).consumeWindowInsets(bottomOnly)) { host() }
            }
        }
    }
}

/** What a back link calls the page [e]: its tab or section, else what the page is ("New task"), else plain "Back". */
private fun backLabel(e: androidx.navigation.NavBackStackEntry, named: List<TopLevel>): String {
    val d = e.destination
    named.firstOrNull { t -> d.hierarchy.any(t.matches) }?.let { return it.label }
    return when {
        d.hasRoute<TaskEditorRoute>() -> if (e.toRoute<TaskEditorRoute>().taskId == null) "New task" else "Edit task"
        d.hasRoute<TaskDetailRoute>() || d.hasRoute<TaskHistoryRoute>() -> "Task"
        d.hasRoute<NoteEditorRoute>() -> if (e.toRoute<NoteEditorRoute>().journal) "Journal" else "Note"
        d.hasRoute<ProtocolsRoute>() -> "Protocols"
        d.hasRoute<ProtocolEditorRoute>() -> "Protocol"
        d.hasRoute<RuleLogRoute>() -> "Rule log"
        d.hasRoute<DynamicRoute>() -> "Your dynamic"
        d.hasRoute<SettingsRoute>() -> "Settings"
        d.hasRoute<KitRoute>() || d.hasRoute<SharedKitRoute>() -> "Kit"
        d.hasRoute<NewKitRoute>() -> "New kit"
        d.hasRoute<SceneRoute>() -> "Scene"
        else -> "Back"
    }
}

/** An open safe call sits under every screen, just above the bar, until whoever called it clears it; the top bar never moves. */
@Composable
private fun SafeCallFrame(vm: SafeCallViewModel, call: SafeCall?, content: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f)) { content() }
        if (call != null) SafeCallBanner(vm, call)
    }
}

/** How far the + stands above the tab bar's line. */
private val TAB_BAR_RISE = 25.dp

/** The ink + that starts anything new: a rounded square raised through the bar's top line, in a notch of the page colour. */
@Composable
private fun NewButton(modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(modifier.background(MaterialTheme.colorScheme.surface, RoundedCornerShape(22.dp)).padding(6.dp)) {
        Surface(onClick = onClick, shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.onSurface, contentColor = MaterialTheme.colorScheme.surface, modifier = Modifier.size(56.dp)) {
            Box(contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Add, "New", Modifier.size(28.dp)) }
        }
    }
}

/** The phone's tab bar: Today, Week and Us as words in the serif, the current one in ink under a diamond, then +. */
@Composable
private fun TabBar(tabs: List<TopLevel>, selected: (TopLevel) -> Boolean, onClick: (TopLevel) -> Unit, onNew: (() -> Unit)?) {
    // The + rises above the line. The strip it rises into stays see-through, so a page scrolls on under the button
    // instead of stopping at a hard edge (the page's own scaffold padding only reserves the bar below the line).
    Box(Modifier.fillMaxWidth()) {
      Column(Modifier.padding(top = if (onNew != null) TAB_BAR_RISE else 0.dp).fillMaxWidth().background(MaterialTheme.colorScheme.surface).windowInsetsPadding(WindowInsets.navigationBars)) {
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        Row(Modifier.fillMaxWidth().height(68.dp).padding(horizontal = 24.dp), verticalAlignment = Alignment.CenterVertically) {
            // Grouped on the left, the way the mockup has them, with + on its own at the right.
            Row(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(22.dp)) {
                tabs.forEach { t ->
                    val on = selected(t)
                    Box(
                        Modifier.height(56.dp).clip(MaterialTheme.shapes.small).selectable(selected = on, role = Role.Tab, onClick = { onClick(t) }).padding(horizontal = 4.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (on) Box(Modifier.align(Alignment.TopCenter).padding(top = 4.dp).size(6.dp).rotate(45f).background(MaterialTheme.colorScheme.primary))
                        Text(
                            t.label,
                            style = MaterialTheme.typography.titleLarge.copy(fontSize = 22.sp),
                            color = if (on) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.outline,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
      }
      if (onNew != null) NewButton(Modifier.align(Alignment.TopEnd).padding(end = 18.dp), onClick = onNew)
    }
}

@Composable
private fun ObeyNavHost(nav: NavHostController, usItems: List<UsItem>, switcher: SwitcherActions, onInvite: (() -> Unit)?, moreItems: List<UsItem> = emptyList(), sessionKey: String? = null, onNewGrid: () -> Unit = {}) {
    val settings = { nav.navigate(SettingsRoute) }
    val openTask = { id: String -> nav.navigate(TaskDetailRoute(id)) }
    NavHost(navController = nav, startDestination = TodayRoute) {
        composable<TodayRoute> {
            TodayScreen(
                onNewTask = { nav.navigate(TaskEditorRoute()) },
                onEditTask = { nav.navigate(TaskEditorRoute(taskId = it)) },
                onOpenTask = openTask,
                onOpenSettings = settings,
                onKits = { nav.navigate(KitsRoute) },
                onInvite = { nav.navigate(DynamicRoute(invite = true)) },
                onOpenTasks = { nav.navigate(TaskListRoute) },
                onOpenLocation = { nav.navigate(LocationRoute) },
                onOpenAgreement = { edit -> nav.navigate(if (edit) AgreementRoute(edit = true) else AgreementRoute(review = true)) },
                onOpenRules = { nav.navigate(RulesRoute) },
                onOpenProtocol = { nav.navigate(ProtocolEditorRoute(protocolId = it)) },
                onOpenScene = { nav.navigate(SceneRoute(it)) },
                onOpenChastity = { nav.navigate(ChastityRoute) },
                onOpenMood = { nav.navigate(DynamicRoute(page = "mood")) },
            )
        }
        composable<UpcomingRoute> {
            UpcomingScreen(
                onNewTask = { date -> nav.navigate(TaskEditorRoute(date = date?.toString())) },
                onEditTask = { nav.navigate(TaskEditorRoute(taskId = it)) },
                onOpenTask = openTask,
                onAllTasks = { nav.navigate(TaskListRoute) },
                onOpenSettings = settings,
            )
        }
        composable<MoreRoute> { MoreScreen(moreItems, onSettings = settings, onInvite = onInvite, sessionKey = sessionKey) }
        composable<UsRoute> { UsScreen(usItems, switcher, onDynamic = { nav.navigate(DynamicRoute()) }, onSettings = settings, onInvite = onInvite) }
        composable<RewardsRoute> { RewardsScreen(onOpenSettings = settings, onConsequences = { nav.navigate(ConsequencesRoute) }) }
        composable<ConsequencesRoute> { RewardsScreen(onOpenSettings = settings, consequences = true) }
        composable<RulesRoute> {
            RulesScreen(
                onOpenSettings = settings,
                onOpenProtocol = { nav.navigate(ProtocolEditorRoute(protocolId = it)) },
                onOpenLog = { nav.navigate(RuleLogRoute) },
                // Protocols are a tab inside Rules: switching replaces the page rather than stacking it.
                onProtocols = if (LocalFeatures.current.protocols) ({ nav.navigate(ProtocolsRoute) { popUpTo<RulesRoute> { inclusive = true } } }) else null,
            )
        }
        composable<RuleLogRoute> { RuleLogScreen(onBack = { nav.popBackStack() }, onOpenTask = openTask) }
        composable<ProtocolsRoute> {
            ProtocolsScreen(
                onOpen = { nav.navigate(ProtocolEditorRoute(protocolId = it)) },
                onNew = { nav.navigate(ProtocolEditorRoute()) },
                onOpenSettings = settings,
                onOpenLog = { nav.navigate(RuleLogRoute) },
                onRules = if (LocalFeatures.current.rules) ({ nav.navigate(RulesRoute) { popUpTo<ProtocolsRoute> { inclusive = true } } }) else null,
            )
        }
        composable<ProtocolEditorRoute> { ProtocolEditorScreen(onDone = { nav.popBackStack() }) }
        composable<NotesRoute> {
            NotesScreen(
                journal = false,
                onOpen = { nav.navigate(NoteEditorRoute(noteId = it)) },
                onNew = { nav.navigate(NoteEditorRoute()) },
                onOpenSettings = settings,
                onSwitch = if (LocalFeatures.current.journal) ({ nav.navigate(JournalRoute) { popUpTo<NotesRoute> { inclusive = true } } }) else null,
            )
        }
        composable<JournalRoute> {
            NotesScreen(
                journal = true,
                onOpen = { nav.navigate(NoteEditorRoute(noteId = it, journal = true)) },
                onNew = { nav.navigate(NoteEditorRoute(journal = true)) },
                onOpenSettings = settings,
                onSwitch = { nav.navigate(NotesRoute) { popUpTo<JournalRoute> { inclusive = true } } },
            )
        }
        composable<StatsRoute> { StatsScreen(onOpenSettings = settings, onOpenTask = openTask, onOpenCurfew = { nav.navigate(CurfewRoute) }, onOpenReview = { nav.navigate(MonthReviewRoute) }) }
        composable<MonthReviewRoute> { MonthReviewScreen(onOpenSettings = settings, onOpenStats = { month, who -> nav.navigate(StatsRoute(month, who)) }) }
        composable<AgreementRoute> { AgreementScreen(onOpenSettings = settings, onOpenNote = { nav.navigate(NoteEditorRoute(noteId = it)) }, onOpenLimits = { nav.navigate(LimitsRoute) }) }
        composable<ScenesRoute> { ScenesScreen(onOpenSettings = settings, onOpen = { nav.navigate(SceneRoute(it)) }, onAftercare = { nav.navigate(AftercareRoute) }) }
        composable<SceneRoute> { SceneScreen(onBack = { nav.popBackStack() }) }
        composable<AftercareRoute> { AftercareScreen(onBack = { nav.popBackStack() }) }
        composable<ChastityRoute> { ChastityScreen(onOpenSettings = settings) }
        composable<LimitsRoute> { LimitsScreen(onEdit = { nav.navigate(LimitsEditRoute) }) }
        composable<LimitsEditRoute> { LimitsEditScreen(onClose = { nav.popBackStack() }) }
        composable<LimitsProfileRoute> { app.obey.ui.limits.LimitsProfileScreen(onClose = { nav.popBackStack() }) }
        composable<TaskListRoute> {
            TaskListScreen(
                onOpen = openTask,
                onNew = { nav.navigate(TaskEditorRoute()) },
                onOpenSettings = settings,
                onKits = { nav.navigate(KitsRoute) },
            )
        }
        // After a kit is added, open what it added: tasks first, then rules, protocols, rewards, consequences.
        val kitAdded: (ApplyKitResult) -> Unit = { r ->
            android.widget.Toast.makeText(nav.context, r.describe(), android.widget.Toast.LENGTH_SHORT).show()
            val to: Any = when {
                r.tasks > 0 -> TaskListRoute
                r.rules > 0 -> RulesRoute
                r.protocols > 0 -> ProtocolsRoute
                r.rewards > 0 -> RewardsRoute
                else -> ConsequencesRoute
            }
            // On top of Kits, as on the web: Back returns to the kit, then Kits, then whatever opened Kits.
            nav.navigate(to) { launchSingleTop = true }
        }
        composable<KitsRoute> {
            KitsScreen(
                onAdded = { kitAdded(it) },
                onOpenKit = { nav.navigate(KitRoute(it)) },
                onNewKit = { nav.navigate(NewKitRoute) },
                onOpenShared = { nav.navigate(SharedKitRoute(it)) },
            )
        }
        composable<KitRoute> { entry ->
            KitScreen(entry.toRoute<KitRoute>().kitId, onBack = { nav.popBackStack() }, onAdded = { kitAdded(it) })
        }
        composable<NewKitRoute> {
            NewKitScreen(onBack = { nav.popBackStack() }, onSaved = { nav.navigate(KitRoute(it)) { popUpTo<NewKitRoute> { inclusive = true } } })
        }
        composable<SharedKitRoute> { entry ->
            SharedKitScreen(
                entry.toRoute<SharedKitRoute>().code,
                onBack = { nav.popBackStack() },
                onAdded = { kitAdded(it) },
                onSaved = { nav.navigate(KitRoute(it)) { popUpTo<SharedKitRoute> { inclusive = true } } },
            )
        }
        composable<TaskDetailRoute> {
            TaskDetailScreen(
                onBack = { nav.popBackStack() },
                onEdit = { nav.navigate(TaskEditorRoute(taskId = it)) },
                onHistory = { nav.navigate(TaskHistoryRoute(it)) },
                onOpenJournal = { nav.navigate(NoteEditorRoute(noteId = it, journal = true)) },
                // Deleting a task lands on All tasks, as on the web; All tasks already behind it is reused, not stacked twice.
                onDeleted = {
                    if (!nav.popBackStack<TaskListRoute>(inclusive = false)) nav.navigate(TaskListRoute) { popUpTo<TaskDetailRoute> { inclusive = true } }
                },
            )
        }
        composable<TaskHistoryRoute> { TaskHistoryScreen(onBack = { nav.popBackStack() }) }
        // Round 3: a panel over the page it was opened from, which stays drawn underneath (board 046).
        if (app.obey.ui.theme.Design.warm) dialog<TaskEditorRoute>(
            dialogProperties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
        ) {
            TaskEditorScreen(onDone = { nav.popBackStack() }, onNew = { nav.popBackStack(); onNewGrid() })
        } else composable<TaskEditorRoute> { TaskEditorScreen(onDone = { nav.popBackStack() }, onKits = { nav.navigate(KitsRoute) }) }
        composable<NoteEditorRoute> {
            NoteEditorScreen(
                onDone = { nav.popBackStack() },
                // Deleting lands on Notes or the Journal, as on the web; the list already behind it is reused.
                onDeleted = { journal ->
                    val list: Any = if (journal) JournalRoute else NotesRoute
                    if (!nav.popBackStack(list, inclusive = false)) nav.navigate(list) { popUpTo<NoteEditorRoute> { inclusive = true } }
                },
            )
        }
        composable<SettingsRoute> { SettingsScreen(onBack = { nav.popBackStack() }, onOpenDynamic = { nav.navigate(DynamicRoute()) }, onOpenLimits = { nav.navigate(LimitsProfileRoute) }, onOpenFeatures = { nav.navigate(DynamicRoute(features = true)) }) }
        composable<DynamicRoute> { entry -> DynamicScreen(startInvite = entry.toRoute<DynamicRoute>().invite, startFeatures = entry.toRoute<DynamicRoute>().features, startPage = entry.toRoute<DynamicRoute>().page, onBack = { nav.popBackStack() }, onPlaces = { nav.navigate(PlacesRoute) }, onLocation = { nav.navigate(LocationRoute) }, onCurfew = { nav.navigate(CurfewRoute) }) }
        composable<CurfewRoute> { app.obey.ui.location.CurfewScreen(onBack = { nav.popBackStack() }, onPlaces = { nav.navigate(PlacesRoute) }) }
        // Places are listed on Location now (mockup 22).
        composable<PlacesRoute> { app.obey.ui.location.LocationScreen(onCurfew = { nav.navigate(CurfewRoute) }) }
        composable<LocationRoute> { app.obey.ui.location.LocationScreen(onCurfew = { nav.navigate(CurfewRoute) }) }
    }
}

/** Opens a push's link (a web path, see [app.obey.push.PushLink]) as the matching screen; anything else lands on Today. */
private fun openLink(nav: NavHostController, link: app.obey.push.PushLink, f: Features) {
    val seg = link.segments
    val id = seg.getOrNull(1)
    val route: Any = when (seg.firstOrNull()) {
        "tasks" -> if (id != null) TaskDetailRoute(id, link.query["occurrence"]) else TaskListRoute
        "calendar" -> {
            link.query["plan"]?.let { app.obey.ui.plans.NewPlanRequest.open.value = app.obey.ui.plans.NewPlanRequest.Open(it, link.day()) }
            UpcomingRoute
        }
        "notes" -> if (id != null) NoteEditorRoute(noteId = id) else NotesRoute
        "journal" -> if (!f.journal) TodayRoute else if (id != null) NoteEditorRoute(noteId = id, journal = true) else JournalRoute
        "scenes" -> if (!f.scenes) TodayRoute else if (id != null) SceneRoute(id) else ScenesRoute
        "rules" -> if (f.rules) RulesRoute else TodayRoute
        "protocols" -> if (f.protocols) ProtocolsRoute else TodayRoute
        "rule-log" -> RuleLogRoute
        "rewards" -> if (f.points) RewardsRoute else TodayRoute
        "agreement" -> if (f.agreement) AgreementRoute() else TodayRoute
        "review" -> if (f.review) MonthReviewRoute else TodayRoute
        "chastity" -> if (f.chastity) ChastityRoute else TodayRoute
        "limits" -> if (f.limits) LimitsRoute else TodayRoute
        "location" -> if (f.location) LocationRoute else TodayRoute
        "curfew" -> if (f.location) CurfewRoute else TodayRoute
        "dynamic" -> DynamicRoute(page = id?.takeIf { it == "mood" || it == "checkins" })
        else -> TodayRoute
    }
    // The tabs open as tabs; anything else opens on top of Today, so back returns there.
    if (route == TodayRoute || route == UpcomingRoute) {
        nav.navigate(route) { popUpTo(nav.graph.findStartDestination().id) { saveState = true }; launchSingleTop = true; restoreState = true }
    } else {
        nav.navigate(route)
    }
}
