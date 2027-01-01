import { useState } from "react";
import { Link } from "@tanstack/react-router";
import type { Occurrence } from "../api/types";
import { useCompleteOccurrence, usePauseTask, useReschedule, useTasks, useUndoComplete, useUndoReschedule } from "../api/hooks";
import { errorMessage } from "../api/client";
import { fmtDate, fmtTime, isAllDayDue, localDateOf, today } from "../lib/dates";
import { canEditTask, useRel } from "../lib/relationship";
import { CompleteDialog, isOpen } from "./OccurrenceCard";
import { RitualDialog, isRitual } from "./Ritual";
import { RescheduleSheet } from "./RescheduleSheet";
import { useQuickComplete, MissActions } from "./TaskRow";
import { useSkipOccurrence, skipLabel } from "./useSkipOccurrence";
import { Dialog, Icon, cx, useSnackbar } from "./ui";
import { TileGrid } from "./kit";

/** One-tap amounts of more time (round 3 boards 014 and 022). */
export const QUICK_MOVES: { label: string; minutes: number }[] = [
  { label: "30 min", minutes: 30 },
  { label: "1 hour", minutes: 60 },
  { label: "2 hours", minutes: 120 },
  { label: "Tomorrow", minutes: 24 * 60 },
];

/**
 * More time in one tap: moves this one occurrence at once (or asks, where that's the rule) and offers Undo, which puts
 * the deadline back and gives the delay back. Counted from now for one that's already overdue, as the full sheet does.
 */
export function useQuickMove() {
  const { rel, isDom, memberName } = useRel();
  const snack = useSnackbar();
  const reschedule = useReschedule(rel.id);
  const undo = useUndoReschedule(rel.id);
  const dom = rel.members.find((m) => m.role === "dominant");
  const domName = dom ? memberName(dom.userId) : "your Dominant";
  return {
    busy: reschedule.isPending,
    blocked: !isDom && rel.reschedulePolicy === "dominant_only",
    move: (o: Occurrence, minutes: number) => {
      const dueAt = new Date(Math.max(new Date(o.dueAt).getTime(), Date.now()) + minutes * 60_000).toISOString();
      reschedule.mutate(
        { id: o.id, input: { scope: "this", dueAt } },
        {
          onSuccess: (res) =>
            snack(res.applied ? `${o.title}, moved to ${localDateOf(new Date(dueAt)) === today() ? fmtTime(dueAt) : `${fmtDate(localDateOf(new Date(dueAt)))} ${fmtTime(dueAt)}`}.` : `Asked ${domName} for more time.`, {
              label: "Undo",
              onClick: () => res.request && undo.mutate(res.request.id, { onError: (e) => snack(errorMessage(e)) }),
            }),
          onError: (e) => snack(errorMessage(e)),
        },
      );
    },
  };
}

/** Round 3's More time panel (board 022): four big choices that act at once, then the full sheet and the whole day. */
export function MoreTimePanel({ o, open, onClose, onWholeDay }: { o: Occurrence; open: boolean; onClose(): void; onWholeDay?: () => void }) {
  const { rel, me, isDom, memberName } = useRel();
  const quick = useQuickMove();
  const [picking, setPicking] = useState(false);
  const mine = o.assigneeId === me.user.id;
  const dom = rel.members.find((m) => m.role === "dominant");
  const domName = dom ? memberName(dom.userId) : "your Dominant";
  const note =
    isDom || !mine
      ? "Tap one and it moves."
      : rel.reschedulePolicy === "request"
        ? `Tap one and ${domName} is asked.`
        : rel.reschedulePolicy === "allowance"
          ? `Tap one and it moves. ${rel.weeklyDelayAllowance} free moves a week, then ${domName} is asked.`
          : `Only ${domName} can move deadlines here.`;
  return (
    <>
      <Dialog open={open && !picking} onClose={onClose} title={mine ? `More time for ${o.title}` : `Move ${o.title}`}>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-2">
            {QUICK_MOVES.map((q) => (
              <button
                key={q.label}
                type="button"
                disabled={quick.blocked || quick.busy}
                onClick={() => {
                  quick.move(o, q.minutes);
                  onClose();
                }}
                className="state-layer h-16 rounded-xl bg-surface-container-high text-[17px] font-medium text-on-surface disabled:opacity-40"
              >
                {q.label}
              </button>
            ))}
          </div>
          <p className={cx("text-[13px]", quick.blocked ? "text-error" : "text-outline")}>{note}</p>
          <div className="divide-y divide-outline-variant rounded-xl border border-outline-variant bg-surface-container-lowest px-4">
            <PanelRow icon="schedule" label="Pick a time" onClick={() => setPicking(true)} disabled={quick.blocked} />
            {onWholeDay && (
              <PanelRow
                icon="event_repeat"
                label="Everything today instead"
                onClick={() => {
                  onClose();
                  onWholeDay();
                }}
              />
            )}
          </div>
        </div>
      </Dialog>
      <RescheduleSheet
        occurrence={o}
        open={open && picking}
        onClose={() => {
          setPicking(false);
          onClose();
        }}
      />
    </>
  );
}

