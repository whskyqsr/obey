import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useDeleteTask, useSendDrafts, useTasks } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { Occurrence, Task } from "../api/types";
import { CountRing, canCount, isCounted, readyToSend, useCountTap } from "../components/Count";
import { CompleteDialog, isOverdue } from "../components/OccurrenceCard";
import { RitualDialog, isRitual } from "../components/Ritual";
import { Check, EmptyState, Group, ListRow, PrimaryButton, Rows, Status, TextInput, ToggleChip } from "../components/kit";
import { ErrorBox, Icon, IconButton, Loading, PageHeader, useSnackbar } from "../components/ui";
import { useCurrentOccurrences } from "../lib/currentOccurrences";
import { fmtClock, localDateOf, today } from "../lib/dates";
import { everyPhrase as often } from "./TaskPageParts";
import { useRel } from "../lib/relationship";
import { useOpenTaskForm } from "../lib/taskForm";

type Filter = "all" | "daily" | "weekly" | "once" | "paused" | "mine";

const freq = (t: Task) => t.schedule.rule?.freq ?? null;

/** Round 3 All tasks (board 051): filter chips, then one card of every task with today's box to tick it off. */
export function AllTasksScreen() {
  const { rel, isDom, memberName, me } = useRel();
  const tasks = useTasks(rel.id);
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const { byTask } = useCurrentOccurrences();
  const [completing, setCompleting] = useState<Occurrence | null>(null);
  const drafts = (tasks.data ?? []).filter((t) => t.draft);
  const others = rel.members.filter((m) => m.userId !== me.user.id);
  const live = (tasks.data ?? []).filter((t) => !t.draft);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return live
      .filter((t) => !needle || t.title.toLowerCase().includes(needle) || t.summary.toLowerCase().includes(needle))
      .filter((t) =>
        filter === "daily"
          ? freq(t) === "daily"
          : filter === "weekly"
            ? freq(t) === "weekly"
            : filter === "once"
              ? !freq(t)
              : filter === "paused"
                ? !!t.pausedAt
                : filter === "mine"
                  ? t.assigneeId === me.user.id
                  : true,
      )
      .sort(
        (a, b) =>
          Number(!!a.pausedAt) - Number(!!b.pausedAt) ||
          Number(b.active) - Number(a.active) ||
          (a.dueTime ?? "").localeCompare(b.dueTime ?? "") ||
          a.title.localeCompare(b.title),
      );
  }, [live, q, filter, me.user.id]);

  const filters: [Filter, string][] = [
    ["all", "All"],
    ["daily", "Daily"],
    ["weekly", "Weekly"],
    ["once", "Once"],
    ["paused", "Paused"],
    ...(isDom && others.length > 0 ? ([["mine", "Mine"]] as [Filter, string][]) : []),
  ];

  return (
    <>
      <PageHeader
        title="All tasks"
        subtitle={tasks.data ? `${live.length} task${live.length === 1 ? "" : "s"}` : undefined}
        tools={<IconButton icon="search" label="Search tasks" onClick={() => setSearching((v) => !v)} />}
      />
      <div className="mx-4 mb-4 flex flex-col gap-3 md:mx-6">
        {(searching || q) && <TextInput autoFocus placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tasks" />}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
          {filters.map(([f, label]) => (
            <ToggleChip key={f} on={filter === f} onClick={() => setFilter(f)}>
              {label}
            </ToggleChip>
          ))}
        </div>
      </div>
      {drafts.length > 0 && <KitReview drafts={drafts} />}
      {tasks.isLoading && <Loading />}
      {tasks.error && <ErrorBox error={tasks.error} onRetry={() => tasks.refetch()} />}
      {tasks.data && !list.length && (
        <EmptyState
          icon="checklist"
          title={q || filter !== "all" ? "No matches" : "No tasks yet"}
          body={q || filter !== "all" || isDom ? undefined : "Nothing has been set for you yet."}
        />
      )}
      {list.length > 0 && (
        <Group>
          <Rows>
            {list.map((t) => {
              const mine = t.assigneeId === me.user.id;
              const occ = byTask.get(t.id) ?? [];
              const bits = [
                `${often(t.summary)}${t.dueTime ? ` ${fmtClock(t.dueTime)}` : ""}`,
                t.steps.length ? `${t.steps.length} steps` : null,
                t.countMin != null || t.countMax != null ? "count" : null,
                !mine && others.length > 1 ? memberName(t.assigneeId) : null,
              ].filter(Boolean);
              return (
                <ListRow
                  key={t.id}
                  leadSeparate
                  lead={<TodayBox t={t} occurrences={occ} mine={mine} onComplete={setCompleting} />}
                  title={t.title}
                  dim={!t.active || !!t.pausedAt}
                  sub={t.pausedAt ? "Paused" : t.suggested ? <Status tone="waiting">Suggested</Status> : bits.join(" · ")}
                  onClick={() => void navigate({ to: "/tasks/$taskId", params: { taskId: t.id } })}
                />
              );
            })}
          </Rows>
        </Group>
      )}
      {completing && !isRitual(completing) && <CompleteDialog o={completing} open onClose={() => setCompleting(null)} />}
      {completing && isRitual(completing) && <RitualDialog o={completing} open onClose={() => setCompleting(null)} />}
    </>
  );
}

