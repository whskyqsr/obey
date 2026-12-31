import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setup } from "./helpers.js";
import { connect, tool } from "./aiHelpers.js";

let ctx: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(async () => ctx.close());

const NY = "America/New_York";
const task = (assigneeId: string, extra: object = {}) => ({
  title: "Stretch",
  assigneeId,
  points: 10,
  missPenalty: 5,
  schedule: { start: "2026-10-16", rule: { freq: "daily" } },
  dueTime: "21:00",
  timezone: NY,
  ...extra,
});
const occ = (c: { get(url: string): Promise<{ body: { seriesId: string }[] }> }, relId: string, taskId: string) =>
  c.get(`/relationships/${relId}/occurrences?from=2026-10-16&to=2026-10-18`).then((r) => r.body.filter((o) => o.seriesId === taskId));
const last = () => ctx.notifier.sent.at(-1)!;

describe("submissives adding their own tasks", () => {
  it("is off by default, and only a Dominant can turn it on", async () => {
    ctx.clock.now = new Date("2026-10-16T12:00:00Z");
    const { dom, sub, relId, subId } = await ctx.pair();
    expect((await sub.get("/me")).body.relationships[0].subTasks).toBe("off");
    expect((await sub.post(`/relationships/${relId}/tasks`, task(subId))).status).toBe(403);
    expect((await sub.patch(`/relationships/${relId}`, { subTasks: "on" })).status).toBe(403);
    expect((await dom.patch(`/relationships/${relId}`, { subTasks: "ask" })).body.subTasks).toBe("ask");
    expect((await dom.patch(`/relationships/${relId}`, { subTasks: "maybe" })).status).toBe(400);
  });

  it("asks first: a suggestion waits for the Dominant, who can change, approve or decline it", async () => {
    ctx.clock.now = new Date("2026-10-16T12:00:00Z");
    const { dom, sub, relId, subId, domId } = await ctx.pair();
    await dom.patch(`/relationships/${relId}`, { subTasks: "ask" });

    // Only for themselves, and without points or a penalty, which stay the Dominant's.
    expect((await sub.post(`/relationships/${relId}/tasks`, task(domId))).status).toBe(403);
    const made = await sub.post(`/relationships/${relId}/tasks`, task(subId));
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({
      suggested: true,
      points: 0,
      missPenalty: 0,
      createdBy: subId,
    });
    expect(last()).toMatchObject({
      userIds: [domId],
      push: { body: "Sub suggested a task", data: { type: "task_suggested" } },
    });
    expect(await occ(sub, relId, made.body.id)).toHaveLength(0);
    expect((await dom.get(`/relationships/${relId}/tasks`)).body.find((t: { id: string }) => t.id === made.body.id).suggested).toBe(true);

    // Theirs to change or withdraw until it's answered.
    expect(
      (
        await sub.patch(`/tasks/${made.body.id}`, {
          title: "Stretch for 10 minutes",
          points: 50,
        })
      ).body,
    ).toMatchObject({ title: "Stretch for 10 minutes", points: 0 });
    expect((await sub.patch(`/tasks/${made.body.id}`, { assigneeId: domId })).status).toBe(403);
    expect((await sub.post(`/tasks/${made.body.id}/suggestion`, { approve: true })).status).toBe(403);

    // The Dominant changes it, then approves it; the start that passed moves to tomorrow, as today's time has gone.
    ctx.clock.now = new Date("2026-10-17T02:00:00Z"); // 22:00 on the 16th in New York
    expect((await dom.patch(`/tasks/${made.body.id}`, { points: 3 })).body).toMatchObject({ points: 3, suggested: true });
    const approved = await dom.post(`/tasks/${made.body.id}/suggestion`, {
      approve: true,
      note: "Good idea",
    });
    expect(approved.body).toMatchObject({
      suggested: false,
      points: 3,
      schedule: { start: "2026-10-17" },
    });
    expect(last()).toMatchObject({
      userIds: [subId],
      push: {
        body: "Dom approved “Stretch for 10 minutes”",
        update: { body: "Dom approved “Stretch for 10 minutes”: “Good idea”" },
      },
    });
    expect((await occ(sub, relId, made.body.id)).length).toBeGreaterThan(0);
    expect((await dom.post(`/tasks/${made.body.id}/suggestion`, { approve: false })).status).toBe(409);

    // Once approved it's the Dominant's: the submissive can't quietly change or drop it.
    expect((await sub.patch(`/tasks/${made.body.id}`, { title: "Nah" })).status).toBe(403);
    expect((await sub.del(`/tasks/${made.body.id}`)).status).toBe(403);

    // Declined, it's gone, and they're told.
    const other = await sub.post(`/relationships/${relId}/tasks`, task(subId, { title: "Read" }));
    expect((await dom.post(`/tasks/${other.body.id}/suggestion`, { approve: false })).body.active).toBe(false);
    expect(last()).toMatchObject({
      userIds: [subId],
      push: { body: "Dom declined “Read”" },
    });
    expect((await sub.get(`/relationships/${relId}/tasks`)).body.some((t: { id: string }) => t.id === other.body.id)).toBe(false);

    // Withdrawing one tells nobody.
    const third = await sub.post(`/relationships/${relId}/tasks`, task(subId, { title: "Walk" }));
    const before = ctx.notifier.sent.length;
    expect((await sub.del(`/tasks/${third.body.id}`)).status).toBe(204);
    expect(ctx.notifier.sent.length).toBe(before);
  });

  it("on: their task starts at once, and the Dominant hears about it and any change", async () => {
    ctx.clock.now = new Date("2026-10-16T12:00:00Z");
    const { dom, sub, relId, subId, domId } = await ctx.pair();
    await dom.patch(`/relationships/${relId}`, { subTasks: "on" });
    const made = await sub.post(`/relationships/${relId}/tasks`, task(subId));
    expect(made.body).toMatchObject({ suggested: false, points: 0 });
    expect(last()).toMatchObject({
      userIds: [domId],
      push: {
        body: "Sub added a task",
        update: { body: "Sub added “Stretch”" },
      },
    });
    expect((await occ(sub, relId, made.body.id)).length).toBeGreaterThan(0);

    expect((await sub.patch(`/tasks/${made.body.id}`, { dueTime: "20:00" })).body.dueTime).toBe("20:00");
    expect(last()).toMatchObject({
      userIds: [domId],
      push: { update: { body: "Sub changed “Stretch”" } },
    });
    // Only tasks they added: one from the Dominant stays the Dominant's.
    const domTask = await dom.post(`/relationships/${relId}/tasks`, task(subId, { title: "Lines" }));
    expect((await sub.patch(`/tasks/${domTask.body.id}`, { title: "No lines" })).status).toBe(403);
    expect((await sub.del(`/tasks/${domTask.body.id}`)).status).toBe(403);
    expect((await sub.post(`/tasks/${made.body.id}/pause`)).status).toBe(403);

    expect((await sub.del(`/tasks/${made.body.id}`)).status).toBe(204);
    expect(last()).toMatchObject({
      userIds: [domId],
      push: { update: { body: "Sub deleted “Stretch”" } },
    });

    // Turned off again, what they added stays, but only the Dominant can change it.
    const kept = await sub.post(`/relationships/${relId}/tasks`, task(subId, { title: "Read" }));
    await dom.patch(`/relationships/${relId}`, { subTasks: "off" });
    expect((await sub.patch(`/tasks/${kept.body.id}`, { title: "Skim" })).status).toBe(403);
  });

  it("holds for AI apps acting as the submissive", async () => {
    ctx.clock.now = new Date("2026-10-16T12:00:00Z");
    const p = await ctx.pair();
    await p.dom.put(`/relationships/${p.relId}/ai-access`, { allowed: true });
    await p.sub.put(`/relationships/${p.relId}/ai-access`, { allowed: true });
    const subToken = (await connect(ctx, p.sub)).access_token;
    const domToken = (await connect(ctx, p.dom)).access_token;
    const args = {
      relationshipId: p.relId,
      title: "Stretch",
      assigneeId: p.subId,
      start: "2026-10-16",
      timezone: NY,
    };
    expect((await tool(ctx, subToken, "create_task", args)).isError).toBe(true);
    await p.dom.patch(`/relationships/${p.relId}`, { subTasks: "ask" });
    const made = await tool(ctx, subToken, "create_task", args);
    expect(made.isError).toBeFalsy();
    const id = JSON.parse(made.content[0]!.text).id as string;
    const answered = await tool(ctx, domToken, "decide_request", {
      relationshipId: p.relId,
      kind: "task_suggestion",
      requestId: id,
      approve: true,
    });
    expect(answered.isError).toBeFalsy();
    expect(
      (
        await tool(ctx, subToken, "edit_task", {
          relationshipId: p.relId,
          taskId: id,
          title: "Nope",
        })
      ).isError,
    ).toBe(true);
  });
});
