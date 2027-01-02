import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { api, apiObjectUrl } from "./client";
import { localPlan } from "../lib/dates";
import type {
  MoodCheckin,
  MoodCheckins,
  MoodAlerts,
  MoodCheckinSetting,
  MoodCheckinSettingInput,
  ApplyKitResult,
  ChastityEvent,
  ChastityLock,
  ChastityView,
  Kit,
  RoleSwap,
  DynamicPause,
  SharedKit,
  DynamicStats,
  MonthFocus,
  MonthReview,
  MonthSummary,
  MoodEntry,
  PastMonth,
} from "@obey/contracts";
import type {
  LimitAnswer,
  LimitItem,
  LimitList,
  LimitProfile,
  LimitProfileMatch,
  LimitRating,
  LimitSide,
  AdminReport,
  OccurrenceComment,
  NoteComment,
  NoteRevision,
  DeviceStatus,
  ProofPhoto,
  ReportReason,
  CalendarEvent,
  CalendarEventInput,
  Curfew,
  CurfewCheck,
  CurfewInput,
  CurfewRequest,
  InvitePreview,
  Balance,
  Features,
  Place,
  PlaceInput,
  EditOccurrence,
  HistoryEntry,
  TaskStats,
  TaskStreak,
  AssignConsequenceInput,
  WeekStart,
  QuietHours,
  NotifyCategory,
  RuleLogEntry,
  SafeCall,
  SafeCalls,
  Agreement,
  LibraryChange,
  Update,
  Scene,
  SceneInput,
  AftercarePlan,
  SceneComment,
  AgreementInput,
  AgreementSectionInput,
  AgreementVersion,
  Invite,
  DelayUsed,
  LedgerEntry,
  LibraryKind,
  LibraryTypes,
  Me,
  Occurrence,
  Relationship,
  RescheduleInput,
  RescheduleDayInput,
  RescheduleRequest,
  RescheduleResult,
  Role,
  Task,
  TaskInput,
  User,
} from "./types";
import type { AiAccess } from "./types";

export const keys = {
  me: ["me"] as const,
  devices: ["me", "devices"] as const,
  tasks: (rel: string) => ["rel", rel, "tasks"] as const,
  occurrences: (rel: string, from: string, to: string) => ["rel", rel, "occurrences", from, to] as const,
  events: (rel: string, from: string, to: string) => ["rel", rel, "events", from, to] as const,
  pauseAsks: (rel: string) => ["rel", rel, "events", "pause-asks"] as const,
  reschedules: (rel: string) => ["rel", rel, "reschedules"] as const,
  ledger: (rel: string) => ["rel", rel, "ledger"] as const,
  balances: (rel: string) => ["rel", rel, "balances"] as const,
  library: (rel: string, kind: LibraryKind) => ["rel", rel, kind] as const,
  places: (rel: string) => ["rel", rel, "places"] as const,
  curfew: (rel: string) => ["rel", rel, "curfew"] as const,
  planChanges: (rel: string) => ["rel", rel, "planChanges"] as const,
  delays: (rel: string) => ["rel", rel, "delays"] as const,
  aiAccess: (rel: string) => ["rel", rel, "aiAccess"] as const,
};

/** Invalidate everything belonging to a relationship (occurrences, balances and so on interlock). */
function useInvalidateRel(rel: string | undefined) {
  const qc = useQueryClient();
  return (...extra: QueryKey[]) => {
    if (rel) void qc.invalidateQueries({ queryKey: ["rel", rel] });
    for (const k of extra) void qc.invalidateQueries({ queryKey: k });
  };
}

// ---- task history

const HISTORY_PAGE = 30;

export function useTaskHistory(rel: string, taskId: string) {
  return useInfiniteQuery({
    queryKey: ["rel", rel, "history", taskId],
    queryFn: ({ pageParam }) => api<HistoryEntry[]>(`/tasks/${taskId}/history`, { query: { before: pageParam, limit: String(HISTORY_PAGE) } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.length === HISTORY_PAGE ? last.at(-1)!.dueAt : undefined),
  });
}

export function useTaskStats(rel: string, taskId: string) {
  return useQuery({ queryKey: ["rel", rel, "stats", taskId], queryFn: () => api<TaskStats>(`/tasks/${taskId}/stats`) });
}

export function useStreaks(rel: string) {
  return useQuery({ queryKey: ["rel", rel, "streaks"], queryFn: () => api<TaskStreak[]>(`/relationships/${rel}/streaks`), staleTime: 60_000 });
}

export function useMoods(rel: string, days: number) {
  return useQuery({ queryKey: ["rel", rel, "moods", days], queryFn: () => api<MoodEntry[]>(`/relationships/${rel}/moods?days=${days}`), staleTime: 60_000 });
}

// ---- Mood check-ins (round 3)

export function useMoodCheckins(rel: string, days = 30) {
  return useQuery({
    queryKey: ["rel", rel, "mood-checkins", days],
    // The zone lets my own check-in times follow my clock when I travel.
    queryFn: () => api<MoodCheckins>(`/relationships/${rel}/mood-checkins?days=${days}&zone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`),
    staleTime: 30_000,
  });
}

function useMoodMutation<T>(rel: string, fn: (v: T) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["rel", rel, "mood-checkins"] });
      void qc.invalidateQueries({ queryKey: ["rel", rel, "moods"] });
    },
  });
}

export const useSetMoodCheckin = (rel: string) =>
  useMoodMutation(rel, ({ userId, ...body }: MoodCheckinSettingInput & { userId: string }) =>
    api<MoodCheckinSetting>(`/relationships/${rel}/mood-checkins/settings/${userId}`, { method: "PUT", body }),
  );
export const useAnswerMood = (rel: string) =>
  useMoodMutation(rel, (body: { mood: number; energy: number | null; words: string[]; note: string | null; slot?: string | null }) =>
    api<MoodCheckin>(`/relationships/${rel}/mood-checkins`, { method: "POST", body: { ...body, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } }),
  );
export const useChangeMood = (rel: string) =>
  useMoodMutation(rel, ({ id, ...body }: { id: string; mood: number; energy: number | null; words: string[]; note: string | null }) =>
    api<MoodCheckin>(`/relationships/${rel}/mood-checkins/${id}`, { method: "PATCH", body }),
  );
export const useMoodAlerts = (rel: string) =>
  useMoodMutation(rel, (alerts: MoodAlerts) => api<{ alerts: MoodAlerts }>(`/relationships/${rel}/mood-checkins/alerts`, { method: "PUT", body: { alerts } }));
