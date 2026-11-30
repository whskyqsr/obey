import type { Me, Relationship } from "../api/types";
import { fmtDate, localDateOf } from "../lib/dates";
import { relTitle } from "../lib/relationship";
import { Avatar } from "./Avatar";
import { Icon } from "./ui";

/** "Ended Oct 20, 2026". */
export function endedOn(rel: Relationship) {
  return `Ended ${fmtDate(localDateOf(new Date(rel.endedAt!)), { month: "short", day: "numeric", year: "numeric" })}`;
}

/** Ended dynamics between hairlines, each opening read-only. From Settings, and from starting a new one. */
export function PastDynamicList({ me, past, onOpen }: { me: Me; past: Relationship[]; onOpen(id: string): void }) {
  return (
    <ul className="flex flex-col divide-y divide-outline-variant border-y border-outline-variant">
      {past.map((r) => {
        const who = r.members.find((m) => m.userId !== me.user.id);
        return (
          <li key={r.id}>
            <button type="button" onClick={() => onOpen(r.id)} className="state-layer state-row flex min-h-16 w-full items-center gap-4 py-3 text-left">
              {who && <Avatar userId={who.userId} name={who.displayName} version={who.avatarVersion ?? null} size={36} />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body-large text-on-surface">{relTitle(r, me.user.id)}</span>
                <span className="block truncate text-body-medium text-on-surface-variant">{endedOn(r)}</span>
              </span>
              <Icon name="chevron_right" size={18} className="text-on-surface-variant" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
