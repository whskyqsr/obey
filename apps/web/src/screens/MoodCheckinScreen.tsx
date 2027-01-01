/**
 * Mood and energy check-ins, round 3 (Jake approved the boards in mockups/redesign-2026-12c/mood-energy/): the setting
 * (a Dominant can turn it on for their submissive), the card on Today while one is waiting, the partner's answer on
 * their Today, a low mood in Needs you, and the "Mood and energy" chart. Not a task: nothing is missed or counted.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { MOOD_CHANGE_MINUTES, type MoodAlerts } from "@obey/contracts";
import type { MoodCheckin, MoodCheckinSetting } from "../api/types";
import { useAnswerMood, useChangeMood, useMoodAlerts, useMoodCheckinSeen, useMoodCheckins, useMoodReply, useSetMoodCheckin } from "../api/hooks";
import { errorMessage } from "../api/client";
import { Avatar } from "../components/Avatar";
import { Icon, PageHeader, cx, useSnackbar } from "../components/ui";
import {
  Chips,
  Field,
  GhostButton,
  Group,
  ListRow,
  Panel,
  PrimaryButton,
  RowValue,
  Rows,
  Status,
  SwitchRow,
  SwitchRows,
  TextAction,
  TextBox,
  TextInput,
  Tile,
  ToggleChip,
} from "../components/kit";
import { fmtClock, fmtDate, localDateOf, today } from "../lib/dates";
import { useRel } from "../lib/relationship";

export { ENERGIES, MOODS, moodWords } from "@obey/contracts";
import { ENERGIES, MOODS, moodWords } from "@obey/contracts";
const FACE = ["sentiment_extremely_dissatisfied", "sentiment_dissatisfied", "sentiment_neutral", "sentiment_satisfied", "sentiment_very_satisfied"];
const BATTERY = ["battery_0_bar", "battery_2_bar", "battery_4_bar", "battery_5_bar", "battery_full"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Morning check-in" for a time, or "Check-in". */
export const checkinName = (slot: string | null) => (slot ? `${slot < "12:00" ? "Morning" : slot < "17:00" ? "Afternoon" : "Evening"} check-in` : "Check-in");

/** "This morning, 9:02 AM" / "Yesterday, 9:14 PM" / "Mon, 9:14 PM". */
function when(iso: string) {
  const d = localDateOf(new Date(iso));
  const t = fmtClock(new Date(iso).toTimeString().slice(0, 5));
  if (d === today()) return `Today, ${t}`;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (d === localDateOf(y)) return `Yesterday, ${t}`;
  return `${fmtDate(d, { weekday: "short" })}, ${t}`;
}

// ---------- The five faces and batteries

