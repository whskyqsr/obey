/**
 * Kits, round 3 (boards 103, 104). Starter kits and your own as rows, then a field for a shared link or code. A kit
 * opens with who its tasks are for, its items ticked, and one button to add them.
 */
import { useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { Kit, KitItem } from "@obey/contracts";
import { useApplyKit, useCopySharedKit, useDeleteKit, useLibrary, useMyKits, useSaveKit, useShareKit, useSharedKit, useTasks, useUpdateKit } from "../api/hooks";
import { errorMessage } from "../api/client";
import { ErrorBox, Icon, IconButton, Loading, PageHeader, cx, useSnackbar } from "../components/ui";
import { Chips, EmptyState, Field, GhostButton, Group, ListRow, Panel, PrimaryButton, Rows, TextAction, TextInput, useAsk } from "../components/kit";
import { browserTimeZone, fmtClock, fmtDate, today } from "../lib/dates";
import { useReadOnly, useRel } from "../lib/relationship";
import { kitItemSummary, kitLink, usable, useKits } from "../pages/Kits";

type KitLike = { title: string; description: string; items: KitItem[] };
type KitSource = { kit: string } | { shared: string };
const ORDER: KitItem["kind"][] = ["task", "rule", "protocol", "reward", "consequence"];
const LABEL: Record<KitItem["kind"], string> = { task: "task", rule: "rule", protocol: "protocol", reward: "reward", consequence: "consequence" };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const sorted = (items: KitItem[]) => [...items].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
/** "6 tasks · 3 rules" */
const counts = (items: KitItem[]) =>
  ORDER.map((k) => [k, items.filter((i) => i.kind === k).length] as const)
    .filter(([, n]) => n)
    .map(([k, n]) => plural(n, LABEL[k]))
    .join(" · ");
const shareCodeFrom = (text: string) => {
  const m = /(?:\/kit\/)?([A-Za-z0-9]{3}-?[A-Za-z0-9]{3})\/?\s*$/.exec(text.trim());
  return m ? m[1]!.replace("-", "").toUpperCase() : null;
};
const dashed = (code: string) => `${code.slice(0, 3)}-${code.slice(3)}`;

/** A rounded square, ticked when on. */
function Box({ on }: { on: boolean }) {
  return (
    <span className={cx("flex size-6 shrink-0 items-center justify-center rounded-sm", on ? "bg-primary text-on-primary" : "border border-outline-strong")}>
      {on && <Icon name="check" size={16} />}
    </span>
  );
}

/** A row you tick on or off. */
function TickRow({ on, title, sub, onChange, locked }: { on: boolean; title: string; sub?: ReactNode; onChange(on: boolean): void; locked?: boolean }) {
  return <ListRow lead={<Box on={on} />} title={title} sub={sub} onClick={locked ? undefined : () => onChange(!on)} trailing={<span />} label={`${on ? "Untick" : "Tick"} ${title}`} />;
}

export function KitsScreen() {
  const { isDom } = useRel();
  const readOnly = useReadOnly();
  const kits = useKits();
  const mine = useMyKits(isDom && !readOnly);
  const navigate = useNavigate();
  const [open, setOpen] = useState<(typeof kits)[number] | null>(null);
  const [text, setText] = useState("");
  const code = shareCodeFrom(text);
  if (!isDom || readOnly)
    return (
      <div className="pb-6">
        <PageHeader title="Kits" />
        <Group>
          <EmptyState icon="inventory_2" title="Kits are for your Dominant" />
        </Group>
      </div>
    );
  return (
    <div className="pb-6 md:max-w-2xl">
      <PageHeader title="Kits" tools={<IconButton icon="add" label="New kit" onClick={() => void navigate({ to: "/kits/new" })} />} />
      <Group title="Starter kits">
        <Rows>
          {kits.map((k) => (
            <ListRow key={k.id} title={k.title} sub={counts(k.items)} onClick={() => setOpen(k)} />
          ))}
        </Rows>
      </Group>
      {!!mine.data?.length && (
        <Group title="Yours">
          <Rows>
            {mine.data.map((k) => (
              <ListRow
                key={k.id}
                title={k.title}
                sub={[counts(k.items), k.shareCode ? "shared" : null].filter(Boolean).join(" · ")}
                onClick={() => void navigate({ to: "/kits/$kitId", params: { kitId: k.id } })}
              />
            ))}
          </Rows>
        </Group>
      )}
      <form
        className="mx-4 md:mx-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (code) void navigate({ to: "/kit/$code", params: { code } });
        }}
      >
        <Field label="Add from a link or code">
          <span className="flex gap-2">
            <TextInput value={text} onChange={(e) => setText(e.target.value)} placeholder="fealty.me/kit/… or code" />
            {code && (
              <GhostButton type="submit" label="Open the kit">
                Open
              </GhostButton>
            )}
          </span>
        </Field>
      </form>
      {open && (
        <Panel open onClose={() => setOpen(null)} title={open.title}>
          <AddKit kit={open} source={{ kit: open.id }} onDone={() => setOpen(null)} />
        </Panel>
      )}
    </div>
  );
}

