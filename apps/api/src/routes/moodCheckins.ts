import { MOOD_CHANGE_MINUTES, MOOD_EARLY_MINUTES, MOOD_WORDS, MOODS, ENERGIES, feelingLine, moodAlertWordsInput, moodAlertsInput, moodWordsInput, uniqueWords, moodCheckinChange, moodReplyInput, moodCheckinInput, moodCheckinSettingInput, type MoodCheckin, type MoodCheckins, type MoodCheckinSetting } from "@obey/contracts";
import { and, desc, eq, gte } from "drizzle-orm";
import { DateTime } from "luxon";
import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.js";
import type { Db } from "../db/index.js";
import { memberships, moodCheckinSettings, moodCheckins, relationships } from "../db/schema.js";
import { forbidden, notFound } from "../errors.js";
import { canManage, requestScope, requireMember } from "../services/access.js";
import { sendWithWords, type Notifier } from "../notify.js";

/**
 * Mood check-ins (round 3, Jake approved the boards 2026-12-31): a per-dynamic setting for one member, at the times they
 * pick, or a Dominant picks for their submissive (then only that Dominant changes it). Not a task: nothing is missed,
 * earned or counted. Each answer is a mood and, if asked, an energy, plus an optional word; the partner always sees it.
 * A low mood (1 or 2) waits in the partner's Needs you until they reply or mark it seen; low energy alone doesn't.
 */

type Row = typeof moodCheckinSettings.$inferSelect;
type Answer = typeof moodCheckins.$inferSelect;

/** "YYYY-MM-DD", "HH:MM" and the weekday (0 = Sunday) of `at` in `zone`. */
export function localParts(at: Date, zone: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday!);
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, weekday };
}

const safeZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return "UTC";
  }
};

/** How long a check-in stays open at most; the next time closes it sooner. */
export const OPEN_MINUTES = 180;

const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/**
 * The check-in that's open now, if any: each time opens at its time and stays open until the next one or for three
 * hours, whichever comes first, then it's gone (unanswered, never missed, no catching up). A late evening one keeps its
 * hours past midnight and is filed under the day it was asked. Times in `skip` (added after they'd come) aren't asked.
 */
export function dueSlot(s: Pick<Row, "times" | "days" | "timezone"> & { skip?: string[] | null }, now: Date): { date: string; slot: string; closesAt: Date } | null {
  const here = DateTime.fromJSDate(now).setZone(safeZone(s.timezone));
  const nowMin = here.hour * 60 + here.minute;
  const times = [...new Set(s.times)].sort();
  if (!times.length) return null;
  const asks = (day: DateTime) => !s.days || s.days.includes(day.weekday % 7);
  // Today's times, then yesterday's (only a late one can still be open).
  for (const [day, offset] of [[here, 0], [here.minus({ days: 1 }), 1440]] as const) {
    if (!asks(day)) continue;
    const at = nowMin + offset;
    for (let i = times.length - 1; i >= 0; i--) {
      const start = minutesOf(times[i]!);
      if (start > at) continue;
      // The next time: later the same day, or the first one the next day if that day asks too.
      const next = i + 1 < times.length ? minutesOf(times[i + 1]!) : asks(day.plus({ days: 1 })) ? minutesOf(times[0]!) + 1440 : Infinity;
      const end = Math.min(next, start + OPEN_MINUTES);
      if (at >= end) break;
      const date = day.toFormat("yyyy-MM-dd");
      if (s.skip?.includes(`${date} ${times[i]}`)) return null;
      return { date, slot: times[i]!, closesAt: new Date(now.getTime() + (end - at) * 60_000 - here.second * 1000) };
    }
  }
  return null;
}

/**
 * The next check-in that starts within [minutes] from [now], if any: an answer given then counts as that one (Jake,
 * Jan 1 2027: an 11:45 update shouldn't be followed by a noon ask).
 */
