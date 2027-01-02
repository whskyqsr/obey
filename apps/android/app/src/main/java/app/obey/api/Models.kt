@file:OptIn(ExperimentalSerializationApi::class)

package app.obey.api

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// Hand-written mirror of packages/contracts/src/index.ts. Keep the two in sync.
//
// Conventions:
// - zod `.nullable()` fields are Kotlin `T? = null` and are sent as explicit JSON null.
// - zod `.optional()` fields are `T? = null` with @EncodeDefault(NEVER) so a null is omitted
//   (zod rejects `null` for optional-but-not-nullable fields).
// - Timestamps are ISO-8601 strings; plain dates are "YYYY-MM-DD" strings. Parse with java.time.

@Serializable
enum class Role {
    @SerialName("dominant") Dominant,
    @SerialName("submissive") Submissive,
    @SerialName("switch") Switch,
}

/** Whether a submissive may add tasks for themselves: no, as suggestions a Dominant approves first, or straight away. */
@Serializable
enum class SubTasks {
    @SerialName("off") Off,
    @SerialName("ask") Ask,
    @SerialName("on") On,
}

@Serializable
enum class ReschedulePolicy {
    @SerialName("dominant_only") DominantOnly,
    @SerialName("request") Request,
    @SerialName("allowance") Allowance,
}

@Serializable
enum class Weekday(val short: String) {
    MO("Mon"), TU("Tue"), WE("Wed"), TH("Thu"), FR("Fri"), SA("Sat"), SU("Sun");

    /** ISO day number, Monday = 1. */
    val isoNumber: Int get() = ordinal + 1
}

@Serializable
enum class Frequency {
    @SerialName("daily") Daily,
    @SerialName("weekly") Weekly,
    @SerialName("monthly") Monthly,
    @SerialName("yearly") Yearly,
    @SerialName("cycle") Cycle,
}

@Serializable
enum class Anchor {
    @SerialName("calendar") Calendar,
    @SerialName("completion") Completion,
}

@Serializable
data class RecurrenceRule(
    val freq: Frequency,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val interval: Int? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val byWeekday: List<Weekday>? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val byMonthDay: List<Int>? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val nth: Int? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val cycleLength: Int? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val cycleDays: List<Int>? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val count: Int? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val until: String? = null,
)

@Serializable
data class Schedule(
    val start: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val rule: RecurrenceRule? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val anchor: Anchor? = null,
)

@Serializable
data class User(
    val id: String,
    val displayName: String,
    val email: String? = null,
    val avatarVersion: String? = null,
    /** "sun" or "mon": where calendars start the week. */
    val weekStart: String = "sun",
    /** Confirmed 18+ and accepted the rules for proof photos. */
    val proofTermsAccepted: Boolean = false,
    /** Show proof photos without the blur. */
    val revealProofs: Boolean = false,
    val quietHours: QuietHours? = null,
    /** Notification kinds turned off, e.g. "comments". */
    val mutedNotifications: List<String> = emptyList(),
    /** Pushes carry a partner's own words (a reminder, a note); off keeps them discreet. */
    val notifyDetails: Boolean = false,
)

@Serializable
data class NotifyDetailsInput(val notifyDetails: Boolean)

@Serializable
data class MutedNotificationsInput(val mutedNotifications: List<String>)

/** When pushes arrive without sound or vibration, as "HH:mm" in [timezone]; start after end spans midnight. */
@Serializable
data class QuietHours(val start: String, val end: String, val timezone: String)

/** A null [quietHours] turns them off, so it is always sent. */
@Serializable
data class QuietHoursInput(val quietHours: QuietHours?)

@Serializable
data class AcceptProofTermsInput(val adult: Boolean = true, val rules: Boolean = true)

@Serializable
data class VerificationEmailInput(val unused: Boolean? = null)

/** [sent] false: the server can't send its own email, so the app asks Firebase to send its stock one. */
@Serializable
data class VerificationEmailResult(val sent: Boolean)

@Serializable
data class RevealProofsInput(val revealProofs: Boolean)

@Serializable
data class ProofPhoto(val id: String, val occurrenceId: String, val uploaderId: String, val createdAt: String)

@Serializable
enum class ReportReason(val label: String) {
    @SerialName("minor") Minor("Shows someone under 18"),
    @SerialName("non_consensual") NonConsensual("Shared without someone's consent"),
    @SerialName("illegal") Illegal("Something illegal"),
    @SerialName("other") Other("Something else"),
}

@Serializable
data class ReportInput(
    val subjectId: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val photoId: String? = null,
    val reason: ReportReason,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val details: String? = null,
)

@Serializable
data class Created(val id: String)

/** A date the dynamic marks; [date] is YYYY-MM-DD. */
@Serializable
data class DynamicDate(val id: String, val label: String, val date: String)

@Serializable
data class Member(
    val userId: String,
    val displayName: String,
    val role: Role,
    val avatarVersion: String? = null,
    /** What their Android app last reported about location; null when it never has. */
    val locationStatus: LocationStatus? = null,
    /** Location watching paused by them; [locationPausedUntil] null means until they turn it back on. */
    val locationPaused: Boolean = false,
    val locationPausedUntil: String? = null,
    /** Their pushes carry a partner's own words; see [User.notifyDetails]. */
    val notifyDetails: Boolean = false,
    /** Whether they allow AI apps into this dynamic. AI apps reach it only once every member does. */
    val aiAccess: Boolean = false,
)

/** Whether this phone can notice arriving at and leaving places while Fealty is closed. */
@Serializable
enum class LocationStatus {
    @SerialName("ready") Ready,
    @SerialName("foreground_only") ForegroundOnly,
    @SerialName("denied") Denied,
    @SerialName("services_off") ServicesOff,
}

@Serializable
data class Relationship(
    val id: String,
    /** Optional; see [title]. */
    val name: String? = null,
    val members: List<Member>,
    val reschedulePolicy: ReschedulePolicy,
    val weeklyDelayAllowance: Int,
    val createdAt: String,
    val features: Features = Features(),
    /** Whether a submissive may write notes of their own. */
    val subNotes: Boolean = true,
    val subTasks: SubTasks = SubTasks.Off,
    /** Proof photos are deleted this many days after their task is settled; null keeps them. */
    val proofDays: Int? = null,
    /** When tasks with no due time are reminded about on their day, local "HH:mm"; a Dominant sets it. */
    val anytimeReminder: String = "20:00",
    val dates: List<DynamicDate> = emptyList(),
    /** When a partner left or blocked; an ended dynamic is kept read-only for both. */
    val endedAt: String? = null,
    val endedBy: String? = null,
    /** The open role swap, asked for or under way. */
    val roleSwap: RoleSwap? = null,
    /** The open pause, asked for or on. */
    val pause: DynamicPause? = null,
    /** What someone set up on their own before their partner joined, for a couple of weeks after they do. */
    val soloSetup: SoloSetup? = null,
) {
    val ended: Boolean get() = endedAt != null
}

/** A Dominant and a submissive trading roles. While [active], the members' roles are already swapped. */
@Serializable
data class RoleSwap(
    val id: String,
    val requestedBy: String,
    val partnerId: String,
    /** "pending" or "active". */
    val status: String,
    /** Null: until someone swaps back. */
    val endsAt: String? = null,
    val pauseTasks: Boolean,
    val createdAt: String,
    val startedAt: String? = null,
) {
    val active: Boolean get() = status == "active"
}

/** The whole dynamic on hold: asked for by a submissive, or on until someone resumes it. */
@Serializable
data class DynamicPause(
    val id: String,
    val requestedBy: String? = null,
    /** "asked" or "active". */
    val status: String,
    val createdAt: String,
    val startedAt: String? = null,
    val reason: String? = null,
) {
    val active: Boolean get() = status == "active"
}

/** Counts of what was set up before the second member joined. */
@Serializable
data class SoloSetup(
    val setById: String,
    val joinerId: String,
    val joinedAt: String,
    val tasks: Int,
    val rules: Int,
    val rewards: Int,
    val consequences: Int,
)

@Serializable
data class RoleSwapInput(val endsAt: String?, val pauseTasks: Boolean)

