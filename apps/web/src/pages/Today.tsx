import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AiAccessAsk } from "../components/AiAccessAsk";
import { useNavigate } from "@tanstack/react-router";
import { useEvents, usePendingReschedules, useTasks } from "../api/hooks";
import type { Occurrence } from "../api/types";
import { DayRescheduleSheet, WholeDayContext } from "../components/DayRescheduleSheet";
import { isOverdue } from "../components/OccurrenceCard";
import { DeskRows, RowGroup, RowLink, TaskRow } from "../components/TaskRow";
import { CurfewStrip } from "../components/CurfewStrip";
import { TodayInbox } from "../components/Inbox";
import { SceneCards } from "../components/SceneCards";
import { RoleSwapCard } from "../components/RoleSwap";
import { PauseCard } from "../components/Pause";
import { ChastityToday } from "../components/Chastity";
import { SoloCards } from "../components/Solo";
import { CountdownCard } from "../components/Countdown";
import { NextUp, pickNext } from "../components/NextUp";
import { PartnerColumn } from "../components/PartnerColumn";
import { KitPrompt } from "./Kits";
import { Button, Diamond, Empty, ErrorBox, Fab, Icon, Loading, PageHeader, Section, cx } from "../components/ui";
import { isWarm } from "../lib/design";
import { Check, Tile } from "../components/kit";
import { useOpenTaskForm } from "../lib/taskForm";
import { SetupCard } from "../screens/SetupCard";
import { MoodAskCard, MoodHeaderButton, MoodNeedsYou, PartnerMoodCard } from "../screens/MoodCheckinScreen";
import { planTone } from "../lib/planColors";
import { addDays, fmtDate, fmtTime, isAllDayDue, localDateOf, today } from "../lib/dates";
import { useRel } from "../lib/relationship";
import { WIDE, useMediaQuery } from "../lib/useMediaQuery";
import { useNeedsYou, useTodayOccurrences } from "../lib/today";

const byDue = (a: Occurrence, b: Occurrence) => a.dueAt.localeCompare(b.dueAt);
const dueDay = (o: Occurrence) => localDateOf(new Date(o.dueAt));

