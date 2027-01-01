import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { starterKits, type ApplyKitResult, type Features, type KitItem } from "@obey/contracts";
import { describe } from "@obey/recurrence";
import { useApplyKit, useTasks } from "../api/hooks";
import { errorMessage } from "../api/client";
import { Button, Checkbox, Dialog, Icon, Select, useSnackbar } from "../components/ui";
import { browserTimeZone, fmtClock, today } from "../lib/dates";
import { useReadOnly, useRel } from "../lib/relationship";
import { KitScreen, KitsScreen, NewKitScreen, SharedKitScreen } from "../screens/KitsScreen";

/** What a kit shows as and adds from: a starter kit, one of your own, or one someone shared. */
type KitLike = { title: string; description: string; items: KitItem[] };
type KitSource = { kit: string } | { shared: string };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR"];

/** "Every day by 9:00 AM · 5 points · photo proof · Write lines if missed"; rules, rewards and the rest say what they are. */
export function kitItemSummary(i: KitItem, all: KitItem[] = []) {
  const title = (key?: string) => all.find((x) => x.key === key)?.title;
  if (i.kind === "rule") {
    const n = all.filter((p) => p.ruleKey === i.key).length;
    return n ? `Rule · with ${plural(n, "protocol")}` : "Rule";
  }
  if (i.kind === "protocol") return title(i.ruleKey) ? `Protocol for “${title(i.ruleKey)}”` : "Protocol";
  if (i.kind === "reward") return `Reward · ${plural(i.cost ?? 0, "point")}`;
  if (i.kind === "consequence") return "Consequence";
  const r = i.repeat;
  const when = !r
    ? "Once"
    : r.freq === "daily" && (r.interval ?? 1) === 1
      ? "Every day"
      : r.freq === "weekly" && (r.interval ?? 1) === 1 && r.byWeekday?.length === 5 && WEEKDAYS.every((d) => r.byWeekday!.includes(d as never))
        ? "Weekdays"
        : describe({ start: today(), rule: r, anchor: i.anchor });
  return [
    i.dueTime ? `${when} by ${fmtClock(i.dueTime)}` : when,
    i.points ? plural(i.points, "point") : null,
    i.proofRequired ? "photo proof" : null,
    i.steps?.length ? plural(i.steps.length, "step") : null,
    title(i.consequenceKey) ? `${title(i.consequenceKey)} if missed` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Only what this dynamic has switched on: rules, protocols, rewards and consequences each have a feature. */
export function usable(items: KitItem[], features: Features) {
  const on = (i: KitItem) =>
    i.kind === "task" || (i.kind === "rule" ? features.rules : i.kind === "protocol" ? features.protocols : i.kind === "reward" ? features.points : features.consequences);
  // A task whose reward or consequence is switched off still comes; it just won't point at one.
  return items.filter(on);
}

/** Starter kits with what this dynamic can use. */
export function useKits() {
  const { features } = useRel();
  return starterKits.map((k) => ({ ...k, items: usable(k.items, features) })).filter((k) => k.items.length);
}

/** Your own kits, then the starter kits; a Dominant adds what they pick to the dynamic, and everything stays editable afterwards. */
export function KitsPage() {
  return <KitsScreen />;
}

export const kitLink = (code: string) => `${window.location.origin}/kit/${code}`;

/** "Added 3 tasks, 1 rule" */
function addedText(r: ApplyKitResult) {
  const parts = [
    r.tasks && plural(r.tasks, "task"),
    r.rules && plural(r.rules, "rule"),
    r.protocols && plural(r.protocols, "protocol"),
    r.rewards && plural(r.rewards, "reward"),
    r.consequences && plural(r.consequences, "consequence"),
  ].filter(Boolean);
  return `Added ${parts.join(", ")}`;
}

export function KitDialog({ kit, source, onClose, onApplied }: { kit: KitLike; source: KitSource; onClose(): void; onApplied?: () => void }) {
  const { rel, me, partners, features } = useRel();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const apply = useApplyKit(rel.id);
  const items = usable(kit.items, features);
  const [picked, setPicked] = useState(() => new Set(items.map((i) => i.key)));
  const people = [...partners.filter((p) => p.role === "submissive"), ...partners.filter((p) => p.role !== "submissive"), ...rel.members.filter((m) => m.userId === me.user.id)];
  const [assignee, setAssignee] = useState(people[0]?.userId ?? me.user.id);
  const chosen = items.filter((i) => picked.has(i.key));
  const hasTasks = chosen.some((i) => i.kind === "task");
  const toggle = (i: KitItem, on: boolean) =>
    setPicked((s) => {
      const n = new Set(s);
      if (on) n.add(i.key);
      else n.delete(i.key);
      // A protocol goes with the rule it spells out; a task with its reward and consequence.
      for (const other of items) if (!on && [other.ruleKey, other.consequenceKey, other.rewardKey].includes(i.key)) n.delete(other.key);
      if (on) for (const k of [i.ruleKey, i.consequenceKey, i.rewardKey]) if (k && items.some((x) => x.key === k)) n.add(k);
      return n;
    });

  const submit = () =>
    apply.mutate(
      { ...source, items: chosen.map((i) => i.key), assigneeId: hasTasks ? assignee : undefined, timezone: browserTimeZone(), start: today() },
      {
        onSuccess: (r) => {
          snack(r.drafts ? `${addedText(r)}. Look them over, then send` : addedText(r));
          onClose();
          onApplied?.();
          void navigate({ to: r.tasks ? "/tasks" : r.rules ? "/rules" : r.protocols ? "/protocols" : r.rewards ? "/rewards" : "/consequences" });
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );

  return (
    <Dialog
      open
      onClose={onClose}
      title={kit.title}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} busy={apply.isPending} disabled={!chosen.length}>
            Add {chosen.length || ""}
          </Button>
        </>
      }
    >
      <p className="mb-3">{kit.description ? `${kit.description} ` : ""}Untick anything you don't want.</p>
      <div className="flex flex-col">
        {items.map((i) => (
          <Checkbox
            key={i.key}
            checked={picked.has(i.key)}
            onChange={(v) => toggle(i, v)}
            label={
              <span className="flex flex-col py-1">
                <span className="text-body-large text-on-surface">{i.title}</span>
                <span className="text-body-small text-on-surface-variant">{kitItemSummary(i, items)}</span>
              </span>
            }
          />
        ))}
      </div>
      {hasTasks && (
        <Select label="Tasks are for" value={assignee} onChange={(e) => setAssignee(e.target.value)} className="mt-4">
          {people.map((p) => (
            <option key={p.userId} value={p.userId}>
              {p.userId === me.user.id ? "Me" : p.displayName}
            </option>
          ))}
        </Select>
      )}
      {hasTasks && !partners.length && <p className="mt-2 text-body-small">Your partner hasn't joined yet, so tasks would be yours. You can reassign them later.</p>}
    </Dialog>
  );
}

/** One of your own kits: add it, share it, rename or trim it. */
export function KitPage({ kitId }: { kitId: string }) {
  return <KitScreen kitId={kitId} />;
}

/** Pick from what this dynamic already has; the kit is a copy. */
export function NewKitPage() {
  return <NewKitScreen />;
}

/** A kit someone shared: save a copy, or add it straight to this dynamic. */
export function SharedKitPage({ code }: { code: string }) {
  return <SharedKitScreen code={code} />;
}

/** Shown to a Dominant with no tasks yet: a quick way into the kits. */
export function KitPrompt() {
  const { rel, isDom } = useRel();
  const readOnly = useReadOnly();
  const tasks = useTasks(rel.id);
  const navigate = useNavigate();
  if (!isDom || readOnly || !tasks.data || tasks.data.length) return null;
  return (
    <div className="px-4 pb-4 md:px-6">
      <div className="rounded-md border border-outline-variant bg-surface-container-lowest p-4">
        <div className="flex items-center gap-4">
          <Icon name="widgets" className="text-primary" />
          <div className="min-w-0 flex-1">
            <div className="text-title-medium text-on-surface">Start from a kit</div>
            <div className="text-body-medium text-on-surface-variant">Ready-made daily tasks and rules you can pick from and edit.</div>
          </div>
          <Button variant="tonal" onClick={() => navigate({ to: "/kits" })}>
            Browse
          </Button>
        </div>
      </div>
    </div>
  );
}
