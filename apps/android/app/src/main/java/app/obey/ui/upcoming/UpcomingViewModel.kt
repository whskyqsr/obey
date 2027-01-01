package app.obey.ui.upcoming

import app.obey.ui.today.skipLabel
import androidx.lifecycle.viewModelScope
import app.obey.api.CalendarEvent
import app.obey.api.CompleteOccurrenceInput
import app.obey.api.ObeyApi
import app.obey.api.Occurrence
import app.obey.api.OccurrenceStatus
import app.obey.api.RescheduleInput
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.data.SettingsStore
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.Load
import app.obey.ui.common.loadCatching
import app.obey.ui.common.local
import app.obey.ui.common.parseInstant
import app.obey.ui.plans.covers
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

enum class CalendarView { Week, Month }

/** What's on screen: a week, or a month padded out to whole weeks, with the plans that touch it. */
data class CalendarData(
    val view: CalendarView,
    val anchor: LocalDate,
    val days: List<Pair<LocalDate, List<Occurrence>>>,
    val events: List<CalendarEvent> = emptyList(),
    /** Tasks that repeat every day: the week leaves them off a closed day and counts them instead. */
    val dailySeries: Set<String> = emptySet(),
) {
    val from: LocalDate get() = days.first().first
    val to: LocalDate get() = days.last().first

    fun eventsOn(day: LocalDate): List<CalendarEvent> = events.filter { it.covers(day) }
}

@HiltViewModel
class UpcomingViewModel @Inject constructor(
    private val api: ObeyApi,
    private val sessions: SessionRepository,
    private val settings: SettingsStore,
) : BaseViewModel() {
    private val firstDay get() = sessions.session?.weekStart ?: DayOfWeek.SUNDAY
    private fun startOf(day: LocalDate) = day.with(TemporalAdjusters.previousOrSame(firstDay))

    private val _view = MutableStateFlow(CalendarView.Week)
    val view: StateFlow<CalendarView> = _view.asStateFlow()

    /** Any day inside the week or month in view. */
    private val _anchor = MutableStateFlow(LocalDate.now())
    val anchor: StateFlow<LocalDate> = _anchor.asStateFlow()

    /** The day whose tasks show under the month grid; null shows the whole month. */
    private val _selected = MutableStateFlow<LocalDate?>(null)
    val selected: StateFlow<LocalDate?> = _selected.asStateFlow()

    private val _state = MutableStateFlow<Load<CalendarData>>(Load.Loading)
    val state: StateFlow<Load<CalendarData>> = _state.asStateFlow()

    val session: Session? get() = sessions.session

    init {
        viewModelScope.launch {
            if (settings.calendarView() == "month" && _view.value != CalendarView.Month) {
                _view.value = CalendarView.Month
                refresh()
            }
        }
    }

    fun setView(v: CalendarView) {
        if (v == _view.value) return
        _view.value = v
        // Keep the picked day in view when switching.
        _selected.value?.let { _anchor.value = it }
        viewModelScope.launch { settings.setCalendarView(if (v == CalendarView.Month) "month" else "week") }
        refresh()
    }

    fun step(dir: Long) {
        _anchor.value = if (_view.value == CalendarView.Week) _anchor.value.plusWeeks(dir) else _anchor.value.plusMonths(dir)
        if (_view.value == CalendarView.Month) _selected.value = null
        refresh()
    }

    fun goToday() {
        _anchor.value = LocalDate.now()
        _selected.value = null
        refresh()
    }

    /** Shows the week or month that holds [day], e.g. a plan a notification was about. */
    fun goTo(day: LocalDate) {
        if (_anchor.value == day) return
        _anchor.value = day
        _selected.value = null
        refresh()
    }

    fun select(day: LocalDate?) {
        _selected.value = day
    }

    private fun range(view: CalendarView, anchor: LocalDate): Pair<LocalDate, LocalDate> = when (view) {
        CalendarView.Week -> startOf(anchor).let { it to it.plusDays(6) }
        CalendarView.Month -> {
            val first = anchor.withDayOfMonth(1)
            val last = anchor.withDayOfMonth(anchor.lengthOfMonth())
            startOf(first) to startOf(last).plusDays(6)
        }
    }

    fun refresh() {
        val view = _view.value
        val anchor = _anchor.value
        val (from, to) = range(view, anchor)
        viewModelScope.launch {
            val current = _state.value
            if (current !is Load.Ready || current.value.view != view || current.value.from != from) _state.value = Load.Loading
            val result = loadCatching {
                val occ = api.occurrences(sessions.requireRelationshipId(), from.toString(), to.toString())
                    .filter { it.status != OccurrenceStatus.Cancelled }
                // Plans are newer than the rest of the API; an older server just shows none.
                val rel = sessions.requireRelationshipId()
                val events = runCatching { api.events(rel, from.toString(), to.toString()) }.getOrDefault(emptyList())
                val byDay = occ.groupBy { parseInstant(it.dueAt).local().toLocalDate() }
                val daily = runCatching { api.tasks(rel) }.getOrNull().orEmpty()
                    .filter { it.schedule.rule?.freq == app.obey.api.Frequency.Daily }.map { it.id }.toSet()
                CalendarData(
                    view,
                    anchor,
                    generateSequence(from) { it.plusDays(1) }.takeWhile { !it.isAfter(to) }
                        .map { d -> d to byDay[d].orEmpty().sortedBy { parseInstant(it.dueAt) } }
                        .toList(),
                    events.sortedBy { parseInstant(it.startsAt) },
                    daily,
                )
            }
            // Ignore stale results if the user paged on.
            if (view == _view.value && anchor == _anchor.value) _state.value = result
        }
    }

    /** A count task: [by] 1 for a tap, or [to] to set the count outright. */
    fun count(o: Occurrence, by: Int? = null, to: Int? = null, onMet: ((Occurrence) -> Unit)? = null) = action {
        val r = api.count(o.id, app.obey.api.CountChange(by = by, to = to)).copy(title = o.title)
        // A count that's sent with approval, proof, a mood or an entry opens the send dialog once it's met.
        if (onMet != null && r.readyToSend && !o.readyToSend) onMet(r) else say("${o.title}: ${r.countLine}")
        refresh()
    }

    /** A Dominant changing someone's finished task from the week, as from the history. */
    fun edit(entry: app.obey.api.HistoryEntry, fix: app.obey.ui.tasks.HistoryFix) = action {
        api.editOccurrence(entry.id, fix.toInput(entry))
        say(if (fix.status == OccurrenceStatus.Pending) "Marked not done" else "Changed")
        refresh()
    }

    fun undoComplete(o: Occurrence) = action {
        api.undoComplete(o.id)
        say("Marked not done")
        refresh()
    }

    fun complete(o: Occurrence, note: String? = null, mood: Int? = null, entry: String? = null) = action {
        api.complete(o.id, CompleteOccurrenceInput(noteMd = note?.takeIf { it.isNotBlank() }, mood = mood, journal = entry?.let { app.obey.api.JournalEntryInput(o.title, it) }))
        say("Marked “${o.title}” done")
        refresh()
    }

    fun skip(o: Occurrence) = action {
        val r = api.skip(o.id)
        say(if (r.applied) (if (o.skipLabel(asks = false) == "Skip") "Skipped" else "Excused") else "Asked to ${o.skipLabel(asks = false).lowercase()} “${o.title}”")
        refresh()
    }

    fun reschedule(o: Occurrence, input: RescheduleInput) = action {
        val r = api.reschedule(o.id, input)
        say(if (r.applied) "Rescheduled" else "Extension requested; waiting for approval")
        refresh()
    }
}
