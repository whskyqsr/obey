import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runJobs } from "../src/jobs.js";
import { setup } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(async () => ctx.close());

const opts = { materializeDays: 14, reminderLeadMinutes: 30 };
const lastTo = (userId: string) => [...ctx.notifier.sent].reverse().find((s) => s.userIds.includes(userId))?.push;

describe("pausing a dynamic", () => {
  it("a Dominant pauses at once: nothing is due, missed or reminded until someone resumes", async () => {
    ctx.clock.now = new Date("2026-10-16T12:00:00Z");
    const { dom, sub, relId, domId, subId } = await ctx.pair();
    await dom.post(`/relationships/${relId}/tasks`, {
      title: "Morning check-in",
      assigneeId: subId,
      schedule: { start: "2026-10-16", rule: { freq: "daily" } },
      dueTime: "09:00",
      timezone: "America/New_York",
      missPenalty: 5,
    });
    const day = async (d: string) => (await sub.get(`/relationships/${relId}/occurrences?from=${d}&to=${d}`)).body as { title: string; status: string }[];
    expect(await day("2026-10-17")).toHaveLength(1);

    const paused = await dom.post(`/relationships/${relId}/pause`);
    expect(paused.status).toBe(201);
    expect(paused.body).toMatchObject({ status: "active", requestedBy: domId });
    expect(lastTo(subId)?.body).toMatch(/paused your dynamic/);
    expect((await sub.get("/me")).body.relationships[0].pause).toMatchObject({ status: "active" });
    expect((await dom.post(`/relationships/${relId}/pause`)).status).toBe(409);

    // Out of sight while paused, and excused (no penalty) once its time passes.
    expect(await day("2026-10-17")).toHaveLength(0);
    const before = ctx.notifier.sent.length;
    ctx.clock.now = new Date("2026-10-17T12:40:00Z");
    await runJobs(ctx.db, ctx.notifier, ctx.clock.now, opts);
    ctx.clock.now = new Date("2026-10-17T16:00:00Z");
    await runJobs(ctx.db, ctx.notifier, ctx.clock.now, opts);
    expect(ctx.notifier.sent.slice(before).filter((s) => s.userIds.includes(subId))).toHaveLength(0);

    // The submissive can resume it; the Dominant hears about it, and what came due meanwhile stays excused.
    expect((await sub.del(`/relationships/${relId}/pause`)).status).toBe(204);
    expect(lastTo(domId)?.body).toMatch(/resumed your dynamic/);
    expect((await sub.get("/me")).body.relationships[0].pause).toBeNull();
    expect((await day("2026-10-17"))[0]).toMatchObject({ status: "excused" });
    expect(await day("2026-10-18")).toHaveLength(1);
  });

  it("a submissive asks; a Dominant agrees or declines, and the asker can take it back", async () => {
    ctx.clock.now = new Date("2026-10-16T12:00:00Z");
    const { dom, sub, relId, domId, subId } = await ctx.pair();
    const asked = await sub.post(`/relationships/${relId}/pause`);
    expect(asked.body).toMatchObject({ status: "asked", requestedBy: subId });
    expect(lastTo(domId)?.body).toMatch(/asked to pause your dynamic/);
    expect((await sub.post(`/relationships/${relId}/pause/accept`)).status).toBe(403);

    // Declined.
    expect((await dom.del(`/relationships/${relId}/pause`)).status).toBe(204);
    expect(lastTo(subId)?.body).toMatch(/said no to pausing/);
    expect((await dom.get("/me")).body.relationships[0].pause).toBeNull();

    // Taken back.
    await sub.post(`/relationships/${relId}/pause`);
    expect((await sub.del(`/relationships/${relId}/pause`)).status).toBe(204);
    expect((await dom.get("/me")).body.relationships[0].pause).toBeNull();

    // Agreed.
    await sub.post(`/relationships/${relId}/pause`);
    expect((await dom.post(`/relationships/${relId}/pause/accept`)).body).toMatchObject({ status: "active" });
    expect(lastTo(subId)?.body).toMatch(/paused your dynamic/);
  });

  it("ending the dynamic clears a pause", async () => {
    const { dom, sub, relId } = await ctx.pair();
    await sub.post(`/relationships/${relId}/pause`);
    expect((await dom.post(`/relationships/${relId}/leave`, {})).status).toBeLessThan(300);
    expect((await sub.get("/me")).body.relationships.find((r: { id: string }) => r.id === relId)?.pause ?? null).toBeNull();
  });
});