export function earlySlot(s: Pick<Row, "times" | "days" | "timezone"> & { skip?: string[] | null }, now: Date, minutes: number): { date: string; slot: string } | null {
  const here = DateTime.fromJSDate(now).setZone(safeZone(s.timezone));
  const nowMin = here.hour * 60 + here.minute;
  const times = [...new Set(s.times)].sort();
  for (const [day, offset] of [[here, 0], [here.plus({ days: 1 }), 1440]] as const) {
    if (s.days && !s.days.includes(day.weekday % 7)) continue;
    for (const t of times) {
      const until = minutesOf(t) + offset - nowMin;
      if (until <= 0 || until > minutes) continue;
      const date = day.toFormat("yyyy-MM-dd");
      if (s.skip?.includes(`${date} ${t}`)) return null;
      return { date, slot: t };
    }
  }
  return null;
}

/** When the next check-in after [now] is asked, within a week; times in `skip` aren't asked. */
export function nextSlotAt(s: Pick<Row, "times" | "days" | "timezone"> & { skip?: string[] | null }, now: Date): Date | null {
  const here = DateTime.fromJSDate(now).setZone(safeZone(s.timezone));
  const times = [...new Set(s.times)].sort();
  for (let d = 0; d <= 7; d++) {
    const day = here.plus({ days: d });
    if (s.days && !s.days.includes(day.weekday % 7)) continue;
    const date = day.toFormat("yyyy-MM-dd");
    for (const t of times) {
      const at = day.set({ hour: Number(t.slice(0, 2)), minute: Number(t.slice(3, 5)), second: 0, millisecond: 0 });
      if (at <= here || s.skip?.includes(`${date} ${t}`)) continue;
      return at.toJSDate();
    }
  }
  return null;
}

const settingDto = (r: Row): MoodCheckinSetting => ({
  userId: r.userId,
  on: true,
  times: [...r.times].sort(),
  days: r.days ?? null,
  energy: r.energy,
  setBy: r.setBy,
  timezone: r.timezone,
  // Whose clock the times follow: theirs once their own app has reported it, else the Dominant's who set it up.
  zoneOf: r.ownZone ? r.userId : (r.setBy ?? r.userId),
  open: null,
  openAnswered: false,
  nextAt: null,
});

/** A valid IANA zone, or null. */
const validZone = (zone: unknown) => (typeof zone === "string" && zone && safeZone(zone) === zone ? zone : null);

/** A partner's answer that waits in my Needs you: a low mood, or a word I asked to be told about (Jake, Jan 2 2027). */
export const flaggedFor = (a: Pick<Answer, "userId" | "mood" | "words">, viewer: { userId: string; alertWords: string[] } | null) =>
  !!viewer &&
  a.userId !== viewer.userId &&
  (a.mood <= 2 || a.words.some((w) => viewer.alertWords.some((x) => x.toLowerCase() === w.toLowerCase())));

/** The words that made it flagged for me, for the push ("feeling overwhelmed"). */
const alertHits = (a: Pick<Answer, "words">, alertWords: string[]) => a.words.filter((w) => alertWords.some((x) => x.toLowerCase() === w.toLowerCase()));

const answerDto = (a: Answer, viewer: { userId: string; alertWords: string[] } | null = null): MoodCheckin => ({
  id: a.id,
  userId: a.userId,
  slot: a.slot,
  date: a.date,
  mood: a.mood,
  energy: a.energy,
  words: a.words,
  note: a.note,
  createdAt: a.createdAt.toISOString(),
  seen: !!a.seenAt,
  flagged: flaggedFor(a, viewer),
  reply: a.reply,
  replyBy: a.replyBy,
});

/** "Morning", "Afternoon" or "Evening" for a time. */
export const partOfDay = (slot: string) => (slot < "12:00" ? "Morning" : slot < "17:00" ? "Afternoon" : "Evening");

