import { RulesScreen } from "../screens/RulesScreen";

/** Rules in reading order; numbers come from this order, so they're always 1, 2, 3… */
export const sortRules = <T extends { position: number; createdAt: string }>(rules: T[]) =>
  [...rules].sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));

export function RulesPage() {
  return <RulesScreen />;
}
