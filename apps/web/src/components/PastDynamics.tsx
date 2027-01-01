import type { Relationship } from "../api/types";
import { fmtDate, localDateOf } from "../lib/dates";

/** "Ended Oct 20, 2026". */
export function endedOn(rel: Relationship) {
  return `Ended ${fmtDate(localDateOf(new Date(rel.endedAt!)), { month: "short", day: "numeric", year: "numeric" })}`;
}

