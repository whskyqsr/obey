import { useNavigate } from "@tanstack/react-router";
import type { Occurrence, Task } from "../api/types";
import { useDeleteTask, usePauseTask, useOccurrences, useTaskStats, useTasks } from "../api/hooks";
import { errorMessage } from "../api/client";
import { MarkdownEditor } from "../components/MarkdownEditor";
import { OccurrenceCard, isOverdue } from "../components/OccurrenceCard";
import { useCurrentOccurrences } from "../lib/currentOccurrences";
import { TaskHistory } from "../components/TaskHistory";
import { BackLink, Button, Diamond, type DiamondState, ErrorBox, IconButton, Loading, OverflowMenu, useSnackbar, cx } from "../components/ui";
import { addDays, daysBetween, fmtClock, fmtDate, fmtRelative, localDateOf, startOfWeek, today } from "../lib/dates";
import { canEditTask, useRel } from "../lib/relationship";
import { useOpenTaskForm } from "../lib/taskForm";
import { SuggestionCard } from "../components/NeedsYou";
import { useBack } from "../lib/useBack";
import { useConfirm } from "../lib/useConfirm";
import { isWarm } from "../lib/design";
import { TaskFigures, WarmComments, WeekChecks, taskEyebrow } from "../screens/TaskPageParts";

function useTask(taskId: string) {
  const { rel } = useRel();
  const tasks = useTasks(rel.id);
  const task = tasks.data?.find((t) => t.id === taskId);
  const gate = tasks.isLoading ? (
    <Loading />
  ) : tasks.error ? (
    <ErrorBox error={tasks.error} onRetry={() => tasks.refetch()} />
  ) : !task ? (
    <ErrorBox error="That task doesn't exist any more." />
  ) : null;
  return { task, gate };
}

/** One task: what it is, how it's going, and what's due now. History and editing live under the ⋮ menu. */
/** `onClose` shows it as Today's side panel on wide screens: a close button instead of back, plus open-as-page. */
/** `occurrenceId` is the one a notification was about: it shows first even after it's settled, e.g. yesterday's done. */
export function TaskPage({ taskId, onClose, occurrenceId }: { taskId: string; onClose?: () => void; occurrenceId?: string }) {
  const { task, gate } = useTask(taskId);
  return gate ?? <TaskView task={task!} onClose={onClose} occurrenceId={occurrenceId} />;
}

