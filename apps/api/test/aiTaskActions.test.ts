import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aiRouteAllowed } from "../src/mcp/server.js";
import { setup } from "./helpers.js";
import { connect, tool } from "./aiHelpers.js";

let ctx: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(async () => ctx.close());

const MORNING = new Date("2026-10-16T12:00:00Z");
const NEXT_MORNING = new Date("2026-10-17T12:00:00Z");

async function connectedPair() {
  ctx.clock.now = MORNING;
  const p = await ctx.pair();
  await p.dom.put(`/relationships/${p.relId}/ai-access`, { allowed: true });
  await p.sub.put(`/relationships/${p.relId}/ai-access`, { allowed: true });
  return { ...p, domToken: (await connect(ctx, p.dom)).access_token, subToken: (await connect(ctx, p.sub)).access_token };
}

/** A daily task due at 8 PM in New York, set straight through the app, and its first due date. */
async function taskFor(p: Awaited<ReturnType<typeof connectedPair>>, extra: object = {}) {
  const t = (
    await p.dom.post(`/relationships/${p.relId}/tasks`, {
      title: "Water the plants",
      assigneeId: p.subId,
      points: 5,
      schedule: { start: "2026-10-16", rule: { freq: "daily" } },
      dueTime: "20:00",
      timezone: "America/New_York",
      ...extra,
    })
  ).body;
  const due = (await tool(ctx, p.subToken, "get_tasks_due", { relationshipId: p.relId, from: "2026-10-16", to: "2026-10-16" })).data as { id: string; seriesId: string }[];
  return due.find((o) => o.seriesId === t.id)!.id;
}

describe("MCP marks tasks done, skips and excuses them the way the app does", () => {
  it("lets the submissive mark their own task done, with the app's checks", async () => {
    const p = await connectedPair();
    const plain = await taskFor(p);
    const done = await tool(ctx, p.subToken, "complete_task", { relationshipId: p.relId, occurrenceId: plain, note: "All of them" });
    expect(done.data).toMatchObject({ status: "completed", noteMd: "All of them" });
    // Done once is done.
    expect((await tool(ctx, p.subToken, "complete_task", { relationshipId: p.relId, occurrenceId: plain })).content[0]!.text).toBe("occurrence is completed");

    const proof = await taskFor(p, { title: "Proof", proofRequired: true });
    expect((await tool(ctx, p.subToken, "complete_task", { relationshipId: p.relId, occurrenceId: proof })).content[0]!.text).toBe("add a photo or a note as proof");

    const reviewed = await taskFor(p, { title: "Reviewed", approvalRequired: true });
    expect((await tool(ctx, p.subToken, "complete_task", { relationshipId: p.relId, occurrenceId: reviewed })).data.status).toBe("submitted");

    const checkIn = await taskFor(p, { title: "Check in", askMood: true });
    expect((await tool(ctx, p.subToken, "complete_task", { relationshipId: p.relId, occurrenceId: checkIn })).content[0]!.text).toBe("pick how you feel");
    expect((await tool(ctx, p.subToken, "complete_task", { relationshipId: p.relId, occurrenceId: checkIn, mood: 4 })).data).toMatchObject({ status: "completed", mood: 4 });
  });

  it("lets a Dominant mark the submissive's task done", async () => {
    const p = await connectedPair();
    const occ = await taskFor(p, { proofRequired: true });
    expect((await tool(ctx, p.domToken, "complete_task", { relationshipId: p.relId, occurrenceId: occ })).data.status).toBe("completed");
  });

  it("counts a counted task instead of completing it", async () => {
    const p = await connectedPair();
    const occ = await taskFor(p, { title: "Lines", countMin: 3, countMax: 3 });
    expect((await tool(ctx, p.subToken, "complete_task", { relationshipId: p.relId, occurrenceId: occ })).content[0]!.text).toBe("this one is counted; mark each one instead");
    expect((await tool(ctx, p.subToken, "complete_task", { relationshipId: p.relId, occurrenceId: occ, count: 2 })).data).toMatchObject({ count: 2, status: "pending" });
    expect((await tool(ctx, p.subToken, "complete_task", { relationshipId: p.relId, occurrenceId: occ, count: 3 })).data).toMatchObject({ count: 3, status: "completed" });
  });

  it("skips at once for a Dominant, and asks the Dominant for a submissive", async () => {
    const p = await connectedPair();
    const occ = await taskFor(p);
    const asked = await tool(ctx, p.subToken, "skip_task", { relationshipId: p.relId, occurrenceId: occ });
    expect(asked.data.outcome).toBe("asked");
    expect(asked.data.occurrence.status).toBe("pending");
    const pending = (await tool(ctx, p.domToken, "get_pending", { relationshipId: p.relId, today: "2026-10-16" })).data;
    expect(pending.moreTimeRequests.map((r: { id: string }) => r.id)).toContain(asked.data.request.id);

    const other = await taskFor(p, { title: "Stretch" });
    const skipped = await tool(ctx, p.domToken, "skip_task", { relationshipId: p.relId, occurrenceId: other });
    expect(skipped.data).toMatchObject({ outcome: "skipped", occurrence: { status: "cancelled" } });
  });

  it("excuses a past-due or missed task: at once for a Dominant, as a request for a submissive", async () => {
    const p = await connectedPair();
    const late = await taskFor(p);
    const missed = await taskFor(p, { title: "Stretch" });
    const mine = await taskFor(p, { title: "Read" });
    ctx.clock.now = NEXT_MORNING;
    await p.dom.patch(`/occurrences/${missed}`, { status: "missed" });
    // Access tokens are short-lived, so connect again the next morning.
    const domToken = (await connect(ctx, p.dom)).access_token;
    const subToken = (await connect(ctx, p.sub)).access_token;

    expect((await tool(ctx, domToken, "excuse_task", { relationshipId: p.relId, occurrenceId: late })).data).toMatchObject({ outcome: "excused", occurrence: { status: "excused" } });
    expect((await tool(ctx, domToken, "excuse_task", { relationshipId: p.relId, occurrenceId: missed })).data).toMatchObject({ outcome: "excused", occurrence: { status: "excused" } });
    expect((await tool(ctx, subToken, "excuse_task", { relationshipId: p.relId, occurrenceId: mine })).data.outcome).toBe("asked");
    // Something already settled can't be excused.
    expect((await tool(ctx, domToken, "excuse_task", { relationshipId: p.relId, occurrenceId: late })).content[0]!.text).toBe("occurrence is excused");
  });

  it("can't reach a task in someone else's dynamic", async () => {
    const p = await connectedPair();
    const theirs = await connectedPair();
    const occ = await taskFor(theirs);
    for (const name of ["complete_task", "skip_task", "excuse_task"]) expect((await tool(ctx, p.subToken, name, { relationshipId: p.relId, occurrenceId: occ })).isError, name).toBe(true);
  });

  it("opens only the routes these tools need: history edits and undo stay in the app", () => {
    for (const r of ["POST /occurrences/:id/complete", "POST /occurrences/:id/count", "POST /occurrences/:id/skip"]) expect(aiRouteAllowed(...(r.split(" ") as [string, string])), r).toBe(true);
    for (const r of ["PATCH /occurrences/:id", "POST /occurrences/:id/undo", "POST /occurrences/:id/unskip", "POST /occurrences/:id/photos"]) expect(aiRouteAllowed(...(r.split(" ") as [string, string])), r).toBe(false);
  });
});