/** My own feeling words to pick from. */
export const useMoodWords = (rel: string) =>
  useMoodMutation(rel, (words: string[]) => api<{ words: string[] }>(`/relationships/${rel}/mood-checkins/words`, { method: "PUT", body: { words } }));
/** A Dominant's alert words: the partner's words that always tell them and wait in Needs you. */
export const useMoodAlertWords = (rel: string) =>
  useMoodMutation(rel, (words: string[]) => api<{ words: string[] }>(`/relationships/${rel}/mood-checkins/alert-words`, { method: "PUT", body: { words } }));
export const useMoodCheckinSeen = (rel: string) => useMoodMutation(rel, (id: string) => api<MoodCheckin>(`/relationships/${rel}/mood-checkins/${id}/seen`, { method: "POST" }));
export const useMoodReply = (rel: string) =>
  useMoodMutation(rel, ({ id, text }: { id: string; text: string }) => api<MoodCheckin>(`/relationships/${rel}/mood-checkins/${id}/reply`, { method: "POST", body: { text } }));

/** Stats over the last `days` days, or over a calendar `month` ("2026-10") when one is given. */
export function useStats(rel: string, days: number, userId: string | null, month?: string) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const who = userId ? `&userId=${userId}` : "";
  const range = month ? `month=${month}` : `days=${days}`;
  return useQuery({
    queryKey: ["rel", rel, "stats", month ?? days, userId],
    queryFn: () => api<DynamicStats>(`/relationships/${rel}/stats?${range}&zone=${encodeURIComponent(zone)}${who}`),
    staleTime: 60_000,
  });
}

export function useEditOccurrence(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, change }: { id: string; change: EditOccurrence }) => api<Occurrence>(`/occurrences/${id}`, { method: "PATCH", body: change }),
    onSuccess: () => invalidate(),
  });
}

/** A Dominant leaves a miss as missed, so it stops needing them. */
export function useConfirmMiss(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api<Occurrence>(`/occurrences/${id}/confirm-miss`, { method: "POST", body: {} }),
    onSuccess: () => invalidate(),
  });
}

/** A Dominant has seen a low check-in without replying. */
export function useMoodSeen(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api<Occurrence>(`/occurrences/${id}/mood-seen`, { method: "POST", body: {} }),
    onSuccess: () => invalidate(),
  });
}

/** A Dominant keeps a miss but drops the consequence it handed out. */
export function useDropConsequence(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api<Occurrence>(`/occurrences/${id}/drop-consequence`, { method: "POST", body: {} }),
    onSuccess: () => invalidate(),
  });
}

// ---- me & relationships

export function useMe(enabled = true) {
  return useQuery({ queryKey: keys.me, queryFn: () => api<Me>("/me"), enabled });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      displayName?: string;
      weekStart?: WeekStart;
      revealProofs?: boolean;
      quietHours?: QuietHours | null;
      mutedNotifications?: NotifyCategory[];
      notifyDetails?: boolean;
    }) => api<User>("/me", { method: "PATCH", body }),
    // Names appear in member lists and request cards across every relationship.
    onSuccess: () => qc.invalidateQueries(),
  });
}

export function useDevices(enabled = true) {
  return useQuery({ queryKey: keys.devices, queryFn: () => api<DeviceStatus[]>("/me/devices"), enabled });
}

/** Pushes a test notification to every device on the account; resolves with how each went. */
export function useTestPush() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<DeviceStatus[]>("/me/test-push", { method: "POST" }),
    onSuccess: (devices) => qc.setQueryData(keys.devices, devices),
  });
}

export function useAdminReports(all: boolean) {
  return useQuery({ queryKey: ["admin", "reports", all], queryFn: () => api<AdminReport[]>("/admin/reports", { query: all ? { all: "1" } : undefined }) });
}

export function useAdminPhotoUrl(photoId: string, enabled: boolean) {
  return useQuery({ queryKey: ["admin", "photo", photoId], queryFn: () => apiObjectUrl(`/admin/photos/${photoId}`), staleTime: Infinity, enabled });
}

export function useResolveReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, removePhoto }: { id: string; removePhoto: boolean }) => api(`/admin/reports/${id}/resolve`, { method: "POST", body: { removePhoto } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin"] }),
  });
}

export function useSetAvatar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (image: Blob | null) => (image ? api<User>("/me/avatar", { method: "PUT", body: image }) : api<User>("/me/avatar", { method: "DELETE" })),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

/** A member's picture as an object URL, cached per version so a new picture refetches. */
export function useAvatarUrl(userId: string, version: string | null) {
  return useQuery({
    queryKey: ["avatar", userId, version],
    queryFn: () => apiObjectUrl(`/users/${userId}/avatar?v=${version}`),
    enabled: version !== null,
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

export function useCreateRelationship() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string | null; role: Role }) => api<Relationship>("/relationships", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

export function useJoinRelationship() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { code: string; role?: Role }) => api<Relationship>("/relationships/join", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

// ---- AI access

export function useAiAccess(rel: string) {
  return useQuery({ queryKey: keys.aiAccess(rel), queryFn: () => api<AiAccess>(`/relationships/${rel}/ai-access`) });
}

/** Your own switch for this dynamic. */
export function useSetAiAccess(rel: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (allowed: boolean) => api<{ allowed: boolean; reachable: boolean }>(`/relationships/${rel}/ai-access`, { method: "PUT", body: { allowed } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.aiAccess(rel) });
      void qc.invalidateQueries({ queryKey: keys.me });
    },
  });
}

/** Disconnects one of your own AI apps, everywhere. */
export function useDisconnectAiApp(rel: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/me/ai-apps/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.aiAccess(rel) }),
  });
}

export function useUpdateRelationship(rel: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<Pick<Relationship, "name" | "reschedulePolicy" | "weeklyDelayAllowance" | "subNotes" | "subTasks" | "proofDays" | "anytimeReminder" | "dates">> & { features?: Partial<Features> }) =>
      api<Relationship>(`/relationships/${rel}`, { method: "PATCH", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

/** Ends the dynamic for everyone in it; the people in `block` can never pair with you again. */
export function useLeaveRelationship(rel: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (block: string[]) => api<Relationship>(`/relationships/${rel}/leave`, { method: "POST", body: { block } }),
    onSuccess: () => qc.invalidateQueries(),
  });
}

