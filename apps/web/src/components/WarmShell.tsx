import { useEffect, useMemo, useState } from "react";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import type { Features } from "../api/types";
import { MenuContext, type Menu } from "../lib/menu";
import { useMoodCheckins } from "../api/hooks";
import { useRel } from "../lib/relationship";
import { useHistoryTrail } from "../lib/origin";
import { useNeedsYou } from "../lib/today";
import { endedOn } from "./PastDynamics";
import { DynamicSwitcher } from "./DynamicSwitcher";
import { InviteSheet } from "../pages/Dynamic";
import { SafeCallBanner, SafeWordSheet } from "./SafeCall";
import { SwapDialog, swapPartner } from "./RoleSwap";
import { Dialog, Icon, cx } from "./ui";
import { pageWidth, taskFormOf } from "../lib/design";
import { useCloseTaskForm, useOpenTaskForm } from "../lib/taskForm";
import { TaskEditorPage } from "../pages/TaskEditor";

/**
 * Round 3 ("Warm") app frame, behind the preview switch. Phones get a tab bar (Today, Calendar, +, Rewards, More);
 * desktop gets one sidebar (dynamic switcher, New, the three tabs, More's sections listed out, Settings at the bottom).
 * Mockups: /mnt/project-files/mockups/redesign-2026-12c/screens/ (070 More, 044/045 New, 121 desktop).
 */

export interface WarmDest {
  to: string;
  label: string;
  icon: string;
  feature?: keyof Features;
  /** Shown only while mood check-ins are on for someone in the dynamic. */
  mood?: boolean;
}

export const W_TODAY: WarmDest = { to: "/", label: "Today", icon: "today" };
export const W_CALENDAR: WarmDest = { to: "/calendar", label: "Calendar", icon: "calendar_month" };
export const W_REWARDS: WarmDest = { to: "/rewards", label: "Rewards", icon: "redeem", feature: "points" };
export const W_MORE: WarmDest = { to: "/more", label: "More", icon: "menu" };
export const W_SETTINGS: WarmDest = { to: "/settings", label: "Settings", icon: "settings" };
const W_CONSEQUENCES: WarmDest = { to: "/consequences", label: "Consequences", icon: "bolt", feature: "consequences" };

/** More's sections, in the mockup's order (070). All tasks leads on desktop (121); phones reach it from Calendar too. */
const MORE_SECTIONS: WarmDest[] = [
  { to: "/tasks", label: "All tasks", icon: "checklist" },
  { to: "/rules", label: "Rules", icon: "gavel", feature: "rules" },
  { to: "/protocols", label: "Protocols", icon: "assignment", feature: "protocols" },
  { to: "/notes", label: "Notes", icon: "sticky_note_2" },
  { to: "/journal", label: "Journal", icon: "menu_book", feature: "journal" },
  { to: "/limits", label: "Limits", icon: "checklist_rtl", feature: "limits" },
  { to: "/agreement", label: "Agreement", icon: "handshake", feature: "agreement" },
  { to: "/scenes", label: "Scenes", icon: "favorite", feature: "scenes" },
  { to: "/location", label: "Location", icon: "location_on", feature: "location" },
  { to: "/chastity", label: "Chastity", icon: "lock", feature: "chastity" },
  { to: "/stats", label: "Stats", icon: "monitoring", feature: "stats" },
  { to: "/mood", label: "Mood", icon: "mood", mood: true },
  { to: "/review", label: "Monthly review", icon: "insert_chart", feature: "review" },
  { to: "/kits", label: "Kits", icon: "inventory_2" },
];

/** What needs a second person, so it stays out of the way while someone is on their own. */
const NOT_SOLO = ["/agreement", "/chastity"];

