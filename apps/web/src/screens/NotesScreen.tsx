/**
 * Notes and Journal, round 3 (boards 078, 081, 083, 124). One page with a header toggle between the two lists. Notes
 * filter by Shared / Private / tag; the journal reads as a timeline with each entry's mood. Desktop (1024px+): the list
 * in a column, the open note or entry beside it. The mood chart opens in a Panel from the journal's header.
 */
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useLibrary, useMoods, useNoteComments } from "../api/hooks";
import type { Note } from "../api/types";
import type { MoodEntry } from "@obey/contracts";
import { ErrorBox, Icon, IconButton, Loading, PageHeader, cx } from "../components/ui";
import { Chips, EmptyState, Group, ListRow, Panel, RowButton, Rows, TextInput, ViewToggle } from "../components/kit";
import { MOOD_LABELS } from "../components/Mood";
import { dayWord, excerpt } from "../pages/Notes";
import { fmtDate, localDateOf } from "../lib/dates";
import { importPage } from "../lib/staleBuild";
import { useMediaQuery } from "../lib/useMediaQuery";
import { useRel } from "../lib/relationship";

const NoteScreen = lazy(importPage(() => import("./NoteScreen").then((m) => ({ default: m.NoteScreen }))));

type Kind = "note" | "journal";
const VIEWS: [{ id: Kind; icon: string; label: string }, { id: Kind; icon: string; label: string }] = [
  { id: "note", icon: "sticky_note_2", label: "Notes" },
  { id: "journal", icon: "auto_stories", label: "Journal" },
];

const entryDay = (n: Note) => fmtDate(localDateOf(new Date(n.createdAt)), { weekday: "short", month: "short", day: "numeric" });

