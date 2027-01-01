import { MOOD_LABELS } from "./Mood";
import { isWarm } from "../lib/design";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { Occurrence } from "../api/types";
import { useCompleteOccurrence, useConfirmMiss, useDropConsequence, useEditOccurrence, useUndoComplete } from "../api/hooks";
import { errorMessage } from "../api/client";
import { fmtDate, fmtDateTime, fmtTime, isAllDayDue, localDateOf, today } from "../lib/dates";
import { useRel } from "../lib/relationship";
import { CompleteDialog, isOpen, isOverdue, opensLabel } from "./OccurrenceCard";
import { RitualDialog, isRitual, stepProgress } from "./Ritual";
import { RescheduleSheet } from "./RescheduleSheet";
import { useNoteAfter } from "./DecisionNote";
import { skipLabel, useSkipOccurrence } from "./useSkipOccurrence";
import { useSwipe, type SwipeAction } from "./useSwipe";
import { CountRing, CountSheet, canCount, countLine, isCounted, readyToSend, useCountTap } from "./Count";
import { CheckInButton, PlaceRing, canCheckIn, isPlaced, placeLine, useCheckIn, usePlaceLookup } from "./Location";
import { Button, Diamond, Icon, IconButton, cx, useSnackbar } from "./ui";
import { EditEntry } from "./TaskHistory";
import { MoreTimePanel, TaskPanel } from "./TaskPanel";
import { WholeDayContext } from "./DayRescheduleSheet";

/** Where a row opens its task. Today's wide layout points it at the side panel instead of the task page. */
/**
 * Desktop Today's rows (boards 121, 127): one line, the time once at the row's end in full ("9:00 PM"), where the
 * phone (board 012) puts it under the name and again, short, at the end.
 */
export const DeskRows = createContext(false);

export const RowLink = createContext<
  ((taskId: string) => { to: string; params?: Record<string, string>; search?: Record<string, string>; current?: boolean }) | null
>(null);

/** One-tap Done with Undo in the snackbar, shared by rows and the keyboard shortcut. */
export function useQuickComplete() {
  const { rel } = useRel();
  const snack = useSnackbar();
  const complete = useCompleteOccurrence(rel.id);
  const undo = useUndoComplete(rel.id);
  return (o: Occurrence) =>
    complete.mutate(
      { id: o.id },
      {
        onSuccess: (res) =>
          snack(`${res?.status === "submitted" ? "Sent for approval" : "Done"}: ${o.title}`, {
            label: "Undo",
            onClick: () => undo.mutate(o.id, { onError: (e) => snack(errorMessage(e)) }),
          }),
        onError: (e) => snack(errorMessage(e)),
      },
    );
}

/**
 * A dense task row: a leading check (tap to complete when it's yours and open), the title and when, and
 * trailing actions. The whole row opens the task.
 */