export function Scale({ kind, value, onPick, size = 48 }: { kind: "mood" | "energy"; value: number | null; onPick(v: number): void; size?: number }) {
  const labels = kind === "mood" ? MOODS : ENERGIES;
  const icons = kind === "mood" ? FACE : BATTERY;
  return (
    <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label={kind === "mood" ? "Mood" : "Energy"}>
      {labels.map((l, i) => {
        const on = value === i + 1;
        return (
          <button key={l} type="button" role="radio" aria-checked={on} onClick={() => onPick(i + 1)} className="flex flex-col items-center gap-1.5">
            <span
              className={cx(
                "state-layer flex items-center justify-center rounded-full border",
                on ? "border-primary bg-primary text-on-primary" : "border-outline-variant bg-surface-container-lowest text-primary",
              )}
              style={{ width: size, height: size }}
            >
              <Icon name={icons[i]!} size={Math.round(size * 0.56)} filled={kind === "energy"} />
            </span>
            <span className={cx("text-row-sub", on ? "text-on-surface" : "text-outline")}>{l}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Board D: the faces, the batteries if asked, a word for the partner, Send. */
/** The faces, the batteries if asked, and after the first tap a word for the partner and Send, all in the card. */
function AnswerForm({
  askEnergy,
  start,
  action,
  busy,
  onSend,
  onCancel,
}: {
  askEnergy: boolean;
  start?: { mood: number; energy: number | null; note: string | null };
  action: string;
  busy: boolean;
  onSend(v: { mood: number; energy: number | null; note: string | null }): void;
  onCancel?(): void;
}) {
  const { rel, me } = useRel();
  const [mood, setMood] = useState<number | null>(start?.mood ?? null);
  const [en, setEn] = useState<number | null>(start?.energy ?? null);
  const [note, setNote] = useState(start?.note ?? "");
  const partner = rel.members.find((m) => m.userId !== me.user.id)?.displayName;
  const touched = mood != null || en != null;
  return (
    <>
      <Field label="Mood">
        <Scale kind="mood" value={mood} onPick={setMood} size={44} />
      </Field>
      {askEnergy && (
        <Field label="Energy">
          <Scale kind="energy" value={en} onPick={setEn} size={44} />
        </Field>
      )}
      {touched ? (
        <div className="flex flex-col gap-3">
          <TextInput value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={partner ? `A word for ${partner} (optional)` : "A word (optional)"} />
          <PrimaryButton
            busy={busy}
            disabled={!mood || (askEnergy && !en)}
            onClick={() => onSend({ mood: mood!, energy: askEnergy ? en : null, note: note.trim() || null })}
          >
            {action}
          </PrimaryButton>
          {onCancel && (
            <div className="flex justify-center">
              <TextAction onClick={onCancel}>Cancel</TextAction>
            </div>
          )}
        </div>
      ) : (
        partner && <p className="text-row-sub text-outline">{partner} sees your answers.</p>
      )}
    </>
  );
}

/**
 * One answer as a single line: face and battery, "Good, but tired", who and when, and the note. My own (for an hour
 * after I send it) and the partner's latest on Today look the same; an answer from before today is quieter.
 */
function MoodLine({
  answer,
  who,
  quiet,
  hideNote,
  divided,
  onClick,
  trailing,
}: {
  answer: MoodCheckin;
  who: string;
  quiet?: boolean;
  hideNote?: boolean;
  divided?: boolean;
  onClick(): void;
  trailing?: ReactNode;
}) {
  // Icons with their words under them (Jake, Jan 1 2027): a glance, and the word settles one-bar battery differences.
  const badge = (icon: string, label: string, filled?: boolean) => (
    <span className="flex w-12 flex-col items-center gap-0.5">
      <Icon name={icon} size={28} filled={filled} className={quiet ? "text-outline" : "text-primary"} />
      <span className="text-row-sub text-outline">{label}</span>
    </span>
  );
  return (
    <button type="button" onClick={onClick} aria-label={`${who}: ${moodWords(answer.mood, answer.energy)}`} className={cx("state-layer flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left", divided && "border-t border-outline-variant")}>
      <span className="flex shrink-0 items-center gap-1">
        {badge(FACE[answer.mood - 1]!, MOODS[answer.mood - 1]!)}
        {answer.energy != null && badge(BATTERY[answer.energy - 1]!, ENERGIES[answer.energy - 1]!, true)}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx("block truncate text-row", quiet ? "text-on-surface-variant" : "text-on-surface")}>{who}</span>
        <span className="block text-row-sub text-outline">{[when(answer.createdAt), !hideNote && answer.note && `“${answer.note}”`].filter(Boolean).join(" · ")}</span>
      </span>
      {trailing ?? <Icon name="chevron_right" size={20} className="shrink-0 text-outline" />}
    </button>
  );
}

/** Re-renders once at `at` (ms), so a line that lasts an hour goes when the hour is up. */
function useUntil(at: number | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (at == null) return;
    const left = at - Date.now();
    if (left <= 0) return;
    const t = setTimeout(() => tick((n) => n + 1), Math.min(left + 500, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [at]);
}

/**
 * Board C, answered in place (Jake, Jan 1 2027: the panel over the card was jarring): tap a face and a battery, then a
 * word and Send open in the card. Once sent it becomes one line for an hour, which a tap turns back into the card to
 * change it. Draws nothing when nothing is due and nothing was just sent.
 */
export function MoodAskCard() {
  const { rel, me } = useRel();
  const q = useMoodCheckins(rel.id, 2);
  const answer = useAnswerMood(rel.id);
  const change = useChangeMood(rel.id);
  const snack = useSnackbar();
  const [editing, setEditing] = useState(false);
  const due = q.data?.due;
  const mine = q.data?.settings.find((s) => s.userId === me.user.id);
  const last = q.data?.recent.find((a) => a.userId === me.user.id);
  const until = last ? new Date(last.createdAt).getTime() + MOOD_CHANGE_MINUTES * 60_000 : null;
  useUntil(until);
  if (rel.endedAt) return null;
  const recent = last && until! > Date.now() ? last : null;
  const askEnergy = mine?.energy ?? recent?.energy != null;
  let body: ReactNode = null;
  if (recent && editing) {
    body = (
      <Tile className="flex flex-col gap-4 p-4">
        <div>
          <div className="text-group text-primary uppercase">Your answer</div>
          <h2 className="mt-1 font-serif text-panel-title text-on-surface">How are you feeling?</h2>
        </div>
        <AnswerForm
          askEnergy={askEnergy}
          start={recent}
          action="Save"
          busy={change.isPending}
          onCancel={() => setEditing(false)}
          onSend={(v) => change.mutate({ id: recent.id, ...v }, { onSuccess: () => setEditing(false), onError: (e) => snack(errorMessage(e)) })}
        />
      </Tile>
    );
  } else if (due && mine) {
    body = (
      <Tile className="flex flex-col gap-4 p-4">
        <div>
          <div className="text-group text-primary uppercase">{checkinName(due)}</div>
          <h2 className="mt-1 font-serif text-panel-title text-on-surface">How are you feeling?</h2>
        </div>
        <AnswerForm
          key={due}
          askEnergy={mine.energy}
          action="Send"
          busy={answer.isPending}
          onSend={(v) => answer.mutate({ ...v, slot: due }, { onError: (e) => snack(errorMessage(e)) })}
        />
      </Tile>
    );
  } else if (recent) {
    body = (
      <Tile>
        <MoodLine answer={recent} who="You" onClick={() => setEditing(true)} trailing={<span className="shrink-0 text-row-sub text-primary">Change</span>} />
      </Tile>
    );
  }
  return body && <div className="mx-4 mb-6 md:mx-6">{body}</div>;
}

/**
 * The partner's latest mood and energy, near the top of Today whatever the day (Jake, Jan 1 2027: "a quick little
 * insight to how she's feeling"). One line each, quieter when it's from before today; a line saying there's none yet
 * while check-ins are on. A low one that's waiting in my Needs you leaves its note to that card. Tapping opens the chart.
 */
export function PartnerMoodCard() {
  const { rel, me, isDom, memberName } = useRel();
  const navigate = useNavigate();
  const q = useMoodCheckins(rel.id, 30);
  if (!q.data || rel.endedAt) return null;
  const people = rel.members.filter(
    (m) => m.userId !== me.user.id && (q.data.settings.some((s) => s.userId === m.userId) || q.data.recent.some((a) => a.userId === m.userId)),
  );
  if (!people.length) return null;
  const open = () => void navigate({ to: "/mood" });
  return (
    <div className="mx-4 mb-6 md:mx-6">
      <Tile>
        {people.map((m, i) => {
          const latest = q.data.recent.find((a) => a.userId === m.userId);
          if (!latest)
            return (
              <button key={m.userId} type="button" onClick={open} className={cx("state-layer flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left", i > 0 && "border-t border-outline-variant")}>
                <Icon name="sentiment_neutral" size={22} className="shrink-0 text-outline" />
                <span className="min-w-0 flex-1 truncate text-row text-on-surface-variant">No check-ins from {m.displayName} yet</span>
              </button>
            );
          const inNeedsYou = isDom && latest.mood <= 2 && !latest.seen;
          return (
            <MoodLine
              key={m.userId}
              divided={i > 0}
              answer={latest}
              who={memberName(m.userId)}
              quiet={localDateOf(new Date(latest.createdAt)) !== today()}
              hideNote={inNeedsYou}
              onClick={open}
            />
          );
        })}
      </Tile>
    </div>
  );
}

/** Board E, Needs you: a partner's low mood (1 or 2) until it's replied to or marked seen. Low energy alone isn't here. */
export function MoodNeedsYou() {
  const { rel, me, memberName } = useRel();
  const q = useMoodCheckins(rel.id, 7);
  const seen = useMoodCheckinSeen(rel.id);
  const snack = useSnackbar();
  const [replying, setReplying] = useState<MoodCheckin | null>(null);
  const low = (q.data?.recent ?? []).filter((a) => a.userId !== me.user.id && a.mood <= 2 && !a.seen);
  if (!low.length) return null;
  return (
    <>
      {low.map((a) => (
        <Tile key={a.id} className="mx-4 mb-3 flex flex-col gap-3 p-4 md:mx-6">
          <div className="flex items-start gap-3">
            <Avatar userId={a.userId} name={memberName(a.userId)} version={rel.members.find((m) => m.userId === a.userId)?.avatarVersion ?? null} size={28} />
            <div className="min-w-0 flex-1">
              <div className="text-row text-on-surface">Felt {moodWords(a.mood, a.energy).toLowerCase()}.</div>
              <div className="text-row-sub text-outline">{[checkinName(a.slot), when(a.createdAt), a.note && `“${a.note}”`].filter(Boolean).join(" · ")}</div>
            </div>
          </div>
          <div className="flex gap-2">
            <GhostButton onClick={() => setReplying(a)}>Reply</GhostButton>
            <GhostButton busy={seen.isPending && seen.variables === a.id} onClick={() => seen.mutate(a.id, { onError: (e) => snack(errorMessage(e)) })}>
              Seen
            </GhostButton>
          </div>
        </Tile>
      ))}
      {replying && <ReplyPanel checkin={replying} onClose={() => setReplying(null)} />}
    </>
  );
}

function ReplyPanel({ checkin, onClose }: { checkin: MoodCheckin; onClose(): void }) {
  const { rel, memberName } = useRel();
  const reply = useMoodReply(rel.id);
  const snack = useSnackbar();
  const [text, setText] = useState("");
  return (
    <Panel
      open
      onClose={onClose}
      title={`Reply to ${memberName(checkin.userId)}`}
      footer={
        <PrimaryButton busy={reply.isPending} disabled={!text.trim()} onClick={() => reply.mutate({ id: checkin.id, text: text.trim() }, { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) })}>
          Send
        </PrimaryButton>
      }
    >
      <TextBox value={text} maxLength={300} rows={3} onChange={(e) => setText(e.target.value)} />
    </Panel>
  );
}

// ---------- Setting (board A)

/** Mood check-ins: for each person, on or off, times, days and energy. A Dominant sets their submissive's. */
export function MoodSettingsScreen() {
  const { rel, me, isDom, memberName } = useRel();
  const q = useMoodCheckins(rel.id, 1);
  const people = [...rel.members.filter((m) => m.userId !== me.user.id && m.role === "submissive"), ...rel.members.filter((m) => m.userId === me.user.id)];
  const others = rel.members.filter((m) => m.userId !== me.user.id && m.role !== "submissive");
  const partners = rel.members.filter((m) => m.userId !== me.user.id);
  return (
    <div className="pb-6">
      <PageHeader title="Mood check-ins" />
      {people.map((m) => {
        const mine = m.userId === me.user.id;
        const s = q.data?.settings.find((x) => x.userId === m.userId);
        const locked = mine ? !!s?.setBy && s.setBy !== me.user.id : !isDom;
        return (
          <PersonSetting
            key={m.userId}
            userId={m.userId}
            title={
              <span className="flex items-center gap-2">
                <Avatar userId={m.userId} name={m.displayName} version={m.avatarVersion ?? null} size={20} />
                {mine ? "You" : m.displayName}
              </span>
            }
            label={mine ? (people.length > 1 ? "Ask me too" : "Ask me") : `Ask ${m.displayName} how they're feeling`}
            setting={s}
            locked={locked ? (s?.setBy ? `Only ${memberName(s.setBy)} can change it` : "Only a Dominant can change it") : null}
          />
        );
      })}
      {others.map((m) => {
        const s = q.data?.settings.find((x) => x.userId === m.userId);
        return (
          <Group key={m.userId} title={m.displayName}>
            <Rows>
              <ListRow title={s ? `Asked at ${s.times.map(fmtClock).join(", ")}` : "Not asked"} />
            </Rows>
          </Group>
        );
      })}
      {partners.length > 0 && q.data && <AlertsSetting value={q.data.alerts} names={partners.map((m) => m.displayName)} />}
      <p className="mx-5 flex items-center gap-2 text-row-sub text-outline md:mx-7">
        <Icon name="visibility" size={16} />
        Answers always show for both of you.
      </p>
    </div>
  );
}

/** My own setting: when I'm told a partner answered (Jake, Jan 1 2027). A low mood always tells me. */
function AlertsSetting({ value, names }: { value: MoodAlerts; names: string[] }) {
  const { rel } = useRel();
  const set = useMoodAlerts(rel.id);
  const snack = useSnackbar();
  return (
    <Group title={`When ${names.join(" or ")} checks in`}>
      <div className="flex flex-col gap-2">
        <Chips
          label="Notify me"
          value={set.isPending && set.variables ? set.variables : value}
          options={[
            { value: "all", label: "Every check-in" },
            { value: "low", label: "Only when low" },
            { value: "off", label: "Off" },
          ]}
          onChange={(v) => set.mutate(v, { onError: (e) => snack(errorMessage(e)) })}
        />
        <p className="px-1 text-row-sub text-outline">A low mood always notifies you.</p>
      </div>
    </Group>
  );
}

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function PersonSetting({ userId, title, label, setting, locked }: { userId: string; title: ReactNode; label: string; setting?: MoodCheckinSetting; locked: string | null }) {
  const { rel, me, memberName } = useRel();
  const set = useSetMoodCheckin(rel.id);
  const snack = useSnackbar();
  const [panel, setPanel] = useState<"time" | "days" | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const on = !!setting?.on;
  const times = setting?.times ?? ["09:00", "21:00"];
  const days = setting?.days ?? null;
  const energy = setting?.energy ?? true;
  const save = (patch: Partial<{ on: boolean; times: string[]; days: number[] | null; energy: boolean }>) =>
    set.mutate({ userId, on, times, days, energy, timezone: zone(), ...patch }, { onError: (e) => snack(errorMessage(e)) });
  // Only when the two clocks differ: whose time the times are in.
  const zoneNote =
    setting?.timezone && setting.timezone !== zone() && setting.zoneOf && setting.zoneOf !== me.user.id
      ? `Times are in ${memberName(setting.zoneOf)}'s time zone`
      : null;
  const dayText = !days || days.length === 7 ? "Every day" : days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d)) ? "Weekdays" : days.map((d) => DAYS[d]).join(", ");
  return (
    <Group title={title}>
      <Rows>
        <SwitchRow label={label} sub={locked ?? undefined} checked={on} disabled={!!locked} onChange={(v) => save({ on: v })} />
        {on && (
          <>
            <div className="py-3">
              <div className="mb-2 text-row-sub text-outline">Times</div>
              {zoneNote && <div className="-mt-1 mb-2 text-row-sub text-outline">{zoneNote}</div>}
              <div className="flex flex-wrap gap-2">
                {times.map((t) => (
                  <ToggleChip key={t} onClick={() => !locked && setEditing(t)}>
                    {fmtClock(t)}
                  </ToggleChip>
                ))}
                {!locked && times.length < 6 && (
                  <ToggleChip icon="add" onClick={() => setPanel("time")}>
                    Add
                  </ToggleChip>
                )}
              </div>
            </div>
            <ListRow title="Days" sub={dayText} onClick={locked ? undefined : () => setPanel("days")} />
            <SwitchRow label="Ask about energy too" checked={energy} disabled={!!locked} onChange={(v) => save({ energy: v })} />
          </>
        )}
      </Rows>
      {panel === "time" && <TimePanel onClose={() => setPanel(null)} onSave={(t) => save({ times: [...new Set([...times, t])] })} />}
      {editing && (
        <TimePanel
          start={editing}
          onClose={() => setEditing(null)}
          onSave={(t) => save({ times: [...new Set(times.map((x) => (x === editing ? t : x)))] })}
          onRemove={times.length > 1 ? () => save({ times: times.filter((x) => x !== editing) }) : undefined}
        />
      )}
      {panel === "days" && <DaysPanel days={days} onClose={() => setPanel(null)} onSave={(d) => save({ days: d.length === 7 ? null : d })} />}
    </Group>
  );
}

function TimePanel({ start, onClose, onSave, onRemove }: { start?: string; onClose(): void; onSave(t: string): void; onRemove?(): void }) {
  const [t, setT] = useState(start ?? "13:00");
  return (
    <Panel
      open
      onClose={onClose}
      title={start ? "Change the time" : "Add a time"}
      footer={
        <>
          <PrimaryButton disabled={!/^\d\d:\d\d$/.test(t)} onClick={() => (onSave(t), onClose())}>
            {start ? "Save" : "Add"}
          </PrimaryButton>
          {onRemove && <TextAction tone="danger" onClick={() => (onRemove(), onClose())}>Remove this time</TextAction>}
        </>
      }
    >
      <TextInput type="time" value={t} onChange={(e) => setT(e.target.value)} />
    </Panel>
  );
}

function DaysPanel({ days, onClose, onSave }: { days: number[] | null; onClose(): void; onSave(d: number[]): void }) {
  const [picked, setPicked] = useState<number[]>(days ?? [0, 1, 2, 3, 4, 5, 6]);
  return (
    <Panel open onClose={onClose} title="Days" footer={<PrimaryButton disabled={!picked.length} onClick={() => (onSave([...picked].sort()), onClose())}>Done</PrimaryButton>}>
      <div className="flex flex-wrap gap-2">
        {DAYS.map((d, i) => (
          <ToggleChip key={d} on={picked.includes(i)} onClick={() => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))}>
            {d}
          </ToggleChip>
        ))}
      </div>
    </Panel>
  );
}

// ---------- Chart (board F)

const RANGE = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "3 months" },
];

