import type { Occurrence, Task, TaskStats } from "../api/types";
import { useOccurrences } from "../api/hooks";
import { Check, Figure, Figures } from "../components/kit";
import { isOverdue } from "../components/OccurrenceCard";
import { addDays, daysBetween, fmtClock, fmtDate, localDateOf, startOfWeek, today } from "../lib/dates";
import { useRel } from "../lib/relationship";

/** Board 052's eyebrow over the title: whose it is (when it's someone else's), how often and when, and its points. */
export function taskEyebrow(task: Task, me: string, memberName: (id: string) => string, points: boolean) {
  return [
    task.assigneeId !== me ? memberName(task.assigneeId) : null,
    `${task.summary}${task.dueTime ? ` ${fmtClock(task.dueTime)}` : ""}`,
    points && task.points !== 0 ? `${task.points} point${Math.abs(task.points) === 1 ? "" : "s"}` : null,
    task.assignedConsequenceId ? "consequence" : null,
    task.approvalRequired ? "approved by you" : null,
    task.proofRequired ? "with a photo" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function tone(o: Occurrence): { on: boolean; tone: "accent" | "missed" | "off" } {
  if (o.status === "completed") return { on: true, tone: "accent" };
  if (o.status === "missed" || isOverdue(o)) return { on: false, tone: "missed" };
  if (o.status === "excused") return { on: false, tone: "off" };
  return { on: false, tone: "accent" };
}

/** This week as a row of tick boxes, one per day the task falls on, with the day's letter under it (board 052). */
export function WeekChecks({ taskId }: { taskId: string }) {
  const { rel, me } = useRel();
  const from = startOfWeek(today(), me.user.weekStart ?? "sun");
  const days = daysBetween(from, addDays(from, 6));
  const occ = useOccurrences(rel.id, from, days[6]!);
  const mine = (occ.data ?? []).filter((o) => o.seriesId === taskId && o.status !== "cancelled");
  if (!mine.length) return null;
  return (
    <div className="mt-4 grid grid-cols-7 text-center" aria-label="This week">
      {days.map((d) => {
        const o = mine.find((x) => localDateOf(new Date(x.dueAt)) === d);
        const t = o && tone(o);
        return (
          <div key={d} className="flex flex-col items-center gap-1.5">
            {t ? <Check on={t.on} tone={t.tone} size={24} /> : <span className="size-6" />}
            <span className="text-meta text-outline">{fmtDate(d, { weekday: "narrow" })}</span>
          </div>
        );
      })}
    </div>
  );
}

/** How it's going, as figures: on time, in a row, and missed. */
export function TaskFigures({ s }: { s: TaskStats }) {
  return (
    <div className="-mx-4 mt-6 md:-mx-6">
      <Figures>
        <Figure value={s.rate === null ? "–" : `${Math.round(s.rate * 100)}%`} label="on time" />
        <Figure value={String(s.streak)} label="in a row" />
        <Figure value={String(s.missed)} label="missed" />
      </Figures>
    </div>
  );
}