/** Leaving ends the dynamic for both; the people in [block] can never pair with you again. */
@Serializable
data class LeaveInput(val block: List<String> = emptyList())

/** Parts of the app a dynamic can switch off; switched-off parts are hidden for everyone in it. Tasks and notes are always on. */
@Serializable
data class Features(
    val points: Boolean = true,
    val consequences: Boolean = true,
    val rules: Boolean = true,
    val protocols: Boolean = true,
    val journal: Boolean = true,
    val stats: Boolean = true,
    val review: Boolean = true,
    val location: Boolean = true,
    val agreement: Boolean = true,
    val scenes: Boolean = true,
    /** Off until a dynamic switches it on. */
    val chastity: Boolean = false,
    val limits: Boolean = true,
)

/** The relationship's name, or the partners' names when it has none. */
fun Relationship.title(myId: String): String {
    name?.let { return it }
    val names = members.filter { it.userId != myId }.map { it.displayName }
    return when (names.size) {
        0 -> "Just you"
        1 -> names[0]
        else -> names.dropLast(1).joinToString(", ") + " & " + names.last()
    }
}

@Serializable
data class Me(val user: User, val relationships: List<Relationship>)

@Serializable
data class UpdateMeInput(val displayName: String)

@Serializable
data class WeekStartInput(val weekStart: String)

@Serializable
data class CreateRelationshipInput(val name: String?, val role: Role)

@Serializable
data class Invite(val code: String, val expiresAt: String, val role: Role? = null) {
    /** The link a partner opens to join; the web app handles sign-in and accepting. */
    val link: String get() = "${app.obey.BuildConfig.WEB_URL.trimEnd('/')}/join/$code"
}

/** What an invite shows before it's accepted; [role] null leaves the role to the person joining. */
@Serializable
data class InvitePreview(val code: String, val relationshipId: String, val inviterName: String, val role: Role? = null, val alreadyMember: Boolean = false)

/** An invite code from a pasted link or a bare code. */
fun parseInviteCode(text: String): String {
    val t = text.trim()
    return (Regex("/join/([A-Za-z0-9]{4,16})").find(t)?.groupValues?.get(1) ?: t).uppercase()
}

/** [role] is what the person joining becomes; null lets them choose. */
@Serializable
data class CreateInviteInput(val role: Role?)

@Serializable
data class JoinRelationshipInput(val code: String, val role: Role)

