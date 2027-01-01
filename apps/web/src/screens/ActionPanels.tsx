import { Suspense, lazy, useState } from "react";
import type { Occurrence } from "../api/types";
import { useAcceptProofTerms, useCompleteOccurrence, useCountOccurrence, useReschedule, useReviewOccurrence } from "../api/hooks";
import { errorMessage } from "../api/client";
import { Chips, Field, GhostButton, Panel, PrimaryButton, Rows, TextAction, TextBox, TickRow, useDirty } from "../components/kit";
import { ProofPhotos } from "../components/Proof";
import { countBounds, countState, isCounted } from "../components/Count";
import { Scale } from "./MoodCheckinScreen";
import { Icon, Spinner, cx, useSnackbar } from "../components/ui";
import { fmtTime } from "../lib/dates";
import { useRel } from "../lib/relationship";
import { importPage } from "../lib/staleBuild";

const MarkdownEditor = lazy(importPage(() => import("../components/MarkdownEditor").then((m) => ({ default: m.MarkdownEditor }))));

/**
 * Round 3 action panels (boards 018, 019, 021, 033): finishing a task, the one-time photo terms, fixing a count and
 * sending a task back. Each replaces the old dialog of the same job while the preview is on.
 */

/** Board 018: the photo, the mood, a word for the partner, then Send (or Mark done). */
export function WarmComplete({ o, open, onClose }: { o: Occurrence; open: boolean; onClose(): void }) {
  const { rel, me, partners } = useRel();
  const snack = useSnackbar();
  const complete = useCompleteOccurrence(rel.id);
  const partner = partners.map((m) => m.displayName).join(" and ");
  const [note, setNote] = useState("");
  const [mood, setMood] = useState<number | null>(null);
  const [entry, setEntry] = useState("");
  const dirty = useDirty([note, mood, entry]);
  const mine = o.assigneeId === me.user.id;
  const asksMood = o.askMood && mine;
  const asksJournal = o.asksJournal && mine;
  const needsProof = o.proofRequired && o.photoCount === 0 && !note.trim() && !(asksJournal && entry.trim());
  const sending = isCounted(o);
  const title = sending ? (o.countMax != null && o.countMax === o.countMin ? `${o.count} of ${o.countMax}` : `${o.count} done`) + `: ${o.title}` : o.title;
  const action = asksJournal ? "Save entry" : o.approvalRequired && partner ? `Send to ${partner}` : sending ? "Send" : asksMood ? "Check in" : "Mark done";
  const send = () =>
    complete.mutate(
      { id: o.id, noteMd: note.trim() || undefined, mood: asksMood ? mood! : undefined, journal: asksJournal ? { title: o.title, bodyMd: entry } : undefined },
      {
        onSuccess: (res) => {
          onClose();
          snack(res?.status === "submitted" ? "Sent for approval" : asksJournal ? "Saved to your journal" : asksMood ? "Checked in" : "Marked done");
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  return (
    <Panel dirty={dirty}
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <PrimaryButton busy={complete.isPending} disabled={needsProof || (asksMood && !mood) || (asksJournal && !entry.trim())} onClick={send}>
          {action}
        </PrimaryButton>
      }
    >
      {sending && o.approvalRequired && <p className="text-row-sub text-outline">{partner || "Your Dominant"} approves it. Your count is locked until then.</p>}
      {asksJournal ? (
        <>
          {o.journalPrompt?.trim() && <p className="text-row whitespace-pre-wrap text-on-surface">{o.journalPrompt.trim()}</p>}
          <Suspense fallback={<Spinner />}>
            <MarkdownEditor value={entry} onChange={setEntry} editable placeholder="Write your entry" label="Your entry" compact />
          </Suspense>
          <p className="text-meta text-outline">Saved to your journal and shared with {partner || "your partner"}.</p>
        </>
      ) : (
        <>
          <ProofPhotos o={o} canAdd />
          {o.proofRequired && <p className="text-meta text-outline">This one needs proof: a photo, a note, or both.</p>}
        </>
      )}
      {asksMood && (
        <Field label="How do you feel?">
          <Scale kind="mood" value={mood} onPick={setMood} size={40} />
        </Field>
      )}
      {!asksJournal && (
        <Field label={o.proofRequired ? "Note" : partner ? `A word for ${partner}` : "Note"}>
          <TextBox value={note} onChange={(e) => setNote(e.target.value)} maxLength={5000} rows={2} placeholder={o.proofRequired ? undefined : "Optional"} />
        </Field>
      )}
    </Panel>
  );
}

/** Board 019: the one-time 18+ and rules check before a first proof photo. Every box, no way around them. */
export function WarmProofTerms({ open, onClose, onAccepted }: { open: boolean; onClose(): void; onAccepted(): void }) {
  const { partners } = useRel();
  const accept = useAcceptProofTerms();
  const snack = useSnackbar();
  const [ticked, setTicked] = useState([false, false, false]);
  const rows = ["Everyone in it is 18 or over", "Everyone in it agreed to it", "Photos follow the rules in our Terms"];
  const partner = partners[0]?.displayName;
  return (
    <Panel
      open={open}
      onClose={onClose}
      title="Before your first photo"
      footer={
        <PrimaryButton
          disabled={ticked.includes(false)}
          busy={accept.isPending}
          onClick={() => accept.mutate(undefined, { onSuccess: () => onAccepted(), onError: (e) => snack(errorMessage(e)) })}
        >
          Continue
        </PrimaryButton>
      }
    >
      <Rows>
        {rows.map((t, i) => (
          <TickRow key={t} on={ticked[i]!} onChange={(on) => setTicked((v) => v.map((x, j) => (j === i ? on : x)))} title={t} />
        ))}
      </Rows>
      <p className="text-meta text-outline">
        Photos are only for you{partner ? ` and ${partner}` : ""}, and are deleted after the time your dynamic set. Either of you can report one.
      </p>
    </Panel>
  );
}

/** Board 021: minus, the count, plus; Save, or Send now once it's met and it's sent for approval. */
export function WarmCount({ o, open, onClose, onSend }: { o: Occurrence; open: boolean; onClose(): void; onSend?(): void }) {
  const { rel, partners } = useRel();
  const count = useCountOccurrence(rel.id);
  const snack = useSnackbar();
  const [n, setN] = useState(o.count);
  const dirty = useDirty([n]);
  const state = countState(o, n);
  const partner = partners[0]?.displayName;
  const met = state === "ok" && o.countMin != null && n >= o.countMin;
  const canSend = !!onSend && met && (o.approvalRequired || o.proofRequired || o.askMood || o.asksJournal);
  const save = (then?: () => void) =>
    n === o.count
      ? (then ?? onClose)()
      : count.mutate({ id: o.id, to: n }, { onSuccess: () => (then ?? onClose)(), onError: (e) => snack(errorMessage(e)) });
  const hint =
    state === "over"
      ? `Over by ${n - o.countMax!}; it counts as failed.`
      : o.approvalRequired && partner
        ? `${partner} approves the count at ${fmtTime(o.dueAt)}, or when you send it.`
        : `${countBounds(o).replace(/^./, (c) => c.toUpperCase())}, by ${fmtTime(o.dueAt)}.`;
  const step = "state-layer flex size-14 items-center justify-center rounded-full bg-surface-container-high text-on-surface disabled:opacity-40";
  const goal = o.countMax ?? o.countMin;
  return (
    <Panel dirty={dirty}
      open={open}
      onClose={onClose}
      title={o.title}
      footer={
        <div className="flex gap-3 [&>*]:flex-1">
          <PrimaryButton busy={count.isPending} onClick={() => save()}>
            Save
          </PrimaryButton>
          {canSend && (
            <GhostButton
              disabled={count.isPending}
              onClick={() =>
                save(() => {
                  onClose();
                  onSend!();
                })
              }
            >
              Send now
            </GhostButton>
          )}
        </div>
      }
    >
      <div className="flex items-center justify-center gap-8 py-4">
        <button type="button" aria-label="One fewer" disabled={n === 0} onClick={() => setN(n - 1)} className={step}>
          <Icon name="remove" />
        </button>
        <span className={cx("min-w-24 text-center font-serif text-stat tabular-nums", state === "over" ? "text-error" : "text-on-surface")} aria-live="polite">
          {n}
          {goal != null && <span className="text-row text-outline"> / {goal}</span>}
        </span>
        <button type="button" aria-label="One more" onClick={() => setN(n + 1)} className={step}>
          <Icon name="add" />
        </button>
      </div>
      <p className={cx("text-center text-meta", state === "over" ? "text-error" : "text-outline")}>{hint}</p>
    </Panel>
  );
}

type Again = "same" | "hour" | "tomorrow";

/** Board 033: their photo, why, when it's due again, Send back; Report this photo under it. */
export function WarmSendBack({ o, open, onClose, onReport }: { o: Occurrence; open: boolean; onClose(): void; onReport?(): void }) {
  const { rel, memberName } = useRel();
  const snack = useSnackbar();
  const review = useReviewOccurrence(rel.id);
  const reschedule = useReschedule(rel.id);
  const [comment, setComment] = useState("");
  const [again, setAgain] = useState<Again>(new Date(o.dueAt).getTime() > Date.now() ? "same" : "hour");
  const dirty = useDirty([comment, again]);
  const who = memberName(o.assigneeId);
  const dueAt = () => {
    if (again === "hour") return new Date(Date.now() + 3_600_000).toISOString();
    const d = new Date(o.dueAt);
    while (d.getTime() < Date.now() + 3_600_000) d.setDate(d.getDate() + 1);
    if (d.toDateString() === new Date(o.dueAt).toDateString()) d.setDate(d.getDate() + 1);
    return d.toISOString();
  };
  const send = () =>
    review.mutate(
      { id: o.id, approve: false, comment },
      {
        onSuccess: () => {
          const done = () => {
            onClose();
            snack("Sent back");
          };
          if (again === "same") return done();
          reschedule.mutate({ id: o.id, input: { dueAt: dueAt() } }, { onSuccess: done, onError: (e) => (done(), snack(errorMessage(e))) });
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  return (
    <Panel dirty={dirty}
      open={open}
      onClose={onClose}
      title={`Send back ${o.title}`}
      footer={
        <>
          <PrimaryButton busy={review.isPending || reschedule.isPending} onClick={send}>
            Send back
          </PrimaryButton>
          {onReport && o.photoCount > 0 && <TextAction onClick={onReport}>Report this photo</TextAction>}
        </>
      }
    >
      <ProofPhotos o={o} />
      <Field label="Say why">
        <TextBox value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} rows={2} placeholder={`${who} sees this under the task`} />
      </Field>
      <Chips<Again>
        label="Due again"
        value={again}
        onChange={setAgain}
        options={[
          ...(new Date(o.dueAt).getTime() > Date.now() ? [{ value: "same" as const, label: "Same deadline" }] : []),
          { value: "hour", label: "+1 hour" },
          { value: "tomorrow", label: "Tomorrow" },
        ]}
      />
    </Panel>
  );
}
