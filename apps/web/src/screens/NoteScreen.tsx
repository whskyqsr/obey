/**
 * One note or journal entry, round 3 (boards 079, 080, 082). A note is a page you write on, saved as you go, with its
 * history and settings in the header. A journal entry opens for reading (with replies); writing one is a page with a
 * close button and Save, the five moods, the text and whether your partner can read it.
 *
 * `inline` is the desktop pane beside the list (board 124): no page header, the tools sit at the top of the card.
 */
import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { keys, useDeleteLibraryItem, useLibrary, useNoteRevisions, useSaveLibraryItem } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { Note, NoteInput, NoteRevision } from "../api/types";
import { ErrorBox, Icon, IconButton, Loading, OverflowMenu, PageHeader, cx, useSnackbar } from "../components/ui";
import { Field, ListRow, Panel, PrimaryButton, RowButton, Rows, SwitchRow, SwitchRows, TextAction, TextInput, useAsk } from "../components/kit";
import { NoteComments } from "../components/Comments";
import { MOOD_LABELS } from "../components/Mood";
import { dayWord, excerpt } from "../pages/Notes";
import { fmtDate, localDateOf } from "../lib/dates";
import { importPage } from "../lib/staleBuild";
import { useRel } from "../lib/relationship";
import { useBack } from "../lib/useBack";

const MarkdownEditor = lazy(importPage(() => import("../components/MarkdownEditor").then((m) => ({ default: m.MarkdownEditor }))));

/** A new note that got its id while being written keeps its editor (and cursor) when the address changes to that id. */
const adopted = new Map<string, string>();
const SAVE_AFTER_MS = 800;
const MOOD_ICONS = ["sentiment_extremely_dissatisfied", "sentiment_dissatisfied", "sentiment_neutral", "sentiment_satisfied", "sentiment_very_satisfied"];

export function NoteScreen({ noteId, kind, inline }: { noteId: string; kind: "note" | "journal"; inline?: boolean }) {
  const { rel } = useRel();
  const notes = useLibrary(rel.id, "notes");
  const isNew = noteId === "new";
  const note = notes.data?.find((n) => n.id === noteId);
  if (!isNew && notes.isLoading) return <Loading />;
  if (!isNew && notes.error) return <ErrorBox error={notes.error} onRetry={() => notes.refetch()} />;
  if (!isNew && !note && !adopted.has(noteId)) return <ErrorBox error="That note doesn't exist any more." />;
  const k = note?.kind ?? kind;
  if (k === "note") return <NotePage key={adopted.get(noteId) ?? noteId} note={note} inline={inline} />;
  return <JournalEntry key={noteId} note={note} inline={inline} />;
}

/** The page's top: on phones the shared header (with its back arrow), beside the list a plain row of tools. */
function Top({ inline, eyebrow, title, tools }: { inline?: boolean; eyebrow?: ReactNode; title: ReactNode; tools?: ReactNode }) {
  if (!inline) return <PageHeader eyebrow={eyebrow} title={title} tools={tools} />;
  return (
    <div className="pt-4 pb-2">
      <div className="flex min-h-10 items-center gap-1">
        <div className="min-w-0 flex-1 text-row-sub text-outline">{eyebrow}</div>
        {tools}
      </div>
      <div className="mt-1 font-serif text-page-title text-on-surface">{title}</div>
    </div>
  );
}

// ---------- Notes

