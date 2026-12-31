import type { CalendarEvent, Occurrence } from "../api/types";
import { Check, Status, Tile } from "../components/kit";
import { TaskRow } from "../components/TaskRow";
import { Icon, cx } from "../components/ui";
import { isOverdue } from "../components/OccurrenceCard";
import { PlanKey, coversDays } from "../components/WeekColumns";
import { fmtDate, fmtTime, localDateOf, today } from "../lib/dates";
import { planLegend, planTone } from "../lib/planColors";
import { useRel } from "../lib/relationship";

const missed = (o: Occurrence) => o.status === "missed" || isOverdue(o);
const settled = (o: Occurrence) => o.status === "completed" || o.status === "excused";
const lastDay = (e: CalendarEvent) => localDateOf(new Date(new Date(e.endsAt).getTime() - 1));

/** "7–10 PM", or "11 AM–1 PM" across noon. */
function span(e: CalendarEvent) {
  const a = fmtTime(e.startsAt).replace(":00", "");
  const b = fmtTime(e.endsAt).replace(":00", "");
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)}–${b}` : `${a}–${b}`;
}

/** A bar's dates: weekdays when it starts and ends this week, else the dates ("Dec 23–Jan 1"). */
function when(first: string, last: string, days: string[]) {
  const inWeek = first >= days[0]! && last <= days[days.length - 1]!;
  const f = (d: string) => (inWeek ? fmtDate(d, { weekday: "short" }) : fmtDate(d, { month: "short", day: "numeric" }));
  return first === last ? f(first) : `${f(first)}–${f(last)}`;
}

/** Day-covering plans as bars, each packed into the first label row that's free from its first day to its last. */
function bars(days: string[], events: CalendarEvent[]) {
  const ends: number[] = [];
  return events
    .filter(coversDays)
    .map((e) => {
      const first = localDateOf(new Date(e.startsAt));
      const last = lastDay(e);
      const from = days.findIndex((d) => d >= first);
      const to = days.length - 1 - [...days].reverse().findIndex((d) => d <= last);
      return { e, from, to, first, last };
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
 * The round 3 desktop week (board 122): seven full-height day cards, today about two and a half times as wide with its
 * whole list. The other days fold their daily tasks into one "6 daily" line (or how they went, once past) and list only
 * plans and the tasks that aren't daily, in time order. A plan of a day or more is one bar across its days.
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
  const { rel, me, isDom, memberName } = useRel();
  const t = today();
  const key = events.length ? planLegend(rel, me.user.id) : [];
  const long = bars(days, events);
  const labelRows = long.length ? Math.max(...long.map((s) => s.row)) + 1 : 0;
  const partner = rel.members.find((m) => m.userId !== me.user.id);
  // Plans carry their person's colour; the bar also says whose, by name alone (Jake).
  const whose = (e: CalendarEvent) => (e.withPartner ? "Both" : e.authorId === me.user.id ? "You" : memberName(e.authorId));
  const cols = days.map((d) => (d === t ? "minmax(0,2.5fr)" : "minmax(0,1fr)")).join(" ");

  return (
    <div className="mx-6">
      <div
        className="grid min-h-[calc(100dvh-13rem)] gap-x-3"
        style={{
          gridTemplateColumns: cols,
          gridTemplateRows: `auto repeat(${labelRows}, auto) 1fr`,
        }}
      >
        {days.map((d, i) => (
          <div key={`bg-${d}`} aria-hidden style={{ gridColumn: i + 1, gridRow: "1 / -1" }}>
            <Tile active={d === t} className="h-full" />
          </div>
        ))}
        {days.map((d, i) => (
          <div key={`head-${d}`} className="flex flex-col px-3 pt-4 pb-2" style={{ gridColumn: i + 1, gridRow: 1 }}>
            <span className={cx("text-meta font-semibold tracking-wide uppercase", d === t ? "text-primary" : "text-outline")}>
              {fmtDate(d, { weekday: "short" })}
            </span>
            <span className={cx("font-serif text-page-title leading-none", d === t ? "text-primary" : "text-on-surface")}>{Number(d.slice(8))}</span>
          </div>
        ))}
        {long.map((s) => (
          <button
            key={s.e.id}
            type="button"
            onClick={() => onOpenPlan(s.e)}
            style={{
              gridColumn: `${s.from + 1} / ${s.to + 2}`,
              gridRow: s.row + 2,
            }}
            className={cx("relative z-10 mx-1.5 mb-1 truncate rounded-md px-3 py-1 text-left text-meta font-semibold text-on-primary", planTone(s.e, rel).dot)}
          >
            {whose(s.e)} · {s.e.title} · {when(s.first, s.last, days)}
          </button>
        ))}
        {days.map((d, i) => {
          const items = byDay.get(d) ?? [];
          const plans = events.filter((e) => !coversDays(e) && localDateOf(new Date(e.startsAt)) === d);
          const body =
            d === t ? (
              <>
                <div className="flex items-baseline gap-3 border-b border-outline-variant pb-2 text-row-sub text-outline">
                  <span className="flex-1">{isDom && partner ? memberName(partner.userId) : ""}</span>
                  {items.length > 0 && (
                    <span className="tabular-nums">
                      {items.filter(settled).length} of {items.length} done
                    </span>
                  )}
                </div>
                {plans.map((e) => (
                  <Plan key={e.id} e={e} onOpen={onOpenPlan} />
                ))}
                {/* The rows bleed 14px into their padding, as in a card of rows; this keeps them inside the day. */}
                <div className="flex flex-col px-3.5">
                  {items.map((o) => (
                    <TaskRow key={o.id} o={o} showDate={false} compact />
                  ))}
                </div>
                {!loading && !items.length && !plans.length && <p className="py-2 text-row-sub text-outline">Nothing today.</p>}
              </>
            ) : (
              <DayList d={d} t={t} items={items} plans={plans} daily={daily} loading={loading} onOpenTask={onOpenTask} onOpenPlan={onOpenPlan} />
            );
          return (
            <div key={d} className="flex min-w-0 flex-col gap-2 px-3 pt-2 pb-6" style={{ gridColumn: i + 1, gridRow: long.some((s) => s.from <= i && i <= s.to) ? labelRows + 2 : "2 / -1" }}>
              {body}
            </div>
          );
        })}
      </div>
      {/* Plans carry their person's colour instead of a name, so the key says whose is whose. */}
      {key.length > 0 && <PlanKey items={key} className="mt-3" />}
    </div>
  );
}

function Plan({ e, onOpen }: { e: CalendarEvent; onOpen(e: CalendarEvent): void }) {
  const { rel } = useRel();
  return (
    <button type="button" onClick={() => onOpen(e)} className={cx("state-layer flex flex-col border-l-[3px] py-0.5 pl-3 text-left", planTone(e, rel).rule)}>
      <span className="overflow-hidden text-row font-semibold break-normal text-on-surface">{e.title}</span>
      <span className="text-row-sub text-outline">{e.allDay ? "All day" : span(e)}</span>
    </button>
  );
}

/** A day other than today: its daily tasks as one line, then its plans and other tasks in time order. */
function DayList({
  d,
  t,
  items,
  plans,
  daily,
  loading,
  onOpenTask,
  onOpenPlan,
}: {
  d: string;
  t: string;
  items: Occurrence[];
  plans: CalendarEvent[];
  daily: Set<string>;
  loading: boolean;
  onOpenTask(o: Occurrence): void;
  onOpenPlan(e: CalendarEvent): void;
}) {
  const repeats = items.filter((o) => daily.has(o.seriesId));
  const others = items.filter((o) => !daily.has(o.seriesId));
  const past = d < t;
  const missedCount = items.filter(missed).length;
  const line =
    loading || !items.length ? null : past && missedCount ? (
      <Status tone="missed">{missedCount} missed</Status>
    ) : past && items.every(settled) ? (
      "All done"
    ) : repeats.length ? (
      `${repeats.length} daily`
    ) : null;
  const entries = [
    ...plans.map((e) => ({
      at: e.startsAt,
      node: <Plan key={e.id} e={e} onOpen={onOpenPlan} />,
    })),
    ...others.map((o) => ({
      at: o.dueAt,
      node: <Item key={o.id} o={o} onOpen={() => onOpenTask(o)} />,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <>
      {line && (
        <span className="flex items-center gap-2 text-row-sub text-outline">
          <Icon name="repeat" size={16} />
          {line}
        </span>
      )}
      {entries.map((x) => x.node)}
    </>
  );
}

function Item({ o, onOpen }: { o: Occurrence; onOpen(): void }) {
  const done = settled(o);
  return (
    <button type="button" onClick={onOpen} title={o.title} className="state-layer flex min-w-0 items-start gap-2 py-0.5 text-left">
      <span className="mt-0.5">
        <Check on={done} tone={missed(o) ? "missed" : o.status === "excused" ? "off" : "accent"} size={18} />
      </span>
      <span className="flex min-w-0 flex-col overflow-hidden">
        <span className={cx("text-row break-normal", done ? "text-outline" : missed(o) ? "text-error" : "text-on-surface")}>{o.title}</span>
        <span className="text-row-sub text-outline">{fmtTime(o.dueAt)}</span>
      </span>
    </button>
  );
}