/** Deletes an ended dynamic from your list; it's erased for good once everyone in it has. */
export function useDeleteRelationship(rel: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>(`/relationships/${rel}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

/** `role` is what the person joining becomes; null lets them choose, undefined uses the server's default. */
export function useCreateInvite(rel: string) {
  return useMutation({ mutationFn: (role?: Role | null) => api<Invite>(`/relationships/${rel}/invites`, { method: "POST", body: role === undefined ? {} : { role } }) });
}

export function useInvitePreview(code: string, enabled = true) {
  return useQuery({ queryKey: ["invite", code], queryFn: () => api<InvitePreview>(`/invites/${encodeURIComponent(code)}`), enabled, retry: false });
}

// ---- tasks

export function useTasks(rel: string) {
  return useQuery({ queryKey: keys.tasks(rel), queryFn: () => api<Task[]>(`/relationships/${rel}/tasks`) });
}

export function useSaveTask(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<TaskInput> & { active?: boolean } }) =>
      id ? api<Task>(`/tasks/${id}`, { method: "PATCH", body: input }) : api<Task>(`/relationships/${rel}/tasks`, { method: "POST", body: input }),
    onSuccess: () => invalidate(),
  });
}

/** Sends kit tasks waiting for review; with no ids, all of them. */
export function useSendDrafts(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (ids?: string[]) => api<Task[]>(`/relationships/${rel}/tasks/send`, { method: "POST", body: ids ? { ids } : {} }),
    onSuccess: () => invalidate(),
  });
}

/** A Dominant approves or declines a task a submissive suggested. */
export function useDecideSuggestion(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, approve, note }: { id: string; approve: boolean; note?: string | null }) =>
      api<Task>(`/tasks/${id}/suggestion`, { method: "POST", body: { approve, note: note || null } }),
    onSuccess: () => invalidate(),
  });
}

/** A Dominant pauses a task until they resume it, or resumes it. */
export function usePauseTask(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, pause }: { id: string; pause: boolean }) => api<Task>(`/tasks/${id}/${pause ? "pause" : "resume"}`, { method: "POST", body: {} }),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteTask(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api(`/tasks/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidate(),
  });
}

// ---- occurrences

export function useOccurrences(rel: string, from: string, to: string) {
  return useQuery({
    queryKey: keys.occurrences(rel, from, to),
    queryFn: () => api<Occurrence[]>(`/relationships/${rel}/occurrences`, { query: { from, to } }),
  });
}

// ---- photo proof

export function useAcceptProofTerms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<User>("/me/proof-terms", { method: "POST", body: { adult: true, rules: true } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

export function useProofPhotos(occurrenceId: string, enabled = true) {
  return useQuery({
    queryKey: ["proof", occurrenceId],
    queryFn: () => api<ProofPhoto[]>(`/occurrences/${occurrenceId}/photos`),
    enabled,
  });
}

/** A photo as an object URL; photos never change, so it's cached until the page goes. */
export function useProofPhotoUrl(photoId: string) {
  return useQuery({ queryKey: ["proof-photo", photoId], queryFn: () => apiObjectUrl(`/photos/${photoId}`), staleTime: Infinity });
}

export function useAddProofPhoto(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ occurrenceId, image }: { occurrenceId: string; image: Blob }) => api<ProofPhoto>(`/occurrences/${occurrenceId}/photos`, { method: "POST", body: image }),
    onSuccess: (p) => invalidate(["proof", p.occurrenceId]),
  });
}

export function useDeleteProofPhoto(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (p: ProofPhoto) => api(`/photos/${p.id}`, { method: "DELETE" }),
    onSuccess: (_r, p) => invalidate(["proof", p.occurrenceId]),
  });
}

export function useReport() {
  return useMutation({
    mutationFn: (body: { subjectId: string; photoId?: string; reason: ReportReason; details?: string }) => api<{ id: string }>("/reports", { method: "POST", body }),
  });
}

// ---- calendar events

export function useEvents(rel: string, from: string, to: string) {
  return useQuery({
    queryKey: keys.events(rel, from, to),
    queryFn: async () => (await api<CalendarEvent[]>(`/relationships/${rel}/events`, { query: { from, to } })).map(localPlan),
  });
}

/** Creates an event, or updates it when an id is given. */
export function useSaveEvent(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: CalendarEventInput & { applyTo?: "one" | "following" } }) =>
      localPlan(await (id ? api<CalendarEvent>(`/events/${id}`, { method: "PATCH", body: input }) : api<CalendarEvent>(`/relationships/${rel}/events`, { method: "POST", body: input }))),
    onSuccess: () => invalidate(),
  });
}

/** "That's fine": keep these tasks as they are alongside the plan. */
export function useDismissClashes(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: async ({ id, occurrenceIds }: { id: string; occurrenceIds: string[] }) => localPlan(await api<CalendarEvent>(`/events/${id}/dismiss`, { method: "POST", body: { occurrenceIds } })),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteEvent(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (arg: string | { id: string; following?: boolean }) => {
      const { id, following } = typeof arg === "string" ? { id: arg, following: false } : arg;
      return api(`/events/${id}`, { method: "DELETE", query: following ? { following: "1" } : undefined });
    },
    onSuccess: () => invalidate(),
  });
}

/** Plans someone asked to pause their tasks during, for a Dominant to answer. */
export function usePauseAsks(rel: string, enabled: boolean) {
  return useQuery({ queryKey: keys.pauseAsks(rel), queryFn: async () => (await api<CalendarEvent[]>(`/relationships/${rel}/events/pause-asks`)).map(localPlan), enabled });
}

export function useAnswerPause(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: async ({ id, approve, keep = [] }: { id: string; approve: boolean; keep?: string[] }) =>
      localPlan(await api<CalendarEvent>(`/events/${id}/pause`, { method: "POST", body: { approve, keep } })),
    onSuccess: () => invalidate(),
  });
}

/** A Dominant changes which tasks stay on during a plan whose tasks are paused. */
export function useKeepTasks(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: async ({ id, keep }: { id: string; keep: string[] }) => localPlan(await api<CalendarEvent>(`/events/${id}/kept`, { method: "PUT", body: { keep } })),
    onSuccess: () => invalidate(),
  });
}

export function useCompleteOccurrence(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, noteMd, mood, journal }: { id: string; noteMd?: string; mood?: number; journal?: { title: string; bodyMd: string } }) =>
      api<Occurrence>(`/occurrences/${id}/complete`, { method: "POST", body: { ...(noteMd ? { noteMd } : {}), ...(mood ? { mood } : {}), ...(journal ? { journal } : {}) } }),
    onSuccess: () => invalidate(),
  });
}