/** `markYours` tags a Dominant's own task in a list that mixes both partners' tasks. */
export function TaskRow({
  o,
  showDate,
  actions,
  markYours,
  compact,
}: {
  o: Occurrence;
  showDate?: boolean;
  actions?: ReactNode;
  markYours?: boolean;
  /** A narrow column (the desktop week's today): shorter rows and no points, so the title keeps its room. */
  compact?: boolean;
}) {
  const { me, isDom, memberName, features, rel, solo } = useRel();
  const quickComplete = useQuickComplete();
  const countTap = useCountTap();
  const { checkIn } = useCheckIn();
  const placeOf = usePlaceLookup();
  const [rescheduling, setRescheduling] = useState(false);
  const [counting, setCounting] = useState(false);
  const [changing, setChanging] = useState(false);
  // A task that needs proof opens the Done sheet instead of completing in one tap.
  const [completing, setCompleting] = useState(false);
  const [running, setRunning] = useState(false);
  // Round 3: a tap opens the panel of every action, and More time opens the one-tap choices.
  const [panel, setPanel] = useState(false);
  // Mounted from the first tap on, so the sheets it opens (Done with a photo, a ritual) outlive the panel itself.
  const [panelUsed, setPanelUsed] = useState(false);
  const wholeDay = useContext(WholeDayContext);
  const desk = useContext(DeskRows) && isWarm && !compact;
  const mine = o.assigneeId === me.user.id;
  // Someone still staying at a place past the deadline got there in time.
  const overdue = isOverdue(o) && !o.arrivedAt;
  const missed = o.status === "missed" || overdue;
  const done = o.status === "completed" || o.status === "excused";
  const canComplete = mine && o.status === "pending" && isOpen(o);
  const isToday = localDateOf(new Date(o.dueAt)) === today();
  const { current, ...link } = useContext(RowLink)?.(o.seriesId) ?? { to: "/tasks/$taskId", params: { taskId: o.seriesId } };
  const skip = useSkipOccurrence();
  const snack = useSnackbar();
  const edit = useEditOccurrence(rel.id);
  const undo = useUndoComplete(rel.id);
  const noteAfter = useNoteAfter();

  const when = isAllDayDue(o.dueAt)
    ? showDate || !isToday
      ? `${fmtDate(localDateOf(new Date(o.dueAt)))}, all day`
      : "All day"
    : showDate || !isToday
      ? fmtDateTime(o.dueAt)
      : fmtTime(o.dueAt);
  const counted = isCounted(o);
  const countable = counted && canCount(o, mine, isDom);
  const placed = isPlaced(o);
  const checkable = placed && canCheckIn(o, mine);
  const parts = [
    counted ? countLine(o) : null,
    placed ? placeLine(o, placeOf(o.placeId)) : null,
    o.status === "missed" && !counted && !o.leftAt ? "Missed" : overdue ? "Overdue" : null,
    // Today's time sits at the row's end, as in the mockups; other days keep the date here.
    o.arrivedAt && o.status === "pending" ? null : showDate || !isToday ? when : isWarm && !counted && !compact && !desk ? when : null,
    // Board 012: "10:30 PM · 4 steps".
    isWarm && !compact && !desk && o.status === "pending" && isRitual(o) && !o.stepsDone.length ? `${o.steps.length} steps` : null,
    o.status === "submitted" ? "waiting for approval" : null,
    o.status === "excused" ? "excused" : null,
    // Whose it is only needs saying when more than one other person has tasks.
    !mine && rel.members.length > 2 ? memberName(o.assigneeId) : null,
    markYours && mine && isDom && !solo && rel.members.length > 1 ? "yours" : null,
    o.rescheduled ? "moved" : null,
    o.status === "pending" && mine && !isOpen(o) ? opensLabel(o) : null,
    o.status === "pending" && isRitual(o) && o.stepsDone.length ? stepProgress(o) : null,
  ].filter(Boolean);

  const doneTap = () => (isRitual(o) ? setRunning(true) : o.proofRequired || o.askMood || o.asksJournal ? setCompleting(true) : quickComplete(o));
  const excuse = () =>
    edit.mutate(
      { id: o.id, change: { status: "excused" } },
      {
        onSuccess: () => noteAfter("Excused", { relId: rel.id, occurrenceId: o.id, to: memberName(o.assigneeId), about: `excusing “${o.title}”` }),
        onError: (e) => snack(errorMessage(e)),
      },
    );
  // Swipes, as on Android: right is Done on your own, and on someone else's a Dominant skips it or, once missed,
  // excuses it; left is more time on your own, and a Dominant reschedules anyone's, a miss included.
  const start: SwipeAction | null =
    canComplete && !counted && !placed
      ? { label: "Done", ink: true, run: doneTap }
      : isDom && !mine && o.status === "missed"
        ? { label: "Excuse", run: excuse }
        : isDom && !mine && o.status === "pending"
          ? { label: skipLabel(o, true), run: () => skip(o) }
          : null;
  const end: SwipeAction | null =
    o.status === "pending" && (mine || isDom)
      ? { label: mine ? "More time" : "Reschedule", run: () => setRescheduling(true) }
      : o.status === "missed" && isDom && !mine
        ? { label: "Reschedule", run: () => setRescheduling(true) }
        : null;
  const swipe = useSwipe(start, end);

  return (
    <div className={cx("relative touch-pan-y overflow-hidden", isWarm && "-mx-3.5")} {...swipe.handlers}>
      {swipe.shown && (
        <div
          aria-hidden
          className={cx(
            "absolute inset-0 flex items-center px-6 text-label-large",
            swipe.dx > 0 ? "justify-start" : "justify-end",
            // Faint until letting go would act, then solid (ink for Done), so a short swipe looks as harmless as it is.
            isWarm
              ? swipe.dx > 0
                ? cx("bg-primary text-on-primary", !swipe.armed && "opacity-60")
                : cx("bg-[var(--md-warn)] text-on-primary", !swipe.armed && "opacity-60")
              : swipe.shown.ink && swipe.armed
              ? "bg-on-surface text-surface"
              : swipe.armed
                ? "bg-surface-container-high text-on-surface"
                : "bg-surface-container-high text-on-surface-variant",
          )}
        >
          {swipe.shown.label}
        </div>
      )}
      <div
        data-row
        style={swipe.dx ? { transform: `translateX(${swipe.dx}px)` } : undefined}
        className={cx(
          "group/row state-layer state-row flex items-center gap-2 has-[a[data-card-link]:focus-visible]:outline-2 has-[a[data-card-link]:focus-visible]:-outline-offset-2 has-[a[data-card-link]:focus-visible]:outline-primary",
          // Round 3 rows are the kit's ListRow height (board 012): 56px, taller only for a second line.
          isWarm ? (compact ? "min-h-10" : desk ? "min-h-12" : "min-h-14 py-1") : compact ? "min-h-11 py-1" : "min-h-16 py-1",
          !swipe.dx && "transition-transform",
          // In the calendar's open day the row sits on the day's own wash (board 056).
          isWarm ? cx("px-1.5", compact && !swipe.dx ? "bg-transparent" : "bg-surface-container-lowest") : "bg-surface pr-1 pl-0",
          current && "bg-surface-container-lowest",
        )}
      >
      <div className="relative z-10">
        {placed && o.status !== "completed" && o.status !== "excused" && o.status !== "submitted" ? (
          <PlaceRing o={o} onTap={checkable ? () => checkIn(o) : undefined} />
        ) : counted ? (
          <CountRing
            o={o}
            onTap={countable && mine ? () => (readyToSend(o) ? setCompleting(true) : countTap(o, () => setCompleting(true))) : undefined}
            onHold={countable ? () => setCounting(true) : undefined}
            disabled={!countable}
          />
        ) : canComplete ? (
          isRitual(o) ? (
            <IconButton
              icon="play_circle"
              label={`Start “${o.title}”`}
              data-action="done"
              className={missed ? "text-error" : "text-primary"}
              onClick={() => setRunning(true)}
            />
          ) : (
            <button
              type="button"
              aria-label={`Mark “${o.title}” done`}
              title={`Mark “${o.title}” done`}
              data-action="done"
              className="state-layer group flex size-10 items-center justify-center rounded-full"
              onClick={() => (o.proofRequired || o.askMood || o.asksJournal ? setCompleting(true) : quickComplete(o))}
            >
              <Diamond state={missed ? "owed" : "open"} className="transition-colors group-hover:bg-on-surface/15" />
            </button>
          )
        ) : mine && o.undoUntil && new Date(o.undoUntil) > new Date() ? (
          // Your own Done can be unticked until it's due, unless it's been approved.
          <button
            type="button"
            aria-label={`Mark “${o.title}” not done`}
            title={`Mark “${o.title}” not done`}
            className="state-layer group flex size-10 items-center justify-center rounded-full"
            onClick={() => undo.mutate(o.id, { onSuccess: () => snack("Marked not done"), onError: (e) => snack(errorMessage(e)) })}
          >
            <Diamond state={o.status === "submitted" ? "waiting" : "done"} className="transition-colors group-hover:bg-on-surface/15" />
          </button>
        ) : isDom && !mine && (o.status === "completed" || o.status === "excused" || o.status === "missed") ? (
          // A Dominant changes someone's finished task from its diamond, as from the history.
          <button
            type="button"
            aria-label={`Change “${o.title}”`}
            title={`Change “${o.title}”`}
            className="state-layer group flex size-10 items-center justify-center rounded-full"
            onClick={() => setChanging(true)}
          >
            <Diamond state={o.status === "completed" ? "done" : o.status === "missed" ? "owed" : "off"} className="transition-colors group-hover:bg-on-surface/15" />
          </button>
        ) : (
          <span className="flex size-10 items-center justify-center" title={o.status === "submitted" ? "Waiting for approval" : undefined}>
            <Diamond
              state={o.status === "completed" ? "done" : o.status === "submitted" ? "waiting" : o.status === "excused" ? "off" : missed ? "owed" : "off"}
            />
          </span>
        )}
      </div>
      <Link
        {...(link as { to: "/tasks/$taskId"; params: { taskId: string } })}
        data-card-link
        data-task-row
        onClick={
          isWarm
            ? (e) => {
                e.preventDefault();
                setPanelUsed(true);
                setPanel(true);
              }
            : undefined
        }
        className="min-w-0 flex-1 py-1 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
      >
        <div className={cx("truncate", isWarm ? "text-row" : "text-body-large", isWarm && done && !counted ? "text-outline" : done && !counted ? "text-on-surface-variant" : "text-on-surface")}>{o.title}</div>
        <div className={cx("flex flex-wrap items-center gap-x-2 empty:hidden", isWarm ? "text-row-sub" : "text-body-medium", missed ? "text-error" : isWarm ? "text-outline" : "text-on-surface-variant")}>
          {parts.length > 0 && <span className="truncate">{parts.join(" · ")}</span>}
          {o.mood && <span>Felt {MOOD_LABELS[o.mood - 1]!.toLowerCase()}</span>}
          {o.commentCount > 0 && (
            <span className="inline-flex items-center gap-0.5" aria-label={`${o.commentCount} comment${o.commentCount === 1 ? "" : "s"}`}>
              <Icon name="chat_bubble" size={14} />
              {o.commentCount}
            </span>
          )}
        </div>
      </Link>
      <div className={"relative z-10 flex items-center gap-1"}>
        {actions}
        {mine && readyToSend(o) && <IconButton icon="send" label={`Send “${o.title}”`} className="text-primary" onClick={() => setCompleting(true)} />}
        {checkable && <CheckInButton o={o} className="max-md:hidden" />}
        {/* A Dominant moves anyone's deadline as easily as a sub asks for more time on their own. */}
        {/* Phones keep rows to a title and a time; wider screens show it on hover or focus (and R), so rows stay quiet. */}
        {!actions && o.status === "pending" && (mine || isDom) && (
          <IconButton
            icon="more_time"
            label={mine ? "More time" : "Reschedule"}
            data-action="more"
            className="max-md:hidden md:opacity-0 md:group-hover/row:opacity-100 md:focus-visible:opacity-100"
            onClick={() => setRescheduling(true)}
          />
        )}
        {!actions && o.status === "pending" && (mine || isDom) && (
          <IconButton
            icon="event_busy"
            label={skipLabel(o, isDom)}
            className="max-md:hidden md:opacity-0 md:group-hover/row:opacity-100 md:focus-visible:opacity-100"
            onClick={() => skip(o)}
          />
        )}
        {/* Board 012: a counted task of your own adds one from its row. */}
        {isWarm && counted && countable && mine && o.status === "pending" && (
          <button
            type="button"
            aria-label={`Add one to “${o.title}”`}
            className="state-layer rounded-full border border-primary px-3.5 py-1 text-meta font-semibold text-primary"
            onClick={() => (readyToSend(o) ? setCompleting(true) : countTap(o, () => setCompleting(true)))}
          >
            +1
          </button>
        )}
        {isToday && !showDate && !(o.arrivedAt && o.status === "pending") && !(isWarm && counted) && (
          <span className={cx("px-1 tabular-nums", isWarm ? cx("text-row-sub", !compact && !desk && "font-semibold") : "text-body-medium", missed ? "text-error" : isWarm && (compact || desk) ? "text-outline" : "text-on-surface-variant")}>
            {isWarm && !compact && !desk && !isAllDayDue(o.dueAt) ? shortTime(o.dueAt) : when}
          </span>
        )}
        {features.points && !compact && !desk && o.points !== 0 && (
          <span className="min-w-9 px-1 text-right text-label-medium text-outline tabular-nums max-md:hidden">
            {o.points > 0 ? `+${o.points}` : o.points}
            {counted && o.countPer === "count" ? " each" : ""}
          </span>
        )}
      </div>
      {isWarm ? (
        <MoreTimePanel o={o} open={rescheduling} onClose={() => setRescheduling(false)} onWholeDay={mine && isToday ? (wholeDay ?? undefined) : undefined} />
      ) : (
        <RescheduleSheet occurrence={o} open={rescheduling} onClose={() => setRescheduling(false)} />
      )}
      {panelUsed && <TaskPanel o={o} open={panel} onClose={() => setPanel(false)} />}
      {completing && <CompleteDialog o={o} open onClose={() => setCompleting(false)} />}
      {running && <RitualDialog o={o} open onClose={() => setRunning(false)} />}
      {counting && <CountSheet o={o} open onClose={() => setCounting(false)} />}
      {changing && <EditEntry entry={o} onClose={() => setChanging(false)} />}
      </div>
    </div>
  );
}

