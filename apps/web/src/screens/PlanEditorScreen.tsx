import { useState, type ReactNode } from "react";
import type { Occurrence } from "../api/types";
import { Chips, Field, GhostButton, Panel, PrimaryButton, Rows, SwitchRow, SwitchRows, TextBox, TextInput, ToggleChip } from "../components/kit";
import { DEFAULT_RUN, EVERY, dayWord, timePair, type Draft, type Every, type useCurfewWarning } from "../components/EventDialog";
import { addDays, fmtDate, fmtTime, fromLocalInput, localDateOf } from "../lib/dates";

type Slot = "day" | "time" | "repeat";

/**
 * Board 049: a new or changed plan in a slide-up panel. The name, then chips for who, the day, the time and whether it
 * repeats; a chip opens its picker underneath. Curfew and "this one or later ones" follow, then a note.
 */
export function WarmPlanEditor({
  draft,
  set,
  title,
  partner,
  curfew,
  isNew,
  repeating,
  ask,
  busy,
  valid,
  onCancel,
  onSave,
  dirty,
}: {
  dirty?: boolean;
  draft: Draft;
  set(p: Partial<Draft>): void;
  title: string;
  partner: string | null;
  curfew: ReturnType<typeof useCurfewWarning>;
  isNew: boolean;
  repeating: boolean;
  ask: string | null;
  busy: boolean;
  valid: boolean;
  onCancel(): void;
  onSave(): void;
}) {
  const [slot, setSlot] = useState<Slot | null>(null);
  const toggle = (s: Slot) => setSlot((o) => (o === s ? null : s));
  const day = draft.start.slice(0, 10);
  const startTime = draft.start.slice(11, 16);
  const endTime = draft.end.slice(11, 16);
  // The end is always the first time after the start: 1:00 AM after 7:00 PM is the next day.
  const setTimes = (start: string, end: string, d = day) => set({ start: `${d}T${start}`, end: `${end > start ? d : addDays(d, 1)}T${end}` });
  const [a, b] = timePair(fromLocalInput(draft.start), fromLocalInput(draft.end));
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
  const dayChip = draft.allDay
    ? draft.startDay === draft.endDay
      ? cap(dayWord(draft.startDay))
      : `${fmtDate(draft.startDay)} – ${fmtDate(draft.endDay)}`
    : cap(dayWord(day));
  const first = draft.allDay ? draft.startDay : day;

  const pickers: Record<Slot, () => ReactNode> = {
    day: () =>
      draft.allDay ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="From">
            <TextInput
              type="date"
              value={draft.startDay}
              onChange={(e) => e.target.value && set({ startDay: e.target.value, endDay: e.target.value > draft.endDay ? e.target.value : draft.endDay })}
            />
          </Field>
          <Field label="Until">
            <TextInput type="date" value={draft.endDay} min={draft.startDay} onChange={(e) => e.target.value && set({ endDay: e.target.value })} />
          </Field>
        </div>
      ) : (
        <Field label="Day">
          <TextInput type="date" value={day} onChange={(e) => e.target.value && setTimes(startTime, endTime, e.target.value)} />
        </Field>
      ),
    time: () => (
      <div className="flex flex-col gap-3">
        <SwitchRows>
          <SwitchRow
            label="All day"
            checked={draft.allDay}
            onChange={(on) => set(on ? { allDay: true, startDay: day, endDay: draft.endDay < day ? day : draft.endDay } : { allDay: false })}
          />
        </SwitchRows>
        {!draft.allDay && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts">
              <TextInput
                type="time"
                value={startTime}
                onChange={(e) => {
                  const t = e.target.value;
                  if (!t) return;
                  // Keep the length when the start moves, like any calendar.
                  const length = new Date(draft.end).getTime() - new Date(draft.start).getTime();
                  const end = new Date(new Date(`${day}T${t}`).getTime() + Math.max(length, 3_600_000));
                  const pad = (n: number) => String(n).padStart(2, "0");
                  set({ start: `${day}T${t}`, end: `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}` });
                }}
              />
            </Field>
            <Field label="Ends">
              <TextInput type="time" value={endTime} onChange={(e) => e.target.value && setTimes(startTime, e.target.value)} />
            </Field>
          </div>
        )}
      </div>
    ),
    repeat: () => (
      <div className="flex flex-col gap-3">
        <Chips
          label="Repeats"
          value={(draft.repeat?.every ?? "once") as Every | "once"}
          options={[{ value: "once", label: "Once" }, ...(Object.keys(EVERY) as Every[]).map((k) => ({ value: k, label: EVERY[k].replace("Every ", "") }))]}
          onChange={(v) =>
            set({
              repeat:
                v === "once"
                  ? null
                  : { every: v as Every, until: draft.repeat && draft.repeat.until >= first ? draft.repeat.until : addDays(first, DEFAULT_RUN[v as Every]) },
            })
          }
        />
        {draft.repeat && (
          <Field label="Until">
            <TextInput type="date" value={draft.repeat.until} min={first} onChange={(e) => e.target.value && set({ repeat: { ...draft.repeat!, until: e.target.value } })} />
          </Field>
        )}
      </div>
    ),
  };

  return (
    <Panel
      open
      onClose={onCancel}
      dirty={dirty}
      title={title}
      footer={
        <>
          {curfew.endAt && <GhostButton onClick={() => curfew.endAt!(set)}>End at {curfew.endLabel}</GhostButton>}
          <PrimaryButton onClick={onSave} busy={busy} disabled={!valid}>
            {ask ? `${isNew ? "Add" : "Save"} and ask ${ask}` : isNew ? "Add" : "Save"}
          </PrimaryButton>
        </>
      }
    >
      <TextInput aria-label="What's the plan?" placeholder="What's the plan?" value={draft.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} />
      <div className="flex flex-wrap gap-2">
        {partner && (
          <ToggleChip icon={draft.withPartner ? "group" : "person"} onClick={() => set({ withPartner: !draft.withPartner })}>
            {draft.withPartner ? "Us" : "Me"}
          </ToggleChip>
        )}
        <ToggleChip icon="calendar_today" on={slot === "day"} onClick={() => toggle("day")}>
          {dayChip}
        </ToggleChip>
        <ToggleChip icon="schedule" on={slot === "time"} onClick={() => toggle("time")}>
          {draft.allDay ? "All day" : `${a} – ${b}${draft.end.slice(0, 10) > day ? " (next day)" : ""}`}
        </ToggleChip>
        {isNew && (
          <ToggleChip icon="repeat" on={slot === "repeat"} onClick={() => toggle("repeat")}>
            {draft.repeat ? EVERY[draft.repeat.every] : "Once"}
          </ToggleChip>
        )}
        {/* Plans made before per-task choices (Dec 21) may still skip everything; that can be switched off here. */}
        {draft.pause && (
          <ToggleChip icon="pause" on onClick={() => set({ pause: false })}>
            Skip tasks during it
          </ToggleChip>
        )}
      </div>
      {slot && pickers[slot]()}
      {curfew.notice}
      {repeating && (
        <Field label="Change">
          <Chips
            label="Change"
            value={draft.applyTo}
            options={[
              { value: "one", label: "This one" },
              { value: "following", label: "This and later ones" },
            ]}
            onChange={(v) => set({ applyTo: v })}
          />
        </Field>
      )}
      <Field label="Note">
        <TextBox rows={2} maxLength={2000} value={draft.note} onChange={(e) => set({ note: e.target.value })} />
      </Field>
    </Panel>
  );
}

