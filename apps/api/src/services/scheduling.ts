import { lockTimeForMiss, withdrawLockTime } from "./chastity.js";
import { and, count, eq, gte, inArray, isNotNull, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  type PlainDate,
  addDays,
  delayDue,
  dueInstant,
  isEndOfLocalDay,
  localDate,
  localTime,
  nextAfterCompletion,
  occurrencesBetween,
  opensOn,
  splitSeries,
} from "@obey/recurrence";
import type { Tx } from "../db/index.js";
import { consequences, memberships, notes, occurrences, pointsLedger, relationships, reschedules, rewards, safeCalls, taskSeries } from "../db/schema.js";
import { HttpError, forbidden } from "../errors.js";
import { type Role, canManage } from "./access.js";
import { planSkippedAt } from "./plans.js";
import { tasksPausedAt } from "./roleSwaps.js";
import { pausedBetween } from "./pauses.js";

export type Series = typeof taskSeries.$inferSelect;
export type Occurrence = typeof occurrences.$inferSelect;
export type Relationship = typeof relationships.$inferSelect;
export type Consequence = typeof consequences.$inferSelect;

const maxDate = (a: PlainDate, b: PlainDate) => (a > b ? a : b);

/**
 * Creates the series' occurrences from today (in its zone) through `through`. Idempotent: the
 * (series, original_date) key means re-running never duplicates or resurrects a moved occurrence.
 */
export async function materializeSeries(db: Tx, series: Series, through: PlainDate, now: Date): Promise<void> {
  if (!series.active || series.draft || series.suggested || series.pausedAt) return;
  const { schedule } = series;
  let dates: PlainDate[];
  if (!schedule.rule) {
    dates = [schedule.start];
  } else if (schedule.anchor === "completion") {
    // One pending occurrence at a time; the rest come from completions and misses.
    const [{ n }] = (await db.select({ n: count() }).from(occurrences).where(eq(occurrences.seriesId, series.id))) as [{ n: number }];
    dates = n === 0 ? [schedule.start] : [];
  } else {
    const today = localDate(now, series.timezone);
    dates = occurrencesBetween(schedule, maxDate(schedule.start, today), through);
  }
  if (dates.length === 0) return;
  await db
    .insert(occurrences)
    .values(
      dates.map((date) => {
        const due = dueInstant(date, series.dueTime, series.timezone);
        return { seriesId: series.id, originalDate: date, dueAt: due, originalDueAt: due };
      }),
    )
    .onConflictDoNothing();
}

/**
 * Makes a resumed task's due dates again. One that repeats from its last completion gets its next one today (or
 * tomorrow, once today's time has passed), since its pending one went when it was paused.
 */
export async function resumeSeries(db: Tx, series: Series, through: PlainDate, now: Date): Promise<void> {
  if (series.schedule.rule && series.schedule.anchor === "completion") {
    const [open] = await db
      .select({ id: occurrences.id })
      .from(occurrences)
      .where(and(eq(occurrences.seriesId, series.id), eq(occurrences.status, "pending")))
      .limit(1);
    if (open) return;
    const today = localDate(now, series.timezone);
    for (const date of [today, addDays(today, 1), addDays(today, 2)]) {
      const due = dueInstant(date, series.dueTime, series.timezone);
      if (due <= now) continue;
      const made = await db.insert(occurrences).values({ seriesId: series.id, originalDate: date, dueAt: due, originalDueAt: due }).onConflictDoNothing().returning({ id: occurrences.id });
      if (made.length) return;
    }
    return;
  }
  await materializeSeries(db, series, through, now);
}

export async function materializeRelationship(db: Tx, relationshipId: string, through: PlainDate, now: Date) {
  const rows = await db
    .select()
    .from(taskSeries)
    .where(and(eq(taskSeries.relationshipId, relationshipId), eq(taskSeries.active, true)));
  for (const s of rows) await materializeSeries(db, s, through, now);
}

export async function materializeAll(db: Tx, days: number, now: Date) {
  const rows = await db.select().from(taskSeries).where(eq(taskSeries.active, true));
  for (const s of rows) await materializeSeries(db, s, addDays(localDate(now, s.timezone), days), now);
}

/** For completion-anchored series: queue the next occurrence counted from `basis`. */
async function advanceCompletionSeries(db: Tx, series: Series, basis: PlainDate) {
  if (series.schedule.anchor !== "completion" || !series.active) return;
  const [{ n }] = (await db.select({ n: count() }).from(occurrences).where(eq(occurrences.seriesId, series.id))) as [{ n: number }];
  const next = nextAfterCompletion(series.schedule, basis, n);
  if (!next) return;
  const due = dueInstant(next, series.dueTime, series.timezone);
  await db.insert(occurrences).values({ seriesId: series.id, originalDate: next, dueAt: due, originalDueAt: due }).onConflictDoNothing();
}

/** Whether the dynamic keeps points. When it doesn't, completions and misses book nothing. */
export async function pointsEnabled(db: Tx, relationshipId: string): Promise<boolean> {
  const [rel] = await db.select({ features: relationships.features }).from(relationships).where(eq(relationships.id, relationshipId));
  return rel?.features.points !== false;
}

/**
 * A "let off" reward spent on a consequence that then got done before a Dominant marked it redeemed bought nothing, so
 * the spend is dropped and the points come back. One that also takes lock time off stays, since that part still counts.
 */
async function refundLetOff(db: Tx, occ: Occurrence) {
  const spent = await db
    .select({ id: pointsLedger.id, lockMinutes: rewards.lockMinutes })
    .from(pointsLedger)
    .leftJoin(rewards, eq(pointsLedger.rewardId, rewards.id))
    .where(and(eq(pointsLedger.occurrenceId, occ.id), eq(pointsLedger.kind, "redemption"), isNull(pointsLedger.redeemedAt)));
  const ids = spent.filter((s) => !s.lockMinutes).map((s) => s.id);
  if (ids.length) await db.delete(pointsLedger).where(inArray(pointsLedger.id, ids));
}

export async function finalizeCompletion(db: Tx, series: Series, occ: Occurrence, completedAt: Date, reviewerId: string | null, points = countedPoints(series, occ.count)) {
  const [updated] = await db
    .update(occurrences)
    .set({ status: "completed", completedAt, reviewedBy: reviewerId, reviewedAt: reviewerId ? new Date() : null })
    .where(eq(occurrences.id, occ.id))
    .returning();
  await refundLetOff(db, occ);
  if (points !== 0 && (await pointsEnabled(db, series.relationshipId))) {
    await db
      .insert(pointsLedger)
      .values({
        relationshipId: series.relationshipId,
        userId: series.assigneeId,
        delta: points,
        kind: "completion",
        note: series.title,
        occurrenceId: occ.id,
        createdBy: reviewerId,
      })
      .onConflictDoNothing();
  }
  await advanceCompletionSeries(db, series, localDate(completedAt, series.timezone));
  return updated!;
}

