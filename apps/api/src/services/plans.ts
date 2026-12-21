import { and, eq, gt, gte, lte, or, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import { dueInstant, localDate, shiftLocal } from "@obey/recurrence";
import type { PlanRepeat } from "@obey/contracts";
import type { Tx } from "../db/index.js";
import { calendarEvents } from "../db/schema.js";
import { HttpError } from "../errors.js";

/** The most plans one repeating plan can make. */
export const MAX_REPEATS = 120;

const STEP: Record<PlanRepeat["every"], { days?: number; months?: number }> = {
  day: { days: 1 },
  week: { days: 7 },
  "2weeks": { days: 14 },
  month: { months: 1 },
};

/**
 * Every start and end of a repeating plan, through the end of [repeat.until] in [repeat.timezone]. Each step counts
 * from the first plan, so a plan on the 31st lands on the last day of shorter months and comes back after.
 */
export function repeatsOf(
  startsAt: Date,
  endsAt: Date,
  repeat: PlanRepeat,
  days: { startDate: string; endDate: string } | null = null,
): { startsAt: Date; endsAt: Date; startDate: string | null; endDate: string | null }[] {
  const zone = repeat.timezone;
  if (!DateTime.local().setZone(zone).isValid) throw new HttpError(400, `unknown timezone ${zone}`);
  if (repeat.until < (days?.startDate ?? localDate(startsAt, zone))) throw new HttpError(400, "a repeating plan has to end on or after its first day");
  const last = dueInstant(repeat.until, null, zone);
  const step = STEP[repeat.every];
  const out: { startsAt: Date; endsAt: Date; startDate: string | null; endDate: string | null }[] = [];
  for (let k = 0; ; k++) {
    const by = { days: (step.days ?? 0) * k, months: (step.months ?? 0) * k };
    const s = shiftLocal(startsAt, by, zone);
    // An all-day plan repeats by its dates, so it stays on its days whatever zone its midnights were read in.
    const first = days ? shiftDate(days.startDate, by) : null;
    if (first ? first > repeat.until : s > last) break;
    if (out.length === MAX_REPEATS) throw new HttpError(400, `that makes more than ${MAX_REPEATS} plans; pick an earlier end`);
    out.push({ startsAt: s, endsAt: shiftLocal(endsAt, by, zone), startDate: first, endDate: days ? shiftDate(days.endDate, by) : null });
  }
  return out;
}

/** A plain date moved by whole days or months; the 31st lands on the last day of a shorter month. */
export function shiftDate(day: string, by: { days?: number; months?: number }): string {
  return DateTime.fromISO(day, { zone: "UTC" }).plus({ days: by.days ?? 0, months: by.months ?? 0 }).toISODate()!;
}

/** Whole days from [from] to [to], both plain dates. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/**
 * The days an all-day plan sent as times covers (from older apps and AI tools): its start is a local midnight, so
 * read it in the first of [zones] where it is one; failing that, half a day in lands inside the first day for any
 * zone from UTC-12 to UTC+12.
 */
export function allDayDates(startsAt: Date, endsAt: Date, zones: (string | null | undefined)[]): { startDate: string; endDate: string } {
  for (const zone of zones) {
    if (!zone) continue;
    const s = DateTime.fromJSDate(startsAt, { zone });
    if (!s.isValid || s.hour !== 0 || s.minute !== 0) continue;
    const endDate = localDate(new Date(endsAt.getTime() - 1), zone);
    return { startDate: s.toISODate()!, endDate: endDate < s.toISODate()! ? s.toISODate()! : endDate };
  }
  const half = 12 * 3_600_000;
  const startDate = new Date(startsAt.getTime() + half).toISOString().slice(0, 10);
  const endDate = shiftDate(new Date(endsAt.getTime() + half).toISOString().slice(0, 10), { days: -1 });
  return { startDate, endDate: endDate < startDate ? startDate : endDate };
}

/**
 * Whether a plan with approved paused tasks covered [at] for [userId]'s task [seriesId]: one they made, or one they're
 * in on, unless a Dominant kept that task on. An all-day plan covers the whole of its days where the task is, read in
 * the task's own [zone].
 */
export async function planSkippedAt(db: Tx, relationshipId: string, userId: string, seriesId: string, at: Date, zone: string): Promise<boolean> {
  const day = localDate(at, zone);
  const [row] = await db
    .select({ id: calendarEvents.id })
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.relationshipId, relationshipId),
        eq(calendarEvents.pauseStatus, "approved"),
        or(
          and(eq(calendarEvents.allDay, false), lte(calendarEvents.startsAt, at), gt(calendarEvents.endsAt, at)),
          and(eq(calendarEvents.allDay, true), lte(calendarEvents.startDate, day), gte(calendarEvents.endDate, day)),
        ),
        or(eq(calendarEvents.authorId, userId), eq(calendarEvents.withPartner, true)),
        sql`not (${calendarEvents.keptSeriesIds} @> ${JSON.stringify([seriesId])}::jsonb)`,
      ),
    )
    .limit(1);
  return !!row;
}

type SkippingPlan = Pick<
  typeof calendarEvents.$inferSelect,
  "authorId" | "withPartner" | "allDay" | "startsAt" | "endsAt" | "startDate" | "endDate" | "keptSeriesIds"
>;

/** Plans that skip tasks (approved) overlapping [from, to), for leaving those tasks out of lists. */
export async function skippingPlans(db: Tx, relationshipId: string, from: Date, to: Date): Promise<SkippingPlan[]> {
  return db
    .select({
      authorId: calendarEvents.authorId,
      withPartner: calendarEvents.withPartner,
      allDay: calendarEvents.allDay,
      startsAt: calendarEvents.startsAt,
      endsAt: calendarEvents.endsAt,
      startDate: calendarEvents.startDate,
      endDate: calendarEvents.endDate,
      keptSeriesIds: calendarEvents.keptSeriesIds,
    })
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.relationshipId, relationshipId),
        eq(calendarEvents.pauseStatus, "approved"),
        lte(calendarEvents.startsAt, to),
        gt(calendarEvents.endsAt, new Date(from.getTime() - 2 * 86_400_000)),
      ),
    );
}

/** Whether one of [plans] skips a task due at [at]: the same test as planSkippedAt, without a query per task. */
export function skippedByPlans(plans: SkippingPlan[], userId: string, seriesId: string, at: Date, zone: string): boolean {
  const day = localDate(at, zone);
  return plans.some(
    (e) =>
      (e.authorId === userId || e.withPartner) &&
      !e.keptSeriesIds.includes(seriesId) &&
      (e.allDay && e.startDate && e.endDate ? e.startDate <= day && e.endDate >= day : !e.allDay && e.startsAt <= at && e.endsAt > at),
  );
}
