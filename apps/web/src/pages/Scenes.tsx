
import {
  useAddSceneComment,
  
  
  useDeleteSceneComment,
  useSceneComments,
  
  
} from "../api/hooks";
import { errorMessage } from "../api/client";
import type { Scene } from "../api/types";
import { CommentThread } from "../components/Comments";
import { useSnackbar } from "../components/ui";
import { useRel } from "../lib/relationship";
import { AftercareScreen, SceneScreen, ScenesScreen } from "../screens/ScenesScreen";

type Safeword = Scene["safeword"];

/** "Yellow called" / "Red called", or nothing: in the accent, as text. */
export function SafewordBadge({ safeword }: { safeword: Safeword }) {
  if (safeword === "none") return null;
  return <span className="text-label-large text-primary">{safeword === "red" ? "Red" : "Yellow"} called</span>;
}

/** Mockup 77: your aftercare plan at the top, then each scene on a hairline. */
export function ScenesPage() {
  return <ScenesScreen />;
}

/** Mockup 21: the scene, your side, the others' (hidden until you share yours) and the morning after. */
export function ScenePage({ sceneId }: { sceneId: string }) {
  return <SceneScreen sceneId={sceneId} />;
}

export function SceneComments({ sceneId }: { sceneId: string }) {
  const { rel } = useRel();
  const snack = useSnackbar();
  const comments = useSceneComments(rel.id, sceneId);
  const add = useAddSceneComment(rel.id);
  const del = useDeleteSceneComment(rel.id);
  const list = comments.data ?? [];
  return (
    <section className="flex flex-col gap-3" aria-label="Comments">
      <h2 className="eyebrow">Comments{list.length > 0 && ` · ${list.length}`}</h2>
      <CommentThread
        list={list}
        open
        adding={add.isPending}
        onAdd={(body, done) => add.mutate({ sceneId, body }, { onSuccess: done, onError: (e) => snack(errorMessage(e)) })}
        onDelete={(c) => del.mutate(c, { onError: (e) => snack(errorMessage(e)) })}
      />
    </section>
  );
}

/** What each person needs afterwards, on hairlines; everyone edits only their own. */
export function AftercarePage() {
  return <AftercareScreen />;
}

