import { partOfDay } from "./moodCheckins.js";
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { DateTime } from "luxon";
import { z } from "zod";
import {
  type TaskStats,
  assignConsequence,
  completeOccurrence as completeBody,
  countOccurrence as countBody,
  decideRescheduleInput,
  editOccurrence as editBody,
  plainDate,
  planRescheduleInput,
  rescheduleDayInput,
  rescheduleInput,
  reviewOccurrence as reviewBody,
  taskInput,
  tickStep as tickStepBody,
  sendDraftsInput,
  decideSuggestionInput,
} from "@obey/contracts";
import { addDays, dueInstant, localDate } from "@obey/recurrence";
import type { Deps } from "../app.js";
import type { Tx } from "../db/index.js";
import { consequences, moodCheckins, notes, occurrences, places, pointsLedger, relationships, reschedules, taskSeries } from "../db/schema.js";
import { HttpError, forbidden, notFound, parsePatch } from "../errors.js";
import { occurrenceDto, rescheduleDto, taskDto } from "../serialize.js";
import { changeLockTime, openLock } from "../services/chastity.js";
import { addComment } from "./comments.js";
import { type Role, canManage, managers, membership, requireManager, requireMember } from "../services/access.js";
import { pausedTasks } from "../services/roleSwaps.js";
import { activePause } from "../services/pauses.js";
import { skippedByPlans, skippingPlans } from "../services/plans.js";
import {
  completeOccurrence,
  countOccurrence,
  decideReschedule,
  isCountTask,
  editOccurrence,
  issueConsequence,
  requestGroupReschedule,
  requestPlanReschedule,
  materializeRelationship,
  materializeSeries,
  resumeSeries,
  requestReschedule,
  undoReschedule,
  reviewOccurrence,
  tickStep,
  delaysLeft,
  undoCompletion,
  withdrawMissConsequence,
} from "../services/scheduling.js";
import { doneWords, sendWithWords } from "../notify.js";

/** A check-in at or below this asks a Dominant's attention. */
export const LOW_MOOD = 2;

const MAX_RANGE_DAYS = 62;

/** For missed occurrences, the title of the consequence each one handed out that's still to be done. */
async function missConsequences(db: Tx, missedIds: string[]) {
  if (!missedIds.length) return new Map<string, string>();
  const rows = await db
    .select({ causedBy: taskSeries.causedByOccurrenceId, title: taskSeries.title })
    .from(taskSeries)
    .innerJoin(occurrences, eq(occurrences.seriesId, taskSeries.id))
    .where(and(inArray(taskSeries.causedByOccurrenceId, missedIds), eq(taskSeries.active, true), eq(occurrences.status, "pending")));
  return new Map(rows.map((r) => [r.causedBy!, r.title]));
}
/** What a submissive adds for themselves is just the task: points, penalties, consequences and rewards stay a Dominant's. */
const OWN_TASK = { points: 0, missPenalty: 0, rewardId: null, consequenceId: null } as const;

/**
 * Whether a submissive may add tasks for themselves here (relationships.subTasks): "off", "ask" (each is a suggestion a
 * Dominant approves first) or "on". Routes check it, so AI apps calling them as the submissive follow it too.
 */
async function subTaskMode(db: Tx, relationshipId: string) {
  const [r] = await db.select({ subTasks: relationships.subTasks }).from(relationships).where(eq(relationships.id, relationshipId));
  return r?.subTasks ?? "off";
}

/**
 * A submissive changes or deletes a task only if they added it for themselves and it's still a suggestion, or the
 * dynamic lets them add tasks straight away. Once a Dominant approves a suggestion it's theirs, so it can't be quietly dropped.
 */
async function requireOwnTask(db: Tx, series: typeof taskSeries.$inferSelect, member: { role: Role }, userId: string) {
  if (canManage(member.role)) return;
  const own = series.createdBy === userId && series.assigneeId === userId && !series.assignedConsequenceId && !series.curfewUntil;
  if (own && (series.suggested || (await subTaskMode(db, series.relationshipId)) === "on")) return;
  throw forbidden("only a Dominant can do this");
}

const STREAK_RECENT = 7;

function validZone(zone: string) {
  try {
    dueInstant("2026-01-01", null, zone);
  } catch {
    throw new HttpError(400, `unknown timezone ${zone}`);
  }
}

export async function loadOccurrence(db: Tx, id: string, userId: string) {
  const [row] = await db
    .select({ occ: occurrences, series: taskSeries })
    .from(occurrences)
    .innerJoin(taskSeries, eq(occurrences.seriesId, taskSeries.id))
    .where(eq(occurrences.id, id));
  if (!row) throw notFound();
  const m = await requireMember(db, row.series.relationshipId, userId);
  const [rel] = await db.select().from(relationships).where(eq(relationships.id, row.series.relationshipId));
  return { ...row, member: m, rel: rel! };
}

/** A count task's bounds must make sense, and it's marked by counting, so it can't also take steps. Proof, a mood or an entry are sent once, when the count is met. */
function checkCount(t: {
  countMin: number | null;
  countMax: number | null;
  steps: unknown[];
  approvalRequired: boolean;
  proofRequired: boolean;
  askMood: boolean;
  asksJournal: boolean;
}) {
  if (t.countMin !== null && t.countMax !== null && t.countMin > t.countMax) throw new HttpError(400, "the minimum can't be more than the maximum");
  if (isCountTask(t) && t.steps.length) throw new HttpError(400, "a counted task can't also be a ritual");
  // "No more than" has no moment it's met, so it can only go for approval, at the deadline.
  if (t.countMin === null && t.countMax !== null && (t.proofRequired || t.askMood || t.asksJournal))
    throw new HttpError(400, 'an "at most" count can\'t ask for proof, a mood or a journal entry');
}

/** A reminder in the Dominant's words needs the words; any other kind keeps none. */
function reminderFields<T extends { reminder?: "default" | "custom" | "none"; reminderText?: string | null }>(
  body: T,
  current?: { reminder: string; reminderText: string | null },
): T {
  const kind = body.reminder ?? current?.reminder ?? "default";
  const text = body.reminderText !== undefined ? body.reminderText : (current?.reminderText ?? null);
  if (kind === "custom" && !text?.trim()) throw new HttpError(400, "write the reminder, or pick another kind");
  if (body.reminder === undefined && body.reminderText === undefined) return body;
  return { ...body, reminderText: kind === "custom" ? text!.trim() : null };
}

/** A location task is done by getting there, so it can't also be counted, a ritual, or need proof, a mood or an entry. */
async function checkPlace(
  db: Tx,
  relationshipId: string,
  t: {
    placeId: string | null;
    stayMinutes: number | null;
    countMin: number | null;
    countMax: number | null;
    steps: unknown[];
    proofRequired: boolean;
    askMood: boolean;
    asksJournal: boolean;
  },
) {
  if (!t.placeId) {
    if (t.stayMinutes !== null) throw new HttpError(400, "a stay needs a place");
    return;
  }
  const [p] = await db
    .select({ id: places.id })
    .from(places)
    .where(and(eq(places.id, t.placeId), eq(places.relationshipId, relationshipId)));
  if (!p) throw new HttpError(400, "that place isn't in this dynamic");
  if (isCountTask(t) || t.steps.length || t.proofRequired || t.askMood || t.asksJournal)
    throw new HttpError(400, "a location task can't also be counted or a ritual, need proof, or ask for a mood or a journal entry");
}

