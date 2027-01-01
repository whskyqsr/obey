import { useState, type ReactNode } from "react";
import { Chips, Field, GhostButton, Panel, PrimaryButton, SwitchRow, SwitchRows, TextBox, TextInput, ToggleChip } from "../components/kit";
import { DEFAULT_RUN, EVERY, dayWord, timePair, type Draft, type Every, type useCurfewWarning } from "../components/EventDialog";
import { addDays, fmtDate, fromLocalInput } from "../lib/dates";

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
}: {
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