function TaskView({ task, onClose, occurrenceId }: { task: Task; onClose?: () => void; occurrenceId?: string }) {
  const state = useRel();
  const { rel, me, isDom, memberName, features } = state;
  const editable = canEditTask(state, task);
  // A submissive takes back a suggestion rather than deleting a task.
  const withdraw = task.suggested && !isDom;
  const navigate = useNavigate();
  const openTaskForm = useOpenTaskForm();
  const snack = useSnackbar();
  const del = useDeleteTask(rel.id);
  const pause = usePauseTask(rel.id);
  const setPaused = (paused: boolean) =>
    pause.mutate({ id: task.id, pause: paused }, { onSuccess: () => snack(paused ? "Paused" : "Resumed"), onError: (e) => snack(errorMessage(e)) });
  const [confirm, confirmEl] = useConfirm();
  const { byTask, query } = useCurrentOccurrences();
  const stats = useTaskStats(rel.id, task.id);
  const due = byTask.get(task.id) ?? [];
  const linked = occurrenceId && !due.some((o) => o.id === occurrenceId) ? query.data?.find((o) => o.id === occurrenceId && o.seriesId === task.id) : undefined;
  const current = linked ? [linked, ...due] : due;
  const back = useBack(() => navigate({ to: "/" }));

  const menu = [
    ...(editable ? [{ label: "Edit", icon: "edit", onClick: () => openTaskForm({ id: task.id }) }] : []),
    ...(isDom && !task.suggested
      ? [task.pausedAt ? { label: "Resume", icon: "play_arrow", onClick: () => setPaused(false) } : { label: "Pause", icon: "pause", onClick: () => setPaused(true) }]
      : []),
    ...(editable
      ? [
          {
            label: withdraw ? "Withdraw" : "Delete",
            icon: "delete",
            danger: true,
            onClick: () =>
              confirm(withdraw ? `Withdraw “${task.title}”?` : `Delete “${task.title}”? Upcoming occurrences are removed; finished ones stay in the history.`, () =>
                del.mutate(task.id, {
                  onSuccess: () => {
                    snack(withdraw ? "Withdrawn" : "Task deleted");
                    // Back to the list of tasks, wherever it was opened from.
                    void navigate({ to: "/tasks", replace: true });
                  },
                  onError: (e) => snack(errorMessage(e)),
                }),
              ),
          },
        ]
      : []),
  ];

  const s = stats.data;
  const eyebrow = [
    `${task.summary}${task.dueTime ? ` by ${fmtClock(task.dueTime)}` : ", all day"}`,
    task.assigneeId !== me.user.id ? memberName(task.assigneeId) : null,
    features.points && task.points !== 0 ? `${task.points > 0 ? "+" : ""}${task.points}` : null,
    task.assignedConsequenceId ? "consequence" : null,
    task.approvalRequired ? "approved by you" : null,
    task.proofRequired ? "with a photo" : null,
    task.pausedAt ? "paused" : null,
    task.suggested ? "suggested" : null,
  ].filter(Boolean);
  const dom = rel.members.find((m) => m.role !== "submissive" && m.userId !== me.user.id);
  return (
    <div className="flex flex-col">
      <header className={cx("flex min-h-10 items-center gap-1 px-2 pt-3 md:px-4 md:pt-6", onClose && "sticky top-0 z-20 bg-surface")}>
        <div className="min-w-0 flex-1 pl-2">{!onClose && <BackLink label="Back" onClick={back} />}</div>
        <IconButton icon="history" label="History" onClick={() => navigate({ to: "/tasks/$taskId/history", params: { taskId: task.id } })} />
        {onClose && <IconButton icon="open_in_full" label="Open as a page" onClick={() => navigate({ to: "/tasks/$taskId", params: { taskId: task.id } })} />}
        {menu.length > 0 && <OverflowMenu items={menu} />}
        {onClose && <IconButton icon="close" label="Close" onClick={onClose} />}
      </header>
      <div className={cx("flex flex-col px-4 pb-10 md:px-6", !isWarm && "max-w-3xl lg:px-16")}>
        {isWarm ? (
          <>
            <p className="mt-4 text-meta font-semibold tracking-wide text-primary uppercase">
              {[taskEyebrow(task, me.user.id, memberName, features.points), task.pausedAt ? "paused" : null, task.suggested ? "suggested" : null].filter(Boolean).join(" · ")}
            </p>
            <h1 className="mt-1 font-serif text-page-title text-on-surface">{task.title}</h1>
          </>
        ) : (
          <>
            <p className="mt-4 text-label-medium tracking-[0.12em] text-on-surface-variant uppercase">{eyebrow.join(" · ")}</p>
            <h1 className="mt-1 font-serif text-[46px] leading-[1.05] text-on-surface md:text-[56px]">{task.title}</h1>
          </>
        )}

        {task.pausedAt && (
          <div className="mt-4 flex items-center gap-3">
            <p className="flex-1 text-body-large text-on-surface-variant">Paused since {fmtDate(localDateOf(new Date(task.pausedAt)))}.</p>
            {isDom && (
              <Button variant="outlined" busy={pause.isPending} onClick={() => setPaused(false)}>
                Resume
              </Button>
            )}
          </div>
        )}
        {task.suggested && (
          <div className="mt-4">
            {isDom ? (
              <SuggestionCard t={task} onPage />
            ) : (
              <p className="flex items-center gap-3 text-body-large text-on-surface-variant">
                <Diamond state="waiting" />
                Waiting for {dom ? memberName(dom.userId) : "a Dominant"} to approve it.
              </p>
            )}
          </div>
        )}
        {query.isLoading && <Loading />}
        {query.data && !current.length && !task.pausedAt && !task.suggested && <p className="mt-4 text-body-large text-on-surface-variant">Nothing due in the next week.</p>}
        <div className={cx("mt-2 flex flex-col", !isWarm && "divide-y divide-outline-variant")}>
          {current.map((o, i) => (
            <OccurrenceCard
              key={o.id}
              o={o}
              plain
              linkTask={false}
              afterDue={
                // Round 3 (board 052): the week and the figures sit under the first due row, above its actions.
                isWarm && i === 0 && !task.suggested ? (
                  <>
                    <WeekChecks taskId={task.id} />
                    {s && <TaskFigures s={s} />}
                  </>
                ) : undefined
              }
            />
          ))}
        </div>
        {isWarm && current[0] && !task.suggested && <WarmComments o={current[0]} />}

        {!task.suggested && !isWarm && <ThisWeek taskId={task.id} />}
        {!task.suggested && isWarm && !current.length && <WeekChecks taskId={task.id} />}
        {s && !task.suggested && isWarm && !current.length && <TaskFigures s={s} />}
        {s && !task.suggested && !isWarm && (
          <dl className="mt-8 grid grid-cols-3 gap-4">
            <Stat label="done" value={s.rate === null ? "–" : `${Math.round(s.rate * 100)}%`} sub={`${s.done} of ${s.done + s.missed}`} />
            <Stat label="streak" value={String(s.streak)} sub={`best ${s.bestStreak}`} />
            <Stat label="missed" value={String(s.missed)} sub={s.lastDoneAt ? `last done ${fmtRelative(s.lastDoneAt)}` : "never done yet"} />
          </dl>
        )}

        {task.bodyMd && (
          <section className="mt-8">
            <h2 className="mb-2 text-label-medium tracking-[0.12em] text-on-surface-variant uppercase">Details</h2>
            <MarkdownEditor value={task.bodyMd} onChange={() => {}} editable={false} bare />
          </section>
        )}
      </div>
      {confirmEl}
    </div>
  );
}