/** Rows stacked as one list, divided by hairlines. */
export function RowGroup({ children }: { children: ReactNode }) {
  // Round 3: rows sit in one card, hairlines between them.
  if (isWarm)
    return <div className="flex flex-col divide-y divide-outline-variant overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest px-3.5">{children}</div>;
  return <div className="flex flex-col divide-y divide-outline-variant border-y border-outline-variant">{children}</div>;
}

/**
 * Decide a miss: excuse it (no penalty, streak intact), leave it missed, which keeps the penalty, or keep the miss and drop
 * the consequence it handed out. Each clears it from Needs you.
 */
export function MissActions({ o }: { o: Occurrence }) {
  const { rel, memberName } = useRel();
  const snack = useSnackbar();
  const edit = useEditOccurrence(rel.id);
  const confirm = useConfirmMiss(rel.id);
  const drop = useDropConsequence(rel.id);
  const noteAfter = useNoteAfter();
  const target = (about: string) => ({ relId: rel.id, occurrenceId: o.id, to: memberName(o.assigneeId), about: `${about} “${o.title}”` });
  const busy = edit.isPending || confirm.isPending || drop.isPending;
  return (
    <>
      <IconButton
        icon="remove_circle_outline"
        label="Excuse: no penalty"
        disabled={busy}
        onClick={() =>
          edit.mutate(
            { id: o.id, change: { status: "excused" } },
            { onSuccess: () => noteAfter("Excused", target("excusing")), onError: (e) => snack(errorMessage(e)) },
          )
        }
      />
      {o.missConsequence && (
        <IconButton
          icon="remove_done"
          label={`Drop “${o.missConsequence}”: it stays missed`}
          disabled={busy}
          onClick={() =>
            drop.mutate(o.id, {
              onSuccess: () => noteAfter(`Dropped “${o.missConsequence}”`, target(`dropping “${o.missConsequence}” for`)),
              onError: (e) => snack(errorMessage(e)),
            })
          }
        />
      )}
      <IconButton
        icon="check"
        label="Accept: it stays missed"
        variant="tonal"
        disabled={busy}
        onClick={() =>
          confirm.mutate(o.id, { onSuccess: () => noteAfter("Kept as missed", target("keeping as missed")), onError: (e) => snack(errorMessage(e)) })
        }
      />
    </>
  );
}