export function useUndoComplete(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api<Occurrence>(`/occurrences/${id}/undo`, { method: "POST", body: {} }),
    onSuccess: () => invalidate(),
  });
}

export function useComments(occurrenceId: string, enabled: boolean) {
  return useQuery({ queryKey: ["comments", occurrenceId], queryFn: () => api<OccurrenceComment[]>(`/occurrences/${occurrenceId}/comments`), enabled });
}

export function useAddComment(rel: string) {
  const invalidate = useInvalidateRel(rel);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ occurrenceId, body }: { occurrenceId: string; body: string }) =>
      api<OccurrenceComment>(`/occurrences/${occurrenceId}/comments`, { method: "POST", body: { body } }),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ["comments", c.occurrenceId] });
      invalidate();
    },
  });
}

export function useDeleteComment(rel: string) {
  const invalidate = useInvalidateRel(rel);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (c: OccurrenceComment) => api(`/comments/${c.id}`, { method: "DELETE" }),
    onSuccess: (_, c) => {
      void qc.invalidateQueries({ queryKey: ["comments", c.occurrenceId] });
      invalidate();
    },
  });
}

/** Earlier versions of a note's title and text, newest first. Refetched when the note changes. */
export function useNoteRevisions(noteId: string, revisionCount: number, enabled: boolean) {
  return useQuery({ queryKey: ["noteRevisions", noteId, revisionCount], queryFn: () => api<NoteRevision[]>(`/notes/${noteId}/revisions`), enabled });
}

export function useNoteComments(noteId: string, enabled = true) {
  return useQuery({ queryKey: ["noteComments", noteId], queryFn: () => api<NoteComment[]>(`/notes/${noteId}/comments`), enabled });
}

export function useAddNoteComment(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ noteId, body }: { noteId: string; body: string }) => api<NoteComment>(`/notes/${noteId}/comments`, { method: "POST", body: { body } }),
    onSuccess: (c) => invalidate(["noteComments", c.noteId]),
  });
}

export function useDeleteNoteComment(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (c: NoteComment) => api(`/note-comments/${c.id}`, { method: "DELETE" }),
    onSuccess: (_, c) => invalidate(["noteComments", c.noteId]),
  });
}

export function useReviewOccurrence(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, approve, noteMd, comment }: { id: string; approve: boolean; noteMd?: string; comment?: string }) =>
      api<Occurrence>(`/occurrences/${id}/review`, { method: "POST", body: { approve, ...(noteMd ? { noteMd } : {}), ...(comment?.trim() ? { comment: comment.trim() } : {}) } }),
    onSuccess: () => invalidate(),
  });
}

export function useReschedule(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: RescheduleInput }) => api<RescheduleResult>(`/occurrences/${id}/reschedule`, { method: "POST", body: input }),
    onSuccess: () => invalidate(),
  });
}

/** Takes back your own one-tap move or ask straight after it; the deadline goes back and the delay is given back. */
export function useUndoReschedule(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api<Occurrence>(`/reschedules/${id}/undo`, { method: "POST", body: {} }),
    onSuccess: () => invalidate(),
  });
}

/** Skip one due date: a Dominant's applies at once, the assignee's asks a Dominant. */
export function useSkip(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api<{ applied: boolean; occurrence: Occurrence }>(`/occurrences/${id}/skip`, { method: "POST", body: {} }),
    onSuccess: () => invalidate(),
  });
}

/** Undo a Dominant's skip straight after it. */
export function useUnskip(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api<Occurrence>(`/occurrences/${id}/unskip`, { method: "POST", body: {} }),
    onSuccess: () => invalidate(),
  });
}

export function useRescheduleDay(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (input: RescheduleDayInput) =>
      api<{ applied: boolean; groupId: string; requests: RescheduleRequest[]; occurrences: Occurrence[] }>(`/relationships/${rel}/reschedules/day`, {
        method: "POST",
        body: input,
      }),
    onSuccess: () => invalidate(),
  });
}

export type PlanRescheduleItem = { occurrenceId: string; action: "move" | "cancel"; dueAt?: string };

/** Sorting out the tasks a plan runs into: each moved or called off, in one go. */
export function usePlanReschedule(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (input: { items: PlanRescheduleItem[]; reason?: string }) =>
      api<{ applied: boolean; groupId: string; requests: RescheduleRequest[]; occurrences: Occurrence[] }>(`/relationships/${rel}/reschedules/plan`, {
        method: "POST",
        body: input,
      }),
    // Refetch after a failure too: a save whose reply was lost has usually gone through, and the list should show that.
    onSettled: () => invalidate(),
  });
}

export function usePendingReschedules(rel: string) {
  return useQuery({
    queryKey: keys.reschedules(rel),
    queryFn: () => api<RescheduleRequest[]>(`/relationships/${rel}/reschedules`, { query: { status: "requested" } }),
  });
}

export function useDecideReschedule(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; approve: boolean; dueAt?: string; item?: boolean }) =>
      api<{ request: RescheduleRequest; occurrence: Occurrence | null; requests: RescheduleRequest[]; occurrences: Occurrence[] }>(`/reschedules/${id}/decide`, {
        method: "POST",
        body,
      }),
    onSuccess: () => invalidate(),
  });
}

// ---- points

export function useLedger(rel: string, enabled = true) {
  return useQuery({ queryKey: keys.ledger(rel), queryFn: () => api<LedgerEntry[]>(`/relationships/${rel}/ledger`), enabled });
}

export function useBalances(rel: string) {
  return useQuery({ queryKey: keys.balances(rel), queryFn: () => api<Balance[]>(`/relationships/${rel}/balances`) });
}

export function useAdjustPoints(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (body: { userId: string; delta: number; note: string }) => api<LedgerEntry>(`/relationships/${rel}/ledger/adjust`, { method: "POST", body }),
    onSuccess: () => invalidate(),
  });
}

export function useRedeemReward(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, consequenceOccurrenceId }: { id: string; consequenceOccurrenceId?: string }) =>
      api<LedgerEntry>(`/rewards/${id}/redeem`, { method: "POST", body: { consequenceOccurrenceId } }),
    onSuccess: () => invalidate(),
  });
}

/** A Dominant has honoured a redemption, with an optional note to the sub. */
export function useMarkRedeemed(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string | null }) => api<LedgerEntry>(`/ledger/${id}/redeemed`, { method: "POST", body: { note } }),
    onSuccess: () => invalidate(),
  });
}

/** Delays a sub took from the allowance that this Dominant hasn't closed yet. */
export function useDelays(rel: string, enabled: boolean) {
  return useQuery({ queryKey: keys.delays(rel), queryFn: () => api<DelayUsed[]>(`/relationships/${rel}/delays`), enabled });
}

