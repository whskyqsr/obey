import { useState } from "react";
import { useLedger, useRedeemReward } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { Reward } from "../api/types";
import {
  Button,
  
  Dialog,
  
  ErrorBox,
  
  
  Loading,
  
  
  
  
  cx,
  useSnackbar,
} from "../components/ui";
import { ago, fmtDateTime } from "../lib/dates";
import { useTodayOccurrences } from "../lib/today";
import { useAskWho } from "../components/CurfewStrip";
import { useRel } from "../lib/relationship";
import { RewardsScreen } from "../screens/RewardsScreen";

export function RewardsPage() {
  return <RewardsScreen />;
}

/** A "get out of a consequence" reward: the sub picks which of their consequences it's for. */
export function LetOffDialog({ reward, onClose }: { reward: Reward; onClose(): void }) {
  const { rel, me } = useRel();
  const snack = useSnackbar();
  const redeem = useRedeemReward(rel.id);
  const occ = useTodayOccurrences();
  const who = useAskWho();
  const mine = (occ.data ?? []).filter((o) => o.consequence && o.assigneeId === me.user.id && (o.status === "pending" || o.status === "missed"));
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <Dialog
      open
      onClose={onClose}
      title={reward.title}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button
            busy={redeem.isPending}
            disabled={!picked}
            onClick={() =>
              picked &&
              redeem.mutate(
                { id: reward.id, consequenceOccurrenceId: picked },
                {
                  onSuccess: () => {
                    onClose();
                    snack(`Spent ${reward.cost} points. ${who} has been told.`);
                  },
                  onError: (e) => snack(errorMessage(e)),
                },
              )
            }
          >
            Spend {reward.cost} pts
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {mine.length ? (
          <>
            <p>Which consequence is it for?</p>
            <div className="flex flex-col gap-1">
              {mine.map((o) => (
                <label key={o.id} className="state-layer flex cursor-pointer items-center gap-3 rounded-md px-2 py-2">
                  <input type="radio" name="letoff" checked={picked === o.id} onChange={() => setPicked(o.id)} className="size-5 accent-primary" />
                  <div className="min-w-0 flex-1">
                    <div className="text-body-large text-on-surface">{o.title}</div>
                    <div className="text-body-medium text-on-surface-variant">{o.status === "missed" ? "Missed" : `Due ${fmtDateTime(o.dueAt)}`}</div>
                  </div>
                </label>
              ))}
            </div>
            <p className="text-body-small">It's excused once {who} marks the reward redeemed. Until then it stays on your list.</p>
          </>
        ) : (
          <p>You don't have a consequence to get out of right now.</p>
        )}
      </div>
    </Dialog>
  );
}

/** Points in and out, newest first: what for, when, and the change. */
export function History({ ledger }: { ledger: ReturnType<typeof useLedger> }) {
  const { memberName, me, isDom } = useRel();
  const domName = useAskWho();
  if (ledger.isLoading) return <Loading />;
  if (ledger.error) return <ErrorBox error={ledger.error} />;
  if (ledger.data && !ledger.data.length) return <p className="text-body-medium text-on-surface-variant">No points yet.</p>;
  return (
    <div className="flex flex-col divide-y divide-outline-variant">
      {ledger.data?.map((e) => (
        <div key={e.id} className="flex items-start gap-3 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-body-large text-on-surface">{e.note || e.kind}</div>
            <div className="text-body-small text-on-surface-variant">
              {[
                e.userId === me.user.id ? null : memberName(e.userId),
                ago(e.createdAt),
                e.createdBy && e.createdBy !== e.userId ? `by ${e.createdBy === me.user.id ? "you" : memberName(e.createdBy)}` : null,
                e.kind === "redemption"
                  ? e.redeemedAt
                    ? `redeemed${e.consequenceTitle ? `, ${e.consequenceTitle} excused` : ""}`
                    : `waiting on ${isDom ? "you" : domName}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
            {e.redeemNote && <div className="text-body-medium text-on-surface-variant italic">“{e.redeemNote}”</div>}
          </div>
          <div className={cx("text-body-medium tabular-nums", e.delta >= 0 ? "text-on-surface-variant" : "text-error")}>
            {e.delta > 0 ? `+${e.delta}` : e.delta}
          </div>
        </div>
      ))}
    </div>
  );
}
