import type { CalendarEvent, Occurrence } from "../api/types";
import { Check, Status, Tile } from "../components/kit";
import { isCounted } from "../components/Count";
import { isRitual } from "../components/Ritual";
import { useQuickComplete } from "../components/TaskRow";
import { Icon, cx } from "../components/ui";
import { isOverdue } from "../components/OccurrenceCard";
import { PlanKey, coversDays } from "../components/WeekColumns";
import { fmtDate, fmtTime, localDateOf, today } from "../lib/dates";
import { planLegend, planTone } from "../lib/planColors";
import { useRel } from "../lib/relationship";

const missed = (o: Occurrence) => o.status === "missed" || isOverdue(o);
const settled = (o: Occurrence) => o.status === "completed" || o.status === "excused";
const lastDay = (e: CalendarEvent) => localDateOf(new Date(new Date(e.endsAt).getTime() - 1));
const checkOf = (o: Occurrence) => ({
  on: o.status === "completed" || o.status === "submitted",
  tone: (missed(o) ? "missed" : o.status === "excused" ? "off" : "accent") as "missed" | "off" | "accent",
});

/** "7–10 PM", or "11 AM–1 PM" across noon. */
function span(e: CalendarEvent) {
  const a = fmtTime(e.startsAt).replace(":00", "");
  const b = fmtTime(e.endsAt).replace(":00", "");
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)}–${b}` : `${a}–${b}`;
}

/** Day-covering plans as bars, each packed into the first lane that's free from its first day to its last. */
function bars(days: string[], events: CalendarEvent[]) {
  const ends: number[] = [];
  return events
    .filter(coversDays)
    .map((e) => {
      const first = localDateOf(new Date(e.startsAt));
      const last = lastDay(e);
      const from = days.findIndex((d) => d >= first);
      const to = days.length - 1 - [...days].reverse().findIndex((d) => d <= last);
      return { e, from, to, first, last, before: first < days[0]!, after: last > days[days.length - 1]! };
    })
    .filter((s) => s.from >= 0 && s.to >= s.from)
    .sort((a, b) => a.from - b.from || b.to - a.to)
    .map((s) => {
      let row = ends.findIndex((end) => end < s.from);
      if (row < 0) row = ends.push(-1) - 1;
      ends[row] = s.to;
      return { ...s, row };
    });
}

/**
 * The round 3 desktop week, "Wide today, fitted" (picked Dec 31): day labels over the cards, a lane of plan bars
 * between them (one bar per plan across its days, with whose it is), then seven equal full-height cards with today
 * about 1.7 times as wide. Narrow days list their plans and the tasks that aren't daily, one line each; today lists
 * every task, one per row.
 */
export function WarmWeekDesk({
  days,
  byDay,
  events,
  daily,
  loading,
  onOpenTask,
  onOpenPlan,
}: {
  days: string[];
  byDay: Map<string, Occurrence[]>;
  events: CalendarEvent[];
  daily: Set<string>;
  loading: boolean;
  onOpenTask(o: Occurrence): void;
  onOpenPlan(e: CalendarEvent): void;
}) {
  const { rel, me, memberName } = useRel();
  const t = today();
  const key = events.length ? planLegend(rel, me.user.id) : [];
  const long = bars(days, events);
  const lanes = long.length ? Math.max(...long.map((s) => s.row)) + 1 : 0;
  const cols = days.map((d) => (d === t ? "minmax(0,1.7fr)" : "minmax(0,1fr)")).join(" ");
  // Plans carry their person's colour and the key below says whose; the week's bars don't name anyone.
  const whose = (e: CalendarEvent) => (e.withPartner ? "Both" : e.authorId === me.user.id ? "You" : memberName(e.authorId));

  return (
    <div className="mx-6">
      <div className="grid min-h-[calc(100dvh-12rem)] gap-x-2" style={{ gridTemplateColumns: cols, gridTemplateRows: `auto ${lanes ? `repeat(${lanes}, auto)` : ""} 1fr` }}>
        {/* Today's whole column is one highlight, label to bottom; the plan bars run across it on top. */}
        {days.includes(t) && (
          <div aria-hidden className="pointer-events-none flex" style={{ gridColumn: days.indexOf(t) + 1, gridRow: "1 / -1" }}>
            <Tile active className="flex-1" />
          </div>
        )}
        {days.map((d, i) => (
          <div key={`head-${d}`} className={cx("flex flex-col pt-2 pb-3", d === t ? "px-3" : "px-2")} style={{ gridColumn: i + 1, gridRow: 1 }}>
            <span className={cx("text-meta font-semibold tracking-wide uppercase", d === t ? "text-primary" : "text-outline")}>
              {fmtDate(d, { weekday: "short" })}
            </span>
            <span className={cx("font-serif text-panel-title leading-tight", d === t ? "text-primary" : "text-on-surface")}>{Number(d.slice(8))}</span>
          </div>
        ))}
        {long.map((s) => (
          <button
            key={s.e.id}
            type="button"
            onClick={() => onOpenPlan(s.e)}
            title={`${s.e.title} (${whose(s.e)})`}
            style={{ gridColumn: `${s.from + 1} / ${s.to + 2}`, gridRow: s.row + 2 }}
            className={cx(
              "mb-1 flex min-w-0 items-center gap-2 px-2 py-1 text-left text-meta text-on-primary",
              planTone(s.e, rel).dot,
              s.before ? "rounded-r-md" : s.after ? "rounded-l-md" : "rounded-md",
              s.before && s.after && "rounded-none",
            )}
          >
            {s.before && <Icon name="arrow_back" size={14} />}
            <span className="truncate font-semibold">{s.e.title}</span>
            {s.before && s.to > s.from && <span className="shrink-0 opacity-80">· since {fmtDate(s.first, { weekday: "short", month: "short", day: "numeric" })}</span>}
            {s.after && s.to > s.from && <span className="ml-auto shrink-0 opacity-80">until {fmtDate(s.last, { weekday: "short", month: "short", day: "numeric" })}</span>}
          </button>
        ))}
        {days.map((d, i) => {
          const items = byDay.get(d) ?? [];
          const plans = events.filter((e) => !coversDays(e) && localDateOf(new Date(e.startsAt)) === d);
          return (
            <div key={d} className="mt-1 flex min-w-0" style={{ gridColumn: i + 1, gridRow: lanes + 2 }}>
              {/* Today sits straight on its column's highlight; the other days are cards. */}
              <Day today={d === t}>
                <Summary d={d} t={t} items={items} daily={daily} loading={loading} />
                {d === t ? (
                  <TodayList items={items} plans={plans} onOpenTask={onOpenTask} onOpenPlan={onOpenPlan} loading={loading} />
                ) : (
                  <DayList items={items.filter((o) => !daily.has(o.seriesId))} plans={plans} onOpenTask={onOpenTask} onOpenPlan={onOpenPlan} />
                )}
              </Day>
            </div>
          );
        })}
      </div>
      {/* Plans carry their person's colour, so the key says whose is whose. */}
      {key.length > 0 && <PlanKey items={key} className="mt-3" />}
    </div>
  );
}

/** A card's top line: "All done", "2 missed", "7 of 8 done" today, or "6 daily" ahead. */
function Summary({ d, t, items, daily, loading }: { d: string; t: string; items: Occurrence[]; daily: Set<string>; loading: boolean }) {
  if (loading || !items.length) return null;
  const repeats = items.filter((o) => daily.has(o.seriesId)).length;
  const missedCount = items.filter(missed).length;
  const line =
    d <= t && missedCount && d < t ? (
      <Status tone="missed">{missedCount} missed</Status>
    ) : items.every(settled) ? (
      "All done"
    ) : d === t ? (
      `${items.filter(settled).length} of ${items.length} done`
    ) : repeats ? (
      `${repeats} daily`
    ) : null;
  if (!line) return null;
  return (
    <span className="flex items-center gap-1.5 text-row-sub text-outline">
      <Icon name="repeat" size={14} />
      {line}
    </span>
  );
}

function Plan({ e, onOpen, oneLine }: { e: CalendarEvent; onOpen(e: CalendarEvent): void; oneLine?: boolean }) {
  const { rel } = useRel();
  // The plan's colour bar sits where a task's box does, so its words line up with the task names (Jake, Jan 1).
  const bar = (
    <span className="flex w-[18px] shrink-0 justify-center self-stretch">
      <span className={cx("w-[3px] rounded-full", planTone(e, rel).dot)} />
    </span>
  );
  const when = e.allDay ? "All day" : span(e);
  return (
    <button type="button" onClick={() => onOpen(e)} title={e.title} className={cx("state-layer flex min-w-0 gap-2 text-left", oneLine ? "items-baseline" : "items-stretch")}>
      {bar}
      {oneLine ? (
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-row font-semibold text-on-surface">{e.title}</span>
          <span className="shrink-0 text-row-sub text-outline">{when}</span>
        </span>
      ) : (
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-row font-semibold text-on-surface">{e.title}</span>
          <span className="text-row-sub text-outline">{when}</span>
        </span>
      )}
    </button>
  );
}

/** A narrow day: plans and tasks in time order, each name on one line with its time under it. */
function DayList({ items, plans, onOpenTask, onOpenPlan }: { items: Occurrence[]; plans: CalendarEvent[]; onOpenTask(o: Occurrence): void; onOpenPlan(e: CalendarEvent): void }) {
  const entries = [
    ...plans.map((e) => ({ at: e.startsAt, node: <Plan key={e.id} e={e} onOpen={onOpenPlan} /> })),
    ...items.map((o) => ({
      at: o.dueAt,
      node: (
        <button key={o.id} type="button" onClick={() => onOpenTask(o)} title={o.title} className="state-layer flex min-w-0 items-start gap-2 text-left">
          <span className="pt-0.5">
            <Check {...checkOf(o)} size={18} />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className={cx("truncate text-row", settled(o) ? "text-outline" : missed(o) ? "text-error" : "text-on-surface")}>{o.title}</span>
            <span className="text-row-sub text-outline">{fmtTime(o.dueAt)}</span>
          </span>
        </button>
      ),
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return <>{entries.map((x) => x.node)}</>;
}

/** Today: every task, dailies included, one row each: its box (tap to do it), its name, its time on the right. */
function TodayList({
  items,
  plans,
  loading,
  onOpenTask,
  onOpenPlan,
}: {
  items: Occurrence[];
  plans: CalendarEvent[];
  loading: boolean;
  onOpenTask(o: Occurrence): void;
  onOpenPlan(e: CalendarEvent): void;
}) {
  const { me } = useRel();
  const quick = useQuickComplete();
  const entries = [
    ...plans.map((e) => ({ at: e.startsAt, node: <Plan key={e.id} e={e} onOpen={onOpenPlan} oneLine /> })),
    ...items.map((o) => {
      // A plain task of your own ticks off here; anything that asks for more (proof, a mood, steps, a count) opens.
      const simple = o.assigneeId === me.user.id && o.status === "pending" && !o.proofRequired && !o.askMood && !o.asksJournal && !isRitual(o) && !isCounted(o) && !o.placeId;
      return {
        at: o.dueAt,
        node: (
          <div key={o.id} className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label={simple ? `Mark “${o.title}” done` : `Open “${o.title}”`}
              onClick={() => (simple ? quick(o) : onOpenTask(o))}
              className="state-layer -m-1 rounded-md p-1"
            >
              <Check {...checkOf(o)} size={18} />
            </button>
            <button type="button" onClick={() => onOpenTask(o)} title={o.title} className="state-layer flex min-w-0 flex-1 items-baseline gap-2 text-left">
              <span className={cx("min-w-0 flex-1 truncate text-row", settled(o) ? "text-outline" : missed(o) ? "text-error" : "text-on-surface")}>{o.title}</span>
              <span className={cx("shrink-0 text-row-sub", missed(o) && !settled(o) ? "text-error" : "text-outline")}>{fmtTime(o.dueAt)}</span>
            </button>
          </div>
        ),
      };
    }),
  ].sort((a, b) => a.at.localeCompare(b.at));
  if (!loading && !entries.length) return <p className="text-row-sub text-outline">Nothing today.</p>;
  return <>{entries.map((x) => x.node)}</>;
}

function Day({ today, children }: { today: boolean; children: React.ReactNode }) {
  const inner = "flex min-w-0 flex-1 flex-col gap-2 px-3 py-3";
  return today ? <div className={inner}>{children}</div> : <Tile className={inner}>{children}</Tile>;
}