/** More's sections for this dynamic. Consequences join them when Rewards (their usual home) is switched off. */
export function useWarmSections(): WarmDest[] {
  const { features, solo, rel } = useRel();
  const moodOn = !!useMoodCheckins(rel.id, 1).data?.settings.some((s) => s.on);
  const list = [...MORE_SECTIONS];
  if (!features.points) list.splice(2, 0, W_CONSEQUENCES);
  return list.filter((d) => (!d.feature || features[d.feature]) && (!d.mood || moodOn) && !(solo && NOT_SOLO.includes(d.to)));
}

function isActive(pathname: string, to: string) {
  if (to === "/") return pathname === "/";
  return pathname === to || pathname.startsWith(to + "/");
}

/** Pages reached from More keep the bar with More lit, and lead back to where they were opened from. */
const UNDER_MORE = ["/protocols", "/rule-log", "/dynamic", "/settings", "/places", "/curfew", "/aftercare", "/limits/edit", "/kits/new"];

/** The tab a page belongs to, and whether it's the tab's own page (no back arrow) or one opened from it. */
function placeOf(pathname: string, sections: WarmDest[], points: boolean, filler?: WarmDest): { tab: WarmDest; top: boolean } | null {
  if (pathname === "/") return { tab: W_TODAY, top: true };
  if (filler && pathname === filler.to) return { tab: filler, top: true };
  if (filler && pathname.startsWith(filler.to + "/")) return { tab: filler, top: false };
  // Rules' own other views (the Protocols toggle, the rule log) stay under Rules when it holds the spot.
  if (filler?.to === "/rules" && (pathname === "/protocols" || pathname === "/rule-log")) return { tab: filler, top: pathname === "/protocols" };
  if (filler?.to === "/rules" && pathname.startsWith("/protocols/")) return { tab: filler, top: false };
  if (pathname === W_CALENDAR.to) return { tab: W_CALENDAR, top: true };
  if (pathname === W_MORE.to) return { tab: W_MORE, top: true };
  if (points && pathname === W_REWARDS.to) return { tab: W_REWARDS, top: true };
  if (points && pathname === W_CONSEQUENCES.to) return { tab: W_REWARDS, top: false };
  if (UNDER_MORE.includes(pathname) || sections.some((d) => d.to === pathname) || pathname === W_SETTINGS.to) return { tab: W_MORE, top: false };
  // A page inside a More section (a note, a protocol, a scene, Limits' questions) sits under More too, with a back arrow.
  const first = `/${pathname.split("/")[1] ?? ""}`;
  if (first !== "/tasks" && (UNDER_MORE.includes(first) || sections.some((d) => d.to === first) || first === W_SETTINGS.to || first === "/kit"))
    return { tab: W_MORE, top: false };
  return null;
}

const DEEPER: [RegExp, string][] = [
  [/^\/tasks\/new$/, "New task"],
  [/^\/tasks\/[^/]+\/edit$/, "Edit task"],
  [/^\/tasks\/[^/]+/, "Task"],
  [/^\/notes\/[^/]+/, "Note"],
  [/^\/journal\/[^/]+/, "Journal"],
  [/^\/settings\/[^/]+/, "Settings"],
  [/^\/dynamic\/[^/]+/, "Your dynamic"],
  [/^\/kits\/new$/, "New kit"],
  [/^\/kits?\/[^/]+/, "Kit"],
  [/^\/scenes\/[^/]+/, "Scene"],
  [/^\/protocols\/[^/]+/, "Protocol"],
];

function labelFor(pathname: string, sections: WarmDest[]): string {
  const all = [W_TODAY, W_CALENDAR, W_REWARDS, W_MORE, W_SETTINGS, W_CONSEQUENCES, ...sections, { to: "/dynamic", label: "Your dynamic", icon: "" }, { to: "/rule-log", label: "Rule log", icon: "" }];
  return all.find((d) => d.to === pathname)?.label ?? DEEPER.find(([re]) => re.test(pathname))?.[1] ?? "Back";
}

interface NewType {
  label: string;
  icon: string;
  go: { to: string; params?: Record<string, string>; search?: Record<string, string> };
}

