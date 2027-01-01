import { useEffect, useMemo, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEvents, useOccurrences, useTasks } from "../api/hooks";
import { isWarm } from "../lib/design";
import { TaskRow } from "../components/TaskRow";
import { Icon } from "../components/ui";
import type { CalendarEvent, Occurrence } from "../api/types";
import { EventDialog, eventOn, eventWhen } from "../components/EventDialog";
import { useMediaQuery } from "../lib/useMediaQuery";
import { OccurrenceCard, isOverdue } from "../components/OccurrenceCard";
import { Button, Diamond, Dialog, type DiamondState, ErrorBox, Fab, IconButton, Loading, PageHeader, SegmentedButtons, cx } from "../components/ui";
import { useOpenOnNew } from "../lib/newParam";
import { PlanKey, WeekColumns } from "../components/WeekColumns";
import { WarmWeekDesk } from "../screens/WarmWeekDesk";
import { ViewToggle } from "../components/kit";
import { addDays, addMonths, daysBetween, fmtDate, fmtMonth, fmtTime, localDateOf, monthGrid, startOfWeek, today } from "../lib/dates";
import { storage } from "../lib/storage";
import { useRel } from "../lib/relationship";
import { useOpenTaskForm } from "../lib/taskForm";
import { planLegend, planTone } from "../lib/planColors";
import type { WeekStart } from "../api/types";

type View = "week" | "month";
/** All-day and multi-day plans head their days, like any calendar. */
const inTopStrip = (e: CalendarEvent) => e.allDay || new Date(e.endsAt).getTime() - new Date(e.startsAt).getTime() >= 86_400_000;
const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const weekdayLabels = (ws: WeekStart) => (ws === "mon" ? WEEKDAY_LABELS : ["Sun", ...WEEKDAY_LABELS.slice(0, 6)]);

