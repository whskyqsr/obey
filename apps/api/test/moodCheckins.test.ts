import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runJobs } from "../src/jobs.js";
import { eq } from "drizzle-orm";
import { users } from "../src/db/schema.js";
import { setup } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(async () => ctx.close());

const opts = { materializeDays: 14, reminderLeadMinutes: 30 };
const pushesTo = (userId: string, from: number) => ctx.notifier.sent.slice(from).filter((s) => s.userIds.includes(userId)).map((s) => s.push);

describe("mood check-ins", () => {
  it("a Dominant turns them on for their submissive, who can't change them; each time pushes once", async () => {
    ctx.clock.now = new Date("2026-12-29T13:00:00Z"); // 8:00 in New York
    const { dom, sub, relId, domId, subId } = await ctx.pair();
    const set = await dom.put(`/relationships/${relId}/mood-checkins/settings/${subId}`, { on: true, times: ["21:00", "09:00"], timezone: "America/New_York" });
    expect(set.body).toMatchObject({ userId: subId, on: true, times: ["09:00", "21:00"], energy: true, setBy: domId });
    expect((await sub.put(`/relationships/${relId}/mood-checkins/settings/${subId}`, { on: false, timezone: "America/New_York" })).status).toBe(403);
    // A submissive can't set one for their Dominant.
    expect((await sub.put(`/relationships/${relId}/mood-checkins/settings/${domId}`, { on: true, timezone: "America/New_York" })).status).toBe(403);
    expect((await sub.get(`/relationships/${relId}/mood-checkins`)).body.due).toBeNull();

    const before = ctx.notifier.sent.length;
    ctx.clock.now = new Date("2026-12-29T14:05:00Z"); // 9:05
    await runJobs(ctx.db, ctx.notifier, ctx.clock.now, opts);
    await runJobs(ctx.db, ctx.notifier, ctx.clock.now, opts);
    const asks = pushesTo(subId, before).filter((p) => p.data?.type === "mood_checkin");
    expect(asks).toHaveLength(1);
    expect(asks[0]).toMatchObject({ title: "How are you feeling?", body: "Morning check-in", data: { slot: "09:00", energy: "1" } });
    expect((await sub.get(`/relationships/${relId}/mood-checkins`)).body.due).toBe("09:00");
  });

  it("answers show for both; a low mood waits for the partner, who can reply", async () => {
    ctx.clock.now = new Date("2026-12-29T13:00:00Z");
    const { dom, sub, relId, domId, subId } = await ctx.pair();
    await dom.put(`/relationships/${relId}/mood-checkins/settings/${subId}`, { on: true, times: ["09:00"], timezone: "America/New_York" });
    ctx.clock.now = new Date("2026-12-29T14:05:00Z");
    const good = await sub.post(`/relationships/${relId}/mood-checkins`, { mood: 4, energy: 2, timezone: "America/New_York" });
    expect(good.body).toMatchObject({ slot: "09:00", date: "2026-12-29", mood: 4, energy: 2, seen: false });
    expect((await sub.get(`/relationships/${relId}/mood-checkins`)).body.due).toBeNull();

    const before = ctx.notifier.sent.length;
    const low = await sub.post(`/relationships/${relId}/mood-checkins`, { mood: 1, energy: 1, note: "Long day", timezone: "America/New_York" });
    expect(pushesTo(domId, before)[0]?.body).toMatch(/feeling low/);
    const seen = await dom.get(`/relationships/${relId}/mood-checkins`);
    expect(seen.body.recent.map((a: { mood: number }) => a.mood)).toEqual([1, 4]);
    expect((await sub.post(`/relationships/${relId}/mood-checkins/${low.body.id}/seen`)).status).toBe(403);
    const replied = await dom.post(`/relationships/${relId}/mood-checkins/${low.body.id}/reply`, { text: "Call me?" });
    expect(replied.body).toMatchObject({ seen: true, reply: "Call me?", replyBy: domId });
    const moods = (await dom.get(`/relationships/${relId}/moods`)).body as { mood: number; energy: number | null; title: string }[];
    expect(moods.filter((m) => m.title === "Morning check-in").map((m) => [m.mood, m.energy])).toEqual([
      [4, 2],
      [1, 1],
    ]);
  });

  it("the times follow the submissive's own clock once their app reports it; the 'turned on' push goes once", async () => {
    ctx.clock.now = new Date("2026-12-29T13:00:00Z"); // 8:00 in New York, 5:00 in Los Angeles
    const { dom, sub, relId, domId, subId } = await ctx.pair();
    const before = ctx.notifier.sent.length;
    const turnedOn = () => pushesTo(subId, before).filter((p) => p.data?.type === "mood_checkin_setting");
    const put = (times: string[]) => dom.put(`/relationships/${relId}/mood-checkins/settings/${subId}`, { on: true, times, timezone: "America/New_York" });
    expect((await put(["09:00"])).body).toMatchObject({ timezone: "America/New_York", zoneOf: domId });
    await put(["09:00", "21:00"]);
    expect(turnedOn()).toHaveLength(1);

    // The submissive's app opens in Los Angeles: from then on it's their zone, and a Dominant's save keeps it.
    const opened = await sub.get(`/relationships/${relId}/mood-checkins?zone=America/Los_Angeles`);
    expect(opened.body.settings[0]).toMatchObject({ timezone: "America/Los_Angeles", zoneOf: subId });
    expect((await put(["10:00"])).body).toMatchObject({ timezone: "America/Los_Angeles", zoneOf: subId });

    // 9:05 in New York is 6:05 in Los Angeles: nothing is due yet.
    ctx.clock.now = new Date("2026-12-29T14:05:00Z");
    await runJobs(ctx.db, ctx.notifier, ctx.clock.now, opts);
    expect(pushesTo(subId, before).filter((p) => p.data?.type === "mood_checkin")).toHaveLength(0);
    // 10:05 in Los Angeles.
    ctx.clock.now = new Date("2026-12-29T18:05:00Z");
    await runJobs(ctx.db, ctx.notifier, ctx.clock.now, opts);
    expect(pushesTo(subId, before).filter((p) => p.data?.type === "mood_checkin")).toHaveLength(1);
    expect(turnedOn()).toHaveLength(1);
  });

  it("a check-in is open from its time until the next one or for three hours, then it's gone", async () => {
    ctx.clock.now = new Date("2026-12-29T12:00:00Z"); // 7:00 in New York
    const { dom, sub, relId, subId } = await ctx.pair();
    await dom.put(`/relationships/${relId}/mood-checkins/settings/${subId}`, { on: true, times: ["09:00", "10:00", "21:00"], timezone: "America/New_York" });
    const due = async (iso: string) => {
      ctx.clock.now = new Date(iso);
      return (await sub.get(`/relationships/${relId}/mood-checkins?zone=America/New_York`)).body.due;
    };
    expect(await due("2026-12-29T13:59:00Z")).toBeNull(); // 8:59
    expect(await due("2026-12-29T14:30:00Z")).toBe("09:00"); // 9:30
    expect(await due("2026-12-29T15:05:00Z")).toBe("10:00"); // 10:05: the next one closes the first
    expect(await due("2026-12-29T17:59:00Z")).toBe("10:00"); // 12:59
    expect(await due("2026-12-29T18:00:00Z")).toBeNull(); // 13:00: three hours on, gone
    expect(await due("2026-12-30T01:18:00Z")).toBeNull(); // 20:18: the morning's is long gone
    expect(await due("2026-12-30T02:30:00Z")).toBe("21:00"); // 21:30

    // An answer from the morning's notification, sent in the afternoon, saves but isn't filed under it.
    ctx.clock.now = new Date("2026-12-29T19:00:00Z"); // 14:00
    const late = await sub.post(`/relationships/${relId}/mood-checkins`, { mood: 3, slot: "09:00", timezone: "America/New_York" });
    expect(late.body).toMatchObject({ slot: null, date: "2026-12-29" });
  });

  it("a late one stays open past midnight under the day it was asked; a time added after it came isn't asked that day", async () => {
    ctx.clock.now = new Date("2026-12-29T14:30:00Z"); // 9:30 in New York
    const { dom, sub, relId, subId } = await ctx.pair();
    const before = ctx.notifier.sent.length;
    // Turned on at 9:30 with a 9:00 time: not asked today, and no push for it.
    await dom.put(`/relationships/${relId}/mood-checkins/settings/${subId}`, { on: true, times: ["09:00", "23:00"], timezone: "America/New_York" });
    expect((await sub.get(`/relationships/${relId}/mood-checkins`)).body.due).toBeNull();
    await runJobs(ctx.db, ctx.notifier, ctx.clock.now, opts);
    expect(pushesTo(subId, before).filter((p) => p.data?.type === "mood_checkin")).toHaveLength(0);

    // 1:30 the next night: the 23:00 one is still open, filed under the 29th.
    ctx.clock.now = new Date("2026-12-30T06:30:00Z");
    expect((await sub.get(`/relationships/${relId}/mood-checkins`)).body.due).toBe("23:00");
    const answer = await sub.post(`/relationships/${relId}/mood-checkins`, { mood: 4, timezone: "America/New_York" });
    expect(answer.body).toMatchObject({ slot: "23:00", date: "2026-12-29" });
    ctx.clock.now = new Date("2026-12-30T07:01:00Z"); // 2:01
    expect((await sub.get(`/relationships/${relId}/mood-checkins`)).body.due).toBeNull();

    // The next morning's 9:00 is asked as usual.
    ctx.clock.now = new Date("2026-12-30T14:05:00Z");
    expect((await sub.get(`/relationships/${relId}/mood-checkins`)).body.due).toBe("09:00");
    await runJobs(ctx.db, ctx.notifier, ctx.clock.now, opts);
    expect(pushesTo(subId, before).filter((p) => p.data?.type === "mood_checkin")).toHaveLength(1);
  });

  it("an answer can be changed for an hour; the partner's Needs you follows it", async () => {
    ctx.clock.now = new Date("2026-12-29T13:00:00Z");
    const { dom, sub, relId, domId, subId } = await ctx.pair();
    await dom.put(`/relationships/${relId}/mood-checkins/settings/${subId}`, { on: true, times: ["09:00"], timezone: "America/New_York" });
    ctx.clock.now = new Date("2026-12-29T14:05:00Z");
    const low = await sub.post(`/relationships/${relId}/mood-checkins`, { mood: 1, energy: 2, timezone: "America/New_York" });
    const needsYou = async () => ((await dom.get(`/relationships/${relId}/mood-checkins`)).body.recent as { mood: number; seen: boolean }[]).filter((a) => a.mood <= 2 && !a.seen);
    expect(await needsYou()).toHaveLength(1);

    // A mis-tap on Low, changed: it leaves the Dominant's Needs you.
    const fixed = await sub.patch(`/relationships/${relId}/mood-checkins/${low.body.id}`, { mood: 4, energy: 2, note: "Tapped the wrong one" });
    expect(fixed.body).toMatchObject({ mood: 4, energy: 2, note: "Tapped the wrong one", slot: "09:00" });
    expect(await needsYou()).toHaveLength(0);
    // Only your own, and only within the hour.
    expect((await dom.patch(`/relationships/${relId}/mood-checkins/${low.body.id}`, { mood: 3 })).status).toBe(403);
    const before = ctx.notifier.sent.length;
    await sub.patch(`/relationships/${relId}/mood-checkins/${low.body.id}`, { mood: 2, energy: 2 });
    expect(pushesTo(domId, before)[0]?.body).toMatch(/feeling low/);
    ctx.clock.now = new Date("2026-12-29T15:06:00Z");
    expect((await sub.patch(`/relationships/${relId}/mood-checkins/${low.body.id}`, { mood: 5 })).status).toBe(403);
  });

  it("tells the partner about each answer by their own setting; a low mood always, once; a change replaces it", async () => {
    ctx.clock.now = new Date("2026-12-29T13:00:00Z");
    const { dom, sub, relId, domId, subId } = await ctx.pair();
    await dom.put(`/relationships/${relId}/mood-checkins/settings/${subId}`, { on: true, times: ["09:00"], timezone: "UTC" });
    const answer = async (body: object) => (await sub.post(`/relationships/${relId}/mood-checkins`, { timezone: "UTC", ...body })).body;
    const told = (from: number) => pushesTo(domId, from).filter((p) => p.data?.type === "mood_answer" || p.data?.type === "mood_low");

    // Every check-in (the default), kept off the lock screen without "Show your partner's words".
    expect((await dom.get(`/relationships/${relId}/mood-checkins`)).body.alerts).toBe("all");
    let before = ctx.notifier.sent.length;
    const good = await answer({ mood: 4, energy: 2, note: "Slept badly" });
    expect(told(before)).toEqual([expect.objectContaining({ body: "Sub checked in", tag: `mood-${good.id}`, data: expect.objectContaining({ type: "mood_answer", checkinId: good.id }) })]);

    // With words on, the answer itself. A change replaces it under the same tag.
    await ctx.db.update(users).set({ notifyDetails: true }).where(eq(users.id, domId));
    before = ctx.notifier.sent.length;
    await sub.patch(`/relationships/${relId}/mood-checkins/${good.id}`, { mood: 3, energy: 3, note: "Long day" });
    expect(told(before)).toEqual([expect.objectContaining({ body: "Sub checked in\nMood: Okay · Energy: Okay\n“Long day”", tag: `mood-${good.id}` })]);

    // Only when low: a fine answer says nothing; low energy does.
    expect((await dom.put(`/relationships/${relId}/mood-checkins/alerts`, { alerts: "low" })).body).toEqual({ alerts: "low" });
    before = ctx.notifier.sent.length;
    await answer({ mood: 5, energy: 5 });
    expect(told(before)).toHaveLength(0);
    const tired = await answer({ mood: 3, energy: 1 });
    expect(told(before)).toEqual([expect.objectContaining({ body: "Sub checked in\nMood: Okay · Energy: Drained", tag: `mood-${tired.id}` })]);
    // Changed to fine within the hour: the earlier push is still replaced, so it doesn't say drained any more.
    before = ctx.notifier.sent.length;
    await sub.patch(`/relationships/${relId}/mood-checkins/${tired.id}`, { mood: 4, energy: 4 });
    expect(told(before)).toEqual([expect.objectContaining({ body: "Sub checked in\nMood: Good · Energy: Good", tag: `mood-${tired.id}` })]);

    // Off: nothing, except a low mood, which always comes through as one push.
    await dom.put(`/relationships/${relId}/mood-checkins/alerts`, { alerts: "off" });
    before = ctx.notifier.sent.length;
    await answer({ mood: 3, energy: 1 });
    expect(told(before)).toHaveLength(0);
    const low = await answer({ mood: 1, energy: 1, note: "Rough day" });
    expect(told(before)).toEqual([expect.objectContaining({ body: "Sub is feeling low\nMood: Low · Energy: Drained\n“Rough day”", data: expect.objectContaining({ type: "mood_low" }) })]);
    // It's each person's own setting.
    expect((await sub.get(`/relationships/${relId}/mood-checkins`)).body.alerts).toBe("all");
    expect((await dom.put(`/relationships/${relId}/mood-checkins/alerts`, { alerts: "sometimes" })).status).toBe(400);
    void low;
  });

  it("an answer given just before a check-in counts as it; one earlier doesn't", async () => {
    ctx.clock.now = new Date("2026-12-30T08:00:00Z");
    const { dom, sub, relId, subId } = await ctx.pair();
    await dom.put(`/relationships/${relId}/mood-checkins/settings/${subId}`, { on: true, times: ["12:00", "18:00"], timezone: "UTC" });
    const asks = (from: number) => pushesTo(subId, from).filter((p) => p.data?.type === "mood_checkin");

    // 11:00, an hour early: saved, but noon still asks.
    ctx.clock.now = new Date("2026-12-30T11:00:00Z");
    const early = (await sub.post(`/relationships/${relId}/mood-checkins`, { mood: 3, timezone: "UTC" })).body;
    expect(early.slot).toBeNull();
    let before = ctx.notifier.sent.length;
    ctx.clock.now = new Date("2026-12-30T12:01:00Z");
    await runJobs(ctx.db, ctx.notifier, ctx.clock.now, opts);
    expect(asks(before)).toHaveLength(1);
    expect((await sub.get(`/relationships/${relId}/mood-checkins`)).body.due).toBe("12:00");
    await sub.post(`/relationships/${relId}/mood-checkins`, { mood: 4, slot: "12:00", timezone: "UTC" });

    // 17:40, twenty minutes early: it is the 18:00 check-in, which then doesn't ask.
    ctx.clock.now = new Date("2026-12-30T17:40:00Z");
    const near = (await sub.post(`/relationships/${relId}/mood-checkins`, { mood: 4, timezone: "UTC" })).body;
    expect(near).toMatchObject({ slot: "18:00", date: "2026-12-30" });
    before = ctx.notifier.sent.length;
    ctx.clock.now = new Date("2026-12-30T18:01:00Z");
    await runJobs(ctx.db, ctx.notifier, ctx.clock.now, opts);
    expect(asks(before)).toHaveLength(0);
    expect((await sub.get(`/relationships/${relId}/mood-checkins`)).body.due).toBeNull();
  });

  it("the partner sees what's open for them, whether they've answered it, and when the next one is", async () => {
    ctx.clock.now = new Date("2026-12-29T13:00:00Z"); // 8:00 in New York
    const { dom, sub, relId, subId } = await ctx.pair();
    await dom.put(`/relationships/${relId}/mood-checkins/settings/${subId}`, { on: true, times: ["09:00", "21:00"], timezone: "America/New_York" });
    const theirs = async () => ((await dom.get(`/relationships/${relId}/mood-checkins`)).body.settings as { userId: string; open: string | null; openAnswered: boolean; nextAt: string | null }[]).find((s) => s.userId === subId)!;
    expect(await theirs()).toMatchObject({ open: null, openAnswered: false, nextAt: "2026-12-29T14:00:00.000Z" });
    ctx.clock.now = new Date("2026-12-29T14:30:00Z"); // 9:30
    expect(await theirs()).toMatchObject({ open: "09:00", openAnswered: false, nextAt: "2026-12-30T02:00:00.000Z" });
    await sub.post(`/relationships/${relId}/mood-checkins`, { mood: 4, energy: 2, timezone: "America/New_York" });
    expect(await theirs()).toMatchObject({ open: "09:00", openAnswered: true });
    ctx.clock.now = new Date("2026-12-30T03:00:00Z"); // 10 PM: the evening one, next is tomorrow morning
    expect(await theirs()).toMatchObject({ open: "21:00", openAnswered: false, nextAt: "2026-12-30T14:00:00.000Z" });
  });
  it("feeling words: each picks from their own list; a Dominant's alert words tell them and wait in Needs you", async () => {
    ctx.clock.now = new Date("2026-12-29T13:00:00Z");
    const { dom, sub, relId, domId, subId } = await ctx.pair();
    const path = `/relationships/${relId}/mood-checkins`;
    const list = (await sub.get(path)).body;
    expect(list.words[subId]).toContain("Restless");
    expect(list.alertWords).toEqual([]);

    // Each person edits their own list; duplicates go.
    expect((await sub.put(`${path}/words`, { words: ["Calm", "Anxious", "calm", " Floaty "] })).body).toEqual({ words: ["Calm", "Anxious", "Floaty"] });
    expect((await dom.get(path)).body.words[subId]).toEqual(["Calm", "Anxious", "Floaty"]);

    // Only a Dominant picks alert words, and the submissive isn't told which.
    expect((await sub.put(`${path}/alert-words`, { words: ["Anxious"] })).status).toBe(403);
    expect((await dom.put(`${path}/alert-words`, { words: ["Overwhelmed", "anxious"] })).body).toEqual({ words: ["Overwhelmed", "anxious"] });
    expect((await sub.get(path)).body.alertWords).toEqual([]);

    // With "Off", an alert word still tells them, naming it with words on, and it waits in Needs you.
    await dom.put(`${path}/alerts`, { alerts: "off" });
    await ctx.db.update(users).set({ notifyDetails: true }).where(eq(users.id, domId));
    let before = ctx.notifier.sent.length;
    const calm = (await sub.post(path, { mood: 4, words: ["Calm"], timezone: "UTC" })).body;
    expect(calm.words).toEqual(["Calm"]);
    expect(pushesTo(domId, before)).toHaveLength(0);
    const anxious = (await sub.post(path, { mood: 4, energy: 2, words: ["Anxious", "Calm"], timezone: "UTC" })).body;
    expect(pushesTo(domId, before)).toEqual([expect.objectContaining({ body: "Sub is feeling anxious\nMood: Good · Energy: Tired\nAnxious, calm", data: expect.objectContaining({ type: "mood_answer" }) })]);
    const seenByDom = (await dom.get(path)).body.recent as { id: string; flagged: boolean }[];
    expect(seenByDom.find((a) => a.id === anxious.id)?.flagged).toBe(true);
    expect(seenByDom.find((a) => a.id === calm.id)?.flagged).toBe(false);
    expect(((await sub.get(path)).body.recent as { flagged: boolean }[]).every((a) => !a.flagged)).toBe(true);

    // Marked seen, then changed to add another alert word: it asks again. The graph carries the words too.
    await dom.post(`${path}/${calm.id}/seen`);
    before = ctx.notifier.sent.length;
    await sub.patch(`${path}/${calm.id}`, { mood: 4, words: ["Overwhelmed"] });
    expect(((await dom.get(path)).body.recent as { id: string; seen: boolean; flagged: boolean }[]).find((a) => a.id === calm.id)).toMatchObject({ seen: false, flagged: true });
    expect(pushesTo(domId, before)[0]?.body).toMatch(/^Sub is feeling overwhelmed/);
    const moods = (await dom.get(`/relationships/${relId}/moods`)).body as { words: string[] }[];
    expect(moods.map((m) => m.words)).toContainEqual(["Anxious", "Calm"]);
  });
});
