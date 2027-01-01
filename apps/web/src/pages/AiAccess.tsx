import type { Relationship } from "../api/types";
import { API_URL } from "../env";

import { AiAccessScreen } from "../screens/AiAccessScreen";

export const MCP_URL = `${API_URL}/mcp`;

/** What a call did, in the words of the history list: "added a plan". */
const DID: Record<string, string> = {
  list_dynamics: "looked up your dynamics",
  get_tasks_due: "read tasks due",
  list_tasks: "read the tasks",
  get_pending: "read what's waiting",
  get_calendar: "read the calendar",
  list_rules: "read the rules",
  list_protocols: "read the protocols",
  list_rewards: "read the rewards",
  list_consequences: "read the consequences",
  get_rule_log: "read broken rules",
  get_balances: "read points",
  get_agreement: "read the agreement",
  get_limits: "read limits",
  list_notes: "read notes",
  get_stats: "read stats",
  get_moods: "read moods",
  get_month: "read the monthly review",
  request_more_time: "asked for more time",
  request_more_time_today: "asked for more time",
  decide_request: "answered a request",
  review_task: "reviewed a task",
  complete_task: "marked a task done",
  skip_task: "skipped a task",
  excuse_task: "excused a task",
  add_plan: "added a plan",
  edit_plan: "changed a plan",
  delete_plan: "deleted a plan",
  add_note: "wrote a note",
  edit_note: "changed a note",
  delete_note: "deleted a note",
  create_task: "added a task",
  edit_task: "changed a task",
  delete_task: "deleted a task",
  add_rule: "added a rule",
  edit_rule: "changed a rule",
  delete_rule: "deleted a rule",
  add_protocol: "added a protocol",
  edit_protocol: "changed a protocol",
  delete_protocol: "deleted a protocol",
  log_broken_rule: "logged a broken rule",
  add_reward: "added a reward",
  edit_reward: "changed a reward",
  delete_reward: "deleted a reward",
  redeem_reward: "spent points on a reward",
  get_redemptions: "read rewards spent",
  mark_reward_given: "gave a reward",
  add_consequence: "added a consequence",
  edit_consequence: "changed a consequence",
  delete_consequence: "deleted a consequence",
  assign_consequence: "assigned a consequence",
};
export const didWords = (tool: string) => DID[tool] ?? tool.replaceAll("_", " ");

/** "Waiting on Kitten", "On", "Off": the AI access row's state on Your dynamic. */
export function aiAccessState(rel: Relationship, myId: string): string {
  const me = rel.members.find((m) => m.userId === myId);
  if (!me?.aiAccess) return "Off";
  const waiting = rel.members.filter((m) => !m.aiAccess);
  return waiting.length === 0 ? "On" : `Waiting on ${waiting.map((m) => m.displayName).join(", ")}`;
}

export function AiAccessPage() {
  return <AiAccessScreen />;
}