function NotePage({ note, inline }: { note?: Note; inline?: boolean }) {
  const { rel, me, isDom } = useRel();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const save = useSaveLibraryItem(rel.id, "notes");
  const del = useDeleteLibraryItem(rel.id, "notes");
  const qc = useQueryClient();
  const [ask, askEl] = useAsk();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const canEdit = !note || note.canEdit;
  const isAuthor = !note || note.authorId === me.user.id;
  const sub = rel.members.find((m) => m.role === "submissive");

  const [form, setForm] = useState<NoteInput>(() => ({
    kind: "note",
    title: note?.title ?? "",
    bodyMd: note?.bodyMd ?? "",
    visibility: note?.visibility ?? "shared",
    tags: note?.tags ?? [],
    pinned: note?.pinned ?? false,
    mood: null,
    subCanEdit: note?.subCanEdit ?? false,
  }));
  // Saving as you go: changes wait a moment after the last keystroke, then go up one save at a time.
  const id = useRef(note?.id);
  const latest = useRef(form);
  const dirty = useRef(false);
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const flush = async () => {
    clearTimeout(timer.current);
    if (!dirty.current || inFlight.current) return;
    const input = latest.current;
    if (!id.current && !input.title.trim() && !input.bodyMd.trim()) return;
    dirty.current = false;
    inFlight.current = true;
    setStatus("saving");
    try {
      const saved = await save.mutateAsync({ id: id.current, input: { ...input, title: input.title.trim() } });
      if (!id.current && saved?.id) {
        id.current = saved.id;
        adopted.set(saved.id, "new");
        qc.setQueryData<Note[]>(keys.library(rel.id, "notes"), (list) => (list && !list.some((n) => n.id === saved.id) ? [saved as Note, ...list] : list));
        void navigate({ to: "/notes/$noteId", params: { noteId: saved.id }, replace: true });
      }
      setStatus("saved");
    } catch (e) {
      dirty.current = true;
      setStatus("failed");
      snack(errorMessage(e));
    } finally {
      inFlight.current = false;
    }
    if (dirty.current) schedule();
  };
  const schedule = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
  };
  const set = (patch: Partial<NoteInput>) => {
    const cur = latest.current;
    if ((Object.keys(patch) as (keyof NoteInput)[]).every((k) => JSON.stringify(patch[k]) === JSON.stringify(cur[k]))) return;
    const next = { ...cur, ...patch };
    latest.current = next;
    setForm(next);
    dirty.current = true;
    schedule();
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => void flushRef.current(), []);
  useEffect(() => {
    const onHide = () => void flushRef.current();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  const saved = status === "saving" ? "Saving" : status === "failed" ? "Not saved yet" : null;
  // "Shared · Ideas" over the title (board 079), then who else can change it.
  const eyebrow = [
    form.visibility === "private" ? "Private" : "Shared",
    ...form.tags,
    form.visibility === "shared" && form.subCanEdit && isAuthor && sub && sub.userId !== me.user.id ? `${sub.displayName} can edit` : null,
    !isAuthor && !canEdit ? "Read only" : null,
    saved,
  ]
    .filter(Boolean)
    .join(" · ");

  const menu = [
    ...(canEdit ? [{ label: "Tags", icon: "sell", onClick: () => setTagsOpen(true) }] : []),
    ...(isAuthor && note ? [{ label: form.pinned ? "Unpin" : "Pin to the top", icon: "push_pin", onClick: () => set({ pinned: !form.pinned }) }] : []),
    ...(isAuthor
      ? [
          form.visibility === "shared"
            ? { label: "Make private", icon: "lock", onClick: () => set({ visibility: "private", subCanEdit: false }) }
            : { label: "Share", icon: "group", onClick: () => set({ visibility: "shared" }) },
        ]
      : []),
    ...(isAuthor && isDom && sub && form.visibility === "shared"
      ? [
          form.subCanEdit
            ? { label: `Stop ${sub.displayName} editing`, icon: "edit_off", onClick: () => set({ subCanEdit: false }) }
            : { label: `Let ${sub.displayName} edit`, icon: "edit", onClick: () => set({ subCanEdit: true }) },
        ]
      : []),
    ...(isAuthor && note
      ? [
          {
            label: "Delete",
            icon: "delete",
            danger: true,
            onClick: () =>
              ask({ title: "Delete this note?", action: "Delete", danger: true }, () => {
                clearTimeout(timer.current);
                dirty.current = false;
                del.mutate(note.id, {
                  onSuccess: () => {
                    snack("Note deleted");
                    void navigate({ to: "/notes", replace: true });
                  },
                  onError: (e) => snack(errorMessage(e)),
                });
              }),
          },
        ]
      : []),
  ];

  return (
    <div className={cx("pb-6", !inline && "lg:max-w-3xl")}>
      <Top
        inline={inline}
        eyebrow={<span className="text-primary">{eyebrow}</span>}
        title={
          <textarea
            value={form.title}
            onChange={(e) => set({ title: e.target.value.replace(/\n/g, " ") })}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              (e.currentTarget.closest("[data-note]")?.querySelector(".ProseMirror") as HTMLElement | null)?.focus();
            }}
            autoFocus={!note}
            placeholder="Title"
            maxLength={200}
            rows={1}
            readOnly={!canEdit}
            aria-label="Title"
            className="field-sizing-content block w-full resize-none bg-transparent outline-none placeholder:text-outline"
          />
        }
        tools={
          <>
            {note && note.revisionCount > 0 && <IconButton icon="history" label="Edit history" onClick={() => setHistoryOpen(true)} />}
            {menu.length > 0 && <OverflowMenu items={menu} />}
          </>
        }
      />
      <div data-note className={cx("text-on-surface", !inline && "mx-4 md:mx-6")}>
        <Suspense fallback={<Loading />}>
          <MarkdownEditor value={form.bodyMd} onChange={(bodyMd) => set({ bodyMd })} editable={canEdit} placeholder="Write something" letters />
        </Suspense>
      </div>
      {note && historyOpen && <HistoryPanel note={note} onClose={() => setHistoryOpen(false)} />}
      {tagsOpen && <TagsPanel tags={form.tags} onChange={(tags) => set({ tags })} onClose={() => setTagsOpen(false)} />}
      {askEl}
    </div>
  );
}

