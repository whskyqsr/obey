import { and, eq, gt, gte, inArray, isNotNull, isNull, lt, ne } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { localDate, moveLike, shiftLocal } from "@obey/recurrence";
import { calendarEventInput, plainDate } from "@obey/contracts";
import type { Deps } from "../app.js";
import type { Tx } from "../db/index.js";
import { calendarEvents, curfewRequests, memberships, occurrences, relationships, taskSeries, users } from "../db/schema.js";
import { HttpError, forbidden, notFound } from "../errors.js";
import { canManage, requireMember } from "../services/access.js";
import { allDayDates, daysBetween, repeatsOf, shiftDate } from "../services/plans.js";
import { nightForPlan } from "../services/curfew.js";
import { materializeRelationship } from "../services/scheduling.js";
import { sendWithWords } from "../notify.js";

type Event = typeof calendarEvents.$inferSelect;
type Due = { id: string; seriesId: string; title: string; dueAt: Date; assigneeId: string; timezone: string };
const DAY = 86_400_000;

/** All-day tasks are due at the very end of their day (23:59:59.999 local); nothing else lands on .999. */
const allDayDue = (d: Date) => d.getUTCMilliseconds() === 999;

/** Whether a task falls due during a plan; during an all-day plan, on one of its days where the task is. */
const during = (e: Pick<Event, "startsAt" | "endsAt" | "allDay" | "startDate" | "endDate">, o: Due) => {
  if (e.allDay && e.startDate && e.endDate) {
    const day = localDate(o.dueAt, o.timezone);
    return day >= e.startDate && day <= e.endDate;
  }
  return o.dueAt >= e.startsAt && o.dueAt < e.endsAt;
};

/**
 * Timed tasks still to do that fall due while the event is on, for whoever it involves: the author, and the partner
 * when they're in on it. All-day tasks fit around plans, so they don't clash.
 */
const clashes = (e: Pick<Event, "startsAt" | "endsAt" | "allDay" | "startDate" | "endDate" | "authorId" | "withPartner" | "dismissedIds">, due: Due[]) =>
  due.filter((o) => (e.withPartner || o.assigneeId === e.authorId) && !allDayDue(o.dueAt) && during(e, o) && !e.dismissedIds.includes(o.id));

/** The stretch to look for tasks in: an all-day plan's days can sit up to a day either side of its author's midnights. */
const reach = (e: Pick<Event, "startsAt" | "endsAt" | "allDay">) =>
  e.allDay ? { from: new Date(e.startsAt.getTime() - 2 * DAY), to: new Date(e.endsAt.getTime() + 2 * DAY) } : { from: e.startsAt, to: e.endsAt };

async function pendingBetween(db: Tx, relationshipId: string, from: Date, to: Date): Promise<Due[]> {
  return db
    .select({
      id: occurrences.id,
      seriesId: occurrences.seriesId,
      title: taskSeries.title,
      dueAt: occurrences.dueAt,
      assigneeId: taskSeries.assigneeId,
      timezone: taskSeries.timezone,
    })
    .from(occurrences)
    .innerJoin(taskSeries, eq(occurrences.seriesId, taskSeries.id))
    .where(
      and(
        eq(taskSeries.relationshipId, relationshipId),
        eq(occurrences.status, "pending"),
        gte(occurrences.dueAt, from),
        lt(occurrences.dueAt, to),
        // Curfew nights are sorted out from Today (excuse that night or leave it), not moved like tasks.
        isNull(taskSeries.curfewUntil),
      ),
    );
}

type Pausable = { seriesId: string; title: string };

/**
 * The tasks a plan with paused tasks would pause, one line per task: everything still to do that falls due during it
 * (all-day tasks too) for whoever it involves. Over each of [events] for a repeating plan.
 */
const pausableDuring = (events: Event[], due: Due[]): Pausable[] => {
  const out = new Map<string, Pausable>();
  for (const e of events) {
    if (!e.pauseTasks) continue;
    for (const o of due) if ((e.withPartner || o.assigneeId === e.authorId) && during(e, o)) out.set(o.seriesId, { seriesId: o.seriesId, title: o.title });
  }
  return [...out.values()].sort((a, b) => a.title.localeCompare(b.title));
};