@Serializable
data class UpdateRelationshipInput(
    /** "" clears the name. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val name: String? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val reschedulePolicy: ReschedulePolicy? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val weeklyDelayAllowance: Int? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val features: Features? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val subNotes: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val subTasks: SubTasks? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val anytimeReminder: String? = null,
    /** The whole list, replacing what's stored. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val dates: List<DynamicDate>? = null,
)

/** How long proof photos are kept; null (sent as null) keeps them. Either partner may change it. */
@Serializable
data class ProofDaysInput(val proofDays: Int?)

/** One step of a ritual; ids are made by the app and only need to be unique within the task. */
@Serializable
data class TaskStep(val id: String, val title: String)

enum class CountState { Short, Ok, Over }

/** A tap adds one ([by] = 1); a correction sets the count outright ([to]). */
@Serializable
data class CountChange(val by: Int? = null, val to: Int? = null)

@Serializable
data class TickStepInput(val stepId: String, val done: Boolean)

/** A Dominant's answer to a task a submissive suggested, with a line back if they like. */
@Serializable
data class DecideSuggestionInput(val approve: Boolean, val note: String? = null)

@Serializable
data class TaskInput(
    val title: String,
    val bodyMd: String = "",
    val assigneeId: String,
    val points: Int = 0,
    val missPenalty: Int = 0,
    val rewardId: String? = null,
    val consequenceId: String? = null,
    /** A consequence handed out for a miss is due this many days later (0 = that day), by consequenceDueTime or all day. */
    val consequenceDueDays: Int = 1,
    val consequenceDueTime: String? = null,
    val proofRequired: Boolean = false,
    val approvalRequired: Boolean = false,
    val schedule: Schedule,
    /** "HH:mm" or null for all-day. */
    val dueTime: String? = null,
    val timezone: String,
    val graceMinutes: Int = 0,
    /** A ritual's steps, done in order from the run sheet; empty for an ordinary task. */
    val steps: List<TaskStep> = emptyList(),
    /** Only doable in the last this-many minutes before it's due; null for any time. */
    val windowMinutes: Int? = null,
    /** A check-in: marking it done asks the assignee how they feel. */
    val askMood: Boolean = false,
    /** A journal task: marking it done means writing a journal entry; bodyMd is the prompt. */
    val asksJournal: Boolean = false,
    /** A count task is marked once each time and done when the count is between these; both null is an ordinary task. */
    val countMin: Int? = null,
    val countMax: Int? = null,
    /** "task" books points and penalties once; "count" for each one counted, short or over. */
    val countPer: String = "task",
    /** A location task: done by getting to this place by the due time. */
    val placeId: String? = null,
    /** With a place: how long to stay once there; leaving sooner is a miss. */
    val stayMinutes: Int? = null,
    /** "default" (Fealty's reminder), "custom" ([reminderText], in the Dominant's words) or "none". */
    val reminder: String = "default",
    val reminderText: String? = null,
)

@Serializable
data class Task(
    val id: String,
    val relationshipId: String,
    val title: String,
    val bodyMd: String = "",
    val assigneeId: String,
    val points: Int = 0,
    val missPenalty: Int = 0,
    val rewardId: String? = null,
    val consequenceId: String? = null,
    val consequenceDueDays: Int = 1,
    val consequenceDueTime: String? = null,
    val proofRequired: Boolean = false,
    val approvalRequired: Boolean = false,
    val schedule: Schedule,
    val dueTime: String? = null,
    val timezone: String,
    val graceMinutes: Int = 0,
    val steps: List<TaskStep> = emptyList(),
    val windowMinutes: Int? = null,
    val askMood: Boolean = false,
    val asksJournal: Boolean = false,
    val summary: String,
    val countMin: Int? = null,
    val countMax: Int? = null,
    val countPer: String = "task",
    val placeId: String? = null,
    val stayMinutes: Int? = null,
    val reminder: String = "default",
    val reminderText: String? = null,
    /** Set when this one-off task is a consequence handed out on its own. */
    val assignedConsequenceId: String? = null,
    val active: Boolean,
    /** Set while a Dominant has it paused: nothing comes due until they resume it. */
    val pausedAt: String? = null,
    /** Added from a kit, waiting for the Dominant to look it over and send it; only they see it until then. */
    val draft: Boolean = false,
    /** A submissive suggested it for themselves; nothing comes due until a Dominant approves it. */
    val suggested: Boolean = false,
    val createdBy: String,
    val createdAt: String,
) {
    fun toInput() = TaskInput(
        title = title, bodyMd = bodyMd, assigneeId = assigneeId, points = points, missPenalty = missPenalty,
        rewardId = rewardId, consequenceId = consequenceId, consequenceDueDays = consequenceDueDays,
        consequenceDueTime = consequenceDueTime, proofRequired = proofRequired,
        approvalRequired = approvalRequired, schedule = schedule, dueTime = dueTime, timezone = timezone,
        graceMinutes = graceMinutes, steps = steps, windowMinutes = windowMinutes, askMood = askMood, asksJournal = asksJournal,
        countMin = countMin, countMax = countMax, countPer = countPer, placeId = placeId, stayMinutes = stayMinutes,
        reminder = reminder, reminderText = reminderText,
    )
}

@Serializable
enum class OccurrenceStatus {
    @SerialName("pending") Pending,
    @SerialName("submitted") Submitted,
    @SerialName("completed") Completed,
    @SerialName("missed") Missed,
    @SerialName("excused") Excused,
    @SerialName("cancelled") Cancelled,
}

@Serializable
data class Occurrence(
    val id: String,
    val seriesId: String,
    val title: String,
    val assigneeId: String,
    val points: Int,
    val originalDate: String,
    val dueAt: String,
    val rescheduled: Boolean,
    val status: OccurrenceStatus,
    val completedAt: String? = null,
    /** Set when it was marked done offline and reached the server later. */
    val syncedAt: String? = null,
    val noteMd: String? = null,
    /** "YYYY-MM-DD": the first day the assignee may complete it; null when any time is fine. */
    val opensOn: String? = null,
    val photoCount: Int = 0,
    /** Needs a photo or a note before it can be marked done. */
    val proofRequired: Boolean = false,
    /** A Dominant approves it once it's marked done (a count task: once it's sent). */
    val approvalRequired: Boolean = false,
    val commentCount: Int = 0,
    /** The ritual's steps (empty for an ordinary task) and the ids ticked off so far. */
    val steps: List<TaskStep> = emptyList(),
    val stepsDone: List<String> = emptyList(),
    /** When the task's window opens, if it has one. */
    val opensAt: String? = null,
    /** A check-in asks for a mood when it's marked done; mood is the answer, 1 (awful) to 5 (great). */
    val askMood: Boolean = false,
    val mood: Int? = null,
    /** A Dominant has seen this check-in's mood (said "seen" or replied). */
    val moodSeen: Boolean = false,
    /** A consequence (handed out on its own or for a miss), which a "lets off" reward can excuse. */
    val consequence: Boolean = false,
    /** Until when the assignee can still take back their own Done; null when they can't (not done, or approved). */
    val undoUntil: String? = null,
    /** A journal task: its prompt, and the entry written for it once done. */
    val asksJournal: Boolean = false,
    val journalPrompt: String? = null,
    val journalNoteId: String? = null,
    /** A Dominant saw this miss and left it missed, so it no longer needs them. */
    val missConfirmed: Boolean = false,
    /** In occurrence lists, a miss's consequence still to be done (its title), which a Dominant can drop while keeping the miss. */
    val missConsequence: String? = null,
    /** A count task's bounds (both null for an ordinary task) and how many have been marked. */
    val countMin: Int? = null,
    val countMax: Int? = null,
    val countPer: String = "task",
    val count: Int = 0,
    /** A location task's place and stay, when they got there, and when they left before the stay was up. */
    val placeId: String? = null,
    val stayMinutes: Int? = null,
    val arrivedAt: String? = null,
    val leftAt: String? = null,
    /** When they may leave: the end of the stay once there, or a curfew's end. */
    val stayUntil: String? = null,
    /** One night of a curfew; never shown as a task. */
    val curfew: Boolean = false,
    /** Done on this phone with no signal and not sent yet; never from the server. */
    @kotlinx.serialization.Transient val waitingToSync: Boolean = false,
) {
    /** Done by getting to a place (and staying, if it says so) rather than by tapping done. */
    val isPlaced: Boolean get() = placeId != null

    /** At the place now, waiting out the stay. */
    val isStaying: Boolean get() = status == OccurrenceStatus.Pending && arrivedAt != null && stayMinutes != null

    /** Marked once each time it's done (cups of water, edges) instead of once. */
    val isCounted: Boolean get() = countMin != null || countMax != null

    /** The assignee can still take back this Done: until it's due, unless a Dominant approved it. */
    val canUndo: Boolean get() = undoUntil?.let { app.obey.ui.common.parseInstant(it).isAfter(java.time.Instant.now()) } == true

    /** "exactly 3", "at least 8", "no more than 2", "3–5". */
    val countBounds: String get() = when {
        countMin != null && countMax != null -> if (countMin == countMax) "exactly $countMin" else "$countMin–$countMax"
        countMin != null -> "at least $countMin"
        else -> "no more than $countMax"
    }

    /** A count task that asks for approval, proof, a mood or an entry: the assignee sends it once, when the count is met. */
    val sentWhenMet: Boolean get() = isCounted && (approvalRequired || proofRequired || askMood || asksJournal)

    /** Its count is met and it's waiting to be sent. "At most" counts go at the deadline instead. */
    val readyToSend: Boolean get() = sentWhenMet && countMin != null && status == OccurrenceStatus.Pending && countState() == CountState.Ok

    fun countState(n: Int = count): CountState = when {
        countMax != null && n > countMax -> CountState.Over
        countMin != null && n < countMin -> CountState.Short
        else -> CountState.Ok
    }

    /** "5 of at least 8", "3 of 3–5 · done, up to 2 more", "4 of exactly 3 · over by 1". */
    val countLine: String get() {
        // Round 3 reads "5 of 8" (board 012).
        val base = "$count of $countBounds".let { it.replace(" of exactly ", " of ")}
        return when {
            countState() == CountState.Over -> "$base · over by ${count - countMax!!}"
            readyToSend -> "$base · ready to send"
            status != OccurrenceStatus.Completed -> base
            countMax != null && countMin != countMax && count == countMax -> "$base · at the limit"
            countMax != null && countMin != countMax -> "$base · done, up to ${countMax - count} more"
            else -> "$base · done"
        }
    }

    /** Whether the count can still change: the assignee's while it's open and not past due; a Dominant's any time. */
    fun canCount(mine: Boolean, manager: Boolean): Boolean {
        val live = status == OccurrenceStatus.Pending || status == OccurrenceStatus.Completed || (status == OccurrenceStatus.Missed && !missConfirmed)
        return live && (manager || (mine && isOpen() && java.time.Instant.parse(dueAt).isAfter(java.time.Instant.now())))
    }

    /**
     * Tomorrow's daily task waits for its day, and a task with a window waits for it to open; the API refuses
     * either before then.
     */
    fun isOpen(today: java.time.LocalDate = java.time.LocalDate.now(), now: java.time.Instant = java.time.Instant.now()) =
        (opensOn == null || !java.time.LocalDate.parse(opensOn).isAfter(today)) &&
            (opensAt == null || !java.time.Instant.parse(opensAt).isAfter(now))

    val isRitual: Boolean get() = steps.isNotEmpty()

    /** "2 of 4 steps" */
    val stepProgress: String get() = "${stepsDone.size} of ${steps.size} steps"
}

/** A past occurrence in a task's history, with the points it earned or cost. */
@Serializable
data class TaskStats(
    val done: Int,
    val missed: Int,
    val excused: Int,
    /** done / (done + missed); null before anything was due. */
    val rate: Double? = null,
    val streak: Int,
    val bestStreak: Int,
    val lastDoneAt: String? = null,
)

/** A task's current streak and its last few results, oldest first: "completed", "missed" or "excused". */
@Serializable
data class TaskStreak(
    val taskId: String,
    val streak: Int,
    val recent: List<String> = emptyList(),
)

@Serializable
data class AssignConsequenceInput(
    val assigneeId: String,
    val date: String,
    val dueTime: String?,
    val timezone: String,
    val reason: String,
    val approvalRequired: Boolean,
)

@Serializable
data class HistoryEntry(
    val id: String,
    val originalDate: String,
    val dueAt: String,
    val status: OccurrenceStatus,
    val completedAt: String? = null,
    val syncedAt: String? = null,
    val noteMd: String? = null,
    val pointsDelta: Int = 0,
    val editedBy: String? = null,
    /** A ritual's steps and the ones ticked; a count task's bounds and count. */
    val steps: List<TaskStep> = emptyList(),
    val stepsDone: List<String> = emptyList(),
    val countMin: Int? = null,
    val countMax: Int? = null,
    val count: Int = 0,
) {
    val isCounted: Boolean get() = countMin != null || countMax != null

    val countBounds: String get() = when {
        countMin != null && countMax != null -> if (countMin == countMax) "exactly $countMin" else "$countMin–$countMax"
        countMin != null -> "at least $countMin"
        else -> "no more than $countMax"
    }

    fun countState(n: Int): CountState = when {
        countMax != null && n > countMax -> CountState.Over
        countMin != null && n < countMin -> CountState.Short
        else -> CountState.Ok
    }
}

/** A Dominant's correction from the history: completed, missed, excused, or pending (set back to not done). */
@Serializable
data class EditOccurrenceInput(
    val status: OccurrenceStatus,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val completedAt: String? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val noteMd: String? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val stepsDone: List<String>? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val count: Int? = null,
)

@Serializable
data class CompleteOccurrenceInput(
    @EncodeDefault(EncodeDefault.Mode.NEVER) val noteMd: String? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val mood: Int? = null,
    /** A journal task's entry, saved to the journal and shared. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val journal: JournalEntryInput? = null,
    /** When it was done, for a completion made offline. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val doneAt: String? = null,
)

@Serializable
data class JournalEntryInput(val title: String = "", val bodyMd: String)

/** Done, missed and excused counts; [rate] is done / (done + missed), null when nothing was due. */
@Serializable
data class Tally(val done: Int = 0, val missed: Int = 0, val excused: Int = 0, val rate: Double? = null)

@Serializable
data class StatsTotals(val done: Int, val missed: Int, val excused: Int, val rate: Double? = null, val onTime: Int = 0, val moved: Int = 0)

@Serializable
data class StatsBucket(val start: String, val done: Int, val missed: Int, val excused: Int, val rate: Double? = null)

@Serializable
data class TaskTally(val taskId: String, val title: String, val active: Boolean, val streak: Int, val curfew: Boolean = false, val done: Int, val missed: Int, val excused: Int, val rate: Double? = null)

/**
 * How one person's tasks went over the last [days] days, or over the calendar [month] when set. [bucket] is "day", "week"
 * or "month"; [weekdays] starts on Sunday.
 */
@Serializable
data class DynamicStats(
    val days: Int,
    val month: String? = null,
    val totals: StatsTotals,
    val previous: Tally,
    val bucket: String,
    val buckets: List<StatsBucket>,
    val weekdays: List<Tally>,
    val tasks: List<TaskTally>,
)

@Serializable
data class MonthFocusInput(val goal: String, val taskIds: List<String> = emptyList())

@Serializable
data class MonthReviewInput(val rating: Int, val wentWell: String = "", val workOn: String = "")

/** The month's one goal, and the tasks that count towards it. [setBy] is null once that person has left. */
@Serializable
data class MonthFocus(val goal: String, val taskIds: List<String>, val setBy: String? = null, val updatedAt: String)

/** One person's look back on a month: how well the focus was kept (1 to 5), and two answers. */
@Serializable
data class MonthReview(val userId: String, val rating: Int, val wentWell: String = "", val workOn: String = "", val updatedAt: String)

@Serializable
data class FocusTaskTally(val taskId: String, val title: String, val done: Int, val missed: Int, val excused: Int, val rate: Double? = null)

/**
 * A month in the dynamic: its focus, how the sub's ([subjectId]) tasks went against the month before, and the reviews.
 * [reviews] holds your own answers, and everyone else's once you've given yours.
 */
@Serializable
data class MonthSummary(
    val month: String,
    val subjectId: String? = null,
    val focus: MonthFocus? = null,
    val reviewOpensOn: String,
    val reviewOpen: Boolean,
    val reviews: List<MonthReview> = emptyList(),
    val waitingOn: List<String> = emptyList(),
    val totals: Tally,
    val previous: Tally,
    val focusTasks: List<FocusTaskTally> = emptyList(),
    /** The month's average mood, kept for older apps; [moods] is what the review shows. */
    val mood: Double? = null,
    /** The sub's check-in moods this month, oldest first. */
    val moods: List<MoodPoint> = emptyList(),
)

@Serializable
data class MoodPoint(val at: String, val mood: Int)

@Serializable
data class PastMonth(val month: String, val goal: String? = null, val myRating: Int? = null, val rate: Double? = null)

/** One point on the mood graph: a check-in answer, or a journal entry with a mood. */
@Serializable
data class MoodEntry(
    val at: String,
    val userId: String,
    val mood: Int,
    /** From a mood check-in that also asked about energy: 1 (drained) to 5 (energized). */
    val energy: Int? = null,
    /** "checkin" or "journal". */
    val source: String,
    val title: String = "",
    val note: String? = null,
    val occurrenceId: String? = null,
    val noteId: String? = null,
)

/** One person's mood check-in setting. A Dominant who turned it on for them (setBy) is the only one who can change it. */
@Serializable
data class MoodCheckinSetting(
    val userId: String,
    val on: Boolean,
    val times: List<String> = emptyList(),
    /** 0 (Sunday) to 6; null for every day. */
    val days: List<Int>? = null,
    val energy: Boolean = true,
    val setBy: String? = null,
    /** The zone the times are in, and whose it is: the person's own once their app has reported it. */
    val timezone: String? = null,
    val zoneOf: String? = null,
    /** The check-in open for them now ("09:00"), answered or not, and whether they've answered it. */
    val open: String? = null,
    val openAnswered: Boolean = false,
    /** When their next check-in is asked, for "Next check-in at 12:00 PM". */
    val nextAt: String? = null,
)

@Serializable
data class MoodCheckinSettingInput(
    val on: Boolean,
    val times: List<String>,
    val days: List<Int>? = null,
    val energy: Boolean,
    val timezone: String,
)

/** A check-in answer: mood 1 (low) to 5 (great), energy 1 (drained) to 5 (energized). */
@Serializable
data class MoodCheckin(
    val id: String,
    val userId: String,
    val slot: String? = null,
    val date: String,
    val mood: Int,
    val energy: Int? = null,
    /** Feeling words picked with it, in order. */
    val words: List<String> = emptyList(),
    val note: String? = null,
    val createdAt: String,
    val seen: Boolean = false,
    /** Waits in my Needs you: a partner's low mood, or one with a word I chose to be told about. */
    val flagged: Boolean = false,
    val reply: String? = null,
    val replyBy: String? = null,
)

@Serializable
data class MoodCheckinInput(
    val mood: Int,
    val energy: Int? = null,
    val note: String? = null,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) val words: List<String> = emptyList(),
    val slot: String? = null,
    val timezone: String,
)

/** Changing my own answer within [MOOD_CHANGE_MINUTES] of sending it. Nulls are sent, so a note can be cleared. */
@Serializable
data class MoodCheckinChange(
    val mood: Int,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) val energy: Int? = null,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) val note: String? = null,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS) val words: List<String> = emptyList(),
)