/** When a missed task was due, in words: "at 9:00 PM", "yesterday at 9:00 PM", or "Sat, Nov 21 at 9:00 PM". */
function missedWhen(o: Occurrence) {
  const d = localDateOf(new Date(o.dueAt));
  const t = today();
  const yesterday = localDateOf(new Date(new Date(`${t}T12:00:00`).getTime() - 86_400_000));
  const day = d === t ? "" : d === yesterday ? "yesterday " : `${fmtDate(d)} `;
  return isAllDayDue(o.dueAt) ? (d === t ? "today" : d === yesterday ? "yesterday" : fmtDate(d)) : `${day}at ${fmtTime(o.dueAt)}`;
}

/**
 * A Dominant's call on a miss, as a card in a sentence: "Kitten missed Hydration yesterday at 10 PM. That costs no phone
 * at dinner." Keep it missed (the consequence stands), excuse it (no penalty, streak intact), mark it done (it was, just
 * never ticked), or drop only the consequence.
 */
export function MissCard({ o }: { o: Occurrence }) {
  const { rel, memberName } = useRel();
  const snack = useSnackbar();
  const edit = useEditOccurrence(rel.id);
  const confirm = useConfirmMiss(rel.id);
  const drop = useDropConsequence(rel.id);
  const noteAfter = useNoteAfter();
  const who = memberName(o.assigneeId);
  const target = (about: string) => ({ relId: rel.id, occurrenceId: o.id, to: who, about: `${about} “${o.title}”` });
  const busy = edit.isPending || confirm.isPending || drop.isPending;
  // It was done after all, just never ticked. Steps and counts need saying, so those open the change dialog on Done.
  const [changing, setChanging] = useState(false);
  const markDone = () =>
    isRitual(o) || isCounted(o)
      ? setChanging(true)
      : edit.mutate(
          { id: o.id, change: { status: "completed" } },
          { onSuccess: () => noteAfter("Marked done", target("marking done")), onError: (e) => snack(errorMessage(e)) },
        );
  return (
    <article className="flex flex-col gap-3">
      <p className="text-body-large text-on-surface">
        {isWarm ? "Missed" : `${who} missed`}{" "}
        <Link to="/tasks/$taskId" params={{ taskId: o.seriesId }} className="font-medium hover:underline">
          {o.title}
        </Link>
        {isWarm ? "" : ` ${missedWhen(o)}`}.
        {o.missConsequence && !isWarm && (
          <>
            {" "}
            That costs <em>{o.missConsequence}</em>.
          </>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          busy={confirm.isPending}
          disabled={busy}
          onClick={() =>
            confirm.mutate(o.id, { onSuccess: () => noteAfter("Kept as missed", target("keeping as missed")), onError: (e) => snack(errorMessage(e)) })
          }
        >
          {isWarm ? "Keep it" : "Keep as missed"}
        </Button>
        <Button
          variant="outlined"
          disabled={busy}
          onClick={() =>
            edit.mutate(
              { id: o.id, change: { status: "excused" } },
              { onSuccess: () => noteAfter("Excused", target("excusing")), onError: (e) => snack(errorMessage(e)) },
            )
          }
        >
          Excuse
        </Button>
        {isWarm && (
          <Button variant="outlined" disabled={busy} onClick={markDone}>
            Mark done
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 empty:hidden">
        {!isWarm && (
          <button type="button" disabled={busy} className="text-label-large text-primary hover:underline disabled:opacity-50" onClick={markDone}>
            Mark done
          </button>
        )}
        {o.missConsequence && (
          <button
            type="button"
            disabled={busy}
            className="text-label-large text-primary hover:underline disabled:opacity-50"
            onClick={() =>
              drop.mutate(o.id, {
                onSuccess: () => noteAfter(`Dropped “${o.missConsequence}”`, target(`dropping “${o.missConsequence}” for`)),
                onError: (e) => snack(errorMessage(e)),
              })
            }
          >
            Drop the consequence only
          </button>
        )}
      </div>
      {changing && <EditEntry entry={o} initial="completed" onClose={() => setChanging(false)} />}
    </article>
  );
}

/** "10:30": board 012's time at a round 3 row's end, with the full time in the line under the title. */
function shortTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AaPp]\.?[Mm]\.?$/, "");
}
