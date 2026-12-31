import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { allFeatures } from "@obey/contracts";
import type { Features, Me, Member, Relationship } from "../api/types";
import { today } from "./dates";
import { storage } from "./storage";

const KEY = "obey.relationship";

interface RelState {
  me: Me;
  rel: Relationship;
  /** The signed-in user's membership in `rel`. */
  self: Member | undefined;
  /** Dominants (and switches) manage tasks, libraries and approvals. So does someone on their own (solo mode). */
  isDom: boolean;
  /** On their own in a live dynamic: they set and do their own tasks until a partner joins. */
  solo: boolean;
  /** Can start a task: a Dominant always, a submissive when the dynamic lets them add or suggest their own (rel.subTasks). */
  addsTasks: boolean;
  partners: Member[];
  /** The relationship's name, or the partners' names when it has none. */
  title: string;
  /** Which optional parts of the app this dynamic uses. */
  features: Features;
  memberName(userId: string | null | undefined): string;
  /** Opens a dynamic. An ended one opens read-only for now and is never what the app opens into next time. */
  select(id: string): void;
  /** Leaves an ended dynamic someone opened to look back on, for the live one (or starting another). */
  closePast(): void;
}

const RelContext = createContext<RelState | null>(null);

/** Ended dynamics, most recently ended first. */
export function pastDynamics(me: Me): Relationship[] {
  return me.relationships.filter((r) => r.endedAt).sort((a, b) => b.endedAt!.localeCompare(a.endedAt!));
}

/**
 * The dynamic in view. The app only ever opens into a live one: an ended dynamic is opened on purpose from Past
 * dynamics, read-only, and the app goes back to a live one (or to starting one) next time. With no live dynamic and
 * none opened, [fallback] shows instead, given a way to open a past one.
 */
export function RelationshipProvider({ me, children, fallback }: { me: Me; children: ReactNode; fallback(openPast: (id: string) => void): ReactNode }) {
  // A tapped notification names its dynamic (?rel=), so it opens in the right one from the first render.
  const [selected, setSelected] = useState(() => {
    const linked = linkedRel();
    if (linked && me.relationships.some((r) => r.id === linked && !r.endedAt)) storage.set(KEY, linked);
    return storage.get(KEY);
  });
  const [past, setPast] = useState<string | null>(null);
  const value = useMemo<RelState | null>(() => {
    const live = me.relationships.filter((r) => !r.endedAt);
    const rel = me.relationships.find((r) => r.id === past && r.endedAt) ?? live.find((r) => r.id === selected) ?? live[0];
    if (!rel) return null;
    const self = rel.members.find((m) => m.userId === me.user.id);
    const solo = !!self && rel.members.length === 1 && !rel.endedAt;
    return {
      me,
      rel,
      self,
      isDom: self ? solo || self.role !== "submissive" : false,
      solo,
      addsTasks: !!self && !rel.endedAt && (solo || self.role !== "submissive" || rel.subTasks !== "off"),
      partners: rel.members.filter((m) => m.userId !== me.user.id),
      title: relTitle(rel, me.user.id),
      features: allFeatures(rel.features),
      memberName(userId) {
        if (!userId) return "Someone";
        if (userId === me.user.id) return "You";
        return rel.members.find((m) => m.userId === userId)?.displayName ?? "Former member";
      },
      select(id) {
        if (me.relationships.find((r) => r.id === id)?.endedAt) return setPast(id);
        setPast(null);
        storage.set(KEY, id);
        setSelected(id);
      },
      closePast() {
        setPast(null);
      },
    };
  }, [me, selected, past]);
  if (!value) return <>{fallback(setPast)}</>;
  return <RelContext.Provider value={value}>{children}</RelContext.Provider>;
}

/** The dynamic a link asks for, as `?rel=` (see the API's links.ts). */
export function linkedRel(search = typeof location === "undefined" ? "" : location.search): string | null {
  return new URLSearchParams(search).get("rel");
}

/** Whether the dynamic in view has ended and is kept read-only; false outside one. */
export function useReadOnly(): boolean {
  return useContext(RelContext)?.rel.endedAt != null;
}

/**
 * Whether this person may change or delete [task]: a Dominant any task; a submissive one they added for themselves,
 * while it's still a suggestion or if the dynamic lets them add tasks straight away. Matches the API's requireOwnTask.
 */
export function canEditTask(
  s: Pick<RelState, "isDom" | "rel" | "me">,
  task: { createdBy: string; assigneeId: string; suggested?: boolean; assignedConsequenceId?: string | null },
) {
  if (s.rel.endedAt) return false;
  if (s.isDom) return true;
  const own = task.createdBy === s.me.user.id && task.assigneeId === s.me.user.id && !task.assignedConsequenceId;
  return own && (!!task.suggested || s.rel.subTasks === "on");
}

export function useRel(): RelState {
  const ctx = useContext(RelContext);
  if (!ctx) throw new Error("useRel needs a relationship");
  return ctx;
}

export function useOptionalRel(): RelState | null {
  return useContext(RelContext);
}

/** "Us", or "Kitten", or "Kitten & Pet", or a nudge to invite someone. */
export function relTitle(rel: Relationship, myId: string): string {
  if (rel.name) return rel.name;
  const names = rel.members.filter((m) => m.userId !== myId).map((m) => m.displayName);
  if (names.length === 0) return "Just you";
  return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} & ${names.at(-1)}`;
}

export const ROLE_LABEL = { dominant: "Dominant", submissive: "submissive", switch: "Switch" } as const;

/** A submissive in a dynamic that has marked a Collaring date that has come. */
export function isCollared(rel: Relationship, userId: string, on = today()): boolean {
  const m = rel.members.find((x) => x.userId === userId);
  return m?.role === "submissive" && (rel.dates ?? []).some((d) => d.label === "Collaring" && d.date <= on);
}