function PanelRow({ icon, label, onClick, disabled }: { icon: string; label: string; onClick(): void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="state-layer -mx-4 flex w-[calc(100%+2rem)] items-center gap-3 px-4 py-3.5 text-left disabled:opacity-40">
      <Icon name={icon} size={22} className="text-primary" />
      <span className="flex-1 text-[15px] text-on-surface">{label}</span>
      <Icon name="chevron_right" size={20} className="text-outline" />
    </button>
  );
}

function Tile({ icon, label, onClick, to, params }: { icon: string; label: string; onClick?(): void; to?: string; params?: Record<string, string> }) {
  const cls = "state-layer flex h-14 min-w-0 flex-col md:h-[68px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-outline-variant bg-surface-container-lowest px-0 text-[13px] text-on-surface";
  const body = (
    <>
      <Icon name={icon} size={22} className="text-primary" />
      <span data-tile-label className="max-md:sr-only">{label}</span>
    </>
  );
  return to ? (
    <Link to={to as "/tasks/$taskId"} params={params as { taskId: string }} className={cls}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {body}
    </button>
  );
}

/**
 * Tapping a task row in round 3 (boards 014 and 036): what it is, the main action, one-tap more time, and every other
 * action as a tile. Swipes stay the quick way; this is the full list.
 */
