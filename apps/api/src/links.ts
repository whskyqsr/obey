import { eq } from "drizzle-orm";
import type { Db, Tx } from "./db/index.js";
import { agreementVersions, calendarEvents, notes, occurrences, reschedules, rewards, ruleLog, safeCalls, scenes, taskSeries } from "./db/schema.js";

/**
 * Where tapping a push should land, as a path in the web app: the task that was done, the plan that was added, and so
 * on. Android reads the same path and opens its own screen for it, so there's one map for both.
 *
 * `rel` names the dynamic it belongs to, so someone in two dynamics lands in the right one. Anything that has gone
 * (a deleted task or plan) falls back to the page it lived on.
 */
export async function linkFor(db: Db | Tx, data: Record<string, string> | undefined): Promise<string | null> {
  if (!data?.type) return null;
  const { type } = data;
  const at = (path: string, rel: string | null | undefined, extra: Record<string, string | null | undefined> = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
    if (rel) q.set("rel", rel);
    const s = q.toString();
    return s ? `${path}?${s}` : path;
  };
  const rel = data.relationshipId;

  if (data.url) return data.url;

  if (data.occurrenceId && type !== "curfew_home" && type !== "curfew_arrived") {
    const [o] = await db
      .select({ id: occurrences.id, taskId: occurrences.seriesId, rel: taskSeries.relationshipId, active: taskSeries.active, curfew: taskSeries.curfewUntil })
      .from(occurrences)
      .innerJoin(taskSeries, eq(taskSeries.id, occurrences.seriesId))
      .where(eq(occurrences.id, data.occurrenceId));
    if (!o) return at("/", rel);
    // A curfew night belongs to a hidden series with no task page. A broken one waits on Today, where a Dominant can
    // excuse it or say they were home after all; anything else about it opens the curfew.
    if (o.curfew) return at(type === "occurrence_missed" ? "/" : "/curfew", o.rel);
    return o.active ? at(`/tasks/${o.taskId}`, o.rel, { occurrence: o.id }) : at("/", o.rel);
  }
  if (data.taskId) {
    const [t] = await db.select({ rel: taskSeries.relationshipId, active: taskSeries.active, curfew: taskSeries.curfewUntil }).from(taskSeries).where(eq(taskSeries.id, data.taskId));
    return t?.active && !t.curfew ? at(`/tasks/${data.taskId}`, t.rel) : at("/tasks", t?.rel ?? rel);
  }

  switch (type) {
    case "reschedule_decided": {
      // The answer to a request for more time or a skip: the task it was about.
      const [r] = data.requestId
        ? await db
            .select({ occurrenceId: reschedules.occurrenceId, taskId: occurrences.seriesId, rel: reschedules.relationshipId, active: taskSeries.active, curfew: taskSeries.curfewUntil })
            .from(reschedules)
            .innerJoin(occurrences, eq(occurrences.id, reschedules.occurrenceId))
            .innerJoin(taskSeries, eq(taskSeries.id, occurrences.seriesId))
            .where(eq(reschedules.id, data.requestId))
        : [];
      if (!r) return at("/", rel);
      if (r.curfew) return at("/curfew", r.rel);
      return r.active ? at(`/tasks/${r.taskId}`, r.rel, { occurrence: r.occurrenceId }) : at("/", r.rel);
    }
    case "reschedule_requested": {
      // A Dominant answers these on Today.
      const [r] = data.requestId
        ? await db.select({ rel: reschedules.relationshipId }).from(reschedules).where(eq(reschedules.id, data.requestId))
        : data.groupId
          ? await db.select({ rel: reschedules.relationshipId }).from(reschedules).where(eq(reschedules.groupId, data.groupId)).limit(1)
          : [];
      return at("/", r?.rel ?? rel);
    }
    case "event_changed": {
      const [e] = data.eventId
        ? await db
            .select({ rel: calendarEvents.relationshipId, startsAt: calendarEvents.startsAt, startDate: calendarEvents.startDate })
            .from(calendarEvents)
            .where(eq(calendarEvents.id, data.eventId))
        : [];
      // An all-day plan's first day is a date for everyone; a timed one is an instant each app puts on its own day.
      return e ? at("/calendar", e.rel, { plan: data.eventId, at: e.startDate ?? e.startsAt.toISOString() }) : at("/calendar", rel);
    }
    case "note_comment": {
      const [n] = data.noteId ? await db.select({ rel: notes.relationshipId, kind: notes.kind }).from(notes).where(eq(notes.id, data.noteId)) : [];
      return n ? at(`/${n.kind === "journal" ? "journal" : "notes"}/${data.noteId}`, n.rel) : at("/notes", rel);
    }
    case "scene_logged":
    case "scene_side":
    case "scene_comment":
    case "scene_check": {
      const [s] = data.sceneId ? await db.select({ rel: scenes.relationshipId }).from(scenes).where(eq(scenes.id, data.sceneId)) : [];
      return s ? at(`/scenes/${data.sceneId}`, s.rel) : at("/scenes", rel);
    }
    case "rule_log": {
      const [r] = data.entryId ? await db.select({ rel: ruleLog.relationshipId }).from(ruleLog).where(eq(ruleLog.id, data.entryId)) : [];
      return at("/rule-log", r?.rel ?? rel);
    }
    case "library_changed":
      return at(data.kind === "protocols" ? "/protocols" : "/rules", rel);
    case "reward_redeemed":
    case "reward_honored": {
      const [r] = data.rewardId ? await db.select({ rel: rewards.relationshipId }).from(rewards).where(eq(rewards.id, data.rewardId)) : [];
      return at("/rewards", r?.rel ?? rel);
    }
    case "agreement_proposed":
    case "agreement_agreed":
    case "agreement_changes": {
      const [v] = data.versionId
        ? await db.select({ rel: agreementVersions.relationshipId }).from(agreementVersions).where(eq(agreementVersions.id, data.versionId))
        : [];
      return at("/agreement", v?.rel ?? rel);
    }
    case "safe_call":
    case "safe_call_cleared": {
      const [c] = data.callId ? await db.select({ rel: safeCalls.relationshipId }).from(safeCalls).where(eq(safeCalls.id, data.callId)) : [];
      return at("/", c?.rel ?? rel);
    }
    case "month_review_open":
    case "month_review":
      return at("/review", rel);
    case "chastity":
      return at("/chastity", rel);
    case "limits":
      return at("/limits", rel);
    case "location_setup":
    case "location_status":
      return at("/location", rel);
    case "mood_reply":
    case "mood_low":
    case "mood_answer":
      return at("/dynamic/mood", rel);
    case "mood_checkin_setting":
      return at("/dynamic/checkins", rel);
    case "ai_access_asked":
    case "ai_connected":
      return at("/dynamic/ai", rel);
    // Ending a dynamic, and anything else, opens the app as it is.
    case "relationship_ended":
    case "test":
      return null;
    default:
      // Requests and answers that live on Today: curfews, delays, role swaps, pauses, someone joining.
      return at("/", rel);
  }
}
