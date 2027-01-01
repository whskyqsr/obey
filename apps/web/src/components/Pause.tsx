import { useAcceptPause, useEndPause } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { Relationship } from "../api/types";
import { useReadOnly, useRel } from "../lib/relationship";
import { Icon, useSnackbar } from "./ui";
import { GhostButton, RowButton, useAsk } from "./kit";

/** "Mon, Nov 30" */
export const fmtPauseStart = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

/** Who answers a submissive's ask: the one Dominant by name, or "a Dominant". */
function answerer(rel: Relationship, myId: string, memberName: (id: string) => string) {
  const doms = rel.members.filter((m) => m.userId !== myId && (m.role === "dominant" || m.role === "switch"));
  return doms.length === 1 ? memberName(doms[0]!.userId) : "a Dominant";
}

/** On Today: the dynamic is paused, with the way to resume; an ask to answer; or your ask, waiting. */
export function PauseCard() {
  return <WarmPauseCard />;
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

