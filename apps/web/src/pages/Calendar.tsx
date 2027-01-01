import { useEffect, useMemo, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEvents, useOccurrences, useTasks } from "../api/hooks";
import { TaskRow } from "../components/TaskRow";
import { Icon } from "../components/ui";
import type { CalendarEvent, Occurrence } from "../api/types";
import { EventDialog, eventOn, eventWhen } from "../components/EventDialog";
import { useMediaQuery } from "../lib/useMediaQuery";
import { OccurrenceCard, isOverdue } from "../components/OccurrenceCard";
import { Button, Diamond, Dialog, type DiamondState, ErrorBox, IconButton, Loading, PageHeader, SegmentedButtons, cx } from "../components/ui";
import { useOpenOnNew } from "../lib/newParam";
import { PlanKey, WeekColumns } from "../components/WeekColumns";
import { WarmWeekDesk } from "../screens/WarmWeekDesk";
import { ViewToggle } from "../components/kit";
import { addDays, addMonths, daysBetween, fmtDate, fmtMonth, fmtTime, localDateOf, monthGrid, startOfWeek, today } from "../lib/dates";
import { storage } from "../lib/storage";
import { useRel } from "../lib/relationship";
import { planLegend, planTone } from "../lib/planColors";
import type { WeekStart } from "../api/types";

type View = "week" | "month";
/** All-day and multi-day plans head their days, like any calendar. */
const inTopStrip = (e: CalendarEvent) => e.allDay || new Date(e.endsAt).getTime() - new Date(e.startsAt).getTime() >= 86_400_000;
const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const weekdayLabels = (ws: WeekStart) => (ws === "mon" ? WEEKDAY_LABELS : ["Sun", ...WEEKDAY_LABELS.slice(0, 6)]);

export function CalendarPage() {
  const { rel, me } = useRel();
  const weekStart = me.user.weekStart ?? "sun";
  const navigate = useNavigate();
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
  const [openDay, setOpenDay] = useState(today());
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
        title={"Calendar"}
        subtitle={!desk ? (view === "month" ? fmtMonth(anchor) : range) : undefined}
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
          desk ? (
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
            {view === "week" && heading !== range && !(!desk) && <span className="mr-1 text-body-large text-on-surface-variant">{range}</span>}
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
                      on && ("bg-primary"),
                      "max-w-none rounded-none lg:max-w-none",
                    )}
                  >
                    <span
                      className={cx(
                        "font-serif text-row leading-7 font-medium lg:text-panel-title",
                        on ? ("text-on-primary") : d === t ? "text-primary" : "text-on-surface",
                      )}
                    >
                      {Number(d.slice(8))}
                    </span>
                    {/* Round 3 month: only missed days get a mark (a red dot). Each plan of a day or more is one line */}
                    {/* in its person's colour, in its own lane, running unbroken from its first day to its last. */}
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
                  </button>
                );
              })}
            </div>
          </div>
          <section className={cx("mt-6 lg:mt-0 lg:border-t-0 lg:pt-2")}>
            <div className="mb-2 flex min-h-8 items-center justify-between gap-4">
              <h2 className={"px-1 text-group text-outline"}>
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
                warm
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
                {selectedItems.length > 0 && (
                      <div className="mt-2 divide-y divide-outline-variant rounded-xl border border-outline-variant bg-surface-container-lowest px-3.5">
                        {selectedItems.map((o) => (
                          <TaskRow key={o.id} o={o} compact />
                        ))}
                      </div>
                    )}
              </div>
            ) : (
              <p className="py-3 text-body-medium text-on-surface-variant">Nothing that day.</p>
            )}
          </section>
        </div>
      ) : desk ? (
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
      ) : <WarmWeek
          days={days}
          byDay={byDay}
          eventsOn={eventsOn}
          daily={daily}
          openDay={openDay}
          setOpenDay={setOpenDay}
          loading={occ.isLoading}
          onOpenPlan={setPlan}
        />}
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