/** This week as a row of diamonds, one per day the task falls on, as in the mockup. */
function ThisWeek({ taskId }: { taskId: string }) {
  const { rel, me } = useRel();
  const from = startOfWeek(today(), me.user.weekStart ?? "sun");
  const days = daysBetween(from, addDays(from, 6));
  const occ = useOccurrences(rel.id, from, days[6]!);
  const mine = (occ.data ?? []).filter((o) => o.seriesId === taskId && o.status !== "cancelled");
  if (!mine.length) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-label-medium tracking-[0.12em] text-on-surface-variant uppercase">This week</h2>
      <div className="grid grid-cols-7 text-center">
        {days.map((d) => {
          const o = mine.find((x) => localDateOf(new Date(x.dueAt)) === d);
          return (
            <div key={d} className="flex flex-col items-center gap-1.5">
              {o ? <Diamond state={diamondState(o)} size={14} /> : <span className="h-[14px]" />}
              <span className="text-label-small text-on-surface-variant">{fmtDate(d, { weekday: "narrow" })}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function diamondState(o: Occurrence): DiamondState {
  if (o.status === "completed") return "done";
  if (o.status === "missed" || isOverdue(o)) return "owed";
  if (o.status === "submitted") return "waiting";
  if (o.status === "excused") return "off";
  return "open";
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="min-w-0">
      <dd className="font-serif text-[34px] leading-none text-on-surface">{value}</dd>
      <dt className="mt-1 text-label-medium text-on-surface-variant">{label}</dt>
      <dd className="truncate text-body-small text-on-surface-variant">{sub}</dd>
    </div>
  );
}

export function TaskHistoryPage({ taskId }: { taskId: string }) {
  const { task, gate } = useTask(taskId);
  const navigate = useNavigate();
  const back = useBack(() => navigate({ to: "/tasks/$taskId", params: { taskId } }));
  if (gate) return gate;
  return (
    <div className={cx("flex flex-col px-4 pb-10 md:px-6", !isWarm && "lg:px-16")}>
      <header className="flex min-h-10 items-center gap-1 pt-3 md:pt-6">
        <div className="min-w-0 flex-1">
          <BackLink label={task!.title} onClick={back} />
        </div>
      </header>
      <h1 className={isWarm ? "mt-4 mb-4 font-serif text-page-title text-on-surface" : "mt-4 mb-4 font-serif text-[46px] leading-[1.05] text-on-surface md:text-[56px]"}>History</h1>
      <div className={isWarm ? "-mx-4 md:-mx-6" : "max-w-3xl"}>
        <TaskHistory taskId={taskId} />
      </div>
    </div>
  );
}
