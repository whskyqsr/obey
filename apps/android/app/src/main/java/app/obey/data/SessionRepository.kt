package app.obey.data

import android.content.Context
import app.obey.api.Me
import app.obey.api.Member
import app.obey.api.ObeyApi
import app.obey.api.Relationship
import app.obey.api.Role
import app.obey.api.userMessage
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update

/** The signed-in user, their relationships and which one is selected. */
data class Session(
    val me: Me,
    val relationship: Relationship?,
) {
    val userId: String get() = me.user.id
    /** The day calendars start the week on; Sunday unless the person chose Monday. */
    val weekStart: java.time.DayOfWeek get() = if (me.user.weekStart == "mon") java.time.DayOfWeek.MONDAY else java.time.DayOfWeek.SUNDAY
    val myMember: Member? get() = relationship?.members?.firstOrNull { it.userId == userId }
    val myRole: Role? get() = myMember?.role
    val partners: List<Member> get() = relationship?.members?.filter { it.userId != userId }.orEmpty()
    /** Ended dynamics, most recently ended first; opened from Settings or the start screen, read-only. */
    val past: List<Relationship> get() = me.relationships.filter { it.ended }.sortedByDescending { it.endedAt }

    /** An ended dynamic stays readable, but nothing in it can change. */
    val readOnly: Boolean get() = relationship?.ended == true

    /** On their own in a live dynamic (solo mode): they set and do their own tasks until a partner joins. */
    val solo: Boolean get() = myMember != null && relationship?.members?.size == 1 && !readOnly

    /** Dominants and switches, and anyone on their own, may create and approve things unless the dynamic has ended; the server enforces the real rules. */
    val canManage: Boolean get() = (myRole == Role.Dominant || myRole == Role.Switch || solo) && !readOnly

    /** Can start a task: a Dominant always, a submissive when the dynamic lets them add or suggest their own. */
    val addsTasks: Boolean get() = canManage || (myMember != null && !readOnly && relationship?.subTasks != app.obey.api.SubTasks.Off)

    /** A submissive's new task is a suggestion a Dominant approves first. */
    val suggestsTasks: Boolean get() = !canManage && relationship?.subTasks == app.obey.api.SubTasks.Ask

    /**
     * Whether this person may change or delete [task]: a Dominant any; a submissive one they added for themselves, while
     * it's still a suggestion or if the dynamic lets them add tasks straight away. Matches the API's requireOwnTask.
     */
    fun canEditTask(task: app.obey.api.Task): Boolean {
        if (readOnly) return false
        if (canManage) return true
        val own = task.createdBy == userId && task.assigneeId == userId && task.assignedConsequenceId == null
        return own && (task.suggested || relationship?.subTasks == app.obey.api.SubTasks.On)
    }

    fun nameOf(userId: String): String =
        relationship?.members?.firstOrNull { it.userId == userId }?.displayName
            ?: if (userId == this.userId) me.user.displayName else "Someone"
}

sealed interface SessionState {
    data object Loading : SessionState
    data class Error(val message: String) : SessionState
    data class Ready(val session: Session) : SessionState
}

@Singleton
class SessionRepository @Inject constructor(
    private val api: ObeyApi,
    private val settings: SettingsStore,
    private val offline: OfflineStore,
    @ApplicationContext private val context: Context,
) {
    private val _state = MutableStateFlow<SessionState>(SessionState.Loading)
    val state: StateFlow<SessionState> = _state.asStateFlow()

    val session: Session? get() = (_state.value as? SessionState.Ready)?.session

    /** Requires a session; ViewModels call this from screens that are only shown when Ready. */
    fun requireRelationshipId(): String =
        session?.relationship?.id ?: error("No relationship selected")

    suspend fun refresh() {
        if (_state.value !is SessionState.Ready) _state.value = SessionState.Loading
        try {
            val me = try {
                api.me().also { offline.saveMe(it) }
            } catch (e: java.io.IOException) {
                // No signal: open with what we knew last time, so Today still works.
                offline.me() ?: throw e
            }
            _state.value = SessionState.Ready(Session(me, pick(me, settings.selectedRelationshipId.first())))
        } catch (c: CancellationException) {
            throw c
        } catch (t: Throwable) {
            _state.value = SessionState.Error(t.userMessage())
        }
    }

    /** An ended dynamic opened to look back on; only until it's closed or the app starts again, never saved. */
    private var pastId: String? = null

    /**
     * The app only ever opens into a live dynamic. An ended one shows when it was opened on purpose ([pastId]); with
     * no live dynamic and none opened, it's null and the start screen shows, listing the ended ones.
     */
    private fun pick(me: app.obey.api.Me, selectedId: String?): Relationship? {
        val live = me.relationships.filter { !it.ended }
        return me.relationships.firstOrNull { it.id == pastId && it.ended } ?: live.firstOrNull { it.id == selectedId } ?: live.firstOrNull()
    }

    suspend fun select(relationshipId: String) {
        val ended = (_state.value as? SessionState.Ready)?.session?.me?.relationships?.firstOrNull { it.id == relationshipId }?.ended == true
        if (ended) {
            pastId = relationshipId
        } else {
            pastId = null
            settings.setSelectedRelationshipId(relationshipId)
        }
        val selectedId = settings.selectedRelationshipId.first()
        _state.update { s -> if (s is SessionState.Ready) SessionState.Ready(s.session.copy(relationship = pick(s.session.me, selectedId))) else s }
        // The widgets follow the dynamic that's open.
        if (!ended) app.obey.widget.Widgets.refresh(context)
    }

    /** Back from an ended dynamic to the live one, or to starting one. */
    suspend fun closePast() {
        pastId = null
        val selectedId = settings.selectedRelationshipId.first()
        _state.update { s -> if (s is SessionState.Ready) SessionState.Ready(s.session.copy(relationship = pick(s.session.me, selectedId))) else s }
    }

    /** Called after creating/joining/updating a relationship. */
    suspend fun onRelationshipChanged(rel: Relationship) {
        settings.setSelectedRelationshipId(rel.id)
        refresh()
    }

    /** On sign-out: forget the session and everything kept for offline use. */
    suspend fun clear() {
        pastId = null
        _state.value = SessionState.Loading
        offline.clear()
        app.obey.widget.Widgets.update(context)
    }
}
