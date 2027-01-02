/**
 * Mood and energy check-ins, round 3 (Jake approved the boards in mockups/redesign-2026-12c/mood-energy/): the setting
 * (a Dominant can turn it on for their submissive), the card on Today while one is waiting, the partner's answer on
 * their Today, a low mood in Needs you, and the "Mood and energy" chart. Not a task: nothing is missed or counted.
 */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { MOOD_CHANGE_MINUTES, MOOD_WORDS, feelingLine, uniqueWords, type MoodAlerts } from "@obey/contracts";
import type { MoodCheckin, MoodCheckinSetting } from "../api/types";
import { useAnswerMood, useChangeMood, useMoodAlertWords, useMoodAlerts, useMoodCheckinSeen, useMoodCheckins, useMoodReply, useMoodWords, useSetMoodCheckin } from "../api/hooks";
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
  useDirty,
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
  start?: { mood: number; energy: number | null; words: string[]; note: string | null };
  action: string;
  busy: boolean;
  onSend(v: { mood: number; energy: number | null; words: string[]; note: string | null }): void;
  onCancel?(): void;
}) {
  const { rel, me } = useRel();
  const [mood, setMood] = useState<number | null>(start?.mood ?? null);
  const [en, setEn] = useState<number | null>(start?.energy ?? null);
  const [note, setNote] = useState(start?.note ?? "");
  const [words, setWords] = useState<string[]>(start?.words ?? []);
  const q = useMoodCheckins(rel.id, 2);
  // My own list, plus any word already on the answer being changed.
  const offered = uniqueWords([...(q.data?.words[me.user.id] ?? MOOD_WORDS), ...words]);
  const flip = (w: string) => setWords((ws) => (ws.includes(w) ? ws.filter((x) => x !== w) : [...ws, w]));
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
      {/* Feeling words (Jake, Jan 2 2027): optional, any number, all of them whatever the face. */}
      {touched && offered.length > 0 && <WordChips label="Feeling" words={offered} on={words} onFlip={flip} />}
      {touched ? (
        <div className="flex flex-col gap-3">
          <TextInput value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={partner ? `A note for ${partner} (optional)` : "A note (optional)"} />
          <PrimaryButton
            busy={busy}
            disabled={!mood || (askEnergy && !en)}
            onClick={() => onSend({ mood: mood!, energy: askEnergy ? en : null, words, note: note.trim() || null })}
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
        <div className="flex items-center gap-3">
          {partner && <p className="min-w-0 flex-1 text-row-sub text-outline">{partner} sees your answers.</p>}
          {onCancel && <span className="ml-auto"><TextAction onClick={onCancel}>Cancel</TextAction></span>}
        </div>
      )}
    </>
  );
}

/** Words to toggle, as chips that wrap. Not in a `Field`: a label would pass its taps to the first chip. */
function WordChips({ label, words, on, onFlip }: { label: string; words: readonly string[]; on: readonly string[]; onFlip(w: string): void }) {
  const has = (w: string) => on.some((x) => x.toLowerCase() === w.toLowerCase());
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5">
      <span className="text-field-label text-on-surface-variant">{label}</span>
      <div className="flex flex-wrap gap-2">
        {words.map((w) => (
          <ToggleChip key={w} on={has(w)} onClick={() => onFlip(w)}>
            {w}
          </ToggleChip>
        ))}
      </div>
    </div>
  );
}

/** A face and a battery, each with its word under it, wide enough for "Energized". */
function Badges({ mood, energy, quiet }: { mood: number; energy: number | null; quiet?: boolean }) {
  const badge = (icon: string, label: string, filled?: boolean) => (
    <span className="flex w-[60px] flex-col items-center gap-0.5">
      <Icon name={icon} size={28} filled={filled} className={quiet ? "text-outline" : "text-primary"} />
      <span className="text-row-sub text-outline">{label}</span>
    </span>
  );
  return (
    <span className={cx("flex shrink-0 items-center", BADGE_W)}>
      {badge(FACE[mood - 1]!, MOODS[mood - 1]!)}
      {energy != null && badge(BATTERY[energy - 1]!, ENERGIES[energy - 1]!, true)}
    </span>
  );
}
/** The badges' column, which the rows under them line up with. */
const BADGE_W = "w-[120px]";

/**
 * One answer as a single line: face and battery, "Good, but tired", who (only among several partners) and when, and the note. My own (for an hour
 * after I send it) and the partner's latest on Today look the same; an answer from before today is quieter.
 */