/** The + grid (044 for a Dominant, 045 for a submissive). Each opens its own form. */
function useNewTypes(): { types: NewType[]; kit: boolean } {
  const { isDom, features, solo, rel, addsTasks } = useRel();
  if (rel.endedAt) return { types: [], kit: false };
  const t: NewType[] = [];
  const add = (on: unknown, label: string, icon: string, go: NewType["go"]) => on && t.push({ label, icon, go });
  add(addsTasks, isDom || rel.subTasks === "on" ? "Task" : "Suggest a task", "task_alt", { to: "/tasks/$taskId", params: { taskId: "new" } });
  add(true, "Plan", "event", { to: "/calendar", search: { new: "1" } });
  add(isDom && features.rules, "Rule", "gavel", { to: "/rules", search: { new: "1" } });
  add(true, "Note", "sticky_note_2", { to: "/notes/$noteId", params: { noteId: "new" } });
  add(isDom && features.points, "Reward", "redeem", { to: "/rewards", search: { new: "1" } });
  add(isDom && features.consequences, "Consequence", "bolt", { to: "/consequences", search: { new: "1" } });
  add(features.journal, "Journal entry", "menu_book", { to: "/journal/$noteId", params: { noteId: "new" } });
  add(features.scenes && !solo, "Scene", "favorite", { to: "/scenes", search: { new: "1" } });
  add(features.rules, isDom ? "Broken rule" : "Own up to a rule", "receipt_long", { to: "/rule-log", search: { new: "1" } });
  add(!isDom && features.points, "Spend points", "redeem", { to: "/rewards" });
  return { types: t, kit: isDom };
}

function NewSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const { types, kit } = useNewTypes();
  const navigate = useNavigate();
  const { rel, me, self } = useRel();
  const [extra, setExtra] = useState<"swap" | "invite" | null>(null);
  const canSwap = !rel.endedAt && !rel.roleSwap && self?.role !== "switch" && !!swapPartner(rel, me.user.id);
  const openTaskForm = useOpenTaskForm();
  const go = (to: NewType["go"]) => {
    onClose();
    if (to.params?.taskId === "new") return openTaskForm({ fromNew: true });
    void navigate(to as never);
  };
  const tile = "state-layer flex items-center gap-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-3.5 text-left text-[15px] font-medium text-on-surface outline-none";
  return (
    <>
      <Dialog open={open} onClose={onClose} title="New">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {types.map((it) => (
            <button key={it.label} type="button" onClick={() => go(it.go)} className={tile}>
              <Icon name={it.icon} size={22} className="text-primary" />
              {it.label}
            </button>
          ))}
        </div>
        {kit && (
          <button type="button" onClick={() => go({ to: "/kits" })} className={cx(tile, "mt-2 w-full py-4")}>
            <Icon name="inventory_2" size={22} className="text-primary" />
            <span className="flex-1">From a kit</span>
            <Icon name="chevron_right" size={20} className="text-outline" />
          </button>
        )}
        {(canSwap || !rel.endedAt) && (
          <div className="mt-3 flex flex-wrap gap-x-5 text-label-large text-primary">
            {canSwap && (
              <button type="button" className="py-2" onClick={() => (onClose(), setExtra("swap"))}>
                Ask to swap roles
              </button>
            )}
            <button type="button" className="py-2" onClick={() => (onClose(), setExtra("invite"))}>
              Invite
            </button>
          </div>
        )}
      </Dialog>
      <SwapDialog open={extra === "swap"} onClose={() => setExtra(null)} />
      <InviteSheet open={extra === "invite"} onClose={() => setExtra(null)} />
    </>
  );
}

function Tab({ d, active, badge }: { d: WarmDest; active: boolean; badge?: number }) {
  return (
    <Link
      to={d.to}
      aria-current={active ? "page" : undefined}
      className={cx("relative flex w-16 flex-col items-center gap-0.5 pt-1 text-[11px] font-medium outline-none", active ? "text-primary" : "text-outline")}
    >
      <Icon name={d.icon} filled={active} size={24} />
      {d.label}
      {!!badge && <span className="absolute top-0 right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-on-primary">{badge}</span>}
    </Link>
  );
}