/** The assignee (or a Dominant on their behalf) marks an occurrence done. */
export async function completeOccurrence(
  db: Tx,
  series: Series,
  occ: Occurrence,
  actor: { userId: string; role: Role },
  noteMd: string | undefined,
  now: Date,
  mood?: number,
  journal?: { title: string; bodyMd: string },
  doneAt?: Date,
): Promise<Occurrence> {
  const isAssignee = actor.userId === series.assigneeId;
  if (!isAssignee && !canManage(actor.role)) throw forbidden("only the assignee can complete this");
  // A completion queued offline counts from when it was done, as long as it reaches us within a day.
  const at = doneAt && doneAt < now ? doneAt : now;
  if (doneAt && now.getTime() - doneAt.getTime() > OFFLINE_HOURS * 3_600_000) throw new HttpError(409, "this was marked done too long ago to sync; ask for it to be corrected");
  const offline = now.getTime() - at.getTime() > 2 * 60_000;
  // It may have been marked missed while the phone was offline; done in time, the miss is taken back.
  if (offline && occ.status === "missed" && !occ.missConfirmedAt && at.getTime() < occ.dueAt.getTime() + series.graceMinutes * 60_000) occ = await takeBackMiss(db, series, occ);
  if (occ.status !== "pending") throw new HttpError(409, `occurrence is ${occ.status}`);
  // A count task is marked by counting; one that asks for approval, proof, a mood or an entry is sent once its count is met.
  if (isCountTask(series) && !(sentWhenMet(series) && series.countMin !== null && countState(series, occ.count) === "ok"))
    throw new HttpError(409, sentWhenMet(series) ? "reach the count first" : "this one is counted; mark each one instead");
  if (series.placeId && isAssignee && !canManage(actor.role)) throw new HttpError(409, "this one is done by getting there");
  // The assignee can't work ahead into the next occurrence's turn (tomorrow's daily check-in today); a Dominant can.
  const opens = opensOn(series.schedule, occ.originalDate);
  if (isAssignee && !canManage(actor.role) && opens && localDate(at, series.timezone) < opens) throw new HttpError(409, `this one opens on ${opens}`);
  if (isAssignee && !canManage(actor.role)) assertWindowOpen(series, occ, at);
  if (isAssignee && !canManage(actor.role) && series.steps.some((s) => !occ.stepsDone.includes(s.id))) throw new HttpError(409, "finish every step first");
  // "Proof required" means a photo or a note; a Dominant marking it done needs neither.
  if (series.proofRequired && isAssignee && !canManage(actor.role) && occ.photoCount === 0 && !(noteMd ?? occ.noteMd ?? "").trim() && !journal)
    throw new HttpError(409, "add a photo or a note as proof");
  // A check-in needs the assignee's mood; only they can give it.
  if (series.askMood && isAssignee && !canManage(actor.role) && mood === undefined) throw new HttpError(409, "pick how you feel");
  // A journal task is done by writing the entry; it goes to the journal, shared, and stays linked here.
  if (series.asksJournal && isAssignee && !canManage(actor.role) && !journal) throw new HttpError(409, "write your journal entry first");
  let journalNoteId: string | undefined;
  if (journal && isAssignee && series.asksJournal) {
    const [entry] = await db
      .insert(notes)
      .values({
        relationshipId: series.relationshipId,
        authorId: actor.userId,
        kind: "journal",
        title: journal.title.trim() || series.title,
        bodyMd: journal.bodyMd,
        visibility: "shared",
        mood: mood ?? null,
      })
      .returning({ id: notes.id });
    journalNoteId = entry!.id;
  }
  if (noteMd !== undefined || (mood !== undefined && isAssignee) || journalNoteId || offline)
    await db
      .update(occurrences)
      .set({
        ...(noteMd !== undefined ? { noteMd } : {}),
        ...(mood !== undefined && isAssignee ? { mood } : {}),
        ...(journalNoteId ? { journalNoteId } : {}),
        ...(offline ? { syncedAt: now } : {}),
      })
      .where(eq(occurrences.id, occ.id));
  if (series.approvalRequired && isAssignee && !canManage(actor.role)) {
    const [submitted] = await db.update(occurrences).set({ status: "submitted", completedAt: at }).where(eq(occurrences.id, occ.id)).returning();
    return submitted!;
  }
  return finalizeCompletion(db, series, occ, at, isAssignee ? null : actor.userId);
}

/** How long a completion made offline can wait to reach the server. */
export const OFFLINE_HOURS = 24;

/** Undoes an automatic miss (its penalty, consequence and the next turn it made) so the occurrence can be completed. */
async function takeBackMiss(db: Tx, series: Series, occ: Occurrence): Promise<Occurrence> {
  await withdrawMissConsequence(db, occ);
  await db.delete(pointsLedger).where(and(eq(pointsLedger.occurrenceId, occ.id), eq(pointsLedger.kind, "miss")));
  if (series.schedule.anchor === "completion")
    await db.delete(occurrences).where(and(eq(occurrences.seriesId, series.id), eq(occurrences.status, "pending"), sql`${occurrences.originalDate} > ${occ.originalDate}`));
  const [reopened] = await db.update(occurrences).set({ status: "pending" }).where(eq(occurrences.id, occ.id)).returning();
  return reopened!;
}

/** A count task is marked once each time it's done, instead of once. */
export const isCountTask = (s: Pick<Series, "countMin" | "countMax">) => s.countMin !== null || s.countMax !== null;

/** A count task that asks for approval, proof, a mood or an entry: the assignee sends it once, when the count is met. */
export const sentWhenMet = (s: Pick<Series, "countMin" | "countMax" | "approvalRequired" | "proofRequired" | "askMood" | "asksJournal">) =>
  isCountTask(s) && (s.approvalRequired || s.proofRequired || s.askMood || s.asksJournal);

/** Where a count stands against the task's bounds. */
export function countState(s: Pick<Series, "countMin" | "countMax">, n: number): "short" | "ok" | "over" {
  if (s.countMax !== null && n > s.countMax) return "over";
  if (s.countMin !== null && n < s.countMin) return "short";
  return "ok";
}

/** Points for a count task done with n: the task's points, or that many for each one up to the maximum. */
export const countedPoints = (s: Series, n: number) => (isCountTask(s) && s.countPer === "count" ? s.points * Math.min(n, s.countMax ?? n) : s.points);

/** The penalty for a miss: the task's, or that much for each one short of the minimum or over the maximum. */
export function countedPenalty(s: Series, n: number) {
  if (!isCountTask(s) || s.countPer === "task") return s.missPenalty;
  const off = s.countMax !== null && n > s.countMax ? n - s.countMax : Math.max(0, (s.countMin ?? 0) - n);
  return s.missPenalty * Math.max(1, off);
}

