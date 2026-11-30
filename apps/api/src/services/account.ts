import { and, eq, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { Db, Tx } from "../db/index.js";
import {
  agreementVersions,
  calendarEvents,
  chastityLocks,
  curfewRequests,
  devices,
  invites,
  libraryChanges,
  memberships,
  notes,
  occurrences,
  proofPhotos,
  relationships,
  reschedules,
  roleSwaps,
  dynamicPauses,
  safeCalls,
  sceneMembers,
  scenes,
  taskSeries,
  users,
} from "../db/schema.js";
import { OPEN, endLock } from "./chastity.js";
import { endSwap } from "./roleSwaps.js";

/**
 * Ends a live dynamic for everyone in it (Jake's "archive for both"): it stays readable, its schedule stops, pending
 * tasks are cancelled, open invites go, proof photos are deleted, and nothing is left waiting on anyone (see
 * dismissWaiting). False when it had already ended.
 */
export async function endRelationship(tx: Tx, relationshipId: string, endedBy: string, now: Date): Promise<boolean> {
  const [rel] = await tx
    .update(relationships)
    .set({ endedAt: now, endedBy })
    .where(and(eq(relationships.id, relationshipId), isNull(relationships.endedAt)))
    .returning();
  if (!rel) return false;
  const series = tx.select({ id: taskSeries.id }).from(taskSeries).where(eq(taskSeries.relationshipId, rel.id));
  const occs = tx.select({ id: occurrences.id }).from(occurrences).where(inArray(occurrences.seriesId, series));
  await tx.delete(proofPhotos).where(inArray(proofPhotos.occurrenceId, occs));
  await tx.update(occurrences).set({ photoCount: 0 }).where(inArray(occurrences.seriesId, series));
  await tx
    .update(occurrences)
    .set({ status: "cancelled" })
    .where(and(inArray(occurrences.seriesId, series), eq(occurrences.status, "pending")));
  await tx.update(taskSeries).set({ active: false }).where(eq(taskSeries.relationshipId, rel.id));
  await tx.delete(invites).where(eq(invites.relationshipId, rel.id));
  await dismissWaiting(tx, rel.id, endedBy, now);
  return true;
}

/**
 * Clears everything in an ended dynamic that was waiting on someone's answer or attention (Jake, 2026-11-30: "everything
 * that needs the person's review should just be dismissed"), so nothing lingers on Today or keeps asking:
 * - tasks sent in for review count as done, with no review and no points;
 * - unanswered asks go: more time, curfew, pausing tasks for a plan, and an agreement version nobody agreed to;
 * - a role swap asked for is cancelled, and a running one ends so everyone's own role is what the archive shows;
 * - a pause asked for is cancelled, and one that's on ends;
 * - a chastity lock asked for is cancelled, and a running one is released, which unseals the keybox photo;
 * - notices that wait to be seen are marked seen: low moods, misses, plan and rule changes, delays, scene check-ins,
 *   aftercare cards and open safe calls.
 */
export async function dismissWaiting(tx: Tx, relationshipId: string, by: string | null, now: Date) {
  const series = tx.select({ id: taskSeries.id }).from(taskSeries).where(eq(taskSeries.relationshipId, relationshipId));
  await tx.update(occurrences).set({ status: "completed" }).where(and(inArray(occurrences.seriesId, series), eq(occurrences.status, "submitted")));
  await tx.update(occurrences).set({ missConfirmedAt: now }).where(and(inArray(occurrences.seriesId, series), eq(occurrences.status, "missed"), isNull(occurrences.missConfirmedAt)));
  await tx.update(occurrences).set({ moodSeenAt: now }).where(and(inArray(occurrences.seriesId, series), lte(occurrences.mood, 2), isNull(occurrences.moodSeenAt)));

  await tx.delete(reschedules).where(and(eq(reschedules.relationshipId, relationshipId), eq(reschedules.status, "requested")));
  await tx.update(reschedules).set({ seenAt: now }).where(and(eq(reschedules.relationshipId, relationshipId), eq(reschedules.usedAllowance, true), isNull(reschedules.seenAt)));
  await tx.delete(curfewRequests).where(and(eq(curfewRequests.relationshipId, relationshipId), eq(curfewRequests.status, "pending")));
  await tx
    .update(calendarEvents)
    .set({ pauseTasks: false, pauseStatus: null })
    .where(and(eq(calendarEvents.relationshipId, relationshipId), eq(calendarEvents.pauseStatus, "asked")));
  await tx.update(calendarEvents).set({ changeSeenAt: now }).where(and(eq(calendarEvents.relationshipId, relationshipId), isNotNull(calendarEvents.changedBy), isNull(calendarEvents.changeSeenAt)));
  await tx
    .delete(agreementVersions)
    .where(and(eq(agreementVersions.relationshipId, relationshipId), inArray(agreementVersions.status, ["proposed", "changes_requested"])));
  await tx.delete(libraryChanges).where(eq(libraryChanges.relationshipId, relationshipId));

  await tx
    .update(roleSwaps)
    .set({ status: "cancelled", endedAt: now, endedBy: by })
    .where(and(eq(roleSwaps.relationshipId, relationshipId), eq(roleSwaps.status, "pending")));
  for (const swap of await tx.select().from(roleSwaps).where(and(eq(roleSwaps.relationshipId, relationshipId), eq(roleSwaps.status, "active")))) {
    await endSwap(tx, swap, by, now);
  }
  await tx
    .update(dynamicPauses)
    .set({ status: "cancelled", endedAt: now, endedBy: by })
    .where(and(eq(dynamicPauses.relationshipId, relationshipId), eq(dynamicPauses.status, "asked")));
  await tx
    .update(dynamicPauses)
    .set({ status: "ended", endedAt: now, endedBy: by })
    .where(and(eq(dynamicPauses.relationshipId, relationshipId), eq(dynamicPauses.status, "active")));
  for (const lock of await tx.select().from(chastityLocks).where(and(eq(chastityLocks.relationshipId, relationshipId), inArray(chastityLocks.status, [...OPEN])))) {
    if (lock.status === "pending") {
      await tx.update(chastityLocks).set({ status: "cancelled", endedAt: now, endedBy: by }).where(eq(chastityLocks.id, lock.id));
    } else await endLock(tx, lock, by, "released", now);
  }

  const sceneIds = tx.select({ id: scenes.id }).from(scenes).where(eq(scenes.relationshipId, relationshipId));
  await tx.update(sceneMembers).set({ checkSeenAt: now }).where(and(inArray(sceneMembers.sceneId, sceneIds), isNotNull(sceneMembers.checkAt), isNull(sceneMembers.checkSeenAt)));
  await tx.update(sceneMembers).set({ aftercareDoneAt: now }).where(and(inArray(sceneMembers.sceneId, sceneIds), isNull(sceneMembers.aftercareDoneAt)));
  await tx.update(safeCalls).set({ clearedAt: now, clearedBy: by }).where(and(eq(safeCalls.relationshipId, relationshipId), isNull(safeCalls.clearedAt)));
}

/**
 * Deletes an ended dynamic outright once nobody is left to look back on it: every member has deleted it from their list
 * or deleted their account. Everything in it goes with it.
 */
export async function purgeIfAbandoned(tx: Tx, relationshipId: string): Promise<boolean> {
  const [keeping] = await tx
    .select({ userId: memberships.userId })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.relationshipId, relationshipId), isNull(memberships.hiddenAt), sql`${users.authUid} not like 'deleted:%'`))
    .limit(1);
  if (keeping) return false;
  await tx.delete(relationships).where(and(eq(relationships.id, relationshipId), isNotNull(relationships.endedAt)));
  return true;
}

