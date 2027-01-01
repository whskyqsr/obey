/**
 * Broken rules, round 3 (boards 075, 076): one list of what was broken, when and what came of it. A Dominant logs one
 * (with a consequence in the same step); anyone can own up to their own. Both forms are Panels.
 */
import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAddRuleLog, useDeleteRuleLog, useLibrary, useRuleLog } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { RuleLogEntry } from "../api/types";
import { ErrorBox, Icon, IconButton, Loading, PageHeader, useSnackbar } from "../components/ui";
import {
  Chips,
  EmptyState,
  Field,
  GhostButton,
  Group,
  ListRow,
  Panel,
  PrimaryButton,
  RowButton,
  Rows,
  SelectBox,
  SwitchRow,
  SwitchRows,
  TextAction,
  TextBox,
  TextInput,
  useAsk,
  useDirty,
} from "../components/kit";
import { useTodayOccurrences } from "../lib/today";
import { useOpenOnNew } from "../lib/newParam";
import { fmtDate, today } from "../lib/dates";
import { useReadOnly, useRel } from "../lib/relationship";
import { sortRules } from "../pages/Rules";

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T12:00:00`);
  t.setDate(t.getDate() + n);
  return t.toISOString().slice(0, 10);
};

type Outcome = { text: string | null; tone: "owed" | "done" | "none" };

export function RuleLogScreen() {
  const { rel, me, isDom, partners, features, memberName } = useRel();
  const readOnly = useReadOnly();
  const log = useRuleLog(rel.id);
  const occ = useTodayOccurrences();
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<RuleLogEntry | null>(null);
  const [adding, setAdding] = useState(false);
  useOpenOnNew(() => setAdding(true), !readOnly);
  const people = useMemo(() => [...new Set((log.data ?? []).map((e) => e.subjectId))], [log.data]);
  const both = features.rules && features.protocols;
  const shown = (log.data ?? []).filter((e) =>
    filter === "all" ? true : filter === "rules" ? !e.protocolId : filter === "protocols" ? !!e.protocolId : e.subjectId === filter,
  );
  const month = today().slice(0, 7);
  const thisMonth = (log.data ?? []).filter((e) => e.occurredOn.startsWith(month)).length;

  const byTask = new Map((occ.data ?? []).map((o) => [o.seriesId, o]));
  const outcome = (e: RuleLogEntry): Outcome => {
    const owned = e.loggedBy === e.subjectId ? "owned up" : null;
    if (!e.consequenceTaskId) return { text: owned, tone: "none" };
    const o = byTask.get(e.consequenceTaskId);
    if (!o) return { text: "consequence given", tone: "owed" };
    const title = o.title.toLowerCase();
    if (o.status === "completed") return { text: title, tone: "done" };
    if (o.status === "submitted") return { text: `${title} · ${isDom ? "needs your approval" : "sent for approval"}`, tone: "owed" };
    if (o.status === "missed") return { text: `${title} · not done`, tone: "owed" };
    if (o.status === "excused") return { text: `${title} · excused`, tone: "none" };
    if (o.status === "cancelled") return { text: `${title} · skipped`, tone: "none" };
    return { text: title, tone: "owed" };
  };

  if (!features.rules && !features.protocols) {
    return (
      <div className="pb-6">
        <PageHeader title="Broken rules" />
        <Group>
          <EmptyState icon="gavel" title="Rules and protocols are off" />
        </Group>
      </div>
    );
  }

  const options = [
    { value: "all", label: "All" },
    ...(both
      ? [
          { value: "rules", label: "Rules" },
          { value: "protocols", label: "Protocols" },
        ]
      : []),
    ...(people.length > 1 ? people.map((id) => ({ value: id, label: id === me.user.id ? "You" : memberName(id) })) : []),
  ];

  return (
    <div className="pb-6">
      <PageHeader
        title="Broken rules"
        subtitle={log.data?.length ? `${thisMonth} this month` : undefined}
        tools={!readOnly && <IconButton icon="add" label={isDom ? "Log a broken rule" : "Own up to one"} onClick={() => setAdding(true)} />}
      />
      {options.length > 1 && !!log.data?.length && (
        <div className="mx-4 mb-4 md:mx-6">
          <Chips label="Show" value={filter} options={options} onChange={setFilter} />
        </div>
      )}
      <Group>
        {log.isLoading && <Loading />}
        {log.error && <ErrorBox error={log.error} onRetry={() => log.refetch()} />}
        {log.data && !log.data.length && (
          <EmptyState
            icon="gavel"
            title="Nothing logged"
            action={!readOnly && <RowButton onClick={() => setAdding(true)}>{isDom ? "Log one" : "Own up to one"}</RowButton>}
          />
        )}
        {!!shown.length && (
          <Rows>
            {shown.map((e) => {
              const o = outcome(e);
              const who = people.length > 1 ? (e.subjectId === me.user.id ? "You" : memberName(e.subjectId)) : null;
              return (
                <ListRow
                  key={e.id}
                  lead={<OutcomeIcon tone={o.tone} />}
                  title={e.title}
                  sub={[who, fmtDate(e.occurredOn, { weekday: "short", month: "short", day: "numeric" }), o.text].filter(Boolean).join(" · ")}
                  onClick={() => setOpen(e)}
                  trailing={<span />}
                />
              );
            })}
          </Rows>
        )}
        {log.data && !!log.data.length && !shown.length && <p className="px-1 text-row-sub text-outline">Nothing logged here</p>}
      </Group>
      {adding && (
        <LogPanel
          onClose={() => setAdding(false)}
          defaultSubject={isDom ? ((partners.find((p) => p.role === "submissive") ?? partners[0])?.userId ?? me.user.id) : me.user.id}
        />
      )}
      {open && <EntryPanel entry={open} outcome={outcome(open)} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Owed or not done: red; done: a filled check; nothing came of it: a grey dash (board 075). */
function OutcomeIcon({ tone }: { tone: Outcome["tone"] }) {
  if (tone === "owed") return <Icon name="error" filled size={22} className="text-error" />;
  if (tone === "done") return <Icon name="check_box" filled size={22} className="text-primary" />;
  return <Icon name="indeterminate_check_box" size={22} className="text-outline" />;
}

function EntryPanel({ entry: e, outcome, onClose }: { entry: RuleLogEntry; outcome: Outcome; onClose(): void }) {
  const { rel, me, isDom, memberName } = useRel();
  const readOnly = useReadOnly();
  const snack = useSnackbar();
  const del = useDeleteRuleLog(rel.id);
  const navigate = useNavigate();
  const [ask, askEl] = useAsk();
  const canRemove = !readOnly && (e.loggedBy === me.user.id || isDom);
  const who = e.subjectId === me.user.id ? "You" : memberName(e.subjectId);
  const by = e.loggedBy === e.subjectId ? "Owned up" : `Logged by ${e.loggedBy === me.user.id ? "you" : memberName(e.loggedBy)}`;
  return (
    <Panel
      open
      onClose={onClose}
      title={e.title}
      footer={
        <>
          {e.consequenceTaskId && (
            <GhostButton onClick={() => void navigate({ to: "/tasks/$taskId", params: { taskId: e.consequenceTaskId! } })}>See the consequence</GhostButton>
          )}
          {canRemove && (
            <TextAction
              tone="danger"
              onClick={() =>
                ask({ title: `Take “${e.title}” off the log?`, action: "Remove", danger: true }, () =>
                  del.mutate(e.id, { onSuccess: onClose, onError: (err) => snack(errorMessage(err)) }),
                )
              }
            >
              Remove from the log
            </TextAction>
          )}
        </>
      }
    >
      <Rows>
        <ListRow title={who} sub={`${fmtDate(e.occurredOn, { weekday: "short", month: "short", day: "numeric" })} · ${by}`} />
        <ListRow title={e.consequenceTaskId ? "Consequence" : "No consequence"} sub={e.consequenceTaskId ? outcome.text : undefined} />
      </Rows>
      {e.note && <p className="text-row whitespace-pre-wrap text-on-surface">{e.note}</p>}
      {askEl}
    </Panel>
  );
}

/** Log a broken rule (board 076): what, who, when, what happened, and for a Dominant a consequence with its due date. */
function LogPanel({ onClose, defaultSubject }: { onClose(): void; defaultSubject: string }) {
  const { rel, me, isDom, features } = useRel();
  const snack = useSnackbar();
  const rules = useLibrary(rel.id, "rules", features.rules);
  const protocols = useLibrary(rel.id, "protocols", features.protocols);
  const consequences = useLibrary(rel.id, "consequences", isDom && features.consequences);
  const add = useAddRuleLog(rel.id);
  const [subject, setSubject] = useState(defaultSubject);
  const [what, setWhat] = useState("");
  const [on, setOn] = useState(today());
  const [note, setNote] = useState("");
  const [consequenceId, setConsequenceId] = useState("");
  const [due, setDue] = useState(addDays(today(), 1));
  const [dueTime, setDueTime] = useState("20:00");
  const [approval, setApproval] = useState(false);
  const dirty = useDirty([subject, what, on, note, consequenceId, due, dueTime, approval]);
  const submit = () => {
    const [kind, id] = what.split(":");
    add.mutate(
      {
        subjectId: subject,
        ruleId: kind === "r" ? id! : null,
        protocolId: kind === "p" ? id! : null,
        note: note.trim(),
        occurredOn: on,
        ...(consequenceId && { consequence: { consequenceId, date: due, dueTime: dueTime || null, timezone: zone(), approvalRequired: approval } }),
      },
      { onSuccess: () => (snack(consequenceId ? "Logged, and the consequence is on their list" : "Logged"), onClose()), onError: (e) => snack(errorMessage(e)) },
    );
  };
  const others = rel.members.length > 1;
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={isDom ? "Log a broken rule" : "Own up to one"}
      footer={
        <PrimaryButton onClick={submit} disabled={!what} busy={add.isPending}>
          Log it
        </PrimaryButton>
      }
    >
      <Field label={features.rules && features.protocols ? "Rule or protocol" : features.protocols ? "Protocol" : "Rule"}>
        <SelectBox value={what} onChange={setWhat}>
          <option value="" disabled>
            Pick one
          </option>
          {!!rules.data?.length && (
            <optgroup label="Rules">
              {sortRules(rules.data).map((r, i) => (
                <option key={r.id} value={`r:${r.id}`}>
                  {i + 1}. {r.title}
                </option>
              ))}
            </optgroup>
          )}
          {!!protocols.data?.length && (
            <optgroup label="Protocols">
              {sortRules(protocols.data).map((p) => (
                <option key={p.id} value={`p:${p.id}`}>
                  {p.title}
                </option>
              ))}
            </optgroup>
          )}
        </SelectBox>
      </Field>
      {isDom && others && (
        <Field label="Who">
          <SelectBox value={subject} onChange={setSubject}>
            {rel.members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.userId === me.user.id ? "Me" : m.displayName}
              </option>
            ))}
          </SelectBox>
        </Field>
      )}
      <Field label="When">
        <TextInput type="date" value={on} max={today()} onChange={(e) => setOn(e.target.value)} />
      </Field>
      <Field label="What happened">
        <TextBox value={note} maxLength={2000} rows={2} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {isDom && features.consequences && subject !== me.user.id && (
        <>
          <Field label="Consequence">
            <SelectBox value={consequenceId} onChange={setConsequenceId}>
              <option value="">None</option>
              {(consequences.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </SelectBox>
          </Field>
          {consequenceId && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Due">
                  <TextInput type="date" value={due} min={today()} onChange={(e) => setDue(e.target.value)} />
                </Field>
                <Field label="By">
                  <TextInput type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} />
                </Field>
              </div>
              <SwitchRows>
                <SwitchRow label="Needs your approval" checked={approval} onChange={setApproval} />
              </SwitchRows>
            </>
          )}
        </>
      )}
    </Panel>
  );
}
