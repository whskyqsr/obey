import { useState } from "react";
import { useEditOccurrence, useTaskHistory, useUndoComplete, useUnskip } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { HistoryEntry } from "../api/types";
import { fmtDate, fmtDateTime } from "../lib/dates";
import { useRel } from "../lib/relationship";
import { Button, cx, Dialog, ErrorBox, Loading, SegmentedButtons, TextArea, TextField, useSnackbar } from "./ui";

/**
 * What a Dominant can set an entry to; "cancelled" (Skipped) only as where a skipped one starts, and "pending" (Not done)
 * for one done before it's due, which opens it again.
 */
type Fixable = "completed" | "missed" | "excused" | "cancelled" | "pending";

const LABEL: Record<HistoryEntry["status"], { label: string; tone: "primary" | "error" | "tertiary" | "neutral" }> = {
  pending: { label: "To do", tone: "neutral" },
  submitted: { label: "Awaiting review", tone: "tertiary" },
  completed: { label: "Done", tone: "primary" },
  missed: { label: "Missed", tone: "error" },
  excused: { label: "Excused", tone: "neutral" },
  cancelled: { label: "Skipped", tone: "neutral" },
};

/** `2026-10-16T21:30` in the browser's zone, for <input type="datetime-local">. */
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** Past occurrences of a task, and skipped ones to come. A Dominant can tap one to correct it, or bring a skip back. */
export function TaskHistory({ taskId }: { taskId: string }) {
  const { rel, me, isDom, memberName, features } = useRel();
  const history = useTaskHistory(rel.id, taskId);
  const [editing, setEditing] = useState<HistoryEntry | null>(null);
  const entries = history.data?.pages.flat() ?? [];

  return (
    <section>
      {history.isLoading && <Loading />}
      {history.error && <ErrorBox error={history.error} onRetry={() => history.refetch()} />}
      {history.data && entries.length === 0 && <p className="text-body-large text-on-surface-variant">Nothing yet.</p>}
      {entries.length > 0 && (
        <ul className="flex flex-col divide-y divide-outline-variant">
          {entries.map((h) => {
            const s = LABEL[h.status];
            return (
              <li key={h.id}>
                <button
                  type="button"
                  disabled={!isDom}
                  onClick={() => setEditing(h)}
                  className="state-layer state-row flex w-full items-center gap-3 py-4 text-left disabled:cursor-default"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-body-large text-on-surface">
                      {fmtDate(h.originalDate, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                    </div>
                    <div className={cx("truncate text-body-medium", h.status === "missed" ? "text-error" : "text-on-surface-variant")}>
                      {s.label}
                      {h.completedAt ? ` · ${fmtDateTime(h.completedAt)}` : h.status === "pending" ? ` · due ${fmtDateTime(h.dueAt)}` : ""}
                      {h.syncedAt && ` · offline, synced ${fmtDateTime(h.syncedAt)}`}
                      {h.editedBy && ` · edited by ${h.editedBy === me.user.id ? "you" : memberName(h.editedBy)}`}
                    </div>
                  </div>
                  {h.noteMd ? (
                    <span className="max-w-[45%] truncate font-serif text-[16px] text-on-surface-variant italic">“{h.noteMd}”</span>
                  ) : (
                    features.points &&
                    h.pointsDelta !== 0 && (
                      <span className="text-body-large text-on-surface-variant tabular-nums">{h.pointsDelta > 0 ? `+${h.pointsDelta}` : h.pointsDelta}</span>
                    )
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {history.hasNextPage && (
        <Button variant="text" className="mt-2 -ml-3" busy={history.isFetchingNextPage} onClick={() => history.fetchNextPage()}>
          Show older
        </Button>
      )}
      {editing &&
        (editing.status === "cancelled" && new Date(editing.dueAt) > new Date() ? (
          <UnskipEntry entry={editing} onClose={() => setEditing(null)} />
        ) : (
          <EditEntry entry={editing} onClose={() => setEditing(null)} />
        ))}
    </section>
  );
}

function EditEntry({ entry, onClose }: { entry: HistoryEntry; onClose(): void }) {
  const { rel } = useRel();
  const snack = useSnackbar();
  const edit = useEditOccurrence(rel.id);
  const reopen = useUndoComplete(rel.id);
  const reopenable = (entry.status === "completed" || entry.status === "submitted") && new Date(entry.dueAt) > new Date();
  const [status, setStatus] = useState<Fixable>(entry.status === "submitted" ? "completed" : (entry.status as Fixable));
  const [doneAt, setDoneAt] = useState(toLocalInput(entry.completedAt ?? entry.dueAt));
  const [note, setNote] = useState(entry.noteMd ?? "");

  function save() {
    if (status === "pending") {
      reopen.mutate(entry.id, { onSuccess: () => (snack("Marked not done"), onClose()), onError: (e) => snack(errorMessage(e)) });
      return;
    }
    edit.mutate(
      {
        id: entry.id,
        change: {
          status: status as Exclude<Fixable, "cancelled" | "pending">,
          ...(status === "completed" && doneAt ? { completedAt: new Date(doneAt).toISOString() } : {}),
          noteMd: note.trim() ? note : null,
        },
      },
      {
        onSuccess: () => {
          snack("History updated");
          onClose();
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Change ${fmtDate(entry.originalDate, { weekday: "short", month: "short", day: "numeric" })}`}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={edit.isPending || reopen.isPending} disabled={status === "cancelled"} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <SegmentedButtons<Fixable>
          value={status}
          onChange={setStatus}
          options={[
            ...(reopenable ? [{ value: "pending" as const, label: "Not done" }] : []),
            { value: "completed", label: "Done" },
            { value: "missed", label: "Missed" },
            { value: "excused", label: "Excused" },
            ...(entry.status === "cancelled" ? [{ value: "cancelled" as const, label: "Skipped" }] : []),
          ]}
          className="w-full"
        />
        {status === "completed" && <TextField label="Done at" type="datetime-local" value={doneAt} onChange={(e) => setDoneAt(e.target.value)} />}
        {status !== "pending" && <TextArea label="Note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />}
      </div>
    </Dialog>
  );
}

/** A skipped due date still to come: a Dominant can bring it back, due as before. */
function UnskipEntry({ entry, onClose }: { entry: HistoryEntry; onClose(): void }) {
  const { rel } = useRel();
  const snack = useSnackbar();
  const unskip = useUnskip(rel.id);
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Unskip ${fmtDate(entry.originalDate, { weekday: "short", month: "short", day: "numeric" })}?`}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button
            busy={unskip.isPending}
            onClick={() => unskip.mutate(entry.id, { onSuccess: () => (snack("Unskipped"), onClose()), onError: (e) => snack(errorMessage(e)) })}
          >
            Unskip
          </Button>
        </>
      }
    >
      <p className="text-body-large text-on-surface-variant">Due {fmtDateTime(entry.dueAt)}.</p>
    </Dialog>
  );
}