/**
 * Round 3's week (the "Combined" calendar Jake picked): a card with a row per day. Today is open with its tasks to
 * tick. A closed day to come shows its plans, the tasks that aren't daily and how many daily ones it has; a day gone by
 * folds to its plans and how it went (Jake, Jan 1: "the past days should be more collapsed"). Tap a day to open every
 * task in place. Each plan that runs over several days is its own unbroken bar down the side of its days, in its
 * person's colour; overlapping ones sit side by side, each in its own lane for the week, named once where it starts.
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
  const lanes = useMemo(() => planLanes(days, eventsOn), [days, eventsOn]);
  const laneCount = lanes.reduce((n, l) => Math.max(n, l.lane + 1), 0);
  const isLong = (e: CalendarEvent) => lanes.some((l) => l.e.id === e.id);
  return (
    <div className="mx-4 overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest md:mx-6">
      {days.map((d, i) => {
        const items = byDay.get(d) ?? [];
        const short = eventsOn(d)
          .filter((e) => !isLong(e))
          .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
        const open = d === openDay;
        const past = d < t;
        const dailyCount = items.filter((o) => daily.has(o.seriesId)).length;
        // Closed: a day gone by shows no tasks; one to come shows the ones that aren't daily.
        const shown = past ? [] : items.filter((o) => !daily.has(o.seriesId));
        const counted = daySummary(items, [], d, t, loading);
        const summary = d > t && !counted && dailyCount ? `${dailyCount} daily` : counted === "Off day" && short.length ? "" : counted;
        const missed = items.some((o) => dayState(o) === "owed");
        const here = lanes.filter((l) => l.first <= d && d <= l.last);
        const named = here.filter((l) => l.first === d || (i === 0 && l.first < d));
        const inset = laneCount ? 16 + laneCount * 7 : 16;
        return (
          <div key={d} className={cx("relative border-b border-outline-variant last:border-b-0", d === t && "bg-primary-container/40")}>
            {here.map((l) => (
              <span
                key={l.e.id}
                aria-hidden
                className={cx("absolute -bottom-px top-0 w-1", planTone(l.e, rel).dot)}
                style={{ left: l.lane * 7 }}
              />
            ))}
            {named.map((l) => (
              <button
                key={l.e.id}
                type="button"
                onClick={() => onOpenPlan(l.e)}
                className="block truncate pt-2 pr-4 text-left text-meta font-semibold"
                style={{ paddingLeft: inset, color: `var(--md-${planTone(l.e, rel).rule.replace("border-", "")})` }}
              >
                {l.e.title} · {planSpan(l.first, l.last, days[0]!, days[days.length - 1]!)}
              </button>
            ))}
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpenDay(open ? "" : d)}
              className={cx("state-layer flex w-full items-start gap-4 py-3 pr-4 text-left", past && !open ? "min-h-[48px]" : "min-h-[60px]")}
              style={{ paddingLeft: inset }}
            >
              <span className={cx("flex shrink-0", past && !open ? "min-w-14 items-baseline gap-1.5 whitespace-nowrap" : "w-9 flex-col")}>
                <span className={cx("text-meta font-semibold tracking-wide uppercase", d === t ? "text-primary" : "text-outline")}>
                  {fmtDate(d, { weekday: "short" })}
                </span>
                <span className={cx("font-serif leading-6", past && !open ? "text-row" : "text-panel-title", d === t ? "text-primary" : "text-on-surface")}>
                  {Number(d.slice(8))}
                </span>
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
              <span className={cx("shrink-0 pt-0.5 text-row-sub", missed ? "text-error" : "text-outline")}>{summary}</span>
              {items.length > 0 && <Icon name={open ? "expand_less" : "expand_more"} size={20} className="shrink-0 text-outline" />}
            </button>
            {open && items.length > 0 && (
              <div className="flex flex-col divide-y divide-outline-variant pr-3.5 pb-2" style={{ paddingLeft: inset + 44 }}>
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

type Lane = { e: CalendarEvent; first: string; last: string; lane: number };

/** The week's plans that run over several days, each in a lane of its own, packed so ones that don't overlap share one. */
function planLanes(days: string[], eventsOn: (d: string) => CalendarEvent[]): Lane[] {
  const seen = new Map<string, CalendarEvent>();
  for (const d of days) for (const e of eventsOn(d)) if (inTopStrip(e)) seen.set(e.id, e);
  const spans = [...seen.values()]
    .map((e) => ({ e, first: planFirst(e), last: planLast(e) }))
    .filter((x) => x.first !== x.last)
    .sort((a, b) => a.first.localeCompare(b.first) || b.last.localeCompare(a.last) || a.e.id.localeCompare(b.e.id));
  const ends: string[] = [];
  return spans.map((x) => {
    let lane = ends.findIndex((end) => end < x.first);
    if (lane < 0) lane = ends.length;
    ends[lane] = x.last;
    return { ...x, lane };
  });
}

const planFirst = (e: CalendarEvent) => (e.allDay ? (e.startDate ?? localDateOf(new Date(e.startsAt))) : localDateOf(new Date(e.startsAt)));
const planLast = (e: CalendarEvent) =>
  e.allDay ? (e.endDate ?? localDateOf(new Date(new Date(e.endsAt).getTime() - 1))) : localDateOf(new Date(new Date(e.endsAt).getTime() - 1));

/**
 * The words after a long plan's name on the phone week, so they never name a day the week doesn't show: "Wed–Fri"
 * inside the week, "until Fri" for one that began earlier, "Wed–Tue, Jan 5" for one that runs past it, and dates at
 * both ends for one that covers the whole week.
 */
function planSpan(first: string, last: string, shownFrom: string, shownTo: string) {
  const wd = (d: string) => fmtDate(d, { weekday: "short" });
  if (first < shownFrom && last > shownTo) return `${fmtDate(first)} – ${fmtDate(last)}`;
  if (first < shownFrom) return `until ${wd(last)}`;
  if (last > shownTo) return `${wd(first)}–${fmtDate(last)}`;
  return `${wd(first)}–${wd(last)}`;
}