const eventDto = (e: Event, due: Due[], pausable: Pausable[] = pausableDuring([e], due)) => ({
  id: e.id,
  relationshipId: e.relationshipId,
  authorId: e.authorId,
  title: e.title,
  startsAt: e.startsAt.toISOString(),
  endsAt: e.endsAt.toISOString(),
  allDay: e.allDay,
  startDate: e.allDay ? e.startDate : null,
  endDate: e.allDay ? e.endDate : null,
  withPartner: e.withPartner,
  noteMd: e.noteMd,
  seriesId: e.seriesId,
  repeat: e.repeat ?? null,
  pauseTasks: e.pauseTasks,
  pauseStatus: e.pauseStatus ?? null,
  keptSeriesIds: e.keptSeriesIds,
  pausable,
  // Tasks a plan skips don't clash with it; ones a Dominant kept on were kept on purpose.
  conflictIds: e.pauseStatus === "approved" ? [] : clashes(e, due).map((o) => o.id),
  changedBy: e.changedBy,
  previousEndsAt: e.previousEndsAt?.toISOString() ?? null,
  changeNote: e.changeNote,
});

/** An all-day plan's days: as sent, or read from its midnights when an older app or an AI tool sent only times. */
function daysOf(sent: { startDate?: string | null; endDate?: string | null }, start: Date, end: Date, ...zones: (string | null | undefined)[]) {
  const read = sent.startDate && sent.endDate ? null : allDayDates(start, end, zones);
  const startDate = sent.startDate ?? read!.startDate;
  const endDate = sent.endDate ?? read!.endDate;
  return { startDate, endDate: endDate < startDate ? startDate : endDate };
}

/** "12:00 AM" in the person's own zone, as best we know it. */
function clock(at: Date, zone: string | null | undefined) {
  const tz = zone ?? "UTC";
  try {
    return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz }).format(at);
  } catch {
    return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(at);
  }
}

/** Every notification about one plan (or one repeating plan) shares a tag, so the latest replaces the rest. */
const planTag = (e: { id: string; seriesId: string | null }) => `plan:${e.seriesId ?? e.id}`;

