import { RulesScreen } from "../screens/RulesScreen";

/** Rules in reading order; numbers come from this order, so they're always 1, 2, 3… */
export const sortRules = <T extends { position: number; createdAt: string }>(rules: T[]) =>
  [...rules].sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));

/** 1 → i, 4 → iv, 12 → xii. */
export function roman(n: number): string {
  const table: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let out = "";
  for (const [v, sym] of table) while (n >= v) (out += sym), (n -= v);
  return out;
}

export function RulesPage() {
  return <RulesScreen />;
}