export function CalendarPage() {
  const { rel, isDom, me, addsTasks } = useRel();
  const weekStart = me.user.weekStart ?? "sun";
  const navigate = useNavigate();
  const openTaskForm = useOpenTaskForm();
  const [view, setViewState] = useState<View>(() => (storage.get("obey.calendar.view") === "month" ? "month" : "week"));
  const setView = (v: View) => {
    storage.set("obey.calendar.view", v);
    setViewState(v);
  };
  // Desktop gets a real calendar: an hourly week and a month with plans spanning their days.
  const desk = useMediaQuery("(min-width: 1024px)");
  const [anchor, setAnchor] = useState(today());
  // The month opens on the whole month; tap a day to see just it, and tap it again (or "All month") to go back.
  const [selected, setSelected] = useState<string | null>(null);

  const days = view === "week" ? daysBetween(startOfWeek(anchor, weekStart), addDays(startOfWeek(anchor, weekStart), 6)) : monthGrid(anchor, weekStart);
  const from = days[0]!;
  const to = days[days.length - 1]!;
  const occ = useOccurrences(rel.id, from, to);
  const events = useEvents(rel.id, from, to);
  const eventsOn = (d: string) => (events.data ?? []).filter((e) => eventOn(e, d));
  const clashing = useMemo(() => new Set((events.data ?? []).flatMap((e) => e.conflictIds)), [events.data]);
  // Round 3 month: plans of a day or more packed into lanes (up to three), so each keeps its row from day to day.
  const monthLanes = useMemo(() => {
    const long = (events.data ?? []).filter(inTopStrip).sort((x, y) => x.startsAt.localeCompare(y.startsAt) || x.id.localeCompare(y.id));
    const rows: CalendarEvent[][] = [];
    for (const e of long) {
      const lane = rows.find((r) => r.every((x) => x.endsAt <= e.startsAt || x.startsAt >= e.endsAt));
      if (lane) lane.push(e);
      else if (rows.length < 3) rows.push([e]);
    }
    const shortOn = (d: string) => (events.data ?? []).find((e) => !inTopStrip(e) && eventOn(e, d));
    return { rows, short: shortOn };
  }, [events.data]);
  // undefined: closed; null: a new plan; otherwise that plan.
  const [plan, setPlan] = useState<CalendarEvent | null | undefined>(undefined);
  // The + menu's "Plan".
  useOpenOnNew(() => setPlan(null), !rel.endedAt);

  // A tapped notification about a plan (`?plan=…&at=…`): go to the plan's day, then open it once that range has loaded.
  const linkedPlan = useRouterState({ select: (s) => (s.location.search as Record<string, unknown>).plan });
  const linkedAt = useRouterState({ select: (s) => (s.location.search as Record<string, unknown>).at });
  const linkedDay =
    typeof linkedAt !== "string"
      ? null
      : /^\d{4}-\d{2}-\d{2}$/.test(linkedAt)
        ? linkedAt
        : isNaN(Date.parse(linkedAt))
          ? null
          : localDateOf(new Date(linkedAt));
  useEffect(() => {
    if (linkedDay) setAnchor(linkedDay);
  }, [linkedDay]);
  useEffect(() => {
    if (typeof linkedPlan !== "string" || !events.isSuccess || events.isFetching) return;
    if (linkedDay && !days.includes(linkedDay)) return;
    const found = events.data.find((e) => e.id === linkedPlan);
    if (found) setPlan(found);
    void navigate({ to: ".", search: {}, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedPlan, events.data, events.isFetching, from]);

  const byDay = useMemo(() => {
    const map = new Map<string, Occurrence[]>();
    for (const o of occ.data ?? []) {
      if (o.status === "cancelled") continue;
      const d = localDateOf(new Date(o.dueAt));
      map.set(d, [...(map.get(d) ?? []), o]);
    }
    for (const list of map.values()) list.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    return map;
  }, [occ.data]);

  const step = (dir: 1 | -1) => {
    setAnchor((a) => (view === "week" ? addDays(a, 7 * dir) : addMonths(a, dir)));
    if (view === "month") setSelected(null);
  };
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  // "Oct 18–24", or "Oct 25–Nov 1" across a month.
  const range = `${fmtDate(from, { month: "short", day: "numeric" })}–${sameMonth ? Number(to.slice(8)) : fmtDate(to, { month: "short", day: "numeric" })}`;
  const t = today();
  const thisWeek = startOfWeek(t, weekStart);
  const shownWeek = startOfWeek(anchor, weekStart);
  const weekName =
    shownWeek === thisWeek ? "This week" : shownWeek === addDays(thisWeek, 7) ? "Next week" : shownWeek === addDays(thisWeek, -7) ? "Last week" : range;
  const heading = view === "month" ? (anchor.slice(0, 4) === t.slice(0, 4) ? fmtDate(anchor, { month: "long" }) : fmtMonth(anchor)) : weekName;
  const away = view === "month" ? anchor.slice(0, 7) !== t.slice(0, 7) : shownWeek !== thisWeek;
  // Phone week rows start closed; tap a day to open it.
  const [openDay, setOpenDay] = useState(isWarm ? today() : "");
  const tasks = useTasks(rel.id);
  const daily = useMemo(() => new Set((tasks.data ?? []).filter((x) => x.schedule.rule?.freq === "daily").map((x) => x.id)), [tasks.data]);
  const month = anchor.slice(0, 7);
  const selectedItems = selected ? (byDay.get(selected) ?? []) : [];
  const [detailId, setDetailId] = useState<string | null>(null);
  const detail = occ.data?.find((o) => o.id === detailId);
  // Like a new calendar event: on the picked day in month view, else today if it's on screen, else the week's first day.
  // Away from the current week or month, a "Current" button sits in a header row that's already there, so the calendar
  // doesn't move down (Jake).
  const back = away && (
    <Button
      variant="text"
      className="px-3"
      aria-label={view === "month" ? "Back to this month" : "Back to this week"}
      onClick={() => {
        setAnchor(t);
        setSelected(null);
      }}
    >
      Current
    </Button>
  );
  const newTaskDay = view === "month" ? (selected ?? (t.startsWith(month) ? t : `${month}-01`)) : days.includes(t) ? t : from;

  return (
    <>
      <PageHeader
        hero
        title={isWarm ? "Calendar" : heading}
        subtitle={isWarm && !desk ? (view === "month" ? fmtMonth(anchor) : range) : undefined}
        // Phones keep the icons in the header row; desktop puts All tasks with the rest so it doesn't sit on a row of its own.
        tools={
          desk ? undefined : (
            <>
              {back}
              <IconButton icon="checklist" label="All tasks" onClick={() => void navigate({ to: "/tasks" })} />
              <IconButton
                icon={view === "month" ? "view_week" : "calendar_month"}
                label={view === "month" ? "Show the week" : "Show the month"}
                onClick={() => setView(view === "month" ? "week" : "month")}
              />
            </>
          )
        }
        actions={
          isWarm && desk ? (
            // Round 3 desktop (board 122): "Current", then the range between the arrows, then All tasks and the
            // week/month toggle. "Current" sits left of the arrows and the range has a fixed width, so the arrows never
            // move under the cursor while you click through months or weeks.
            <>
              {back}
              <span className="mr-2 flex items-center gap-1 text-row text-on-surface">
                <IconButton icon="chevron_left" label={view === "month" ? "Previous month" : "Previous week"} onClick={() => step(-1)} />
                <span className="w-40 text-center tabular-nums">{view === "month" ? fmtMonth(anchor) : range}</span>
                <IconButton icon="chevron_right" label={view === "month" ? "Next month" : "Next week"} onClick={() => step(1)} />
              </span>
              <IconButton icon="checklist" label="All tasks" onClick={() => void navigate({ to: "/tasks" })} />
              <ViewToggle
                value={view}
                onChange={setView}
                views={[
                  { id: "week", icon: "view_week", label: "Week" },
                  { id: "month", icon: "calendar_month", label: "Month" },
                ]}
              />
            </>
          ) : (
          <>
            {desk && <IconButton icon="checklist" label="All tasks" onClick={() => void navigate({ to: "/tasks" })} className="mr-1" />}
            {desk && back}
            {view === "week" && heading !== range && !(isWarm && !desk) && <span className="mr-1 text-body-large text-on-surface-variant">{range}</span>}
            <IconButton icon="chevron_left" label={view === "month" ? "Previous month" : "Previous week"} onClick={() => step(-1)} />
            <IconButton icon="chevron_right" label={view === "month" ? "Next month" : "Next week"} onClick={() => step(1)} />
            {desk && (
              <SegmentedButtons
                className="ml-2"
                value={view}
                onChange={setView}
                options={[
                  { value: "week", label: "Week" },
                  { value: "month", label: "Month" },
                ]}
              />
            )}
          </>
          )
        }
      />
      {occ.error && <ErrorBox error={occ.error} onRetry={() => occ.refetch()} />}

      {view === "month" ? (
        // Letters month (mockup 13): serif dates with a diamond for the day's tasks and an accent bar for plans, then the
        // chosen day as hairline rows. Desktop puts the day beside the month.
        <div className="px-4 md:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-12">
          <div>
            <div className="grid grid-cols-7 text-center text-label-medium text-on-surface-variant">
              {weekdayLabels(weekStart).map((d, i) => (
                <div key={i} className="py-2" aria-label={d}>
                  {d[0]}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-y-1">
              {days.map((d) => {
                if (!d.startsWith(month)) return <span key={d} aria-hidden />;
                const items = byDay.get(d) ?? [];
                const plans = eventsOn(d).length > 0;
                const on = selected === d;
                const state = monthState(items);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelected(on ? null : d)}
                    aria-pressed={on}
                    aria-label={fmtDate(d, { weekday: "long", month: "long", day: "numeric" })}
                    className={cx(
                      "state-layer mx-auto flex h-[52px] w-full max-w-[52px] flex-col items-center justify-start rounded-md pt-1 lg:h-[72px] lg:max-w-[72px] lg:pt-2",
                      on && (isWarm ? "bg-primary" : "bg-on-surface"),
                      isWarm && "max-w-none rounded-none lg:max-w-none",
                    )}
                  >
                    <span
                      className={cx(
                        isWarm ? "font-serif text-row leading-7 font-medium lg:text-panel-title" : "font-serif text-[22px] leading-7 lg:text-[30px] lg:leading-9",
                        on ? (isWarm ? "text-on-primary" : "text-surface") : d === t ? "text-primary" : "text-on-surface",
                      )}
                    >
                      {Number(d.slice(8))}
                    </span>
                    {isWarm ? (
                      // Round 3 month: only missed days get a mark (a red dot). Each plan of a day or more is one line
                      // in its person's colour, in its own lane, running unbroken from its first day to its last.
                      <span className="relative flex w-full flex-col items-center gap-0.5 pt-0.5">
                        <span className="flex h-[5px] items-center">{state === "owed" && !on && <span className="size-[5px] rounded-full bg-error" />}</span>
                        {monthLanes.rows.map((lane, i) => {
                          const e = lane.find((x) => eventOn(x, d));
                          // A short plan takes the first lane the long ones leave free, so its week keeps its height.
                          const free = monthLanes.rows.findIndex((r) => !r.some((x) => eventOn(x, d)));
                          const short = monthLanes.short(d);
                          if (!e && short && i === free) return <span key={i} className={cx("h-[3px] w-4 rounded-full", planTone(short, rel).dot)} />;
                          if (!e) return <span key={i} className="h-[3px]" />;
                          const first = localDateOf(new Date(e.startsAt)) >= d;
                          const last = localDateOf(new Date(new Date(e.endsAt).getTime() - 1)) <= d;
                          return (
                            <span
                              key={i}
                              title={e.title}
                              className={cx("h-[3px] self-stretch", planTone(e, rel).dot, first && "ml-1.5 rounded-l-full", last && "mr-1.5 rounded-r-full")}
                            />
                          );
                        })}
                        {monthLanes.short(d) && monthLanes.rows.every((r) => r.some((x) => eventOn(x, d))) && (
                          <span className={cx("h-[3px] w-4 rounded-full", planTone(monthLanes.short(d)!, rel).dot)} />
                        )}
                      </span>
                    ) : (
                      <span className="flex h-2 items-center gap-1.5">
                        {state && !on && <Diamond state={state} size={6} />}
                        {state && on && <span className="size-[6px] rotate-45 bg-surface" />}
                        {plans && <span className={cx("h-[3px] w-3 rounded-full", on ? "bg-surface" : "bg-primary")} />}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <section className={cx("mt-6 lg:mt-0 lg:border-t-0 lg:pt-2", !isWarm && "border-t border-outline-variant pt-5")}>
            <div className="mb-2 flex min-h-8 items-center justify-between gap-4">
              <h2 className={isWarm ? "px-1 text-group text-outline" : "eyebrow"}>
                {selected ? fmtDate(selected, { weekday: "long", month: "short", day: "numeric" }) : "All month"}
              </h2>
              {selected && (
                <Button variant="text" className="-my-2 -mr-3 px-3" onClick={() => setSelected(null)}>
                  All month
                </Button>
              )}
            </div>
            {occ.isLoading ? (
              <Loading />
            ) : !selected ? (
              <MonthOverview
                warm={isWarm}
                month={month}
                occurrences={(occ.data ?? []).filter((o) => o.status !== "cancelled")}
                events={events.data ?? []}
                onOpenTask={(o) => void navigate({ to: "/tasks/$taskId", params: { taskId: o.seriesId } })}
                onOpenPlan={setPlan}
              />
            ) : selectedItems.length || eventsOn(selected).length ? (
              <div className="flex flex-col">
                {eventsOn(selected).map((e) => (
                  <EventItem key={e.id} e={e} onOpen={() => setPlan(e)} large />
                ))}
                {isWarm
                  ? selectedItems.length > 0 && (
                      <div className="mt-2 divide-y divide-outline-variant rounded-xl border border-outline-variant bg-surface-container-lowest px-3.5">
                        {selectedItems.map((o) => (
                          <TaskRow key={o.id} o={o} compact />
                        ))}
                      </div>
                    )
                  : selectedItems.map((o) => <DayRow key={o.id} o={o} clash={clashing.has(o.id)} onOpen={() => setDetailId(o.id)} />)}
              </div>
            ) : (
              <p className="py-3 text-body-medium text-on-surface-variant">Nothing that day.</p>
            )}
          </section>
        </div>
      ) : desk && isWarm ? (
        <WarmWeekDesk
          days={days}
          byDay={byDay}
          events={events.data ?? []}
          daily={daily}
          loading={occ.isLoading}
          onOpenTask={(o) => setDetailId(o.id)}
          onOpenPlan={setPlan}
        />
      ) : desk ? (
        <WeekColumns
          days={days}
          occurrences={(occ.data ?? []).filter((o) => o.status !== "cancelled")}
          events={events.data ?? []}
          clashing={clashing}
          onOpenTask={(o) => setDetailId(o.id)}
          onOpenEvent={setPlan}
        />
      ) : isWarm ? (
        <WarmWeek
          days={days}
          byDay={byDay}
          eventsOn={eventsOn}
          daily={daily}
          openDay={openDay}
          setOpenDay={setOpenDay}
          loading={occ.isLoading}
          onOpenPlan={setPlan}
        />
      ) : (
        // Letters: one hairline row per day, a diamond for each task, and a word on how it went. Tap a day to open it.
        <div className="mx-4 border-t border-outline-variant md:mx-6">
          {days.map((d) => {
            const items = byDay.get(d) ?? [];
            // Like any calendar: all-day and multi-day plans head the day.
            const dayEvents = eventsOn(d).sort((a, b) => Number(inTopStrip(b)) - Number(inTopStrip(a)) || a.startsAt.localeCompare(b.startsAt));
            const open = d === openDay;
            return (
              <div
                key={d}
                className={cx(
                  "border-b border-outline-variant",
                  d === t && "-mx-4 border-l-2 border-l-primary bg-surface-container-lowest px-[14px] md:-mx-6 md:px-[22px]",
                )}
              >
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenDay(open ? "" : d)}
                  className="state-layer state-row flex min-h-[68px] w-full items-center gap-4 py-2 text-left"
                >
                  <span className="flex w-10 shrink-0 flex-col">
                    <span className="text-label-medium text-on-surface-variant">{fmtDate(d, { weekday: "short" })}</span>
                    <span className={cx("font-serif text-[28px] leading-7", d === t ? "text-primary" : "text-on-surface")}>{Number(d.slice(8))}</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-3" aria-hidden>
                    {items.map((o) => (
                      <Diamond key={o.id} state={dayState(o)} size={12} />
                    ))}
                  </span>
                  <span className={cx("shrink-0 text-body-medium", items.some((o) => dayState(o) === "owed") ? "text-error" : "text-on-surface-variant")}>
                    {daySummary(items, dayEvents, d, t, occ.isLoading)}
                  </span>
                </button>
                {open && (items.length > 0 || dayEvents.length > 0) && (
                  <div className="flex flex-col gap-1 pb-3 pl-14">
                    {dayEvents.map((e) => (
                      <EventItem key={e.id} e={e} onOpen={() => setPlan(e)} />
                    ))}
                    {items.map((o) => (
                      <WeekItem key={o.id} o={o} clash={clashing.has(o.id)} onOpen={() => setDetailId(o.id)} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {!(desk && view === "week") && (events.data?.length ?? 0) > 0 && <PlanKey items={planLegend(rel, me.user.id)} className="mx-4 mt-4 md:mx-6" />}
      <Dialog
        open={!!detail}
        onClose={() => setDetailId(null)}
        actions={
          <Button variant="text" onClick={() => setDetailId(null)}>
            Close
          </Button>
        }
      >
        {detail && <OccurrenceCard o={detail} showDate />}
      </Dialog>
      <EventDialog event={plan ?? null} day={newTaskDay} open={plan !== undefined} onClose={() => setPlan(undefined)} />
      {/* One + New, as on every page: whoever can add tasks picks a task or a plan; anyone else starts a plan. On phones the + in the tab bar does this. */}
      {/* Round 3 has its + in the tab bar and the sidebar. */}
      {!isWarm && (
      <Fab
        icon="add"
        label={addsTasks ? "New task or plan" : "New plan"}
        className="max-md:hidden"
        onClick={addsTasks ? undefined : () => setPlan(null)}
        items={
          addsTasks
            ? [
                {
                  label: isDom || rel.subTasks === "on" ? "Task" : "Suggest a task",
                  icon: "check_box",
                  onClick: () => openTaskForm({ start: newTaskDay }),
                },
                { label: "Plan", icon: "event", onClick: () => setPlan(null) },
              ]
            : undefined
        }
      />
      )}
    </>
  );
}

/** A plan: a rule down its side in its person's colour, so it never reads as a task. */
function EventItem({ e, onOpen, large, when }: { e: CalendarEvent; onOpen(): void; large?: boolean; when?: string }) {
  const { rel } = useRel();
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cx("state-layer state-row flex w-full text-left", large ? "border-b border-outline-variant py-3" : "py-1")}
    >
      <span className={cx("min-w-0 flex-1 border-l-2", planTone(e, rel).rule, large ? "pl-4" : "pl-2")}>
        <span className={cx("line-clamp-2 block break-words text-on-surface", large ? "text-body-large" : "text-body-small")}>{e.title}</span>
        <span className={cx("block text-on-surface-variant", large ? "text-body-medium" : "text-label-small")}>
          {when ?? (e.allDay ? "All day" : `${fmtTime(e.startsAt)}–${fmtTime(e.endsAt)}`)}
        </span>
      </span>
    </button>
  );
}

/**
 * The whole month at a glance, before a day is picked: its plans with their dates, then each task once, with how often it
 * comes up ("every day", "4 times", or its date) or how many were missed.
 */
function MonthOverview({
  warm,
  month,
  occurrences,
  events,
  onOpenTask,
  onOpenPlan,
}: {
  warm?: boolean;
  month: string;
  occurrences: Occurrence[];
  events: CalendarEvent[];
  onOpenTask(o: Occurrence): void;
  onOpenPlan(e: CalendarEvent): void;
}) {
  const first = `${month}-01`;
  const last = addDays(addMonths(first, 1), -1);
  const lastDay = (e: CalendarEvent) => localDateOf(new Date(new Date(e.endsAt).getTime() - 1));
  const plans = events.filter((e) => localDateOf(new Date(e.startsAt)) <= last && lastDay(e) >= first).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const tasks = useMemo(() => {
    const bySeries = new Map<string, Occurrence[]>();
    for (const o of occurrences) {
      if (!localDateOf(new Date(o.dueAt)).startsWith(month)) continue;
      bySeries.set(o.seriesId, [...(bySeries.get(o.seriesId) ?? []), o]);
    }
    return [...bySeries.values()].map((list) => list.sort((a, b) => a.dueAt.localeCompare(b.dueAt))).sort((a, b) => a[0]!.dueAt.localeCompare(b[0]!.dueAt));
  }, [occurrences, month]);
  if (!plans.length && !tasks.length) return <p className="py-3 text-body-medium text-on-surface-variant">Nothing this month.</p>;
  const daysInMonth = Number(last.slice(8));
  return (
    <div className={warm ? "flex flex-col rounded-xl border border-outline-variant bg-surface-container-lowest px-4" : "flex flex-col"}>
      {plans.map((e) => (
        <EventItem key={`${e.id}-${e.startsAt}`} e={e} onOpen={() => onOpenPlan(e)} large when={eventWhen(e)} />
      ))}
      {tasks.map((list) => {
        const o = list[0]!;
        const missed = list.filter((x) => dayState(x) === "owed").length;
        const days = new Set(list.map((x) => localDateOf(new Date(x.dueAt)))).size;
        const how =
          missed > 0
            ? `${missed} missed`
            : days === daysInMonth
              ? "every day"
              : list.length === 1
                ? fmtDate(localDateOf(new Date(o.dueAt)), { weekday: "short", month: "short", day: "numeric" })
                : `${list.length} times`;
        return (
          <button
            key={o.seriesId}
            type="button"
            onClick={() => onOpenTask(o)}
            className="state-layer state-row flex w-full items-center gap-4 border-b border-outline-variant py-3.5 text-left last:border-b-0"
          >
            {!warm && <Diamond state={monthState(list) ?? "open"} size={16} />}
            <span className="min-w-0 flex-1 text-body-large break-words text-on-surface">{o.title}</span>
            <span className={cx("shrink-0 text-body-medium", missed ? "text-error" : "text-on-surface-variant")}>{how}</span>
          </button>
        );
      })}
    </div>
  );
}

/** One diamond for a day in the month: owed if anything was missed, filled once all is done, open while some are to do. */
function monthState(items: Occurrence[]): DiamondState | null {
  if (!items.length) return null;
  const states = items.map(dayState);
  if (states.includes("owed")) return "owed";
  if (states.every((s) => s === "done" || s === "off")) return "done";
  if (states.includes("waiting")) return "waiting";
  return "open";
}

/** A task in the chosen day's list: diamond, name, time. */
function DayRow({ o, clash, onOpen }: { o: Occurrence; clash?: boolean; onOpen(): void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="state-layer state-row flex w-full items-center gap-4 border-b border-outline-variant py-3.5 text-left last:border-b-0"
    >
      <Diamond state={dayState(o)} size={16} />
      <span className="min-w-0 flex-1 text-body-large break-words text-on-surface">{o.title}</span>
      <span className={cx("shrink-0 text-body-medium", clash ? "text-error" : "text-on-surface-variant")}>{fmtTime(o.dueAt)}</span>
    </button>
  );
}

/** A task's diamond in the week: filled when done, oxblood when missed, a hollow one while it's still to do. */
function dayState(o: Occurrence): DiamondState {
  if (o.status === "completed") return "done";
  if (o.status === "missed" || isOverdue(o)) return "owed";
  if (o.status === "submitted") return "waiting";
  if (o.status === "excused") return "off";
  return "open";
}

/** "1 missed", "all done", "2 of 6", or the day's plan when there's nothing to count yet. */
function daySummary(items: Occurrence[], events: CalendarEvent[], d: string, t: string, loading: boolean) {
  if (loading) return "";
  const missed = items.filter((o) => dayState(o) === "owed").length;
  const done = items.filter((o) => o.status === "completed" || o.status === "excused").length;
  const plan = events[0] ? `${events[0].title}${events[0].allDay ? "" : ` ${fmtTime(events[0].startsAt)}`}` : null;
  if (!items.length) return plan ?? "Off day";
  if (missed) return `${missed} missed`;
  if (done === items.length) return "all done";
  if (d === t) return `${done} of ${items.length}`;
  return plan ?? (d < t ? `${done} of ${items.length}` : "");
}

/** A task in a desktop day column, as in the mockup: its diamond and name, quieter once it's settled. */
function ColumnItem({ o, clash, onOpen }: { o: Occurrence; clash?: boolean; onOpen(): void }) {
  const state = dayState(o);
  const settled = state === "done" || state === "off";
  return (
    <button type="button" onClick={onOpen} title={fmtTime(o.dueAt)} className="state-layer -mx-1 flex items-start gap-2 rounded-sm px-1 py-1 text-left">
      <Diamond state={state} size={10} className="mt-1 shrink-0" />
      <span
        className={cx(
          "line-clamp-2 min-w-0 flex-1 text-body-small break-words",
          clash ? "text-error" : settled ? "text-on-surface-variant" : "text-on-surface",
        )}
      >
        {o.title}
      </span>
    </button>
  );
}

function WeekItem({ o, clash, onOpen }: { o: Occurrence; clash?: boolean; onOpen(): void }) {
  const state = dayState(o);
  return (
    <button type="button" onClick={onOpen} className="state-layer state-row flex w-full items-center gap-3 py-1.5 text-left">
      <Diamond state={state} size={11} className="shrink-0" />
      <span className={cx("min-w-0 flex-1 text-body-medium break-words", state === "done" || state === "off" ? "text-on-surface-variant" : "text-on-surface")}>
        {o.title}
      </span>
      <span className={cx("shrink-0 text-label-medium", clash ? "text-error" : "text-on-surface-variant")}>{fmtTime(o.dueAt)}</span>
    </button>
  );
}

/**
 * Round 3's week (the "Combined" calendar Jake picked): a card with a row per day. A closed day shows its plans and the
 * tasks that aren't daily, and how the day went; tap it to open every task in place, with checkboxes. A plan that runs
 * over several days is one line down the side of those days.
 */
function WarmWeek({
  days,
  byDay,
  eventsOn,
  daily,
  openDay,
  setOpenDay,
  loading,
  onOpenPlan,
}: {
  days: string[];
  byDay: Map<string, Occurrence[]>;
  eventsOn(d: string): CalendarEvent[];
  daily: Set<string>;
  openDay: string;
  setOpenDay(d: string): void;
  loading: boolean;
  onOpenPlan(e: CalendarEvent): void;
}) {
  const { rel } = useRel();
  const t = today();
  const lastDay = (e: CalendarEvent) => localDateOf(new Date(new Date(e.endsAt).getTime() - 1));
  return (
    <div className="mx-4 overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest md:mx-6">
      {days.map((d, i) => {
        const items = byDay.get(d) ?? [];
        const dayEvents = eventsOn(d);
        const long = dayEvents.find((e) => inTopStrip(e) && localDateOf(new Date(e.startsAt)) !== lastDay(e));
        const short = dayEvents.filter((e) => e !== long).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
        const open = d === openDay;
        const shown = items.filter((o) => !daily.has(o.seriesId));
        const summary = daySummary(items, [], d, t, loading);
        const missed = items.some((o) => dayState(o) === "owed");
        const startsHere = long && (localDateOf(new Date(long.startsAt)) === d || i === 0);
        return (
          <div key={d} className={cx("border-b border-outline-variant last:border-b-0", d === t && "bg-primary-container/40", long && cx("border-l-4", planTone(long, rel).rule))}>
            {startsHere && (
              <button
                type="button"
                onClick={() => onOpenPlan(long)}
                className="block px-4 pt-2 text-left text-meta font-semibold"
                style={{ color: `var(--md-${planTone(long, rel).rule.replace("border-", "")})` }}
              >
                {long.title} · {planSpan(localDateOf(new Date(long.startsAt)), lastDay(long), d, days[days.length - 1]!)}
              </button>
            )}
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpenDay(open ? "" : d)}
              className="state-layer flex min-h-[60px] w-full items-start gap-4 px-4 py-3 text-left"
            >
              <span className="flex w-9 shrink-0 flex-col">
                <span className={cx("text-meta font-semibold tracking-wide uppercase", d === t ? "text-primary" : "text-outline")}>
                  {fmtDate(d, { weekday: "short" })}
                </span>
                <span className={cx("font-serif text-panel-title leading-6", d === t ? "text-primary" : "text-on-surface")}>{Number(d.slice(8))}</span>
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">
                {short.map((e) => (
                  <span key={e.id} className={cx("flex items-baseline gap-2 border-l-[3px] pl-2", planTone(e, rel).rule)}>
                    <span className="truncate text-row font-medium text-on-surface">{e.title}</span>
                    <span className="shrink-0 text-meta text-outline">{e.allDay ? "All day" : fmtTime(e.startsAt)}</span>
                  </span>
                ))}
                {!open &&
                  shown.map((o) => (
                    <span key={o.id} className="flex items-baseline gap-2">
                      <span className="truncate text-row text-on-surface">{o.title}</span>
                      <span className="shrink-0 text-meta text-outline">{fmtTime(o.dueAt)}</span>
                    </span>
                  ))}
              </span>
              <span className={cx("shrink-0 pt-0.5 text-row-sub", missed ? "text-error" : "text-outline")}>
                {summary === "Off day" && short.length ? "" : summary}
              </span>
              {items.length > 0 && <Icon name={open ? "expand_less" : "expand_more"} size={20} className="shrink-0 text-outline" />}
            </button>
            {open && items.length > 0 && (
              <div className="flex flex-col divide-y divide-outline-variant px-3.5 pb-2 pl-[60px]">
                {items.map((o) => (
                  <TaskRow key={o.id} o={o} showDate={false} compact />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The words after a long plan's name on the phone week: "since Wed, Dec 23" when it began before the week shows it,
 * "until Tue, Jan 5" when it runs past it, else its days ("Wed–Fri").
 */
function planSpan(first: string, last: string, shownFrom: string, shownTo: string) {
  if (first < shownFrom) return `since ${fmtDate(first)}`;
  if (last > shownTo) return `until ${fmtDate(last)}`;
  return first === last ? fmtDate(first, { weekday: "short" }) : `${fmtDate(first, { weekday: "short" })}–${fmtDate(last, { weekday: "short" })}`;
}
