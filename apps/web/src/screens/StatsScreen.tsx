/**
 * Stats, round 3 (board 100): the range as chips, three numbers, the bars over time, then each task as a row with its
 * rate. Weekdays, points and mood follow, and the way to the monthly review closes it.
 */
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useLedger, useMonth, useMoods, useStats } from "../api/hooks";
import type { DynamicStats, Tally } from "../api/types";
import { MoodCard } from "../components/Mood";
import { ErrorBox, IconButton, Loading, PageHeader, cx } from "../components/ui";
import { Chips, EmptyState, Figure, Figures, Group, ListRow, Rows, RowValue, TextAction } from "../components/kit";
import { addDays, addMonths, fmtDate, localDateOf, today } from "../lib/dates";
import { useRel } from "../lib/relationship";

// "Month" is a calendar month, the same stretch the monthly review counts, so the two always agree.
type Range = "7" | "month" | "90" | "365";
const RANGES: { value: Range; label: string; before: string }[] = [
  { value: "7", label: "Week", before: "the week before" },
  { value: "month", label: "Month", before: "the month before" },
  { value: "90", label: "3 months", before: "the 3 months before" },
  { value: "365", label: "Year", before: "the year before" },
];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const pct = (rate: number) => `${Math.round(rate * 100)}%`;
const monthOf = (date: string) => date.slice(0, 7);
const shiftMonth = (month: string, by: number) => monthOf(addMonths(`${month}-01`, by));

