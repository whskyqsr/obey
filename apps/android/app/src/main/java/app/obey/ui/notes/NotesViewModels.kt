package app.obey.ui.notes

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import app.obey.api.Note
import app.obey.api.NoteComment
import app.obey.api.NoteInput
import app.obey.api.NoteKind
import app.obey.api.NoteRevision
import app.obey.api.NoteVisibility
import app.obey.api.ObeyApi
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.markdown.MarkdownEdits
import app.obey.ui.NoteEditorRoute
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.Load
import app.obey.ui.common.loadCatching
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import app.obey.api.userMessage
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

@HiltViewModel
class NotesViewModel @Inject constructor(
    private val api: ObeyApi,
    private val sessions: SessionRepository,
) : BaseViewModel() {
    private val _state = MutableStateFlow<Load<List<Note>>>(Load.Loading)
    val state: StateFlow<Load<List<Note>>> = _state.asStateFlow()
    val session: Session? get() = sessions.session
    /** Journal has its own feature switch; a submissive writes notes only when their Dominant allows it. */
    fun canWrite(journal: Boolean): Boolean = journal || sessions.session?.let { it.canManage || it.relationship?.subNotes != false } ?: true

    fun refresh() {
        viewModelScope.launch {
            if (_state.value !is Load.Ready) _state.value = Load.Loading
            _state.value = loadCatching {
                api.notes(sessions.requireRelationshipId())
                    .sortedWith(compareByDescending<Note> { it.pinned }.thenByDescending { it.updatedAt })
            }
            (_state.value as? Load.Ready)?.value?.let { loadReplies(it) }
        }
    }

    private val _replies = MutableStateFlow<Map<String, NoteComment>>(emptyMap())
    /** The partner's latest reply to each recent journal entry, quoted under it (mockup 07). */
    val replies: StateFlow<Map<String, NoteComment>> = _replies.asStateFlow()

    private suspend fun loadReplies(notes: List<Note>) {
        val entries = notes.filter { it.kind == NoteKind.Journal && it.commentCount > 0 }.sortedByDescending { it.createdAt }.take(30)
        val found = coroutineScope {
            entries.map { n ->
                async {
                    runCatching { api.noteComments(n.id) }.getOrNull()
                        ?.filter { it.authorId != n.authorId }
                        ?.maxByOrNull { it.createdAt }
                        ?.let { n.id to it }
                }
            }.awaitAll().filterNotNull().toMap()
        }
        _replies.value = found
    }

    /** Ticks a checklist item straight from the list's preview. */
    fun toggleCheck(note: Note, line: Int) = action {
        api.updateNote(note.id, note.toInput().copy(bodyMd = MarkdownEdits.toggleCheckbox(note.bodyMd, line)))
        refresh()
    }

    fun togglePin(note: Note) = action {
        api.updateNote(note.id, note.toInput().copy(pinned = !note.pinned))
        refresh()
    }
}

data class NoteDraft(
    val kind: NoteKind = NoteKind.Note,
    val title: String = "",
    val body: String = "",
    val visibility: NoteVisibility = NoteVisibility.Shared,
    val tags: String = "",
    val pinned: Boolean = false,
    val mood: Int? = null,
    val subCanEdit: Boolean = false,
) {
    fun toInput() = NoteInput(
        kind = kind,
        title = title.trim(),
        bodyMd = body,
        visibility = visibility,
        tags = tags.split(',').map { it.trim() }.filter { it.isNotEmpty() }.distinct().take(20).map { it.take(40) },
        pinned = pinned,
        mood = if (kind == NoteKind.Journal) mood else null,
        subCanEdit = subCanEdit && visibility == NoteVisibility.Shared,
    )

    companion object {
        fun from(n: Note) = NoteDraft(n.kind, n.title, n.bodyMd, n.visibility, n.tags.joinToString(", "), n.pinned, n.mood, n.subCanEdit)
    }
}