/** A note's earlier versions (board 080): who replaced each and when; tap one to read it. */
function HistoryPanel({ note, onClose }: { note: Note; onClose(): void }) {
  const { me, memberName } = useRel();
  const revisions = useNoteRevisions(note.id, note.revisionCount, true);
  const [reading, setReading] = useState<NoteRevision | null>(null);
  const who = (id: string) => (id === me.user.id ? "You" : memberName(id));
  const when = (iso: string) => `${dayWord(iso)} ${new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  return (
    <Panel open onClose={reading ? () => setReading(null) : onClose} title={reading ? `${who(reading.editorId)}, ${when(reading.createdAt)}` : "Edit history"}>
      {revisions.isLoading && <Loading />}
      {revisions.error && <ErrorBox error={revisions.error} onRetry={() => revisions.refetch()} />}
      {reading ? (
        <>
          {reading.title && <div className="font-serif text-panel-title text-on-surface">{reading.title}</div>}
          <div className="text-on-surface [&_.prose-m3]:text-row">
            <Suspense fallback={<Loading />}>
              <MarkdownEditor value={reading.bodyMd} onChange={() => {}} editable={false} bare />
            </Suspense>
          </div>
          <TextAction onClick={() => setReading(null)}>All versions</TextAction>
        </>
      ) : (
        !!revisions.data?.length && (
          <Rows>
            {revisions.data.map((r) => (
              <ListRow key={r.id} title={`${who(r.editorId)}, ${when(r.createdAt)}`} sub={excerpt(r.bodyMd, 80) || r.title || "Empty"} onClick={() => setReading(r)} />
            ))}
          </Rows>
        )
      )}
    </Panel>
  );
}

function TagsPanel({ tags, onChange, onClose }: { tags: string[]; onChange(tags: string[]): void; onClose(): void }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const t = draft.trim().replace(/^#/, "").slice(0, 40);
    if (t && !tags.includes(t) && tags.length < 20) onChange([...tags, t]);
    setDraft("");
  };
  return (
    <Panel open onClose={onClose} title="Tags" footer={<PrimaryButton onClick={onClose}>Done</PrimaryButton>}>
      {tags.length > 0 && (
        <Rows>
          {tags.map((t) => (
            <ListRow key={t} title={t} trailing={<IconButton icon="close" label={`Remove ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))} />} />
          ))}
        </Rows>
      )}
      <form
        className="contents"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Field label="New tag">
          <TextInput value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={40} placeholder="Ideas" />
        </Field>
        <RowButton type="submit" disabled={!draft.trim()}>
          Add
        </RowButton>
      </form>
    </Panel>
  );
}

// ---------- Journal

function JournalEntry({ note, inline }: { note?: Note; inline?: boolean }) {
  const { rel, me, memberName } = useRel();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const del = useDeleteLibraryItem(rel.id, "notes");
  const [ask, askEl] = useAsk();
  const [editing, setEditing] = useState(!note);
  if (editing) return <JournalWrite note={note} onDone={() => setEditing(false)} />;
  const n = note!;
  const mine = n.authorId === me.user.id;
  const day = fmtDate(localDateOf(new Date(n.createdAt)), { weekday: "short", month: "short", day: "numeric" });
  const meta = [
    n.mood ? MOOD_LABELS[n.mood - 1] : null,
    mine ? null : memberName(n.authorId),
    n.visibility === "private" ? "Private" : null,
    `written ${new Date(n.createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`,
    ...n.tags,
  ]
    .filter(Boolean)
    .join(" · ");
  const remove = () =>
    ask({ title: "Delete this entry?", action: "Delete", danger: true }, () =>
      del.mutate(n.id, {
        onSuccess: () => {
          snack("Entry deleted");
          void navigate({ to: "/journal", replace: true });
        },
        onError: (e) => snack(errorMessage(e)),
      }),
    );
  return (
    <div className={cx("pb-6", !inline && "lg:max-w-3xl")}>
      <Top
        inline={inline}
        eyebrow={meta}
        title={n.title && n.title !== "Untitled" ? n.title : day}
        tools={
          <>
            {n.canEdit && <IconButton icon="edit" label="Edit" onClick={() => (inline ? void navigate({ to: "/journal/$noteId", params: { noteId: n.id } }) : setEditing(true))} />}
            {mine && <OverflowMenu items={[{ label: "Delete", icon: "delete", danger: true, onClick: remove }]} />}
          </>
        }
      />
      <div className={cx("text-on-surface [&_.prose-m3]:text-row", !inline && "mx-4 md:mx-6")}>
        <Suspense fallback={<Loading />}>
          <MarkdownEditor value={n.bodyMd} onChange={() => {}} editable={false} bare />
        </Suspense>
        {n.visibility === "shared" && (
          <div className="mt-6">
            <NoteComments note={n} />
          </div>
        )}
      </div>
      {askEl}
    </div>
  );
}