export function StatsScreen({ month: startMonth, who: startWho }: { month?: string; who?: string }) {
  const { rel, me, memberName, features } = useRel();
  const navigate = useNavigate();
  const current = monthOf(today());
  const [range, setRange] = useState<Range>("month");
  const [month, setMonth] = useState(startMonth && startMonth <= current ? startMonth : current);
  const sub = rel.members.find((m) => m.role === "submissive")?.userId;
  const [who, setWho] = useState<string>(rel.members.some((m) => m.userId === startWho) ? startWho! : (sub ?? me.user.id));
  const byMonth = range === "month";
  const stats = useStats(rel.id, byMonth ? 0 : Number(range), who, byMonth ? month : undefined);
  const ledger = useLedger(rel.id, features.points);
  const before = byMonth ? fmtDate(`${shiftMonth(month, -1)}-01`, { month: "long" }) : RANGES.find((r) => r.value === range)!.before;
  const from = byMonth ? `${month}-01` : addDays(today(), -Number(range) + 1);
  const to = byMonth ? addDays(`${shiftMonth(month, 1)}-01`, -1) : today();
  const points = (ledger.data ?? []).filter((e) => e.userId === who && localDateOf(new Date(e.createdAt)) >= from && localDateOf(new Date(e.createdAt)) <= to);
  const earned = points.filter((e) => e.delta > 0).reduce((n, e) => n + e.delta, 0);
  const spent = -points.filter((e) => e.delta < 0 && (e.kind === "redemption" || e.kind === "delay")).reduce((n, e) => n + e.delta, 0);
  const lost = -points.filter((e) => e.delta < 0 && e.kind !== "redemption" && e.kind !== "delay").reduce((n, e) => n + e.delta, 0);
  const monthName = fmtDate(`${month}-01`, { month: "long", ...(month.slice(0, 4) !== current.slice(0, 4) ? { year: "numeric" } : {}) });
  const subtitle = byMonth ? (month === current ? `${monthName} so far` : monthName) : RANGES.find((r) => r.value === range)!.label === "Week" ? "Last 7 days" : `Last ${RANGES.find((r) => r.value === range)!.label.toLowerCase()}`;
  const moodDays = byMonth ? 30 : Number(range);
  const moods = useMoods(rel.id, moodDays);
  const hasMoods = (moods.data ?? []).some((m) => m.userId === who);
  const s = stats.data;
  const empty = !!s && s.totals.done + s.totals.missed + s.totals.excused === 0;

  return (
    <div className="pb-6">
      <PageHeader
        title="Stats"
        subtitle={subtitle}
        tools={
          byMonth && (
            <>
              <IconButton icon="chevron_left" label="The month before" onClick={() => setMonth(shiftMonth(month, -1))} />
              <IconButton icon="chevron_right" label="The month after" disabled={month >= current} onClick={() => setMonth(shiftMonth(month, 1))} />
            </>
          )
        }
      />
      <div className="mx-4 mb-4 flex flex-col gap-3 md:mx-6">
        <Chips<Range> label="Range" value={range} options={RANGES.map(({ value, label }) => ({ value, label }))} onChange={setRange} />
        {rel.members.length > 1 && (
          <Chips<string>
            label="Whose"
            value={who}
            options={rel.members.map((m) => ({ value: m.userId, label: m.userId === me.user.id ? "You" : m.displayName }))}
            onChange={setWho}
          />
        )}
      </div>
      <ReviewOpen />
      {stats.isPending ? (
        <Loading />
      ) : stats.error ? (
        <ErrorBox error={stats.error} onRetry={() => stats.refetch()} />
      ) : empty ? (
        <Group>
          <EmptyState icon="monitoring" title={byMonth && month !== current ? `Nothing was due in ${monthName}` : "Nothing finished yet"} />
        </Group>
      ) : (
        <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-2">
          <div>
            <Numbers s={s!} before={before} />
            <Group>
              <Rows>
                <Bars s={s!} />
              </Rows>
            </Group>
            <Group title="By weekday">
              <Rows>
                <Weekdays days={s!.weekdays} />
              </Rows>
            </Group>
          </div>
          <div>
            <Group title="By task">
              <Rows>
                {[...s!.tasks]
                  .sort((a, b) => (a.rate ?? 2) - (b.rate ?? 2) || b.done + b.missed - (a.done + a.missed))
                  .map((t) => (
                    <ListRow
                      key={t.taskId}
                      title={t.title}
                      sub={[`${t.done} of ${t.done + t.missed}${t.curfew ? " nights" : ""}`, t.excused ? `${t.excused} excused` : null, t.active ? null : "ended"].filter(Boolean).join(" · ")}
                      trailing={<RowValue>{t.rate === null ? "–" : pct(t.rate)}</RowValue>}
                      onClick={t.active ? () => void navigate(t.curfew ? { to: "/curfew" } : { to: "/tasks/$taskId", params: { taskId: t.taskId } }) : undefined}
                    />
                  ))}
              </Rows>
            </Group>
            {features.points && points.length > 0 && (
              <Group title="Points">
                <Rows>
                  <ListRow title="Earned" trailing={<RowValue>{earned}</RowValue>} />
                  <ListRow title="Spent" trailing={<RowValue>{spent}</RowValue>} />
                  <ListRow title="Lost" trailing={<RowValue>{lost}</RowValue>} />
                </Rows>
              </Group>
            )}
            {(!byMonth || month === current) && hasMoods && (
              <Group title="Mood">
                <Rows>
                  <div className="pb-4">
                    <MoodCard days={moodDays} person={who} />
                  </div>
                </Rows>
              </Group>
            )}
          </div>
        </div>
      )}
      {features.review && (
        <div className="mx-4 md:mx-6">
          <TextAction onClick={() => void navigate({ to: "/review" })}>Monthly review</TextAction>
        </div>
      )}
    </div>
  );
}

/** While this month's review is open and you haven't looked back yet, a row over to it. */
function ReviewOpen() {
  const { rel, me, features } = useRel();
  const navigate = useNavigate();
  const current = monthOf(today());
  const month = useMonth(rel.id, current, features.review && !rel.endedAt);
  if (!month.data?.reviewOpen || !month.data.waitingOn.includes(me.user.id)) return null;
  return (
    <Group>
      <Rows>
        <ListRow title={`${fmtDate(`${current}-01`, { month: "long" })}'s review is open`} sub="Look back together" onClick={() => void navigate({ to: "/review" })} />
      </Rows>
    </Group>
  );
}

