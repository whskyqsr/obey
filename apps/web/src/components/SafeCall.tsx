import { useState } from "react";
import { useCallSafeWord, useClearSafeCall, useSafeCalls } from "../api/hooks";
import type { SafeCall } from "../api/types";
import { fmtTime } from "../lib/dates";
import { useRel } from "../lib/relationship";
import { Icon, cx, useSnackbar } from "./ui";
import { Field, Panel, TextBox } from "./kit";

/** Round 3's yellow (boards 041, 042) and the ink on it. */
const YELLOW_WARM = "#F2C14E";
const ON_YELLOW = "#2B2108";

/** Calling yellow or red, with an optional note. Calling again while one is open changes its level. */
export function SafeWordSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  return open ? <WarmSafeWordPanel onClose={onClose} /> : null;
}

/** Round 3 (board 041): two big colours; a tap sends it. A note can go with it. */
function WarmSafeWordPanel({ onClose }: { onClose(): void }) {
  const { rel, partners } = useRel();
  const call = useCallSafeWord(rel.id);
  const snack = useSnackbar();
  const [note, setNote] = useState("");
  const who = partners.map((p) => p.displayName).join(" and ") || "Your partner";
  const pick = (level: SafeCall["level"]) =>
    call.mutate({ level, note }, { onSuccess: () => (setNote(""), onClose(), snack(`${who} has been told`)) });
  const big = (level: SafeCall["level"], icon: string, label: string, line: string) => (
    <button
      type="button"
      disabled={call.isPending}
      onClick={() => pick(level)}
      style={level === "yellow" ? { background: YELLOW_WARM, color: ON_YELLOW } : undefined}
      className={cx("state-layer flex w-full items-center gap-4 rounded-lg px-5 py-4 text-left disabled:opacity-60", level === "red" && "bg-error text-on-error")}
    >
      <Icon name={icon} className="shrink-0" />
      <span>
        <span className="block text-panel-title">{label}</span>
        <span className="block text-row-sub">{line}</span>
      </span>
    </button>
  );
  return (
    <Panel open onClose={onClose} title="Safe call">
      {big("red", "stop_circle", "Red", "Stop everything now")}
      {big("yellow", "pause_circle", "Yellow", "Slow down, check in with me")}
      <p className="text-row-sub text-outline">Tap a colour and {who} {partners.length > 1 ? "are" : "is"} told at once. Tasks and reminders stop until you say you're okay.</p>
      <Field label={`A note for ${who} (optional)`}>
        <TextBox rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Panel>
  );
}

/** Shown to everyone in the dynamic while a safe call is open, as a band across the top; only whoever called it can clear it. */
export function SafeCallBanner() {
  return <WarmSafeCallBanner />;
}

/** Round 3 (boards 042, 043): a red or yellow card at the top of every page while a safe call is open. */
function WarmSafeCallBanner() {
  const { rel, me, memberName, partners } = useRel();
  const calls = useSafeCalls(rel.id);
  const clear = useClearSafeCall(rel.id);
  const change = useCallSafeWord(rel.id);
  const c = calls.data?.active;
  if (!c) return null;
  const mine = c.callerId === me.user.id;
  const red = c.level === "red";
  const other = red ? "yellow" : "red";
  const told = partners.map((p) => p.displayName).join(" and ") || "Your partner";
  const name = red ? "Red" : "Yellow";
  return (
    <div className="px-4 pt-3 md:px-6 md:pt-6">
      <div
        role="alert"
        style={red ? undefined : { background: YELLOW_WARM, color: ON_YELLOW }}
        className={cx("flex flex-col gap-1 rounded-xl p-5", red && "bg-error text-on-error")}
      >
        <div className="text-panel-title">{mine ? `${name}. ${told} ${partners.length > 1 ? "have" : "has"} been told.` : `${memberName(c.callerId)} called ${c.level}.`}</div>
        {!mine && <div className="text-row-sub opacity-90">{fmtTime(c.createdAt)}</div>}
        {c.note && <div className="text-row-sub opacity-90">“{c.note}”</div>}
        {mine && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={clear.isPending}
              onClick={() => clear.mutate(c.id)}
              className={cx("state-layer h-9 rounded-lg bg-surface-container-lowest px-4 text-label-large", red ? "text-error" : "text-on-surface")}
            >
              I'm okay now
            </button>
            <button
              type="button"
              disabled={change.isPending}
              onClick={() => change.mutate({ level: other, note: "" })}
              className="state-layer h-9 rounded-lg bg-surface-container-lowest/25 px-4 text-label-large ring-1 ring-current/40"
            >
              Change to {other}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

