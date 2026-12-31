import { useState } from "react";
import { useAcceptPause, useEndPause, useStartPause } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { DynamicPause, Relationship } from "../api/types";
import { useReadOnly, useRel } from "../lib/relationship";
import { Button, Dialog, Icon, useSnackbar } from "./ui";
import { GhostButton, RowButton, useAsk } from "./kit";
import { isWarm } from "../lib/design";

/** "Mon, Nov 30" */
export const fmtPauseStart = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

/** Who answers a submissive's ask: the one Dominant by name, or "a Dominant". */
function answerer(rel: Relationship, myId: string, memberName: (id: string) => string) {
  const doms = rel.members.filter((m) => m.userId !== myId && (m.role === "dominant" || m.role === "switch"));
  return doms.length === 1 ? memberName(doms[0]!.userId) : "a Dominant";
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The Dynamic page's line for pausing: what's going on, or the way to start. */
export function pauseRow(pause: DynamicPause | null, myId: string, memberName: (id: string | null) => string) {
  if (!pause) return { headline: "Pause the dynamic", supporting: undefined };
  if (pause.status === "active") return { headline: "Paused", supporting: `Since ${fmtPauseStart(pause.startedAt!)}` };
  return {
    headline: "Pause asked for",
    supporting: pause.requestedBy === myId ? "Waiting for an answer" : `${memberName(pause.requestedBy)} asked; answer on Today`,
  };
}

/** Pausing (a Dominant, or someone on their own) or asking to (a submissive). */
export function PauseDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const { rel, me, isDom, solo, memberName } = useRel();
  const start = useStartPause(rel.id);
  const snack = useSnackbar();
  const stops = `Tasks, rituals, check-ins and curfews stop until ${solo ? "you resume" : "one of you resumes"}. Nothing due meanwhile counts as missed.`;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      sheetOnMobile={false}
      title={isDom ? "Pause the dynamic?" : "Ask to pause the dynamic?"}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="text"
            busy={start.isPending}
            onClick={() =>
              start.mutate(undefined, {
                onSuccess: () => (onClose(), snack(isDom ? "Paused" : "Asked")),
                onError: (e) => snack(errorMessage(e)),
              })
            }
          >
            {isDom ? "Pause" : "Ask"}
          </Button>
        </>
      }
    >
      {isDom ? stops : `${cap(answerer(rel, me.user.id, memberName))} has to agree first. ${stops}`}
    </Dialog>
  );
}

/** Resuming a pause that's on, or taking back your ask. */
export function EndPauseDialog({ open, onClose, pause }: { open: boolean; onClose(): void; pause: DynamicPause }) {
  const { rel, me, solo, memberName } = useRel();
  const end = useEndPause(rel.id);
  const snack = useSnackbar();
  const active = pause.status === "active";
  const others = rel.members.filter((m) => m.userId !== me.user.id);
  const told = others.length === 1 ? ` ${memberName(others[0]!.userId)} gets a notification.` : others.length ? " Everyone gets a notification." : "";
  return (
    <Dialog
      open={open}
      onClose={onClose}
      sheetOnMobile={false}
      title={active ? "Resume the dynamic?" : "Take back your request?"}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            {active ? "Keep paused" : "Keep asking"}
          </Button>
          <Button
            variant="text"
            busy={end.isPending}
            onClick={() =>
              end.mutate(undefined, {
                onSuccess: () => (onClose(), snack(active ? "Resumed" : "Request taken back")),
                onError: (e) => snack(errorMessage(e)),
              })
            }
          >
            {active ? "Resume" : "Take back"}
          </Button>
        </>
      }
    >
      {active ? `Tasks pick up from now.${solo ? "" : told}` : `${cap(answerer(rel, me.user.id, memberName))} won't be asked any more.`}
    </Dialog>
  );
}


/** On Today: the dynamic is paused, with the way to resume; an ask to answer; or your ask, waiting. */
export function PauseCard() {
  return isWarm ? <WarmPauseCard /> : <LettersPauseCard />;
}

