import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Features } from "@obey/contracts";
import { z } from "zod";
import { type Call, failed, text } from "./tools.js";

type Logged = <A extends object>(tool: string, run: (args: A) => Promise<CallToolResult>) => (args: A) => Promise<CallToolResult>;

/**
 * Every app route a reward or consequence tool reaches. Points adjustments stay in the app, and so does lock time: a
 * reward or consequence that changes a chastity lock can be read and deleted here, but not made, assigned or given.
 */
export const REWARD_ROUTES = [
  "GET /relationships/:id/ledger",
  "POST /relationships/:id/rewards",
  "PATCH /rewards/:id",
  "DELETE /rewards/:id",
  "POST /rewards/:id/redeem",
  "POST /ledger/:id/redeemed",
  "POST /relationships/:id/consequences",
  "PATCH /consequences/:id",
  "DELETE /consequences/:id",
  "POST /consequences/:id/assign",
];

const relationshipId = z.string().uuid().describe("The dynamic's id, from list_dynamics.");
const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date like 2026-11-24");
const time = z.string().regex(/^\d{2}:\d{2}$/).describe("24-hour time, e.g. 21:30.");

const read = { readOnlyHint: true, openWorldHint: false };
const change = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const removal = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };

const defined = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const LOCK_IN_APP = "Lock time stays in the app.";

interface Item {
  id: string;
  lockMinutes?: number | null;
}