export function useSeenDelay(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api(`/reschedules/${id}/seen`, { method: "POST", body: {} }),
    onSuccess: () => invalidate(),
  });
}

// ---- rewards, consequences, rules, notes

export function useLibrary<K extends LibraryKind>(rel: string, kind: K, enabled = true) {
  return useQuery({
    queryKey: keys.library(rel, kind),
    queryFn: () => api<LibraryTypes[K]["item"][]>(`/relationships/${rel}/${kind}`),
    enabled,
  });
}

export function useSaveLibraryItem<K extends LibraryKind>(rel: string, kind: K) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<LibraryTypes[K]["input"]> }) =>
      id
        ? api<LibraryTypes[K]["item"]>(`/${kind}/${id}`, { method: "PATCH", body: input })
        : api<LibraryTypes[K]["item"]>(`/relationships/${rel}/${kind}`, { method: "POST", body: input }),
    onSuccess: () => invalidate(),
  });
}

/** Saves a drag-to-reorder of rules or protocols, showing the new order right away. */
export function useReorder(rel: string, kind: "rules" | "protocols") {
  const qc = useQueryClient();
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (items: { id: string }[]) => api(`/relationships/${rel}/${kind}/order`, { method: "PUT", body: { ids: items.map((i) => i.id) } }),
    onMutate: (items) => {
      qc.setQueryData(
        keys.library(rel, kind),
        items.map((item, i) => ({ ...item, position: i + 1 })),
      );
    },
    onSettled: () => invalidate(),
  });
}

export function useAssignConsequence(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AssignConsequenceInput }) => api<Task | undefined>(`/consequences/${id}/assign`, { method: "POST", body: input }),
    onSuccess: () => invalidate(),
  });
}

export function useRuleLog(rel: string) {
  return useQuery({ queryKey: ["rel", rel, "rule-log"], queryFn: () => api<RuleLogEntry[]>(`/relationships/${rel}/rule-log`) });
}

export type RuleLogInput = {
  subjectId: string;
  ruleId: string | null;
  protocolId: string | null;
  note: string;
  occurredOn: string;
  consequence?: { consequenceId: string; date: string; dueTime: string | null; timezone: string; approvalRequired: boolean };
};

export function useAddRuleLog(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({ mutationFn: (input: RuleLogInput) => api<RuleLogEntry>(`/relationships/${rel}/rule-log`, { method: "POST", body: input }), onSuccess: () => invalidate() });
}

export function useDeleteRuleLog(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({ mutationFn: (id: string) => api(`/rule-log/${id}`, { method: "DELETE" }), onSuccess: () => invalidate() });
}

/** The open safe call, checked often so a partner sees one soon even without a push. */
export function useSafeCalls(rel: string) {
  return useQuery({ queryKey: ["rel", rel, "safe-calls"], queryFn: () => api<SafeCalls>(`/relationships/${rel}/safe-calls`), refetchInterval: 20_000 });
}

export function useCallSafeWord(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (input: { level: SafeCall["level"]; note: string }) => api<SafeCall>(`/relationships/${rel}/safe-calls`, { method: "POST", body: input }),
    onSuccess: () => invalidate(),
  });
}

export function useClearSafeCall(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({ mutationFn: (id: string) => api<SafeCall>(`/safe-calls/${id}/clear`, { method: "POST" }), onSuccess: () => invalidate() });
}

export function useDeleteLibraryItem(rel: string, kind: LibraryKind) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api(`/${kind}/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidate(),
  });
}

/** `kit` is a starter kit's id or one of your own; `shared` is a share code instead. */
export type ApplyKitInput = { kit?: string; shared?: string; items: string[]; assigneeId?: string; timezone: string; start: string };

export function useApplyKit(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ kit, shared, ...body }: ApplyKitInput) =>
      api<ApplyKitResult>(shared ? `/relationships/${rel}/shared-kits/${shared}` : `/relationships/${rel}/kits/${kit}`, { method: "POST", body }),
    onSuccess: () => invalidate(),
  });
}

const myKits = ["me", "kits"] as const;

export function useMyKits(enabled = true) {
  return useQuery({ queryKey: myKits, queryFn: () => api<Kit[]>("/me/kits"), enabled });
}

export type NewKit = { title: string; description: string; tasks: string[]; rules: string[]; protocols: string[]; rewards: string[]; consequences: string[] };

export function useSaveKit(rel: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewKit) => api<Kit>(`/relationships/${rel}/kits`, { method: "POST", body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: myKits }),
  });
}

export function useUpdateKit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; title?: string; description?: string; keep?: string[] }) => api<Kit>(`/kits/${id}`, { method: "PATCH", body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: myKits }),
  });
}

export function useDeleteKit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/kits/${id}`, { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: myKits }),
  });
}

/** Turns a kit's share link on or off. */
export function useShareKit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => api<Kit>(`/kits/${id}/share`, { method: on ? "POST" : "DELETE", ...(on && { body: {} }) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: myKits }),
  });
}

export function useSharedKit(code: string) {
  return useQuery({ queryKey: ["sharedKit", code], queryFn: () => api<SharedKit>(`/shared-kits/${code}`), retry: false });
}

export function useCopySharedKit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => api<Kit>(`/shared-kits/${code}/save`, { method: "POST", body: {} }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: myKits }),
  });
}

/** Ticks a ritual step on or off. */
export function useTickStep(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, stepId, done }: { id: string; stepId: string; done: boolean }) => api<Occurrence>(`/occurrences/${id}/steps`, { method: "POST", body: { stepId, done } }),
    onSuccess: () => invalidate(),
  });
}

// ---- monthly review

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function useMonth(rel: string, month: string, enabled = true) {
  return useQuery({
    queryKey: ["rel", rel, "month", month],
    enabled,
    queryFn: () => api<MonthSummary>(`/relationships/${rel}/months/${month}?zone=${encodeURIComponent(zone())}`),
  });
}

export function usePastMonths(rel: string) {
  return useQuery({ queryKey: ["rel", rel, "months"], queryFn: () => api<PastMonth[]>(`/relationships/${rel}/months?zone=${encodeURIComponent(zone())}`) });
}

export function useSetFocus(rel: string, month: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { goal: string; taskIds: string[] }) => api<MonthFocus>(`/relationships/${rel}/months/${month}/focus`, { method: "PUT", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rel", rel, "month"] }),
  });
}

