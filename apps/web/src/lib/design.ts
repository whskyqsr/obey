import { storage } from "./storage";

/**
 * Which look the app wears. "letters" is the live design; "warm" is the round 3 redesign (Dec 2026), built screen by
 * screen behind this switch so nobody sees a half-finished mix. A link with `?design=new` turns it on for this browser,
 * `?design=old` turns it off. Switching reloads, so this is read once, before the first render.
 */
export type Design = "letters" | "warm";

const KEY = "fealty.design";

function initial(): Design {
  if (typeof window === "undefined") return "letters";
  const url = new URL(window.location.href);
  const asked = url.searchParams.get("design");
  if (asked === "new" || asked === "old") {
    storage.set(KEY, asked === "new" ? "warm" : null);
    url.searchParams.delete("design");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }
  return storage.get(KEY) === "warm" ? "warm" : "letters";
}

export const design: Design = initial();

/** True while the round 3 redesign is switched on. */
export const isWarm = design === "warm";

export function setDesign(next: Design): void {
  storage.set(KEY, next === "warm" ? "warm" : null);
  window.location.reload();
}

if (typeof document !== "undefined") document.documentElement.dataset.design = design;