/** Today's box for a task: tick it when it's yours and due, a ring for a count, ticked once done, a pause sign while paused. */
function TodayBox({ t, occurrences, mine, onComplete }: { t: Task; occurrences: Occurrence[]; mine: boolean; onComplete(o: Occurrence): void }) {
  const d = today();
  const countTap = useCountTap();
  const open = occurrences.find((o) => o.status === "pending" && (isOverdue(o) || localDateOf(new Date(o.dueAt)) === d));
  const todays = occurrences.find((o) => localDateOf(new Date(o.dueAt)) === d);
  const wrap = (c: ReactNode) => <span className="grid size-10 place-items-center">{c}</span>;
  if (t.pausedAt) return wrap(<Icon name="pause_circle" size={24} className="text-outline" />);
  if (open && isCounted(open))
    return wrap(<CountRing o={open} onTap={mine && canCount(open, true, false) && !readyToSend(open) ? () => countTap(open) : undefined} disabled={!mine} />);
  if (open && mine)
    return (
      <button
        type="button"
        aria-label={`${isRitual(open) ? "Start" : "Mark"} “${open.title}”${isRitual(open) ? "" : " done"}`}
        className="state-layer grid size-10 place-items-center rounded-md"
        onClick={() => onComplete(open)}
      >
        <Check on={false} tone={isOverdue(open) ? "missed" : "accent"} />
      </button>
    );
  if (todays?.status === "missed" || (open && isOverdue(open))) return wrap(<Check on={false} tone="missed" />);
  if (todays?.status === "excused") return wrap(<Check on={false} tone="off" />);
  return wrap(<Check on={todays?.status === "completed"} />);
}

/** Tasks just added from a kit, for the Dominant to look over (edit, or drop) before whoever they're for gets them. */
function KitReview({ drafts }: { drafts: Task[] }) {
  const { rel, memberName } = useRel();
  const navigate = useNavigate();
  const openTaskForm = useOpenTaskForm();
  const snack = useSnackbar();
  const send = useSendDrafts(rel.id);
  const remove = useDeleteTask(rel.id);
  const who = [...new Set(drafts.map((t) => memberName(t.assigneeId)))].join(" and ");
  return (
    <Group title={`From a kit: ${who} gets these once you send them`}>
      <Rows>
        {drafts.map((t) => (
          <ListRow
            key={t.id}
            title={t.title}
            sub={`${often(t.summary)}${t.dueTime ? ` ${fmtClock(t.dueTime)}` : ""}`}
            trailing={
              <>
                <IconButton icon="edit" label={`Edit “${t.title}”`} onClick={() => openTaskForm({ id: t.id })} />
                <IconButton
                  icon="delete"
                  label={`Drop “${t.title}”`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(t.id, { onSuccess: () => snack(`Dropped “${t.title}”`), onError: (err) => snack(errorMessage(err)) })}
                />
              </>
            }
          />
        ))}
      </Rows>
      <div className="mt-3">
        <PrimaryButton
          busy={send.isPending}
          onClick={() =>
            send.mutate(undefined, {
              onSuccess: (sent) => snack(`Sent ${sent.length} task${sent.length === 1 ? "" : "s"} to ${who}`),
              onError: (e) => snack(errorMessage(e)),
            })
          }
        >
          Send to {who}
        </PrimaryButton>
      </div>
    </Group>
  );
}

