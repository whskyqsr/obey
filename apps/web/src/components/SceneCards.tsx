import { useAftercarePlans, useScenes } from "../api/hooks";
import type { Scene } from "../api/types";
import { useReadOnly, useRel } from "../lib/relationship";
import { SceneTodayCards } from "../screens/SceneTodayCards";

const DAY = 86_400_000;

/** "last night" for an evening scene, "yesterday" otherwise, as the server words the push. */
const whenWas = (s: Scene) => {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: s.timezone }).format(new Date(s.occurredAt)));
  return hour >= 17 || hour < 4 ? "last night" : "yesterday";
};

/**
 * On Today, right after a scene: the others' aftercare plans until closed (for a day), and the next morning the check-in
 * until answered (for three days). Only the latest scene of each shows.
 */
export function SceneCards() {
  const { rel, me, features } = useRel();
  const readOnly = useReadOnly();
  const on = features.scenes && !readOnly;
  const scenes = useScenes(rel.id, on);
  const plans = useAftercarePlans(rel.id, on);
  if (!on || !scenes.data) return null;
  const now = Date.now();
  const fresh = scenes.data.find((s) => now - Date.parse(s.createdAt) < DAY && !s.aftercareDone);
  const theirs = (plans.data ?? []).filter((p) => p.userId !== me.user.id && (p.needs.length || p.note));
  const check = scenes.data.find(
    (s) => now >= Date.parse(s.checkFrom) && now < Date.parse(s.checkFrom) + 3 * DAY && !s.checks.some((c) => c.userId === me.user.id),
  );
  if (!(fresh && theirs.length) && !check) return null;
  // Round 3 draws these as Needs you cards (board 026).
  return <SceneTodayCards fresh={fresh} theirs={theirs} check={check} when={whenWas} />;
}
