import { NotesScreen } from "../screens/NotesScreen";
import { Suspense, lazy } from "react";
import { Loading } from "../components/ui";
import { fmtDate, localDateOf } from "../lib/dates";
import { importPage } from "../lib/staleBuild";
import { useMediaQuery } from "../lib/useMediaQuery";

const NoteEditorPage = lazy(importPage(() => import("./NoteEditor").then((m) => ({ default: m.NoteEditorPage }))));

/** Wide screens show notes as a list beside the open note, as in the desktop mockup. */
const SPLIT = "(min-width: 1024px)";

/** A note's address: on wide screens the list stays beside it; on phones it's a page of its own. */
export function NoteRoutePage({ noteId }: { noteId: string }) {
  const split = useMediaQuery(SPLIT);
  return split ? (
    <NotesPage kind="note" selected={noteId} />
  ) : (
    <Suspense fallback={<Loading />}>
      <NoteEditorPage noteId={noteId} kind="note" />
    </Suspense>
  );
}

/** "today", "yesterday", or a short date. */
export function dayWord(iso: string) {
  const d = localDateOf(new Date(iso));
  if (d === localDateOf(new Date())) return "today";
  if (d === localDateOf(new Date(Date.now() - 86_400_000))) return "yesterday";
  return fmtDate(d, { month: "short", day: "numeric" });
}

/** Plain-text preview of a Markdown body. */
export function excerpt(md: string, max = 160): string {
  const text = md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(#{1,6}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d+\.\s+)/gm, "")
    .replace(/[*_~`]/g, "")
    // Keep line breaks visible so lists and headings don't run together.
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" · ");
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

export function NotesPage({ kind, selected }: { kind: "note" | "journal"; selected?: string }) {
  return <NotesScreen kind={kind} selected={selected} />;
}