/** Who the tasks are for, the kit's items ticked, and the button that adds what's ticked (board 104). */
function AddKit({ kit, source, onDone }: { kit: KitLike; source: KitSource; onDone?(): void }) {
  const { rel, me, partners, features } = useRel();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const apply = useApplyKit(rel.id);
  const items = sorted(usable(kit.items, features));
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
          const parts = [
            r.tasks && plural(r.tasks, "task"),
            r.rules && plural(r.rules, "rule"),
            r.protocols && plural(r.protocols, "protocol"),
            r.rewards && plural(r.rewards, "reward"),
            r.consequences && plural(r.consequences, "consequence"),
          ].filter(Boolean);
          snack(`Added ${parts.join(", ")}${r.drafts ? ". Look them over, then send" : ""}`);
          onDone?.();
          void navigate({ to: r.tasks ? "/tasks" : r.rules ? "/rules" : r.protocols ? "/protocols" : r.rewards ? "/rewards" : "/consequences" });
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  return (
    <div className="flex flex-col gap-5">
      {kit.description && <p className="text-row-sub text-outline">{kit.description}</p>}
      {people.length > 1 && items.some((i) => i.kind === "task") && (
        <Chips<string>
          label="Tasks are for"
          value={assignee}
          options={people.map((p) => ({ value: p.userId, label: p.userId === me.user.id ? "For me" : `For ${p.displayName}` }))}
          onChange={setAssignee}
        />
      )}
      <Rows>
        {items.map((i) => (
          <TickRow key={i.key} on={picked.has(i.key)} title={i.title} sub={kitItemSummary(i, items)} onChange={(on) => toggle(i, on)} />
        ))}
      </Rows>
      <PrimaryButton onClick={submit} busy={apply.isPending} disabled={!chosen.length}>
        Add {chosen.length}
      </PrimaryButton>
    </div>
  );
}

/** One of your own kits: add it, share it, rename or trim it. */
export function KitScreen({ kitId }: { kitId: string }) {
  const { isDom } = useRel();
  const readOnly = useReadOnly();
  const mine = useMyKits();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const del = useDeleteKit();
  const [ask, askEl] = useAsk();
  const [panel, setPanel] = useState<"share" | "edit" | null>(null);
  if (mine.error) return <ErrorBox error={mine.error} onRetry={() => void mine.refetch()} />;
  if (!mine.data) return <Loading />;
  const kit = mine.data.find((k) => k.id === kitId);
  if (!kit)
    return (
      <div className="pb-6">
        <PageHeader title="Kit" />
        <Group>
          <EmptyState icon="inventory_2" title="Kit not found" />
        </Group>
      </div>
    );
  return (
    <div className="pb-6 md:max-w-2xl">
      <PageHeader
        title={kit.title}
        subtitle={`Saved ${fmtDate(kit.createdAt.slice(0, 10))}${kit.shareCode ? " · shared" : ""}`}
        tools={
          <>
            <IconButton icon="ios_share" label="Share" onClick={() => setPanel("share")} />
            <IconButton icon="edit" label="Edit" onClick={() => setPanel("edit")} />
          </>
        }
      />
      <div className="mx-4 md:mx-6">
        {isDom && !readOnly ? (
          <AddKit kit={kit} source={{ kit: kit.id }} />
        ) : (
          <Rows>
            {sorted(kit.items).map((i) => (
              <ListRow key={i.key} title={i.title} sub={kitItemSummary(i, kit.items)} />
            ))}
          </Rows>
        )}
        <div className="mt-3 flex justify-center">
          <TextAction
            tone="danger"
            onClick={() =>
              ask({ title: `Delete “${kit.title}”?`, action: "Delete", danger: true }, () =>
                del.mutate(kit.id, { onSuccess: () => (snack("Kit deleted"), void navigate({ to: "/kits" })), onError: (e) => snack(errorMessage(e)) }),
              )
            }
          >
            Delete kit
          </TextAction>
        </div>
      </div>
      {panel === "share" && <SharePanel kit={kit} onClose={() => setPanel(null)} />}
      {panel === "edit" && <EditPanel kit={kit} onClose={() => setPanel(null)} />}
      {askEl}
    </div>
  );
}