/**
 * Changes a count task's count, by a tap (by: 1) or a correction (to: n), and settles it: within bounds with a minimum
 * reached it's done (points follow the count); over the maximum it's missed at once, with its penalty and consequence;
 * a correction back takes either of those back. "No more than" with no minimum stays open until the deadline.
 */
export async function countOccurrence(
  db: Tx,
  series: Series,
  occ: Occurrence,
  actor: { userId: string; role: Role },
  change: { by: number } | { to: number },
  now: Date,
): Promise<Occurrence> {
  if (!isCountTask(series)) throw new HttpError(409, "this task isn't counted");
  const isAssignee = actor.userId === series.assigneeId;
  const manager = canManage(actor.role);
  if (!isAssignee && !manager) throw forbidden("only the assignee can count this");
  const settledAt = occ.dueAt.getTime() + series.graceMinutes * 60_000;
  const late = now.getTime() >= settledAt;
  const open = occ.status === "pending" || occ.status === "completed" || (occ.status === "missed" && !occ.missConfirmedAt);
  if (!open) throw new HttpError(409, `occurrence is ${occ.status}`);
  if (!manager) {
    if (late) throw new HttpError(409, "the deadline has passed");
    const opens = opensOn(series.schedule, occ.originalDate);
    if (opens && localDate(now, series.timezone) < opens) throw new HttpError(409, `this one opens on ${opens}`);
    assertWindowOpen(series, occ, now);
  }
  const n = Math.max(0, Math.min(10_000, "to" in change ? change.to : occ.count + change.by));
  [occ] = (await db.update(occurrences).set({ count: n }).where(eq(occurrences.id, occ.id)).returning()) as [Occurrence];
  const state = countState(series, n);
  const pointsOn = await pointsEnabled(db, series.relationshipId);

  if (state === "over") {
    if (occ.status === "missed") {
      if (pointsOn)
        await db
          .update(pointsLedger)
          .set({ delta: -countedPenalty(series, n) })
          .where(and(eq(pointsLedger.occurrenceId, occ.id), eq(pointsLedger.kind, "miss")));
      return occ;
    }
    if (occ.status === "completed") await db.delete(pointsLedger).where(and(eq(pointsLedger.occurrenceId, occ.id), eq(pointsLedger.kind, "completion")));
    const [missed] = await db.update(occurrences).set({ status: "missed", completedAt: null, missConfirmedAt: null }).where(eq(occurrences.id, occ.id)).returning();
    const penalty = countedPenalty(series, n);
    if (penalty > 0 && pointsOn)
      await db
        .insert(pointsLedger)
        .values({ relationshipId: series.relationshipId, userId: series.assigneeId, delta: -penalty, kind: "miss", note: series.title, occurrenceId: occ.id })
        .onConflictDoNothing();
    if (occ.status === "pending") await advanceCompletionSeries(db, series, localDate(now, series.timezone));
    // Going over again after a correction brings back the consequence that correction withdrew.
    if (!(await issueMissConsequence(db, series, missed!, now))) {
      const back = await db
        .update(taskSeries)
        .set({ active: true, updatedAt: now })
        .where(and(eq(taskSeries.causedByOccurrenceId, occ.id), eq(taskSeries.active, false)))
        .returning({ id: taskSeries.id });
      if (back.length)
        await db
          .update(occurrences)
          .set({ status: "pending" })
          .where(and(eq(occurrences.seriesId, back[0]!.id), eq(occurrences.status, "cancelled")));
    }
    return missed!;
  }

  // Back within bounds or short of them: an over-the-limit miss is taken back first.
  if (occ.status === "missed") occ = await takeBackMiss(db, series, occ);
  const done = state === "ok" && (series.countMin !== null || late);
  // The assignee sends one that asks for more (see completeOccurrence) instead of the count finishing it.
  if (done && sentWhenMet(series) && !manager && occ.status === "pending") return occ;
  if (done) {
    if (occ.status === "completed") {
      if (pointsOn)
        await db
          .update(pointsLedger)
          .set({ delta: countedPoints(series, n) })
          .where(and(eq(pointsLedger.occurrenceId, occ.id), eq(pointsLedger.kind, "completion")));
      return occ;
    }
    return finalizeCompletion(db, series, occ, late ? occ.dueAt : now, isAssignee ? null : actor.userId, countedPoints(series, n));
  }
  if (occ.status === "completed") {
    await db.delete(pointsLedger).where(and(eq(pointsLedger.occurrenceId, occ.id), eq(pointsLedger.kind, "completion")));
    if (series.schedule.anchor === "completion")
      await db.delete(occurrences).where(and(eq(occurrences.seriesId, series.id), eq(occurrences.status, "pending"), sql`${occurrences.originalDate} > ${occ.originalDate}`));
    [occ] = (await db.update(occurrences).set({ status: "pending", completedAt: null, reviewedBy: null, reviewedAt: null }).where(eq(occurrences.id, occ.id)).returning()) as [
      Occurrence,
    ];
  }
  return occ;
}

/** A task with a window can't be started before the last windowMinutes before it's due. */
export function assertWindowOpen(series: Series, occ: Occurrence, now: Date) {
  if (!series.windowMinutes) return;
  const opensAt = occ.dueAt.getTime() - series.windowMinutes * 60_000;
  if (now.getTime() < opensAt) throw new HttpError(409, `this one opens at ${new Date(opensAt).toISOString()}`);
}

/** Ticks a ritual step on or off. Only the assignee does this, while the occurrence is still to do. */
export async function tickStep(db: Tx, series: Series, occ: Occurrence, actorId: string, stepId: string, done: boolean, now: Date): Promise<Occurrence> {
  if (actorId !== series.assigneeId) throw forbidden("only the assignee can do the steps");
  if (occ.status !== "pending") throw new HttpError(409, `occurrence is ${occ.status}`);
  if (!series.steps.some((s) => s.id === stepId)) throw new HttpError(400, "no such step");
  const opens = opensOn(series.schedule, occ.originalDate);
  if (opens && localDate(now, series.timezone) < opens) throw new HttpError(409, `this one opens on ${opens}`);
  assertWindowOpen(series, occ, now);
  const ids = new Set(occ.stepsDone);
  if (done) ids.add(stepId);
  else ids.delete(stepId);
  const [updated] = await db
    .update(occurrences)
    .set({ stepsDone: [...ids] })
    .where(eq(occurrences.id, occ.id))
    .returning();
  return updated!;
}

/** How long the assignee has to take back a completion (the Undo after a tap or swipe), even once it's past due. */
export const UNDO_MINUTES = 10;

/**
 * Until when the assignee can take back their own Done: until it's due (with its grace), or for a few minutes after
 * tapping it if that's later. Never once a Dominant has approved it or done it for them; null when it isn't done.
 */
export function undoUntil(series: Series, occ: Occurrence): Date | null {
  if ((occ.status !== "completed" && occ.status !== "submitted") || occ.reviewedBy || !occ.completedAt) return null;
  return new Date(Math.max(occ.dueAt.getTime() + series.graceMinutes * 60_000, occ.completedAt.getTime() + UNDO_MINUTES * 60_000));
}

