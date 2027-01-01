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

/** True while the round 3 redesign is switched on: its page layouts, whichever look they wear. */
export const isWarm = design === "warm";

/**
 * The look the round 3 pages wear, chosen per person in Settings > Theme: "warm" (round 3's colours, fonts, checkboxes
 * and tab bar) or "classic" (the current design's colours, fonts, diamonds and Today / Week / Us navigation, Jake,
 * Dec 31: "I just want the navigation and style (including icons) to match the current design. Everything else should
 * use the new."). Pages never ask which: layouts follow `isWarm`, style and navigation follow `warmLook`.
 */
export type Look = "warm" | "classic";
const LOOK_KEY = "fealty.look";
export const look: Look = storage.get(LOOK_KEY) === "classic" ? "classic" : "warm";

/** Round 3 pages in round 3's own look. False in Classic, and with the preview off. */
export const warmLook = isWarm && look === "warm";

export function setLook(next: Look): void {
  storage.set(LOOK_KEY, next === "classic" ? "classic" : null);
  window.location.reload();
}

export function setDesign(next: Design): void {
  storage.set(KEY, next === "warm" ? "warm" : null);
  window.location.reload();
}

if (typeof document !== "undefined") document.documentElement.dataset.design = warmLook ? "warm" : "letters";

/**
 * How wide a page's content runs on desktop, decided by the shell, never by the page (round 3). "standard" (one column:
 * lists, details, forms) stops at 3xl; "wide" (Today's two columns, Calendar, list-and-detail pages, Rewards, Settings)
 * fills the space. Both start at the same left edge, so nothing shifts sideways between pages.
 */
export type PageWidth = "standard" | "wide";

const WIDE = [/^\/$/, /^\/calendar/, /^\/notes/, /^\/journal/, /^\/rewards/, /^\/settings/];

export function pageWidth(pathname: string): PageWidth {
  return WIDE.some((r) => r.test(pathname)) ? "wide" : "standard";
}

/**
 * Round 3 desktop (board 123): the task form opens as a right-side drawer over the page it was opened from, instead
 * of a page of its own. It rides in the URL as `?form=task` (new) or `?form=task:<id>` (edit), so Back closes it and
 * keeps the page under it.
 */
export const FORM_PARAM = "form";
export function taskFormOf(search: Record<string, unknown>): { id: string; start?: string; fromNew?: boolean } | null {
  const v = search[FORM_PARAM];
  if (typeof v !== "string" || !v.startsWith("task")) return null;
  const id = v.slice(5) || "new";
  return { id, start: typeof search.formStart === "string" ? search.formStart : undefined, fromNew: !!search.formNew };
}
