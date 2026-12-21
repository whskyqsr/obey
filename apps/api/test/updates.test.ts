import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runJobs } from "../src/jobs.js";
import { setup } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(async () => ctx.close());

const NY = "America/New_York";
const opts = { materializeDays: 14, reminderLeadMinutes: 30 };

/** A submissive's task that needs approval, with its first occurrence. */
async function withTask(extra: object = {}) {
  ctx.clock.now = new Date("2026-10-16T12:00:00Z");
  const p = await ctx.pair();
  const created = await p.dom.post(`/relationships/${p.relId}/tasks`, {
    title: "Lines",
    assigneeId: p.subId,
    points: 10,
    approvalRequired: true,
    schedule: { start: "2026-10-16", rule: { freq: "daily" } },
    dueTime: "21:00",
    timezone: NY,
    ...extra,
  });
  const [first] = (await p.sub.get(`/relationships/${p.relId}/occurrences?from=2026-10-16&to=2026-10-16`)).body;
  return { ...p, taskId: created.body.id as string, first };
}

describe("updates on Today", () => {
  it("keeps a Dominant's answers for the submissive, naming the task, until they hide them", async () => {
    const { dom, sub, relId, domId, taskId, first } = await withTask({ reschedulePolicy: undefined });
    await dom.patch(`/relationships/${relId}`, { reschedulePolicy: "request" });

    await sub.post(`/occurrences/${first.id}/complete`);
    await dom.post(`/occurrences/${first.id}/review`, { approve: false, comment: "Neater, please" });
    // Swiped away or not, the push stays discreet; the update names the task and carries the note.
    expect(ctx.notifier.sent.at(-1)!.push.body).toBe("Dom sent your task back");
    await sub.post(`/occurrences/${first.id}/complete`);
    await dom.post(`/occurrences/${first.id}/review`, { approve: true });

    const [second] = (await sub.get(`/relationships/${relId}/occurrences?from=2026-10-17&to=2026-10-17`)).body;
    await sub.post(`/occurrences/${second.id}/reschedule`, { delayHours: 24 });
    const [asked] = (await dom.get(`/relationships/${relId}/reschedules?status=requested`)).body;
    await dom.post(`/reschedules/${asked.id}/decide`, { approve: false });

    const list = (await sub.get(`/relationships/${relId}/updates`)).body;
    expect(list.map((u: { body: string }) => u.body)).toEqual(["Dom said no to more time for Lines", "Dom approved Lines", "Dom sent Lines back: “Neater, please”"]);
    expect(list[0]).toMatchObject({ byId: domId, taskId });
    // The Dominant's own Today has none of it, and nobody else can read them.
    expect((await dom.get(`/relationships/${relId}/updates`)).body).toEqual([]);
    const stranger = ctx.as("00000000-0000-4000-8000-000000000999", "Stranger");
    expect((await stranger.get(`/relationships/${relId}/updates`)).status).toBe(404);

    // Hidden one at a time, or all at once; the Dominant can't hide hers.
    expect((await dom.post(`/relationships/${relId}/updates/hide`, { ids: [list[0].id] })).status).toBe(204);
    expect((await sub.get(`/relationships/${relId}/updates`)).body).toHaveLength(3);
    await sub.post(`/relationships/${relId}/updates/hide`, { ids: [list[0].id] });
    expect((await sub.get(`/relationships/${relId}/updates`)).body).toHaveLength(2);
    await sub.post(`/relationships/${relId}/updates/hide`, { ids: list.map((u: { id: string }) => u.id) });
    expect((await sub.get(`/relationships/${relId}/updates`)).body).toEqual([]);
  });

  it("still keeps them for someone who muted that kind of push", async () => {
    const { dom, sub, relId, subId, first } = await withTask();
    await sub.patch("/me", { mutedNotifications: ["completions"] });
    await sub.post(`/occurrences/${first.id}/complete`);
    const before = ctx.notifier.sent.length;
    await dom.post(`/occurrences/${first.id}/review`, { approve: true });
    expect(ctx.notifier.sent.slice(before).some((s) => s.userIds.includes(subId))).toBe(false);
    expect((await sub.get(`/relationships/${relId}/updates`)).body.map((u: { body: string }) => u.body)).toEqual(["Dom approved Lines"]);
  });

  it("covers a pause the Dominant said no to, and goes after a week", async () => {
    const { dom, sub, relId } = await withTask();
    await sub.post(`/relationships/${relId}/pause`);
    await dom.del(`/relationships/${relId}/pause`);
    expect((await sub.get(`/relationships/${relId}/updates`)).body.map((u: { body: string }) => u.body)).toEqual(["Dom said no to pausing your dynamic"]);

    ctx.clock.now = new Date("2026-10-23T12:01:00Z");
    expect((await sub.get(`/relationships/${relId}/updates`)).body).toEqual([]);
    await runJobs(ctx.db, ctx.notifier, ctx.clock.now, opts);
    ctx.clock.now = new Date("2026-10-16T12:00:00Z");
    expect((await sub.get(`/relationships/${relId}/updates`)).body).toEqual([]);
  });
});
