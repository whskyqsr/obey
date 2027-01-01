/** Consequences, round 3 (boards 067, 068): what's owed, the list with its bolts, "Assign one now", and the editor. */
import { useState } from "react";
import { useAssignConsequence, useDeleteLibraryItem, useLibrary, useSaveLibraryItem, useTasks } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { Consequence } from "../api/types";
import { ErrorBox, Icon, Loading, PageHeader, cx, useSnackbar } from "../components/ui";
import {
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
import { OwedList, useOwed } from "../components/Owed";
import { LOCK_TIME_OPTIONS, fmtMinutes } from "../components/Chastity";
import { browserTimeZone, today } from "../lib/dates";
import { useOpenOnNew } from "../lib/newParam";
import { useRel } from "../lib/relationship";

const SEVERITY = ["Light", "Mild", "Moderate", "Strict", "Severe"];

/** Severity as five gold bolts, filled up to how heavy it is. With `onChange` each bolt is a button. */
export function Bolts({ level, onChange }: { level: number; onChange?(n: number): void }) {
  if (!onChange)
    return (
      <span className="flex shrink-0 text-warn" role="img" aria-label={`Severity ${level} of 5, ${SEVERITY[level - 1]}`}>
        {Array.from({ length: 5 }, (_, i) => (
          <Icon key={i} name="bolt" size={16} filled={i < level} className={cx("-mx-px", i >= level && "opacity-30")} />
        ))}
      </span>
    );
  return (
    <span className="flex items-center gap-3">
      <span role="radiogroup" aria-label="How hard" className="flex text-warn">
        {Array.from({ length: 5 }, (_, i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={level === i + 1}
            aria-label={SEVERITY[i]}
            onClick={() => onChange(i + 1)}
            className="state-layer flex size-9 items-center justify-center rounded-md"
          >
            <Icon name="bolt" size={22} filled={i < level} className={cx(i >= level && "opacity-30")} />
          </button>
        ))}
      </span>
      <span className="text-row text-on-surface">{SEVERITY[level - 1]}</span>
    </span>
  );
}

export function ConsequencesScreen() {
  const { rel, me, isDom, solo, features } = useRel();
  const list = useLibrary(rel.id, "consequences");
  const tasks = useTasks(rel.id);
  const [editing, setEditing] = useState<Consequence | "new" | null>(null);
  useOpenOnNew(() => setEditing("new"), isDom);
  const [picking, setPicking] = useState(false);
  const [assigning, setAssigning] = useState<Consequence | null>(null);
  // Whose consequences show as owed: your own, or for a Dominant, the submissive's.
  const whose = isDom && !solo ? rel.members.find((m) => m.role === "submissive" && m.userId !== me.user.id)?.userId : me.user.id;
  const owed = useOwed(whose);
  // How many tasks hand each one out on a miss.
  const usedBy = new Map<string, number>();
  for (const t of tasks.data ?? []) if (t.active && t.consequenceId) usedBy.set(t.consequenceId, (usedBy.get(t.consequenceId) ?? 0) + 1);
  const sorted = [...(list.data ?? [])].sort((a, b) => a.severity - b.severity || a.title.localeCompare(b.title));

  return (
    <div className="pb-6">
      <PageHeader title="Consequences" />
      {owed.owed.length + owed.excused.length > 0 && (
        <Group title="Owed" count={owed.owed.length}>
          <Rows>
            <OwedList {...owed} />
          </Rows>
        </Group>
      )}
      <Group title="List">
        {list.isLoading && <Loading />}
        {list.error && <ErrorBox error={list.error} onRetry={() => list.refetch()} />}
        {list.data && !list.data.length && (
          <EmptyState icon="bolt" title="No consequences yet" action={isDom && <RowButton onClick={() => setEditing("new")}>Add one</RowButton>} />
        )}
        {sorted.length > 0 && (
          <Rows>
            {sorted.map((c) => {
              const used = usedBy.get(c.id) ?? 0;
              const sub = [
                c.bodyMd.trim() || null,
                features.chastity && c.lockMinutes ? `adds ${fmtMinutes(c.lockMinutes)} to the lock` : null,
                used ? `used by ${used} task${used === 1 ? "" : "s"}` : null,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <ListRow
                  key={c.id}
                  title={c.title}
                  sub={sub || undefined}
                  trailing={<Bolts level={c.severity} />}
                  chevron={isDom}
                  onClick={isDom ? () => setEditing(c) : undefined}
                  label={isDom ? `Edit “${c.title}”` : undefined}
                />
              );
            })}
          </Rows>
        )}
        {isDom && sorted.length > 0 && (
          <div className="mt-4">
            <GhostButton onClick={() => setPicking(true)}>Assign one now</GhostButton>
          </div>
        )}
      </Group>
      <Panel open={picking} onClose={() => setPicking(false)} title="Assign which?">
        <Rows>
          {sorted.map((c) => (
            <ListRow
              key={c.id}
              title={c.title}
              trailing={<Bolts level={c.severity} />}
              onClick={() => {
                setPicking(false);
                setAssigning(c);
              }}
            />
          ))}
        </Rows>
      </Panel>
      {editing && <ConsequenceEditor consequence={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {assigning && <AssignPanel consequence={assigning} onClose={() => setAssigning(null)} />}
    </div>
  );
}

/** The consequence form (board 068): name, how hard, details, and time on the lock when chastity is on. */
export function ConsequenceEditor({ consequence, onClose }: { consequence: Consequence | null; onClose(): void }) {
  const { rel, features } = useRel();
  const snack = useSnackbar();
  const save = useSaveLibraryItem(rel.id, "consequences");
  const del = useDeleteLibraryItem(rel.id, "consequences");
  const [ask, askEl] = useAsk();
  const [title, setTitle] = useState(consequence?.title ?? "");
  const [body, setBody] = useState(consequence?.bodyMd ?? "");
  const [severity, setSeverity] = useState(consequence?.severity ?? 1);
  const [lock, setLock] = useState(consequence?.lockMinutes ? String(consequence.lockMinutes) : "");
  const dirty = useDirty([title, body, severity, lock]);
  const showLock = features.chastity || !!consequence?.lockMinutes;
  const ok = title.trim() !== "";
  const submit = () =>
    save.mutate(
      { id: consequence?.id, input: { title: title.trim(), bodyMd: body, severity, lockMinutes: showLock ? Number(lock) || null : null } },
      { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) },
    );
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={consequence ? "Edit consequence" : "New consequence"}
      footer={
        <>
          <PrimaryButton onClick={submit} disabled={!ok} busy={save.isPending}>
            Save
          </PrimaryButton>
          {consequence && (
            <TextAction
              tone="danger"
              onClick={() =>
                ask({ title: `Delete “${consequence.title}”?`, action: "Delete", danger: true }, () =>
                  del.mutate(consequence.id, { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) }),
                )
              }
            >
              Delete consequence
            </TextAction>
          )}
        </>
      }
    >
      <form
        className="contents"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) submit();
        }}
      >
        <Field label="Name">
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Write lines, 50" />
        </Field>
        <Field label="How hard">
          <Bolts level={severity} onChange={setSeverity} />
        </Field>
        <Field label="Details">
          <TextBox value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />
        </Field>
        {showLock && (
          <>
            <SwitchRows>
              <SwitchRow
                label="Adds time to the lock"
                checked={lock !== ""}
                onChange={(on) => setLock(on ? (LOCK_TIME_OPTIONS.find((o) => o.value)?.value ?? "") : "")}
              />
            </SwitchRows>
            {lock !== "" && (
              <Field label="How much">
                <SelectBox value={lock} onChange={setLock}>
                  {LOCK_TIME_OPTIONS.filter((o) => o.value).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </SelectBox>
              </Field>
            )}
          </>
        )}
        <button type="submit" hidden />
      </form>
      {askEl}
    </Panel>
  );
}