/** Mood (solid) and energy (dashed) for one person, then their check-ins. */
export function MoodChartScreen() {
  const { rel, me, memberName } = useRel();
  const partner = rel.members.find((m) => m.userId !== me.user.id);
  const [who, setWho] = useState(partner?.userId ?? me.user.id);
  const [days, setDays] = useState("7");
  const q = useMoodCheckins(rel.id, Number(days));
  const list = (q.data?.recent ?? []).filter((a) => a.userId === who);
  const sorted = [...list].reverse();
  const W = 320;
  const H = 120;
  const n = Number(days);
  const start = Date.now() - n * 86_400_000;
  const x = (iso: string) => ((new Date(iso).getTime() - start) / (n * 86_400_000)) * W;
  const y = (v: number) => H - 8 - ((v - 1) / 4) * (H - 16);
  const path = (pts: { at: string; v: number }[]) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.at).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const moodPts = sorted.map((a) => ({ at: a.createdAt, v: a.mood }));
  const energyPts = sorted.filter((a) => a.energy != null).map((a) => ({ at: a.createdAt, v: a.energy! }));
  const ticks = n === 7 ? Array.from({ length: 7 }, (_, i) => new Date(start + (i + 0.5) * 86_400_000)) : [];
  return (
    <div className="pb-6">
      <PageHeader title="Mood and energy" subtitle={`${who === me.user.id ? "You" : memberName(who)} · last ${RANGE.find((r) => r.value === days)!.label}`} />
      <div className="mx-4 mb-4 flex flex-col gap-3 md:mx-6">
        {partner && (
          <Chips<string>
            label="Whose"
            value={who}
            options={[
              { value: partner.userId, label: partner.displayName },
              { value: me.user.id, label: "You" },
            ]}
            onChange={setWho}
          />
        )}
        <Chips<string> label="Range" value={days} options={RANGE} onChange={setDays} />
      </div>
      <div className="mx-4 mb-6 md:mx-6">
        <Tile className="p-4">
          {list.length ? (
            <>
              <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-36 w-full" role="img" aria-label="Mood and energy">
                {[1, 2, 3, 4, 5].map((v) => (
                  <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} className="stroke-outline-variant" strokeWidth={0.5} />
                ))}
                {energyPts.length > 0 && <path d={path(energyPts)} fill="none" className="stroke-tertiary" strokeWidth={2} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
                <path d={path(moodPts)} fill="none" className="stroke-primary" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                {moodPts.length === 1 && <circle cx={x(moodPts[0]!.at)} cy={y(moodPts[0]!.v)} r={3} className="fill-primary" />}
                {energyPts.length === 1 && <circle cx={x(energyPts[0]!.at)} cy={y(energyPts[0]!.v)} r={3} className="fill-tertiary" />}
              </svg>
              {ticks.length > 0 && (
                <div className="mt-2 grid grid-cols-7 text-center text-row-sub text-outline">
                  {ticks.map((d) => (
                    <span key={d.toISOString()}>{d.toLocaleDateString([], { weekday: "short" })}</span>
                  ))}
                </div>
              )}
              <div className="mt-3 flex gap-4 text-row-sub text-on-surface-variant">
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4 bg-primary" /> Mood
                </span>
                {energyPts.length > 0 && (
                  <span className="flex items-center gap-1.5">
                    <span className="w-4 border-t-2 border-dashed border-tertiary" /> Energy
                  </span>
                )}
              </div>
            </>
          ) : (
            <p className="py-6 text-center text-row-sub text-outline">No check-ins yet.</p>
          )}
        </Tile>
      </div>
      {list.length > 0 && (
        <Group title="Check-ins">
          <Rows>
            {list.map((a) => (
              <ListRow
                key={a.id}
                title={`${fmtDate(a.date, { weekday: "short" })} ${a.slot ? (a.slot < "12:00" ? "morning" : a.slot < "17:00" ? "afternoon" : "evening") : ""}`.trim()}
                sub={[`Mood ${MOODS[a.mood - 1]!.toLowerCase()}`, a.energy != null && `energy ${ENERGIES[a.energy - 1]!.toLowerCase()}`, a.note && `“${a.note}”`].filter(Boolean).join(" · ")}
                trailing={a.reply ? <RowValue>Replied</RowValue> : undefined}
              />
            ))}
          </Rows>
        </Group>
      )}
    </div>
  );
}