/**
 * Takes back a completion: the occurrence is pending again and its points and any next occurrence go. The assignee can
 * until undoUntil; a Dominant can any time, to set it back to not done.
 */
export async function undoCompletion(db: Tx, series: Series, occ: Occurrence, actor: { userId: string; role: Role }, now: Date): Promise<Occurrence> {
  if (occ.status !== "completed" && occ.status !== "submitted") throw new HttpError(409, `occurrence is ${occ.status}`);
  if (!canManage(actor.role)) {
    if (actor.userId !== series.assigneeId) throw forbidden("only the assignee can undo this");
    const until = undoUntil(series, occ);
    if (!until || now.getTime() > until.getTime()) throw new HttpError(409, "too late to undo");
  }
  const [reopened] = await db
    .update(occurrences)
    .set({
      status: "pending",
      completedAt: null,
      reviewedBy: null,
      reviewedAt: null,
      journalNoteId: null,
      // Open again, it starts afresh: a later Done isn't shown as someone's edit.
      editedBy: null,
      editedAt: null,
      // A Dominant setting someone's task back to not done: an arrival that finished it doesn't count either.
      ...(canManage(actor.role) && actor.userId !== series.assigneeId ? { arrivedAt: null, leftAt: null } : {}),
    })
    .where(eq(occurrences.id, occ.id))
    .returning();
  // The entry written to complete it goes with the undo, so doing it again doesn't leave two.
  if (occ.journalNoteId) await db.delete(notes).where(eq(notes.id, occ.journalNoteId));
  await db.delete(pointsLedger).where(and(eq(pointsLedger.occurrenceId, occ.id), eq(pointsLedger.kind, "completion")));
  // A completion-anchored task made its next occurrence on completion; it goes with the undo.
  if (series.schedule.anchor === "completion")
    await db.delete(occurrences).where(and(eq(occurrences.seriesId, series.id), eq(occurrences.status, "pending"), sql`${occurrences.originalDate} > ${occ.originalDate}`));
  return reopened!;
}

export async function reviewOccurrence(db: Tx, series: Series, occ: Occurrence, reviewerId: string, approve: boolean) {
  if (occ.status !== "submitted") throw new HttpError(409, `occurrence is ${occ.status}`);
  if (approve) return finalizeCompletion(db, series, occ, occ.completedAt ?? new Date(), reviewerId);
  const [reopened] = await db
    .update(occurrences)
    .set({ status: "pending", completedAt: null, reviewedBy: reviewerId, reviewedAt: new Date() })
    .where(eq(occurrences.id, occ.id))
    .returning();
  return reopened!;
}

/**
 * A Dominant's correction from a task's history. Points are rebooked to match the new status and count:
 * completed earns the task's points, missed costs its penalty, excused is neutral. "pending" sets a Done back to
 * not done, as an undo does. A ritual's ticked steps and a count task's count can be put right too.
 */
export async function editOccurrence(
  db: Tx,
  series: Series,
  occ: Occurrence,
  editorId: string,
  change: { status?: "completed" | "missed" | "excused" | "pending"; completedAt?: Date; noteMd?: string | null; stepsDone?: string[]; count?: number },
  now: Date,
): Promise<Occurrence> {
  // A skipped due date can be put right too (done anyway, or missed after all); one cancelled with its task can't.
  if (occ.status === "pending" || (occ.status === "cancelled" && !occ.calledOff)) throw new HttpError(409, `occurrence is ${occ.status}`);
  if (occ.status === "cancelled" && !change.status) throw new HttpError(409, "say what it should be instead");
  if (change.stepsDone?.some((id) => !series.steps.some((st) => st.id === id))) throw new HttpError(400, "no such step");
  if (change.count !== undefined && !isCountTask(series)) throw new HttpError(409, "this task isn't counted");
  const fixes = {
    ...(change.stepsDone !== undefined ? { stepsDone: [...new Set(change.stepsDone)] } : {}),
    ...(change.count !== undefined ? { count: change.count } : {}),
    ...(change.noteMd !== undefined ? { noteMd: change.noteMd } : {}),
  };
  if (change.status === "pending") {
    if (occ.status !== "completed" && occ.status !== "submitted") throw new HttpError(409, `occurrence is ${occ.status}`);
    if (Object.keys(fixes).length) [occ] = (await db.update(occurrences).set(fixes).where(eq(occurrences.id, occ.id)).returning()) as [Occurrence];
    return undoCompletion(db, series, occ, { userId: editorId, role: "dominant" }, now);
  }
  const status = change.status ?? occ.status;
  const n = change.count ?? occ.count;
  const completedAt = status === "completed" ? (change.completedAt ?? occ.completedAt ?? occ.dueAt) : status === "submitted" ? occ.completedAt : null;
  const [updated] = await db
    .update(occurrences)
    .set({
      status,
      completedAt,
      calledOff: false,
      ...fixes,
      // A curfew night marked kept means home by then and in all night: the time given is when they got home.
      ...(series.curfewUntil && status === "completed" ? { arrivedAt: completedAt, leftAt: null } : {}),
      // A Dominant setting it to missed has decided it: it stays missed and stops asking for a decision.
      missConfirmedAt: status === "missed" ? (change.status === "missed" ? now : occ.missConfirmedAt) : null,
      editedBy: editorId,
      editedAt: now,
    })
    .where(eq(occurrences.id, occ.id))
    .returning();
  if (status !== occ.status || n !== occ.count) {
    if (status !== occ.status) {
      if (status === "missed") await issueMissConsequence(db, series, updated!, now);
      if (occ.status === "missed") await withdrawMissConsequence(db, occ, now);
      if (status === "completed") await refundLetOff(db, occ);
    }
    await db.delete(pointsLedger).where(and(eq(pointsLedger.occurrenceId, occ.id), inArray(pointsLedger.kind, ["completion", "miss"])));
    const earned = status === "completed" ? countedPoints(series, n) : status === "missed" ? -countedPenalty(series, n) : 0;
    const delta = (await pointsEnabled(db, series.relationshipId)) ? earned : 0;
    if (delta !== 0) {
      await db.insert(pointsLedger).values({
        relationshipId: series.relationshipId,
        userId: series.assigneeId,
        delta,
        kind: status === "completed" ? "completion" : "miss",
        note: series.title,
        occurrenceId: occ.id,
        createdBy: editorId,
      });
    }
  }
  return updated!;
}

/**
 * Hands out a consequence as a one-off task, so it's done, missed and reviewed like any other.
 * With `causedBy` it's the automatic one for that missed occurrence, issued at most once (returns null on a repeat).
 */
