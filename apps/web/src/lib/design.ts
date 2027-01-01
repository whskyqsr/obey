import { storage } from "./storage";

/**
 * Round 3 (Dec 2026) is the app's design. It was built behind a preview switch; since the switch-over every page uses
 * its layouts, and `isWarm` stays only so the pages that branched on it keep compiling until the old layouts are
 * deleted. What people still choose is the look around those pages (`look` below).
 */
export type Design = "warm";
export const design: Design = "warm";

/** Always true now: round 3's page layouts. */
export const isWarm = true;

// The old preview flag, cleared so nothing stale lingers in this browser.
if (typeof window !== "undefined") storage.set("fealty.design", null);

/**
 * The look the round 3 pages wear, chosen per person in Settings > Theme: "warm" (round 3's colours, fonts, checkboxes
 * and tab bar) or "classic" (the current design's colours, fonts, diamonds and Today / Week / Us navigation, Jake,
 * Dec 31: "I just want the navigation and style (including icons) to match the current design. Everything else should
 * use the new."). Pages never ask which: layouts follow `isWarm`, style and navigation follow `warmLook`.
 */
export type Look = "warm" | "classic";
const LOOK_KEY = "fealty.look";
export const look: Look = storage.get(LOOK_KEY) === "classic" ? "classic" : "warm";

/** Round 3 pages in round 3's own look. False in Classic. */
export const warmLook = isWarm && look === "warm";

export function setLook(next: Look): void {
  storage.set(LOOK_KEY, next === "classic" ? "classic" : null);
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