/** Rows oldest first. Excused occurrences neither count against the rate nor break a streak. */
export function taskStats(rows: { status: string; completedAt: Date | null }[]): TaskStats {
  let done = 0,
    missed = 0,
    excused = 0,
    streak = 0,
    bestStreak = 0;
  let lastDoneAt: Date | null = null;
  for (const r of rows) {
    if (r.status === "completed") {
      done++;
      streak++;
      bestStreak = Math.max(bestStreak, streak);
      if (r.completedAt && (!lastDoneAt || r.completedAt > lastDoneAt)) lastDoneAt = r.completedAt;
    } else if (r.status === "missed") {
      missed++;
      streak = 0;
    } else excused++;
  }
  return { done, missed, excused, rate: done + missed ? done / (done + missed) : null, streak, bestStreak, lastDoneAt: lastDoneAt?.toISOString() ?? null };
}

export const taskRoutes = (deps: Deps) => async (app: FastifyInstance) => {
  const { db, notifier } = deps;

  /** A task's series id plus those it replaced in "this and following" edits, after checking membership. */
  async function lineage(seriesId: string, userId: string) {
    const [series] = await db.select().from(taskSeries).where(eq(taskSeries.id, seriesId));
    if (!series) throw notFound();
    await requireMember(db, series.relationshipId, userId);
    const ids = [series.id];
    for (let frontier = [series.id]; frontier.length; ) {
      const older = await db.select({ id: taskSeries.id }).from(taskSeries).where(inArray(taskSeries.supersededBy, frontier));
      frontier = older.map((r) => r.id).filter((id) => !ids.includes(id));
      ids.push(...frontier);
    }
    return ids;
  }
  const horizon = (zone: string) => addDays(localDate(deps.now(), zone), deps.materializeDays);

  /** Tells the Dominants when a submissive changes or deletes a task they added for themselves. */
  async function toldOfOwnTask(series: typeof taskSeries.$inferSelect, verb: "changed" | "deleted", by: { id: string; displayName: string }) {
    const doms = await managers(db, series.relationshipId, by.id);
    const link: Record<string, string> = verb === "changed" ? { taskId: series.id } : {};
    await notifier.send(doms, {
      title: "Fealty",
      body: `${by.displayName} ${verb} a task`,
      data: { type: "task_added", relationshipId: series.relationshipId, ...link },
      update: { relationshipId: series.relationshipId, byId: by.id, body: `${by.displayName} ${verb} “${series.title}”`, ...link },
    });
  }

  app.get<{ Params: { id: string } }>("/relationships/:id/tasks", async (req) => {
    const member = await requireMember(db, req.params.id, req.user.id);
    const rows = await db
      .select()
      .from(taskSeries)
      .where(and(eq(taskSeries.relationshipId, req.params.id), eq(taskSeries.active, true), isNull(taskSeries.curfewUntil)))
      .orderBy(asc(taskSeries.title));
    // A kit's tasks under review are the Dominant's until sent.
    return rows.filter((s) => !s.draft || (canManage(member.role) && s.assigneeId !== req.user.id)).map(taskDto);
  });

  /** Sends kit tasks under review: they start today (or tomorrow, if today's time has passed) and the assignee hears once. */
  app.post<{ Params: { id: string } }>("/relationships/:id/tasks/send", async (req) => {
    await requireManager(db, req.params.id, req.user.id);
    const { ids } = sendDraftsInput.parse(req.body);
    const sent = await db.transaction(async (tx) => {
      const drafts = await tx
        .select()
        .from(taskSeries)
        .where(and(eq(taskSeries.relationshipId, req.params.id), eq(taskSeries.draft, true), eq(taskSeries.active, true), ...(ids ? [inArray(taskSeries.id, ids)] : [])))
        .for("update");
      const out: (typeof taskSeries.$inferSelect)[] = [];
      for (const d of drafts) {
        const now = DateTime.fromJSDate(deps.now()).setZone(d.timezone);
        const today = now.toISODate()!;
        const start = d.schedule.start > today ? d.schedule.start : d.dueTime && d.dueTime <= now.toFormat("HH:mm") ? addDays(today, 1) : today;
        const [s] = await tx
          .update(taskSeries)
          .set({ draft: false, schedule: { ...d.schedule, start }, updatedAt: deps.now() })
          .where(eq(taskSeries.id, d.id))
          .returning();
        await materializeSeries(tx, s!, horizon(s!.timezone), deps.now());
        out.push(s!);
      }
      return out;
    });
    const byAssignee = new Map<string, number>();
    for (const s of sent) byAssignee.set(s.assigneeId, (byAssignee.get(s.assigneeId) ?? 0) + 1);
    for (const [userId, n] of byAssignee)
      if (userId !== req.user.id) await notifier.send([userId], { title: "Fealty", body: `You have ${n} new task${n === 1 ? "" : "s"}`, data: { type: "task_assigned", relationshipId: sent[0]!.relationshipId } });
    return sent.map(taskDto);
  });

  /**
   * A Dominant sets a task for anyone. A submissive may add one for themselves when the dynamic allows it: as a
   * suggestion that waits in the Dominant's Needs you ("ask"), or straight away with the Dominant told ("on").
   */
  app.post<{ Params: { id: string } }>("/relationships/:id/tasks", async (req, reply) => {
    const member = await requireMember(db, req.params.id, req.user.id);
    const manager = canManage(member.role);
    const mode = manager ? null : await subTaskMode(db, req.params.id);
    if (mode === "off") throw forbidden("only a Dominant can do this");
    const parsed = reminderFields(taskInput.parse(req.body));
    const body = manager ? parsed : { ...parsed, ...OWN_TASK };
    if (!manager && body.assigneeId !== req.user.id) throw forbidden("you can only add tasks for yourself");
    validZone(body.timezone);
    checkCount(body);
    await checkPlace(db, req.params.id, body);
    if (!(await membership(db, req.params.id, body.assigneeId))) throw new HttpError(400, "assignee is not in this relationship");
    const series = await db.transaction(async (tx) => {
      const [s] = await tx
        .insert(taskSeries)
        .values({ ...body, relationshipId: req.params.id, createdBy: req.user.id, suggested: mode === "ask" })
        .returning();
      await materializeSeries(tx, s!, horizon(s!.timezone), deps.now());
      return s!;
    });
    if (mode) {
      const name = req.user.displayName;
      const doms = await managers(db, req.params.id, req.user.id);
      // A suggestion waits in their Needs you, so it needs no update of its own; one that's already on does.
      await notifier.send(
        doms,
        mode === "ask"
          ? { title: "Fealty", body: `${name} suggested a task`, data: { type: "task_suggested", taskId: series.id, relationshipId: series.relationshipId } }
          : {
              title: "Fealty",
              body: `${name} added a task`,
              data: { type: "task_added", taskId: series.id, relationshipId: series.relationshipId },
              update: { relationshipId: series.relationshipId, byId: req.user.id, body: `${name} added “${series.title}”`, taskId: series.id },
            },
      );
    } else if (series.assigneeId !== req.user.id)
      await notifier.send([series.assigneeId], { title: "Fealty", body: "You have a new task", data: { type: "task_assigned", taskId: series.id } });
    reply.status(201);
    return taskDto(series);
  });

  /** A Dominant answers a task a submissive suggested: approved, it starts as set (from today at the earliest); declined, it goes. */
  app.post<{ Params: { id: string } }>("/tasks/:id/suggestion", async (req) => {
    const [series] = await db.select().from(taskSeries).where(eq(taskSeries.id, req.params.id));
    if (!series || !series.active) throw notFound();
    await requireManager(db, series.relationshipId, req.user.id);
    const { approve, note } = decideSuggestionInput.parse(req.body);
    const decided = await db.transaction(async (tx) => {
      const [s] = await tx
        .update(taskSeries)
        .set(approve ? { suggested: false, updatedAt: deps.now() } : { active: false, updatedAt: deps.now() })
        .where(and(eq(taskSeries.id, series.id), eq(taskSeries.suggested, true), eq(taskSeries.active, true)))
        .returning();
      if (!s) throw new HttpError(409, "that suggestion has already been answered");
      if (!approve) return s;
      // A start that passed while it waited moves up to today, or tomorrow once today's time has gone, as kit tasks do.
      const now = DateTime.fromJSDate(deps.now()).setZone(s.timezone);
      const today = now.toISODate()!;
      const start = s.schedule.start > today ? s.schedule.start : s.dueTime && s.dueTime <= now.toFormat("HH:mm") ? addDays(today, 1) : today;
      const [moved] =
        start === s.schedule.start ? [s] : await tx.update(taskSeries).set({ schedule: { ...s.schedule, start } }).where(eq(taskSeries.id, s.id)).returning();
      await materializeSeries(tx, moved!, horizon(moved!.timezone), deps.now());
      return moved!;
    });
    if (decided.createdBy !== req.user.id) {
      const said = `${req.user.displayName} ${approve ? "approved" : "declined"} “${decided.title}”`;
      const link: Record<string, string> = approve ? { taskId: decided.id } : {};
      const push = {
        title: "Fealty",
        body: said,
        data: { type: "task_suggestion_decided", relationshipId: decided.relationshipId, ...link },
        update: { relationshipId: decided.relationshipId, byId: req.user.id, body: note ? `${said}: “${note}”` : said, ...link },
      };
      // Their words reach the lock screen only for someone who allows that; the update on Today always has them.
      await sendWithWords(db, notifier, [decided.createdBy], push, note ? { ...push, body: `${said}: “${note}”` } : null);
    }
    return taskDto(decided);
  });

  /** A consequence handed out on its own becomes a one-off task, so it's done, missed and reviewed like any other. */
  app.post<{ Params: { id: string } }>("/consequences/:id/assign", async (req, reply) => {
    const [c] = await db.select().from(consequences).where(eq(consequences.id, req.params.id));
    if (!c) throw notFound();
    await requireManager(db, c.relationshipId, req.user.id);
    const body = assignConsequence.parse(req.body);
    validZone(body.timezone);
    if (!(await membership(db, c.relationshipId, body.assigneeId))) throw new HttpError(400, "assignee is not in this relationship");
    // Lock time is added to their running lock at once rather than handed out as a task.
    if (c.lockMinutes) {
      const lock = await openLock(db, c.relationshipId, body.assigneeId);
      if (!lock || lock.status === "pending") throw new HttpError(409, "they aren't locked right now");
      if (!lock.endsAt) throw new HttpError(409, "their lock is open-ended, so there's no end to move");
      await db.transaction((tx) => changeLockTime(tx, lock, c.lockMinutes!, { note: body.reason ? `${c.title}: ${body.reason}` : c.title, byId: req.user.id }, deps.now()));
      await notifier.send([body.assigneeId], {
        title: "Fealty",
        body: `${req.user.displayName} added time to your lock`,
        data: { type: "chastity", relationshipId: c.relationshipId },
      });
      return reply.status(204).send();
    }
    const series = (await db.transaction((tx) => issueConsequence(tx, c, { ...body, createdBy: req.user.id }, deps.now())))!;
    if (series.assigneeId !== req.user.id)
      await notifier.send([series.assigneeId], {
        title: "Fealty",
        body: `${req.user.displayName} gave you a consequence`,
        data: { type: "task_assigned", taskId: series.id },
        update: { relationshipId: series.relationshipId, byId: req.user.id, body: `${req.user.displayName} gave you a consequence: ${series.title}`, taskId: series.id },
      });
    reply.status(201);
    return taskDto(series);
  });

  app.patch<{ Params: { id: string } }>("/tasks/:id", async (req) => {
    const [series] = await db.select().from(taskSeries).where(eq(taskSeries.id, req.params.id));
    if (!series) throw notFound();
    const member = await requireMember(db, series.relationshipId, req.user.id);
    if (series.curfewUntil) throw new HttpError(409, "change the curfew from Your dynamic");
    await requireOwnTask(db, series, member, req.user.id);
    const manager = canManage(member.role);
    const patch = reminderFields(parsePatch(taskInput.partial(), req.body), series);
    if (!manager && patch.assigneeId !== undefined && patch.assigneeId !== req.user.id) throw forbidden("you can only add tasks for yourself");
    const body = manager ? patch : { ...patch, ...OWN_TASK };
    if (body.timezone) validZone(body.timezone);
    checkCount({ ...series, ...body });
    await checkPlace(db, series.relationshipId, { ...series, ...body });
    if (body.assigneeId && !(await membership(db, series.relationshipId, body.assigneeId))) throw new HttpError(400, "assignee is not in this relationship");
    const timingChanged = body.schedule !== undefined || body.dueTime !== undefined || body.timezone !== undefined;
    const updated = await db.transaction(async (tx) => {
      const [s] = await tx
        .update(taskSeries)
        .set({ ...body, updatedAt: deps.now() })
        .where(eq(taskSeries.id, series.id))
        .returning();
      if (timingChanged) {
        // Regenerate untouched future occurrences; ones already moved by a reschedule keep their new deadline.
        const future = await tx
          .select()
          .from(occurrences)
          .where(and(eq(occurrences.seriesId, s!.id), eq(occurrences.status, "pending"), gte(occurrences.dueAt, deps.now())));
        const untouched = future.filter((o) => o.dueAt.getTime() === o.originalDueAt.getTime()).map((o) => o.id);
        if (untouched.length) await tx.delete(occurrences).where(inArray(occurrences.id, untouched));
        await materializeSeries(tx, s!, horizon(s!.timezone), deps.now());
      }
      return s!;
    });
    // Handing a task to someone else tells them, as a new task would; a kit draft waits until it's sent.
    if (updated.assigneeId !== series.assigneeId && updated.assigneeId !== req.user.id && updated.active && !updated.draft)
      await notifier.send([updated.assigneeId], { title: "Fealty", body: "You have a new task", data: { type: "task_assigned", taskId: updated.id } });
    // A submissive changing a task of their own that's already on tells the Dominant; a suggestion is still theirs to change.
    if (!manager && !updated.suggested) await toldOfOwnTask(series, "changed", req.user);
    return taskDto(updated);
  });

  /**
   * A Dominant pauses a task until they resume it: its due dates still to come go away (not skipped, so nothing is
   * recorded or counted), and none are made meanwhile. Anything already past due stays as it is.
   */
  app.post<{ Params: { id: string } }>("/tasks/:id/pause", async (req) => {
    const [series] = await db.select().from(taskSeries).where(eq(taskSeries.id, req.params.id));
    if (!series || !series.active) throw notFound();
    await requireManager(db, series.relationshipId, req.user.id);
    if (series.curfewUntil) throw new HttpError(409, "pause the curfew from Your dynamic");
    if (series.pausedAt) return taskDto(series);
    const now = deps.now();
    const updated = await db.transaction(async (tx) => {
      const [s] = await tx.update(taskSeries).set({ pausedAt: now, updatedAt: now }).where(eq(taskSeries.id, series.id)).returning();
      const future = await tx
        .select({ id: occurrences.id, dueAt: occurrences.dueAt, originalDueAt: occurrences.originalDueAt })
        .from(occurrences)
        .where(and(eq(occurrences.seriesId, series.id), eq(occurrences.status, "pending"), gte(occurrences.dueAt, now)));
      // Untouched ones go, as when a task's schedule changes; one that was moved keeps its row, cancelled.
      const untouched = future.filter((o) => o.dueAt.getTime() === o.originalDueAt.getTime()).map((o) => o.id);
      const moved = future.filter((o) => o.dueAt.getTime() !== o.originalDueAt.getTime()).map((o) => o.id);
      if (untouched.length) await tx.delete(occurrences).where(inArray(occurrences.id, untouched));
      if (moved.length) await tx.update(occurrences).set({ status: "cancelled" }).where(inArray(occurrences.id, moved));
      return s!;
    });
    if (updated.assigneeId !== req.user.id)
      await notifier.send([updated.assigneeId], { title: "Fealty", body: `${req.user.displayName} paused “${updated.title}”`, data: { type: "task_assigned", taskId: updated.id } });
    return taskDto(updated);
  });

  /** A Dominant resumes a paused task: it comes due again from now on, as its schedule says. */
  app.post<{ Params: { id: string } }>("/tasks/:id/resume", async (req) => {
    const [series] = await db.select().from(taskSeries).where(eq(taskSeries.id, req.params.id));
    if (!series || !series.active) throw notFound();
    await requireManager(db, series.relationshipId, req.user.id);
    if (!series.pausedAt) return taskDto(series);
    const now = deps.now();
    const updated = await db.transaction(async (tx) => {
      const [s] = await tx.update(taskSeries).set({ pausedAt: null, updatedAt: now }).where(eq(taskSeries.id, series.id)).returning();
      await resumeSeries(tx, s!, horizon(s!.timezone), now);
      return s!;
    });
    if (updated.assigneeId !== req.user.id)
      await notifier.send([updated.assigneeId], { title: "Fealty", body: `${req.user.displayName} resumed “${updated.title}”`, data: { type: "task_assigned", taskId: updated.id } });
    return taskDto(updated);
  });

  app.delete<{ Params: { id: string } }>("/tasks/:id", async (req, reply) => {
    const [series] = await db.select().from(taskSeries).where(eq(taskSeries.id, req.params.id));
    if (!series) throw notFound();
    const member = await requireMember(db, series.relationshipId, req.user.id);
    if (series.curfewUntil) throw new HttpError(409, "turn the curfew off from Your dynamic");
    await requireOwnTask(db, series, member, req.user.id);
    await db.transaction(async (tx) => {
      await tx.update(taskSeries).set({ active: false, updatedAt: deps.now() }).where(eq(taskSeries.id, series.id));
      await tx
        .update(occurrences)
        .set({ status: "cancelled" })
        .where(and(eq(occurrences.seriesId, series.id), eq(occurrences.status, "pending")));
    });
    // Withdrawing a suggestion needs no word; deleting a task that was on does.
    if (!canManage(member.role) && !series.suggested && series.active) await toldOfOwnTask(series, "deleted", req.user);
    reply.status(204);
  });

  // Curfew nights aren't tasks, so lists leave them out; the phone asks for them to watch Home.
  app.get<{ Params: { id: string }; Querystring: { from?: string; to?: string; curfew?: string } }>("/relationships/:id/occurrences", async (req) => {
    await requireMember(db, req.params.id, req.user.id);
    const q = z.object({ from: plainDate, to: plainDate, curfew: z.enum(["include"]).optional() }).parse(req.query);
    const span = (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000;
    if (span < 0 || span > MAX_RANGE_DAYS) throw new HttpError(400, `range must be 0..${MAX_RANGE_DAYS} days`);
    await materializeRelationship(db, req.params.id, q.to, deps.now());
    // Pad by a day each side: due instants are compared in UTC but dates are local to each series.
    const rows = await db
      .select({ occ: occurrences, series: taskSeries })
      .from(occurrences)
      .innerJoin(taskSeries, eq(occurrences.seriesId, taskSeries.id))
      .where(
        and(
          eq(taskSeries.relationshipId, req.params.id),
          gte(occurrences.dueAt, new Date(Date.parse(q.from) - 86_400_000)),
          lte(occurrences.dueAt, new Date(Date.parse(q.to) + 2 * 86_400_000)),
        ),
      )
      .orderBy(asc(occurrences.dueAt));
    const pause = await pausedTasks(db, req.params.id);
    const onHold = !!(await activePause(db, req.params.id));
    const plans = await skippingPlans(db, req.params.id, new Date(Date.parse(q.from) - 86_400_000), new Date(Date.parse(q.to) + 2 * 86_400_000));
    const shown = rows.filter(({ occ, series }) => {
      const d = localDate(occ.dueAt, series.timezone);
      // Skipped in advance, so out of sight like a skip by hand: a role swap's tasks, tasks a plan skips (not curfew
      // nights, which a plan settles its own way), and everything still to do while the whole dynamic is paused.
      // Each is recorded as skipped once it falls due.
      const waiting =
        occ.status === "pending" &&
        (onHold ||
          (pause?.userId === series.assigneeId && (pause.until === null || occ.dueAt <= pause.until)) ||
          (!series.curfewUntil && skippedByPlans(plans, series.assigneeId, series.id, occ.dueAt, series.timezone)));
      return d >= q.from && d <= q.to && occ.status !== "cancelled" && !waiting && (q.curfew === "include" || !series.curfewUntil);
    });
    const consequence = await missConsequences(
      db,
      shown.filter(({ occ }) => occ.status === "missed").map(({ occ }) => occ.id),
    );
    return shown.map(({ occ, series }) => occurrenceDto(occ, series, consequence.get(occ.id) ?? null));
  });

  /** Finished occurrences of a task, newest first, including those from before a "this and following" split. */
  app.get<{ Params: { id: string }; Querystring: { before?: string; limit?: string } }>("/tasks/:id/history", async (req) => {
    const q = z.object({ before: z.string().datetime({ offset: true }).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(req.query);
    const ids = await lineage(req.params.id, req.user.id);
    const rows = await db
      .select({
        occ: occurrences,
        series: taskSeries,
        pointsDelta: sql<number>`coalesce((select sum(${pointsLedger.delta}) from ${pointsLedger} where ${pointsLedger.occurrenceId} = ${occurrences.id} and ${pointsLedger.kind} in ('completion', 'miss')), 0)::int`,
      })
      .from(occurrences)
      .innerJoin(taskSeries, eq(occurrences.seriesId, taskSeries.id))
      .where(
        and(
          inArray(occurrences.seriesId, ids),
          or(inArray(occurrences.status, ["submitted", "completed", "missed", "excused"]), eq(occurrences.calledOff, true)),
          q.before ? lt(occurrences.dueAt, new Date(q.before)) : undefined,
        ),
      )
      .orderBy(desc(occurrences.dueAt))
      .limit(q.limit);
    return rows.map(({ occ, series: s, pointsDelta }) => ({
      ...occurrenceDto(occ, s),
      pointsDelta,
      editedBy: occ.editedBy,
      editedAt: occ.editedAt?.toISOString() ?? null,
    }));
  });

  /** Each active task's streak and last few results, for the strips on task cards. Follows "this and following" splits like stats. */
  /** The mood graph: check-in answers (both see them) and journal moods the viewer may read, oldest first. */
  app.get<{ Params: { id: string }; Querystring: { days?: string } }>("/relationships/:id/moods", async (req) => {
    await requireMember(db, req.params.id, req.user.id);
    const days = z.coerce.number().int().min(1).max(366).default(30).parse(req.query.days);
    const since = new Date(deps.now().getTime() - days * 86_400_000);
    const checkins = await db
      .select({ occ: occurrences, title: taskSeries.title, assigneeId: taskSeries.assigneeId })
      .from(occurrences)
      .innerJoin(taskSeries, eq(occurrences.seriesId, taskSeries.id))
      .where(and(eq(taskSeries.relationshipId, req.params.id), sql`${occurrences.mood} is not null`, gte(occurrences.completedAt, since)));
    const journal = await db
      .select()
      .from(notes)
      .where(
        and(
          eq(notes.relationshipId, req.params.id),
          eq(notes.kind, "journal"),
          sql`${notes.mood} is not null`,
          gte(notes.createdAt, since),
          or(eq(notes.visibility, "shared"), eq(notes.authorId, req.user.id)),
        ),
      );
    // Mood check-ins (round 3) are check-ins too, with energy when it was asked.
    const answers = await db
      .select()
      .from(moodCheckins)
      .where(and(eq(moodCheckins.relationshipId, req.params.id), gte(moodCheckins.createdAt, since)));
    return [
      ...answers.map((a) => ({
        at: a.createdAt.toISOString(),
        userId: a.userId,
        mood: a.mood,
        energy: a.energy,
        words: a.words,
        source: "checkin" as const,
        title: a.slot ? `${partOfDay(a.slot)} check-in` : "Check-in",
        note: a.note,
        occurrenceId: null,
        noteId: null,
      })),
      ...checkins.map(({ occ, title, assigneeId }) => ({
        at: occ.completedAt!.toISOString(),
        userId: assigneeId,
        mood: occ.mood!,
        source: "checkin" as const,
        title,
        note: occ.noteMd,
        occurrenceId: occ.id,
        noteId: null,
      })),
      ...journal.map((n) => ({
        at: n.createdAt.toISOString(),
        userId: n.authorId,
        mood: n.mood!,
        source: "journal" as const,
        title: n.title,
        note: null,
        occurrenceId: null,
        noteId: n.id,
      })),
    ].sort((a, b) => a.at.localeCompare(b.at));
  });

  app.get<{ Params: { id: string } }>("/relationships/:id/streaks", async (req) => {
    await requireMember(db, req.params.id, req.user.id);
    const series = await db
      .select({ id: taskSeries.id, active: taskSeries.active, supersededBy: taskSeries.supersededBy })
      .from(taskSeries)
      .where(and(eq(taskSeries.relationshipId, req.params.id), isNull(taskSeries.curfewUntil)));
    const rootOf = new Map<string, string>();
    const next = new Map(series.map((s) => [s.id, s.supersededBy]));
    for (const s of series) {
      let id = s.id;
      for (const seen = new Set<string>(); next.get(id) && !seen.has(id); ) {
        seen.add(id);
        id = next.get(id)!;
      }
      rootOf.set(s.id, id);
    }
    const rows = await db
      .select({ seriesId: occurrences.seriesId, status: occurrences.status, completedAt: occurrences.completedAt })
      .from(occurrences)
      .where(
        and(
          inArray(
            occurrences.seriesId,
            series.map((s) => s.id),
          ),
          inArray(occurrences.status, ["completed", "missed", "excused"]),
        ),
      )
      .orderBy(asc(occurrences.dueAt));
    const byTask = new Map<string, typeof rows>();
    for (const r of rows) {
      const t = rootOf.get(r.seriesId)!;
      byTask.set(t, [...(byTask.get(t) ?? []), r]);
    }
    return series
      .filter((s) => s.active)
      .map((s) => {
        const list = byTask.get(s.id) ?? [];
        return { taskId: s.id, streak: taskStats(list).streak, recent: list.slice(-STREAK_RECENT).map((r) => r.status as "completed" | "missed" | "excused") };
      });
  });

  /** Completion counts and streaks over a task's whole history. */
  app.get<{ Params: { id: string } }>("/tasks/:id/stats", async (req) => {
    const ids = await lineage(req.params.id, req.user.id);
    const rows = await db
      .select({ status: occurrences.status, completedAt: occurrences.completedAt })
      .from(occurrences)
      .where(and(inArray(occurrences.seriesId, ids), inArray(occurrences.status, ["completed", "missed", "excused"])))
      .orderBy(asc(occurrences.dueAt));
    return taskStats(rows);
  });

  app.patch<{ Params: { id: string } }>("/occurrences/:id", async (req) => {
    const body = editBody.parse(req.body);
    const { occ, series, member } = await loadOccurrence(db, req.params.id, req.user.id);
    if (!canManage(member.role)) throw forbidden("only a Dominant can edit history");
    const updated = await db.transaction((tx) =>
      editOccurrence(
        tx,
        series,
        occ,
        req.user.id,
        {
          status: body.status,
          completedAt: body.completedAt ? new Date(body.completedAt) : undefined,
          noteMd: body.noteMd,
          stepsDone: body.stepsDone,
          count: body.count,
        },
        deps.now(),
      ),
    );
    const changed = updated.status !== occ.status || updated.count !== occ.count || updated.stepsDone.length !== occ.stepsDone.length || updated.stepsDone.some((id) => !occ.stepsDone.includes(id));
    if (changed && series.assigneeId !== req.user.id) {
      await notifier.send([series.assigneeId], {
        title: "Fealty",
        body: updated.status === "pending" ? `${req.user.displayName} marked ${series.title} not done` : `${req.user.displayName} updated your task history`,
        data: { type: "occurrence_edited", occurrenceId: occ.id },
        update: { relationshipId: series.relationshipId, byId: req.user.id, body: `${req.user.displayName} changed ${series.title} in its history`, taskId: series.id },
      });
    }
    return occurrenceDto(updated, series);
  });

  app.post<{ Params: { id: string } }>("/occurrences/:id/undo", async (req) => {
    const { occ, series, member } = await loadOccurrence(db, req.params.id, req.user.id);
    const updated = await db.transaction((tx) => undoCompletion(tx, series, occ, { userId: req.user.id, role: member.role }, deps.now()));
    if (series.assigneeId !== req.user.id) {
      await notifier.send([series.assigneeId], {
        title: "Fealty",
        body: `${req.user.displayName} marked ${series.title} not done`,
        data: { type: "occurrence_edited", occurrenceId: occ.id },
        update: { relationshipId: series.relationshipId, byId: req.user.id, body: `${req.user.displayName} marked ${series.title} not done`, taskId: series.id },
      });
    }
    return occurrenceDto(updated, series);
  });

  app.post<{ Params: { id: string } }>("/occurrences/:id/complete", async (req) => {
    const body = completeBody.parse(req.body ?? {});
    const { occ, series, member } = await loadOccurrence(db, req.params.id, req.user.id);
    const updated = await db.transaction((tx) =>
      completeOccurrence(
        tx,
        series,
        occ,
        { userId: req.user.id, role: member.role },
        body.noteMd,
        deps.now(),
        body.mood,
        body.journal,
        body.doneAt ? new Date(body.doneAt) : undefined,
      ),
    );
    if (req.user.id === series.assigneeId) {
      const submitted = updated.status === "submitted";
      const low = updated.mood !== null && updated.mood <= LOW_MOOD;
      const push = {
        title: "Fealty",
        // A low check-in is someone reaching out, so it says so instead of reading like any other task.
        body: low
          ? `${req.user.displayName} checked in feeling ${updated.mood === 1 ? "awful" : "low"}`
          : submitted
            ? `${req.user.displayName} submitted a task for review`
            : `${req.user.displayName} completed a task`,
        // A low check-in has its own type, so muting "Done and reviewed" never mutes someone reaching out.
        data: { type: low ? "mood_low" : submitted ? "occurrence_submitted" : "occurrence_completed", occurrenceId: occ.id },
      };
      // Someone who shows their partner's words sees which task it was.
      await sendWithWords(db, notifier, await managers(db, series.relationshipId, req.user.id), push, low ? null : doneWords(push, req.user.displayName, series, submitted));
    }
    return occurrenceDto(updated, series);
  });

  app.post<{ Params: { id: string } }>("/occurrences/:id/count", async (req) => {
    const body = countBody.parse(req.body);
    const { occ, series, member } = await loadOccurrence(db, req.params.id, req.user.id);
    const updated = await db.transaction((tx) => countOccurrence(tx, series, occ, { userId: req.user.id, role: member.role }, body, deps.now()));
    if (req.user.id === series.assigneeId && occ.status !== updated.status && (updated.status === "completed" || updated.status === "missed")) {
      const done = updated.status === "completed";
      const push = {
        title: "Fealty",
        body: done ? `${req.user.displayName} completed a task` : `${req.user.displayName} went over on a task`,
        data: { type: done ? "occurrence_completed" : "occurrence_missed", occurrenceId: occ.id },
      };
      await sendWithWords(
        db,
        notifier,
        await managers(db, series.relationshipId, req.user.id),
        push,
        done ? doneWords(push, req.user.displayName, series, false) : { ...push, body: `${req.user.displayName} went over on “${series.title}”` },
      );
    }
    return occurrenceDto(updated, series);
  });

  app.post<{ Params: { id: string } }>("/occurrences/:id/steps", async (req) => {
    const body = tickStepBody.parse(req.body);
    const { occ, series } = await loadOccurrence(db, req.params.id, req.user.id);
    const updated = await tickStep(db, series, occ, req.user.id, body.stepId, body.done, deps.now());
    return occurrenceDto(updated, series);
  });

  // A Dominant leaves a miss as missed: it keeps its status and penalty and stops asking for a decision.
  app.post<{ Params: { id: string } }>("/occurrences/:id/confirm-miss", async (req) => {
    const { occ, series, member } = await loadOccurrence(db, req.params.id, req.user.id);
    if (!canManage(member.role) || req.user.id === series.assigneeId) throw forbidden("only a Dominant can do this");
    if (occ.status !== "missed") throw new HttpError(409, `occurrence is ${occ.status}`);
    const [updated] = await db.update(occurrences).set({ missConfirmedAt: deps.now() }).where(eq(occurrences.id, occ.id)).returning();
    return occurrenceDto(updated!, series);
  });

  // A Dominant has seen a low check-in; replying with a comment does this too.
  app.post<{ Params: { id: string } }>("/occurrences/:id/mood-seen", async (req) => {
    const { occ, series, member } = await loadOccurrence(db, req.params.id, req.user.id);
    if (!canManage(member.role) || req.user.id === series.assigneeId) throw forbidden("only a Dominant can do this");
    if (occ.mood === null) throw new HttpError(409, "this check-in has no mood");
    const [updated] = await db
      .update(occurrences)
      .set({ moodSeenAt: occ.moodSeenAt ?? deps.now() })
      .where(eq(occurrences.id, occ.id))
      .returning();
    return occurrenceDto(updated!, series);
  });

  // A Dominant keeps a miss (status, penalty, streak) but lets the sub off its consequence.
  app.post<{ Params: { id: string } }>("/occurrences/:id/drop-consequence", async (req) => {
    const { occ, series, member } = await loadOccurrence(db, req.params.id, req.user.id);
    if (!canManage(member.role) || req.user.id === series.assigneeId) throw forbidden("only a Dominant can do this");
    if (occ.status !== "missed") throw new HttpError(409, `occurrence is ${occ.status}`);
    const title = (await missConsequences(db, [occ.id])).get(occ.id);
    if (!title) throw new HttpError(409, "there's no consequence to drop");
    const updated = await db.transaction(async (tx) => {
      await withdrawMissConsequence(tx, occ);
      const [u] = await tx
        .update(occurrences)
        .set({ missConfirmedAt: occ.missConfirmedAt ?? deps.now() })
        .where(eq(occurrences.id, occ.id))
        .returning();
      return u!;
    });
    const push = {
      title: "Fealty",
      body: `${req.user.displayName} dropped a consequence. The task still counts as missed.`,
      data: { type: "consequence_dropped", occurrenceId: occ.id },
    };
    await sendWithWords(db, notifier, [series.assigneeId], push, { ...push, body: `${req.user.displayName} dropped “${title}” for “${series.title}”. It still counts as missed.` });
    return occurrenceDto(updated, series);
  });

  app.post<{ Params: { id: string } }>("/occurrences/:id/review", async (req) => {
    const body = reviewBody.parse(req.body);
    const { occ, series, member } = await loadOccurrence(db, req.params.id, req.user.id);
    if (!canManage(member.role) || req.user.id === series.assigneeId) throw forbidden("only a Dominant can review this");
    if (body.noteMd !== undefined) await db.update(occurrences).set({ noteMd: body.noteMd }).where(eq(occurrences.id, occ.id));
    const updated = await db.transaction(async (tx) => {
      const reviewed = await reviewOccurrence(tx, series, occ, req.user.id, body.approve);
      if (body.comment) {
        await addComment(tx, occ.id, req.user.id, body.comment);
        return { ...reviewed, commentCount: reviewed.commentCount + 1 };
      }
      return reviewed;
    });
    const push = {
      title: "Fealty",
      body: body.approve ? `${req.user.displayName} approved your task` : `${req.user.displayName} sent your task back`,
      data: { type: "occurrence_reviewed", occurrenceId: occ.id },
      update: {
        relationshipId: series.relationshipId,
        byId: req.user.id,
        body: `${req.user.displayName} ${body.approve ? `approved ${series.title}` : `sent ${series.title} back`}${body.comment ? `: “${body.comment}”` : ""}`,
        taskId: series.id,
      },
    };
    // The comment left with the review rides along for someone who lets partners' words onto their lock screen.
    await sendWithWords(db, notifier, [series.assigneeId], push, body.comment ? { ...push, body: `${push.body}: “${body.comment}”` } : null);
    return occurrenceDto(updated, series);
  });

  app.post<{ Params: { id: string } }>("/occurrences/:id/reschedule", async (req) => {
    const change = rescheduleInput.parse(req.body);
    const { occ, series, member, rel } = await loadOccurrence(db, req.params.id, req.user.id);
    const result = await db.transaction((tx) => requestReschedule(tx, rel, series, occ, { userId: req.user.id, role: member.role }, change, deps.now(), deps.materializeDays));
    const [current] = await db.select().from(taskSeries).where(eq(taskSeries.id, result.occurrence.seriesId));
    if (!result.applied) {
      await notifier.send(await managers(db, rel.id, req.user.id), {
        title: "Fealty",
        body: `${req.user.displayName} asked for more time`,
        data: { type: "reschedule_requested", requestId: result.request.id },
      });
    } else if (req.user.id !== series.assigneeId) {
      await notifier.send([series.assigneeId], {
        title: "Fealty",
        body: `${req.user.displayName} changed a deadline`,
        data: { type: "rescheduled", occurrenceId: result.occurrence.id },
        update: { relationshipId: rel.id, byId: req.user.id, body: `${req.user.displayName} changed the deadline for ${series.title}`, taskId: series.id },
      });
    } else if (result.request.usedAllowance) {
      await tellDelay(rel, req.user, result.request.reason);
    }
    return {
      applied: result.applied,
      request: rescheduleDto(result.request, current!.title),
      occurrence: occurrenceDto(result.occurrence, current!),
    };
  });

  // Undo straight after a one-tap move or ask, by the person who made it.
  app.post<{ Params: { id: string } }>("/reschedules/:id/undo", async (req) => {
    const [r] = await db.select().from(reschedules).where(eq(reschedules.id, req.params.id));
    if (!r) throw new HttpError(404, "not found");
    await requireMember(db, r.relationshipId, req.user.id);
    const occ = await db.transaction((tx) => undoReschedule(tx, req.params.id, req.user.id, deps.now()));
    const [series] = await db.select().from(taskSeries).where(eq(taskSeries.id, occ.seriesId));
    return occurrenceDto(occ, series!);
  });

  // Skipping one due date: it drops off Today and the calendar but stays in the task's history (a miss becomes excused).
  // A Dominant's skip applies at once; the assignee's goes to a Dominant, like asking for more time.
  app.post<{ Params: { id: string } }>("/occurrences/:id/skip", async (req) => {
    const { occ, series, member, rel } = await loadOccurrence(db, req.params.id, req.user.id);
    const result = await db.transaction((tx) =>
      requestPlanReschedule(tx, rel, [{ series, occ, action: "cancel" }], { userId: req.user.id, role: member.role }, undefined, deps.now(), deps.materializeDays),
    );
    if (result.asked) {
      await notifier.send(await managers(db, rel.id, req.user.id), {
        title: "Fealty",
        body: `${req.user.displayName} asked to skip “${series.title}”`,
        data: { type: "reschedule_requested", requestId: result.requests[0]!.id },
      });
    } else if (series.assigneeId !== req.user.id) {
      await notifier.send([series.assigneeId], {
        title: "Fealty",
        body: `${req.user.displayName} skipped “${series.title}” for you`,
        data: { type: "rescheduled", occurrenceId: occ.id },
        update: { relationshipId: rel.id, byId: req.user.id, body: `${req.user.displayName} skipped ${series.title} for you`, taskId: series.id },
      });
    }
    return {
      applied: result.asked === 0,
      request: rescheduleDto(result.requests[0]!, series.title),
      occurrence: occurrenceDto(result.occurrences[0]!, series),
    };
  });

  // Undoing a Dominant's skip or excuse, straight after it: the due date is open again, and if it's past due the
  // usual job marks it missed (with its penalty) as it would have.
  app.post<{ Params: { id: string } }>("/occurrences/:id/unskip", async (req) => {
    const { occ, series, member } = await loadOccurrence(db, req.params.id, req.user.id);
    if (!canManage(member.role)) throw forbidden("only a Dominant can undo a skip");
    if (occ.status !== "excused" && !(occ.status === "cancelled" && occ.calledOff)) throw new HttpError(409, `occurrence is ${occ.status}`);
    const [o] = await db
      .update(occurrences)
      .set({ status: "pending", calledOff: false, editedBy: req.user.id, editedAt: deps.now() })
      .where(eq(occurrences.id, occ.id))
      .returning();
    return occurrenceDto(o!, series);
  });

  // "More time for the whole day": one request covering several of the actor's occurrences.
  app.post<{ Params: { id: string } }>("/relationships/:id/reschedules/day", async (req) => {
    const body = rescheduleDayInput.parse(req.body);
    const m = await requireMember(db, req.params.id, req.user.id);
    const [rel] = await db.select().from(relationships).where(eq(relationships.id, req.params.id));
    const items = await db
      .select({ occ: occurrences, series: taskSeries })
      .from(occurrences)
      .innerJoin(taskSeries, eq(occurrences.seriesId, taskSeries.id))
      .where(and(inArray(occurrences.id, body.occurrenceIds), eq(taskSeries.relationshipId, req.params.id)));
    if (items.length !== new Set(body.occurrenceIds).size) throw notFound("some tasks were not found");
    const result = await db.transaction((tx) =>
      requestGroupReschedule(tx, rel!, items, { userId: req.user.id, role: m.role }, body.delayHours, body.reason, deps.now(), deps.materializeDays),
    );
    const titles = new Map(items.map((i) => [i.occ.id, i.series.title]));
    const series = new Map(items.map((i) => [i.series.id, i.series]));
    if (!result.applied) {
      await notifier.send(await managers(db, rel!.id, req.user.id), {
        title: "Fealty",
        body: `${req.user.displayName} asked for more time on ${items.length} tasks`,
        data: { type: "reschedule_requested", groupId: result.groupId },
      });
    } else if (result.requests[0]?.usedAllowance) {
      await tellDelay(rel!, req.user, body.reason ?? null);
    }
    return {
      applied: result.applied,
      groupId: result.groupId,
      requests: result.requests.map((r) => rescheduleDto(r, titles.get(r.occurrenceId)!)),
      occurrences: result.occurrences.map((o) => occurrenceDto(o, series.get(o.seriesId)!)),
    };
  });

  // Sorting out the tasks a plan runs into: each moved or called off.
  app.post<{ Params: { id: string } }>("/relationships/:id/reschedules/plan", async (req) => {
    const body = planRescheduleInput.parse(req.body);
    const m = await requireMember(db, req.params.id, req.user.id);
    const [rel] = await db.select().from(relationships).where(eq(relationships.id, req.params.id));
    const ids = body.items.map((i) => i.occurrenceId);
    if (new Set(ids).size !== ids.length) throw new HttpError(400, "each task once");
    const rows = await db
      .select({ occ: occurrences, series: taskSeries })
      .from(occurrences)
      .innerJoin(taskSeries, eq(occurrences.seriesId, taskSeries.id))
      .where(and(inArray(occurrences.id, ids), eq(taskSeries.relationshipId, req.params.id)));
    if (rows.length !== ids.length) throw notFound("some tasks were not found");
    const byId = new Map(rows.map((r) => [r.occ.id, r]));
    const items = body.items.map((i) => ({ ...byId.get(i.occurrenceId)!, action: i.action, dueAt: i.dueAt ? new Date(i.dueAt) : undefined }));
    const result = await db.transaction((tx) => requestPlanReschedule(tx, rel!, items, { userId: req.user.id, role: m.role }, body.reason, deps.now(), deps.materializeDays));
    const titles = new Map(rows.map((r) => [r.occ.id, r.series.title]));
    const series = new Map(rows.map((r) => [r.series.id, r.series]));
    if (result.requests.some((r) => r.usedAllowance)) await tellDelay(rel!, req.user, body.reason ?? null);
    if (result.asked) {
      await notifier.send(await managers(db, rel!.id, req.user.id), {
        title: "Fealty",
        body: `${req.user.displayName} asked about ${result.asked === 1 ? "a task that clashes" : `${result.asked} tasks that clash`} with a plan`,
        data: { type: "reschedule_requested", groupId: result.groupId },
      });
    }
    const changedFor = [...new Set(items.filter((it, i) => result.requests[i]!.status === "applied" && it.series.assigneeId !== req.user.id).map((it) => it.series.assigneeId))];
    if (changedFor.length)
      await notifier.send(changedFor, {
        title: "Fealty",
        body: `${req.user.displayName} moved some of your tasks around a plan`,
        data: { type: "rescheduled", relationshipId: rel!.id },
        update: { relationshipId: rel!.id, byId: req.user.id },
      });
    return {
      applied: result.asked === 0,
      groupId: result.groupId,
      requests: result.requests.map((r) => rescheduleDto(r, titles.get(r.occurrenceId)!)),
      occurrences: result.occurrences.map((o) => occurrenceDto(o, series.get(o.seriesId)!)),
    };
  });

  /** A sub's delay from the allowance applies without asking, but a Dominant still hears about it. */
  async function tellDelay(rel: typeof relationships.$inferSelect, user: { id: string; displayName: string }, reason: string | null) {
    const left = await delaysLeft(db, rel, user.id, deps.now());
    const body = `${user.displayName} used a delay (${left} of ${rel.weeklyDelayAllowance} left this week)`;
    const push = { title: "Fealty", body, data: { type: "delay_used", relationshipId: rel.id } };
    await sendWithWords(db, notifier, await managers(db, rel.id, user.id), push, reason ? { ...push, body: `${body}: “${reason}”` } : null);
  }

  // Delays subs took from the allowance in the last week that this Dominant hasn't closed yet, newest first.
  app.get<{ Params: { id: string } }>("/relationships/:id/delays", async (req) => {
    const m = await requireMember(db, req.params.id, req.user.id);
    if (!canManage(m.role)) return [];
    const [rel] = await db.select().from(relationships).where(eq(relationships.id, req.params.id));
    const rows = await db
      .select({ r: reschedules, title: taskSeries.title })
      .from(reschedules)
      .innerJoin(occurrences, eq(reschedules.occurrenceId, occurrences.id))
      .innerJoin(taskSeries, eq(occurrences.seriesId, taskSeries.id))
      .where(
        and(
          eq(reschedules.relationshipId, req.params.id),
          eq(reschedules.usedAllowance, true),
          isNull(reschedules.seenAt),
          sql`${reschedules.requestedBy} <> ${req.user.id}`,
          gte(reschedules.createdAt, new Date(deps.now().getTime() - 7 * 86_400_000)),
        ),
      )
      .orderBy(desc(reschedules.createdAt), asc(reschedules.toDueAt));
    const groups = new Map<string, typeof rows>();
    for (const row of rows) {
      const key = row.r.groupId ?? row.r.id;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    const left = new Map<string, number>();
    for (const userId of new Set(rows.map((r) => r.r.requestedBy))) left.set(userId, await delaysLeft(db, rel!, userId, deps.now()));
    return [...groups.values()].map((g) => ({
      id: g[0]!.r.id,
      requestedBy: g[0]!.r.requestedBy,
      items: g.map(({ r, title }) => ({ occurrenceId: r.occurrenceId, title, fromDueAt: r.fromDueAt.toISOString(), toDueAt: r.toDueAt.toISOString() })),
      reason: g[0]!.r.reason,
      createdAt: g[0]!.r.createdAt.toISOString(),
      left: left.get(g[0]!.r.requestedBy) ?? 0,
      allowance: rel!.weeklyDelayAllowance,
    }));
  });

  // A Dominant closes a delay card; the rest of its group goes with it.
  app.post<{ Params: { id: string } }>("/reschedules/:id/seen", async (req) => {
    const [r] = await db.select().from(reschedules).where(eq(reschedules.id, req.params.id));
    if (!r) throw notFound();
    await requireManager(db, r.relationshipId, req.user.id);
    await db
      .update(reschedules)
      .set({ seenAt: deps.now() })
      .where(and(r.groupId ? eq(reschedules.groupId, r.groupId) : eq(reschedules.id, r.id), isNull(reschedules.seenAt)));
    return { ok: true };
  });

  app.get<{ Params: { id: string }; Querystring: { status?: string } }>("/relationships/:id/reschedules", async (req) => {
    await requireMember(db, req.params.id, req.user.id);
    const status = z.enum(["requested", "approved", "declined", "applied"]).optional().parse(req.query.status);
    const rows = await db
      .select({ r: reschedules, title: taskSeries.title })
      .from(reschedules)
      .innerJoin(occurrences, eq(reschedules.occurrenceId, occurrences.id))
      .innerJoin(taskSeries, eq(occurrences.seriesId, taskSeries.id))
      .where(and(eq(reschedules.relationshipId, req.params.id), status ? eq(reschedules.status, status) : undefined))
      .orderBy(asc(reschedules.createdAt), asc(occurrences.dueAt));
    return rows.map(({ r, title }) => rescheduleDto(r, title));
  });

  app.post<{ Params: { id: string } }>("/reschedules/:id/decide", async (req) => {
    const { approve, dueAt, item } = decideRescheduleInput.parse(req.body);
    const [request] = await db.select().from(reschedules).where(eq(reschedules.id, req.params.id));
    if (!request) throw notFound();
    const m = await requireMember(db, request.relationshipId, req.user.id);
    if (!canManage(m.role) || request.requestedBy === req.user.id) throw forbidden("only a Dominant can decide this");
    const results = await db.transaction((tx) =>
      decideReschedule(tx, request, req.user.id, approve, deps.now(), deps.materializeDays, { dueAt: dueAt ? new Date(dueAt) : undefined, item }),
    );
    const n = results.length;
    const what = request.kind === "cancel" && n === 1 ? "skipping your task" : `your extension${n > 1 ? ` for ${n} tasks` : ""}`;
    const push = {
      title: "Fealty",
      body: dueAt && approve ? `${req.user.displayName} rescheduled your task instead` : `${req.user.displayName} ${approve ? "OK'd" : "said no to"} ${what}`,
      data: { type: "reschedule_decided", requestId: request.id },
      update: { relationshipId: request.relationshipId, byId: req.user.id, body: decidedLine(req.user.displayName, request.kind, approve, !!dueAt, results.map((r) => r.series.title)), taskId: n === 1 ? results[0]!.series.id : null },
    };
    await sendWithWords(db, notifier, [request.requestedBy], push, dueAt && approve ? { ...push, body: `${req.user.displayName} rescheduled ${results[0]!.series.title} instead` } : null);
    const dtos = results.map((x) => ({ request: rescheduleDto(x.request, x.series.title), occurrence: occurrenceDto(x.occurrence, x.series) }));
    // `request`/`occurrence` describe the one that was tapped; `requests`/`occurrences` cover its whole group.
    const tapped = dtos.find((d) => d.request.id === request.id) ?? dtos[0]!;
    return { ...tapped, requests: dtos.map((d) => d.request), occurrences: dtos.map((d) => d.occurrence) };
  });
};

/** The in-app line for a Dominant's answer to a request for more time or a skip, naming the tasks. */
export function decidedLine(by: string, kind: "move" | "cancel", approve: boolean, movedInstead: boolean, titles: string[]) {
  const what = titles.length === 1 ? titles[0]! : `${titles.length} tasks`;
  if (approve && movedInstead) return `${by} rescheduled ${what} instead`;
  if (kind === "cancel") return `${by} ${approve ? "let you skip" : "said no to skipping"} ${what}`;
  return `${by} ${approve ? "gave you more time for" : "said no to more time for"} ${what}`;
}