export const moodCheckinRoutes = (deps: Deps) => async (app: FastifyInstance) => {
  const { db, notifier } = deps;

  const settingsOf = (relationshipId: string) => db.select().from(moodCheckinSettings).where(eq(moodCheckinSettings.relationshipId, relationshipId));

  /**
   * The times follow the clock of the person being asked, travel included: their own app reports its zone when it
   * loads or answers, and that replaces whatever was saved (at first, the Dominant's who set it up).
   */
  async function adoptZone(setting: Row | undefined, zone: unknown): Promise<Row | undefined> {
    const z = validZone(zone);
    if (!setting || !z || (setting.ownZone && setting.timezone === z)) return setting;
    const moved = { ...setting, timezone: z, ownZone: true };
    // Whatever time has already passed in the new zone today doesn't fire on arrival.
    const slot = dueSlot(moved, deps.now());
    const lastSent = setting.timezone === z ? setting.lastSent : slot ? `${slot.date} ${slot.slot}` : setting.lastSent;
    const [row] = await db
      .update(moodCheckinSettings)
      .set({ timezone: z, ownZone: true, lastSent })
      .where(and(eq(moodCheckinSettings.relationshipId, setting.relationshipId), eq(moodCheckinSettings.userId, setting.userId)))
      .returning();
    return row ?? setting;
  }

  app.get<{ Params: { id: string }; Querystring: { days?: string; zone?: string } }>("/relationships/:id/mood-checkins", async (req): Promise<MoodCheckins> => {
    const relationshipId = req.params.id;
    await requireMember(db, relationshipId, req.user.id);
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 400);
    let settings = await settingsOf(relationshipId);
    const own = settings.find((s) => s.userId === req.user.id);
    if (own && req.query.zone && !requestScope.getStore()?.ai) {
      const moved = await adoptZone(own, req.query.zone);
      if (moved !== own) settings = settings.map((s) => (s === own ? moved! : s));
    }
    const recent = await db
      .select()
      .from(moodCheckins)
      .where(and(eq(moodCheckins.relationshipId, relationshipId), gte(moodCheckins.createdAt, new Date(deps.now().getTime() - days * 86_400_000))))
      .orderBy(desc(moodCheckins.createdAt));
    const mine = settings.find((s) => s.userId === req.user.id);
    const slot = mine ? dueSlot(mine, deps.now()) : null;
    const answered = slot && recent.some((a) => a.userId === req.user.id && a.date === slot.date && a.slot === slot.slot);
    const members = await db
      .select({ userId: memberships.userId, alerts: memberships.moodAlerts, words: memberships.moodWords, alertWords: memberships.moodAlertWords })
      .from(memberships)
      .where(eq(memberships.relationshipId, relationshipId));
    const me = members.find((m) => m.userId === req.user.id);
    const viewer = { userId: req.user.id, alertWords: me?.alertWords ?? [] };
    const now = deps.now();
    const withAsks = settings.map((s): MoodCheckinSetting => {
      const open = dueSlot(s, now);
      const next = nextSlotAt(s, now);
      return {
        ...settingDto(s),
        open: open?.slot ?? null,
        openAnswered: !!open && recent.some((a) => a.userId === s.userId && a.date === open.date && a.slot === open.slot),
        nextAt: next?.toISOString() ?? null,
      };
    });
    return {
      settings: withAsks,
      alerts: me?.alerts ?? "all",
      due: slot && !answered ? slot.slot : null,
      recent: recent.map((a) => answerDto(a, viewer)),
      words: Object.fromEntries(members.map((m) => [m.userId, m.words ?? [...MOOD_WORDS]])),
      alertWords: viewer.alertWords,
    };
  });

  /** Turning it on or off for someone: themselves, or a Dominant for their submissive. */
  app.put<{ Params: { id: string; userId: string } }>("/relationships/:id/mood-checkins/settings/:userId", async (req): Promise<MoodCheckinSetting> => {
    const { id: relationshipId, userId } = req.params;
    if (requestScope.getStore()?.ai) throw forbidden("check-ins are set in the app");
    const me = await requireMember(db, relationshipId, req.user.id);
    const [them] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.relationshipId, relationshipId), eq(memberships.userId, userId)));
    if (!them) throw notFound();
    const own = userId === req.user.id;
    const [current] = await db
      .select()
      .from(moodCheckinSettings)
      .where(and(eq(moodCheckinSettings.relationshipId, relationshipId), eq(moodCheckinSettings.userId, userId)));
    if (!own && !(canManage(me.role) && them.role === "submissive")) throw forbidden("only a Dominant can set this for their submissive");
    // A Dominant's choice for their submissive stands until a Dominant changes it.
    if (own && current?.setBy && current.setBy !== req.user.id) throw forbidden(`only a Dominant can change this`);
    const input = moodCheckinSettingInput.parse(req.body);
    if (!input.on) {
      await db.delete(moodCheckinSettings).where(and(eq(moodCheckinSettings.relationshipId, relationshipId), eq(moodCheckinSettings.userId, userId)));
      return { userId, on: false, times: [], days: null, energy: true, setBy: null, timezone: null, zoneOf: null, open: null, openAnswered: false, nextAt: null };
    }
    const times = [...new Set(input.times)].sort();
    // A time that has already passed today doesn't fire on saving.
    const values = {
      times,
      days: input.days ?? null,
      energy: input.energy,
      // Their own app's zone when they set it themselves; a Dominant's zone only until theirs is known.
      timezone: own ? safeZone(input.timezone) : current?.ownZone ? current.timezone : safeZone(input.timezone),
      ownZone: own || (current?.ownZone ?? false),
      setBy: own ? null : req.user.id,
      updatedAt: deps.now(),
    };
    const zone = values.timezone;
    // A time added (or turned on) after it has already come isn't asked that day; one that was already there stays.
    const recent = DateTime.fromJSDate(deps.now()).setZone(zone).minus({ days: 1 }).toFormat("yyyy-MM-dd");
    const kept = (current?.skip ?? []).filter((k) => k >= recent);
    const open = dueSlot({ ...values, skip: kept }, deps.now());
    const isNew = open && !(current?.times ?? []).includes(open.slot);
    const skip = isNew ? [...kept, `${open.date} ${open.slot}`] : kept;
    const slot = open;
    const lastSent = slot ? `${slot.date} ${slot.slot}` : (current?.lastSent ?? null);
    const [row] = await db
      .insert(moodCheckinSettings)
      .values({ relationshipId, userId, ...values, skip, lastSent })
      .onConflictDoUpdate({ target: [moodCheckinSettings.relationshipId, moodCheckinSettings.userId], set: { ...values, skip, lastSent } })
      .returning();
    // Only when it goes from off to on, not on every change of time or day.
    if (!own && !current) {
      await notifier.send([userId], {
        title: "Fealty",
        body: `${req.user.displayName} turned on mood check-ins for you`,
        data: { type: "mood_checkin_setting", relationshipId },
      });
    }
    return settingDto(row!);
  });

  app.post<{ Params: { id: string } }>("/relationships/:id/mood-checkins", async (req, reply): Promise<MoodCheckin> => {
    const relationshipId = req.params.id;
    await requireMember(db, relationshipId, req.user.id);
    const input = moodCheckinInput.parse(req.body);
    const [saved] = await db
      .select()
      .from(moodCheckinSettings)
      .where(and(eq(moodCheckinSettings.relationshipId, relationshipId), eq(moodCheckinSettings.userId, req.user.id)));
    const setting = requestScope.getStore()?.ai ? saved : await adoptZone(saved, input.timezone);
    const zone = safeZone(setting?.timezone ?? input.timezone);
    const due = setting ? dueSlot(setting, deps.now()) : null;
    const answered = async (c: { date: string; slot: string }) =>
      (
        await db
          .select({ id: moodCheckins.id })
          .from(moodCheckins)
          .where(and(eq(moodCheckins.relationshipId, relationshipId), eq(moodCheckins.userId, req.user.id), eq(moodCheckins.date, c.date), eq(moodCheckins.slot, c.slot)))
          .limit(1)
      ).length > 0;
    // Filed under a check-in only while that one is open; an answer from an old notification still saves, unfiled.
    // One given any time (the mood icon on Today) just before a check-in counts as that one.
    let filed: { date: string; slot: string } | null = due && (!input.slot || input.slot === due.slot) ? due : null;
    if (!filed && !input.slot && setting) {
      const early = earlySlot(setting, deps.now(), MOOD_EARLY_MINUTES);
      if (early && !(await answered(early))) filed = early;
    }
    const slot = filed?.slot ?? null;
    const date = filed?.date ?? localParts(deps.now(), zone).date;
    const [row] = await db
      .insert(moodCheckins)
      .values({ relationshipId, userId: req.user.id, createdAt: deps.now(), slot, date, mood: input.mood, energy: setting?.energy === false ? null : input.energy, words: uniqueWords(input.words), note: input.note || null })
      .returning();
    await tellPartners(relationshipId, req.user, row!, null);
    reply.status(201);
    return answerDto(row!);
  });

  /**
   * Changing my own answer while it's still on Today (an hour). The partner sees the new one; a low mood that isn't low
   * any more leaves their Needs you, and one that becomes low joins it (with the same push as a new low answer).
   */
  /** When I'm told my partner answered: every check-in, only when low, or off. My own setting, for this dynamic. */
  app.put<{ Params: { id: string } }>("/relationships/:id/mood-checkins/alerts", async (req) => {
    const { id: relationshipId } = req.params;
    await requireMember(db, relationshipId, req.user.id);
    const { alerts } = moodAlertsInput.parse(req.body);
    await db.update(memberships).set({ moodAlerts: alerts }).where(and(eq(memberships.relationshipId, relationshipId), eq(memberships.userId, req.user.id)));
    return { alerts };
  });

  /** My own feeling words to pick from (Jake, Jan 2 2027: each person hides or adds their own). */
  app.put<{ Params: { id: string } }>("/relationships/:id/mood-checkins/words", async (req) => {
    const { id: relationshipId } = req.params;
    await requireMember(db, relationshipId, req.user.id);
    const words = uniqueWords(moodWordsInput.parse(req.body).words);
    await db.update(memberships).set({ moodWords: words }).where(and(eq(memberships.relationshipId, relationshipId), eq(memberships.userId, req.user.id)));
    return { words };
  });

  /**
   * The partner's words that always tell me and wait in my Needs you, like a low mood. The Dominant's choice (Jake,
   * Jan 2 2027: "This is for the Dom to decide, not the sub"); the submissive isn't told which.
   */
  app.put<{ Params: { id: string } }>("/relationships/:id/mood-checkins/alert-words", async (req) => {
    const { id: relationshipId } = req.params;
    const me = await requireMember(db, relationshipId, req.user.id);
    if (!canManage(me.role)) throw forbidden("only a Dominant chooses these");
    const words = uniqueWords(moodAlertWordsInput.parse(req.body).words);
    await db.update(memberships).set({ moodAlertWords: words }).where(and(eq(memberships.relationshipId, relationshipId), eq(memberships.userId, req.user.id)));
    return { words };
  });

  /**
   * Tells the partners about an answer, each by their own setting (Jake, Jan 1 2027). A low mood always does, as one
   * push. A changed answer ([before]) replaces the earlier push through the shared tag, and also goes to anyone who got
   * the first one, so what's on their phone stays true. The lock screen shows the answer only with "Show your
   * partner's words" on; otherwise it just says they checked in. Tapping opens the Mood page.
   */
  async function tellPartners(
    relationshipId: string,
    me: { id: string; displayName: string },
    row: typeof moodCheckins.$inferSelect,
    before: typeof moodCheckins.$inferSelect | null,
  ) {
    const others = (
      await db
        .select({ userId: memberships.userId, alerts: memberships.moodAlerts, alertWords: memberships.moodAlertWords })
        .from(memberships)
        .where(eq(memberships.relationshipId, relationshipId))
    ).filter((m) => m.userId !== me.id);
    // A low mood, or one of their alert words, always tells them (Jake, Jan 2 2027).
    const told = (a: Answer, m: (typeof others)[number]) =>
      flaggedFor(a, m) || m.alerts === "all" || (m.alerts === "low" && a.energy != null && a.energy <= 2);
    const to = others.filter((m) => told(row, m) || (before != null && told(before, m)));
    if (!to.length) return;
    const low = row.mood <= 2;
    // With words on: who, then mood and energy by name (an Okay energy too), the feeling words, then the note.
    const answer = `Mood: ${MOODS[row.mood - 1]}` + (row.energy != null ? ` · Energy: ${ENERGIES[row.energy - 1]}` : "");
    // Grouped by what the lock screen says, so an alert word can lead for the one who chose it.
    const groups = new Map<string, string[]>();
    for (const m of to) {
      const hits = low ? [] : alertHits(row, m.alertWords);
      const lead = low ? `${me.displayName} is feeling low` : hits.length ? `${me.displayName} is feeling ${feelingLine(hits).toLowerCase()}` : `${me.displayName} checked in`;
      groups.set(lead, [...(groups.get(lead) ?? []), m.userId]);
    }
    for (const [lead, ids] of groups) {
      const push = {
        title: "Fealty",
        // The words themselves stay off the lock screen unless "Show your partner's words" is on.
        body: low ? lead : `${me.displayName} checked in`,
        tag: `mood-${row.id}`,
        data: { type: low ? "mood_low" : "mood_answer", relationshipId, checkinId: row.id },
      };
      const words = [lead, answer, row.words.length > 0 && feelingLine(row.words), row.note && `“${row.note}”`].filter(Boolean).join("\n");
      await sendWithWords(db, notifier, ids, push, { ...push, body: words });
    }
  }

  app.patch<{ Params: { id: string; checkinId: string } }>("/relationships/:id/mood-checkins/:checkinId", async (req): Promise<MoodCheckin> => {
    const { id: relationshipId, checkinId } = req.params;
    await requireMember(db, relationshipId, req.user.id);
    const input = moodCheckinChange.parse(req.body);
    const [a] = await db
      .select()
      .from(moodCheckins)
      .where(and(eq(moodCheckins.id, checkinId), eq(moodCheckins.relationshipId, relationshipId)));
    if (!a) throw notFound();
    if (a.userId !== req.user.id) throw forbidden("only your own answer can be changed");
    if (deps.now().getTime() - a.createdAt.getTime() > MOOD_CHANGE_MINUTES * 60_000) throw forbidden("it's too late to change this one");
    const [setting] = await db
      .select()
      .from(moodCheckinSettings)
      .where(and(eq(moodCheckinSettings.relationshipId, relationshipId), eq(moodCheckinSettings.userId, req.user.id)));
    const words = input.words ? uniqueWords(input.words) : a.words;
    // Newly waiting in someone's Needs you (low now, or a new alert word): it asks them again, even if seen before.
    const watchers = await db
      .select({ userId: memberships.userId, alertWords: memberships.moodAlertWords })
      .from(memberships)
      .where(eq(memberships.relationshipId, relationshipId));
    const becameLow = watchers.some((w) => flaggedFor({ ...a, mood: input.mood, words }, w) && !flaggedFor(a, w));
    const [row] = await db
      .update(moodCheckins)
      .set({
        mood: input.mood,
        energy: setting?.energy === false || a.energy === null && !setting ? null : input.energy,
        words,
        note: input.note || null,
        // Newly low: it asks the partner again, even if they'd seen the earlier answer.
        ...(becameLow && { seenAt: null }),
      })
      .where(eq(moodCheckins.id, checkinId))
      .returning();
    await tellPartners(relationshipId, req.user, row!, a);
    return answerDto(row!);
  });

  /** A partner saw a low one (Seen, or after replying). */
  app.post<{ Params: { id: string; checkinId: string } }>("/relationships/:id/mood-checkins/:checkinId/seen", async (req): Promise<MoodCheckin> => {
    const { id: relationshipId, checkinId } = req.params;
    await requireMember(db, relationshipId, req.user.id);
    const [a] = await db
      .select()
      .from(moodCheckins)
      .where(and(eq(moodCheckins.id, checkinId), eq(moodCheckins.relationshipId, relationshipId)));
    if (!a) throw notFound();
    if (a.userId === req.user.id) throw forbidden("that's your own check-in");
    const [row] = await db.update(moodCheckins).set({ seenAt: a.seenAt ?? deps.now() }).where(eq(moodCheckins.id, checkinId)).returning();
    return answerDto(row!);
  });
};