export function NotesScreen({ kind, selected }: { kind: Kind; selected?: string }) {
  const { rel, me, memberName, isDom, features } = useRel();
  const navigate = useNavigate();
  const notes = useLibrary(rel.id, "notes");
  const wide = useMediaQuery("(min-width: 1024px)");
  const canWrite = kind === "journal" || isDom || rel.subNotes;
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState("all");
  const [moodOpen, setMoodOpen] = useState(false);
  const [shown, setShown] = useState<string>();
  const base = kind === "journal" ? "/journal" : "/notes";
  const open = (id: string) => void navigate({ to: `${base}/$noteId`, params: { noteId: id } });

  const mine = useMemo(() => (notes.data ?? []).filter((n) => n.kind === kind), [notes.data, kind]);
  const tags = useMemo(() => [...new Set(mine.flatMap((n) => n.tags))].sort(), [mine]);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return mine
      .filter((n) => filter === "all" || (filter === "shared" ? n.visibility === "shared" : filter === "private" ? n.visibility === "private" : n.tags.includes(filter.slice(4))))
      .filter((n) => !needle || n.title.toLowerCase().includes(needle) || n.bodyMd.toLowerCase().includes(needle) || n.tags.some((t) => t.toLowerCase().includes(needle)))
      .sort((a, b) => (kind === "journal" ? b.createdAt.localeCompare(a.createdAt) : Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt)));
  }, [mine, q, filter, kind]);
  const hasPrivate = mine.some((n) => n.visibility === "private");
  const filters = [
    { value: "all", label: "All" },
    ...(hasPrivate ? [{ value: "shared", label: "Shared" }, { value: "private", label: "Private" }] : []),
    ...tags.map((t) => ({ value: `tag:${t}`, label: t })),
  ];

  // "Shared · Sam · yesterday", "Private · Dec 20" (board 078; who last edited isn't stored, so the author is named).
  const noteSub = (n: Note) =>
    [
      n.visibility === "private" ? "Private" : "Shared",
      n.authorId !== me.user.id ? memberName(n.authorId) : null,
      dayWord(n.updatedAt),
    ]
      .filter(Boolean)
      .join(" · ");

  // On a wide screen a blank /notes opens a new note beside the list, so there's a page to write on.
  const blank = wide && kind === "note" && !selected && !list.length && canWrite && !!notes.data && !q && filter === "all";
  useEffect(() => {
    if (blank) void navigate({ to: "/notes/$noteId", params: { noteId: "new" }, replace: true });
  }, [blank, navigate]);

  const currentNote = kind === "note" && wide ? (selected ?? list[0]?.id) : undefined;
  const currentEntry = kind === "journal" && wide ? (list.find((n) => n.id === shown) ?? list[0]) : undefined;

  const header = (
    <PageHeader
      title={kind === "journal" ? "Journal" : "Notes"}
      tools={
        <>
          <IconButton icon="search" label={kind === "journal" ? "Search the journal" : "Search notes"} aria-pressed={searching} onClick={() => setSearching((v) => !v)} />
          {kind === "journal" && <IconButton icon="monitoring" label="Mood" onClick={() => setMoodOpen(true)} />}
          {features.journal && (
            <ViewToggle<Kind> value={kind} views={VIEWS} onChange={(v) => void navigate({ to: v === "journal" ? "/journal" : "/notes", replace: true })} />
          )}
        </>
      }
    />
  );

  const body = (
    <>
      {(searching || q) && (
        <div className="mx-4 mb-4 md:mx-6">
          <TextInput autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search" />
        </div>
      )}
      {kind === "note" && filters.length > 1 && (
        <div className="mx-4 mb-4 md:mx-6">
          <Chips label="Show" value={filter} options={filters} onChange={setFilter} />
        </div>
      )}
      <Group>
        {notes.isLoading && <Loading />}
        {notes.error && <ErrorBox error={notes.error} onRetry={() => notes.refetch()} />}
        {notes.data && !list.length && (
          <EmptyState
            icon={kind === "journal" ? "auto_stories" : "sticky_note_2"}
            title={q || filter !== "all" ? "Nothing matches" : kind === "journal" ? "No entries yet" : "No notes yet"}
            action={canWrite && !q && filter === "all" && <RowButton onClick={() => open("new")}>{kind === "journal" ? "Write one" : "Start one"}</RowButton>}
          />
        )}
        {list.length > 0 && (
          <Rows>
            {kind === "note"
              ? list.map((n) => (
                  <Selectable key={n.id} on={n.id === currentNote}>
                    <ListRow
                      title={n.title || "Untitled"}
                      sub={noteSub(n)}
                      onClick={() => open(n.id)}
                      chevron
                      trailing={
                        <>
                          {n.pinned && <Icon name="push_pin" size={20} className="text-outline" />}
                          {n.visibility === "private" && <Icon name="lock" size={20} className="text-outline" />}
                        </>
                      }
                    />
                  </Selectable>
                ))
              : list.map((n) => (
                  <Selectable key={n.id} on={n.id === currentEntry?.id}>
                    <JournalRow n={n} onOpen={() => (wide ? setShown(n.id) : open(n.id))} />
                  </Selectable>
                ))}
          </Rows>
        )}
      </Group>
      {moodOpen && <MoodPanel onClose={() => setMoodOpen(false)} />}
    </>
  );

  if (!wide) {
    return (
      <div className="pb-6">
        {header}
        {body}
      </div>
    );
  }

  // Board 124: the list in a column under the title, the open one in a card beside it.
  return (
    <div className="pb-6">
      {header}
      <div className="flex items-start gap-2 pr-6">
        <div className="w-[380px] shrink-0">{body}</div>
        <div className="min-w-0 flex-1">
          {kind === "note" && currentNote && (
            <Rows className="min-h-[calc(100dvh-8rem)]">
              <Suspense fallback={<Loading />}>
                <NoteScreen key={currentNote} noteId={currentNote} kind="note" inline />
              </Suspense>
            </Rows>
          )}
          {currentEntry && (
            <Rows>
              <Suspense fallback={<Loading />}>
                <NoteScreen key={currentEntry.id} noteId={currentEntry.id} kind="journal" inline />
              </Suspense>
            </Rows>
          )}
        </div>
      </div>
    </div>
  );
}

