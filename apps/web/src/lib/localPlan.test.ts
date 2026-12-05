import { describe, expect, it } from "vitest";
import { localPlan, localDateOf } from "./dates";

const base = { allDay: true, startDate: "2026-12-10", endDate: "2026-12-11", startsAt: "2026-12-09T15:00:00.000Z", endsAt: "2026-12-11T15:00:00.000Z" };

describe("localPlan", () => {
  it("puts an all-day plan made in another zone on its own days here", () => {
    const e = localPlan(base);
    expect(localDateOf(new Date(e.startsAt))).toBe("2026-12-10");
    expect(new Date(e.startsAt).getHours()).toBe(0);
    expect(localDateOf(new Date(Date.parse(e.endsAt) - 1))).toBe("2026-12-11");
  });
  it("leaves timed plans and plans without dates alone", () => {
    expect(localPlan({ ...base, allDay: false })).toEqual({ ...base, allDay: false });
    expect(localPlan({ ...base, startDate: null })).toEqual({ ...base, startDate: null });
  });
});