/** The reply route sits apart so it can use the sender's name in the push. */
export const moodReplyRoutes = (deps: Deps) => async (app: FastifyInstance) => {
  const { db, notifier } = deps;
  app.post<{ Params: { id: string; checkinId: string } }>("/relationships/:id/mood-checkins/:checkinId/reply", async (req): Promise<MoodCheckin> => {
    const { id: relationshipId, checkinId } = req.params;
    await requireMember(db, relationshipId, req.user.id);
    const text = moodReplyInput.parse(req.body).text;
    const [a] = await db
      .select()
      .from(moodCheckins)
      .where(and(eq(moodCheckins.id, checkinId), eq(moodCheckins.relationshipId, relationshipId)));
    if (!a) throw notFound();
    if (a.userId === req.user.id) throw forbidden("that's your own check-in");
    const [row] = await db
      .update(moodCheckins)
      .set({ seenAt: a.seenAt ?? deps.now(), reply: text, replyBy: req.user.id })
      .where(eq(moodCheckins.id, checkinId))
      .returning();
    await sendWithWords(
      db,
      notifier,
      [a.userId],
      { title: "Fealty", body: `${req.user.displayName} replied to your check-in`, data: { type: "mood_reply", relationshipId } },
      { title: req.user.displayName, body: text, data: { type: "mood_reply", relationshipId } },
    );
    return answerDto(row!);
  });
};

