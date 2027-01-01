import { NoteScreen } from "../screens/NoteScreen";

export function NoteEditorPage({ noteId, kind }: { noteId: string; kind: "note" | "journal" }) {
  return <NoteScreen noteId={noteId} kind={kind} />;
}