export async function issueConsequence(
  db: Tx,
  c: Consequence,
  o: { assigneeId: string; date: PlainDate; dueTime: string | null; timezone: string; reason: string; approvalRequired: boolean; createdBy: string; causedBy?: string },
  now: Date,
): Promise<Series | null> {
  const bodyMd = [o.reason && `**Why:** ${o.reason}`, c.bodyMd].filter(Boolean).join("\n\n");
  const [s] = await db
    .insert(taskSeries)
    .values({
      relationshipId: c.relationshipId,
      assigneeId: o.assigneeId,
      title: c.title,
      bodyMd,
      assignedConsequenceId: c.id,
      causedByOccurrenceId: o.causedBy ?? null,
      approvalRequired: o.approvalRequired,
      schedule: { start: o.date },
      dueTime: o.dueTime,
      timezone: o.timezone,
      createdBy: o.createdBy,
    })
    .onConflictDoNothing()
    .returning();
  if (!s) return null;
  await materializeSeries(db, s, o.date, now);
  return s;
}

/** The consequence a task carries, handed out for one of its misses, due when the task says. Null if none applies. */
async function issueMissConsequence(db: Tx, series: Series, occ: Occurrence, now: Date): Promise<Series | null> {
  if (!series.consequenceId) return null;
  const [rel] = await db.select({ features: relationships.features }).from(relationships).where(eq(relationships.id, series.relationshipId));
  if (rel?.features.consequences === false) return null;
  const [c] = await db.select().from(consequences).where(eq(consequences.id, series.consequenceId));
  if (!c) return null;
  const day = occ.dueAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: series.timezone });
  // Lock time isn't something to do: it adds to their chastity lock, if one is running, and never becomes a task.
  if (c.lockMinutes) {
    await lockTimeForMiss(db, { ...c, lockMinutes: c.lockMinutes }, series.assigneeId, occ.id, `Missed “${series.title}”`, now);
    return null;
  }
  const date = addDays(localDate(now, series.timezone), series.consequenceDueDays);
  // A time that has already passed today would make it overdue on arrival; give it the rest of the day instead.
  const dueTime = series.consequenceDueTime && dueInstant(date, series.consequenceDueTime, series.timezone) > now ? series.consequenceDueTime : null;
  return issueConsequence(
    db,
    c,
    {
      assigneeId: series.assigneeId,
      date,
      dueTime,
      timezone: series.timezone,
      reason: `Missed “${series.title}” on ${day}`,
      approvalRequired: series.approvalRequired,
      createdBy: series.createdBy,
      causedBy: occ.id,
    },
    now,
  );
}

/** Takes back the automatic consequence for an occurrence that's no longer missed, if it hasn't been dealt with yet. */
export async function withdrawMissConsequence(db: Tx, occ: Occurrence, now = new Date()) {
  await withdrawLockTime(db, occ.id, now);
  const issued = await db
    .update(taskSeries)
    .set({ active: false, updatedAt: now })
    .where(and(eq(taskSeries.causedByOccurrenceId, occ.id), eq(taskSeries.active, true)))
    .returning({ id: taskSeries.id });
  if (issued.length)
    await db
      .update(occurrences)
      .set({ status: "cancelled" })
      .where(
        and(
          inArray(
            occurrences.seriesId,
            issued.map((s) => s.id),
          ),
          eq(occurrences.status, "pending"),
        ),
      );
}

/** Marks pending occurrences past due + grace as missed, applies penalties and hands out any consequence. Returns what changed. */
export async function markMissed(db: Tx, now: Date) {
  const overdue = await db
    .select({ occ: occurrences, series: taskSeries })
    .from(occurrences)
    .innerJoin(taskSeries, eq(occurrences.seriesId, taskSeries.id))
    .where(and(eq(occurrences.status, "pending"), sql`${occurrences.dueAt} + make_interval(mins => ${taskSeries.graceMinutes}) <= ${now.toISOString()}::timestamptz`));
  const missed: { occ: Occurrence; series: Series; consequence: Series | null }[] = [];
  for (const { occ, series } of overdue) {
    // A red safe call that was on when it came due (or is on now) excuses it: no penalty, no consequence.
    const [red] = await db
      .select({ id: safeCalls.id })
      .from(safeCalls)
      .where(
        and(
          eq(safeCalls.relationshipId, series.relationshipId),
          eq(safeCalls.level, "red"),
          lte(safeCalls.createdAt, now),
          or(isNull(safeCalls.clearedAt), gte(safeCalls.clearedAt, occ.dueAt)),
        ),
      )
      .limit(1);
    // Someone who got there in time and is still staying isn't late; finishStays completes it when the stay is up.
    if (series.placeId && (series.stayMinutes || series.curfewUntil) && occ.arrivedAt && !occ.leftAt) continue;
    // A location task that came due while its assignee had location paused is excused, like under a red safe call.
    // Not a curfew: with location paused, the sub says "I'm home" instead.
    const excused = !!red || (series.placeId !== null && !series.curfewUntil && (await locationPausedAt(db, series.relationshipId, series.assigneeId, occ.dueAt)));
    // Tasks let off in advance are skipped, as if skipped by hand: everything, curfews too, while the whole dynamic was
    // paused, any task of someone whose tasks a role swap skips, and a plan's (not a curfew night, which a plan settles
    // through its own ask).
    const skipped =
      !excused &&
      ((await pausedBetween(db, series.relationshipId, occ.dueAt, now)) ||
        (await tasksPausedAt(db, series.relationshipId, series.assigneeId, occ.dueAt)) ||
        (!series.curfewUntil && (await planSkippedAt(db, series.relationshipId, series.assigneeId, series.id, occ.dueAt, series.timezone))));
    // A count task kept within its bounds is done at the deadline ("no more than 3" has nothing to reach before then).
    // One that needs approval goes to the Dominant then, unless they already sent it back; one that only asked for proof,
    // a mood or an entry the assignee never sent is still done, since the count was kept.
    if (!red && isCountTask(series) && countState(series, occ.count) === "ok" && !(series.approvalRequired && occ.reviewedAt)) {
      if (series.approvalRequired) await db.update(occurrences).set({ status: "submitted", completedAt: occ.dueAt }).where(eq(occurrences.id, occ.id));
      else await finalizeCompletion(db, series, occ, occ.dueAt, null, countedPoints(series, occ.count));
      continue;
    }
    const [updated] = await db
      .update(occurrences)
      .set(skipped ? { status: "cancelled", calledOff: true } : { status: excused ? "excused" : "missed", missConfirmedAt: null })
      .where(and(eq(occurrences.id, occ.id), eq(occurrences.status, "pending")))
      .returning();
    if (!updated) continue;
    if (excused || skipped) {
      await advanceCompletionSeries(db, series, localDate(occ.dueAt, series.timezone));
      continue;
    }
    missed.push({ occ: updated, series, consequence: await applyMiss(db, series, updated, now) });
  }
  return missed;
}