/** The worker's pass: each check-in time that has come and hasn't been sent yet gets one push. */
export async function sendMoodCheckins(db: Db, notifier: Notifier, now: Date) {
  const rows = await db
    .select({ s: moodCheckinSettings, endedAt: relationships.endedAt })
    .from(moodCheckinSettings)
    .innerJoin(relationships, eq(relationships.id, moodCheckinSettings.relationshipId));
  let sent = 0;
  for (const { s, endedAt } of rows) {
    if (endedAt) continue;
    const slot = dueSlot(s, now);
    if (!slot) continue;
    const key = `${slot.date} ${slot.slot}`;
    if (s.lastSent && s.lastSent >= key) continue;
    // Claim it first, so two workers never both send.
    const claimed = await db
      .update(moodCheckinSettings)
      .set({ lastSent: key })
      .where(and(eq(moodCheckinSettings.relationshipId, s.relationshipId), eq(moodCheckinSettings.userId, s.userId), s.lastSent ? eq(moodCheckinSettings.lastSent, s.lastSent) : undefined))
      .returning();
    // A worker that was down sends only while the check-in is still open (dueSlot's window), never a stale one.
    if (!claimed.length) continue;
    // Answered already, just before its time: nothing to ask.
    const [early] = await db
      .select({ id: moodCheckins.id })
      .from(moodCheckins)
      .where(and(eq(moodCheckins.relationshipId, s.relationshipId), eq(moodCheckins.userId, s.userId), eq(moodCheckins.date, slot.date), eq(moodCheckins.slot, slot.slot)))
      .limit(1);
    if (early) continue;
    await notifier.send([s.userId], {
      title: "How are you feeling?",
      body: `${partOfDay(slot.slot)} check-in`,
      // The phone takes the reminder away when the check-in closes.
      data: { type: "mood_checkin", relationshipId: s.relationshipId, slot: slot.slot, energy: s.energy ? "1" : "0", closesAt: slot.closesAt.toISOString() },
    });
    sent++;
  }
  return sent;
}