/** Writing an entry (board 082): close and Save on top, the day, five moods, the text, then who can read it. */
function JournalWrite({ note, onDone }: { note?: Note; onDone(): void }) {
  const { rel, me, partners } = useRel();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const save = useSaveLibraryItem(rel.id, "notes");
  const [ask, askEl] = useAsk();
  const back = useBack(() => void navigate({ to: "/journal" }));
  const [tagsOpen, setTagsOpen] = useState(false);
  const isAuthor = !note || note.authorId === me.user.id;
  const [form, setForm] = useState<NoteInput>(() => ({
    kind: "journal",
    title: note?.title ?? "",
    bodyMd: note?.bodyMd ?? "",
    visibility: note?.visibility ?? "shared",
    tags: note?.tags ?? [],
    pinned: note?.pinned ?? false,
    mood: note?.mood ?? null,
    subCanEdit: note?.subCanEdit ?? false,
  }));
  const [dirty, setDirty] = useState(false);
  const set = (patch: Partial<NoteInput>) => {
    setForm((f) => ({ ...f, ...patch }));
    setDirty(true);
  };
  const leave = () => (note ? onDone() : back());
  const close = () => (dirty ? ask({ title: "Discard this entry?", action: "Discard", danger: true }, leave) : leave());
  const submit = () =>
    save.mutate(
      { id: note?.id, input: { ...form, title: form.title.trim() } },
      {
        onSuccess: (saved) => {
          snack("Saved");
          if (!note && saved?.id) void navigate({ to: "/journal/$noteId", params: { noteId: saved.id }, replace: true });
          else onDone();
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  const day = fmtDate(localDateOf(note ? new Date(note.createdAt) : new Date()), { weekday: "short", month: "short", day: "numeric" });
  const reader = partners[0]?.displayName;
  return (
    <div className="pb-6 lg:max-w-3xl">
      <div className="flex items-center gap-2 px-2 pt-3 md:px-4 md:pt-6">
        <IconButton icon="close" label="Close" onClick={close} />
        <div className="flex-1" />
        <RowButton onClick={submit} busy={save.isPending} disabled={(!dirty && !!note) || !form.bodyMd.trim()}>
          Save
        </RowButton>
      </div>
      <div className="mx-4 flex flex-col gap-5 md:mx-6">
        <h1 className="mt-2 font-serif text-page-title text-on-surface">{day}</h1>
        {isAuthor && (
          <div role="radiogroup" aria-label="Mood" className="grid grid-cols-5 gap-2">
            {MOOD_LABELS.map((label, i) => {
              const on = form.mood === i + 1;
              return (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => set({ mood: on ? null : i + 1 })}
                  className={cx(
                    "state-layer flex flex-col items-center gap-0.5 rounded-lg py-2",
                    on ? "bg-primary-container text-on-primary-container" : "bg-surface-container-high text-on-surface-variant",
                  )}
                >
                  <Icon name={MOOD_ICONS[i]!} filled={on} size={24} />
                  <span className="text-meta">{label}</span>
                </button>
              );
            })}
          </div>
        )}
        <div className="text-on-surface">
          <Suspense fallback={<Loading />}>
            <MarkdownEditor value={form.bodyMd} onChange={(bodyMd) => set({ bodyMd })} placeholder="How was today?" letters />
          </Suspense>
        </div>
        {isAuthor && reader && (
          <SwitchRows>
            <SwitchRow label={`${reader} can read it`} checked={form.visibility === "shared"} onChange={(v) => set({ visibility: v ? "shared" : "private" })} />
          </SwitchRows>
        )}
        <div>
          <TextAction onClick={() => setTagsOpen(true)}>{form.tags.length ? `Tags: ${form.tags.join(", ")}` : "Add tags"}</TextAction>
        </div>
      </div>
      {tagsOpen && <TagsPanel tags={form.tags} onChange={(tags) => set({ tags })} onClose={() => setTagsOpen(false)} />}
      {askEl}
    </div>
  );
}

