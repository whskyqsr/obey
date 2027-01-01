import { pauseInput, type DynamicPause } from "@obey/contracts";
import { and, eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.js";
import { dynamicPauses, memberships } from "../db/schema.js";
import { HttpError, forbidden, notFound } from "../errors.js";
import { canManage, managers, requestScope, requireMember } from "../services/access.js";
import { pauseDto } from "../services/pauses.js";

/**
 * Pausing the whole dynamic, open-ended, until someone resumes it (Jake, 2026-11-30). While it's on, nothing due is
 * missed, reminded about or shown as to do. A Dominant (or someone on their own) pauses at once; a submissive asks and a
 * Dominant agrees. Anyone in it can resume. In-app only: an AI app can't pause or resume.
 */
export const pauseRoutes = (deps: Deps) => async (app: FastifyInstance) => {
  const { db, notifier } = deps;

  const open = async (relationshipId: string) =>
    (
      await db
        .select()
        .from(dynamicPauses)
        .where(and(eq(dynamicPauses.relationshipId, relationshipId), inArray(dynamicPauses.status, ["asked", "active"])))
    )[0] ?? null;

  const member = async (relationshipId: string, userId: string) => {
    if (requestScope.getStore()?.ai) throw forbidden("pausing is done in the app");
    return requireMember(db, relationshipId, userId);
  };

  const others = async (relationshipId: string, userId: string) =>
    (await db.select({ userId: memberships.userId }).from(memberships).where(eq(memberships.relationshipId, relationshipId)))
      .map((m) => m.userId)
      .filter((u) => u !== userId);

  const data = (relationshipId: string) => ({ type: "dynamic_pause", relationshipId });

  app.post<{ Params: { id: string } }>("/relationships/:id/pause", async (req, reply): Promise<DynamicPause> => {
    const relationshipId = req.params.id;
    const me = await member(relationshipId, req.user.id);
    if (await open(relationshipId)) throw new HttpError(409, "a pause is already asked for or on");
    const now = deps.now();
    const direct = canManage(me.role);
    const reason = pauseInput.parse(req.body ?? {}).reason || null;
    const [pause] = await db
      .insert(dynamicPauses)
      .values(
        direct
          ? { relationshipId, requestedBy: req.user.id, status: "active", createdAt: now, startedAt: now, startedBy: req.user.id, reason }
          : { relationshipId, requestedBy: req.user.id, status: "asked", createdAt: now, reason },
      )
      .returning();
    if (direct) await notifier.send(await others(relationshipId, req.user.id), { title: "Fealty", body: `${req.user.displayName} paused your dynamic`, data: data(relationshipId) });
    else await notifier.send(await managers(db, relationshipId, req.user.id), { title: "Fealty", body: `${req.user.displayName} asked to pause your dynamic`, data: data(relationshipId) });
    reply.status(201);
    return pauseDto(pause!);
  });

  /** A Dominant agrees to a submissive's ask. */
  app.post<{ Params: { id: string } }>("/relationships/:id/pause/accept", async (req): Promise<DynamicPause> => {
    const relationshipId = req.params.id;
    const me = await member(relationshipId, req.user.id);
    if (!canManage(me.role)) throw forbidden("only a Dominant can agree to a pause");
    const pause = await open(relationshipId);
    if (!pause || pause.status !== "asked") throw notFound();
    const now = deps.now();
    const [started] = await db
      .update(dynamicPauses)
      .set({ status: "active", startedAt: now, startedBy: req.user.id })
      .where(and(eq(dynamicPauses.id, pause.id), eq(dynamicPauses.status, "asked")))
      .returning();
    if (!started) throw notFound();
    if (pause.requestedBy)
      await notifier.send([pause.requestedBy], {
        title: "Fealty",
        body: `${req.user.displayName} paused your dynamic`,
        data: data(relationshipId),
        update: { relationshipId, byId: req.user.id, body: `${req.user.displayName} agreed to pause your dynamic` },
      });
    return pauseDto(started);
  });

  /** Resumes a pause that's on; takes back or declines one that's asked for. */
  app.delete<{ Params: { id: string } }>("/relationships/:id/pause", async (req, reply) => {
    const relationshipId = req.params.id;
    const me = await member(relationshipId, req.user.id);
    const pause = await open(relationshipId);
    if (!pause) throw notFound();
    const now = deps.now();
    if (pause.status === "active") {
      await db.update(dynamicPauses).set({ status: "ended", endedAt: now, endedBy: req.user.id }).where(eq(dynamicPauses.id, pause.id));
      await notifier.send(await others(relationshipId, req.user.id), { title: "Fealty", body: `${req.user.displayName} resumed your dynamic`, data: data(relationshipId) });
    } else if (pause.requestedBy === req.user.id) {
      await db.update(dynamicPauses).set({ status: "cancelled", endedAt: now, endedBy: req.user.id }).where(eq(dynamicPauses.id, pause.id));
    } else {
      if (!canManage(me.role)) throw forbidden("only a Dominant can answer this");
      await db.update(dynamicPauses).set({ status: "declined", endedAt: now, endedBy: req.user.id }).where(eq(dynamicPauses.id, pause.id));
      if (pause.requestedBy)
        await notifier.send([pause.requestedBy], {
          title: "Fealty",
          body: `${req.user.displayName} said no to pausing your dynamic`,
          data: data(relationshipId),
          update: { relationshipId, byId: req.user.id },
        });
    }
    reply.status(204);
  });
};
