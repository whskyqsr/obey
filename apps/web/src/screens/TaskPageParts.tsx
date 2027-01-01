import { useState, type ReactNode } from "react";
import type { Occurrence, Task, TaskStats } from "../api/types";
import { useAddComment, useComments, useDeleteComment, useOccurrences } from "../api/hooks";
import { errorMessage } from "../api/client";
import { Check, Field, Figure, Figures, GhostButton, RowButton, TextAction, TextInput, Tile } from "../components/kit";
import { isOverdue } from "../components/OccurrenceCard";
import { Avatar } from "../components/Avatar";
import { IconButton, useSnackbar } from "../components/ui";
import { addDays, ago, daysBetween, fmtClock, fmtDate, fmtDateTime, fmtTime, isAllDayDue, localDateOf, startOfWeek, today } from "../lib/dates";
import { useReadOnly, useRel } from "../lib/relationship";

/** Board 052's eyebrow over the title: whose it is (when it's someone else's), how often and when, and its points. */
export function taskEyebrow(task: Task, me: string, memberName: (id: string) => string, points: boolean) {
  return [
    task.assigneeId !== me ? memberName(task.assigneeId) : null,
    `${everyPhrase(task.summary)}${task.dueTime ? ` ${fmtClock(task.dueTime)}` : ""}`,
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
            {/* A day the task wasn't due keeps its place with a faint dash. */}
            {t ? <Check on={t.on} tone={t.tone} size={24} /> : <span className="flex size-6 items-center justify-center text-meta text-outline-variant" aria-hidden>–</span>}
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

/** "Due tonight, 9:00 PM", "Due Fri, Jan 2, 9:00 AM", "Missed", ...: the due row's words on board 052. */
export function dueWords(o: Occurrence, overdue: boolean): string {
  const d = new Date(o.dueAt);
  const allDay = isAllDayDue(o.dueAt);
  const day = localDateOf(d);
  const when =
    day === today()
      ? allDay
        ? "today"
        : `${d.getHours() >= 17 ? "tonight" : "today"}, ${fmtTime(o.dueAt)}`
      : allDay
        ? fmtDate(day)
        : fmtDateTime(o.dueAt);
  if (o.status === "pending") return overdue ? `Overdue since ${allDay ? fmtDate(day) : fmtTime(o.dueAt)}` : `Due ${when}`;
  if (o.status === "completed") return o.completedAt ? `Done ${fmtTime(o.completedAt)}` : "Done";
  if (o.status === "submitted") return "Sent, waiting for approval";
  if (o.status === "missed") return "Missed";
  if (o.status === "excused") return "Excused";
  return "Called off";
}

/** The due row on board 052: a tick box and when it's due, in words. */
export function WarmDueRow({ o, overdue }: { o: Occurrence; overdue: boolean }) {
  const t = tone(o);
  const missed = overdue || o.status === "missed";
  return (
    <div className="mt-4 flex items-center gap-3">
      <Check on={t.on} tone={overdue ? "missed" : t.tone} size={24} />
      <p className={missed ? "text-row font-semibold text-error" : "text-row font-semibold text-on-surface"}>
        {dueWords(o, overdue)}
        {o.rescheduled && <span className="font-normal text-on-surface-variant"> · moved</span>}
      </p>
    </div>
  );
}

/** The task page's actions in kit buttons: filled is the main one, outlined a choice, text a quiet extra. */
export function WarmButton({
  children,
  onClick,
  busy,
  disabled,
  variant = "filled",
}: {
  children: ReactNode;
  onClick?(): void;
  busy?: boolean;
  disabled?: boolean;
  variant?: "filled" | "outlined" | "text" | "tonal";
  className?: string;
  icon?: string;
}) {
  const click = onClick ?? (() => {});
  if (variant === "text") return <TextAction onClick={click}>{children}</TextAction>;
  if (variant === "outlined")
    return (
      <GhostButton onClick={click} busy={busy} disabled={disabled}>
        {children}
      </GhostButton>
    );
  return (
    <RowButton onClick={click} busy={busy} disabled={disabled}>
      {children}
    </RowButton>
  );
}

/** Comments on this due date, as on board 052: one card each (yours tinted), then "Add a word" always open. */
export function WarmComments({ o }: { o: Pick<Occurrence, "id" | "commentCount" | "assigneeId"> }) {
  const { rel, me, memberName } = useRel();
  const readOnly = useReadOnly();
  const snack = useSnackbar();
  const comments = useComments(o.id, true);
  const add = useAddComment(rel.id);
  const del = useDeleteComment(rel.id);
  const [text, setText] = useState("");
  const list = comments.data ?? [];
  const other = rel.members.find((m) => m.userId !== me.user.id);
  const send = () => {
    const body = text.trim();
    if (!body) return;
    add.mutate({ occurrenceId: o.id, body }, { onSuccess: () => setText(""), onError: (e) => snack(errorMessage(e)) });
  };
  if (readOnly && !list.length) return null;
  return (
    <section className="mt-6 flex flex-col gap-2" aria-label="Comments">
      {list.length > 0 && <h2 className="px-1 text-group text-outline">Comments</h2>}
      {list.map((c) => {
        const author = rel.members.find((m) => m.userId === c.authorId);
        const mine = c.authorId === me.user.id;
        return (
          <Tile key={c.id} tint={mine} className="group px-4 py-3">
            <div className="flex items-center gap-2 text-meta text-on-surface-variant">
              <Avatar userId={c.authorId} name={author?.displayName ?? "?"} version={author?.avatarVersion ?? null} size={24} />
              <span className="min-w-0 flex-1 truncate">
                {mine ? "You" : memberName(c.authorId)} · {ago(c.createdAt)}
              </span>
              {mine && !readOnly && (
                <IconButton
                  icon="delete"
                  label="Delete comment"
                  className="-my-2 -mr-2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
                  onClick={() => del.mutate(c, { onError: (e) => snack(errorMessage(e)) })}
                />
              )}
            </div>
            <p className="mt-2 text-row whitespace-pre-wrap text-on-surface">{c.body}</p>
          </Tile>
        );
      })}
      {!readOnly && (
        <div className="mt-2">
          <Field label="Add a word">
            <TextInput
              value={text}
              maxLength={2000}
              placeholder={other ? `Write to ${memberName(other.userId)}` : "Write a note"}
              enterKeyHint="send"
              disabled={add.isPending}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
          </Field>
          {text.trim() && (
            <div className="mt-2 flex justify-end">
              <RowButton onClick={send} busy={add.isPending}>
                Send
              </RowButton>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Round 3 says "Every day 7:00 AM" (boards 051 and 052), not the summary's "Daily". */
export function everyPhrase(summary: string) {
  return summary.replace(/^Daily\b/, "Every day").replace(/^Weekly\b/, "Every week").replace(/^Monthly\b/, "Every month");
}