export function TaskPanel({ o, open, onClose }: { o: Occurrence; open: boolean; onClose(): void }) {
  const relState = useRel();
  const { rel, me, isDom, memberName, features } = relState;
  const snack = useSnackbar();
  const quickComplete = useQuickComplete();
  const complete = useCompleteOccurrence(rel.id);
  const undo = useUndoComplete(rel.id);
  const skip = useSkipOccurrence();
  const quick = useQuickMove();
  const pause = usePauseTask(rel.id);
  const task = useTasks(rel.id).data?.find((t) => t.id === o.seriesId);
  const [completing, setCompleting] = useState(false);
  const [running, setRunning] = useState(false);
  const [picking, setPicking] = useState(false);
  const mine = o.assigneeId === me.user.id;
  const pending = o.status === "pending";
  const canComplete = mine && pending && isOpen(o);
  const day = localDateOf(new Date(o.dueAt));
  const when = `${day === today() ? "Today" : fmtDate(day)}${isAllDayDue(o.dueAt) ? "" : ` ${fmtTime(o.dueAt)}`}`;
  const sub = [
    mine ? null : memberName(o.assigneeId),
    when,
    isRitual(o) ? `${o.steps.length} steps` : null,
    features.points && o.points ? `${o.points > 0 ? "+" : ""}${o.points} points` : null,
    o.status === "missed" ? "Missed" : o.status === "submitted" ? "Waiting for approval" : o.status === "completed" ? "Done" : o.status === "excused" ? "Excused" : null,
  ].filter(Boolean);
  const needsSheet = o.proofRequired || o.askMood || o.asksJournal;
  const done = () => {
    onClose();
    if (isRitual(o) && mine) return setRunning(true);
    if (needsSheet && mine) return setCompleting(true);
    if (mine) return quickComplete(o);
    complete.mutate(
      { id: o.id },
      {
        onSuccess: () => snack(`Done for ${memberName(o.assigneeId)}: ${o.title}`, { label: "Undo", onClick: () => undo.mutate(o.id, { onError: (e) => snack(errorMessage(e)) }) }),
        onError: (e) => snack(errorMessage(e)),
      },
    );
  };
  const canUndoMine = mine && o.undoUntil && new Date(o.undoUntil) > new Date();
  const primary = "state-layer flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-label-large text-[15px] text-on-primary disabled:opacity-40";
  return (
    <>
      <Dialog open={open} onClose={onClose} title={o.title}>
        <div className="flex flex-col gap-4">
          <p className="-mt-2 text-[14px] text-outline">{sub.join(" · ")}</p>
          {(canComplete || (isDom && !mine && pending)) && (
            <button type="button" className={primary} onClick={done} disabled={complete.isPending}>
              <Icon name={isRitual(o) && mine ? "play_arrow" : "check_circle"} size={20} />
              {isRitual(o) && mine ? "Start" : mine ? "Done" : `Mark done for ${memberName(o.assigneeId)}`}
            </button>
          )}
          {canUndoMine && (
            <button
              type="button"
              className={cx(primary, "border border-[var(--md-outline-strong,var(--md-outline-variant))] bg-transparent text-on-surface")}
              onClick={() => {
                onClose();
                undo.mutate(o.id, { onSuccess: () => snack("Marked not done"), onError: (e) => snack(errorMessage(e)) });
              }}
            >
              Mark not done
            </button>
          )}
          {isDom && !mine && o.status === "missed" && (
            <div onClick={onClose}>
              <MissActions o={o} />
            </div>
          )}
          {pending && (mine || isDom) && !quick.blocked && (
            <div>
              <div className="mb-2 text-[13px] text-outline">{mine ? "More time" : "Move it"}</div>
              <div className="flex flex-wrap gap-2">
                {QUICK_MOVES.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    disabled={quick.busy}
                    onClick={() => {
                      quick.move(o, q.minutes);
                      onClose();
                    }}
                    className="state-layer h-9 rounded-full border border-[var(--md-outline-strong,var(--md-outline-variant))] px-3.5 text-[14px] text-on-surface"
                  >
                    {q.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    setPicking(true);
                  }}
                  className="state-layer h-9 rounded-full border border-[var(--md-outline-strong,var(--md-outline-variant))] px-3.5 text-[14px] text-on-surface"
                >
                  Pick a time
                </button>
              </div>
            </div>
          )}
          <TileGrid>
            {pending && (mine || isDom) && (
              <Tile
                icon="redo"
                label={skipLabel(o, isDom)}
                onClick={() => {
                  onClose();
                  skip(o);
                }}
              />
            )}
            {isRitual(o) && <Tile icon="checklist" label="Steps" onClick={() => (onClose(), setRunning(true))} />}
            {isDom && task && canEditTask(relState, task) && <Tile icon="edit" label="Edit" to="/tasks/$taskId/edit" params={{ taskId: o.seriesId }} />}
            <Tile icon="chat_bubble" label="Comment" to="/tasks/$taskId" params={{ taskId: o.seriesId }} />
            <Tile icon="history" label="History" to="/tasks/$taskId/history" params={{ taskId: o.seriesId }} />
            {isDom && task && (
              <Tile
                icon={task.pausedAt ? "play_arrow" : "pause"}
                label={task.pausedAt ? "Resume" : "Pause"}
                onClick={() => {
                  onClose();
                  pause.mutate({ id: task.id, pause: !task.pausedAt }, { onSuccess: () => snack(task.pausedAt ? "Resumed" : "Paused"), onError: (e) => snack(errorMessage(e)) });
                }}
              />
            )}
          </TileGrid>
        </div>
      </Dialog>
      {picking && <RescheduleSheet occurrence={o} open onClose={() => setPicking(false)} />}
      {completing && <CompleteDialog o={o} open onClose={() => setCompleting(false)} />}
      {running && <RitualDialog o={o} open onClose={() => setRunning(false)} />}
    </>
  );
}