function MoodLine({
  answer,
  who,
  showName = true,
  quiet,
  hideNote,
  divided,
  onClick,
  trailing,
}: {
  answer: MoodCheckin;
  who: string;
  showName?: boolean;
  quiet?: boolean;
  hideNote?: boolean;
  divided?: boolean;
  onClick(): void;
  trailing?: ReactNode;
}) {
  // Icons with their words under them (Jake, Jan 1 2027): a glance, and the word settles one-bar battery differences.
  // The name leads only when it tells people apart (Jake, Jan 2 2027): with one partner, the next line moves up.
  const lines = [
    showName ? who : null,
    answer.words.length > 0 ? feelingLine(answer.words) : null,
    [when(answer.createdAt), !hideNote && answer.note && `“${answer.note}”`].filter(Boolean).join(" · "),
  ].filter((l): l is string => !!l);
  return (
    <button type="button" onClick={onClick} aria-label={`${who}: ${moodWords(answer.mood, answer.energy)}`} className={cx("state-layer flex w-full items-center gap-3 px-4 py-3 text-left", divided && "border-t border-outline-variant")}>
      <Badges mood={answer.mood} energy={answer.energy} quiet={quiet} />
      <span className="min-w-0 flex-1">
        {lines.map((text, i) =>
          i === 0 ? (
            <span key={i} className={cx("block truncate text-row", quiet ? "text-on-surface-variant" : "text-on-surface")}>{text}</span>
          ) : (
            <span key={i} className={cx("block text-row-sub", i === lines.length - 1 || quiet ? "text-outline" : "text-on-surface-variant")}>{text}</span>
          ),
        )}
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
// What the icon beside "Today" opened: my last answer to change (within the hour), a new one, or nothing.
type Open = "change" | "new" | null;
let openNow: Open = null;
const openSubs = new Set<() => void>();
const setOpen = (v: Open) => {
  openNow = v;
  openSubs.forEach((f) => f());
};
const useOpen = () =>
  useSyncExternalStore(
    (f) => (openSubs.add(f), () => void openSubs.delete(f)),
    () => openNow,
  );

/** My check-in state for Today: my setting, what's due, my latest answer today, and whether it can still be changed. */
function useMyMood() {
  const { rel, me } = useRel();
  const q = useMoodCheckins(rel.id, 2);
  const mine = q.data?.settings.find((s) => s.userId === me.user.id);
  const last = q.data?.recent.find((a) => a.userId === me.user.id);
  const until = last ? new Date(last.createdAt).getTime() + MOOD_CHANGE_MINUTES * 60_000 : null;
  useUntil(until);
  const todays = last && localDateOf(new Date(last.createdAt)) === today() ? last : null;
  return { data: q.data, mine, due: q.data?.due ?? null, todays, changeable: last && until! > Date.now() ? last : null, ended: !!rel.endedAt };
}

/**
 * My mood beside "Today", all day (Jake, Jan 1 2027: a line on Today clutters it; "exactly how I was picturing it"):
 * today's latest answer as a face and battery, or an empty face before the first one. A check-in that's due shows its
 * own card below (Jake: no dot).
 * Tapping changes the answer within the hour it can be changed, or else adds a new one; while one is due, it's the card.
 */
export function MoodHeaderButton() {
  const { mine, due, todays, changeable, ended } = useMyMood();
  const open = useOpen();
  // Hidden only while the card below is open. A change left open when its hour ran out draws no card, so the icon
  // comes back (it used to vanish until the app restarted).
  if (ended || (!mine && !todays) || open === "new" || (open === "change" && changeable)) return null;
  const words = todays ? moodWords(todays.mood, todays.energy) : null;
  const label = due ? `${checkinName(due)} is due` : changeable ? `Your mood: ${words}. Change it` : words ? `Your mood: ${words}. Update it` : "How are you feeling?";
  return (
    <button
      type="button"
      onClick={() => (due ? document.getElementById("mood-ask")?.scrollIntoView({ behavior: "smooth", block: "center" }) : setOpen(changeable ? "change" : "new"))}
      aria-label={label}
      title={label}
      className={cx("state-layer flex h-10 shrink-0 items-center gap-0.5 rounded-full border border-outline-variant px-2.5", todays ? "text-primary" : "text-outline")}
    >
      {/* Before today's first answer, a face with a plus: the plain neutral face is the "Okay" answer. */}
      <Icon name={todays ? FACE[todays.mood - 1]! : "add_reaction"} size={22} />
      {todays?.energy != null && <Icon name={BATTERY[todays.energy - 1]!} size={22} filled />}
    </button>
  );
}

/**
 * Board C, answered in place (Jake, Jan 1 2027: the panel over the card was jarring): while a check-in is due, or when
 * the icon beside "Today" opens it. Tap a face and a battery, then a word and Send open in the card.
 */
export function MoodAskCard() {
  const { rel } = useRel();
  const { mine, due, changeable, ended } = useMyMood();
  const answer = useAnswerMood(rel.id);
  const change = useChangeMood(rel.id);
  const snack = useSnackbar();
  const open = useOpen();
  // The hour to change my answer ran out with the card open: forget it, so a later answer doesn't pop it open.
  useEffect(() => {
    if (open === "change" && !changeable) setOpen(null);
  }, [open, changeable]);
  if (ended) return null;
  const close = () => setOpen(null);
  const askEnergy = mine?.energy ?? changeable?.energy != null;
  const card = (eyebrow: string, form: ReactNode) => (
    <div id="mood-ask" className="mx-4 mb-6 md:mx-6">
      <Tile className="flex flex-col gap-4 p-4">
        <div>
          <div className="text-group text-primary uppercase">{eyebrow}</div>
          <h2 className="mt-1 font-serif text-panel-title text-on-surface">How are you feeling?</h2>
        </div>
        {form}
      </Tile>
    </div>
  );
  if (open === "change" && changeable)
    return card(
      "Your answer",
      <AnswerForm
        askEnergy={askEnergy}
        start={changeable}
        action="Save"
        busy={change.isPending}
        onCancel={close}
        onSend={(v) => change.mutate({ id: changeable.id, ...v }, { onSuccess: close, onError: (e) => snack(errorMessage(e)) })}
      />,
    );
  if (due && mine)
    return card(
      checkinName(due),
      <AnswerForm
        key={due}
        askEnergy={mine.energy}
        action="Send"
        busy={answer.isPending}
        onSend={(v) => answer.mutate({ ...v, slot: due }, { onSuccess: close, onError: (e) => snack(errorMessage(e)) })}
      />,
    );
  if (open === "new")
    return card(
      "Your mood",
      <AnswerForm
        askEnergy={mine?.energy ?? true}
        action="Send"
        busy={answer.isPending}
        onCancel={close}
        onSend={(v) => answer.mutate(v, { onSuccess: close, onError: (e) => snack(errorMessage(e)) })}
      />,
    );
  return null;
}

/** "at 12:00 PM", "tomorrow at 9:00 AM" or "Mon at 9:00 AM", for the next check-in. */
function nextWhen(iso: string) {
  const at = new Date(iso);
  const t = fmtClock(at.toTimeString().slice(0, 5));
  const d = localDateOf(at);
  if (d === today()) return `at ${t}`;
  const tm = new Date();
  tm.setDate(tm.getDate() + 1);
  return d === localDateOf(tm) ? `tomorrow at ${t}` : `${fmtDate(d, { weekday: "short" })} at ${t}`;
}

/**
 * The partner at a glance, near the top of Today (Jake, Jan 1 2027): their latest mood and energy as icons with labels,
 * then, for a Dominant, their next task, in one card that replaced the mood line and "Nothing needs you". Before today's
 * answer it says when they're asked next, or that one is open and not answered yet. A low one that's waiting in my
 * Needs you leaves its note to that card. The mood opens the chart.
 */
export function PartnerCard({ task }: { task?: { title: string; at: string } | "none" }) {
  const { rel, me, isDom, memberName } = useRel();
  const navigate = useNavigate();
  const q = useMoodCheckins(rel.id, 30);
  if (rel.endedAt) return null;
  const data = q.data;
  const people = data
    ? rel.members.filter((m) => m.userId !== me.user.id && (data.settings.some((s) => s.userId === m.userId) || data.recent.some((a) => a.userId === m.userId)))
    : [];
  if (!people.length && !task) return null;
  const open = () => void navigate({ to: "/mood" });
  const moods = people.map((m, i) => {
    const latest = data!.recent.find((a) => a.userId === m.userId);
    const setting = data!.settings.find((s) => s.userId === m.userId);
    const who = memberName(m.userId);
    const answeredToday = latest && localDateOf(new Date(latest.createdAt)) === today();
    if (latest && (answeredToday || !setting))
      return (
        <MoodLine
          key={m.userId}
          divided={i > 0}
          answer={latest}
          who={who}
          showName={people.length > 1}
          quiet={!answeredToday}
          hideNote={latest.flagged && !latest.seen}
          onClick={open}
        />
      );
    const waiting = setting?.open && !setting.openAnswered;
    const title = waiting ? "No answer yet" : "Not checked in yet";
    const sub = waiting
      ? [`Asked at ${fmtClock(setting.open!)}`, setting.nextAt && `next ${nextWhen(setting.nextAt)}`].filter(Boolean).join(" · ")
      : setting?.nextAt
        ? `Next check-in ${nextWhen(setting.nextAt)}`
        : "";
    return (
      <button key={m.userId} type="button" onClick={open} aria-label={`${who}: ${title}`} className={cx("state-layer flex w-full items-center gap-3 px-4 py-3 text-left", i > 0 && "border-t border-outline-variant")}>
        <span className={cx("flex shrink-0 justify-center", BADGE_W)}>
          {/* Waiting, not a face: the neutral face is the "Okay" answer. */}
          <Icon name="hourglass_empty" size={28} className="text-outline" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-row text-on-surface">{people.length > 1 ? `${who}: ${title.toLowerCase()}` : title}</span>
          {sub && <span className="block text-row-sub text-outline">{sub}</span>}
        </span>
        <Icon name="chevron_right" size={20} className="shrink-0 text-outline" />
      </button>
    );
  });
  return (
    <div className="mx-4 mb-6 md:mx-6">
      <Tile className="overflow-hidden">
        {moods}
        {task && (
          <div className={cx("flex items-center gap-3 px-4 py-3", moods.length > 0 && "border-t border-outline-variant")}>
            <span className={cx("shrink-0 text-row-sub text-outline", BADGE_W)}>Next task</span>
            <span className="min-w-0 flex-1 truncate text-row text-on-surface">{task === "none" ? "Nothing left today" : task.title}</span>
            <span className="shrink-0 text-row-sub text-outline">{task === "none" ? "All done" : task.at}</span>
          </div>
        )}
      </Tile>
    </div>
  );
}

/**
 * Board E, Needs you: a partner's low mood (1 or 2), or one with a word I chose to be told about (Jake, Jan 2 2027),
 * until it's replied to or marked seen. Low energy alone isn't here.
 */
export function MoodNeedsYou() {
  const { rel, me, memberName } = useRel();
  const q = useMoodCheckins(rel.id, 7);
  const seen = useMoodCheckinSeen(rel.id);
  const snack = useSnackbar();
  const [replying, setReplying] = useState<MoodCheckin | null>(null);
  const low = (q.data?.recent ?? []).filter((a) => a.userId !== me.user.id && a.flagged && !a.seen);
  if (!low.length) return null;
  return (
    <>
      {low.map((a) => (
        <Tile key={a.id} className="mx-4 mb-3 flex flex-col gap-3 p-4 md:mx-6">
          <div className="flex items-start gap-3">
            <Avatar userId={a.userId} name={memberName(a.userId)} version={rel.members.find((m) => m.userId === a.userId)?.avatarVersion ?? null} size={28} />
            <div className="min-w-0 flex-1">
              <div className="text-row text-on-surface">Felt {moodWords(a.mood, a.energy).toLowerCase()}.</div>
              {a.words.length > 0 && <div className="text-row-sub text-on-surface-variant">{feelingLine(a.words)}</div>}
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
  const dirty = useDirty([text]);
  return (
    <Panel dirty={dirty}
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
      {q.data && <WordsSetting words={q.data.words[me.user.id] ?? [...MOOD_WORDS]} />}
      {partners.length > 0 && q.data && (
        <AlertsSetting
          value={q.data.alerts}
          names={partners.map((m) => m.displayName)}
          // Only a Dominant picks words that always tell them (Jake, Jan 2 2027); from the partners' own lists.
          alertWords={isDom ? { on: q.data.alertWords, offered: uniqueWords([...partners.flatMap((m) => q.data!.words[m.userId] ?? MOOD_WORDS), ...q.data.alertWords]) } : null}
        />
      )}
      <p className="mx-5 flex items-center gap-2 text-row-sub text-outline md:mx-7">
        <Icon name="visibility" size={16} />
        Answers always show for both of you.
      </p>
    </div>
  );
}

/** My own setting: when I'm told a partner answered (Jake, Jan 1 2027). A low mood always tells me. */
function AlertsSetting({ value, names, alertWords }: { value: MoodAlerts; names: string[]; alertWords: { on: string[]; offered: string[] } | null }) {
  const { rel } = useRel();
  const set = useMoodAlerts(rel.id);
  const setWords = useMoodAlertWords(rel.id);
  const snack = useSnackbar();
  const onWords = setWords.isPending && setWords.variables ? setWords.variables : (alertWords?.on ?? []);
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
        {alertWords && alertWords.offered.length > 0 && (
          <div className="mt-2 px-1">
            <WordChips
              label="Always notify me for"
              words={alertWords.offered}
              on={onWords}
              onFlip={(w) =>
                setWords.mutate(onWords.some((x) => x.toLowerCase() === w.toLowerCase()) ? onWords.filter((x) => x.toLowerCase() !== w.toLowerCase()) : [...onWords, w], {
                  onError: (e) => snack(errorMessage(e)),
                })
              }
            />
          </div>
        )}
      </div>
    </Group>
  );
}

/** My own feeling words (Jake, Jan 2 2027): hide any of the standard ones, add my own. */
function WordsSetting({ words }: { words: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Group>
      <Rows>
        <ListRow title="Your feeling words" onClick={() => setOpen(true)} trailing={<RowValue>{words.length || "None"}</RowValue>} chevron />
      </Rows>
      {open && <WordsPanel words={words} onClose={() => setOpen(false)} />}
    </Group>
  );
}

function WordsPanel({ words, onClose }: { words: string[]; onClose(): void }) {
  const { rel } = useRel();
  const save = useMoodWords(rel.id);
  const snack = useSnackbar();
  const [on, setOn] = useState(words);
  const [extra, setExtra] = useState<string[]>([]);
  const [add, setAdd] = useState("");
  const dirty = useDirty([on]);
  // The standard words, then my own, so a hidden one can come back.
  const all = uniqueWords([...MOOD_WORDS, ...words, ...extra]);
  const picked = all.filter((w) => on.some((x) => x.toLowerCase() === w.toLowerCase()));
  const addWord = () => {
    const w = add.trim().replace(/^./, (c) => c.toUpperCase());
    if (!w) return;
    setExtra((x) => [...x, w]);
    setOn((o) => uniqueWords([...o, w]));
    setAdd("");
  };
  return (
    <Panel
      open
      dirty={dirty}
      onClose={onClose}
      title="Feeling words"
      footer={
        <PrimaryButton busy={save.isPending} onClick={() => save.mutate(picked, { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) })}>
          Save
        </PrimaryButton>
      }
    >
      <div className="flex flex-col gap-4">
        <WordChips label="Offer these" words={all} on={on} onFlip={(w) => setOn((o) => (o.some((x) => x.toLowerCase() === w.toLowerCase()) ? o.filter((x) => x.toLowerCase() !== w.toLowerCase()) : [...o, w]))} />
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <TextInput value={add} maxLength={24} placeholder="Add a word" onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addWord())} />
          </div>
          <GhostButton disabled={!add.trim()} onClick={addWord}>
            Add
          </GhostButton>
        </div>
      </div>
    </Panel>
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

/** Answers by the day they were given, newest first. */
function days_(list: MoodCheckin[]): [string, MoodCheckin[]][] {
  const by = new Map<string, MoodCheckin[]>();
  for (const a of list) {
    const d = localDateOf(new Date(a.createdAt));
    by.set(d, [...(by.get(d) ?? []), a]);
  }
  return [...by];
}

/** "Today", "Yesterday", or "Thu, Dec 31". */
function dayTitle(d: string) {
  if (d === today()) return "Today";
  const y = new Date();
  y.setDate(y.getDate() - 1);
  return d === localDateOf(y) ? "Yesterday" : fmtDate(d);
}

/** Mood (solid) and energy (dashed) for one person, then their answers by day. */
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
      {/* Mood and energy first, by day (Jake, Jan 2 2027: "the mood and energy are more important to me than the check-ins"). */}
      {days_(list).map(([d, answers]) => (
        <Group key={d} title={dayTitle(d)}>
          <Tile className="overflow-hidden">
            {answers.map((a, i) => {
              const t = fmtClock(new Date(a.createdAt).toTimeString().slice(0, 5));
              return (
                <div key={a.id} className={cx("flex items-center gap-3 px-4 py-3", i > 0 && "border-t border-outline-variant")}>
                  <Badges mood={a.mood} energy={a.energy} />
                  <span className="min-w-0 flex-1">
                    {a.words.length > 0 && <span className="block text-row text-on-surface">{feelingLine(a.words)}</span>}
                    <span className={cx("block", a.words.length ? "text-row-sub text-outline" : "text-row text-on-surface-variant")}>{[t, a.note && `“${a.note}”`].filter(Boolean).join(" · ")}</span>
                    {a.reply && <span className="block text-row-sub text-outline">Replied</span>}
                  </span>
                </div>
              );
            })}
          </Tile>
        </Group>
      ))}
    </div>
  );
}