function SharePanel({ kit, onClose }: { kit: Kit; onClose(): void }) {
  const share = useShareKit();
  const snack = useSnackbar();
  const [code, setCode] = useState(kit.shareCode);
  const turn = (on: boolean) => share.mutate({ id: kit.id, on }, { onSuccess: (k) => (setCode(k.shareCode), on || onClose()), onError: (e) => snack(errorMessage(e)) });
  const link = code ? kitLink(code) : null;
  return (
    <Panel
      open
      onClose={onClose}
      title={`Share “${kit.title}”`}
      footer={
        link ? (
          <>
            {"share" in navigator && (
              <PrimaryButton onClick={() => void navigator.share({ title: kit.title, url: link }).catch(() => {})}>Send link</PrimaryButton>
            )}
            <TextAction tone="danger" onClick={() => turn(false)}>
              Stop sharing
            </TextAction>
          </>
        ) : (
          <PrimaryButton busy={share.isPending} onClick={() => turn(true)}>
            Create link
          </PrimaryButton>
        )
      }
    >
      <p className="text-row-sub text-outline">Anyone with the link can see this kit and save a copy. They don't see your name, your dynamic, or who the tasks were for.</p>
      {link && (
        <Rows>
          <ListRow
            title={link.replace(/^https?:\/\//, "")}
            sub={`Code ${dashed(code!)}`}
            trailing={<Icon name="content_copy" size={20} className="text-primary" />}
            onClick={() =>
              navigator.clipboard?.writeText(link).then(
                () => snack("Link copied"),
                () => snack("Couldn't copy"),
              )
            }
            label="Copy the link"
          />
        </Rows>
      )}
    </Panel>
  );
}

function EditPanel({ kit, onClose }: { kit: Kit; onClose(): void }) {
  const update = useUpdateKit();
  const snack = useSnackbar();
  const [title, setTitle] = useState(kit.title);
  const [description, setDescription] = useState(kit.description);
  const [keep, setKeep] = useState(() => new Set(kit.items.map((i) => i.key)));
  const items = sorted(kit.items);
  return (
    <Panel
      open
      onClose={onClose}
      title="Edit kit"
      footer={
        <PrimaryButton
          busy={update.isPending}
          disabled={!title.trim() || !keep.size}
          onClick={() => update.mutate({ id: kit.id, title: title.trim(), description: description.trim(), keep: [...keep] }, { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) })}
        >
          Save
        </PrimaryButton>
      }
    >
      <Field label="Name">
        <TextInput value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Description">
        <TextInput value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Rows>
        {items.map((i) => (
          <TickRow
            key={i.key}
            on={keep.has(i.key)}
            title={i.title}
            sub={kitItemSummary(i, items)}
            onChange={(on) =>
              setKeep((s) => {
                const n = new Set(s);
                if (on) n.add(i.key);
                else n.delete(i.key);
                return n;
              })
            }
          />
        ))}
      </Rows>
    </Panel>
  );
}

/** Pick from what this dynamic already has; the kit is a copy. */
export function NewKitScreen() {
  const { rel, isDom, features } = useRel();
  const readOnly = useReadOnly();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const save = useSaveKit(rel.id);
  const tasks = useTasks(rel.id);
  const rules = useLibrary(rel.id, "rules", features.rules);
  const protocols = useLibrary(rel.id, "protocols", features.protocols);
  const rewards = useLibrary(rel.id, "rewards", features.points);
  const consequences = useLibrary(rel.id, "consequences", features.consequences);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  if (!isDom || readOnly)
    return (
      <div className="pb-6">
        <PageHeader title="New kit" />
        <Group>
          <EmptyState icon="inventory_2" title="Kits are for your Dominant" />
        </Group>
      </div>
    );
  if (tasks.error) return <ErrorBox error={tasks.error} onRetry={() => void tasks.refetch()} />;
  if (!tasks.data) return <Loading />;

  const usableTasks = tasks.data.filter((t) => t.active && !t.draft && !t.assignedConsequenceId);
  const pickedTasks = usableTasks.filter((t) => picked.has(t.id));
  // What comes along without being ticked: a task's reward and consequence, a rule's protocols.
  const along = new Map<string, string>();
  for (const t of pickedTasks) {
    if (t.consequenceId) along.set(t.consequenceId, `Comes with ${t.title}`);
    if (t.rewardId) along.set(t.rewardId, `Comes with ${t.title}`);
  }
  for (const p of protocols.data ?? []) if (p.ruleId && picked.has(p.ruleId)) along.set(p.id, "Comes with its rule");
  const ids = (list: { id: string }[] | undefined) => (list ?? []).filter((x) => picked.has(x.id)).map((x) => x.id);
  const total = picked.size + [...along.keys()].filter((k) => !picked.has(k)).length;
  const toggle = (id: string, on: boolean) =>
    setPicked((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  const row = (id: string, headline: string, supporting: string) => {
    const forced = along.get(id);
    return <TickRow key={id} on={picked.has(id) || !!forced} locked={!!forced} title={headline} sub={forced ?? supporting} onChange={(on) => toggle(id, on)} />;
  };
  const group = (label: string, rows: ReactNode[]) =>
    rows.length > 0 && (
      <Group key={label} title={label}>
        <Rows>{rows}</Rows>
      </Group>
    );
  const submit = () =>
    save.mutate(
      {
        title: title.trim(),
        description: description.trim(),
        tasks: pickedTasks.map((t) => t.id),
        rules: ids(rules.data),
        protocols: ids(protocols.data),
        rewards: ids(rewards.data),
        consequences: ids(consequences.data),
      },
      {
        onSuccess: (k) => {
          snack("Kit saved");
          void navigate({ to: "/kits/$kitId", params: { kitId: k.id }, replace: true });
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );

  return (
    <div className="pb-6 md:max-w-2xl">
      <PageHeader title="New kit" />
      <div className="mx-4 mb-6 flex flex-col gap-5 md:mx-6">
        <Field label="Name">
          <TextInput value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="Weeknight routine" />
        </Field>
        <Field label="Description">
          <TextInput value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
      {group(
        "Tasks",
        usableTasks.map((t) => row(t.id, t.title, [t.summary, t.dueTime && `by ${fmtClock(t.dueTime)}`, t.placeId && "its place isn't copied"].filter(Boolean).join(" · "))),
      )}
      {group(
        "Rules",
        (rules.data ?? []).map((r) => {
          const n = (protocols.data ?? []).filter((p) => p.ruleId === r.id).length;
          return row(r.id, r.title, n ? `Rule · with ${plural(n, "protocol")}` : "Rule");
        }),
      )}
      {group(
        "Protocols",
        (protocols.data ?? []).map((p) => row(p.id, p.title, "Protocol")),
      )}
      {group(
        "Rewards",
        (rewards.data ?? []).map((r) => row(r.id, r.title, plural(r.cost, "point"))),
      )}
      {group(
        "Consequences",
        (consequences.data ?? []).map((c) => row(c.id, c.title, "Consequence")),
      )}
      <div className="mx-4 flex flex-col gap-3 md:mx-6">
        <p className="text-row-sub text-outline">Kits never include who a task is for, places, photos, comments or history.</p>
        <PrimaryButton busy={save.isPending} disabled={!title.trim() || !total} onClick={submit}>
          Save kit
        </PrimaryButton>
      </div>
    </div>
  );
}

/** A kit someone shared: save a copy, or add it straight to this dynamic. */
export function SharedKitScreen({ code }: { code: string }) {
  const { isDom } = useRel();
  const readOnly = useReadOnly();
  const kit = useSharedKit(code);
  const copy = useCopySharedKit();
  const navigate = useNavigate();
  const snack = useSnackbar();
  if (kit.error)
    return (
      <div className="pb-6">
        <PageHeader title="Kit" />
        <Group>
          <EmptyState icon="link_off" title="This kit isn't shared any more" />
        </Group>
      </div>
    );
  if (!kit.data) return <Loading />;
  const items = sorted(kit.data.items);
  return (
    <div className="pb-6 md:max-w-2xl">
      <PageHeader
        title={kit.data.title}
        subtitle={`Shared · ${counts(items)}`}
        tools={
          <IconButton
            icon="bookmark_add"
            label="Save to your kits"
            onClick={() =>
              copy.mutate(code, {
                onSuccess: (k) => (snack("Saved to your kits"), void navigate({ to: "/kits/$kitId", params: { kitId: k.id } })),
                onError: (e) => snack(errorMessage(e)),
              })
            }
          />
        }
      />
      <div className="mx-4 md:mx-6">
        {isDom && !readOnly ? (
          <AddKit kit={kit.data} source={{ shared: code }} />
        ) : (
          <Rows>
            {items.map((i) => (
              <ListRow key={i.key} title={i.title} sub={kitItemSummary(i, items)} />
            ))}
          </Rows>
        )}
      </div>
    </div>
  );
}