export function TodayPage({ selected, renderTask }: { selected?: string; renderTask?(id: string, close: () => void): ReactNode }) {
  const { me, isDom, solo, rel, memberName, addsTasks } = useRel();
  const navigate = useNavigate();
  const t = today();
  const occ = useTodayOccurrences();
  const needs = useNeedsYou();

  const groups = useMemo(() => {
    const list = (occ.data ?? []).filter((o) => o.status !== "cancelled");
    const now = Date.now();
    const later = new Map<string, Occurrence[]>();
    for (const o of list.filter((o) => dueDay(o) > t && o.status === "pending").sort(byDue))
      later.set(dueDay(o), [...(later.get(dueDay(o)) ?? []), o]);
    return {
      overdue: list.filter((o) => isOverdue(o, now) && dueDay(o) < t).sort(byDue),
      today: list.filter((o) => dueDay(o) === t).sort(byDue),
      later: [...later.entries()].slice(0, 3),
    };
  }, [occ.data, t]);

  const [daySheet, setDaySheet] = useState(false);
  const pending = usePendingReschedules(rel.id);
  // Whole-day extensions cover the user's own open tasks for today; ones already asked about aren't offered again.
  const myOpenToday = useMemo(() => {
    const asked = new Set((pending.data ?? []).map((r) => r.occurrenceId));
    return groups.today.filter((o) => o.status === "pending" && o.assigneeId === me.user.id && !asked.has(o.id));
  }, [groups.today, me.user.id, pending.data]);
  const openDaySheet = useCallback(() => setDaySheet(true), []);
  const name = me.user.displayName.split(" ")[0];

  // The Dom's "Needs you" rows are taken out of the rest of today.
  const decided = new Set([...needs.review, ...needs.missed].map((o) => o.id));
  const partner = rel.members.find((m) => m.userId !== me.user.id);
  // A Dominant's own tasks get a "Yours" list under Needs you, so the partner's day and its progress are only theirs.
  const splitMine = isDom && !solo && !!partner;
  // Whoever else has tasks of their own is led by the next one, which then leaves the list below. A Dominant with a
  // partner isn't: what needs them comes first, and their own tasks sit in Yours.
  const next = useMemo(
    () => (occ.data && !splitMine ? pickNext(groups.today, me.user.id) : undefined),
    [occ.data, splitMine, groups.today, me.user.id],
  );
  const restOfToday = (isDom ? groups.today.filter((o) => !decided.has(o.id)) : groups.today).filter((o) => o.id !== next?.id);
  const isMine = (o: Occurrence) => o.assigneeId === me.user.id;
  const theirToday = splitMine ? restOfToday.filter((o) => !isMine(o)) : restOfToday;
  const yours = splitMine ? [...groups.overdue.filter(isMine), ...restOfToday.filter(isMine)] : [];
  const overdue = splitMine ? groups.overdue.filter((o) => !isMine(o)) : groups.overdue;
  const todays = groups.today.filter((o) => o.status !== "excused" && (!splitMine || !isMine(o)));
  const doneToday = todays.filter((o) => o.status === "completed" || o.status === "submitted").length;
  const wide = useMediaQuery(WIDE);
  const part = dayPart(new Date().getHours());
  const weekday = fmtDate(t, { weekday: "long" });
  const tonight = part === "evening" || part === "night" ? "tonight" : "today";
  // "two tasks", "one task": the noun stays, so the line reads as a sentence.
  const tasks = (n: number) => `${count(n)} ${n === 1 ? "task" : "tasks"}`;
  const myLeft = groups.today.filter((o) => o.status === "pending" && o.assigneeId === me.user.id).length;
  const theirLeft = groups.today.filter((o) => o.status === "pending" && o.assigneeId !== me.user.id).length;
  // One line under the greeting: what's waiting, then what's left of the day.
  const summary = !occ.data
    ? undefined
    : isDom && !solo
      ? [
          needs.count > 0 ? `${cap(count(needs.count))} ${needs.count === 1 ? "thing is" : "things are"} waiting on you.` : null,
          theirLeft > 0 ? `${partner ? memberName(partner.userId) : "They"} has ${tasks(theirLeft)} left ${tonight}.` : null,
          myLeft > 0 ? `You have ${tasks(myLeft)} left${theirLeft > 0 ? "" : ` ${tonight}`}.` : null,
          theirLeft > 0 || myLeft > 0 ? null : needs.count > 0 ? "After that, nothing until tomorrow." : "Nothing else until tomorrow.",
        ]
          .filter(Boolean)
          .join(" ")
      : todays.length === 0
        ? "Nothing due today."
        : myLeft === 0
          ? "All done for today."
          : `${cap(tasks(myLeft))} left ${tonight}.`;
  const openTaskForm = useOpenTaskForm();
  const newTask = () => openTaskForm();
  useRowShortcuts(addsTasks ? newTask : undefined);

  const listProps = {
    yours,
    overdue,
    today: theirToday,
    todays,
    doneToday,
    title: isDom && !solo && partner ? `${memberName(partner.userId)}, later ${tonight}` : `Later ${tonight}`,
    moreTime: myOpenToday.length > 1 ? () => setDaySheet(true) : undefined,
    splitMine,
    ended: !!rel.endedAt,
  };
  // Desktop with nothing for the left column (board 127): the day's lists take both columns instead of leaving one empty.
  const quiet = wide && needs.count === 0 && !next;
  const partnerNext = theirToday.filter((o) => o.status === "pending").sort((x, y) => x.dueAt.localeCompare(y.dueAt))[0];

  if (isWarm)
    return (
      <WholeDayContext.Provider value={myOpenToday.length > 1 ? openDaySheet : null}>
        <RowLink.Provider
          value={
            wide
              ? (id) => ({
                  to: "/",
                  search: { task: id },
                  current: id === selected,
                })
              : null
          }
        >
          <DeskRows.Provider value={wide}>
            {/* Round 3 desktop: what needs you on the left and the day's lists on the right (board 121); with nothing
              needing you, the partner's day on the left and Yours and Coming up on the right (board 127). */}
            <div className={cx(wide && !quiet && "grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-start gap-2")}>
              <div className="min-w-0">
                <PageHeader
                  eyebrow={fmtDate(t, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                  })}
                  title="Today"
                  actions={<MoodHeaderButton />}
                />
                {isDom && !solo && todays.length > 0 && rel.pause?.status !== "active" && (
                  <div className="px-5 pb-4 md:px-6">
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-container-high" aria-hidden>
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{
                          width: `${Math.round((doneToday / todays.length) * 100)}%`,
                        }}
                      />
                    </div>
                    {summary && <p className="mt-2 text-row-sub text-on-surface-variant">{summary}</p>}
                  </div>
                )}
                {/* The partner's latest mood and energy, always near the top (Jake, Jan 1 2027). */}
                <PartnerMoodCard />
                {/* My check-in: while one is due, or opened from the icon beside "Today", so it sits right under it. */}
                <MoodAskCard />
                {/* The setup list (boards 003–008) or "hasn't joined yet" (011). */}
                <SetupCard />
                <CountdownCard skip={next?.id} />
                <PauseCard />
                <RoleSwapCard />
                <AiAccessAsk />
                <SoloCards />
                <ChastityToday />
                <CurfewStrip />
                <SceneCards />
                {isDom && !rel.endedAt && <MoodNeedsYou />}
                {isDom && !rel.endedAt && <TodayInbox />}
                {quiet && isDom && !solo && partner && occ.data && !rel.endedAt && (
                  <div className="px-5 pb-5 md:px-6">
                    <Tile className="flex items-center gap-3 px-4 py-3.5">
                      <Icon name="check_circle" size={22} className="text-primary" />
                      <p className="min-w-0 flex-1 truncate text-row text-on-surface">
                        <span className="font-semibold">Nothing needs you</span>
                        {partnerNext && (
                          <span className="text-outline">
                            {" "}
                            · {memberName(partner.userId)}&apos;s next is {partnerNext.title}
                            {isAllDayDue(partnerNext.dueAt) ? "" : ` at ${fmtTime(partnerNext.dueAt)}`}.
                          </span>
                        )}
                      </p>
                    </Tile>
                  </div>
                )}
                {next && <NextUp o={next} />}
                {!isDom && !rel.endedAt && <TodayInbox />}
                <KitPrompt />
                {occ.isLoading && <Loading />}
                {occ.error && <ErrorBox error={occ.error} onRetry={() => occ.refetch()} />}
                {!wide && occ.data && <WarmLists {...listProps} />}
                {quiet && occ.data && (
                  <div className="grid grid-cols-2 items-start">
                    <div className="-mr-3 min-w-0">
                      <WarmLists {...listProps} part="main" />
                    </div>
                    <div className="-ml-3 min-w-0">
                      <WarmLists {...listProps} part="side" />
                    </div>
                  </div>
                )}
                <DayRescheduleSheet tasks={myOpenToday} open={daySheet} onClose={() => setDaySheet(false)} />
              </div>
              {wide && !quiet && <div className="min-w-0 pt-[88px]">{occ.data && <WarmLists {...listProps} />}</div>}
            </div>
          </DeskRows.Provider>
          {/* A row opened on desktop: the task slides in from the right over Today, as the task form does (board 123). */}
          {wide && selected && renderTask && (
            <>
              <button type="button" aria-label="Close" className="fixed inset-0 z-40 bg-scrim/30" onClick={() => navigate({ to: "/", search: {} })} />
              <aside className="fixed inset-y-0 right-0 z-50 w-[480px] overflow-y-auto border-l border-outline-variant bg-surface shadow-xl" aria-label="Task details">
                {renderTask(selected, () => navigate({ to: "/", search: {} }))}
              </aside>
            </>
          )}
        </RowLink.Provider>
      </WholeDayContext.Provider>
    );

  return (
    <WholeDayContext.Provider value={myOpenToday.length > 1 ? openDaySheet : null}>
      <RowLink.Provider
        value={
          wide
            ? (id) => ({
                to: "/",
                search: { task: id },
                current: id === selected,
              })
            : null
        }
      >
        <div className="xl:flex xl:items-start">
          <div className="min-w-0 flex-1 xl:mx-auto xl:max-w-4xl">
            <PageHeader
              hero
              title={isDom && !solo ? `Good ${part === "night" ? "evening" : part}${name ? `, ${name}` : ""}.` : `${weekday} ${part}.`}
              subtitle={rel.pause?.status === "active" ? undefined : summary}
            />
            {/* The Next block counts down on its own, so the separate countdown is only for what it doesn't cover. */}
            <CountdownCard skip={next?.id} />
            <PauseCard />
            <RoleSwapCard />
            <AiAccessAsk />
            <SoloCards />
            <ChastityToday />
            <CurfewStrip />
            <SceneCards />
            {next && <NextUp o={next} />}
            <KitPrompt />
            {isDom && !rel.endedAt && <TodayInbox />}
            {occ.isLoading && <Loading />}
            {occ.error && <ErrorBox error={occ.error} onRetry={() => occ.refetch()} />}
            {occ.data && (
              <>
                {yours.length > 0 && (
                  <Section
                    title="Yours"
                    action={
                      myOpenToday.length > 1 ? (
                        <button type="button" onClick={() => setDaySheet(true)} className="state-layer -mr-2 rounded-md px-2 py-1 text-body-medium text-primary">
                          More time for today
                        </button>
                      ) : undefined
                    }
                  >
                    <RowGroup>
                      {yours.map((o) => (
                        <TaskRow key={o.id} o={o} showDate={dueDay(o) < t} />
                      ))}
                    </RowGroup>
                  </Section>
                )}
                {overdue.length > 0 && (
                  <Section title="Overdue">
                    <RowGroup>
                      {overdue.map((o) => (
                        <TaskRow key={o.id} o={o} showDate />
                      ))}
                    </RowGroup>
                  </Section>
                )}
                <Section
                  title={
                    isDom && !solo && partner
                      ? `${memberName(partner.userId)}'s ${part === "night" ? "evening" : part}`
                      : next
                        ? `Later ${tonight}`
                        : "Today"
                  }
                  action={
                    myOpenToday.length > 1 && !splitMine ? (
                      <button type="button" onClick={() => setDaySheet(true)} className="state-layer -mr-2 rounded-md px-2 py-1 text-body-medium text-primary">
                        More time for today
                      </button>
                    ) : isDom && !solo && todays.length > 0 ? (
                      <span className="text-body-small text-on-surface-variant tabular-nums">
                        {doneToday} of {todays.length}
                      </span>
                    ) : undefined
                  }
                >
                  {isDom && !solo && todays.length > 0 && <Segments done={doneToday} total={todays.length} />}
                  {theirToday.length ? (
                    <RowGroup>
                      {theirToday.map((o) => (
                        <TaskRow key={o.id} o={o} />
                      ))}
                    </RowGroup>
                  ) : (
                    <Empty
                      icon="spa"
                      title="Nothing due today"
                      body={rel.endedAt ? "This dynamic has ended." : undefined}
                    />
                  )}
                </Section>
                {!isDom && !rel.endedAt && <TodayInbox />}
                {groups.later.length > 0 && (
                  <Section title="Later">
                    <div className="flex flex-col gap-2">
                      {groups.later.map(([day, items]) => (
                        <LaterDay key={day} day={day} items={items} />
                      ))}
                      <Button variant="text" icon="calendar_month" className="self-start" onClick={() => navigate({ to: "/calendar" })}>
                        See the week
                      </Button>
                    </div>
                  </Section>
                )}
              </>
            )}
            {wide && occ.data && <ShortcutHints dom={isDom} />}
            <DayRescheduleSheet tasks={myOpenToday} open={daySheet} onClose={() => setDaySheet(false)} />
            {/* On phones the + in the tab bar starts a task. */}
            {addsTasks && <Fab icon="add" label={isDom || rel.subTasks === "on" ? "New task" : "Suggest a task"} onClick={newTask} className="max-md:hidden" />}
          </div>
          {wide && (
            <aside
              className="sticky top-0 h-dvh w-[400px] shrink-0 overflow-y-auto border-l border-outline-variant bg-surface-container-lowest"
              aria-label={selected ? "Task details" : "At a glance"}
            >
              {selected && renderTask ? renderTask(selected, () => navigate({ to: "/", search: {} })) : <PartnerColumn />}
            </aside>
          )}
        </div>
      </RowLink.Provider>
    </WholeDayContext.Provider>
  );
}

