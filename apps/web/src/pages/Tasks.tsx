import { CountRing, canCount, isCounted, readyToSend, useCountTap } from "../components/Count";
import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useDeleteTask, useSendDrafts, useTasks } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { Occurrence, Task } from "../api/types";
import { CompleteDialog, isOverdue } from "../components/OccurrenceCard";
import { RitualDialog, isRitual } from "../components/Ritual";
import { Button, Chip, Diamond, Empty, ErrorBox, Fab, Icon, IconButton, Loading, PageHeader, TextField, useSnackbar } from "../components/ui";
import { useCurrentOccurrences } from "../lib/currentOccurrences";
import { fmtClock, localDateOf, today } from "../lib/dates";
import { useRel } from "../lib/relationship";
import { useOpenTaskForm } from "../lib/taskForm";
import { isWarm } from "../lib/design";
import { AllTasksScreen } from "../screens/AllTasksScreen";

type Filter = "theirs" | "mine" | "paused" | null;

export function TasksPage() {
  return isWarm ? <AllTasksScreen /> : <LettersTasksPage />;
}

function LettersTasksPage() {
  const { rel, isDom, memberName, me, addsTasks } = useRel();
  const tasks = useTasks(rel.id);
  const navigate = useNavigate();
  const openTaskForm = useOpenTaskForm();
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState<Filter>(null);
  const { byTask } = useCurrentOccurrences();
  const [completing, setCompleting] = useState<Occurrence | null>(null);
  const drafts = (tasks.data ?? []).filter((t) => t.draft);
  // A Dominant sees whose tasks they are; with one submissive the chip names them.
  const others = rel.members.filter((m) => m.userId !== me.user.id);
  const theirLabel = others.length === 1 ? `Assigned to ${others[0]!.displayName}` : "Assigned to others";

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (tasks.data ?? [])
      .filter((t) => !t.draft)
      .filter((t) => !needle || t.title.toLowerCase().includes(needle) || t.summary.toLowerCase().includes(needle))
      .filter((t) =>
        filter === "mine" ? t.assigneeId === me.user.id : filter === "theirs" ? t.assigneeId !== me.user.id : filter === "paused" ? !!t.pausedAt : true,
      )
      .sort((a, b) => Number(b.active) - Number(a.active) || a.title.localeCompare(b.title));
  }, [tasks.data, q, filter, me.user.id]);
  const chip = (f: Exclude<Filter, null>, label: string) => (
    <Chip key={f} selected={filter === f} onClick={() => setFilter((v) => (v === f ? null : f))}>
      {label}
    </Chip>
  );

  return (
    <>
      <PageHeader title="All tasks" tools={<IconButton icon="search" label="Search tasks" onClick={() => setSearching((v) => !v)} />} />
      <div className="flex flex-col gap-3 px-4 pb-2 md:px-6">
        {(searching || q) && <TextField autoFocus placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tasks" />}
        <div className="flex flex-wrap gap-2">
          {isDom && others.length > 0 && chip("theirs", theirLabel)}
          {chip("mine", "Mine")}
          {chip("paused", "Paused")}
        </div>
      </div>
      {drafts.length > 0 && <KitReview drafts={drafts} />}
      {tasks.isLoading && <Loading />}
      {tasks.error && <ErrorBox error={tasks.error} onRetry={() => tasks.refetch()} />}
      {tasks.data && !list.length && (
        <div className="px-4 md:px-6">
          <Empty
            icon="checklist"
            title={q || filter ? "No matches" : "No tasks yet"}
            body={q || filter || isDom ? undefined : "Nothing has been set for you yet."}
          />
        </div>
      )}
      <ul className="px-4 md:px-6">
        {list.map((t) => {
          const mine = t.assigneeId === me.user.id;
          return (
            <li key={t.id} className="flex items-center gap-2 border-b border-outline-variant">
              <button
                type="button"
                onClick={() => navigate({ to: "/tasks/$taskId", params: { taskId: t.id } })}
                className="state-layer state-row flex min-w-0 flex-1 items-center gap-3 py-3.5 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className={t.active ? "block truncate text-body-large text-on-surface" : "block truncate text-body-large text-on-surface-variant"}>
                    {t.title}
                  </span>
                  <span className="block truncate text-body-medium text-on-surface-variant">
                    {t.summary}
                    {t.dueTime ? ` at ${fmtClock(t.dueTime)}` : ""}
                    {!mine && others.length > 1 ? ` · ${memberName(t.assigneeId)}` : ""}
                  </span>
                </span>
                {t.pausedAt && <span className="shrink-0 text-body-small text-on-surface-variant">paused</span>}
                {t.suggested && <span className="shrink-0 text-body-small text-on-surface-variant">suggested</span>}
              </button>
              <NowStatus occurrences={byTask.get(t.id) ?? []} mine={mine} onComplete={setCompleting} />
            </li>
          );
        })}
      </ul>
      {completing && !isRitual(completing) && <CompleteDialog o={completing} open onClose={() => setCompleting(null)} />}
      {completing && isRitual(completing) && <RitualDialog o={completing} open onClose={() => setCompleting(null)} />}
      {addsTasks && <Fab icon="add" label={isDom || rel.subTasks === "on" ? "New task" : "Suggest a task"} onClick={() => openTaskForm()} />}
    </>
  );
}

