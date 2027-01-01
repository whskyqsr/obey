import type { CurfewInput } from "../api/types";
import { CurfewScreen } from "../screens/CurfewScreen";

/** "22:00" as "10:00 PM". */
export function fmtClock(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return new Date(2026, 0, 5, h, m).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** "Home by 10:00 PM, in until 6:00 AM", or with weekends "Sun–Thu by 10:00 PM, Fri–Sat by 12:00 AM, in until 6:00 AM". */
export function describeCurfew(c: CurfewInput) {
  const by = c.weekendTime ? `Sun–Thu by ${fmtClock(c.time)}, Fri–Sat by ${fmtClock(c.weekendTime)}` : `Home by ${fmtClock(c.time)}`;
  return `${by}, in until ${fmtClock(c.until)}`;
}

/** A sub's curfew: home by a time each night and in until morning. A Dominant sets it; the sub sees what it is. */
export function CurfewPage() {
  return <CurfewScreen />;
}
