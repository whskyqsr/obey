/**
 * The agreement, round 3 (boards 086-089). The version in force reads as plain text with its sections under small
 * titles; an open proposal shows what changed (added lines tinted, removed ones struck through) with Agree and Ask for
 * changes; proposing is a page with the sections as rows, each edited in a Panel; Versions is a list.
 */
import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { AgreementDrift, AgreementSection, AgreementSectionInput, AgreementVersion } from "../api/types";
import { useAgree, useAgreement, useAgreementTemplate, useAgreementVersion, useLibrary, useProposeAgreement, useRequestAgreementChanges, useWithdrawAgreement } from "../api/hooks";
import { errorMessage } from "../api/client";
import { ErrorBox, Icon, IconButton, Loading, PageHeader, cx, useSnackbar } from "../components/ui";
import { EmptyState, Field, GhostButton, Group, ListRow, Panel, PrimaryButton, RowButton, Rows, SwitchRow, SwitchRows, TextAction, TextBox, TextInput, useAsk, useDirty } from "../components/kit";
import { SortableList } from "../components/SortableList";
import { fmtDate, localDateOf, today } from "../lib/dates";
import { useReadOnly, useRel } from "../lib/relationship";

const day = (iso: string) => {
  const d = localDateOf(new Date(iso));
  return fmtDate(d, d.slice(0, 4) === today().slice(0, 4) ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
};
const plainDay = (d: string) => fmtDate(d, d.slice(0, 4) === today().slice(0, 4) ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
const toInput = (s: AgreementSection): AgreementSectionInput => ({ id: s.id, kind: s.kind, title: s.title, body: s.body, noteId: s.noteId });


export function AgreementScreen() {
  const { rel, me, memberName } = useRel();
  const q = useAgreement(rel.id);
  const readOnly = useReadOnly();
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [editing, setEditing] = useState<"edit" | "template" | "blank" | null>(null);
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  const { current, proposal, drift } = q.data;

  if (editing) return <Editor base={editing === "edit" ? (proposal ?? current) : null} start={editing} proposal={proposal} current={current} onClose={() => setEditing(null)} />;

  const subtitle = proposal
    ? proposal.status === "changes_requested" && proposal.feedback
      ? `${proposal.feedback.userId === me.user.id ? "You" : memberName(proposal.feedback.userId)} asked for changes to version ${proposal.number}`
      : `${proposal.proposedBy === me.user.id ? "You" : memberName(proposal.proposedBy)} proposed version ${proposal.number}`
    : current
      ? [`In force since ${day(current.agreedAt!)}`, current.reviewBy ? `review by ${plainDay(current.reviewBy)}` : null].filter(Boolean).join(" · ")
      : "Not written yet";

  return (
    <div className="pb-6">
      <PageHeader title="Agreement" subtitle={subtitle} tools={(current || proposal) && <IconButton icon="history" label="Versions" onClick={() => setVersionsOpen(true)} />} />
      {proposal && <Proposal v={proposal} current={current} onEdit={() => setEditing("edit")} />}
      {current && !proposal && drift.length > 0 && <DriftNote drift={drift} onPropose={readOnly ? undefined : () => setEditing("edit")} />}
      {current && !proposal && (
        <>
          <Body v={current} />
          <Signatures v={current} />
          {!readOnly && (
            <div className="mx-4 md:mx-6">
              <GhostButton onClick={() => setEditing("edit")}>Ask for changes</GhostButton>
            </div>
          )}
        </>
      )}
      {versionsOpen && <VersionsPanel drift={drift} proposalId={proposal?.id} onClose={() => setVersionsOpen(false)} />}
      {!current && !proposal && (
        <Group>
          <EmptyState
            icon="handshake"
            title="No agreement yet"
            action={
              !readOnly && (
                <div className="flex flex-col items-center gap-1">
                  <RowButton onClick={() => setEditing("template")}>Start from our template</RowButton>
                  <TextAction onClick={() => setEditing("blank")}>Start blank</TextAction>
                </div>
              )
            }
          />
        </Group>
      )}
    </div>
  );
}

/** An open proposal (board 087): what changed, the proposer's note, then Agree and Ask for changes (or Edit and Withdraw). */
function Proposal({ v, current, onEdit }: { v: AgreementVersion; current: AgreementVersion | null; onEdit(): void }) {
  const { rel, me, memberName, partners } = useRel();
  const snack = useSnackbar();
  const withdraw = useWithdrawAgreement(rel.id);
  const readOnly = useReadOnly();
  const [agreeing, setAgreeing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [all, setAll] = useState(!current);
  const mine = v.proposedBy === me.user.id;
  const agreed = v.agreements.some((a) => a.userId === me.user.id);
  const waiting = partners.filter((p) => !v.agreements.some((a) => a.userId === p.userId)).map((p) => p.displayName);
  const changed = v.sections.filter((s) => s.change !== "same");
  const words = v.status === "changes_requested" && v.feedback ? { who: v.feedback.userId, text: v.feedback.note } : v.note ? { who: v.proposedBy, text: v.note } : null;
  return (
    <>
      {current && !all && (
        <div className="mx-4 mb-6 flex flex-col gap-2 md:mx-6">
          {changed.flatMap((s) => s.lines.filter((l) => l.op !== "same").map((l, i) => <ChangedLine key={`${s.id}-${i}`} op={l.op} text={l.text.replace(/^- /, "")} />))}
          {changed.filter((s) => s.change === "new" && !s.lines.some((l) => l.op !== "same")).map((s) => <ChangedLine key={s.id} op="add" text={s.title} />)}
          {v.removed.map((t) => (
            <ChangedLine key={t} op="del" text={t} />
          ))}
        </div>
      )}
      {all && <Body v={v} marked={!!current} />}
      {words && (
        <div className="mx-4 mb-6 flex items-start gap-3 md:mx-6">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-container-high text-meta text-on-surface-variant">
            {(rel.members.find((m) => m.userId === words.who)?.displayName ?? "?").charAt(0)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-row text-on-surface">{words.text}</p>
            <p className="text-meta text-outline">{words.who === me.user.id ? "You" : memberName(words.who)}</p>
          </div>
        </div>
      )}
      {!readOnly && (
        <div className="mx-4 mb-4 flex flex-wrap items-center gap-2 md:mx-6">
          {!mine && v.status === "proposed" && !agreed && (
            <span className="min-w-36 flex-1">
              <PrimaryButton onClick={() => setAgreeing(true)}>Agree</PrimaryButton>
            </span>
          )}
          {!mine && v.status === "proposed" && <GhostButton onClick={() => setAsking(true)}>Ask for changes</GhostButton>}
          {(mine || v.status === "changes_requested") && <GhostButton onClick={onEdit}>Edit</GhostButton>}
          {mine && (
            <TextAction onClick={() => withdraw.mutate(v.id, { onSuccess: () => snack("Proposal withdrawn"), onError: (e) => snack(errorMessage(e)) })}>Withdraw</TextAction>
          )}
        </div>
      )}
      {mine && waiting.length > 0 && v.status === "proposed" && <p className="mx-4 mb-4 text-row-sub text-outline md:mx-6">Waiting for {waiting.join(" and ")}</p>}
      {current && (
        <div className="mx-4 mb-6 md:mx-6">
          <TextAction onClick={() => setAll(!all)}>{all ? "Only what changed" : `Read all of version ${v.number}`}</TextAction>
        </div>
      )}
      {agreeing && <AgreePanel v={v} current={current} onClose={() => setAgreeing(false)} />}
      {asking && <AskPanel v={v} current={current} onClose={() => setAsking(false)} />}
    </>
  );
}

function ChangedLine({ op, text }: { op: "add" | "del" | "same"; text: string }) {
  return (
    <div
      className={cx(
        "flex items-start gap-3 rounded-lg px-4 py-3 text-row",
        op === "add" ? "bg-tertiary-container text-on-tertiary-container" : "bg-error-container text-on-error-container",
      )}
    >
      <Icon name={op === "add" ? "add" : "remove"} size={20} />
      <span className={cx("min-w-0 flex-1", op === "del" && "line-through")}>{text}</span>
    </div>
  );
}

/** Rules or protocols changed after the version in force was agreed. */
function DriftNote({ drift, onPropose }: { drift: AgreementDrift[]; onPropose?(): void }) {
  const added = drift.filter((d) => d.verb === "added").map((d) => d.title);
  const removed = drift.filter((d) => d.verb === "removed").map((d) => d.title);
  const what = [...new Set(drift.map((d) => (d.kind === "rules" ? "Rules" : "Protocols")))].join(" and ");
  return (
    <Group>
      <Rows>
        <ListRow
          lead={<Icon name="info" size={22} className="text-warn" />}
          title={`${what} changed since you agreed`}
          sub={[added.length ? `Added: ${added.join(", ")}` : null, removed.length ? `Removed: ${removed.join(", ")}` : null].filter(Boolean).join(" · ") || undefined}
          trailing={onPropose && <RowButton onClick={onPropose}>Update</RowButton>}
        />
      </Rows>
    </Group>
  );
}

/** A section's text: "- " lines become bullets; rules and protocols are numbered. */
function Lines({ s, marked }: { s: AgreementSection; marked: boolean }) {
  const lines = marked ? s.lines : s.lines.filter((l) => l.op !== "del");
  const mark = (op: string, t: ReactNode) =>
    !marked || op === "same" ? t : op === "add" ? <span className="bg-tertiary-container px-1 [box-decoration-break:clone]">{t}</span> : <span className="text-outline line-through">{t}</span>;
  if (s.kind !== "text")
    return (
      <ol className="flex flex-col gap-2">
        {lines.map((l, i) => (
          <li key={i} className="flex gap-4">
            <span className="w-4 shrink-0 font-serif text-primary tabular-nums">{i + 1}</span>
            <span className="min-w-0 flex-1">{mark(l.op, l.text)}</span>
          </li>
        ))}
      </ol>
    );
  return (
    <>
      {lines.map((l, i) =>
        l.text.startsWith("- ") ? (
          <p key={i} className="flex gap-2">
            <span>•</span>
            <span>{mark(l.op, l.text.slice(2))}</span>
          </p>
        ) : (
          <p key={i}>{mark(l.op, l.text)}</p>
        ),
      )}
    </>
  );
}

/** A version's sections (board 086): the first one untitled as opening words, the rest under small titles. */
function Body({ v, marked = false }: { v: AgreementVersion; marked?: boolean }) {
  const { features } = useRel();
  const navigate = useNavigate();
  return (
    <>
      {v.sections.map((s, i) => (
        <Group key={s.id} title={i === 0 && s.kind === "text" ? undefined : `${s.title}${marked && s.change === "new" ? " · new" : ""}`}>
          <div className="flex flex-col gap-3 px-1 text-row text-on-surface">
            <Lines s={s} marked={marked} />
            {s.kind !== "text" && !s.items.length && <p className="text-row-sub text-outline">No {s.kind} yet</p>}
          </div>
          {(s.noteId && s.noteTitle) || (s.kind === "text" && s.id === "limits" && features.limits) ? (
            <div className="mt-3">
              <Rows>
                {s.noteId && s.noteTitle && <ListRow title={s.noteTitle} onClick={() => void navigate({ to: "/notes/$noteId", params: { noteId: s.noteId! } })} />}
                {s.id === "limits" && features.limits && <ListRow title="Your limits list" onClick={() => void navigate({ to: "/limits" })} />}
              </Rows>
            </div>
          ) : null}
        </Group>
      ))}
      {marked && v.removed.length > 0 && (
        <Group title="Removed">
          <p className="px-1 text-row text-outline line-through">{v.removed.join(", ")}</p>
        </Group>
      )}
    </>
  );
}

function Signatures({ v }: { v: AgreementVersion }) {
  const { rel, me } = useRel();
  return (
    <Group title="Agreed by">
      <Rows>
        {rel.members.map((m) => {
          const a = v.agreements.find((x) => x.userId === m.userId);
          return (
            <ListRow
              key={m.userId}
              lead={<Icon name={a ? "check_circle" : "schedule"} filled={!!a} size={22} className={a ? "text-primary" : "text-warn"} />}
              title={m.userId === me.user.id ? "You" : m.displayName}
              sub={a ? day(a.agreedAt) : "Waiting"}
            />
          );
        })}
      </Rows>
    </Group>
  );
}

/** Agreeing needs the "read all of it" tick, so it's a Panel rather than a yes/no box. */
function AgreePanel({ v, current, onClose }: { v: AgreementVersion; current: AgreementVersion | null; onClose(): void }) {
  const { rel, me } = useRel();
  const snack = useSnackbar();
  const agree = useAgree(rel.id);
  const last = rel.members.every((m) => m.userId === me.user.id || v.agreements.some((a) => a.userId === m.userId));
  const [read, setRead] = useState(false);
  return (
    <Panel
      open
      onClose={onClose}
      title={`Agree to version ${v.number}`}
      footer={
        <PrimaryButton
          busy={agree.isPending}
          disabled={!read}
          onClick={() =>
            agree.mutate(v.id, {
              onSuccess: (r) => {
                onClose();
                snack(r.status === "agreed" ? `Version ${v.number} is in force` : "Agreed");
              },
              onError: (e) => snack(errorMessage(e)),
            })
          }
        >
          Agree
        </PrimaryButton>
      }
    >
      <p className="text-row text-on-surface">
        {last ? "It takes effect now" : "It takes effect once everyone has agreed"}
        {current ? `, and replaces version ${current.number}` : ""}.
      </p>
      <SwitchRows>
        <SwitchRow label={`I've read all of version ${v.number}`} checked={read} onChange={setRead} />
      </SwitchRows>
    </Panel>
  );
}

function AskPanel({ v, current, onClose }: { v: AgreementVersion; current: AgreementVersion | null; onClose(): void }) {
  const { rel, memberName } = useRel();
  const snack = useSnackbar();
  const ask = useRequestAgreementChanges(rel.id);
  const [note, setNote] = useState("");
  const dirty = useDirty([note]);
  const by = memberName(v.proposedBy);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title="Ask for changes"
      footer={
        <PrimaryButton
          busy={ask.isPending}
          disabled={!note.trim()}
          onClick={() =>
            ask.mutate(
              { id: v.id, note: note.trim() },
              {
                onSuccess: () => {
                  onClose();
                  snack(`Sent to ${by}`);
                },
                onError: (e) => snack(errorMessage(e)),
              },
            )
          }
        >
          Send
        </PrimaryButton>
      }
    >
      <Field label={`To ${by}`} hint={current ? `Version ${current.number} stays in force meanwhile` : undefined}>
        <TextBox value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Panel>
  );
}

/**
 * Versions (board 089) in a Panel: a row for each, then a note of what changed since the one in force. Tapping a past
 * version reads it in the same Panel; the open proposal is on the page already.
 */
function VersionsPanel({ drift, proposalId, onClose }: { drift: AgreementDrift[]; proposalId?: string; onClose(): void }) {
  const { rel, me, memberName } = useRel();
  const q = useAgreement(rel.id);
  const [reading, setReading] = useState<string | null>(null);
  const past = useAgreementVersion(reading);
  const by = (id: string | null) => (id === me.user.id ? "you" : memberName(id));
  const versions = q.data?.versions ?? [];
  const v = past.data;
  return (
    <Panel open onClose={reading ? () => setReading(null) : onClose} title={reading ? (v ? `Version ${v.number}` : "Version") : "Versions"}>
      {reading ? (
        <>
          {past.isLoading && <Loading />}
          {v && (
            <div className="-mx-4 flex flex-col">
              <p className="mx-4 mb-4 text-row-sub text-outline">{v.agreedAt ? `Agreed ${day(v.agreedAt)}` : `Proposed ${day(v.proposedAt)}`}</p>
              <Body v={v} marked={v.number > 1} />
            </div>
          )}
          <TextAction onClick={() => setReading(null)}>All versions</TextAction>
        </>
      ) : (
        <>
          <Rows>
            {versions.map((x, i) => {
              const open = x.status === "proposed" || x.status === "changes_requested";
              const full = q.data?.proposal?.id === x.id ? q.data.proposal : null;
              const waitingOnMe = !!full && full.status === "proposed" && full.proposedBy !== me.user.id && !full.agreements.some((a) => a.userId === me.user.id);
              const until = versions
                .slice(0, i)
                .reverse()
                .find((y) => y.agreedAt)?.agreedAt;
              const sub = open
                ? `Proposed by ${by(x.proposedBy)} · ${day(x.proposedAt)} · ${x.status === "changes_requested" ? "changes asked for" : waitingOnMe ? "waiting on you" : "waiting"}`
                : x.status === "agreed"
                  ? `Agreed ${day(x.agreedAt!)} · in force`
                  : x.agreedAt
                    ? `${day(x.agreedAt)} to ${until ? day(until) : "replaced"}`
                    : `Proposed by ${by(x.proposedBy)} ${day(x.proposedAt)}`;
              return (
                <ListRow
                  key={x.id}
                  lead={
                    <Icon
                      name={open ? "schedule" : x.status === "agreed" ? "check_box" : "history"}
                      filled={x.status === "agreed"}
                      size={22}
                      className={open ? "text-warn" : x.status === "agreed" ? "text-primary" : "text-outline"}
                    />
                  }
                  title={`Version ${x.number}`}
                  sub={sub}
                  onClick={() => (x.id === proposalId ? onClose() : setReading(x.id))}
                />
              );
            })}
          </Rows>
          {drift.length > 0 && (
            <p className="px-1 text-row-sub text-outline">
              {drift.map((d) => `${d.kind === "rules" ? "Rule" : "Protocol"} “${d.title}” ${d.verb}`).join(". ")}, after the version in force was agreed.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

let nextId = 0;
const freshId = () => `s-${Date.now().toString(36)}-${nextId++}`;

/** Proposing (board 088): close and Propose on top, the sections as rows to reorder and open, Review by, and a note. */
function Editor({
  base,
  start,
  proposal,
  current,
  onClose,
}: {
  base: AgreementVersion | null;
  start: "edit" | "template" | "blank";
  proposal: AgreementVersion | null;
  current: AgreementVersion | null;
  onClose(): void;
}) {
  const { rel, partners, features } = useRel();
  const snack = useSnackbar();
  const propose = useProposeAgreement(rel.id);
  const template = useAgreementTemplate(rel.id, start === "template");
  const rules = useLibrary(rel.id, "rules", features.rules);
  const protocols = useLibrary(rel.id, "protocols", features.protocols);
  const [ask, askEl] = useAsk();
  const [sections, setSections] = useState<AgreementSectionInput[] | null>(
    base ? base.sections.map(toInput) : start === "blank" ? [{ id: "why", kind: "text", title: "Why we're doing this", body: "", noteId: null }] : null,
  );
  const [open, setOpen] = useState<number | null>(null);
  const [reviewBy, setReviewBy] = useState(base?.reviewBy ?? "");
  const [note, setNote] = useState(proposal && base === proposal ? proposal.note : "");
  const [dirty, setDirty] = useState(false);
  const list = sections ?? template.data?.sections ?? null;
  const names = partners.map((p) => p.displayName).join(" and ") || "your partner";
  const set = (next: AgreementSectionInput[]) => (setSections(next), setDirty(true));
  const has = (kind: string) => list?.some((s) => s.kind === kind);
  const valid = !!list?.length && list.every((s) => s.title.trim());
  const count = (kind: "rules" | "protocols") => (kind === "rules" ? rules.data : protocols.data)?.length ?? 0;
  const describe = (s: AgreementSectionInput) =>
    s.kind === "rules"
      ? `From Rules · ${count("rules")}`
      : s.kind === "protocols"
        ? `From Protocols · ${count("protocols")}`
        : [s.body.trim() ? `${s.body.split(/\n\s*\n/).filter((p) => p.trim()).length} paragraph${s.body.split(/\n\s*\n/).filter((p) => p.trim()).length === 1 ? "" : "s"}` : "Empty", s.noteId ? "Linked note" : null]
            .filter(Boolean)
            .join(" · ");
  const send = () =>
    list &&
    propose.mutate(
      { sections: list.map((s) => ({ ...s, title: s.title.trim() })), reviewBy: reviewBy || null, note: note.trim() },
      {
        onSuccess: (v) => {
          onClose();
          snack(v.status === "agreed" ? `Version ${v.number} is in force` : `Sent to ${names}`);
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  const items = (list ?? []).map((s, i) => ({ ...s, id: s.id || `i${i}` }));
  return (
    <div className="pb-6">
      <div className="flex items-center gap-2 px-2 pt-3 md:px-4 md:pt-6">
        <IconButton icon="close" label="Close" onClick={() => (dirty ? ask({ title: "Discard this proposal?", action: "Discard", danger: true }, onClose) : onClose())} />
        <div className="flex-1" />
        <RowButton onClick={send} disabled={!valid} busy={propose.isPending}>
          Propose
        </RowButton>
      </div>
      <h1 className="mx-4 mt-2 mb-6 font-serif text-page-title text-on-surface md:mx-6">Agreement</h1>
      {!list && <Loading />}
      {list && (
        <Group title="Sections">
          <Rows>
            <SortableList items={items} enabled onReorder={(next) => set(next.map((n) => list.find((s) => s.id === n.id)!))}>
              {(s, i, handle) => (
                <div className="flex items-center gap-1">
                  {handle}
                  <div className="min-w-0 flex-1">
                    <ListRow title={s.title || "Untitled"} sub={describe(s)} onClick={() => setOpen(i)} />
                  </div>
                </div>
              )}
            </SortableList>
          </Rows>
          <div className="mt-2 flex flex-wrap justify-center gap-x-5">
            <TextAction onClick={() => (set([...list, { id: freshId(), kind: "text", title: "New section", body: "", noteId: null }]), setOpen(list.length))}>Add a section</TextAction>
            {features.rules && !has("rules") && <TextAction onClick={() => set([...list, { id: "rules", kind: "rules", title: "Rules", body: "", noteId: null }])}>Add the rules</TextAction>}
            {features.protocols && !has("protocols") && (
              <TextAction onClick={() => set([...list, { id: "protocols", kind: "protocols", title: "Protocols", body: "", noteId: null }])}>Add the protocols</TextAction>
            )}
          </div>
        </Group>
      )}
      <div className="mx-4 flex flex-col gap-5 md:mx-6">
        <Field label="Review by">
          <TextInput type="date" value={reviewBy} onChange={(e) => (setReviewBy(e.target.value), setDirty(true))} />
        </Field>
        <Field label={`What changed, for ${names}`}>
          <TextBox rows={2} value={note} maxLength={500} onChange={(e) => (setNote(e.target.value), setDirty(true))} />
        </Field>
      </div>
      {list && open !== null && list[open] && (
        <SectionPanel
          s={list[open]}
          canRemove={list.length > 1}
          onClose={() => setOpen(null)}
          onSave={(patch) => set(list.map((x, j) => (j === open ? { ...x, ...patch } : x)))}
          onRemove={() => (set(list.filter((_, j) => j !== open)), setOpen(null))}
        />
      )}
      {askEl}
    </div>
  );
}

function SectionPanel({
  s,
  canRemove,
  onClose,
  onSave,
  onRemove,
}: {
  s: AgreementSectionInput;
  canRemove: boolean;
  onClose(): void;
  onSave(patch: Partial<AgreementSectionInput>): void;
  onRemove(): void;
}) {
  const { features } = useRel();
  const [title, setTitle] = useState(s.title);
  const [body, setBody] = useState(s.body);
  const [noteId, setNoteId] = useState(s.noteId);
  const dirty = useDirty([title, body, noteId]);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={s.kind === "text" ? "Section" : s.title}
      footer={
        <>
          <PrimaryButton
            disabled={!title.trim()}
            onClick={() => {
              onSave({ title, body, noteId });
              onClose();
            }}
          >
            Save
          </PrimaryButton>
          {canRemove && (
            <TextAction tone="danger" onClick={onRemove}>
              Remove section
            </TextAction>
          )}
        </>
      }
    >
      <Field label="Title">
        <TextInput value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      {s.kind === "text" ? (
        <Field label="Words" hint="Start a line with - for a bullet">
          <TextBox rows={8} value={body} maxLength={5000} onChange={(e) => setBody(e.target.value)} />
        </Field>
      ) : (
        <p className="text-row-sub text-outline">
          Taken from{" "}
          <Link to={s.kind === "rules" ? "/rules" : "/protocols"} className="text-primary">
            {s.kind === "rules" ? "Rules" : "Protocols"}
          </Link>{" "}
          as they stand when you propose
        </p>
      )}
      {s.id === "limits" && features.limits && <p className="text-row-sub text-outline">Links to your limits list</p>}
      {noteId && (
        <SwitchRows>
          <SwitchRow label="Linked note" checked onChange={() => setNoteId(null)} />
        </SwitchRows>
      )}
    </Panel>
  );
}