const val MOOD_CHANGE_MINUTES = 60L

/** Feeling words everyone starts with (Jake, Jan 2 2027); each person can hide some or add their own. */
val MOOD_WORDS = listOf("Overwhelmed", "Anxious", "Insecure", "Irritable", "Calm", "Excited", "Energetic", "Restless", "Content", "Worried", "Affectionate", "Silly")

/** "Anxious, affectionate": the first word as given, the rest lower case. */
fun feelingLine(words: List<String>) = words.mapIndexed { i, w -> if (i == 0) w else w.lowercase() }.joinToString(", ")

/** Case-insensitive, first spelling kept, blanks dropped. */
fun uniqueWords(words: List<String>): List<String> {
    val seen = mutableSetOf<String>()
    return words.map { it.trim() }.filter { it.isNotEmpty() && seen.add(it.lowercase()) }
}

@Serializable
data class MoodWordsInput(val words: List<String>)

@Serializable
data class MoodReplyInput(val text: String)

@Serializable
data class MoodAlertsInput(val alerts: String)

/** Everyone's settings, my check-in that's due ("09:00") and recent answers. */
@Serializable
data class MoodCheckins(
    val settings: List<MoodCheckinSetting> = emptyList(),
    /** When I'm told my partner answered: "all", "low" or "off". */
    val alerts: String = "all",
    val due: String? = null,
    val recent: List<MoodCheckin> = emptyList(),
    /** Each member's words to pick from, by user id. */
    val words: Map<String, List<String>> = emptyMap(),
    /** My partner's words that always tell me and wait in my Needs you. */
    val alertWords: List<String> = emptyList(),
)

