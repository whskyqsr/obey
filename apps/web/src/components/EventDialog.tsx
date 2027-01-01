import { useEffect, useState, type ReactNode } from "react";
import type { CalendarEvent, Occurrence } from "../api/types";
import { useAnswerPause, useKeepTasks, useAskCurfew, useCurfew, useCurfewCheck, useDeleteEvent, useDismissClashes, useOccurrences, usePlanReschedule, useSaveEvent } from "../api/hooks";
import { errorMessage } from "../api/client";
import { addDays, fmtDate, fmtTime, fromLocalInput, localDateOf, toLocalInput, today } from "../lib/dates";
import { useRel } from "../lib/relationship";
import { afterEvent } from "./RescheduleSheet";
import { useAskWho } from "./CurfewStrip";
import { WarmClashBody, WarmPlanEditor } from "../screens/PlanEditorScreen";
import { GhostButton, Panel, TextAction } from "./kit";
import { Button, Checkbox, Icon, TextField, useSnackbar } from "./ui";

/** "Sat, Oct 18, 7:00 – 11:00 PM", or the dates for an all-day plan (its end is the next midnight, so show the day before). */
export function eventWhen(e: CalendarEvent) {
  const start = new Date(e.startsAt);
  const end = new Date(e.endsAt);
  if (e.allDay) {
    const first = localDateOf(start);
    const last = addDays(localDateOf(end), -1);
    return first === last ? `${fmtDate(first)}, all day` : `${fmtDate(first)} – ${fmtDate(last)}`;
  }
  const sameDay = localDateOf(start) === localDateOf(end);
  return sameDay
    ? `${fmtDate(localDateOf(start))}, ${fmtTime(e.startsAt)} – ${fmtTime(e.endsAt)}`
    : `${fmtDate(localDateOf(start))} ${fmtTime(e.startsAt)} – ${fmtDate(localDateOf(end))} ${fmtTime(e.endsAt)}`;
}

/** Whether an event covers part of a local date. */
export function eventOn(e: CalendarEvent, day: string) {
  return localDateOf(new Date(e.startsAt)) <= day && localDateOf(new Date(new Date(e.endsAt).getTime() - 1)) >= day;
}

export type Every = NonNullable<CalendarEvent["repeat"]>["every"];
export type Draft = {
  title: string;
  allDay: boolean;
  withPartner: boolean;
  start: string;
  end: string;
  startDay: string;
  endDay: string;
  note: string;
  repeat: { every: Every; until: string } | null;
  pause: boolean;
  /** Editing one plan of a repeating plan: just it, or it and the ones after. */
  applyTo: "one" | "following";
};

export const EVERY: Record<Every, string> = { day: "Every day", week: "Every week", "2weeks": "Every 2 weeks", month: "Every month" };
/** How far a new repeat runs before they pick an end. */
export const DEFAULT_RUN: Record<Every, number> = { day: 13, week: 49, "2weeks": 98, month: 151 };

/** "Every week until Fri, Dec 18". */
export function repeatLine(r: { every: Every; until: string }) {
  return `${EVERY[r.every]} until ${fmtDate(r.until)}`;
}

function draftFor(e: CalendarEvent | null, day: string): Draft {
  if (e) {
    return {
      title: e.title,
      allDay: e.allDay,
      withPartner: e.withPartner,
      start: toLocalInput(e.startsAt),
      end: toLocalInput(e.endsAt),
      startDay: localDateOf(new Date(e.startsAt)),
      endDay: addDays(localDateOf(new Date(e.endsAt)), -1),
      note: e.noteMd ?? "",
      repeat: e.repeat ? { every: e.repeat.every, until: e.repeat.until } : null,
      pause: e.pauseTasks,
      applyTo: "one",
    };
  }
  // Evening by default; later today if the evening has started.
  const hour = day === today() ? Math.max(18, new Date().getHours() + 1) : 18;
  const at = (h: number) => (h < 24 ? `${day}T${String(h).padStart(2, "0")}:00` : `${addDays(day, 1)}T${String(h - 24).padStart(2, "0")}:00`);
  return { title: "", allDay: false, withPartner: false, start: at(hour), end: at(hour + 2), startDay: day, endDay: day, note: "", repeat: null, pause: false, applyTo: "one" };
}