/** Whether a red safe call is open in the dynamic at [at]. */
async function redSafeCallOn(db: Tx, relationshipId: string, at: Date): Promise<boolean> {
  const [red] = await db
    .select({ id: safeCalls.id })
    .from(safeCalls)
    .where(and(eq(safeCalls.relationshipId, relationshipId), eq(safeCalls.level, "red"), lte(safeCalls.createdAt, at), isNull(safeCalls.clearedAt)))
    .limit(1);
  return !!red;
}

/** Whether the assignee had location watching paused at [at]. */
async function locationPausedAt(db: Tx, relationshipId: string, userId: string, at: Date): Promise<boolean> {
  const [m] = await db
    .select({ from: memberships.locationPausedAt, until: memberships.locationPausedUntil })
    .from(memberships)
    .where(and(eq(memberships.relationshipId, relationshipId), eq(memberships.userId, userId)));
  return !!m?.from && m.from <= at && (m.until === null || m.until >= at);
}

/** Books a fresh miss: its point penalty, the next turn of a completion-anchored task, and its consequence (returned). */
export async function applyMiss(db: Tx, series: Series, occ: Occurrence, now: Date): Promise<Series | null> {
  if (countedPenalty(series, occ.count) > 0 && (await pointsEnabled(db, series.relationshipId))) {
    await db
      .insert(pointsLedger)
      .values({
        relationshipId: series.relationshipId,
        userId: series.assigneeId,
        delta: -countedPenalty(series, occ.count),
        kind: "miss",
        note: series.title,
        occurrenceId: occ.id,
      })
      .onConflictDoNothing();
  }
  // A missed chore shouldn't vanish: count the next one from when it was due.
  await advanceCompletionSeries(db, series, localDate(occ.dueAt, series.timezone));
  return issueMissConsequence(db, series, occ, now);
}

/** Pending occurrences due within `leadMinutes` that haven't had a reminder yet; marks them reminded. */
export async function claimReminders(db: Tx, now: Date, leadMinutes: number) {
  const horizon = new Date(now.getTime() + leadMinutes * 60_000);
  const untimed = db.select({ id: taskSeries.id }).from(taskSeries).where(isNull(taskSeries.dueTime));
  // A task with no time is due at the end of its day, so it's reminded at the dynamic's set time that day (8 PM unless
  // a Dominant changed it), in the task's own time zone, rather than just before midnight.
  const anytimeDue = sql`exists (
    select 1 from ${taskSeries} ts join ${relationships} r on r.id = ts.relationship_id
    where ts.id = "occurrences"."series_id"
      and (("occurrences"."due_at" at time zone ts.timezone)::date + r.anytime_reminder::time) at time zone ts.timezone <= ${now.toISOString()}::timestamptz
  )`;
  const due = await db
    .update(occurrences)
    .set({ reminderSentAt: now })
    .where(
      and(
        eq(occurrences.status, "pending"),
        isNull(occurrences.reminderSentAt),
        or(and(notInArray(occurrences.seriesId, untimed), lte(occurrences.dueAt, horizon)), and(inArray(occurrences.seriesId, untimed), anytimeDue)),
        gte(occurrences.dueAt, now),
        // Curfews get their own nudge, and only when the sub isn't home yet.
        notInArray(occurrences.seriesId, db.select({ id: taskSeries.id }).from(taskSeries).where(isNotNull(taskSeries.curfewUntil))),
      ),
    )
    .returning();
  if (due.length === 0) return [];
  const series = await db
    .select()
    .from(taskSeries)
    .where(inArray(taskSeries.id, [...new Set(due.map((o) => o.seriesId))]));
  const byId = new Map(series.map((s) => [s.id, s]));
  const out: { occ: Occurrence; series: Series }[] = [];
  // No reminders for tasks that won't count: ones a role swap or a plan skips, anything in a paused dynamic or under a
  // red safe call, and location tasks while their assignee has location paused.
  for (const occ of due) {
    const s = byId.get(occ.seriesId)!;
    if (await pausedBetween(db, s.relationshipId, now, now)) continue;
    if (await redSafeCallOn(db, s.relationshipId, now)) continue;
    if (s.placeId !== null && !s.curfewUntil && (await locationPausedAt(db, s.relationshipId, s.assigneeId, now))) continue;
    if (await tasksPausedAt(db, s.relationshipId, s.assigneeId, occ.dueAt)) continue;
    if (!s.curfewUntil && (await planSkippedAt(db, s.relationshipId, s.assigneeId, s.id, occ.dueAt, s.timezone))) continue;
    out.push({ occ, series: s });
  }
  return out;
}

/** A curfew night isn't moved or called off like a task; a Dominant excuses it from the curfew instead. */
function notCurfew(series: Series) {
  if (series.curfewUntil) throw new HttpError(409, "a curfew night can't be moved; a Dominant can excuse it");
}

export interface RescheduleChange {
  scope: "this" | "following";
  delayHours?: number;
  dueAt?: string;
  reason?: string;
}

export function targetDue(series: Series, occ: Occurrence, change: RescheduleChange): Date {
  if (change.delayHours !== undefined) return delayDue(occ.dueAt, change.delayHours, series.timezone);
  const due = new Date(change.dueAt!);
  if (Number.isNaN(due.getTime())) throw new HttpError(400, "invalid dueAt");
  return due;
}

/** Undo a miss penalty when a missed occurrence is reopened by rescheduling. */
async function reopenIfMissed(db: Tx, series: Series, occ: Occurrence) {
  if (occ.status !== "missed") return;
  await withdrawMissConsequence(db, occ);
  const [penalty] = await db
    .select()
    .from(pointsLedger)
    .where(and(eq(pointsLedger.occurrenceId, occ.id), eq(pointsLedger.kind, "miss")));
  if (penalty) {
    await db.insert(pointsLedger).values({
      relationshipId: series.relationshipId,
      userId: series.assigneeId,
      delta: -penalty.delta,
      kind: "adjustment",
      note: `Miss reversed by reschedule: ${series.title}`,
    });
  }
}

