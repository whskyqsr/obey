/**
 * Round 3's scene cards on Today (board 026): the morning-after check-in and the others' aftercare plans, as Needs you
 * cards. Tapping a mood sends it; "Add a note" opens the check-in panel for a note too.
 */
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAftercareDone, useSceneCheck } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { AftercarePlan, Scene } from "../api/types";
import { Icon, useSnackbar } from "../components/ui";
import { GhostButton, NeedsCard, RowButton, TextAction } from "../components/kit";
import { Avatar } from "../components/Avatar";
import { MOOD_LABELS } from "../components/Mood";
import { useRel } from "../lib/relationship";
import { CheckPanel } from "./ScenesScreen";

export function SceneTodayCards({ fresh, theirs, check, when }: { fresh?: Scene; theirs: AftercarePlan[]; check?: Scene; when(s: Scene): string }) {
  const { rel, memberName, partners } = useRel();
  const snack = useSnackbar();
  const done = useAftercareDone(rel.id);
  const send = useSceneCheck(rel.id);
  const navigate = useNavigate();
  const [noting, setNoting] = useState(false);
  const other = partners[0];
  const likes = (p: AftercarePlan) => [p.needs.join(", "), p.note].filter(Boolean).join(". ");
  return (
    <div className="flex flex-col gap-3 px-4 pb-4 md:px-6">
      {check && (
        <NeedsCard
          name={other ? other.displayName : "Fealty"}
          meta="Morning after"
          avatar={other ? <Avatar userId={other.userId} name={other.displayName} version={other.avatarVersion ?? null} size={28} /> : <Icon name="info" className="text-primary" />}
        >
          <p className="text-row text-on-surface">How are you feeling after {when(check)}?</p>
          <div role="group" aria-label="How you feel" className="flex flex-wrap gap-2">
            {[...MOOD_LABELS].reverse().map((label, i) => {
              const mood = 5 - i;
              const onClick = () => send.mutate({ id: check.id, mood, note: "" }, { onSuccess: () => snack("Saved with the scene"), onError: (e) => snack(errorMessage(e)) });
              return mood === 4 ? (
                <RowButton key={label} busy={send.isPending} onClick={onClick}>{label}</RowButton>
              ) : (
                <GhostButton key={label} disabled={send.isPending} onClick={onClick}>{label}</GhostButton>
              );
            })}
          </div>
          <div>
            <TextAction onClick={() => setNoting(true)}>Add a note</TextAction>
          </div>
        </NeedsCard>
      )}
      {fresh && theirs.length > 0 && (
        <NeedsCard name="Fealty" avatar={<Icon name="info" className="text-primary" />}>
          {theirs.map((p) => (
            <p key={p.userId} className="text-row whitespace-pre-wrap text-on-surface">
              {memberName(p.userId)}’s aftercare plan: {likes(p)}
            </p>
          ))}
          <div className="flex flex-wrap gap-2">
            <RowButton onClick={() => navigate({ to: "/scenes/$sceneId", params: { sceneId: fresh.id } })}>Open</RowButton>
            <GhostButton busy={done.isPending} onClick={() => done.mutate(fresh.id, { onError: (e) => snack(errorMessage(e)) })}>Done</GhostButton>
          </div>
        </NeedsCard>
      )}
      {noting && check && <CheckPanel s={check} onClose={() => setNoting(false)} />}
    </div>
  );
}