/** Hands out a consequence on its own; it shows up on their Today like a one-off task. */
function AssignPanel({ consequence, onClose }: { consequence: Consequence; onClose(): void }) {
  const { rel, me, features } = useRel();
  const snack = useSnackbar();
  const assign = useAssignConsequence(rel.id);
  const others = rel.members.filter((m) => m.userId !== me.user.id);
  const [assigneeId, setAssigneeId] = useState((others.find((m) => m.role === "submissive") ?? others[0] ?? rel.members[0])!.userId);
  const [date, setDate] = useState(today());
  const [allDay, setAllDay] = useState(true);
  const [dueTime, setDueTime] = useState("21:00");
  const [reason, setReason] = useState("");
  const [approvalRequired, setApprovalRequired] = useState(false);
  const dirty = useDirty([assigneeId, date, allDay, dueTime, reason, approvalRequired]);
  const lockTime = features.chastity ? consequence.lockMinutes : null;
  const submit = () =>
    assign.mutate(
      {
        id: consequence.id,
        input: { assigneeId, date, dueTime: allDay ? null : dueTime, timezone: browserTimeZone(), reason, approvalRequired },
      },
      {
        onSuccess: () => {
          snack(lockTime ? `Added ${fmtMinutes(lockTime)} to their lock` : "Consequence assigned");
          onClose();
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={`Assign “${consequence.title}”`}
      footer={
        <PrimaryButton onClick={submit} disabled={!date} busy={assign.isPending}>
          Assign
        </PrimaryButton>
      }
    >
      {rel.members.length > 2 && (
        <Field label="Who">
          <SelectBox value={assigneeId} onChange={setAssigneeId}>
            {rel.members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.displayName}
              </option>
            ))}
          </SelectBox>
        </Field>
      )}
      <Field label="Why (optional)">
        <TextBox value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} rows={2} />
      </Field>
      {lockTime ? (
        <p className="text-row-sub text-on-surface-variant">
          This adds {fmtMinutes(lockTime)} to their lock straight away. It needs a running lock with an end time.
        </p>
      ) : (
        <>
          <div className="flex gap-3">
            <Field label="Due">
              <TextInput type="date" value={date} min={today()} onChange={(e) => setDate(e.target.value)} />
            </Field>
            {!allDay && (
              <Field label="At">
                <TextInput type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} />
              </Field>
            )}
          </div>
          <SwitchRows>
            <SwitchRow label="Any time that day" checked={allDay} onChange={setAllDay} />
            <SwitchRow label="Needs your approval" checked={approvalRequired} onChange={setApprovalRequired} />
          </SwitchRows>
        </>
      )}
    </Panel>
  );
}