function trend(rate: number | null, previous: number | null, before: string) {
  if (rate === null || previous === null) return null;
  const diff = Math.round((rate - previous) * 100);
  return diff === 0 ? `Same as ${before}` : `${diff > 0 ? "Up" : "Down"} ${Math.abs(diff)} ${Math.abs(diff) === 1 ? "point" : "points"} on ${before}`;
}

/** On time, best streak and missed, with the done rate against the stretch before. */
function Numbers({ s, before }: { s: DynamicStats; before: string }) {
  const t = s.totals;
  const due = t.done + t.missed;
  const best = Math.max(0, ...s.tasks.map((x) => x.streak));
  const line = [
    trend(t.rate, s.previous.rate, before),
    t.excused ? `${t.excused} excused` : null,
    t.moved ? `${t.moved} ${t.moved === 1 ? "deadline" : "deadlines"} moved` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      <Figures>
        <Figure value={due ? pct(t.onTime / due) : "–"} label="on time" />
        <Figure value={best} label="best streak" />
        <Figure value={t.missed} label="missed" />
      </Figures>
      {line && <p className="mx-4 -mt-4 mb-6 px-1 text-row-sub text-outline md:mx-6">{line}</p>}
    </>
  );
}

/** A bar per day, week or month: done in the accent with missed in red above it, excused in grey on top. */
function Bars({ s }: { s: DynamicStats }) {
  const first = s.buckets.findIndex((b) => b.done + b.missed + b.excused > 0);
  const buckets = s.buckets.slice(s.bucket === "day" ? 0 : Math.max(0, first));
  const max = Math.max(1, ...buckets.map((b) => b.done + b.missed + b.excused));
  const unit = s.bucket === "day" ? "" : s.bucket === "week" ? "Week of " : "";
  return (
    <div className="flex h-36 items-end gap-0.5 py-4" role="img" aria-label={`Done and missed by ${s.bucket}`}>
      {buckets.map((b) => {
        const total = b.done + b.missed + b.excused;
        return (
          <div
            key={b.start}
            className="flex h-full min-w-0 flex-1 flex-col justify-end"
            title={`${unit}${fmtDate(b.start, { month: "short", day: "numeric" })}: ${b.done} done, ${b.missed} missed${b.excused ? `, ${b.excused} excused` : ""}`}
          >
            {total > 0 && (
              <div className="flex flex-col-reverse overflow-hidden rounded-xs" style={{ height: `${(total / max) * 100}%` }}>
                <div className="bg-primary" style={{ flexGrow: b.done }} />
                <div className="bg-error" style={{ flexGrow: b.missed }} />
                <div className="bg-outline-variant" style={{ flexGrow: b.excused }} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Done rate for each weekday, with the day that slips most in red. */
function Weekdays({ days }: { days: Tally[] }) {
  const { me } = useRel();
  const order = me.user.weekStart === "mon" ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  const worst = days.reduce((w, d, i) => (d.missed > (days[w]?.missed ?? 0) ? i : w), -1);
  return (
    <div className="grid grid-cols-7 gap-2 py-4">
      {order.map((i) => {
        const d = days[i]!;
        return (
          <div key={i} className="flex flex-col items-center gap-1">
            <div className="flex h-14 w-full items-end justify-center">
              {d.rate !== null && <div className={cx("w-2 rounded-xs", i === worst ? "bg-error" : "bg-primary")} style={{ height: `${Math.max(6, d.rate * 100)}%` }} />}
            </div>
            <span className={cx("text-meta", i === worst ? "text-error" : "text-outline")}>{WEEKDAYS[i]!.slice(0, 3)}</span>
            <span className="text-meta text-outline tabular-nums">{d.rate === null ? "–" : pct(d.rate)}</span>
          </div>
        );
      })}
    </div>
  );
}