/**
 * Adds, edits or shows a plan on the shared calendar. Either partner adds plans; each changes only their own.
 * Tasks due during the plan are listed underneath with a one-tap reschedule.
 */
export function EventDialog({ event, day, open, onClose }: { event: CalendarEvent | null; day?: string; open: boolean; onClose(): void }) {
  const { rel, me, memberName, isDom } = useRel();
  const who = useAskWho();
  const [removing, setRemoving] = useState(false);
  const partnerId = rel.members.find((m) => m.userId !== me.user.id)?.userId;
  const partner = partnerId ? memberName(partnerId) : null;
  const snack = useSnackbar();
  const save = useSaveEvent(rel.id);
  const del = useDeleteEvent(rel.id);
  const [saved, setSaved] = useState<CalendarEvent | null>(event);
  const [draft, setDraft] = useState(() => draftFor(event, day ?? today()));
  const [editing, setEditing] = useState(!event);
  // What the form held when it opened, so closing it by accident can ask before dropping changes.
  const [base, setBase] = useState("");

  useEffect(() => {
    if (!open) return;
    setSaved(event);
    const d = draftFor(event, day ?? today());
    setDraft(d);
    setBase(JSON.stringify(d));
    setEditing(!event);
    setRemoving(false);
  }, [open, event, day]);

  const current = saved;
  const mine = !current || current.authorId === me.user.id;
  const curfew = useCurfewWarning(open && editing, draft, current);
  const clashes = useClashes(open && !editing ? current : null);
  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  const times = draft.allDay
    ? { startsAt: fromLocalInput(`${draft.startDay}T00:00`), endsAt: fromLocalInput(`${addDays(draft.endDay, 1)}T00:00`), startDate: draft.startDay, endDate: draft.endDay }
    : { startsAt: fromLocalInput(draft.start), endsAt: fromLocalInput(draft.end) };
  // A submissive's pause waits on a Dominant, again whenever the plan moves or takes in the partner.
  const moved = !!current && (Date.parse(current.startsAt) !== Date.parse(times.startsAt) || Date.parse(current.endsAt) !== Date.parse(times.endsAt));
  const asksPause =
    draft.pause && !isDom && (!current || !current.pauseTasks || current.pauseStatus === "declined" || moved || current.withPartner !== draft.withPartner);

  function submit() {
    const input = {
      title: draft.title,
      allDay: draft.allDay,
      withPartner: draft.withPartner,
      ...times,
      noteMd: draft.note.trim() || null,
      pauseTasks: draft.pause,
      ...(!current && draft.repeat ? { repeat: { ...draft.repeat, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } } : {}),
      ...(current?.seriesId ? { applyTo: draft.applyTo } : {}),
    };
    save.mutate(
      { id: current?.id, input },
      {
        onSuccess: async (res) => {
          if (curfew.ask) {
            try {
              await curfew.ask(res.id, input.endsAt);
              snack(`${current ? "Plan updated" : "Plan added"}. Asked ${curfew.who}.`);
            } catch (e) {
              snack(errorMessage(e));
            }
          } else if (res.pauseStatus === "asked" && asksPause) {
            snack(`${current ? "Plan updated" : "Plan added"}. Asked ${who}.`);
          }
          if (res.conflictIds.length) {
            // Stay open on the clashes, so they can be moved right away.
            setSaved(res);
            setEditing(false);
          } else {
            onClose();
            if (!curfew.ask && !(res.pauseStatus === "asked" && asksPause)) snack(current ? "Plan updated" : "Plan added");
          }
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  }

  function remove(following: boolean) {
    del.mutate(
      { id: current!.id, following },
      {
        onSuccess: () => {
          onClose();
          snack(following ? "Plans removed" : "Plan removed");
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  }

  const valid = draft.title.trim() && (draft.allDay ? draft.endDay >= draft.startDay : draft.end > draft.start);

  if (!editing && current) {
    // A plan that runs into tasks opens on them first (mockup 58).
    if (clashes.body)
      return (
        <Panel open={open} onClose={onClose} title={clashes.title}>
          {clashes.body}
          {mine && (
            <div className="flex justify-center">
              <TextAction onClick={() => (setBase(JSON.stringify(draft)), setEditing(true))}>Change the plan</TextAction>
            </div>
          )}
        </Panel>
      );
    return (
        <Panel
          open={open}
          onClose={onClose}
          title={current.title}
          footer={
            mine &&
            (removing && current.seriesId ? (
              <>
                <GhostButton busy={del.isPending} onClick={() => remove(false)}>
                  Remove this one
                </GhostButton>
                <GhostButton busy={del.isPending} onClick={() => remove(true)}>
                  Remove this and later ones
                </GhostButton>
                <TextAction onClick={() => setRemoving(false)}>Back</TextAction>
              </>
            ) : (
              <>
                <GhostButton onClick={() => (setBase(JSON.stringify(draft)), setEditing(true))}>Edit</GhostButton>
                <TextAction tone="danger" onClick={() => (current.seriesId ? setRemoving(true) : remove(false))}>
                  Remove
                </TextAction>
              </>
            ))
          }
        >
          <p className="text-row text-on-surface">
            {eventWhen(current)}
            {current.withPartner ? " · both of you" : ""}
          </p>
          {current.repeat && <p className="-mt-3 text-row-sub text-outline">{repeatLine(current.repeat)}</p>}
          {current.noteMd && <p className="text-row whitespace-pre-wrap text-on-surface-variant">{current.noteMd}</p>}
          {current.pauseTasks && <PauseLine e={current} mine={mine} who={who} author={memberName(current.authorId)} />}
          {isDom && ((!mine && current.pauseStatus === "asked") || current.pauseStatus === "approved") && <PauseAnswer e={current} onDone={setSaved} />}
          {curfew.waiting}
        </Panel>
      );
  }

  if (!open) return null;
  const Editor = WarmPlanEditor;
  return (
    <Editor
      draft={draft}
      set={set}
      title={current ? "Edit plan" : "New plan"}
      partner={partner}
      curfew={curfew}
      isNew={!current}
      repeating={!!current?.seriesId}
      ask={curfew.ask ? curfew.who : asksPause ? who : null}
      busy={save.isPending}
      valid={!!valid}
      onCancel={current ? () => (setDraft(draftFor(current, day ?? today())), setEditing(false)) : onClose}
      dirty={!!base && JSON.stringify(draft) !== base}
      onSave={submit}
    />
  );
}

/** "7:00" before "11:30 PM", "11 AM" before "1:00 PM": the first time drops its AM/PM when the second has the same. */
export function timePair(startIso: string, endIso: string) {
  const a = fmtTime(startIso);
  const b = fmtTime(endIso);
  return a.slice(-2) === b.slice(-2) ? [a.slice(0, -3), b] : [a, b];
}

/** "today", "tomorrow", "Friday" within the week, else "Fri, Dec 4". */
export function dayWord(d: string) {
  if (d === today()) return "today";
  if (d === addDays(today(), 1)) return "tomorrow";
  if (d > today() && d < addDays(today(), 7)) return fmtDate(d, { weekday: "long" });
  return fmtDate(d);
}

/** "Take pills", "Take pills and Lines", "Take pills, Lines and Plank". */
const listed = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** The titles of the tasks a Dominant kept on during a plan. */
const keptTitles = (e: CalendarEvent) => e.pausable.filter((t) => e.keptSeriesIds.includes(t.seriesId)).map((t) => t.title);

/**
 * A Dominant's answer to an ask to skip tasks during a plan (skip them, keep some on, or not now), or, once they're
 * skipped, their change to which tasks stay on.
 */
export function PauseAnswer({ e, onDone }: { e: CalendarEvent; onDone?(res: CalendarEvent): void }) {
  const { rel } = useRel();
  const answer = useAnswerPause(rel.id);
  const keepTasks = useKeepTasks(rel.id);
  const snack = useSnackbar();
  const [picking, setPicking] = useState(false);
  const [keep, setKeep] = useState<string[]>(e.keptSeriesIds);
  const asked = e.pauseStatus === "asked";
  const busy = answer.isPending || keepTasks.isPending;
  const done = (res: CalendarEvent, word: string) => (setPicking(false), onDone?.(res), snack(word));
  const fail = (err: unknown) => snack(errorMessage(err));
  const decide = (approve: boolean, kept: string[] = []) =>
    answer.mutate({ id: e.id, approve, keep: kept }, { onSuccess: (res) => done(res, !approve ? "Tasks stay on" : kept.length ? "The rest are skipped" : "Tasks skipped"), onError: fail });
  const save = () => keepTasks.mutate({ id: e.id, keep }, { onSuccess: (res) => done(res, "Saved"), onError: fail });

  if (!picking) {
    if (!asked)
      return e.pausable.length ? (
        <div>
          <Button variant="plain" className="-ml-3" onClick={() => (setKeep(e.keptSeriesIds), setPicking(true))}>
            Keep some tasks on
          </Button>
        </div>
      ) : null;
    return (
      <div className="flex flex-wrap gap-2">
        <Button busy={answer.isPending} onClick={() => decide(true)}>
          Skip them
        </Button>
        {e.pausable.length > 0 && (
          <Button variant="outlined" disabled={busy} onClick={() => (setKeep(e.keptSeriesIds), setPicking(true))}>
            Keep some on
          </Button>
        )}
        <Button variant="plain" disabled={busy} onClick={() => decide(false)}>
          Not now
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="text-label-large text-on-surface-variant">Keep on</div>
      <div className="flex flex-col">
        {e.pausable.map((t) => (
          <Checkbox
            key={t.seriesId}
            checked={keep.includes(t.seriesId)}
            onChange={(v) => setKeep((k) => (v ? [...k, t.seriesId] : k.filter((id) => id !== t.seriesId)))}
            label={t.title}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {asked ? (
          <Button busy={answer.isPending} onClick={() => decide(true, keep)}>
            {keep.length ? "Skip the rest" : "Skip them"}
          </Button>
        ) : (
          <Button busy={keepTasks.isPending} onClick={save}>
            Save
          </Button>
        )}
        <Button variant="plain" disabled={busy} onClick={() => setPicking(false)}>
          Back
        </Button>
      </div>
    </div>
  );
}

/** Whether a plan's tasks are skipped, waiting on a Dominant, or turned down. */
function PauseLine({ e, mine, who, author }: { e: CalendarEvent; mine: boolean; who: string; author: string }) {
  const kept = keptTitles(e);
  // Names what it skips while there's still something to come; kept tasks stay on.
  const skipped = e.pausable.filter((t) => !e.keptSeriesIds.includes(t.seriesId)).map((t) => t.title);
  const stays = kept.length ? ` ${listed(kept)} ${kept.length === 1 ? "stays" : "stay"} on.` : "";
  const text =
    e.pauseStatus === "approved"
      ? skipped.length
        ? `Skips ${listed(skipped)}.${stays}`
        : kept.length
          ? `Tasks during it are skipped, except ${listed(kept)}.`
          : "Tasks during it are skipped."
      : e.pauseStatus === "asked"
        ? mine
          ? `Waiting for ${who} to skip tasks during it.`
          : `${author} asks to skip tasks during it.`
        : `${mine ? who : "You"} said no to skipping tasks during it.`;
  return <div className="text-body-medium text-on-surface-variant">{text}</div>;
}

/**
 * A plan of mine that runs past one of my curfew nights: end it at curfew, or ask for that night's curfew to move to the
 * plan's end (sent once the plan is saved). Once a night is asked about, the plan shows it's waiting.
 */
export function useCurfewWarning(active: boolean, draft: Draft, current: CalendarEvent | null) {
  const { rel, me, features } = useRel();
  const who = useAskWho();
  const curfewQ = useCurfew(rel.id, features.location);
  const settings = curfewQ.data?.settings;
  const onCurfew = !!settings?.enabled && settings.assigneeId === me.user.id;
  const startsAt = draft.allDay || !draft.start ? null : fromLocalInput(draft.start);
  const endsAt = draft.allDay || !draft.end ? null : fromLocalInput(draft.end);
  const check = useCurfewCheck(rel.id, startsAt, endsAt, active && onCurfew);
  const askCurfew = useAskCurfew(rel.id);
  const [reason, setReason] = useState("");
  // Remembered so "Ends at curfew" still shows once the plan no longer runs past it.
  const [endedAt, setEndedAt] = useState<string | null>(null);
  useEffect(() => {
    if (!active) {
      setReason("");
      setEndedAt(null);
    }
  }, [active]);
  const pending = (curfewQ.data?.requests ?? []).find((r) => r.eventId && r.eventId === current?.id);
  const night = check.data?.night ?? null;
  const canAsk = !!night && !!endsAt && Date.parse(endsAt) < Date.parse(night.endsAt) && !pending;
  // Running past curfew asks by default (mockup 14); "End at" pulls the plan back to curfew instead.
  const asking = onCurfew && !draft.allDay && canAsk;

  const waiting = pending && (
    <div className="border-l-2 border-outline-variant pl-3">
      <div className="text-body-large text-on-surface">Waiting on {who}</div>
      <div className="text-body-medium text-on-surface-variant">
        You asked to move {fmtDate(localDateOf(new Date(Date.parse(pending.fromDueAt) - 12 * 3_600_000)), { weekday: "long" })}'s curfew from {fmtTime(pending.fromDueAt)} to{" "}
        {fmtTime(pending.untilAt)}
      </div>
    </div>
  );

  let notice: ReactNode = null;
  if (onCurfew && !draft.allDay) {
    if (pending) notice = waiting;
    else if (!night) {
      if (endedAt && draft.end === toLocalInput(endedAt)) notice = <p className="text-body-medium text-on-surface-variant">Ends at curfew, {fmtTime(endedAt)}.</p>;
    } else {
      const past = Math.round((Date.parse(endsAt!) - Date.parse(night.dueAt)) / 60_000);
      const howLong = past < 60 ? `${past} minutes` : past % 60 ? `${(past / 60).toFixed(1)} hours` : past === 60 ? "an hour" : `${past / 60} hours`;
      notice = (
        <>
          <div className="flex items-start gap-4 rounded-md border border-primary bg-surface-container-lowest px-5 py-4">
            <Icon name="home" className="mt-0.5 shrink-0 text-primary" />
            <p className="text-body-large text-on-surface">
              This runs {howLong} past your {fmtTime(night.dueAt).replace(":00", "")} curfew.{" "}
              {canAsk
                ? `${who} will be asked, and can approve it or pick another end time.`
                : `It runs past the stay-in time (${fmtTime(night.endsAt)}), so end it earlier.`}
            </p>
          </div>
          {asking && <TextField label={`Why, for ${who} (optional)`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={280} />}
        </>
      );
    }
  }

  const endAt = night && onCurfew && !draft.allDay && !pending ? (set: (p: Partial<Draft>) => void) => (setEndedAt(night.dueAt), set({ end: toLocalInput(night.dueAt) })) : null;
  const ask = asking ? (eventId: string, until: string) => askCurfew.mutateAsync({ occurrenceId: night!.occurrenceId, until, reason: reason.trim() || null, eventId }) : null;
  return { notice, endAt, endLabel: night ? fmtTime(night.dueAt).replace(" PM", "").replace(" AM", "") : "", ask, who, waiting: !active && waiting };
}

type ClashChoice = "keep" | "move" | "cancel";

/**
 * The tasks a plan runs into, each sorted out its own way: kept as it is (the clash is dismissed for both), moved to
 * after the plan, or called off. A Dominant's choices apply at once; a sub's moves and call-offs go out as one request
 * (moves may apply straight away, depending on the dynamic's rules).
 */
function useClashes(event: CalendarEvent | null): { title: string; body: ReactNode; apply: ReactNode } {
  const { rel, me, isDom, memberName } = useRel();
  const snack = useSnackbar();
  const from = event ? localDateOf(new Date(event.startsAt)) : today();
  const to = event ? localDateOf(new Date(event.endsAt)) : today();
  const occ = useOccurrences(rel.id, from, to);
  const plan = usePlanReschedule(rel.id);
  const dismiss = useDismissClashes(rel.id);
  const [choices, setChoices] = useState<Record<string, ClashChoice>>({});
  const [times, setTimes] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const none = { title: "", body: null, apply: null };
  if (!event?.conflictIds.length) return none;
  const items = (occ.data ?? []).filter((o) => event.conflictIds.includes(o.id) && o.status === "pending");
  if (!items.length && !occ.isLoading) return none;
  const subBlocked = !isDom && rel.reschedulePolicy === "dominant_only";
  const involved = event.withPartner || event.authorId === me.user.id;
  const canMove = (o: Occurrence) => !subBlocked && (isDom || o.assigneeId === me.user.id);
  // Skipping always goes to a Dominant when a sub asks, so it doesn't depend on the dynamic's moving rule.
  const canSkip = (o: Occurrence) => isDom || o.assigneeId === me.user.id;
  const canAct = (o: Occurrence) => involved || canMove(o) || canSkip(o);
  const choiceOf = (o: Occurrence): ClashChoice | undefined => choices[o.id];
  const timeOf = (o: Occurrence) => times[o.id] ?? toLocalInput(afterEvent(o.dueAt, event));
  const picked = items.filter((o) => canAct(o) && choiceOf(o));
  const kept = picked.filter((o) => choiceOf(o) === "keep");
  const changed = picked.filter((o) => choiceOf(o) !== "keep");
  const asks = !isDom && changed.some((o) => choiceOf(o) === "cancel" || rel.reschedulePolicy !== "allowance");

  async function submit() {
    if (!event || busy) return;
    try {
      if (kept.length) await dismiss.mutateAsync({ id: event.id, occurrenceIds: kept.map((o) => o.id) });
      if (!changed.length) {
        setChoices({});
        return snack(kept.length === 1 ? "Kept as it is" : `Kept ${kept.length} tasks as they are`);
      }
      const r = await plan.mutateAsync({
        items: changed.map((o) => (choiceOf(o) === "cancel" ? { occurrenceId: o.id, action: "cancel" } : { occurrenceId: o.id, action: "move", dueAt: fromLocalInput(timeOf(o)) })),
        ...(reason.trim() && { reason: reason.trim() }),
      });
      setChoices({});
      setReason("");
      const moved = changed.filter((o) => choiceOf(o) === "move").length;
      snack(r.applied ? sortedOutLine(moved, changed.length - moved, kept.length) : r.requests.some((x) => x.status === "applied") ? "Moved what you could. The rest is waiting for approval." : "Sent for approval");
    } catch (e) {
      snack(errorMessage(e));
    }
  }

  const n = items.length;
  const dom = rel.members.find((m) => m.role === "dominant" && m.userId !== me.user.id);
  const asksAboutMoves = !isDom && rel.reschedulePolicy !== "allowance" && !subBlocked;

  const busy = plan.isPending || dismiss.isPending;
  const footnote =
    (asksAboutMoves && dom && <p className="text-meta text-outline">{dom.displayName} is asked about any move, unless your dynamic lets you.</p>) ||
    (subBlocked && <p className="text-meta text-outline">Only {dom?.displayName ?? "your Dominant"} can move tasks in this dynamic.</p>);
  return {
    title: `${event.title} runs into ${n === 1 ? "a task" : `${n} tasks`}`,
    body: (
      <WarmClashBody
        items={items}
        isDom={isDom}
        canAct={canAct}
        canMove={canMove}
        canSkip={canSkip}
        choices={choices}
        setChoices={setChoices}
        timeOf={timeOf}
        setTime={(o, t) => setTimes((x) => ({ ...x, [o.id]: t }))}
        whoOf={(o) => (o.assigneeId === me.user.id ? null : memberName(o.assigneeId))}
        after={event.allDay ? "Moved tasks go to the day after the plan, same time." : `Moved tasks go to half an hour after it ends, ${fmtTime(new Date(new Date(event.endsAt).getTime() + 30 * 60_000).toISOString())}.`}
        asks={asks}
        reason={reason}
        setReason={setReason}
        busy={busy}
        onSave={() => void submit()}
        footnote={footnote || undefined}
      />
    ),
    apply: null,
  };
}

/** "Moved 1 task, skipped 2 and kept 2": what a Save just did. Android's sortedOutLine matches. */
export function sortedOutLine(moved: number, skipped: number, kept: number): string {
  const n = (k: number) => (k === 1 ? "1 task" : `${k} tasks`);
  const parts: string[] = [];
  if (moved) parts.push(`moved ${n(moved)}`);
  if (skipped) parts.push(parts.length ? `skipped ${skipped}` : `skipped ${n(skipped)}`);
  if (kept) parts.push(parts.length ? `kept ${kept}` : `kept ${n(kept)}`);
  if (!parts.length) return "Saved";
  const line = parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  return line.charAt(0).toUpperCase() + line.slice(1);
}
