import { UPDATE_DAYS, type Update, hideUpdatesInput } from "@obey/contracts";
import { and, desc, eq, gte, inArray, lt } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.js";
import type { Db } from "../db/index.js";
import { updates } from "../db/schema.js";
import { requireMember } from "../services/access.js";

const DAY = 86_400_000;

/**
 * A partner's answers and changes, kept on Today after the push (notify.ts withUpdates), so a push swiped away isn't
 * lost (Alyssa, 2026-12-21). Each one is hidden on its own or all at once, and goes after UPDATE_DAYS either way.
 */
export const updateRoutes = (deps: Deps) => async (app: FastifyInstance) => {
  const { db } = deps;

  app.get<{ Params: { id: string } }>("/relationships/:id/updates", async (req): Promise<Update[]> => {
    await requireMember(db, req.params.id, req.user.id);
    const rows = await db
      .select()
      .from(updates)
      .where(
        and(eq(updates.relationshipId, req.params.id), eq(updates.userId, req.user.id), gte(updates.createdAt, new Date(deps.now().getTime() - UPDATE_DAYS * DAY))),
      )
      .orderBy(desc(updates.createdAt))
      .limit(50);
    return rows.map((r) => ({ id: r.id, body: r.body, byId: r.byId, taskId: r.taskId, createdAt: r.createdAt.toISOString() }));
  });

  app.post<{ Params: { id: string } }>("/relationships/:id/updates/hide", async (req, reply) => {
    await requireMember(db, req.params.id, req.user.id);
    const { ids } = hideUpdatesInput.parse(req.body);
    if (ids.length) await db.delete(updates).where(and(eq(updates.relationshipId, req.params.id), eq(updates.userId, req.user.id), inArray(updates.id, ids)));
    reply.status(204);
  });
};

/** Clears updates nobody hid once they're past showing. */
export async function deleteOldUpdates(db: Db, now: Date) {
  await db.delete(updates).where(lt(updates.createdAt, new Date(now.getTime() - UPDATE_DAYS * DAY)));
}
