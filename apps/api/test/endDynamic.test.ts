import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { setup } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(async () => ctx.close());

const NY = "America/New_York";
const day = "from=2026-10-16&to=2026-10-20";
const task = (assigneeId: string, extra: object = {}) => ({
  title: "Kneel and write lines",
  assigneeId,
  schedule: { start: "2026-10-16", rule: { freq: "daily", interval: 1 } },
  dueTime: "21:00",
  timezone: NY,
  ...extra,
});

describe("ending a dynamic", () => {
  it("dismisses everything that was waiting on someone", async () => {
    ctx.clock.now = new Date("2026-10-16T12:00:00Z");
    const { dom, sub, relId, subId } = await ctx.pair();
    await dom.patch(`/relationships/${relId}`, { features: { chastity: true, agreement: true } });

    // Sent in for review.
    await dom.post(`/relationships/${relId}/tasks`, task(subId, { approvalRequired: true }));
    const [first, second] = (await sub.get(`/relationships/${relId}/occurrences?${day}`)).body;
    expect((await sub.post(`/occurrences/${first.id}/complete`)).body.status).toBe("submitted");
    // Asked for more time.
    expect((await sub.post(`/occurrences/${second.id}/reschedule`, { delayHours: 24, reason: "Working late" })).body.applied).toBe(false);
    // Asked to pause tasks during a plan.
    const plan = { title: "Night out", startsAt: "2026-10-18T19:00:00-04:00", endsAt: "2026-10-18T23:00:00-04:00" };
    const asked = (await sub.post(`/relationships/${relId}/events`, plan)).body;
    await ctx.db.execute(sql`update calendar_events set pause_tasks = true, pause_status = 'asked' where id = ${asked.id}`);
    // An agreement waiting to be agreed.
    const { sections } = (await dom.get(`/relationships/${relId}/agreement/template`)).body;
    expect((await dom.post(`/relationships/${relId}/agreement`, { sections })).status).toBe(201);
    // A running lock with a hygiene break asked for.
    const lockId = (await dom.post(`/relationships/${relId}/chastity`, {})).body.id;
    expect((await sub.post(`/chastity/${lockId}/lock`, {})).body.status).toBe("active");

    expect((await dom.post(`/relationships/${relId}/leave`, {})).body.endedAt).toEqual(expect.any(String));

    const occs = (await sub.get(`/relationships/${relId}/occurrences?${day}`)).body as { id: string; status: string }[];
    expect(occs.find((o) => o.id === first.id)?.status).toBe("completed");
    expect((await dom.get(`/relationships/${relId}/reschedules?status=requested`)).body).toEqual([]);
    expect((await dom.get(`/relationships/${relId}/events/pause-asks`)).body).toEqual([]);
    const agreement = (await sub.get(`/relationships/${relId}/agreement`)).body;
    expect(agreement.proposal).toBeNull();
    expect(agreement.versions).toEqual([]);
    const chastity = (await sub.get(`/relationships/${relId}/chastity`)).body;
    expect(chastity.open).toEqual([]);
    // Released, so the wearer isn't left locked in a dynamic nobody can change.
    expect(chastity.past[0]).toMatchObject({ id: lockId, status: "ended" });
  });

  it("cancels a role swap that was asked for and ends one that's running, so everyone's own role shows", async () => {
    const { dom, sub, relId, domId, subId } = await ctx.pair();
    expect((await dom.post(`/relationships/${relId}/role-swap`, {})).status).toBe(201);
    expect((await sub.post(`/relationships/${relId}/role-swap/accept`)).body.status).toBe("active");
    await sub.post(`/relationships/${relId}/leave`, {});
    const rel = (await dom.get("/me")).body.relationships.find((r: { id: string }) => r.id === relId);
    expect(rel.roleSwap).toBeNull();
    expect(Object.fromEntries(rel.members.map((m: { userId: string; role: string }) => [m.userId, m.role]))).toEqual({ [domId]: "dominant", [subId]: "submissive" });

    const other = await ctx.pair();
    expect((await other.dom.post(`/relationships/${other.relId}/role-swap`, {})).status).toBe(201);
    await other.dom.post(`/relationships/${other.relId}/leave`, {});
    expect((await other.sub.post(`/relationships/${other.relId}/role-swap/accept`)).status).not.toBe(200);
  });

  it("deletes an ended dynamic for one person, then for good once everyone has", async () => {
    const { dom, sub, relId } = await ctx.pair();
    await dom.post(`/relationships/${relId}/notes`, { bodyMd: "Shared" });
    await dom.post(`/relationships/${relId}/notes`, { bodyMd: "Mine", visibility: "private" });
    expect((await dom.del(`/relationships/${relId}`)).status).toBe(409);
    await sub.post(`/relationships/${relId}/leave`, {});

    expect((await dom.del(`/relationships/${relId}`)).status).toBe(204);
    expect((await dom.get("/me")).body.relationships).toEqual([]);
    expect((await dom.get(`/relationships/${relId}/notes`)).status).toBe(404);
    // Sub keeps their copy, with Dom still named in it.
    const kept = (await sub.get("/me")).body.relationships;
    expect(kept.map((r: { id: string }) => r.id)).toEqual([relId]);
    expect(kept[0].members.map((m: { displayName: string }) => m.displayName).sort()).toEqual(["Dom", "Sub"]);
    expect((await sub.get(`/relationships/${relId}/notes`)).body.map((n: { bodyMd: string }) => n.bodyMd)).toEqual(["Shared"]);

    expect((await sub.del(`/relationships/${relId}`)).status).toBe(204);
    const [row] = await ctx.db.execute(sql`select count(*)::int as n from relationships where id = ${relId}`);
    expect(row).toMatchObject({ n: 0 });
  });
});
