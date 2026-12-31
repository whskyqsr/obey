import type { DynamicPause } from "@obey/contracts";
import { and, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import type { Tx } from "../db/index.js";
import { dynamicPauses } from "../db/schema.js";

export type Pause = typeof dynamicPauses.$inferSelect;

export const pauseDto = (p: Pause): DynamicPause => ({
  id: p.id,
  requestedBy: p.requestedBy,
  status: p.status === "active" ? "active" : "asked",
  createdAt: p.createdAt.toISOString(),
  startedAt: p.startedAt?.toISOString() ?? null,
  reason: p.reason,
});

/** Each dynamic's open pause (asked for or on), by relationship id. */
export async function openPauses(db: Tx, relationshipIds: string[]): Promise<Map<string, Pause>> {
  if (relationshipIds.length === 0) return new Map();
  const rows = await db
    .select()
    .from(dynamicPauses)
    .where(and(inArray(dynamicPauses.relationshipId, relationshipIds), inArray(dynamicPauses.status, ["asked", "active"])));
  return new Map(rows.map((r) => [r.relationshipId, r]));
}

/** The dynamic's pause that's on now, if any. */
export async function activePause(db: Tx, relationshipId: string): Promise<Pause | null> {
  const [row] = await db
    .select()
    .from(dynamicPauses)
    .where(and(eq(dynamicPauses.relationshipId, relationshipId), eq(dynamicPauses.status, "active")));
  return row ?? null;
}

/**
 * Whether the dynamic was paused at any point from [from] to [to]. A task is excused when a pause overlaps the time
 * between its deadline and when it's settled, so a pause that starts in its grace period forgives it too.
 */
export async function pausedBetween(db: Tx, relationshipId: string, from: Date, to: Date): Promise<boolean> {
  const [row] = await db
    .select({ id: dynamicPauses.id })
    .from(dynamicPauses)
    .where(
      and(
        eq(dynamicPauses.relationshipId, relationshipId),
        inArray(dynamicPauses.status, ["active", "ended"]),
        lte(dynamicPauses.startedAt, to),
        or(isNull(dynamicPauses.endedAt), gte(dynamicPauses.endedAt, from)),
      ),
    )
    .limit(1);
  return !!row;
}
