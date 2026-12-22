import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { linkFor } from "../src/links.js";
import { setup } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(async () => ctx.close());

/** The link each push would carry, worked out the way the FCM sender does. */
const linkOf = (i = -1) => linkFor(ctx.db, ctx.notifier.sent.at(i)!.push.data);

describe("where a tapped notification opens", () => {
  it("opens the task that was done, on that occurrence, in its own dynamic", async () => {
    ctx.clock.now = new Date("2026-10-16T12:00:00Z");
    const { dom, sub, relId, subId } = await ctx.pair();
    const task = (
      await dom.post(`/relationships/${relId}/tasks`, {
        title: "Lines",
        assigneeId: subId,
        schedule: { start: "2026-10-16", rule: { freq: "daily" } },
        dueTime: "21:00",
        timezone: "America/New_York",
      })
    ).body;
    // Assigned: the new task.
    expect(await linkOf()).toBe(`/tasks/${task.id}?rel=${relId}`);
    const [first] = (await sub.get(`/relationships/${relId}/occurrences?from=2026-10-16&to=2026-10-16`)).body;
    await sub.post(`/occurrences/${first.id}/complete`);
    expect(ctx.notifier.sent.at(-1)!.push.data!.type).toBe("occurrence_completed");
    expect(await linkOf()).toBe(`/tasks/${task.id}?occurrence=${first.id}&rel=${relId}`);
  });

  it("opens a plan on its day", async () => {
    const { sub, relId } = await ctx.pair();
    const plan = (await sub.post(`/relationships/${relId}/events`, { title: "Dinner", startsAt: "2026-10-21T00:00:00.000Z", endsAt: "2026-10-21T05:00:00.000Z" })).body;
    expect(ctx.notifier.sent.at(-1)!.push.data!.type).toBe("event_changed");
    expect(await linkOf()).toBe(`/calendar?plan=${plan.id}&at=${encodeURIComponent("2026-10-21T00:00:00.000Z")}&rel=${relId}`);
  });

  it("opens the curfew, not a task page, for a curfew night", async () => {
    const { dom, sub, relId, subId } = await ctx.pair();
    const place = (await dom.post(`/relationships/${relId}/places`, { name: "Home", lat: 40.7, lng: -74 })).body;
    await dom.put(`/relationships/${relId}/curfew`, { enabled: true, assigneeId: subId, placeId: place.id, time: "22:00", until: "06:00", timezone: "America/New_York" });
    const night = (await sub.get(`/relationships/${relId}/occurrences?from=2026-10-16&to=2026-10-16&curfew=include`)).body.find((o: { curfew: boolean }) => o.curfew);
    // Curfew nights are a hidden series, so the task page couldn't find them.
    expect(await linkFor(ctx.db, { type: "occurrence_missed", occurrenceId: night.id })).toBe(`/curfew?rel=${relId}`);
  });

  it("falls back to the page an item lived on once it has gone", async () => {
    expect(await linkFor(ctx.db, { type: "event_changed", eventId: "00000000-0000-0000-0000-000000000000", relationshipId: "r1" })).toBe("/calendar?rel=r1");
    expect(await linkFor(ctx.db, { type: "occurrence_completed", occurrenceId: "00000000-0000-0000-0000-000000000000" })).toBe("/");
    expect(await linkFor(ctx.db, { type: "library_changed", kind: "protocols", relationshipId: "r1" })).toBe("/protocols?rel=r1");
    expect(await linkFor(ctx.db, { type: "relationship_ended", relationshipId: "r1" })).toBeNull();
    // One that already says where to go keeps it.
    expect(await linkFor(ctx.db, { type: "report", url: "/admin/reports" })).toBe("/admin/reports");
  });
});