/** The part of the day a greeting names. */
function dayPart(hour: number) {
  return hour < 5 ? "night" : hour < 12 ? "morning" : hour < 17 ? "afternoon" : hour < 22 ? "evening" : "night";
}

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const count = (n: number) => WORDS[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The partner's day as short bars, one per task, done ones in ink. */
function Segments({ done, total }: { done: number; total: number }) {
  return (
    <div className="mb-2 flex gap-1.5" aria-hidden>
      {Array.from({ length: Math.min(total, 12) }, (_, i) => (
        <span
          key={i}
          className={i < Math.round((done / total) * Math.min(total, 12)) ? "h-[3px] flex-1 bg-on-surface" : "h-[3px] flex-1 bg-outline-variant"}
        />
      ))}
    </div>
  );
}

/** J/K move between rows, X marks the focused one done, R asks for more time (a Dominant reschedules), N starts a new task (Dominant). */
function useRowShortcuts(onNew?: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      const rows = [...document.querySelectorAll<HTMLElement>("a[data-task-row]")];
      const at = rows.indexOf(el as HTMLElement);
      const key = e.key.toLowerCase();
      if (key === "j" || key === "k") {
        e.preventDefault();
        rows[Math.max(0, Math.min(rows.length - 1, at < 0 ? 0 : at + (key === "j" ? 1 : -1)))]?.focus();
      } else if ((key === "x" || key === "r") && at >= 0) {
        e.preventDefault();
        el.closest("[data-row]")
          ?.querySelector<HTMLElement>(`[data-action=${key === "x" ? "done" : "more"}]`)
          ?.click();
      } else if (key === "n" && onNew) {
        e.preventDefault();
        onNew();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onNew]);
}