export function useSaveMonthReview(rel: string, month: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { rating: number; wentWell: string; workOn: string }) =>
      api<MonthReview>(`/relationships/${rel}/months/${month}/review?zone=${encodeURIComponent(zone())}`, { method: "PUT", body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["rel", rel, "month"] });
      void qc.invalidateQueries({ queryKey: ["rel", rel, "months"] });
    },
  });
}

// ---- count tasks

/** A tap adds one ({ by: 1 }); a correction sets the count outright ({ to: n }). */
export function useCountOccurrence(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, ...change }: { id: string } & ({ by: number } | { to: number })) => api<Occurrence>(`/occurrences/${id}/count`, { method: "POST", body: change }),
    onSuccess: () => invalidate(),
  });
}

// ---- location

export function usePlaces(rel: string, enabled = true) {
  return useQuery({ queryKey: keys.places(rel), queryFn: () => api<Place[]>(`/relationships/${rel}/places`), enabled });
}

export function useSavePlace(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<PlaceInput> }) =>
      id ? api<Place>(`/places/${id}`, { method: "PATCH", body: input }) : api<Place>(`/relationships/${rel}/places`, { method: "POST", body: input }),
    onSuccess: () => invalidate(),
  });
}

export function useDeletePlace(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({ mutationFn: (id: string) => api(`/places/${id}`, { method: "DELETE" }), onSuccess: () => invalidate() });
}

/** "I'm here": the browser's one-off fix, checked against the task's place by the server. */
export function useArrive(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, ...fix }: { id: string; lat: number; lng: number; accuracyM: number }) =>
      api<Occurrence>(`/occurrences/${id}/arrive`, { method: "POST", body: { kind: "checkin", ...fix } }),
    onSuccess: () => invalidate(),
  });
}

/** until null pauses until it's turned back on; pausing: false turns it back on. */
export function usePauseLocation(rel: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (until: string | null | false) =>
      until === false ? api(`/relationships/${rel}/location/pause`, { method: "DELETE" }) : api(`/relationships/${rel}/location/pause`, { method: "PUT", body: { until } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

export function useAskLocation(rel: string) {
  return useMutation({ mutationFn: () => api(`/relationships/${rel}/location/ask`, { method: "POST" }) });
}

// ---- curfew

/** The curfew's settings, tonight's night for Today, and (for a Dominant) plans that run into one. Refreshes each minute so the strip keeps time. */
export function useCurfew(rel: string, enabled = true) {
  return useQuery({ queryKey: keys.curfew(rel), queryFn: () => api<Curfew>(`/relationships/${rel}/curfew`), enabled, refetchInterval: 60_000 });
}

export function useSaveCurfew(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (input: CurfewInput) => api<Curfew>(`/relationships/${rel}/curfew`, { method: "PUT", body: input }),
    onSuccess: () => invalidate(),
  });
}

/** "I'm home", for someone whose phone can't check. */
export function useHomeForCurfew(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ occurrenceId, note }: { occurrenceId: string; note?: string | null }) =>
      api<Occurrence>(`/occurrences/${occurrenceId}/home`, { method: "POST", body: { note } }),
    onSuccess: () => invalidate(),
  });
}

/** "Tell Sam I'm home", once their phone noticed them get there. */
export function useTellHome(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ occurrenceId, note }: { occurrenceId: string; note?: string | null }) =>
      api<Occurrence>(`/occurrences/${occurrenceId}/tell-home`, { method: "POST", body: { note } }),
    onSuccess: () => invalidate(),
  });
}

export function useExcuseCurfew(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (occurrenceId: string) => api<Occurrence>(`/relationships/${rel}/curfew/excuse`, { method: "POST", body: { occurrenceId } }),
    onSuccess: () => invalidate(),
  });
}

/** Whether a plan being made runs into one of my curfew nights. */
export function useCurfewCheck(rel: string, startsAt: string | null, endsAt: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["curfewCheck", rel, startsAt, endsAt],
    queryFn: () => api<CurfewCheck>(`/relationships/${rel}/curfew/check`, { method: "POST", body: { startsAt, endsAt } }),
    enabled: enabled && !!startsAt && !!endsAt && endsAt > startsAt,
    staleTime: 30_000,
  });
}

/** More time on one night's curfew, from Today or from a plan. */
export function useAskCurfew(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (body: { occurrenceId: string; until: string; reason?: string | null; eventId?: string | null }) =>
      api<CurfewRequest>(`/relationships/${rel}/curfew/requests`, { method: "POST", body }),
    onSuccess: () => invalidate(),
  });
}

/** A Dominant's answer; approving can give an earlier time than asked. */
export function useDecideCurfew(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, approve, until }: { id: string; approve: boolean; until?: string }) =>
      api<CurfewRequest>(`/curfew-requests/${id}/${approve ? "approve" : "decline"}`, { method: "POST", body: approve && until ? { until } : {} }),
    onSuccess: () => invalidate(),
  });
}

/** A Dominant moving when someone else's plan ends. */
export function useChangePlanEnd(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, endsAt, note }: { id: string; endsAt: string; note?: string | null }) => api<CalendarEvent>(`/events/${id}`, { method: "PATCH", body: { endsAt, note } }),
    onSuccess: () => invalidate(),
  });
}

/** My plans someone else changed, until I've seen them. */
export function usePlanChanges(rel: string) {
  return useQuery({ queryKey: keys.planChanges(rel), queryFn: async () => (await api<CalendarEvent[]>(`/relationships/${rel}/events/changes`)).map(localPlan) });
}

export function useSeenPlanChange(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api(`/events/${id}/seen`, { method: "POST", body: {} }),
    onSuccess: () => invalidate(),
  });
}

/** Rules and protocols someone else changed that this person hasn't marked seen. */
export function useLibraryChanges(rel: string, enabled = true) {
  return useQuery({ queryKey: ["rel", rel, "library-changes"], queryFn: () => api<LibraryChange[]>(`/relationships/${rel}/library-changes`), enabled });
}

export function useSeenLibraryChanges(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (ids: string[]) => api(`/relationships/${rel}/library-changes/seen`, { method: "POST", body: { ids } }),
    onSuccess: () => invalidate(),
  });
}

/** A partner's answers and changes, kept after the push (see the API's routes/updates.ts). */
export function useUpdates(rel: string, enabled = true) {
  return useQuery({ queryKey: ["rel", rel, "updates"], queryFn: () => api<Update[]>(`/relationships/${rel}/updates`), enabled });
}