export function registerRewardTools(server: McpServer, call: Call, logged: Logged) {
  const act = async (method: "POST" | "PATCH" | "DELETE", url: string, payload?: unknown) => {
    const res = await call(method, url, payload);
    if (res.status >= 400) {
      const body = res.body as { error?: string; details?: { message?: string }[] } | undefined;
      const detail = Array.isArray(body?.details) ? body.details.map((d) => d.message).filter(Boolean).join("; ") : "";
      return failed([body?.error ?? `Fealty said no (${res.status}).`, detail].filter(Boolean).join(": "));
    }
    return text(res.status === 204 ? { done: true } : res.body);
  };

  const switchedOn = async (rel: string, feature: keyof Features) => {
    const me = await call("GET", "/me");
    const r = (me.body as { relationships: { id: string; features: Features }[] }).relationships.find((x) => x.id === rel);
    return r ? r.features[feature] : false;
  };

  /** The switch that hides this list in the apps, so a tool never reaches what the app hides. */
  const gate = async (rel: string, feature: "points" | "consequences") =>
    (await switchedOn(rel, feature)) ? null : failed(feature === "points" ? "Points are switched off for this dynamic." : "Consequences are switched off for this dynamic.");

  /** An item from the dynamic named, so a tool never reaches into another dynamic. */
  const find = async (rel: string, path: "rewards" | "consequences", itemId: string): Promise<{ item: Item } | { error: CallToolResult }> => {
    const res = await call("GET", `/relationships/${rel}/${path}`);
    if (res.status >= 400) return { error: failed((res.body as { error?: string } | undefined)?.error ?? "not found") };
    const item = (res.body as Item[]).find((x) => x.id === itemId);
    return item ? { item } : { error: failed("not found") };
  };

  // ---- Rewards (Dominants define them; whoever has the points spends them)

  server.registerTool(
    "add_reward",
    {
      title: "Add a reward",
      description: "A Dominant adds a reward that costs points. letsOff makes it a way out of one of the submissive's consequences.",
      inputSchema: { relationshipId, title: z.string().min(1).max(200), details: z.string().max(5_000).default(""), cost: z.number().int().min(0).max(1_000_000), letsOff: z.boolean().default(false) },
      annotations: change,
    },
    logged("add_reward", async (a: { relationshipId: string; title: string; details: string; cost: number; letsOff: boolean }) =>
      (await gate(a.relationshipId, "points")) ?? act("POST", `/relationships/${a.relationshipId}/rewards`, { title: a.title, bodyMd: a.details, cost: a.cost, letsOff: a.letsOff }),
    ),
  );

  server.registerTool(
    "edit_reward",
    {
      title: "Change a reward",
      description: "A Dominant changes a reward's title, details, cost or whether it lets the submissive off a consequence. Only the fields given change.",
      inputSchema: {
        relationshipId,
        rewardId: uuid.describe("From list_rewards."),
        title: z.string().min(1).max(200).optional(),
        details: z.string().max(5_000).optional(),
        cost: z.number().int().min(0).max(1_000_000).optional(),
        letsOff: z.boolean().optional(),
      },
      annotations: change,
    },
    logged("edit_reward", async (a: { relationshipId: string; rewardId: string; title?: string; details?: string; cost?: number; letsOff?: boolean }) => {
      const off = await gate(a.relationshipId, "points");
      if (off) return off;
      const r = await find(a.relationshipId, "rewards", a.rewardId);
      if ("error" in r) return r.error;
      return act("PATCH", `/rewards/${a.rewardId}`, defined({ title: a.title, bodyMd: a.details, cost: a.cost, letsOff: a.letsOff }));
    }),
  );

  server.registerTool(
    "delete_reward",
    { title: "Delete a reward", description: "A Dominant deletes a reward. Points already spent on it stay spent.", inputSchema: { relationshipId, rewardId: uuid }, annotations: removal },
    logged("delete_reward", async (a: { relationshipId: string; rewardId: string }) => {
      const off = await gate(a.relationshipId, "points");
      if (off) return off;
      const r = await find(a.relationshipId, "rewards", a.rewardId);
      return "error" in r ? r.error : act("DELETE", `/rewards/${a.rewardId}`);
    }),
  );

  server.registerTool(
    "redeem_reward",
    {
      title: "Spend points on a reward",
      description:
        "Spends your points on a reward straight away; it then waits for the Dominant to give it. A reward that lets you off a consequence names that consequence's task occurrence (from get_tasks_due).",
      inputSchema: { relationshipId, rewardId: uuid.describe("From list_rewards."), consequenceOccurrenceId: uuid.optional() },
      annotations: change,
    },
    logged("redeem_reward", async (a: { relationshipId: string; rewardId: string; consequenceOccurrenceId?: string }) => {
      const off = await gate(a.relationshipId, "points");
      if (off) return off;
      const r = await find(a.relationshipId, "rewards", a.rewardId);
      if ("error" in r) return r.error;
      if (r.item.lockMinutes) return failed(LOCK_IN_APP);
      return act("POST", `/rewards/${a.rewardId}/redeem`, defined({ consequenceOccurrenceId: a.consequenceOccurrenceId }));
    }),
  );

  server.registerTool(
    "get_redemptions",
    {
      title: "Rewards spent",
      description: "Rewards people have spent points on, newest first, and whether the Dominant has given each yet.",
      inputSchema: { relationshipId, waitingOnly: z.boolean().default(false).describe("Only ones not given yet.") },
      annotations: read,
    },
    logged("get_redemptions", async (a: { relationshipId: string; waitingOnly: boolean }) => {
      const res = await call("GET", `/relationships/${a.relationshipId}/ledger`);
      if (res.status >= 400) return failed((res.body as { error?: string } | undefined)?.error ?? `Fealty said no (${res.status}).`);
      const off = await gate(a.relationshipId, "points");
      if (off) return off;
      const rows = (res.body as { kind: string; redeemedAt: string | null }[]).filter((l) => l.kind === "redemption" && (!a.waitingOnly || !l.redeemedAt));
      return text(rows);
    }),
  );

  server.registerTool(
    "mark_reward_given",
    {
      title: "Give a spent reward",
      description: "A Dominant marks a spent reward as given (Give it in the app), with an optional note to them. One that lets them off a consequence excuses it now.",
      inputSchema: { relationshipId, redemptionId: uuid.describe("From get_redemptions."), note: z.string().max(500).optional() },
      annotations: change,
    },
    logged("mark_reward_given", async (a: { relationshipId: string; redemptionId: string; note?: string }) => {
      const off = await gate(a.relationshipId, "points");
      if (off) return off;
      const ledger = await call("GET", `/relationships/${a.relationshipId}/ledger`);
      if (ledger.status >= 400) return failed((ledger.body as { error?: string } | undefined)?.error ?? "not found");
      const entry = (ledger.body as { id: string; kind: string; rewardId: string | null }[]).find((l) => l.id === a.redemptionId && l.kind === "redemption");
      if (!entry) return failed("not found");
      if (entry.rewardId) {
        const rewards = await call("GET", `/relationships/${a.relationshipId}/rewards`);
        const reward = (rewards.body as Item[]).find((x) => x.id === entry.rewardId);
        if (reward?.lockMinutes) return failed(LOCK_IN_APP);
      }
      return act("POST", `/ledger/${a.redemptionId}/redeemed`, defined({ note: a.note }));
    }),
  );

  // ---- Consequences (Dominants define and assign them)

  server.registerTool(
    "add_consequence",
    {
      title: "Add a consequence",
      description: "A Dominant adds a consequence to the list, with a severity from 1 (mild) to 5.",
      inputSchema: { relationshipId, title: z.string().min(1).max(200), details: z.string().max(5_000).default(""), severity: z.number().int().min(1).max(5).default(1) },
      annotations: change,
    },
    logged("add_consequence", async (a: { relationshipId: string; title: string; details: string; severity: number }) =>
      (await gate(a.relationshipId, "consequences")) ?? act("POST", `/relationships/${a.relationshipId}/consequences`, { title: a.title, bodyMd: a.details, severity: a.severity }),
    ),
  );

  server.registerTool(
    "edit_consequence",
    {
      title: "Change a consequence",
      description: "A Dominant changes a consequence's title, details or severity. Only the fields given change.",
      inputSchema: {
        relationshipId,
        consequenceId: uuid.describe("From list_consequences."),
        title: z.string().min(1).max(200).optional(),
        details: z.string().max(5_000).optional(),
        severity: z.number().int().min(1).max(5).optional(),
      },
      annotations: change,
    },
    logged("edit_consequence", async (a: { relationshipId: string; consequenceId: string; title?: string; details?: string; severity?: number }) => {
      const off = await gate(a.relationshipId, "consequences");
      if (off) return off;
      const r = await find(a.relationshipId, "consequences", a.consequenceId);
      if ("error" in r) return r.error;
      return act("PATCH", `/consequences/${a.consequenceId}`, defined({ title: a.title, bodyMd: a.details, severity: a.severity }));
    }),
  );

  server.registerTool(
    "delete_consequence",
    {
      title: "Delete a consequence",
      description: "A Dominant deletes a consequence from the list. Ones already assigned stay as tasks.",
      inputSchema: { relationshipId, consequenceId: uuid },
      annotations: removal,
    },
    logged("delete_consequence", async (a: { relationshipId: string; consequenceId: string }) => {
      const off = await gate(a.relationshipId, "consequences");
      if (off) return off;
      const r = await find(a.relationshipId, "consequences", a.consequenceId);
      return "error" in r ? r.error : act("DELETE", `/consequences/${a.consequenceId}`);
    }),
  );

  server.registerTool(
    "assign_consequence",
    {
      title: "Assign a consequence",
      description: "A Dominant assigns someone a consequence from the list. It becomes a one-off task due that day, done and reviewed like any other.",
      inputSchema: {
        relationshipId,
        consequenceId: uuid.describe("From list_consequences."),
        assigneeId: uuid.describe("Who gets it, from list_dynamics."),
        date: day.describe("The day it's due."),
        dueTime: time.optional().describe("Leave out for any time that day."),
        timezone: z.string().min(1).describe("IANA time zone, e.g. America/Detroit."),
        reason: z.string().max(2_000).optional(),
        approvalRequired: z.boolean().default(false),
      },
      annotations: change,
    },
    logged(
      "assign_consequence",
      async (a: { relationshipId: string; consequenceId: string; assigneeId: string; date: string; dueTime?: string; timezone: string; reason?: string; approvalRequired: boolean }) => {
        const off = await gate(a.relationshipId, "consequences");
        if (off) return off;
        const r = await find(a.relationshipId, "consequences", a.consequenceId);
        if ("error" in r) return r.error;
        if (r.item.lockMinutes) return failed(LOCK_IN_APP);
        return act(
          "POST",
          `/consequences/${a.consequenceId}/assign`,
          defined({ assigneeId: a.assigneeId, date: a.date, dueTime: a.dueTime ?? null, timezone: a.timezone, reason: a.reason, approvalRequired: a.approvalRequired }),
        );
      },
    ),
  );
}