function ShortcutHints({ dom }: { dom: boolean }) {
  const keys: [string, string][] = [
    ["J K", "move"],
    ["X", "done"],
    ["R", dom ? "reschedule" : "more time"],
    ...(dom ? ([["N", "new task"]] as [string, string][]) : []),
    ["Enter", "open"],
  ];
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 px-6 pb-8 text-body-small text-on-surface-variant">
      {keys.map(([k, what]) => (
        <span key={k} className="flex items-center gap-1">
          {k.split(" ").map((x) => (
            <kbd key={x} className="rounded-xs border border-outline-variant px-1.5 font-sans">
              {x}
            </kbd>
          ))}
          {what}
        </span>
      ))}
    </div>
  );
}

/** A later day, collapsed to its task names until opened. */
function LaterDay({ day, items }: { day: string; items: Occurrence[] }) {
  const [open, setOpen] = useState(false);
  const label = day === addDays(today(), 1) ? "Tomorrow" : fmtDate(day, { weekday: "long", month: "short", day: "numeric" });
  return (
    <div className="border-b border-outline-variant">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="state-layer state-row flex w-full items-center gap-3 py-3 text-left">
        <div className="min-w-0 flex-1">
          <div className="text-title-medium text-on-surface">
            {label} · {items.length} {items.length === 1 ? "task" : "tasks"}
          </div>
          {!open && <div className="truncate text-body-medium text-on-surface-variant">{items.map((o) => o.title).join(", ")}</div>}
        </div>
        <Icon name={open ? "expand_less" : "expand_more"} className="text-on-surface-variant" />
      </button>
      {open && (
        <RowGroup>
          {items.map((o) => (
            <TaskRow key={o.id} o={o} markYours />
          ))}
        </RowGroup>
      )}
    </div>
  );
}