export const eventRoutes = (deps: Deps) => async (app: FastifyInstance) => {
  const { db, notifier } = deps;

  /**
   * Tasks only exist a couple of weeks ahead until someone looks, so make them through [to] (at most a year out) before
   * listing what a plan would pause; a trip next month still lists its tasks.
   */
  async function makeTasksThrough(relationshipId: string, to: Date) {
    const cap = new Date(deps.now().getTime() + 366 * DAY);
    await materializeRelationship(db, relationshipId, (to < cap ? to : cap).toISOString().slice(0, 10), deps.now());
  }

  async function withConflicts(e: Event) {
    const r = reach(e);
    // Every plan lists the tasks it runs into, a trip next month's too, so each can be kept, moved or skipped.
    await makeTasksThrough(e.relationshipId, r.to);
    return eventDto(e, await pendingBetween(db, e.relationshipId, r.from, r.to));
  }

  async function loadOwn(eventId: string, userId: string) {
    if (!z.string().uuid().safeParse(eventId).success) throw notFound();
    const [e] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, eventId));
    if (!e) throw notFound();
    await requireMember(db, e.relationshipId, userId);
    if (e.authorId !== userId) throw forbidden("only the person who added an event can change it");
    return e;
  }

  /** Tells the partner, and says when the plan runs into their tasks so they can move them. */
  async function tellPartners(e: Event, authorName: string, verb: "added" | "moved" | "changed", repeating = false) {
    const others = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.relationshipId, e.relationshipId), ne(memberships.userId, e.authorId)));
    const asks = e.pauseStatus === "asked";
    const what = `${repeating ? "a repeating plan" : "a plan"} on the calendar`;
    // One notification per plan: moving it again replaces the last one instead of adding another.
    const push = {
      title: "Fealty",
      body: asks ? `${authorName} ${verb} ${what} and asks to skip tasks during it` : `${authorName} ${verb} ${what}`,
      data: { type: "event_changed", eventId: e.id },
      tag: planTag(e),
    };
    await sendWithWords(
      db,
      notifier,
      others.map((o) => o.userId),
      push,
      asks ? { ...push, body: `${authorName} ${verb} ${what} and asks to skip tasks during ${e.title}` } : null,
    );
  }

  /** Events overlapping the dates (inclusive), padded a day each side like occurrences since dates are local. */
  app.get<{ Params: { id: string }; Querystring: { from?: string; to?: string } }>("/relationships/:id/events", async (req) => {
    await requireMember(db, req.params.id, req.user.id);
    const q = z.object({ from: plainDate, to: plainDate }).parse(req.query);
    const from = new Date(Date.parse(q.from) - 86_400_000);
    const to = new Date(Date.parse(q.to) + 2 * 86_400_000);
    const rows = await db
      .select()
      .from(calendarEvents)
      .where(and(eq(calendarEvents.relationshipId, req.params.id), lt(calendarEvents.startsAt, to), gt(calendarEvents.endsAt, from)))
      .orderBy(calendarEvents.startsAt);
    if (!rows.length) return [];
    const start = rows.reduce((m, e) => (reach(e).from < m ? reach(e).from : m), reach(rows[0]!).from);
    const end = rows.reduce((m, e) => (reach(e).to > m ? reach(e).to : m), reach(rows[0]!).to);
    const due = await pendingBetween(db, req.params.id, start, end);
    return rows.map((e) => eventDto(e, due));
  });

  app.post<{ Params: { id: string } }>("/relationships/:id/events", async (req, reply) => {
    const me = await requireMember(db, req.params.id, req.user.id);
    // Plans no longer skip all their tasks at once (Jake, 2026-12-21): each task is kept, moved or skipped from the
    // plan's list, so the switch older apps still send is ignored.
    const body = { ...calendarEventInput.parse(req.body), pauseTasks: false };
    const start = new Date(body.startsAt);
    const end = new Date(body.endsAt);
    const days = body.allDay ? daysOf(body, start, end, body.repeat?.timezone, req.user.timezone) : null;
    const times = body.repeat ? repeatsOf(start, end, body.repeat, days) : [{ startsAt: start, endsAt: end, ...(days ?? { startDate: null, endDate: null }) }];
    const seriesId = body.repeat ? crypto.randomUUID() : null;
    // A Dominant's own pause needs no one's OK; anyone else's waits on a Dominant.
    const pause = body.pauseTasks ? (canManage(me.role) ? { pauseStatus: "approved" as const, pauseDecidedBy: req.user.id } : { pauseStatus: "asked" as const, pauseDecidedBy: null }) : { pauseStatus: null, pauseDecidedBy: null };
    const rows = await db
      .insert(calendarEvents)
      .values(
        times.map((t) => ({
          relationshipId: req.params.id,
          authorId: req.user.id,
          title: body.title,
          startsAt: t.startsAt,
          endsAt: t.endsAt,
          allDay: body.allDay,
          startDate: t.startDate,
          endDate: t.endDate,
          withPartner: body.withPartner,
          noteMd: body.noteMd?.trim() || null,
          seriesId,
          repeat: body.repeat ?? null,
          pauseTasks: body.pauseTasks,
          ...pause,
        })),
      )
      .returning();
    const first = rows.reduce((a, b) => (b.startsAt < a.startsAt ? b : a));
    await tellPartners(first, req.user.displayName, "added", rows.length > 1);
    return reply.status(201).send(await withConflicts(first));
  });

  app.patch<{ Params: { id: string } }>("/events/:id", async (req) => {
    if (!z.string().uuid().safeParse(req.params.id).success) throw notFound();
    const [found] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, req.params.id));
    if (!found) throw notFound();
    const m = await requireMember(db, found.relationshipId, req.user.id);
    if (found.authorId !== req.user.id) {
      // A Dominant may move when someone else's plan ends (say, to curfew); the author is told.
      if (!canManage(m.role)) throw forbidden("only the person who added an event can change it");
      if (Object.keys((req.body as object) ?? {}).some((k) => k !== "endsAt" && k !== "note")) throw forbidden("a Dominant can only change when someone else's plan ends");
      const { endsAt, note } = z.object({ endsAt: z.string().datetime({ offset: true }), note: z.string().trim().max(280).nullable().optional() }).parse(req.body);
      const end = new Date(endsAt);
      if (end <= found.startsAt) throw new HttpError(400, "a plan has to end after it starts");
      if (found.allDay) throw new HttpError(400, "an all-day plan can't be given an end time");
      const now = deps.now();
      // A new end past curfew is the new home-by that night, the same as approving more time: a plan's end includes getting home.
      const night = await nightForPlan(db, found.relationshipId, found.authorId, found.startsAt, found.endsAt, now);
      const movesCurfew = night && end > night.occ.dueAt && end < night.endsAt;
      const e = await db.transaction(async (tx) => {
        const [e] = await tx
          .update(calendarEvents)
          .set({ endsAt: end, changedBy: req.user.id, previousEndsAt: found.endsAt, changeSeenAt: null, changeNote: note || null, updatedAt: now })
          .where(eq(calendarEvents.id, found.id))
          .returning();
        if (movesCurfew) {
          await tx.update(occurrences).set({ dueAt: end, reminderSentAt: null }).where(eq(occurrences.id, night.occ.id));
          await tx
            .update(curfewRequests)
            .set({ status: "approved", grantedAt: end, decidedBy: req.user.id, decidedAt: now })
            .where(and(eq(curfewRequests.occurrenceId, night.occ.id), eq(curfewRequests.status, "pending")));
        }
        return e;
      });
      if (end.getTime() !== found.endsAt.getTime()) {
        const [rel] = await db.select({ curfew: relationships.curfew }).from(relationships).where(eq(relationships.id, found.relationshipId));
        const [author] = await db.select({ timezone: users.timezone }).from(users).where(eq(users.id, found.authorId));
        const at = clock(end, author?.timezone ?? rel?.curfew?.timezone);
        const tail = `: it now ends at ${at}${movesCurfew ? `, and curfew moves to ${at} that night` : ""}`;
        const push = { title: "Fealty", body: `${req.user.displayName} changed your plan${tail}`, data: { type: "event_changed", eventId: found.id }, tag: planTag(found) };
        const words = `${req.user.displayName} changed ${found.title}${tail}${e!.changeNote ? `. “${e!.changeNote}”` : ""}`;
        await sendWithWords(db, notifier, [found.authorId], push, { ...push, body: words });
      }
      return withConflicts(e!);
    }
    const current = found;
    const { applyTo, ...changes } = { applyTo: "one", ...(req.body as object) } as { applyTo?: unknown } & Record<string, unknown>;
    const following = z.enum(["one", "following"]).nullish().parse(applyTo) === "following" && current.seriesId !== null;
    // Validate the merged event, so moving only the start can't put it after the end. A plan's repeat is set when it's made.
    const body = calendarEventInput.parse({
      title: current.title,
      startsAt: current.startsAt.toISOString(),
      endsAt: current.endsAt.toISOString(),
      allDay: current.allDay,
      startDate: current.startDate,
      endDate: current.endDate,
      withPartner: current.withPartner,
      noteMd: current.noteMd,
      pauseTasks: current.pauseTasks,
      ...changes,
      repeat: undefined,
    });
    // Older apps may still send the switch: it can be turned off, never on.
    body.pauseTasks = body.pauseTasks && current.pauseTasks;
    const sentDates = "startDate" in changes || "endDate" in changes;
    const sentTimes = "startsAt" in changes || "endsAt" in changes;
    const zone = current.repeat?.timezone ?? req.user.timezone ?? "UTC";
    let start = new Date(body.startsAt);
    let end = new Date(body.endsAt);
    // An all-day plan keeps its days unless new ones (or, from older apps, new midnights) were sent.
    const days = !body.allDay
      ? null
      : sentDates || (current.allDay && current.startDate && !sentTimes)
        ? daysOf(body, start, end, current.repeat?.timezone, req.user.timezone)
        : daysOf({}, start, end, current.repeat?.timezone, req.user.timezone);
    // New days alone carry the author's midnights along with them, for sorting and older apps.
    if (days && sentDates && !sentTimes && current.allDay && current.startDate && current.endDate) {
      start = shiftLocal(current.startsAt, { days: daysBetween(current.startDate, days.startDate) }, zone);
      end = shiftLocal(current.endsAt, { days: daysBetween(current.endDate, days.endDate) }, zone);
    }
    const moved =
      start.getTime() !== current.startsAt.getTime() ||
      end.getTime() !== current.endsAt.getTime() ||
      (days?.startDate ?? null) !== (current.allDay ? current.startDate : null) ||
      (days?.endDate ?? null) !== (current.allDay ? current.endDate : null);
    // A paused plan that moves or takes in the partner is asked about again; a Dominant's own is fine as it is.
    const reask = body.pauseTasks && (!current.pauseTasks || current.pauseStatus === "declined" || moved || body.withPartner !== current.withPartner);
    const pause = !body.pauseTasks
      ? { pauseStatus: null, pauseDecidedBy: null }
      : canManage(m.role)
        ? { pauseStatus: "approved" as const, pauseDecidedBy: req.user.id }
        : reask
          ? { pauseStatus: "asked" as const, pauseDecidedBy: null }
          : {};
    const shared = {
      title: body.title,
      allDay: body.allDay,
      withPartner: body.withPartner,
      noteMd: body.noteMd?.trim() || null,
      pauseTasks: body.pauseTasks,
      ...pause,
      // The author's own edit settles any change made for them.
      changedBy: null,
      previousEndsAt: null,
      changeSeenAt: null,
      changeNote: null,
      updatedAt: deps.now(),
    };
    const e = await db.transaction(async (tx) => {
      const [e] = await tx
        .update(calendarEvents)
        .set({ ...shared, startsAt: start, endsAt: end, startDate: days?.startDate ?? null, endDate: days?.endDate ?? null })
        .where(eq(calendarEvents.id, current.id))
        .returning();
      if (following) {
        const later = await tx
          .select()
          .from(calendarEvents)
          .where(and(eq(calendarEvents.seriesId, current.seriesId!), gt(calendarEvents.startsAt, current.startsAt), ne(calendarEvents.id, current.id)));
        for (const r of later) {
          const rs = moveLike(r.startsAt, current.startsAt, start, zone);
          const re = moveLike(r.endsAt, current.endsAt, end, zone);
          // All-day repeats move by the same number of days as this one.
          const rd = !days
            ? { startDate: null, endDate: null }
            : r.allDay && r.startDate && r.endDate && current.allDay && current.startDate && current.endDate
              ? {
                  startDate: shiftDate(r.startDate, { days: daysBetween(current.startDate, days.startDate) }),
                  endDate: shiftDate(r.endDate, { days: daysBetween(current.endDate, days.endDate) }),
                }
              : daysOf({}, rs, re, zone);
          await tx.update(calendarEvents).set({ ...shared, startsAt: rs, endsAt: re, ...rd }).where(eq(calendarEvents.id, r.id));
        }
      }
      return e!;
    });
    if (moved || (reask && e.pauseStatus === "asked")) await tellPartners(e, req.user.displayName, moved ? "moved" : "changed");
    return withConflicts(e);
  });

  /** "That's fine": either partner keeps a clashing task as it is, and it stops counting as a clash. A "Just me" plan still clashes with tasks the partner may manage. */
  app.post<{ Params: { id: string } }>("/events/:id/dismiss", async (req) => {
    const { occurrenceIds } = z.object({ occurrenceIds: z.array(z.string().uuid()).min(1).max(200) }).parse(req.body);
    if (!z.string().uuid().safeParse(req.params.id).success) throw notFound();
    const [e] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, req.params.id));
    if (!e) throw notFound();
    await requireMember(db, e.relationshipId, req.user.id);
    const [updated] = await db
      .update(calendarEvents)
      .set({ dismissedIds: [...new Set([...e.dismissedIds, ...occurrenceIds])] })
      .where(eq(calendarEvents.id, e.id))
      .returning();
    return withConflicts(updated!);
  });

  /** My plans someone else changed that I haven't seen yet, for Today. */
  app.get<{ Params: { id: string } }>("/relationships/:id/events/changes", async (req) => {
    await requireMember(db, req.params.id, req.user.id);
    const rows = await db
      .select()
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.relationshipId, req.params.id),
          eq(calendarEvents.authorId, req.user.id),
          isNotNull(calendarEvents.changedBy),
          ne(calendarEvents.changedBy, req.user.id),
          isNull(calendarEvents.changeSeenAt),
          gt(calendarEvents.endsAt, deps.now()),
        ),
      )
      .orderBy(calendarEvents.startsAt);
    return rows.map((e) => eventDto(e, []));
  });

  app.post<{ Params: { id: string } }>("/events/:id/seen", async (req, reply) => {
    const e = await loadOwn(req.params.id, req.user.id);
    await db.update(calendarEvents).set({ changeSeenAt: deps.now() }).where(eq(calendarEvents.id, e.id));
    return reply.status(204).send();
  });

  /** ?following=1 also removes the later plans of a repeating plan. */
  app.delete<{ Params: { id: string }; Querystring: { following?: string } }>("/events/:id", async (req, reply) => {
    const e = await loadOwn(req.params.id, req.user.id);
    if (req.query.following === "1" && e.seriesId) {
      await db.delete(calendarEvents).where(and(eq(calendarEvents.seriesId, e.seriesId), gte(calendarEvents.startsAt, e.startsAt)));
    } else {
      await db.delete(calendarEvents).where(eq(calendarEvents.id, e.id));
    }
    return reply.status(204).send();
  });

  /** Plans someone asked to pause their tasks during, for a Dominant to answer; one per repeating plan. */
  app.get<{ Params: { id: string } }>("/relationships/:id/events/pause-asks", async (req) => {
    const m = await requireMember(db, req.params.id, req.user.id);
    if (!canManage(m.role)) return [];
    const rows = await db
      .select()
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.relationshipId, req.params.id),
          eq(calendarEvents.pauseStatus, "asked"),
          ne(calendarEvents.authorId, req.user.id),
          gt(calendarEvents.endsAt, deps.now()),
        ),
      )
      .orderBy(calendarEvents.startsAt);
    if (!rows.length) return [];
    // The tasks it would pause, over every repeat still asking, so the Dominant can keep some on.
    const from = new Date(Math.min(...rows.map((e) => reach(e).from.getTime())));
    const to = new Date(Math.max(...rows.map((e) => reach(e).to.getTime())));
    await makeTasksThrough(req.params.id, to);
    const due = await pendingBetween(db, req.params.id, from, to);
    const seen = new Set<string>();
    return rows
      .filter((e) => (e.seriesId ? !seen.has(e.seriesId) && !!seen.add(e.seriesId) : true))
      .map((e) => eventDto(e, due, pausableDuring(e.seriesId ? rows.filter((r) => r.seriesId === e.seriesId) : [e], due)));
  });

  /** The tasks of [relationshipId] among [keep], so a plan only ever keeps its own dynamic's tasks on. */
  async function ownTasks(relationshipId: string, keep: string[]) {
    if (!keep.length) return [];
    const rows = await db
      .select({ id: taskSeries.id, title: taskSeries.title })
      .from(taskSeries)
      .where(and(eq(taskSeries.relationshipId, relationshipId), inArray(taskSeries.id, keep)));
    return rows;
  }

  /** "Water plants" for one task kept on, "2 tasks" for more. */
  const keptWords = (kept: { title: string }[]) => (kept.length === 1 ? kept[0]!.title : `${kept.length} tasks`);

  const keepInput = z.array(z.string().uuid()).max(200).default([]);

  /**
   * A Dominant answers an ask to pause tasks during a plan; for a repeating plan, every repeat still asking. [keep] are
   * tasks that stay on during it while the rest pause.
   */
  app.post<{ Params: { id: string } }>("/events/:id/pause", async (req) => {
    const { approve, keep } = z.object({ approve: z.boolean(), keep: keepInput }).parse(req.body);
    if (!z.string().uuid().safeParse(req.params.id).success) throw notFound();
    const [e] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, req.params.id));
    if (!e) throw notFound();
    const m = await requireMember(db, e.relationshipId, req.user.id);
    if (!canManage(m.role)) throw forbidden("only a Dominant can answer this");
    if (e.authorId === req.user.id) throw forbidden("someone else answers your own ask");
    if (e.pauseStatus !== "asked") throw new HttpError(409, "this has already been answered");
    const kept = approve ? await ownTasks(e.relationshipId, keep) : [];
    const ids = e.seriesId
      ? (
          await db
            .select({ id: calendarEvents.id })
            .from(calendarEvents)
            .where(and(eq(calendarEvents.seriesId, e.seriesId), eq(calendarEvents.pauseStatus, "asked")))
        ).map((r) => r.id)
      : [e.id];
    await db
      .update(calendarEvents)
      .set({ pauseStatus: approve ? "approved" : "declined", pauseDecidedBy: req.user.id, keptSeriesIds: kept.map((t) => t.id), updatedAt: deps.now() })
      .where(inArray(calendarEvents.id, ids));
    const name = req.user.displayName;
    const body = (plan: string) =>
      !approve
        ? `${name} said no to skipping your tasks during ${plan}`
        : kept.length
          ? `${name} skipped your tasks during ${plan}, except ${keptWords(kept)}`
          : `${name} OK'd skipping your tasks during ${plan}`;
    const push = { title: "Fealty", body: body("your plan"), data: { type: "event_changed", eventId: e.id }, tag: planTag(e) };
    await sendWithWords(db, notifier, [e.authorId], push, { ...push, body: body(e.title) });
    const [updated] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, e.id));
    return withConflicts(updated!);
  });

  /**
   * A Dominant changes which tasks stay on during a plan whose tasks are paused (their own plan too); for a repeating
   * plan, every repeat that's paused.
   */
  app.put<{ Params: { id: string } }>("/events/:id/kept", async (req) => {
    const { keep } = z.object({ keep: keepInput }).parse(req.body);
    if (!z.string().uuid().safeParse(req.params.id).success) throw notFound();
    const [e] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, req.params.id));
    if (!e) throw notFound();
    const m = await requireMember(db, e.relationshipId, req.user.id);
    if (!canManage(m.role)) throw forbidden("only a Dominant can choose which tasks stay on");
    if (e.pauseStatus !== "approved") throw new HttpError(409, "tasks aren't paused during this plan");
    const kept = await ownTasks(e.relationshipId, keep);
    const keptIds = kept.map((t) => t.id);
    const same = keptIds.length === e.keptSeriesIds.length && keptIds.every((id) => e.keptSeriesIds.includes(id));
    await db
      .update(calendarEvents)
      .set({ keptSeriesIds: keptIds, updatedAt: deps.now() })
      .where(e.seriesId ? and(eq(calendarEvents.seriesId, e.seriesId), eq(calendarEvents.pauseStatus, "approved")) : eq(calendarEvents.id, e.id));
    if (!same && e.authorId !== req.user.id) {
      const name = req.user.displayName;
      const body = (plan: string) => (kept.length ? `${name} kept ${keptWords(kept)} on during ${plan}` : `${name} skipped all your tasks during ${plan}`);
      const push = { title: "Fealty", body: body("your plan"), data: { type: "event_changed", eventId: e.id }, tag: planTag(e) };
      await sendWithWords(db, notifier, [e.authorId], push, { ...push, body: body(e.title) });
    }
    const [updated] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, e.id));
    return withConflicts(updated!);
  });
};
