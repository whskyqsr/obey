import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aiRouteAllowed } from "../src/mcp/server.js";
import { setup } from "./helpers.js";
import { connect, tool } from "./aiHelpers.js";

let ctx: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(async () => ctx.close());

async function connectedPair() {
  const p = await ctx.pair();
  await p.dom.put(`/relationships/${p.relId}/ai-access`, { allowed: true });
  await p.sub.put(`/relationships/${p.relId}/ai-access`, { allowed: true });
  return { ...p, domToken: (await connect(ctx, p.dom)).access_token, subToken: (await connect(ctx, p.sub)).access_token };
}

describe("MCP rewards and consequences stay inside what the app allows", () => {
  it("lets a Dominant add, change and delete rewards, and refuses a submissive", async () => {
    const { relId, domToken, subToken } = await connectedPair();
    const refused = await tool(ctx, subToken, "add_reward", { relationshipId: relId, title: "Pick dinner", cost: 20 });
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toBe("only a Dominant can do this");

    const reward = (await tool(ctx, domToken, "add_reward", { relationshipId: relId, title: "Pick dinner", cost: 20 })).data;
    expect(reward.cost).toBe(20);
    expect((await tool(ctx, domToken, "edit_reward", { relationshipId: relId, rewardId: reward.id, cost: 25 })).data.cost).toBe(25);
    expect((await tool(ctx, subToken, "edit_reward", { relationshipId: relId, rewardId: reward.id, cost: 1 })).isError).toBe(true);
    expect((await tool(ctx, subToken, "delete_reward", { relationshipId: relId, rewardId: reward.id })).isError).toBe(true);
    expect((await tool(ctx, domToken, "delete_reward", { relationshipId: relId, rewardId: reward.id })).data).toEqual({ done: true });
  });

  it("spends the submissive's own points, then waits for the Dominant to give it", async () => {
    const { relId, dom, subId, domToken, subToken } = await connectedPair();
    const reward = (await tool(ctx, domToken, "add_reward", { relationshipId: relId, title: "Movie night", cost: 10 })).data;

    const broke = await tool(ctx, subToken, "redeem_reward", { relationshipId: relId, rewardId: reward.id });
    expect(broke.isError).toBe(true);
    expect(broke.content[0]!.text).toContain("not enough points");

    await dom.post(`/relationships/${relId}/ledger/adjust`, { userId: subId, delta: 15, note: "Good week" });
    const spent = (await tool(ctx, subToken, "redeem_reward", { relationshipId: relId, rewardId: reward.id })).data;
    expect(spent.delta).toBe(-10);

    const waiting = (await tool(ctx, domToken, "get_redemptions", { relationshipId: relId, waitingOnly: true })).data as { id: string }[];
    expect(waiting.map((w) => w.id)).toEqual([spent.id]);
    // Nobody marks their own reward given.
    expect((await tool(ctx, subToken, "mark_reward_given", { relationshipId: relId, redemptionId: spent.id })).isError).toBe(true);
    const given = (await tool(ctx, domToken, "mark_reward_given", { relationshipId: relId, redemptionId: spent.id, note: "Enjoy" })).data;
    expect(given.redeemedAt).not.toBeNull();
    expect((await tool(ctx, domToken, "get_redemptions", { relationshipId: relId, waitingOnly: true })).data).toEqual([]);
  });

  it("lets a Dominant define and assign consequences, which become tasks; a submissive can't", async () => {
    const { relId, subId, domToken, subToken } = await connectedPair();
    expect((await tool(ctx, subToken, "add_consequence", { relationshipId: relId, title: "Lines" })).isError).toBe(true);
    const c = (await tool(ctx, domToken, "add_consequence", { relationshipId: relId, title: "Lines", severity: 2 })).data;
    expect((await tool(ctx, domToken, "edit_consequence", { relationshipId: relId, consequenceId: c.id, severity: 3 })).data.severity).toBe(3);

    const give = { relationshipId: relId, consequenceId: c.id, assigneeId: subId, date: "2026-10-17", timezone: "America/New_York", reason: "Late" };
    expect((await tool(ctx, subToken, "assign_consequence", give)).isError).toBe(true);
    const task = (await tool(ctx, domToken, "assign_consequence", give)).data;
    expect(task.assignedConsequenceId).toBe(c.id);
    expect((await tool(ctx, subToken, "list_tasks", { relationshipId: relId })).data.map((t: { id: string }) => t.id)).toContain(task.id);

    expect((await tool(ctx, subToken, "delete_consequence", { relationshipId: relId, consequenceId: c.id })).isError).toBe(true);
    expect((await tool(ctx, domToken, "delete_consequence", { relationshipId: relId, consequenceId: c.id })).data).toEqual({ done: true });
  });

  it("follows the Points and Consequences switches", async () => {
    const { relId, dom, domToken } = await connectedPair();
    const c = (await tool(ctx, domToken, "add_consequence", { relationshipId: relId, title: "Corner time" })).data;
    await dom.patch(`/relationships/${relId}`, { features: { points: false, consequences: false } });
    expect((await tool(ctx, domToken, "add_reward", { relationshipId: relId, title: "Treat", cost: 1 })).content[0]!.text).toBe("Points are switched off for this dynamic.");
    expect((await tool(ctx, domToken, "get_redemptions", { relationshipId: relId })).content[0]!.text).toBe("Points are switched off for this dynamic.");
    const off = await tool(ctx, domToken, "edit_consequence", { relationshipId: relId, consequenceId: c.id, title: "Renamed" });
    expect(off.content[0]!.text).toBe("Consequences are switched off for this dynamic.");
  });

  it("stays inside the dynamic named", async () => {
    const { relId, domToken } = await connectedPair();
    const other = await connectedPair();
    const c = (await tool(ctx, domToken, "add_consequence", { relationshipId: relId, title: "Lines" })).data;
    const r = await tool(ctx, domToken, "delete_consequence", { relationshipId: other.relId, consequenceId: c.id });
    expect(r.isError).toBe(true);
  });

  it("leaves lock time and points adjustments to the app", async () => {
    const { relId, dom, sub, subId, domToken, subToken } = await connectedPair();
    const lockConsequence = (await dom.post(`/relationships/${relId}/consequences`, { title: "Extra day", lockMinutes: 1440 })).body;
    const lockReward = (await dom.post(`/relationships/${relId}/rewards`, { title: "An hour off", cost: 1, lockMinutes: 60 })).body;
    await dom.post(`/relationships/${relId}/ledger/adjust`, { userId: subId, delta: 5, note: "Start" });

    const assign = await tool(ctx, domToken, "assign_consequence", { relationshipId: relId, consequenceId: lockConsequence.id, assigneeId: subId, date: "2026-10-17", timezone: "UTC" });
    expect(assign.content[0]!.text).toBe("Lock time stays in the app.");
    expect((await tool(ctx, subToken, "redeem_reward", { relationshipId: relId, rewardId: lockReward.id })).content[0]!.text).toBe("Lock time stays in the app.");
    // A lock-time reward spent in the app still can't be given over MCP.
    const spent = (await sub.post(`/rewards/${lockReward.id}/redeem`, {})).body;
    expect((await tool(ctx, domToken, "mark_reward_given", { relationshipId: relId, redemptionId: spent.id })).content[0]!.text).toBe("Lock time stays in the app.");
    expect(aiRouteAllowed("POST", "/relationships/:id/ledger/adjust")).toBe(false);
  });
});