/**
 * Deletes an account. A dynamic only this person is in goes entirely. One shared with others ends for everyone, and
 * the others keep their read-only copy of what was shared, now credited to "Deleted account"; this person's private
 * notes, journal and photos go. Returns who should hear that their dynamic ended.
 */
export async function deleteAccount(db: Db, userId: string, now: Date): Promise<{ ended: { relationshipId: string; others: string[] }[] }> {
  return db.transaction(async (tx) => {
    const mine = (await tx.select({ id: memberships.relationshipId }).from(memberships).where(eq(memberships.userId, userId))).map((m) => m.id);
    const ended: { relationshipId: string; others: string[] }[] = [];
    for (const relationshipId of mine) {
      const others = (
        await tx
          .select({ userId: memberships.userId })
          .from(memberships)
          .where(and(eq(memberships.relationshipId, relationshipId), ne(memberships.userId, userId)))
      ).map((m) => m.userId);
      if (!others.length) {
        await tx.delete(relationships).where(eq(relationships.id, relationshipId));
        continue;
      }
      if (await endRelationship(tx, relationshipId, userId, now)) ended.push({ relationshipId, others });
    }
    await tx.delete(notes).where(and(eq(notes.authorId, userId), or(eq(notes.visibility, "private"), eq(notes.kind, "journal"))));
    await tx.delete(proofPhotos).where(eq(proofPhotos.uploaderId, userId));
    await tx.delete(devices).where(eq(devices.userId, userId));
    // The row stays so the others' archive still has an author; nothing in it identifies the person, and the new
    // auth uid can never match a sign-in, so signing up again starts a fresh account.
    await tx
      .update(users)
      .set({
        authUid: `deleted:${userId}`,
        displayName: "Deleted account",
        email: null,
        avatar: null,
        avatarType: null,
        avatarUpdatedAt: null,
        quietStart: null,
        quietEnd: null,
        timezone: null,
        mutedNotifications: [],
      })
      .where(eq(users.id, userId));
    // A dynamic everyone else already deleted from their list has nobody left to keep it.
    for (const relationshipId of mine) await purgeIfAbandoned(tx, relationshipId);
    return { ended };
  });
}
