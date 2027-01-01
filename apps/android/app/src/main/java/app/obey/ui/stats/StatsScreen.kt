package app.obey.ui.stats

import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.lifecycle.SavedStateHandle
import androidx.navigation.toRoute
import app.obey.api.MonthSummary
import app.obey.ui.StatsRoute
import java.time.YearMonth
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.viewModelScope
import app.obey.api.DynamicStats
import app.obey.api.ObeyApi
import app.obey.api.Role
import app.obey.data.SessionRepository
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.Load
import app.obey.ui.common.loadCatching
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.ZoneId
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

// "Month" (0 here) is a calendar month, the same stretch the monthly review counts, so the two always agree.
private const val MONTH = 0

@HiltViewModel
class StatsViewModel @Inject constructor(private val api: ObeyApi, private val sessions: SessionRepository, savedState: SavedStateHandle) : BaseViewModel() {
    val session get() = sessions.session
    private val route = savedState.toRoute<StatsRoute>()
    private val _days = MutableStateFlow(MONTH)
    val days: StateFlow<Int> = _days.asStateFlow()
    private val _month = MutableStateFlow(route.month?.takeIf { it <= YearMonth.now().toString() } ?: YearMonth.now().toString())
    val month: StateFlow<String> = _month.asStateFlow()
    private val _who = MutableStateFlow(
        route.who?.takeIf { w -> session?.relationship?.members.orEmpty().any { it.userId == w } }
            ?: session?.relationship?.members?.firstOrNull { it.role == Role.Submissive }?.userId ?: session?.userId,
    )
    val who: StateFlow<String?> = _who.asStateFlow()
    private val _state = MutableStateFlow<Load<DynamicStats>>(Load.Loading)
    val state: StateFlow<Load<DynamicStats>> = _state.asStateFlow()
    /** This month's review, for the way over to it while it's open. */
    private val _review = MutableStateFlow<MonthSummary?>(null)
    val review: StateFlow<MonthSummary?> = _review.asStateFlow()

    fun load(days: Int = _days.value, who: String? = _who.value, month: String = _month.value) {
        _days.value = days
        _who.value = who
        _month.value = month
        viewModelScope.launch {
            val zone = ZoneId.systemDefault().id
            val result = loadCatching {
                if (days == MONTH) api.monthStats(sessions.requireRelationshipId(), month, zone, who) else api.stats(sessions.requireRelationshipId(), days, zone, who)
            }
            if (days == _days.value && who == _who.value && month == _month.value) _state.value = result
        }
    }

    private val _ledger = MutableStateFlow<List<app.obey.api.LedgerEntry>>(emptyList())
    val ledger: StateFlow<List<app.obey.api.LedgerEntry>> = _ledger.asStateFlow()

    fun loadLedger() {
        val rel = session?.relationship ?: return
        if (!rel.features.points) return
        viewModelScope.launch { runCatching { api.ledger(rel.id) }.onSuccess { _ledger.value = it } }
    }

    fun loadReview() {
        val rel = session?.relationship ?: return
        if (!rel.features.review || rel.endedAt != null) return
        viewModelScope.launch { runCatching { api.month(rel.id, YearMonth.now().toString(), ZoneId.systemDefault().id) }.onSuccess { _review.value = it } }
    }
}

/**
 * Mockup 26: three serif numbers, then each task as a line with an ink bar, and points earned, spent and lost. Over
 * time, weekdays and mood follow on hairlines.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun StatsScreen(onOpenSettings: () -> Unit, onOpenTask: (String) -> Unit, onOpenCurfew: () -> Unit, onOpenReview: () -> Unit, vm: StatsViewModel = hiltViewModel()) {
    WarmStatsScreen(onOpenTask, onOpenCurfew, onOpenReview, vm)
}