@HiltViewModel
class NoteEditorViewModel @Inject constructor(
    savedState: SavedStateHandle,
    private val api: ObeyApi,
    private val sessions: SessionRepository,
) : BaseViewModel() {
    private val route = savedState.toRoute<NoteEditorRoute>()
    private val noteId: String? = route.noteId
    /** Existing notes open read-only first. */
    val opensForReading: Boolean = noteId != null
    private val blank = NoteDraft(kind = if (route.journal) NoteKind.Journal else NoteKind.Note)
    val isNew: Boolean get() = original == null

    private var original: Note? = null
        set(value) {
            field = value
            _revisionCount.value = value?.revisionCount ?: 0
        }
    private val _revisionCount = MutableStateFlow(0)
    /** Earlier versions kept; above 0 the entry shows "Edited" and its history. */
    val revisionCount: StateFlow<Int> = _revisionCount.asStateFlow()
    private val _revisions = MutableStateFlow<List<NoteRevision>?>(null)
    val revisions: StateFlow<List<NoteRevision>?> = _revisions.asStateFlow()
    private var savedDraft = blank

    private val _load = MutableStateFlow<Load<Unit>>(if (noteId == null) Load.Ready(Unit) else Load.Loading)
    val load: StateFlow<Load<Unit>> = _load.asStateFlow()

    private val _draft = MutableStateFlow(blank)
    val draft: StateFlow<NoteDraft> = _draft.asStateFlow()

    /** The server decides: the author (unless a sub's notes are switched off), or the sub on a note opened up to them. */
    val canEdit: Boolean get() = original?.canEdit ?: true
    val isAuthor: Boolean get() = original == null || original?.authorId == sessions.session?.userId
    /** The saved journal entry that takes comments: shared ones only, since a private one has no one to reply. */
    val commentsNoteId: String? get() = original?.takeIf { it.kind == NoteKind.Journal && it.visibility == NoteVisibility.Shared }?.id
    /** The sub a Dominant can let edit a shared note, when the dynamic has one. */
    val subName: String? get() = sessions.session?.takeIf { it.canManage }?.relationship?.members?.firstOrNull { it.role == app.obey.api.Role.Submissive }?.displayName

    private val _closed = Channel<Unit>(Channel.CONFLATED)
    val closed = _closed.receiveAsFlow()
    /** A delete went through: true for a journal entry. The editor leaves for its list rather than going back. */
    private val _deleted = Channel<Boolean>(Channel.CONFLATED)
    val deleted = _deleted.receiveAsFlow()

    val dirty: Boolean get() = _draft.value != savedDraft

    init {
        if (noteId != null) load()
    }

    fun load() {
        val id = noteId ?: return
        viewModelScope.launch {
            _load.value = Load.Loading
            _load.value = loadCatching {
                val note = api.notes(sessions.requireRelationshipId()).firstOrNull { it.id == id }
                    ?: error("That note no longer exists")
                original = note
                savedDraft = NoteDraft.from(note)
                _draft.value = savedDraft
            }
        }
    }

    fun update(change: (NoteDraft) -> NoteDraft) {
        _draft.update(change)
        // Notes are a page you write on, saved as you go; journal entries keep their Save button.
        if (autosaves) scheduleSave()
    }

    enum class SaveState { Idle, Saving, Saved, Failed }
    private val _saveState = MutableStateFlow(SaveState.Idle)
    val saveState: StateFlow<SaveState> = _saveState.asStateFlow()
    val autosaves: Boolean get() = _draft.value.kind == NoteKind.Note && canEdit
    private var pending: Job? = null
    private val saving = Mutex()

    /** Changes wait a moment after the last keystroke, then go up one save at a time. */
    private fun scheduleSave() {
        pending?.cancel()
        pending = viewModelScope.launch {
            delay(800)
            // Once a save has started it finishes, so a new note is never made twice.
            withContext(NonCancellable) { saveNow() }
        }
    }

    private suspend fun saveNow(): Unit = saving.withLock {
        val d = _draft.value
        // A new note isn't made until it has something in it.
        if (d == savedDraft || (original == null && d.title.isBlank() && d.body.isBlank())) return@withLock
        _saveState.value = SaveState.Saving
        try {
            val saved = original?.let { api.updateNote(it.id, d.toInput()) }
                ?: api.createNote(sessions.requireRelationshipId(), d.toInput())
            original = saved
            savedDraft = d
            _saveState.value = SaveState.Saved
        } catch (c: CancellationException) {
            throw c
        } catch (t: Throwable) {
            _saveState.value = SaveState.Failed
            say(t.userMessage())
        }
        Unit
    }

    /** Leaving a note saves whatever is still waiting, then closes. */
    fun leave() {
        pending?.cancel()
        viewModelScope.launch {
            withContext(NonCancellable) { saveNow() }
            if (_saveState.value != SaveState.Failed || !dirty) _closed.trySend(Unit)
        }
    }

    /** When the saved note last changed, for its small print. */
    val updatedAt: String? get() = original?.updatedAt
    /** The submissive, for "Kitten can edit" under a note a Dominant opened up. */
    val subMember: String? get() = sessions.session?.relationship?.members?.firstOrNull { it.role == app.obey.api.Role.Submissive && it.userId != sessions.session?.userId }?.displayName

    fun save(close: Boolean) {
        val d = _draft.value
        if (d.title.isBlank() && d.body.isBlank()) {
            if (close) _closed.trySend(Unit)
            return
        }
        action {
            val saved = original?.let { api.updateNote(it.id, d.toInput()) }
                ?: api.createNote(sessions.requireRelationshipId(), d.toInput())
            original = saved
            savedDraft = d
            if (close) _closed.trySend(Unit) else say("Saved")
        }
    }

    fun loadRevisions() {
        val id = original?.id ?: return
        _revisions.value = null
        action { _revisions.value = api.noteRevisions(id) }
    }

    /** Who made an edit, as the history shows it. */
    fun editorName(userId: String): String = sessions.session?.let { if (it.userId == userId) "you" else it.nameOf(userId) } ?: "someone"

    fun delete() {
        pending?.cancel()
        val n = original ?: run { _closed.trySend(Unit); return }
        action {
            api.deleteNote(n.id)
            _deleted.trySend(n.kind == NoteKind.Journal)
        }
    }
}