function SideItem({ d, active, badge, small }: { d: WarmDest; active: boolean; badge?: number; small?: boolean }) {
  return (
    <Link
      to={d.to}
      aria-current={active ? "page" : undefined}
      className={cx(
        "state-layer flex items-center gap-3 rounded-lg px-2.5",
        small ? "h-8 text-[14px]" : "h-10 text-[15px] font-medium",
        active ? "bg-primary-container text-on-primary-container" : "text-on-surface",
      )}
    >
      <Icon name={d.icon} size={small ? 18 : 20} className={active ? "" : "text-on-surface-variant"} />
      <span className="flex-1">{d.label}</span>
      {!!badge && <span className="text-[12px] text-on-surface-variant">{badge}</span>}
    </Link>
  );
}

export function WarmShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { rel, self, solo, features, closePast } = useRel();
  const todayBadge = useNeedsYou().count;
  const sections = useWarmSections();
  // With Rewards switched off, the phone bar's fourth spot goes to the first section that's on (Jake, Jan 1 2027), so the
  // bar always has five buttons counting +. All tasks is skipped: Calendar already leads to it.
  const filler = features.points ? undefined : (sections.find((d) => d.to !== "/tasks") ?? MORE_SECTIONS.find((d) => d.to === "/notes"));
  const place = placeOf(pathname, sections, !!features.points, filler);
  const [newOpen, setNewOpen] = useState(false);
  const [safeOpen, setSafeOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const canCall = !!self && (self.role !== "dominant" || rel.roleSwap?.status === "active") && !rel.endedAt && !solo;
  const invite = solo ? () => setInviteOpen(true) : undefined;
  useEffect(() => setNewOpen(false), [pathname]);
  const navigate = useNavigate();
  const trail = useHistoryTrail();
  const lead: Menu["lead"] = place === null ? null : place.top ? (place.tab === W_TODAY ? "switcher" : null) : "back";
  const from = lead === "back" ? trail.at(trail.index - 1) : undefined;
  const fromLabel = from ? labelFor(from, sections) : undefined;
  const home = place?.tab ?? null;
  const menu = useMemo<Menu>(
    () => ({
      lead,
      back: { label: fromLabel ?? home?.label ?? "More", go: () => (fromLabel ? window.history.back() : void navigate({ to: home?.to ?? W_MORE.to })) },
      safeWord: canCall ? () => setSafeOpen(true) : undefined,
      invite,
      banner: <SafeCallBanner />,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lead, fromLabel, home, canCall, solo],
  );
  const canAdd = !rel.endedAt;
  const tabs = [W_TODAY, W_CALENDAR, ...(features.points ? [W_REWARDS] : []), W_MORE];
  const phoneTabs = [W_TODAY, W_CALENDAR, features.points ? W_REWARDS : filler!, W_MORE];

  return (
    <MenuContext.Provider value={menu}>
      <div className="min-h-dvh bg-surface" data-nobar={!place || undefined}>
        {/* Desktop sidebar (121) */}
        <nav className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col overflow-y-auto border-r border-outline-variant bg-surface-container-lowest px-3 py-4 md:flex">
          <div className="mb-3 border-b border-outline-variant pb-3">
            <DynamicSwitcher />
          </div>
          {canAdd && (
            <button
              type="button"
              onClick={() => setNewOpen(true)}
              className="state-layer mb-3 flex h-10 items-center justify-center gap-1.5 rounded-lg bg-on-surface text-[14px] font-semibold text-surface"
            >
              <Icon name="add" size={20} />
              New
            </button>
          )}
          {tabs
            .filter((d) => d !== W_MORE)
            .map((d) => (
              <SideItem key={d.to} d={d} active={isActive(pathname, d.to) || (d === W_REWARDS && pathname === W_CONSEQUENCES.to)} badge={d === W_TODAY ? todayBadge : 0} />
            ))}
          <div className="mt-4 mb-1 px-2.5 text-[11px] font-semibold tracking-[0.06em] text-outline uppercase">More</div>
          {sections.map((d) => (
            <SideItem key={d.to} small d={d} active={isActive(pathname, d.to) || (d.to === "/rules" && pathname === "/rule-log")} />
          ))}
          <div className="min-h-4 flex-1" />
          {canCall && (
            <button type="button" onClick={() => setSafeOpen(true)} className="state-layer mb-1 flex h-10 items-center gap-3 rounded-lg px-2.5 text-[15px] font-semibold text-error">
              <Icon name="front_hand" size={20} />
              Safe call
            </button>
          )}
          <SideItem d={W_SETTINGS} active={isActive(pathname, W_SETTINGS.to) || isActive(pathname, "/dynamic")} />
        </nav>

        <main className={cx(place ? "pb-32" : "pb-10", "md:pb-10 md:pl-60")}>
          {/* The shell decides how wide a page runs (WARM.md "Page width"); pages never cap themselves. */}
          <div className={pageWidth(pathname) === "wide" ? "max-w-none" : "max-w-3xl"}>
            {rel.endedAt && (
              <div className="mx-4 flex min-h-12 items-center gap-3 border-b border-outline-variant text-body-medium text-on-surface-variant md:mx-6">
                <Icon name="inventory_2" size={20} className="shrink-0" />
                <Link to="/dynamic" className="min-w-0 flex-1 py-3 hover:underline">
                  {endedOn(rel)} · read-only
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    closePast();
                    void navigate({ to: "/" });
                  }}
                  className="state-layer -mr-2 rounded-md px-2 py-1 text-label-large text-primary"
                >
                  Close
                </button>
              </div>
            )}
            <Outlet />
          </div>
        </main>
        <TaskFormDrawer onNew={() => setNewOpen(true)} />

        {/* Phone tab bar: Today, Calendar, +, Rewards (or the first section that's on), More */}
        <nav
          className={cx(
            "fixed inset-x-0 bottom-0 z-30 flex h-[calc(76px+env(safe-area-inset-bottom))] items-start justify-around border-t border-outline-variant bg-surface-container-lowest px-2 pt-2 pb-[env(safe-area-inset-bottom)] md:hidden",
            !place && "hidden",
          )}
        >
          {phoneTabs.slice(0, 2).map((d) => (
            <Tab key={d.to} d={d} active={home === d} badge={d === W_TODAY ? todayBadge : 0} />
          ))}
          {canAdd && (
            <button
              type="button"
              aria-label="New"
              title="New"
              onClick={() => setNewOpen(true)}
              className="state-layer mt-0.5 flex h-11 w-14 shrink-0 items-center justify-center rounded-[14px] bg-on-surface text-surface"
            >
              <Icon name="add" size={26} />
            </button>
          )}
          {phoneTabs.slice(2).map((d) => (
            <Tab key={d.to} d={d} active={home === d} />
          ))}
        </nav>
        <NewSheet open={newOpen} onClose={() => setNewOpen(false)} />
        {solo && <InviteSheet open={inviteOpen} onClose={() => setInviteOpen(false)} />}
        {canCall && <SafeWordSheet open={safeOpen} onClose={() => setSafeOpen(false)} />}
      </div>
    </MenuContext.Provider>
  );
}

/** Boards 123 and 046: the task form is a panel over the page it was opened from (see lib/taskForm.ts). */
function TaskFormDrawer({ onNew }: { onNew(): void }) {
  const search = useRouterState({ select: (s) => s.location.search as Record<string, unknown> });
  const close = useCloseTaskForm();
  const form = taskFormOf(search);
  if (!form) return null;
  const back = form.fromNew ? () => (close(), onNew()) : undefined;
  return <TaskEditorPage key={form.id} taskId={form.id} start={form.start} drawer={{ onClose: close, onNew: back }} />;
}
