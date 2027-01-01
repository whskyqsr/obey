import type { HistoryEntry } from "../api/types";
import { Check, ListRow, Rows, TextAction } from "../components/kit";
import { fmtDate, fmtTime, localDateOf, today } from "../lib/dates";
import { useRel } from "../lib/relationship";

/** Board 053: one row a day, newest first; a tick box for how it went, the day, and what happened under it. */
export function TaskHistoryList({
  entries,
  canEdit,
  onOpen,
  more,
}: {
  entries: HistoryEntry[];
  canEdit: boolean;
  onOpen(h: HistoryEntry): void;
  more?: { busy: boolean; load(): void };
}) {
  const { me, memberName, features } = useRel();
  return (
    <div className="mx-4 md:mx-6">
      <Rows>
        {entries.map((h) => {
          const day = h.originalDate;
          const title = day === today() ? "Today" : fmtDate(day, { weekday: "short", month: "short", day: "numeric", year: day.slice(0, 4) === today().slice(0, 4) ? undefined : "numeric" });
          const sub = [
            what(h),
            h.noteMd ? h.noteMd : null,
            features.points && h.pointsDelta !== 0 ? `${h.pointsDelta > 0 ? "+" : ""}${h.pointsDelta} points` : null,
            h.syncedAt ? "sent offline" : null,
            h.editedBy ? `changed by ${h.editedBy === me.user.id ? "you" : memberName(h.editedBy)}` : null,
          ]
            .filter(Boolean)
            .join(" · ");
          return <ListRow key={h.id} lead={lead(h)} title={title} sub={sub} onClick={canEdit ? () => onOpen(h) : undefined} />;
        })}
      </Rows>
      {more && (
        <div className="mt-2">
          <TextAction onClick={more.load}>{more.busy ? "Loading…" : "Show older"}</TextAction>
        </div>
      )}
    </div>
  );
}

function lead(h: HistoryEntry) {
  if (h.status === "completed") return <Check on />;
  if (h.status === "missed" || (h.status === "pending" && new Date(h.dueAt) < new Date())) return <Check on={false} tone="missed" />;
  if (h.status === "excused" || h.status === "cancelled") return <Check on={false} tone="off" />;
  return <Check on={false} />;
}

function what(h: HistoryEntry): string {
  const at = h.completedAt ? fmtTime(h.completedAt) : null;
  const late = h.completedAt && new Date(h.completedAt) > new Date(h.dueAt) ? "late" : null;
  switch (h.status) {
    case "completed":
      return [`Done${at ? ` ${at}` : ""}`, late].filter(Boolean).join(" · ");
    case "submitted":
      return `Sent${at ? ` ${at}` : ""}, waiting for approval`;
    case "missed":
      return "Missed";
    case "excused":
      return "Excused";
    case "cancelled":
      return "Skipped";
    default:
      return localDateOf(new Date(h.dueAt)) === today() ? `Due ${fmtTime(h.dueAt)}` : `Due ${fmtDate(localDateOf(new Date(h.dueAt)))}`;
  }
}