export function useHideUpdates(rel: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api(`/relationships/${rel}/updates/hide`, { method: "POST", body: { ids } }),
    // Gone at once, so the row doesn't sit there while the list reloads.
    onMutate: (ids) => qc.setQueryData<Update[]>(["rel", rel, "updates"], (list) => list?.filter((u) => !ids.includes(u.id))),
    onSettled: () => qc.invalidateQueries({ queryKey: ["rel", rel, "updates"] }),
  });
}

export function useAgreement(rel: string, enabled = true) {
  return useQuery({ queryKey: ["rel", rel, "agreement"], queryFn: () => api<Agreement>(`/relationships/${rel}/agreement`), enabled });
}

export function useAgreementVersion(id: string | null) {
  return useQuery({ queryKey: ["agreement-version", id], queryFn: () => api<AgreementVersion>(`/agreement-versions/${id}`), enabled: !!id });
}

export function useAgreementTemplate(rel: string, enabled: boolean) {
  return useQuery({
    queryKey: ["rel", rel, "agreement", "template"],
    queryFn: () => api<{ sections: AgreementSectionInput[] }>(`/relationships/${rel}/agreement/template`),
    enabled,
  });
}

export function useProposeAgreement(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (input: AgreementInput) => api<AgreementVersion>(`/relationships/${rel}/agreement`, { method: "POST", body: input }),
    onSuccess: () => invalidate(),
  });
}

export function useAgree(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api<AgreementVersion>(`/agreement-versions/${id}/agree`, { method: "POST" }),
    onSuccess: () => invalidate(["agreement-version"]),
  });
}

export function useRequestAgreementChanges(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) => api<AgreementVersion>(`/agreement-versions/${id}/request-changes`, { method: "POST", body: { note } }),
    onSuccess: () => invalidate(),
  });
}

export function useWithdrawAgreement(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({ mutationFn: (id: string) => api(`/agreement-versions/${id}`, { method: "DELETE" }), onSuccess: () => invalidate() });
}

// ---- scenes and aftercare

export function useScenes(rel: string, enabled = true) {
  return useQuery({ queryKey: ["rel", rel, "scenes"], queryFn: () => api<Scene[]>(`/relationships/${rel}/scenes`), enabled });
}

export function useScene(rel: string, id: string) {
  return useQuery({ queryKey: ["rel", rel, "scene", id], queryFn: () => api<Scene>(`/scenes/${id}`) });
}

