package app.obey.ui.rulelog

import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import app.obey.api.Consequence
import app.obey.api.ObeyApi
import app.obey.api.Protocol
import app.obey.api.Rule
import app.obey.api.RuleLogEntry
import app.obey.api.RuleLogInput
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.Load
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.loadCatching
import app.obey.ui.rules.inOrder
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.LocalDate
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** What can be picked in the log dialog: the dynamic's rules, protocols and consequences. */
data class LogChoices(val rules: List<Rule> = emptyList(), val protocols: List<Protocol> = emptyList(), val consequences: List<Consequence> = emptyList())

/** The broken-rule log: a Dominant logs for anyone, with a consequence if they like; anyone owns up to their own. */
@HiltViewModel
class RuleLogViewModel @Inject constructor(private val api: ObeyApi, private val sessions: SessionRepository) : BaseViewModel() {
    private val _state = MutableStateFlow<Load<List<RuleLogEntry>>>(Load.Loading)
    val state: StateFlow<Load<List<RuleLogEntry>>> = _state.asStateFlow()
    private val _choices = MutableStateFlow(LogChoices())
    val choices: StateFlow<LogChoices> = _choices.asStateFlow()
    /** Recent occurrences by their task, to say what came of each entry's consequence. */
    private val _outcomes = MutableStateFlow<Map<String, app.obey.api.Occurrence>>(emptyMap())
    val outcomes: StateFlow<Map<String, app.obey.api.Occurrence>> = _outcomes.asStateFlow()
    val session: Session? get() = sessions.session

    fun refresh() {
        viewModelScope.launch {
            if (_state.value !is Load.Ready) _state.value = Load.Loading
            _state.value = loadCatching { api.ruleLog(sessions.requireRelationshipId()) }
            val today = LocalDate.now()
            _outcomes.value = runCatching {
                api.occurrences(sessions.requireRelationshipId(), today.minusDays(30).toString(), today.plusDays(7).toString())
            }.getOrDefault(emptyList()).associateBy { it.seriesId }
        }
    }

    fun loadChoices(rules: Boolean, protocols: Boolean, consequences: Boolean) {
        viewModelScope.launch {
            val rel = sessions.requireRelationshipId()
            _choices.value = LogChoices(
                rules = if (rules) runCatching { api.rules(rel).inOrder() }.getOrDefault(emptyList()) else emptyList(),
                protocols = if (protocols) runCatching { api.protocols(rel).sortedWith(compareBy({ it.position }, { it.createdAt })) }.getOrDefault(emptyList()) else emptyList(),
                consequences = if (consequences) runCatching { api.consequences(rel) }.getOrDefault(emptyList()) else emptyList(),
            )
        }
    }

    fun add(input: RuleLogInput) = action {
        api.addRuleLog(sessions.requireRelationshipId(), input)
        say(if (input.consequence != null) "Logged, and the consequence is on their list" else "Logged")
        refresh()
    }

    fun delete(e: RuleLogEntry) = action { api.deleteRuleLog(e.id); refresh() }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RuleLogScreen(onBack: () -> Unit, onOpenTask: (String) -> Unit, vm: RuleLogViewModel = hiltViewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    LifecycleResumeEffect(Unit) {
        vm.refresh()
        onPauseOrDispose { }
    }
    WarmRuleLog(vm, snackbar, onBack, onOpenTask)
}

private sealed interface Broken {
    val label: String
    data class R(val rule: Rule, val number: Int) : Broken { override val label get() = "${app.obey.ui.rules.roman(number)}. ${rule.title}" }
    data class P(val protocol: Protocol) : Broken { override val label get() = protocol.title }
}

