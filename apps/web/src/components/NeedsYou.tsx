import { isWarm } from "../lib/design";
import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useDecideSuggestion, useMarkRedeemed, useMoodSeen, useSceneCheckSeen } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { LedgerEntry, Occurrence, Task } from "../api/types";
import { ago, fmtClock, fmtDateTime } from "../lib/dates";
import { useRel } from "../lib/relationship";
import { useOpenTaskForm } from "../lib/taskForm";
import type { SceneCheckFor } from "../lib/today";
import { SceneComments } from "../pages/Scenes";
import { ReplyDialog } from "./Comments";
import { MOOD_LABELS } from "./Mood";
import { Button, Diamond, Dialog, Icon, IconButton, TextField, useSnackbar } from "./ui";

/** A low check-in in a Dominant's Needs you: what they said, a reply in its comments, or just "seen". */
export function MoodRow({ o }: { o: Occurrence }) {
  const { rel, memberName } = useRel();
  const snack = useSnackbar();
  const seen = useMoodSeen(rel.id);
  const [replying, setReplying] = useState(false);
  const who = memberName(o.assigneeId);
  const feeling = MOOD_LABELS[o.mood! - 1]!.toLowerCase();
  return (
    <div className="flex min-h-16 items-center gap-2 bg-surface-container-low py-2 pr-2 pl-1">
      <span className="flex size-10 shrink-0 items-center justify-center">
        <Diamond state="owed" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-body-large text-on-surface">
          {who} checked in feeling {feeling}
        </div>
        <div className="text-body-medium text-on-surface-variant">
          {o.noteMd ? <span className="italic">“{o.noteMd}”</span> : o.title} · {ago(o.completedAt!)}
        </div>
      </div>
      <IconButton
        icon="check"
        label="Seen"
        disabled={seen.isPending}
        onClick={() => seen.mutate(o.id, { onSuccess: () => snack("Marked seen"), onError: (e) => snack(errorMessage(e)) })}
      />
      <IconButton icon="chat" label="Reply" variant="tonal" onClick={() => setReplying(true)} />
      {replying && (
        <ReplyDialog
          o={o}
          title={`${who} is feeling ${feeling}`}
          intro={`${o.noteMd ? `“${o.noteMd}” ` : ""}${o.title}, ${fmtDateTime(o.completedAt!)}. Your reply goes in its comments.`}
          onClose={() => setReplying(false)}
        />
      )}
    </div>
  );
}