/**
 * Round 3's lists under the Next card (boards 012, 029): Yours, Overdue, what's left today, the day's finished tasks
 * folded into one row, then Coming up (the next days' plans and tasks, daily repeats left out).
 */
function WarmLists(props: {
  yours: Occurrence[];
  overdue: Occurrence[];
  today: Occurrence[];
  todays: Occurrence[];
  doneToday: number;
  title: string;
  moreTime?: () => void;
  splitMine: boolean;
  ended: boolean;
  /** Desktop splits the lists over two columns (board 127): "main" is the partner's day, "side" is Yours and Coming up. */
  part?: "all" | "main" | "side";
}) {
  const { yours, overdue, today: list, todays, doneToday, title, moreTime, splitMine, ended, part = "all" } = props;
  const main = part !== "side";
  const side = part !== "main";
  const t = today();
  const finished = (o: Occurrence) => o.status === "completed" || o.status === "submitted" || o.status === "excused";
  const open = list.filter((o) => !finished(o));
  const done = list.filter(finished);
  const action = (
    <span className="flex items-center gap-3">
      {moreTime && (
        <button type="button" onClick={moreTime} className="text-[13px] font-semibold text-primary">
          More time for today
        </button>
      )}
      {todays.length > 0 && (
        <span className="text-[13px] text-outline tabular-nums">
          {doneToday} of {todays.length} done
        </span>
      )}
    </span>
  );
  return (
    <>
      {side && yours.length > 0 && (
        <Section title="Yours">
          <RowGroup>
            {yours.map((o) => (
              <TaskRow key={o.id} o={o} showDate={dueDay(o) < t} />
            ))}
          </RowGroup>
        </Section>
      )}
      {main && overdue.length > 0 && (
        <Section title="Overdue">
          <RowGroup>
            {overdue.map((o) => (
              <TaskRow key={o.id} o={o} showDate />
            ))}
          </RowGroup>
        </Section>
      )}
      {!main ? null : open.length > 0 ? (
        <Section title={title} action={splitMine ? undefined : action}>
          <RowGroup>
            {open.map((o) => (
              <TaskRow key={o.id} o={o} />
            ))}
          </RowGroup>
        </Section>
      ) : (
        done.length === 0 &&
        yours.length === 0 && (
          <Section>
            <Empty icon="check_circle" title="Nothing due today." body={ended ? "This dynamic has ended." : undefined} />
          </Section>
        )
      )}
      {main && done.length > 0 && <DoneFold done={done} />}
      {side && <ComingUp />}
    </>
  );
}