type ClashChoice = "keep" | "move" | "cancel";
type Mode = ClashChoice | "each";

/**
 * Board 050: the tasks a plan runs into. One choice for all of them (move, skip, keep) or one for each, then Save.
 * The choices feed the same request as before: keeps dismiss the clash, moves go to after the plan, skips may ask.
 */
export function WarmClashBody({
  items,
  isDom,
  canAct,
  canMove,
  canSkip,
  choices,
  setChoices,
  timeOf,
  setTime,
  whoOf,
  after,
  asks,
  reason,
  setReason,
  busy,
  onSave,
  footnote,
}: {
  items: Occurrence[];
  isDom: boolean;
  canAct(o: Occurrence): boolean;
  canMove(o: Occurrence): boolean;
  canSkip(o: Occurrence): boolean;
  choices: Record<string, ClashChoice>;
  setChoices(c: Record<string, ClashChoice>): void;
  timeOf(o: Occurrence): string;
  setTime(o: Occurrence, t: string): void;
  whoOf(o: Occurrence): string | null;
  /** Where moved tasks go, in a sentence. */
  after: string;
  asks: boolean;
  reason: string;
  setReason(r: string): void;
  busy: boolean;
  onSave(): void;
  footnote?: ReactNode;
}) {
  const actionable = items.filter(canAct);
  const [mode, setMode] = useState<Mode>("each");
  const fits = (o: Occurrence, c: ClashChoice): ClashChoice => (c === "move" && !canMove(o)) || (c === "cancel" && !canSkip(o)) ? "keep" : c;
  const pickAll = (m: Mode) => {
    setMode(m);
    if (m !== "each") setChoices(Object.fromEntries(actionable.map((o) => [o.id, fits(o, m)])));
  };
  const picked = actionable.filter((o) => choices[o.id]).length;
  // Short words fit beside the name; a sub's skip still goes to the Dominant, which Save says.
  const skip = "Skip";
  const modes: { value: Mode; label: string }[] = [
    ...(actionable.some(canMove) ? [{ value: "move" as const, label: "Move all" }] : []),
    ...(actionable.some(canSkip) ? [{ value: "cancel" as const, label: "Skip all" }] : []),
    { value: "each", label: "Choose for each" },
    { value: "keep", label: "Keep all" },
  ];
  return (
    <>
      {actionable.length > 1 && <Chips label="For all of them" value={mode} options={modes} onChange={pickAll} />}
      <Rows>
        {items.map((o) => {
          const c = choices[o.id];
          const options = [
            { value: "keep" as const, label: "Keep" },
            ...(canMove(o) ? [{ value: "move" as const, label: "Move" }] : []),
            ...(canSkip(o) ? [{ value: "cancel" as const, label: skip }] : []),
          ];
          const who = whoOf(o);
          return (
            <div key={o.id} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="min-w-32 flex-1">
                  <span className="block truncate text-row text-on-surface">{o.title}</span>
                  <span className="block text-row-sub text-outline">
                    {fmtDate(localDateOf(new Date(o.dueAt)), { weekday: "short" })} {fmtTime(o.dueAt)}
                    {who && ` · ${who}`}
                  </span>
                </span>
                {canAct(o) && (
                  <Chips
                    label={`${o.title}: keep, move or skip`}
                    value={(c ?? "") as ClashChoice}
                    options={options}
                    onChange={(v) => (setMode("each"), setChoices({ ...choices, [o.id]: v }))}
                  />
                )}
              </div>
              {c === "move" && mode === "each" && (
                <Field label="Move to">
                  <TextInput type="datetime-local" value={timeOf(o)} onChange={(e) => e.target.value && setTime(o, e.target.value)} />
                </Field>
              )}
            </div>
          );
        })}
      </Rows>
      {actionable.some(canMove) && <p className="text-meta text-outline">{after}</p>}
      {asks && picked > 0 && (
        <Field label="Why (optional)">
          <TextInput value={reason} maxLength={280} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
      {footnote}
      <PrimaryButton disabled={!picked} busy={busy} onClick={onSave}>
        {asks ? "Save and ask" : "Save"}
      </PrimaryButton>
    </>
  );
}