/** Logs a scene, or with an id changes one. */
export function useSaveScene(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: SceneInput }) => api<Scene>(id ? `/scenes/${id}` : `/relationships/${rel}/scenes`, { method: id ? "PUT" : "POST", body }),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteScene(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api(`/scenes/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidate(),
  });
}

export function useShareSide(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: { mood: number; worked: string; change: string; need: string } }) => api<Scene>(`/scenes/${id}/side`, { method: "PUT", body }),
    onSuccess: () => invalidate(),
  });
}

export function useSceneCheck(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ id, mood, note }: { id: string; mood: number; note?: string }) => api<Scene>(`/scenes/${id}/check`, { method: "PUT", body: { mood, note: note ?? "" } }),
    onSuccess: () => invalidate(),
  });
}

/** Marks someone else's next-day check-in seen; a comment on the scene does this too. */
export function useSceneCheckSeen(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ sceneId, userId }: { sceneId: string; userId: string }) => api<Scene>(`/scenes/${sceneId}/checks/${userId}/seen`, { method: "POST", body: {} }),
    onSuccess: () => invalidate(),
  });
}

export function useAftercareDone(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (id: string) => api<Scene>(`/scenes/${id}/aftercare-done`, { method: "POST", body: {} }),
    onSuccess: () => invalidate(),
  });
}

export function useAftercarePlans(rel: string, enabled = true) {
  return useQuery({ queryKey: ["rel", rel, "aftercare"], queryFn: () => api<AftercarePlan[]>(`/relationships/${rel}/aftercare`), enabled });
}

export function useSaveAftercarePlan(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (body: { needs: string[]; note: string }) => api<AftercarePlan>(`/relationships/${rel}/aftercare`, { method: "PUT", body }),
    onSuccess: () => invalidate(),
  });
}

export function useSceneComments(rel: string, id: string) {
  return useQuery({ queryKey: ["rel", rel, "sceneComments", id], queryFn: () => api<SceneComment[]>(`/scenes/${id}/comments`) });
}

export function useAddSceneComment(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ sceneId, body }: { sceneId: string; body: string }) => api<SceneComment>(`/scenes/${sceneId}/comments`, { method: "POST", body: { body } }),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteSceneComment(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (c: SceneComment) => api(`/scene-comments/${c.id}`, { method: "DELETE" }),
    onSuccess: () => invalidate(),
  });
}

/** Asks the other person to swap roles; `endsAt` null means until someone swaps back. */
export function useAskRoleSwap(rel: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { endsAt: string | null; pauseTasks: boolean }) => api<RoleSwap>(`/relationships/${rel}/role-swap`, { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

/** Roles change, so everything that depends on them reloads. */
export function useAcceptRoleSwap(rel: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => api<RoleSwap>(`/relationships/${rel}/role-swap/accept`, { method: "POST" }), onSuccess: () => qc.invalidateQueries() });
}

/** Declines or takes back a request, or ends a swap that's on. */
export function useEndRoleSwap(rel: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => api<void>(`/relationships/${rel}/role-swap`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries() });
}

// ---- pausing the dynamic

/** Pauses the dynamic (a Dominant) or asks to (a submissive). */
export function useStartPause(rel: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (reason?: string | null) => api<DynamicPause>(`/relationships/${rel}/pause`, { method: "POST", body: { reason: reason?.trim() || null } }), onSuccess: () => qc.invalidateQueries() });
}

/** A Dominant agrees to a submissive's ask. */
export function useAcceptPause(rel: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => api<DynamicPause>(`/relationships/${rel}/pause/accept`, { method: "POST" }), onSuccess: () => qc.invalidateQueries() });
}

/** Resumes a pause that's on, or takes back or declines an ask. Tasks come back, so everything reloads. */
export function useEndPause(rel: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => api<void>(`/relationships/${rel}/pause`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries() });
}

// ---- chastity

export function useChastity(rel: string, enabled = true) {
  // Asks and answers come from the other person, so it checks back now and then while open.
  return useQuery({ queryKey: ["rel", rel, "chastity"], queryFn: () => api<ChastityView>(`/relationships/${rel}/chastity`), enabled, refetchInterval: 60_000 });
}

export function useStartLock(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (body: { wearerId?: string; minutes: number | null; hideTime: boolean; keyMode: "keyholder" | "keybox" }) =>
      api<ChastityLock>(`/relationships/${rel}/chastity`, { method: "POST", body }),
    onSuccess: () => invalidate(),
  });
}

/** Locking up, or relocking after a break; with a keybox, the photo of the new code. */
export function useLockUp(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ lockId, photo }: { lockId: string; photo?: Blob }) => api<ChastityLock>(`/chastity/${lockId}/lock`, { method: "POST", body: photo ?? {} }),
    onSuccess: (l) => invalidate(["chastity-keybox", l.id]),
  });
}

/** Declines or takes back an ask to lock up, or releases a running lock. */
export function useEndLock(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({ mutationFn: (lockId: string) => api<void>(`/chastity/${lockId}`, { method: "DELETE" }), onSuccess: () => invalidate() });
}

export function useLockTime(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ lockId, ...body }: { lockId: string; minutes: number; note?: string }) => api<ChastityLock>(`/chastity/${lockId}/time`, { method: "POST", body }),
    onSuccess: () => invalidate(),
  });
}

export function useChastityAsk(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ lockId, ...body }: { lockId: string; kind: "release" | "break"; minutes?: number; note?: string }) =>
      api<ChastityEvent>(`/chastity/${lockId}/asks`, { method: "POST", body }),
    onSuccess: () => invalidate(),
  });
}

export function useDecideChastityAsk(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ askId, ...body }: { askId: string; approve: boolean; minutes?: number; note?: string }) =>
      api<ChastityLock>(`/chastity/asks/${askId}/decide`, { method: "POST", body }),
    onSuccess: () => invalidate(),
  });
}

export function usePhotoAsk(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: ({ lockId, ...body }: { lockId: string; dueAt: string; timezone: string }) => api<{ taskId: string }>(`/chastity/${lockId}/photo-ask`, { method: "POST", body }),
    onSuccess: () => invalidate(),
  });
}

/** The sealed keybox photo, for someone allowed to see it now. Never cached past the page. */
export function useKeyboxUrl(lockId: string, enabled: boolean) {
  return useQuery({ queryKey: ["chastity-keybox", lockId], queryFn: () => apiObjectUrl(`/chastity/${lockId}/keybox`), enabled, staleTime: 0, gcTime: 0 });
}

/** The limits list: the items, and each person's answers (a partner's once everyone has finished). */
export function useLimitList(rel: string) {
  return useQuery({ queryKey: ["rel", rel, "limit-list"], queryFn: () => api<LimitList>(`/relationships/${rel}/limit-list`) });
}

/** Rates (or skips, with a null rating) one item, updating the list in place so tapping through stays quick. */
export function useAnswerLimit(rel: string, userId: string) {
  const qc = useQueryClient();
  const key = ["rel", rel, "limit-list"];
  return useMutation({
    mutationFn: ({ itemKey, ...body }: { itemKey: string; side: LimitSide; rating: LimitRating | null; note: string }) =>
      api<LimitAnswer>(`/relationships/${rel}/limit-list/answers/${encodeURIComponent(itemKey)}`, { method: "PUT", body }),
    onMutate: ({ itemKey, side, rating, note }) => {
      qc.setQueryData<LimitList>(
        key,
        (list) =>
          list && {
            ...list,
            people: list.people.map((p) => {
              if (p.userId !== userId) return p;
              const sides = { dom: { ...p.sides?.dom }, sub: { ...p.sides?.sub } };
              if (rating || note) sides[side][itemKey] = { rating, note };
              else delete sides[side][itemKey];
              const rated = new Set([...Object.entries(sides.dom), ...Object.entries(sides.sub)].filter(([, a]) => a.rating).map(([k]) => k)).size;
              return { ...p, sides, rated };
            }),
          },
      );
    },
    onError: () => void qc.invalidateQueries({ queryKey: key }),
  });
}

/** Your own limits, apart from any dynamic. */
export function useLimitProfile() {
  return useQuery({ queryKey: ["me", "limit-profile"], queryFn: () => api<LimitProfile>("/me/limit-profile") });
}

export function useAnswerLimitProfile() {
  const qc = useQueryClient();
  const key = ["me", "limit-profile"];
  return useMutation({
    mutationFn: ({ itemKey, ...body }: { itemKey: string; side: LimitSide; rating: LimitRating | null; note: string }) =>
      api<LimitAnswer>(`/me/limit-profile/answers/${encodeURIComponent(itemKey)}`, { method: "PUT", body }),
    onMutate: ({ itemKey, side, rating, note }) => {
      qc.setQueryData<LimitProfile>(key, (p) => {
        if (!p) return p;
        const sides = { dom: { ...p.sides.dom }, sub: { ...p.sides.sub } };
        if (rating || note) sides[side][itemKey] = { rating, note };
        else delete sides[side][itemKey];
        const rated = new Set([...Object.entries(sides.dom), ...Object.entries(sides.sub)].filter(([, a]) => a.rating).map(([k]) => k)).size;
        return { ...p, sides, rated };
      });
    },
    onError: () => void qc.invalidateQueries({ queryKey: key }),
  });
}

type LimitChange = { itemKey: string; side: LimitSide };
/** Your dynamics where answers you just changed in your limits read differently. */
export function useLimitProfileMatches() {
  return useMutation({
    mutationFn: (changes: LimitChange[]) => api<LimitProfileMatch[]>("/me/limit-profile/matches", { method: "POST", body: { changes } }),
  });
}

export function useApplyLimitProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { changes: LimitChange[]; relationshipIds: string[] }) => api("/me/limit-profile/apply", { method: "POST", body }),
    onSuccess: (_, { relationshipIds }) => {
      for (const id of relationshipIds) void qc.invalidateQueries({ queryKey: ["rel", id, "limit-list"] });
    },
  });
}

export function useAddLimitItem(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (body: { category: string; title: string }) => api<LimitItem>(`/relationships/${rel}/limit-list/items`, { method: "POST", body }),
    onSuccess: () => invalidate(),
  });
}

export function useRemoveLimitItem(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: (key: string) => api<void>(`/relationships/${rel}/limit-list/items/${key}`, { method: "DELETE" }),
    onSuccess: () => invalidate(),
  });
}

export function useFinishLimits(rel: string) {
  const invalidate = useInvalidateRel(rel);
  return useMutation({
    mutationFn: () => api<{ ok: true }>(`/relationships/${rel}/limit-list/finished`, { method: "PUT", body: {} }),
    onSuccess: () => invalidate(),
  });
}