@Serializable
data class ReviewOccurrenceInput(
    val approve: Boolean,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val noteMd: String? = null,
    /** Posted as a comment on the task, e.g. what to fix when sending it back. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val comment: String? = null,
)

@Serializable
data class CommentInput(val body: String)

/** What the comment list shows, from a due date's comments or a journal entry's. */
interface Comment {
    val id: String
    val authorId: String
    val body: String
    val createdAt: String
}

/** One message in the conversation on a due date. */
@Serializable
data class OccurrenceComment(
    override val id: String,
    val occurrenceId: String,
    override val authorId: String,
    override val body: String,
    override val createdAt: String,
) : Comment

/** A reply under a journal entry. */
@Serializable
data class NoteComment(
    override val id: String,
    val noteId: String,
    override val authorId: String,
    override val body: String,
    override val createdAt: String,
) : Comment

@Serializable
enum class RescheduleScope {
    @SerialName("this") This,
    @SerialName("following") Following,
}

/** Give exactly one of [delayHours] or [dueAt] (ISO-8601 with offset). */
@Serializable
data class RescheduleInput(
    val scope: RescheduleScope = RescheduleScope.This,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val delayHours: Int? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val dueAt: String? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val reason: String? = null,
)

@Serializable
enum class RescheduleStatus {
    @SerialName("requested") Requested,
    @SerialName("approved") Approved,
    @SerialName("declined") Declined,
    @SerialName("applied") Applied,
}

@Serializable
data class RescheduleRequest(
    val id: String,
    /** Shared by the rows of one whole-day request, which are decided together. */
    val groupId: String? = null,
    val occurrenceId: String,
    /** The task's title, so a request card can name it. */
    val title: String = "",
    val requestedBy: String,
    val scope: RescheduleScope,
    /** "move", or "cancel" when asking to call the task off. */
    val kind: String = "move",
    val fromDueAt: String,
    val toDueAt: String,
    val reason: String? = null,
    val status: RescheduleStatus,
    val createdAt: String,
)

@Serializable
data class RescheduleResult(
    val applied: Boolean,
    val request: RescheduleRequest? = null,
    val occurrence: Occurrence,
)

/** One task a plan runs into, sorted out: moved to [dueAt], or called off ("cancel"). */
@Serializable
data class PlanRescheduleItem(val occurrenceId: String, val action: String, @EncodeDefault(EncodeDefault.Mode.NEVER) val dueAt: String? = null)

@Serializable
data class PlanRescheduleInput(val items: List<PlanRescheduleItem>, @EncodeDefault(EncodeDefault.Mode.NEVER) val reason: String? = null)

@Serializable
data class PlanRescheduleResult(val applied: Boolean, val groupId: String, val requests: List<RescheduleRequest>, val occurrences: List<Occurrence>)

/** "More time for today": delay several occurrences together, decided as one request. */
@Serializable
data class RescheduleDayInput(
    val occurrenceIds: List<String>,
    val delayHours: Int,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val reason: String? = null,
)

@Serializable
data class RescheduleDayResult(
    val applied: Boolean,
    val groupId: String,
    val requests: List<RescheduleRequest>,
    val occurrences: List<Occurrence>,
)

/** A delay a sub took from their weekly allowance, which their Dominant hears about. */
@Serializable
data class DelayUsed(
    val id: String,
    val requestedBy: String,
    val items: List<DelayItem>,
    val reason: String? = null,
    val createdAt: String,
    /** Delays left this week, of [allowance]. */
    val left: Int,
    val allowance: Int,
)

@Serializable
data class DelayItem(val occurrenceId: String, val title: String, val fromDueAt: String, val toDueAt: String)

@Serializable
data class DecideInput(
    val approve: Boolean,
    /** "Reschedule instead": this one task moves here, whatever was asked. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val dueAt: String? = null,
    /** Decide only this task, not its whole group. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val item: Boolean? = null,
)

@Serializable
enum class LedgerKind {
    @SerialName("completion") Completion,
    @SerialName("miss") Miss,
    @SerialName("redemption") Redemption,
    @SerialName("adjustment") Adjustment,
    @SerialName("delay") Delay,
}

@Serializable
data class LedgerEntry(
    val id: String,
    val userId: String,
    val delta: Int,
    val kind: LedgerKind,
    val note: String,
    val createdBy: String? = null,
    val createdAt: String,
    /** A redemption: the reward, and the consequence it lets them off, if it's that kind. */
    val rewardId: String? = null,
    val occurrenceId: String? = null,
    val consequenceTitle: String? = null,
    /** When a Dominant marked it redeemed (gave it), who did, and what they said. Null is waiting on them. */
    val redeemedAt: String? = null,
    val redeemedBy: String? = null,
    val redeemNote: String? = null,
)

@Serializable
data class RedeemInput(@EncodeDefault(EncodeDefault.Mode.NEVER) val consequenceOccurrenceId: String? = null)

@Serializable
data class MarkRedeemedInput(@EncodeDefault(EncodeDefault.Mode.NEVER) val note: String? = null)

@Serializable
data class Balance(val userId: String, val balance: Int)

@Serializable
data class AdjustPointsInput(val userId: String, val delta: Int, val note: String)

@Serializable
data class RewardInput(
    val title: String,
    val bodyMd: String = "",
    val cost: Int,
    /** Lets the sub off one of their consequences, excused once a Dominant marks it redeemed. */
    val letsOff: Boolean = false,
    /** Takes this much off their running lock once marked redeemed. */
    val lockMinutes: Int? = null,
)

@Serializable
data class Reward(
    val id: String,
    val relationshipId: String,
    val title: String,
    val bodyMd: String = "",
    val cost: Int,
    val letsOff: Boolean = false,
    val lockMinutes: Int? = null,
    val createdAt: String,
)

@Serializable
data class ConsequenceInput(
    val title: String,
    val bodyMd: String = "",
    val severity: Int = 1,
    /** Adds this much to their running lock instead of making a task. */
    val lockMinutes: Int? = null,
)

@Serializable
data class Consequence(
    val id: String,
    val relationshipId: String,
    val title: String,
    val bodyMd: String = "",
    val severity: Int = 1,
    val lockMinutes: Int? = null,
    val createdAt: String,
)

@Serializable
data class RuleInput(
    val title: String,
    val bodyMd: String = "",
    val category: String? = null,
)

@Serializable
data class Protocol(
    val id: String,
    val relationshipId: String,
    val title: String,
    val bodyMd: String = "",
    /** The rule this protocol spells out, if any. */
    val ruleId: String? = null,
    val position: Int = 0,
    val createdAt: String,
)

@Serializable
data class ProtocolInput(
    val title: String,
    val bodyMd: String = "",
    val ruleId: String? = null,
)

/** A full ordering of rules or protocols, top first. */
@Serializable
data class ReorderInput(val ids: List<String>)

@Serializable
data class Rule(
    val id: String,
    val relationshipId: String,
    val title: String,
    val bodyMd: String = "",
    val category: String? = null,
    val position: Int = 0,
    val createdAt: String,
)

@Serializable
enum class NoteKind {
    @SerialName("note") Note,
    @SerialName("journal") Journal,
}

@Serializable
enum class NoteVisibility {
    @SerialName("private") Private,
    @SerialName("shared") Shared,
}

@Serializable
data class NoteInput(
    val kind: NoteKind = NoteKind.Note,
    val title: String = "",
    val bodyMd: String,
    val visibility: NoteVisibility = NoteVisibility.Shared,
    val tags: List<String> = emptyList(),
    val pinned: Boolean = false,
    /** 1..5 or null. */
    val mood: Int? = null,
    /** On a Dominant's shared note: the submissive may edit its title, text and tags. */
    val subCanEdit: Boolean = false,
)

@Serializable
data class Note(
    val id: String,
    val relationshipId: String,
    val authorId: String,
    val kind: NoteKind = NoteKind.Note,
    val title: String = "",
    val bodyMd: String,
    val visibility: NoteVisibility = NoteVisibility.Shared,
    val tags: List<String> = emptyList(),
    val pinned: Boolean = false,
    val mood: Int? = null,
    val subCanEdit: Boolean = false,
    /** Whether the current user may change it; the server decides. */
    val canEdit: Boolean = false,
    val commentCount: Int = 0,
    /** Earlier versions kept of the title and text; more than 0 means it was edited. */
    val revisionCount: Int = 0,
    val createdAt: String,
    val updatedAt: String,
) {
    fun toInput() = NoteInput(kind, title, bodyMd, visibility, tags, pinned, mood, subCanEdit)
}

/** A note's title and text before an edit; [createdAt] is when [editorId]'s edit replaced it. */
@Serializable
data class NoteRevision(
    val id: String,
    val noteId: String,
    val editorId: String,
    val title: String,
    val bodyMd: String,
    val createdAt: String,
)

/** A device this account gets push on; only the token's end is sent, enough to spot this one. */
@Serializable
data class DeviceStatus(
    val platform: String,
    val tokenTail: String,
    val registeredAt: String,
    val lastSentAt: String? = null,
    val lastError: String? = null,
)

@Serializable
data class RegisterDeviceInput(val token: String, val platform: String = "android")

@Serializable
data class ApiError(val error: String, val details: kotlinx.serialization.json.JsonElement? = null)

/** A plan on the shared calendar. All-day plans run from local midnight to the midnight after their last day. */
@Serializable
data class CalendarEventInput(
    val title: String,
    val startsAt: String,
    val endsAt: String,
    val allDay: Boolean = false,
    /** All-day plans: the first and last day, so the plan shows on those dates for everyone. */
    val startDate: String? = null,
    val endDate: String? = null,
    /** Whether the partner is in on it; only then do their tasks count as clashing. */
    val withPartner: Boolean = false,
    val noteMd: String? = null,
    /** Excuse the tasks that fall due during it; a submissive's plan asks a Dominant first. */
    val pauseTasks: Boolean = false,
    /** Only when making a plan. */
    val repeat: PlanRepeat? = null,
    /** Editing one plan of a repeating plan: "one", or "following" for it and the ones after. */
    val applyTo: String? = null,
)

/** How a plan repeats; each repeat is its own plan, made up front until [until]. */
@Serializable
data class PlanRepeat(
    /** day, week, 2weeks or month. */
    val every: String,
    val until: String,
    val timezone: String,
)

@Serializable
data class PauseAnswerInput(val approve: Boolean, val keep: List<String> = emptyList())

@Serializable
data class KeepTasksInput(val keep: List<String>)

/** A task a plan would skip. */
@Serializable
data class PausableTask(val seriesId: String, val title: String)

@Serializable
data class CalendarEvent(
    val id: String,
    val relationshipId: String,
    val authorId: String,
    val title: String,
    /** As sent: for an all-day plan, its author's midnights. Read [startsAt] instead. */
    @SerialName("startsAt") val sentStartsAt: String,
    @SerialName("endsAt") val sentEndsAt: String,
    val allDay: Boolean = false,
    /** All-day plans: the first and last day (inclusive), the same for everyone wherever they are. */
    val startDate: String? = null,
    val endDate: String? = null,
    val withPartner: Boolean = false,
    val noteMd: String? = null,
    /** Shared by the plans of one repeating plan. */
    val seriesId: String? = null,
    val repeat: PlanRepeat? = null,
    val pauseTasks: Boolean = false,
    /** asked: waiting on a Dominant; approved: tasks during it are skipped; declined: they aren't. */
    val pauseStatus: String? = null,
    /** Tasks a Dominant kept on during it while the rest are skipped. */
    val keptSeriesIds: List<String> = emptyList(),
    /** The tasks it would skip, to choose which to keep on. */
    val pausable: List<PausableTask> = emptyList(),
    /** Tasks still to do that fall due during the plan, for the people it involves. */
    val conflictIds: List<String> = emptyList(),
    /** Someone else (a Dominant) moved its end; the author is shown it until they close the card. */
    val changedBy: String? = null,
    val previousEndsAt: String? = null,
    val changeNote: String? = null,) {
    /** When it starts here; an all-day plan starts at this person's own midnight on its first day, wherever it was made. */
    val startsAt: String get() = localDay(startDate) ?: sentStartsAt

    /** When it ends here; an all-day plan ends at this person's midnight after its last day. */
    val endsAt: String get() = localDay(endDate, after = true) ?: sentEndsAt

    private fun localDay(day: String?, after: Boolean = false): String? {
        if (!allDay || day == null || startDate == null || endDate == null) return null
        val d = runCatching { java.time.LocalDate.parse(day) }.getOrNull() ?: return null
        return (if (after) d.plusDays(1) else d).atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toString()
    }
}

/** A Dominant moving when someone else's plan ends; nothing else of theirs can be changed. */
@Serializable
data class PlanEndInput(val endsAt: String, val note: String? = null)

/** A broken rule or protocol; [title] is what it was called when logged. */
@Serializable
data class RuleLogEntry(
    val id: String,
    val relationshipId: String,
    val subjectId: String,
    val loggedBy: String,
    val ruleId: String? = null,
    val protocolId: String? = null,
    val title: String,
    val note: String = "",
    val occurredOn: String,
    val consequenceTaskId: String? = null,
    val createdAt: String,
)

@Serializable
data class RuleLogConsequence(val consequenceId: String, val date: String, val dueTime: String?, val timezone: String, val approvalRequired: Boolean)

@Serializable
data class RuleLogInput(
    val subjectId: String,
    val ruleId: String?,
    val protocolId: String?,
    val note: String,
    val occurredOn: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val consequence: RuleLogConsequence? = null,
)

/** A ready-made set of tasks, rules and protocols; the catalog lives on the server. */
@Serializable
data class StarterKit(val id: String, val title: String, val description: String, val icon: String, val items: List<KitItem>)

/** One thing a kit adds. Never who a task is for, places, photos or history. */
@Serializable
data class KitItem(
    val key: String,
    /** "task", "rule", "protocol", "reward" or "consequence". */
    val kind: String,
    val title: String,
    val bodyMd: String? = null,
    /** Tasks: absent for a one-off. */
    val repeat: RecurrenceRule? = null,
    val anchor: Anchor? = null,
    val dueTime: String? = null,
    val points: Int? = null,
    val proofRequired: Boolean? = null,
    val steps: List<String>? = null,
    val consequenceKey: String? = null,
    val rewardKey: String? = null,
    val ruleKey: String? = null,
    val cost: Int? = null,
)

@Serializable
data class ApplyKitInput(
    val items: List<String>,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val assigneeId: String? = null,
    val timezone: String,
    val start: String,
)

@Serializable
/** [drafts]: tasks for someone else, waiting for the Dominant to look over and send. */
data class ApplyKitResult(val tasks: Int, val rules: Int, val protocols: Int, val rewards: Int = 0, val consequences: Int = 0, val drafts: Int = 0)

/** A kit someone saved from a dynamic: theirs alone, shareable by code. */
@Serializable
data class Kit(
    val id: String,
    val title: String,
    val description: String,
    val items: List<KitItem>,
    val shareCode: String? = null,
    val createdAt: String,
)

@Serializable
data class KitInput(
    val title: String,
    val description: String,
    val tasks: List<String>,
    val rules: List<String>,
    val protocols: List<String>,
    val rewards: List<String>,
    val consequences: List<String>,
)

@Serializable
data class KitPatch(val title: String, val description: String, val keep: List<String>)

/** A shared kit as anyone with its code sees it. */
@Serializable
data class SharedKit(val code: String, val title: String, val description: String, val items: List<KitItem>)

/** "That's fine": keep these tasks as they are alongside a plan; they stop counting as clashes. */
@Serializable
data class DismissClashesInput(val occurrenceIds: List<String>)

/** Yellow: slow down and check in. Red: stop; tasks that slip while it's on are excused. */
@Serializable
enum class SafeLevel {
    @SerialName("yellow") Yellow,
    @SerialName("red") Red,
}

@Serializable
data class SafeCall(
    val id: String,
    val relationshipId: String,
    val callerId: String,
    val level: SafeLevel,
    val note: String = "",
    val createdAt: String,
    val clearedAt: String? = null,
    val clearedBy: String? = null,
)

/** The dynamic's open safe call, if any, and the most recent ones. */
@Serializable
data class SafeCalls(val active: SafeCall? = null, val recent: List<SafeCall> = emptyList())

@Serializable
data class SafeCallInput(val level: SafeLevel, val note: String = "")

/** A spot a Dominant saved for location tasks; arriving anywhere inside the radius counts. */
@Serializable
data class PlaceInput(
    val name: String,
    val address: String? = null,
    val lat: Double,
    val lng: Double,
    val radiusM: Int = 150,
)

@Serializable
data class Place(
    val id: String,
    val relationshipId: String,
    val name: String,
    val address: String? = null,
    val lat: Double,
    val lng: Double,
    val radiusM: Int,
    val createdAt: String,
    /** Active tasks that use it. */
    val taskTitles: List<String> = emptyList(),
) {
    fun toInput() = PlaceInput(name = name, address = address, lat = lat, lng = lng, radiusM = radiusM)
}

/** An address or business from place search, nearest first. */
@Serializable
data class PlaceSearchResult(val name: String, val address: String, val lat: Double, val lng: Double)

/** A signed link to satellite tiles through the api, good for a couple of hours; tiles is null when satellite view is off. */
@Serializable
data class ImageryLink(val tiles: String? = null, val attribution: String? = null)

/** The phone noticed arriving at a task's place ("enter"), or the person tapped I'm here ("checkin"). */
@Serializable
data class ArriveOccurrenceInput(
    val kind: String,
    val lat: Double,
    val lng: Double,
    val accuracyM: Int,
    /** When it happened, if it was held back offline. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val at: String? = null,
)

@Serializable
data class LeaveOccurrenceInput(@EncodeDefault(EncodeDefault.Mode.NEVER) val at: String? = null)

@Serializable
data class ReportLocationInput(val status: LocationStatus)

/** [until] null pauses until it's turned back on. */
@Serializable
data class PauseLocationInput(val until: String?)

/**
 * A sub's curfew: home by [time] each night at the place, in until [until]. A time before noon is just after midnight.
 * With [weekendTime], [time] is for Sun–Thu nights and [weekendTime] for Fri–Sat nights.
 */
@Serializable
data class CurfewInput(
    val enabled: Boolean,
    val assigneeId: String,
    val placeId: String,
    val time: String,
    val weekendTime: String? = null,
    val until: String,
    val points: Int = 0,
    val missPenalty: Int = 0,
    val consequenceId: String? = null,
    val timezone: String,
    /** Getting home asks the sub to tell the Dominant they're home. */
    val reportHome: Boolean = false,
)

/** The night Today shows: from an hour before curfew until it ends, or a broken one a Dominant hasn't settled. */
@Serializable
data class CurfewNight(
    val occurrenceId: String,
    val assigneeId: String,
    val placeId: String,
    val dueAt: String,
    val endsAt: String,
    val status: OccurrenceStatus,
    val arrivedAt: String? = null,
    val leftAt: String? = null,
    val missConfirmed: Boolean = false,
    /** Their phone can't check location, so they say "I'm home" themselves. */
    val canTap: Boolean = false,
    /** The latest note a Dominant left about this night (say, with a declined ask). */
    val note: String? = null,
    /** The curfew asks them to tell the Dominant they're home; when they did, and the line they sent. */
    val reportHome: Boolean = false,
    val toldAt: String? = null,
    val toldNote: String? = null,
)

@Serializable
data class TellHomeInput(@EncodeDefault(EncodeDefault.Mode.NEVER) val note: String? = null)

/** A plan in the coming week that runs into a curfew night. */
@Serializable
data class CurfewClash(
    val occurrenceId: String,
    val dueAt: String,
    val endsAt: String,
    val eventId: String,
    val eventTitle: String,
    val eventStartsAt: String,
    val eventEndsAt: String,
)

@Serializable
data class Curfew(
    val settings: CurfewInput? = null,
    val night: CurfewNight? = null,
    val clashes: List<CurfewClash> = emptyList(),
    /** Pending asks for more time: a sub sees their own, a Dominant all of them. */
    val requests: List<CurfewRequest> = emptyList(),
    /** The last seven nights that have started, oldest first. */
    val recent: List<CurfewNightResult> = emptyList(),
)

@Serializable
data class CurfewNightResult(val dueAt: String, val status: OccurrenceStatus)

/** A sub asking for a later curfew one night; it lapses at that night's curfew if nobody answers. */
@Serializable
data class CurfewRequest(
    val id: String,
    val occurrenceId: String,
    /** The plan it was asked from, if any. */
    val eventId: String? = null,
    val eventTitle: String? = null,
    val requestedBy: String,
    val fromDueAt: String,
    val untilAt: String,
    val reason: String? = null,
)

@Serializable
data class CurfewRequestInput(val occurrenceId: String, val until: String, val reason: String? = null, val eventId: String? = null)

@Serializable
data class ApproveCurfewRequestInput(val until: String? = null)

@Serializable
data class CurfewCheckInput(val startsAt: String, val endsAt: String)

/** The curfew night a plan being made runs into. */
@Serializable
data class CurfewCheckNight(val occurrenceId: String, val dueAt: String, val endsAt: String)

@Serializable
data class CurfewCheck(val night: CurfewCheckNight? = null)

@Serializable
data class ExcuseCurfewInput(val occurrenceId: String)

/** A section of the agreement as it's proposed. Text bodies are plain lines ("- " starts a bullet); rules and protocols sections list those pages. */
@Serializable
data class AgreementSectionInput(val id: String, val kind: String = "text", val title: String, val body: String = "", val noteId: String? = null)

/** Proposing a version: the whole page, a review date (YYYY-MM-DD), and a line for the partner about what changed. */
@Serializable
data class AgreementInput(val sections: List<AgreementSectionInput>, val reviewBy: String? = null, val note: String = "")

@Serializable
data class AgreementFeedbackInput(val note: String)

/** A line of a section against the version in force before it: "same", "add" or "del". */
@Serializable
data class AgreementLine(val op: String, val text: String)

@Serializable
data class AgreementSection(
    val id: String,
    /** "text", "rules" or "protocols". */
    val kind: String = "text",
    val title: String,
    val body: String = "",
    val noteId: String? = null,
    val noteTitle: String? = null,
    val items: List<String> = emptyList(),
    /** "new", "changed" or "same", against the version before. */
    val change: String = "same",
    val lines: List<AgreementLine> = emptyList(),
)

@Serializable
data class AgreementSignature(val userId: String, val agreedAt: String)

@Serializable
data class AgreementFeedback(val userId: String? = null, val note: String = "", val at: String)

@Serializable
data class AgreementVersion(
    val id: String,
    val relationshipId: String,
    val number: Int,
    /** "proposed", "changes_requested", "agreed" or "superseded". */
    val status: String,
    val sections: List<AgreementSection> = emptyList(),
    val removed: List<String> = emptyList(),
    val changes: Int = 0,
    val reviewBy: String? = null,
    val note: String = "",
    val proposedBy: String? = null,
    val proposedAt: String,
    val agreements: List<AgreementSignature> = emptyList(),
    val agreedAt: String? = null,
    val feedback: AgreementFeedback? = null,
) {
    val open: Boolean get() = status == "proposed" || status == "changes_requested"
}

@Serializable
data class AgreementVersionSummary(
    val id: String,
    val number: Int,
    val status: String,
    val proposedBy: String? = null,
    val proposedAt: String,
    val agreedAt: String? = null,
    val changes: Int = 0,
)

/** The version in force, the open proposal if there is one, and every version newest first. */
@Serializable
data class Agreement(
    val current: AgreementVersion? = null,
    val proposal: AgreementVersion? = null,
    val versions: List<AgreementVersionSummary> = emptyList(),
    /** Rules and protocols added or removed since the version in force was written. */
    val drift: List<AgreementDrift> = emptyList(),
)

/** [kind]: "rules" or "protocols"; [verb]: "added" or "removed". */
@Serializable
data class AgreementDrift(val kind: String, val verb: String, val title: String)

@Serializable
data class AgreementTemplate(val sections: List<AgreementSectionInput>)

/** A rule or protocol someone else added, changed or removed, until this person marks it seen. */
@Serializable
data class LibraryChange(
    val id: String,
    /** "rules" or "protocols". */
    val kind: String,
    /** "added", "changed" or "removed". */
    val verb: String,
    val itemId: String,
    val title: String,
    val changedBy: String? = null,
    val createdAt: String,
)

@Serializable
data class SeenLibraryChangesInput(val ids: List<String>)

/** Something a partner decided or changed that a push told me about, kept on Today until I hide it (a week at most). */
@Serializable
data class Update(
    val id: String,
    /** As the push said it, but naming the task: "Sam approved Lines". */
    val body: String,
    val byId: String? = null,
    /** The task it's about, to open; null when it isn't about one. */
    val taskId: String? = null,
    val createdAt: String,
)

@Serializable
data class HideUpdatesInput(val ids: List<String>)

/** Aftercare offered when logging a scene or writing a plan; anything else can be typed in. */
val AFTERCARE = listOf("Water", "Blanket", "Cuddles", "Snack", "Quiet time", "Talking it through")

/** A scene as logged: either partner logs it, and anyone in the dynamic can change it. [timezone] is where it happened, for the next-day check-in. */
@Serializable
data class SceneInput(
    val title: String = "",
    val occurredAt: String,
    val timezone: String,
    val what: String = "",
    /** "none", "yellow" or "red". */
    val safeword: String = "none",
    val aftercare: List<String> = emptyList(),
)

/** One person's side, written alone and shared once. */
@Serializable
data class SceneSideInput(val mood: Int, val worked: String = "", val change: String = "", val need: String = "")

@Serializable
data class SceneSide(
    val userId: String,
    val mood: Int,
    val worked: String = "",
    val change: String = "",
    val need: String = "",
    val sharedAt: String,
)

/** "How are you feeling after last night?", the day after. */
@Serializable
data class SceneCheckInput(val mood: Int, val note: String = "")

/** [seen]: someone else has seen a check-in that asked for them (see [wantsPartner]). */
@Serializable
data class SceneCheck(val userId: String, val mood: Int, val note: String = "", val at: String, val seen: Boolean = false) {
    /** Feeling bad or low, or anything written in "still need": the others should hear about it. */
    val wantsPartner: Boolean get() = mood <= 2 || note.isNotBlank()
}

@Serializable
data class Scene(
    val id: String,
    val title: String = "",
    val occurredAt: String,
    val timezone: String,
    val what: String = "",
    /** "none", "yellow" or "red". */
    val safeword: String = "none",
    val aftercare: List<String> = emptyList(),
    val loggedBy: String? = null,
    val createdAt: String,
    /** When the next-day check-in opens (10:00 the day after, where it happened). */
    val checkFrom: String,
    /** Everyone who has shared their side. */
    val shared: List<String> = emptyList(),
    /** My side, and the others' once I've shared mine. */
    val sides: List<SceneSide> = emptyList(),
    val checks: List<SceneCheck> = emptyList(),
    /** Whether I've closed the others' aftercare plans on Today. */
    val aftercareDone: Boolean = false,
    val commentCount: Int = 0,
)

/** What someone needs after a scene; only they edit it. */
@Serializable
data class AftercarePlanInput(val needs: List<String>, val note: String = "")

@Serializable
data class AftercarePlan(val userId: String, val needs: List<String> = emptyList(), val note: String = "", val updatedAt: String? = null)

/** A comment under a scene. */
@Serializable
data class SceneComment(
    override val id: String,
    val sceneId: String,
    override val authorId: String,
    override val body: String,
    override val createdAt: String,
) : Comment

// Chastity

@Serializable
data class ChastityLockInput(
    val wearerId: String? = null,
    /** Null: until the keyholder releases them. */
    val minutes: Int? = null,
    val hideTime: Boolean = false,
    /** "keyholder" or "keybox". */
    val keyMode: String = "keyholder",
)

@Serializable
data class ChastityLock(
    val id: String,
    val relationshipId: String,
    val wearerId: String,
    val keyholderId: String,
    /** pending, active, break, ended, declined or cancelled. */
    val status: String,
    val keyMode: String,
    val minutes: Int? = null,
    val hideTime: Boolean = false,
    val startedAt: String? = null,
    /** Null when open-ended, and for a wearer whose keyholder hides the time. */
    val endsAt: String? = null,
    val timeHidden: Boolean = false,
    val breakEndsAt: String? = null,
    val hasKeybox: Boolean = false,
    val canSeeKeybox: Boolean = false,
    val createdAt: String,
    val endedAt: String? = null,
    /** "time" or "released". */
    val endReason: String? = null,
) {
    val running: Boolean get() = status == "active" || status == "break"
}

@Serializable
data class ChastityEvent(
    val id: String,
    val lockId: String,
    /** started, time, release_ask, break, photo_ask, relocked or ended. */
    val kind: String,
    /** For asks: pending, approved, declined, done or overdue. */
    val status: String? = null,
    val minutes: Int? = null,
    val note: String? = null,
    val byId: String? = null,
    val createdAt: String,
    val decidedAt: String? = null,
    val taskId: String? = null,
)

@Serializable
data class ChastityView(val open: List<ChastityLock> = emptyList(), val events: List<ChastityEvent> = emptyList(), val past: List<ChastityLock> = emptyList())

@Serializable
data class ChastityTimeInput(val minutes: Int, val note: String? = null)

@Serializable
data class ChastityAskInput(
    /** "release" or "break". */
    val kind: String,
    val minutes: Int? = null,
    val note: String? = null,
)

@Serializable
data class ChastityDecideInput(val approve: Boolean, val minutes: Int? = null, val note: String? = null)

@Serializable
data class ChastityPhotoAskInput(val dueAt: String, val timezone: String)

@Serializable
data class ChastityPhotoAsk(val taskId: String)

/** One item of the limits list: from the starter list, or added by one of the two of them. */
@Serializable
data class LimitItem(
    val key: String,
    val category: String,
    val title: String,
    val custom: Boolean = false,
    val createdBy: String? = null,
    /** What each side means, said to the person answering; "{name}" is their partner. */
    val sentences: LimitSentences = LimitSentences(),
)

/** "sub": with their partner in charge; "dom": with them in charge. Items people add say just that. */
@Serializable
data class LimitSentences(val sub: String = "With {name} in charge", val dom: String = "With you in charge")

/** One person's answers for each side, by item key. */
@Serializable
data class LimitSides(val dom: Map<String, LimitAnswer> = emptyMap(), val sub: Map<String, LimitAnswer> = emptyMap()) {
    operator fun get(side: String) = if (side == "dom") dom else sub
}

/** One person's answer: "love", "like", "curious", "soft" or "hard" (null when they only left a note). */
@Serializable
data class LimitAnswer(val rating: String? = null, val note: String = "")

/** A person's progress, and their answers for each side: always your own, a partner's once everyone has finished. */
@Serializable
data class LimitPerson(
    val userId: String,
    val finishedAt: String? = null,
    val updatedAt: String? = null,
    val rated: Int = 0,
    val sides: LimitSides? = null,
    /** Your own answers here were filled in from your limits and you haven't finished yet. */
    val fromProfile: Boolean = false,
)

@Serializable
data class LimitList(val items: List<LimitItem>, val people: List<LimitPerson>)

@Serializable
data class LimitAnswerInput(val rating: String?, val note: String, val side: String)

@Serializable
data class LimitItemInput(val category: String, val title: String)

/** Your own limits, apart from any dynamic: the starter list, answered both ways round. */
@Serializable
data class LimitProfile(val items: List<LimitItem> = emptyList(), val rated: Int = 0, val sides: LimitSides = LimitSides())

@Serializable
data class LimitChange(val itemKey: String, val side: String)

@Serializable
data class LimitChanges(val changes: List<LimitChange>)

/** A dynamic where answers you just changed in your limits read differently. */
@Serializable
data class LimitProfileMatch(val relationshipId: String, val name: String, val differ: Int, val finished: Boolean = false)

@Serializable
data class LimitProfileApply(val changes: List<LimitChange>, val relationshipIds: List<String>)

/** AI access for a dynamic: who has allowed it, the apps its members connected, and their calls in the last 30 days. */
@Serializable
data class AiAccess(
    val reachable: Boolean,
    val members: List<AiAccessMember> = emptyList(),
    val apps: List<AiApp> = emptyList(),
    val calls: List<AiCall> = emptyList(),
)

@Serializable
data class AiAccessMember(val userId: String, val allowed: Boolean)

@Serializable
data class AiApp(
    val id: String,
    val userId: String,
    val app: String,
    /** "claude" or "chatgpt" when recognised; picks the app's mark. */
    val kind: String? = null,
    val connectedAt: String,
    val lastUsedAt: String? = null,
)

@Serializable
data class AiCall(val tool: String, val userId: String, val ok: Boolean, val app: String, val kind: String? = null, val at: String)

@Serializable
data class AiAccessInput(val allowed: Boolean)

@Serializable
data class AiAccessResult(val allowed: Boolean, val reachable: Boolean)