/** Moves an occurrence (or it and the rest of its series). Returns the occurrence now holding that slot. */
export async function applyReschedule(db: Tx, series: Series, occ: Occurrence, scope: "this" | "following", toDue: Date, now: Date, materializeDays: number): Promise<Occurrence> {
  await reopenIfMissed(db, series, occ);
  const followingApplies = scope === "following" && series.schedule.rule && series.schedule.anchor !== "completion";
  if (!followingApplies) {
    const [moved] = await db.update(occurrences).set({ dueAt: toDue, status: "pending", reminderSentAt: null }).where(eq(occurrences.id, occ.id)).returning();
    return moved!;
  }

  const zone = series.timezone;
  const newStart = localDate(toDue, zone);
  const newDueTime = series.dueTime === null && isEndOfLocalDay(toDue, zone) ? null : localTime(toDue, zone);
  if (newStart < occ.originalDate) throw new HttpError(400, "moving a series earlier isn't supported; edit the task's schedule instead");
  const { before, after } = splitSeries(series.schedule, occ.originalDate, newStart);

  const { id: _id, createdAt: _c, updatedAt: _u, supersededBy: _s, ...copy } = series;
  const [next] = await db
    .insert(taskSeries)
    .values({ ...copy, schedule: after, dueTime: newDueTime, active: true })
    .returning();
  await db
    .update(taskSeries)
    .set(before ? { schedule: before, supersededBy: next!.id, updatedAt: now } : { active: false, supersededBy: next!.id, updatedAt: now })
    .where(eq(taskSeries.id, series.id));
  await db
    .update(occurrences)
    .set({ status: "cancelled" })
    .where(and(eq(occurrences.seriesId, series.id), gte(occurrences.originalDate, occ.originalDate), inArray(occurrences.status, ["pending", "missed"])));
  await materializeSeries(db, next!, addDays(maxDate(newStart, localDate(now, zone)), materializeDays), now);
  const [first] = await db
    .select()
    .from(occurrences)
    .where(and(eq(occurrences.seriesId, next!.id), eq(occurrences.originalDate, newStart)));
  if (!first) throw new HttpError(500, "rescheduled series produced no occurrence");
  return first;
}

/** How long after a one-tap "More time" its Undo still works. */
export const RESCHEDULE_UNDO_MS = 2 * 60_000;

/**
 * Takes back your own one-tap move straight after it (round 3's Undo): the deadline goes back and the row is deleted,
 * so a delay from the weekly allowance is given back and a request disappears from the Dominant's list. Only for a move
 * of this one occurrence, made in the last two minutes, that was still before its deadline.
 */
export async function undoReschedule(db: Tx, rescheduleId: string, userId: string, now: Date) {
  const [r] = await db.select().from(reschedules).where(eq(reschedules.id, rescheduleId));
  if (!r || r.requestedBy !== userId) throw new HttpError(404, "not found");
  if (r.kind !== "move" || r.scope !== "this" || r.groupId) throw new HttpError(409, "only a single move can be undone");
  if (r.status !== "applied" && r.status !== "requested") throw new HttpError(409, `request is ${r.status}`);
  if (now.getTime() - r.createdAt.getTime() > RESCHEDULE_UNDO_MS) throw new HttpError(409, "too late to undo");
  if (r.fromDueAt.getTime() <= now.getTime()) throw new HttpError(409, "the old deadline has passed");
  const [occ] = await db.select().from(occurrences).where(eq(occurrences.id, r.occurrenceId));
  if (!occ || occ.status !== "pending") throw new HttpError(409, "the task has changed since");
  let current = occ;
  if (r.status === "applied") {
    if (occ.dueAt.getTime() !== r.toDueAt.getTime()) throw new HttpError(409, "the deadline has changed since");
    const [back] = await db.update(occurrences).set({ dueAt: r.fromDueAt, reminderSentAt: null }).where(eq(occurrences.id, occ.id)).returning();
    current = back!;
  }
  await db.delete(reschedules).where(eq(reschedules.id, r.id));
  return current;
}

/**
 * Whether the actor's reschedule applies directly. Dominants and switches always may; submissives
 * follow the relationship's policy. Under `allowance`, a whole-day request counts as one delay.
 */
async function rescheduleAuthority(db: Tx, rel: Relationship, actor: { userId: string; role: Role }, now: Date) {
  if (canManage(actor.role)) return { direct: true, usedAllowance: false };
  if (rel.reschedulePolicy === "dominant_only") throw forbidden("only a Dominant can reschedule tasks");
  if (rel.reschedulePolicy === "allowance" && (await delaysLeft(db, rel, actor.userId, now)) > 0) return { direct: true, usedAllowance: true };
  return { direct: false, usedAllowance: false };
}

/** Delays left in someone's weekly allowance: a rolling seven days, where a whole-day or plan request counts once. */
export async function delaysLeft(db: Tx, rel: Relationship, userId: string, now: Date) {
  const [{ n }] = (await db
    .select({ n: sql<number>`count(distinct coalesce(${reschedules.groupId}, ${reschedules.id}))::int` })
    .from(reschedules)
    .where(
      and(
        eq(reschedules.requestedBy, userId),
        eq(reschedules.relationshipId, rel.id),
        eq(reschedules.usedAllowance, true),
        gte(reschedules.createdAt, new Date(now.getTime() - 7 * 86_400_000)),
      ),
    )) as [{ n: number }];
  return Math.max(0, rel.weeklyDelayAllowance - n);
}

/**
 * Applies a reschedule directly when the actor may, or files a request for a Dominant to decide.
 * Dominants and switches always may. submissives follow the relationship's policy.
 */
export async function requestReschedule(
  db: Tx,
  rel: Relationship,
  series: Series,
  occ: Occurrence,
  actor: { userId: string; role: Role },
  change: RescheduleChange,
  now: Date,
  materializeDays: number,
) {
  if (occ.status !== "pending" && occ.status !== "missed") throw new HttpError(409, `occurrence is ${occ.status}`);
  if (!canManage(actor.role) && actor.userId !== series.assigneeId) throw forbidden();
  notCurfew(series);
  const toDue = targetDue(series, occ, change);
  if (toDue.getTime() <= now.getTime()) throw new HttpError(400, "the new deadline must be in the future");

  const { direct, usedAllowance } = await rescheduleAuthority(db, rel, actor, now);

  const [request] = await db
    .insert(reschedules)
    .values({
      occurrenceId: occ.id,
      relationshipId: rel.id,
      requestedBy: actor.userId,
      scope: change.scope,
      fromDueAt: occ.dueAt,
      toDueAt: toDue,
      reason: change.reason ?? null,
      status: direct ? "applied" : "requested",
      usedAllowance,
      createdAt: now,
      decidedBy: direct ? actor.userId : null,
      decidedAt: direct ? now : null,
    })
    .returning();
  if (!direct) return { applied: false, request: request!, occurrence: occ };
  const occurrence = await applyReschedule(db, series, occ, change.scope, toDue, now, materializeDays);
  return { applied: true, request: request!, occurrence };
}

/**
 * "More time for the whole day": one request covering several occurrences, each delayed by the
 * same number of hours. Applied or decided as a unit.
 */