/** "Dec 30" */
const shortDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** Round 3 (board 108): a dark card on Today while paused, with the reason and Resume; a Dominant's ask to answer. */
function WarmPauseCard() {
  const { rel, me, isDom, memberName } = useRel();
  const readOnly = useReadOnly();
  const accept = useAcceptPause(rel.id);
  const end = useEndPause(rel.id);
  const snack = useSnackbar();
  const [ask, askEl] = useAsk();
  const pause = rel.pause;
  if (!pause || readOnly) return null;
  const mine = pause.requestedBy === me.user.id;
  const reason = pause.reason && <div className="text-row-sub opacity-80">“{pause.reason}”</div>;
  const fail = (e: unknown) => snack(errorMessage(e));

  if (pause.status === "asked" && !mine) {
    if (!isDom) return null;
    return (
      <div className="px-4 pb-4 md:px-6">
        <div className="flex flex-col gap-3 rounded-lg bg-surface-container-lowest p-4 ring-1 ring-outline-variant">
          <div>
            <div className="text-row text-on-surface">{memberName(pause.requestedBy)} asked to pause the dynamic</div>
            {pause.reason && <div className="text-row-sub text-outline">“{pause.reason}”</div>}
          </div>
          <div className="flex gap-2">
            <RowButton busy={accept.isPending} onClick={() => accept.mutate(undefined, { onSuccess: () => snack("Paused"), onError: fail })}>
              Pause
            </RowButton>
            <GhostButton busy={end.isPending} onClick={() => end.mutate(undefined, { onError: fail })}>
              Decline
            </GhostButton>
          </div>
        </div>
      </div>
    );
  }

  const active = pause.status === "active";
  const by = pause.requestedBy === me.user.id ? "you" : memberName(pause.requestedBy);
  return (
    <div className="px-4 pb-4 md:px-6">
      <div className="flex gap-3 rounded-lg bg-inverse-surface p-4 text-inverse-on-surface">
        <Icon name="pause" className="shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <div className="text-row font-semibold">
            {active ? `Paused by ${by} since ${shortDay(pause.startedAt!)}.` : `Waiting for ${answerer(rel, me.user.id, memberName)} to agree to a pause.`}
          </div>
          {reason}
          <div className="mt-2">
            {active ? (
              <RowButton
                busy={end.isPending}
                onClick={() =>
                  ask({ title: "Resume the dynamic?", action: "Resume" }, () => end.mutate(undefined, { onSuccess: () => snack("Resumed"), onError: fail }))
                }
              >
                Resume
              </RowButton>
            ) : (
              <RowButton busy={end.isPending} onClick={() => end.mutate(undefined, { onSuccess: () => snack("Request taken back"), onError: fail })}>
                Take back
              </RowButton>
            )}
          </div>
        </div>
      </div>
      {askEl}
    </div>
  );
}

function LettersPauseCard() {
  const { rel, me, isDom, memberName } = useRel();
  const readOnly = useReadOnly();
  const accept = useAcceptPause(rel.id);
  const decline = useEndPause(rel.id);
  const snack = useSnackbar();
  const [ending, setEnding] = useState(false);
  const pause = rel.pause;
  if (!pause || readOnly) return null;
  const mine = pause.requestedBy === me.user.id;

  if (pause.status === "asked" && !mine) {
    if (!isDom) return null;
    return (
      <div className="px-4 pb-4 md:px-6">
        <div className="flex flex-col gap-2 rounded-md border border-primary bg-surface-container-lowest px-5 py-4 text-on-surface">
          <div className="text-title-medium">{memberName(pause.requestedBy)} asked to pause the dynamic</div>
          <p className="text-body-medium">Tasks, rituals, check-ins and curfews stop until one of you resumes.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button busy={accept.isPending} onClick={() => accept.mutate(undefined, { onSuccess: () => snack("Paused"), onError: (e) => snack(errorMessage(e)) })}>
              Pause
            </Button>
            <Button
              variant="text"
              className="text-on-surface-variant"
              busy={decline.isPending}
              onClick={() => decline.mutate(undefined, { onError: (e) => snack(errorMessage(e)) })}
            >
              Decline
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const active = pause.status === "active";
  return (
    <div className="px-4 pb-4 md:px-6">
      <div className="flex items-center gap-3 border-l-2 border-primary py-1 pl-4 text-on-surface">
        <Icon name="pause" className="shrink-0" />
        <div className="min-w-0 flex-1 text-title-small">
          {active ? `Paused since ${fmtPauseStart(pause.startedAt!)}` : `Waiting for ${answerer(rel, me.user.id, memberName)} to agree to a pause`}
        </div>
        <Button variant="text" className="shrink-0" onClick={() => setEnding(true)}>
          {active ? "Resume" : "Take back"}
        </Button>
      </div>
      <EndPauseDialog open={ending} onClose={() => setEnding(false)} pause={pause} />
    </div>
  );
}
