import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runJobs } from "../src/jobs.js";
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
    ctx.clock.now = new Date("2026-12-29T14:05:00Z");
    const { dom, sub, relId, domId, subId } = await ctx.pair();
    await dom.put(`/relationships/${relId}/mood-checkins/settings/${subId}`, { on: true, times: ["09:00"], timezone: "America/New_York" });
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
});