/** A next-day scene check-in that asks for this person: how they feel, what they still need, and Seen or Reply. */
export function SceneCheckRow({ x: { scene, check } }: { x: SceneCheckFor }) {
  const { rel, memberName } = useRel();
  const snack = useSnackbar();
  const seen = useSceneCheckSeen(rel.id);
  const [replying, setReplying] = useState(false);
  const who = memberName(check.userId);
  const feeling = MOOD_LABELS[check.mood - 1]!.toLowerCase();
  const what = scene.title || `the scene on ${fmtDateTime(scene.occurredAt)}`;
  return (
    <div className="flex min-h-16 items-center gap-2 bg-surface-container-low py-2 pr-2 pl-1">
      <span className="flex size-10 shrink-0 items-center justify-center">
        <Diamond state="owed" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-body-large text-on-surface">
          {who} feels {feeling} after {scene.title ? `“${scene.title}”` : "the scene"}
        </div>
        <div className="text-body-medium text-on-surface-variant">
          {check.note ? (
            <>
              Still needs: <span className="italic">“{check.note}”</span>
            </>
          ) : (
            "Checked in"
          )}{" "}
          · {ago(check.at)}
        </div>
      </div>
      <IconButton
        icon="check"
        label="Seen"
        disabled={seen.isPending}
        onClick={() =>
          seen.mutate({ sceneId: scene.id, userId: check.userId }, { onSuccess: () => snack("Marked seen"), onError: (e) => snack(errorMessage(e)) })
        }
      />
      <IconButton icon="chat" label="Reply" variant="tonal" onClick={() => setReplying(true)} />
      {replying && (
        <Dialog
          open
          onClose={() => setReplying(false)}
          title={`${who} is feeling ${feeling}`}
          actions={
            <Button variant="text" onClick={() => setReplying(false)}>
              Done
            </Button>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="text-body-medium text-on-surface-variant">
              {check.note ? `“${check.note}” ` : ""}After {what}. Your reply goes in the scene's comments.
            </p>
            <SceneComments sceneId={scene.id} />
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** A reward the sub spent points on, waiting for a Dominant to give it and mark it redeemed. */
/** A reward someone spent points on, as a sentence card (mockup 03): who, what, and one button to say it's been given. */
export function RedemptionCard({ e }: { e: LedgerEntry }) {
  const { memberName } = useRel();
  const [marking, setMarking] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body-large text-on-surface">
        {isWarm ? "Spent" : `${memberName(e.userId)} spent`} {-e.delta} {isWarm ? "points" : "pts"} on <span className="font-medium">{e.note}</span>
        {e.consequenceTitle ? ` to get out of ${e.consequenceTitle}` : ""}.
        {!isWarm && <span className="text-on-surface-variant"> {ago(e.createdAt)}</span>}
      </p>
      <div>
        <Button onClick={() => setMarking(true)}>Give it</Button>
      </div>
      {marking && <RedeemedDialog e={e} onClose={() => setMarking(false)} />}
    </div>
  );
}

export function RedeemedDialog({ e, onClose }: { e: LedgerEntry; onClose(): void }) {
  const { rel, memberName } = useRel();
  const snack = useSnackbar();
  const mark = useMarkRedeemed(rel.id);
  const [note, setNote] = useState("");
  const who = memberName(e.userId);
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Redeem “${e.note}”`}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button
            busy={mark.isPending}
            onClick={() =>
              mark.mutate(
                { id: e.id, note: note.trim() || null },
                {
                  onSuccess: () => {
                    onClose();
                    snack("Redeemed");
                  },
                  onError: (x) => snack(errorMessage(x)),
                },
              )
            }
          >
            Redeemed
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p>
          {who} spent {-e.delta} points on this. Mark it once you've given it, and {who} is told.
          {e.consequenceTitle && ` ${e.consequenceTitle} is excused then, with no penalty.`}
        </p>
        <TextField label={`Note to ${who} (optional)`} value={note} onChange={(x) => setNote(x.target.value)} maxLength={500} />
      </div>
    </Dialog>
  );
}

/**
 * A task a submissive suggested for themselves, as a sentence card for the Dominant: what it is and how often, then
 * Approve, Change (the editor, which approves on save) and Decline with an optional line back.
 */
/** `onPage`: on the task's own page, which already names the task and whose it is, so the line just says it's a suggestion. */
export function SuggestionCard({ t, onPage = false }: { t: Task; onPage?: boolean }) {
  const { rel, memberName } = useRel();
  const snack = useSnackbar();
  const navigate = useNavigate();
  const openTaskForm = useOpenTaskForm();
  const decide = useDecideSuggestion(rel.id);
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const who = memberName(t.createdBy);
  const answer = (approve: boolean) =>
    decide.mutate(
      { id: t.id, approve, note: approve ? null : note.trim() || null },
      {
        onSuccess: () => (setDeclining(false), snack(approve ? `Approved: ${t.title}` : `Declined: ${t.title}`)),
        onError: (e) => snack(errorMessage(e)),
      },
    );
  const when = `${t.summary.charAt(0).toLowerCase()}${t.summary.slice(1)}${t.dueTime ? ` by ${fmtClock(t.dueTime)}` : ""}`;
  return (
    <article className="flex flex-col gap-3">
      {onPage ? (
        <p className="flex items-center gap-3 text-body-large text-on-surface">
          <Diamond state="waiting" />
          Suggested {ago(t.createdAt)}.
        </p>
      ) : (
        <p className="text-body-large text-on-surface">
          {isWarm ? "Suggested" : `${who} suggested`}{" "}
          <Link to="/tasks/$taskId" params={{ taskId: t.id }} className="font-medium hover:underline">
            {t.title}
          </Link>
          , {when}.{!isWarm && <span className="text-body-medium text-on-surface-variant"> {ago(t.createdAt)}</span>}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button busy={decide.isPending && !declining} onClick={() => answer(true)}>
          Approve
        </Button>
        <Button variant="outlined" disabled={decide.isPending} onClick={() => openTaskForm({ id: t.id })}>
          Change
        </Button>
        <Button variant="text" className="-mr-2 ml-auto px-2!" disabled={decide.isPending} onClick={() => setDeclining(true)}>
          Decline
        </Button>
      </div>
      {declining && (
        <Dialog
          open
          onClose={() => setDeclining(false)}
          title={`Decline “${t.title}”`}
          actions={
            <>
              <Button variant="text" onClick={() => setDeclining(false)}>
                Cancel
              </Button>
              <Button busy={decide.isPending} onClick={() => answer(false)}>
                Decline
              </Button>
            </>
          }
        >
          <TextField label={`Note to ${who} (optional)`} value={note} onChange={(x) => setNote(x.target.value)} maxLength={500} />
        </Dialog>
      )}
    </article>
  );
}