/** The open row on desktop gets a soft fill. */
function Selectable({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <div className={cx("-mx-4 px-4", on && "bg-surface-container")}>{children}</div>;
}

/** "Tue, Dec 29 · good · Sam replied" over the start of the entry (board 081). */
function JournalRow({ n, onOpen }: { n: Note; onOpen(): void }) {
  const { me, memberName } = useRel();
  const comments = useNoteComments(n.id, n.commentCount > 0);
  const reply = (comments.data ?? []).some((c) => c.authorId !== n.authorId);
  const title = [
    entryDay(n),
    n.mood ? MOOD_LABELS[n.mood - 1]!.toLowerCase() : null,
    n.authorId !== me.user.id ? memberName(n.authorId) : null,
    reply ? `${n.authorId === me.user.id ? memberName(comments.data!.find((c) => c.authorId !== n.authorId)!.authorId) : "You"} replied` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <ListRow
      title={title}
      sub={<span className="line-clamp-2">{excerpt(n.bodyMd, 140) || n.title || "Untitled"}</span>}
      onClick={onOpen}
      chevron
      trailing={n.visibility === "private" ? <Icon name="lock" size={20} className="text-outline" /> : undefined}
    />
  );
}

const RANGES = [
  { value: "30", label: "Month" },
  { value: "90", label: "3 months" },
  { value: "365", label: "Year" },
];

/** Mood over time (board 083): a line per person, a key, and two figures: the usual mood and the low days. */
function MoodPanel({ onClose }: { onClose(): void }) {
  const { rel, me, memberName } = useRel();
  const [range, setRange] = useState("30");
  const moods = useMoods(rel.id, Number(range));
  const people = useMemo(() => [...new Set((moods.data ?? []).map((m) => m.userId))], [moods.data]);
  const roleOf = (id: string) => rel.members.find((m) => m.userId === id)?.role;
  // The submissive in the accent, anyone else in the Dominant's blue, as plans are coloured.
  const stroke = (id: string, i: number) => (roleOf(id) === "submissive" || (!people.some((p) => roleOf(p) === "submissive") && i === 0) ? "stroke-plan-2" : "stroke-plan-1");
  const dot = (id: string, i: number) => (stroke(id, i) === "stroke-plan-2" ? "bg-plan-2" : "bg-plan-1");
  const all = moods.data ?? [];
  const counts = [0, 0, 0, 0, 0];
  for (const m of all) counts[m.mood - 1]!++;
  const usual = all.length ? MOOD_LABELS[counts.indexOf(Math.max(...counts))]!.toLowerCase() : null;
  const lowDays = new Set(all.filter((m) => m.mood <= 2).map((m) => `${m.userId}:${localDateOf(new Date(m.at))}`)).size;
  return (
    <Panel open onClose={onClose} title="Mood">
      <Chips label="Range" value={range} options={RANGES} onChange={setRange} />
      {moods.isLoading && <Loading />}
      {moods.data && !all.length && <EmptyState icon="monitoring" title="No moods in this stretch" />}
      {all.length > 0 && (
        <>
          <MoodLines entries={all} people={people} stroke={stroke} days={Number(range)} />
          <div className="flex flex-wrap gap-4">
            {people.map((id, i) => (
              <span key={id} className="flex items-center gap-1.5 text-meta text-outline">
                <span className={cx("size-2.5 rounded-sm", dot(id, i))} />
                {id === me.user.id ? "You" : memberName(id)}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Rows>
              <div className="py-4">
                <div className="font-serif text-panel-title text-on-surface">{usual}</div>
                <div className="text-row-sub text-outline">most days</div>
              </div>
            </Rows>
            <Rows>
              <div className="py-4">
                <div className="font-serif text-panel-title text-on-surface tabular-nums">{lowDays}</div>
                <div className="text-row-sub text-outline">low days</div>
              </div>
            </Rows>
          </div>
        </>
      )}
    </Panel>
  );
}

function MoodLines({ entries, people, stroke, days }: { entries: MoodEntry[]; people: string[]; stroke(id: string, i: number): string; days: number }) {
  const W = 400;
  const H = 160;
  const end = Date.now();
  const start = end - days * 86_400_000;
  const x = (iso: string) => 4 + ((new Date(iso).getTime() - start) / (end - start)) * (W - 8);
  const y = (m: number) => 8 + ((5 - m) / 4) * (H - 16);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={`Mood chart, ${entries.length} answers`}>
      {people.map((id, i) => {
        const pts = entries.filter((e) => e.userId === id).sort((a, b) => a.at.localeCompare(b.at));
        const d = pts.map((p, j) => `${j ? "L" : "M"}${x(p.at).toFixed(1)},${y(p.mood).toFixed(1)}`).join(" ");
        return (
          <g key={id}>
            {pts.length > 1 && <path d={d} fill="none" className={stroke(id, i)} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
            {pts.length === 1 && <circle cx={x(pts[0]!.at)} cy={y(pts[0]!.mood)} r={4} className={cx(stroke(id, i), "fill-surface")} strokeWidth={2.5} />}
          </g>
        );
      })}
    </svg>
  );
}