export async function requestGroupReschedule(
  db: Tx,
  rel: Relationship,
  items: { series: Series; occ: Occurrence }[],
  actor: { userId: string; role: Role },
  delayHours: number,
  reason: string | undefined,
  now: Date,
  materializeDays: number,
) {
  if (items.length === 0) throw new HttpError(400, "nothing to reschedule");
  for (const { series, occ } of items) {
    if (series.relationshipId !== rel.id) throw new HttpError(400, "all tasks must belong to this relationship");
    if (occ.status !== "pending" && occ.status !== "missed") throw new HttpError(409, `occurrence is ${occ.status}`);
    if (!canManage(actor.role) && actor.userId !== series.assigneeId) throw forbidden();
    notCurfew(series);
  }
  const { direct, usedAllowance } = await rescheduleAuthority(db, rel, actor, now);
  const groupId = randomUUID();
  const requests = await db
    .insert(reschedules)
    .values(
      items.map(({ series, occ }) => ({
        occurrenceId: occ.id,
        relationshipId: rel.id,
        groupId,
        requestedBy: actor.userId,
        scope: "this" as const,
        fromDueAt: occ.dueAt,
        toDueAt: delayDue(occ.dueAt, delayHours, series.timezone),
        reason: reason ?? null,
        status: direct ? ("applied" as const) : ("requested" as const),
        usedAllowance,
        decidedBy: direct ? actor.userId : null,
        decidedAt: direct ? now : null,
      })),
    )
    .returning();
  if (!direct) return { applied: false, groupId, requests, occurrences: items.map((i) => i.occ) };
  const moved: Occurrence[] = [];
  for (const [i, { series, occ }] of items.entries()) moved.push(await applyReschedule(db, series, occ, "this", requests[i]!.toDueAt, now, materializeDays));
  return { applied: true, groupId, requests, occurrences: moved };
}

/** Decides a request, or every pending request in its group. Returns the decided rows and their occurrences. */
/**
 * Calls an occurrence off. One still to come is cancelled (skipped), so it drops out of Today and the calendar as if
 * deleted (the row stays so the series doesn't recreate it) and shows only in history. One already past due, missed or
 * still in its grace period, is excused instead, with any miss consequence and points undone.
 */
export async function callOffOccurrence(db: Tx, series: Series, occ: Occurrence, editorId: string, now: Date): Promise<Occurrence> {
  if (occ.status === "missed") return editOccurrence(db, series, occ, editorId, { status: "excused" }, now);
  if (occ.status !== "pending") throw new HttpError(409, `occurrence is ${occ.status}`);
  if (occ.dueAt.getTime() <= now.getTime()) {
    const [excused] = await db.update(occurrences).set({ status: "excused", editedBy: editorId, editedAt: now }).where(eq(occurrences.id, occ.id)).returning();
    return excused!;
  }
  const [updated] = await db.update(occurrences).set({ status: "cancelled", calledOff: true, editedBy: editorId, editedAt: now }).where(eq(occurrences.id, occ.id)).returning();
  return updated!;
}

/**
 * The tasks a plan runs into, sorted out one by one: some moved, some called off. A Dominant's choices apply at once.
 * A sub's moves follow the reschedule policy; asking to call a task off always goes to a Dominant. Whatever needs a
 * decision shares one group.
 */
export async function requestPlanReschedule(
  db: Tx,
  rel: Relationship,
  items: { series: Series; occ: Occurrence; action: "move" | "cancel"; dueAt?: Date }[],
  actor: { userId: string; role: Role },
  reason: string | undefined,
  now: Date,
  materializeDays: number,
) {
  if (items.length === 0) throw new HttpError(400, "nothing to sort out");
  for (const { series, occ, action, dueAt } of items) {
    if (series.relationshipId !== rel.id) throw new HttpError(400, "all tasks must belong to this relationship");
    if (occ.status !== "pending" && occ.status !== "missed") throw new HttpError(409, `occurrence is ${occ.status}`);
    if (!canManage(actor.role) && actor.userId !== series.assigneeId) throw forbidden();
    notCurfew(series);
    if (action === "move" && (!dueAt || dueAt.getTime() <= now.getTime())) throw new HttpError(400, "the new deadline must be in the future");
  }
  const { direct, usedAllowance } = await rescheduleAuthority(db, rel, actor, now);
  const manager = canManage(actor.role);
  const groupId = randomUUID();
  const requests: (typeof reschedules.$inferSelect)[] = [];
  const result: Occurrence[] = [];
  for (const { series, occ, action, dueAt } of items) {
    const now_ = action === "cancel" ? manager : direct;
    const [request] = await db
      .insert(reschedules)
      .values({
        occurrenceId: occ.id,
        relationshipId: rel.id,
        groupId,
        requestedBy: actor.userId,
        scope: "this",
        kind: action,
        fromDueAt: occ.dueAt,
        toDueAt: action === "move" ? dueAt! : occ.dueAt,
        reason: reason ?? null,
        status: now_ ? "applied" : "requested",
        usedAllowance: now_ && action === "move" && usedAllowance,
        decidedBy: now_ ? actor.userId : null,
        decidedAt: now_ ? now : null,
      })
      .returning();
    requests.push(request!);
    if (!now_) result.push(occ);
    else if (action === "cancel") result.push(await callOffOccurrence(db, series, occ, actor.userId, now));
    else result.push(await applyReschedule(db, series, occ, "this", dueAt!, now, materializeDays));
  }
  return { groupId, requests, occurrences: result, asked: requests.filter((r) => r.status === "requested").length };
}

export async function decideReschedule(
  db: Tx,
  request: typeof reschedules.$inferSelect,
  deciderId: string,
  approve: boolean,
  now: Date,
  materializeDays: number,
  opts: { dueAt?: Date; item?: boolean } = {},
) {
  if (request.status !== "requested") throw new HttpError(409, `request is ${request.status}`);
  if (opts.dueAt && opts.dueAt.getTime() <= now.getTime()) throw new HttpError(400, "the new deadline must be in the future");
  const pending =
    request.groupId && !opts.item && !opts.dueAt
      ? await db
          .select()
          .from(reschedules)
          .where(and(eq(reschedules.groupId, request.groupId), eq(reschedules.status, "requested")))
      : [request];
  const decided = await db
    .update(reschedules)
    .set({
      status: approve ? "approved" : "declined",
      decidedBy: deciderId,
      decidedAt: now,
      // "Reschedule instead": the Dominant picks the new deadline, whatever was asked.
      ...(opts.dueAt && { kind: "move" as const, toDueAt: opts.dueAt }),
    })
    .where(
      inArray(
        reschedules.id,
        pending.map((r) => r.id),
      ),
    )
    .returning();
  const results: { request: typeof reschedules.$inferSelect; occurrence: Occurrence; series: Series }[] = [];
  for (const r of decided) {
    const [row] = await db
      .select({ occ: occurrences, series: taskSeries })
      .from(occurrences)
      .innerJoin(taskSeries, eq(occurrences.seriesId, taskSeries.id))
      .where(eq(occurrences.id, r.occurrenceId));
    let occurrence = row!.occ;
    // An occurrence completed or cancelled since the request simply stays as it is.
    if (approve && (occurrence.status === "pending" || occurrence.status === "missed"))
      occurrence =
        r.kind === "cancel"
          ? await callOffOccurrence(db, row!.series, occurrence, deciderId, now)
          : await applyReschedule(db, row!.series, occurrence, r.scope, r.toDueAt, now, materializeDays);
    results.push({ request: r, occurrence, series: row!.series });
  }
  return results;
}