/** The day's finished tasks as one row ("Done · 3  Morning kneel, Stretch…"), opened in place. */
function DoneFold({ done }: { done: Occurrence[] }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="px-5 pb-5 md:px-6">
      <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="state-layer flex w-full items-center gap-2.5 px-3.5 py-3 text-left">
          <span className="flex size-[22px] shrink-0 items-center justify-center rounded-[6px] bg-primary text-on-primary">
            <Icon name="check" size={16} />
          </span>
          <span className="shrink-0 text-[14px] font-semibold text-on-surface">Done · {done.length}</span>
          <span className="min-w-0 flex-1 truncate text-[13px] text-outline">{done.map((o) => o.title).join(", ")}</span>
          <Icon name={open ? "expand_less" : "expand_more"} size={20} className="text-outline" />
        </button>
        {open && (
          <div className="flex flex-col divide-y divide-outline-variant border-t border-outline-variant px-3.5">
            {done.map((o) => (
              <TaskRow key={o.id} o={o} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** The next few days: plans, and tasks that don't repeat every day (those only show on their own day). */
function ComingUp() {
  const { rel } = useRel();
  const t = today();
  const from = addDays(t, 1);
  const to = addDays(t, 7);
  const occ = useTodayOccurrences();
  const tasks = useTasks(rel.id);
  const events = useEvents(rel.id, from, to);
  const daily = new Set((tasks.data ?? []).filter((x) => x.schedule.rule?.freq === "daily").map((x) => x.id));
  type Item = {
    key: string;
    day: string;
    endDay?: string;
    at: string;
    title: string;
    when: string;
    plan?: string;
    task?: Occurrence;
  };
  const items: Item[] = [];
  for (const o of occ.data ?? []) {
    const d = dueDay(o);
    if (d < from || d > to || o.status !== "pending" || o.curfew || daily.has(o.seriesId)) continue;
    items.push({
      key: o.id,
      day: d,
      at: o.dueAt,
      title: o.title,
      when: isAllDayDue(o.dueAt) ? "Any time" : fmtTime(o.dueAt),
      task: o,
    });
  }
  for (const e of events.data ?? []) {
    const start = e.allDay ? (e.startDate ?? localDateOf(new Date(e.startsAt))) : localDateOf(new Date(e.startsAt));
    const end = e.allDay ? (e.endDate ?? start) : localDateOf(new Date(e.endsAt));
    if (end < from || start > to) continue;
    const day = start < from ? from : start;
    items.push({
      key: e.id,
      day,
      endDay: end > day ? end : undefined,
      at: e.allDay ? `${day}T00:00` : e.startsAt,
      title: e.title,
      when: e.allDay ? (end > day ? "All days" : "All day") : `${fmtTime(e.startsAt)}–${fmtTime(e.endsAt)}`,
      plan: planTone(e, rel).dot,
    });
  }
  items.sort((a, b) => a.day.localeCompare(b.day) || a.at.localeCompare(b.at));
  if (!items.length) return null;
  const dayLabel = (i: Item) => {
    const one = `${fmtDate(i.day, { weekday: "short" })} ${Number(i.day.slice(8))}`;
    return i.endDay ? `${one}–${fmtDate(i.endDay, { day: "numeric" })}` : one;
  };
  return (
    <Section title="Coming up">
      <div className="flex flex-col divide-y divide-outline-variant rounded-xl border border-outline-variant bg-surface-container-lowest px-3.5">
        {items.slice(0, 8).map((i, n) => (
          // Same height, hairlines and checkbox as the task rows above it (boards 121, 127).
          <div key={i.key} className="-mx-3.5 flex min-h-12 items-center gap-3 px-3.5 py-2">
            <span className="w-[72px] shrink-0 text-row-sub font-semibold text-on-surface">{n > 0 && items[n - 1]!.day === i.day ? "" : dayLabel(i)}</span>
            {i.plan ? (
              <span className="grid w-[22px] shrink-0 place-items-center">
                <span className={cx("h-5 w-1 rounded-full", i.plan)} />
              </span>
            ) : (
              <Check on={false} />
            )}
            <span className="min-w-0 flex-1 truncate text-row text-on-surface">{i.title}</span>
            <span className="shrink-0 text-row-sub text-outline">{i.when}</span>
          </div>
        ))}
      </div>
    </Section>
  );
}