/** Tasks just added from a kit, for the Dominant to look over (edit, or drop) before whoever they're for gets them. */
function KitReview({ drafts }: { drafts: Task[] }) {
  const { rel, memberName } = useRel();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const send = useSendDrafts(rel.id);
  const remove = useDeleteTask(rel.id);
  const who = [...new Set(drafts.map((t) => memberName(t.assigneeId)))].join(" and ");
  const edit = (t: Task) => navigate({ to: "/tasks/$taskId/edit", params: { taskId: t.id } });
  return (
    <section aria-label="From a kit" className="mt-2 mb-6 px-4 md:px-6">
      <h2 className="eyebrow">From a kit</h2>
      <p className="mt-1 mb-2 text-body-large text-on-surface">{who} gets these once you send them.</p>
      <ul className="border-t border-outline-variant">
        {drafts.map((t) => (
          <li key={t.id} className="flex items-center gap-1 border-b border-outline-variant">
            <button type="button" onClick={() => edit(t)} className="state-layer state-row flex min-w-0 flex-1 flex-col items-start py-3 text-left">
              <span className="truncate text-body-large text-on-surface">{t.title}</span>
              <span className="truncate text-body-medium text-on-surface-variant">
                {t.summary}
                {t.dueTime ? ` at ${fmtClock(t.dueTime)}` : ""}
              </span>
            </button>
            <IconButton
              icon="delete"
              label={`Drop “${t.title}”`}
              disabled={remove.isPending}
              onClick={() => remove.mutate(t.id, { onSuccess: () => snack(`Dropped “${t.title}”`), onError: (e) => snack(errorMessage(e)) })}
            />
          </li>
        ))}
      </ul>
      <div className="mt-4">
        <Button
          icon="send"
          busy={send.isPending}
          onClick={() =>
            send.mutate(undefined, {
              onSuccess: (sent) => snack(`Sent ${sent.length} task${sent.length === 1 ? "" : "s"} to ${who}`),
              onError: (e) => snack(errorMessage(e)),
            })
          }
        >
          Send to {who}
        </Button>
      </div>
    </section>
  );
}

/** Today's state for a task, with a one-tap Done when it's the viewer's to do. */
function NowStatus({ occurrences, mine, onComplete }: { occurrences: Occurrence[]; mine: boolean; onComplete(o: Occurrence): void }) {
  const t = today();
  const countTap = useCountTap();
  const open = occurrences.find((o) => o.status === "pending" && (isOverdue(o) || localDateOf(new Date(o.dueAt)) === t));
  if (open && isCounted(open))
    return <CountRing o={open} onTap={mine && canCount(open, true, false) && !readyToSend(open) ? () => countTap(open) : undefined} disabled={!mine} />;
  if (open && mine)
    return (
      <button
        type="button"
        aria-label={`${isRitual(open) ? "Start" : "Mark"} “${open.title}”${isRitual(open) ? "" : " done"}`}
        className="state-layer grid size-10 shrink-0 place-items-center rounded-full"
        onClick={() => onComplete(open)}
      >
        <Diamond state={isOverdue(open) ? "owed" : "open"} />
      </button>
    );
  const todays = occurrences.find((o) => localDateOf(new Date(o.dueAt)) === t);
  if (todays?.status === "completed") return <span className="shrink-0 text-body-small text-on-surface-variant">done today</span>;
  if (occurrences.some((o) => o.status === "submitted")) return <span className="shrink-0 text-body-small text-on-surface-variant">waiting</span>;
  if (open && isOverdue(open)) return <span className="shrink-0 text-body-small text-error">overdue</span>;
  return null;
}
