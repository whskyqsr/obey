
import { SettingsScreen } from "../screens/SettingsScreen";

/** Settings' own pages. "Your dynamic" is a page of its own, linked from the list. */
export const SETTINGS_SECTIONS = [
  { id: "you", label: "You" },
  { id: "notifications", label: "Notifications" },
  { id: "look", label: "Look and privacy" },
  { id: "features", label: "Features" },
  { id: "past", label: "Past dynamics" },
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["id"];

/**
 * Settings. On phones a list of settings with their values (each group opens its own page); on wide screens the
 * groups sit in a list beside the open one.
 */
export function SettingsPage({ section }: { section?: SettingsSection }) {
  return <SettingsScreen section={section} />;
}

