/**
 * The setup list, round 3 (boards 003–008, 011). Someone with no dynamic sees Today with step 1, picking a role, which
 * starts one. After that the list sits on top of Today until it's done or hidden: invite your partner, pick what you'll
 * use, a first task or kit, reminders. Once it's gone, a dynamic nobody has joined yet shows a card to share the invite.
 */
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { Me, Relationship, Role } from "../api/types";
import { useApplyKit, useCreateRelationship, useJoinRelationship, useTasks, useUpdateMe, useUpdateRelationship } from "../api/hooks";
import { errorMessage } from "../api/client";
import { Avatar } from "../components/Avatar";
import { Icon, PageHeader, cx, useSnackbar } from "../components/ui";
import { Check, Chips, Field, GhostButton, Group, ListRow, Panel, PrimaryButton, Rows, SwitchRow, SwitchRows, TextAction, TextInput, Tile, useDirty } from "../components/kit";
import { FEATURE_ROWS } from "../pages/Dynamic";
import { useKits } from "../pages/Kits";
import { InvitePanel } from "./DynamicScreen";
import { endedOn } from "../components/PastDynamics";
import { parseInvite } from "../lib/invite";
import { ROLE_LABEL, relTitle, useRel } from "../lib/relationship";
import { useOpenTaskForm } from "../lib/taskForm";
import { storage } from "../lib/storage";
import { browserTimeZone, fmtClock, fmtDate, today } from "../lib/dates";
import { pushState, registerPush } from "../push";

// ---------- What's been done, kept on this device per dynamic

const listeners = new Set<() => void>();
const flagKey = (rel: string, what: string) => `fealty.setup.${what}.${rel}`;
function setFlag(rel: string, what: string, value: string | null = "1") {
  storage.set(flagKey(rel, what), value);
  listeners.forEach((l) => l());
}
function useFlag(rel: string, what: string): string | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => storage.get(flagKey(rel, what)),
  );
}

const DAY = 86_400_000;

/** "Tue, Dec 29" over the title, as on Today. */
function TodayHeader({ me }: { me: Me }) {
  return (
    <PageHeader
      eyebrow={
        <span className="flex items-center gap-3">
          <Avatar userId={me.user.id} name={me.user.displayName} version={me.user.avatarVersion} size={36} />
          {fmtDate(today(), { weekday: "short", month: "short", day: "numeric" })}
        </span>
      }
      title="Today"
    />
  );
}

/** One step of the list: an open circle or a tick, the step, a grey line under it, and a chevron when it opens something. */
function Step({ done, title, sub, onClick, children }: { done: boolean; title: ReactNode; sub?: ReactNode; onClick?: () => void; children?: ReactNode }) {
  const body = (
    <>
      <Check on={done} />
      <span className="min-w-0 flex-1">
        <span className={cx("block text-row", done ? "text-outline" : "text-on-surface")}>{title}</span>
        {sub && <span className="block text-row-sub text-outline">{sub}</span>}
      </span>
      {onClick && <Icon name="chevron_right" size={20} className="text-outline" />}
    </>
  );
  return (
    <div className="border-t border-outline-variant first:border-t-0">
      {onClick ? (
        <button type="button" onClick={onClick} className="state-layer -mx-4 flex min-h-14 w-[calc(100%+2rem)] items-center gap-3 px-4 py-3 text-left">
          {body}
        </button>
      ) : (
        <div className="flex min-h-14 items-center gap-3 py-3">{body}</div>
      )}
      {children}
    </div>
  );
}

/** The card's frame: "Get set up", the count, a bar, then the steps between hairlines. */
function SetupFrame({ done, total, children }: { done: number; total: number; children: ReactNode }) {
  return (
    <Tile className="px-4 pt-4">
      <div className="flex items-baseline gap-3">
        <h2 className="flex-1 font-serif text-panel-title text-on-surface">Get set up</h2>
        <span className="text-row-sub text-outline tabular-nums">
          {done} of {total}
        </span>
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-container-high">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <div className="mt-1">{children}</div>
    </Tile>
  );
}

const ROLES: Role[] = ["dominant", "submissive", "switch"];

/** Board 003, step 1: picking a role starts the dynamic. Joining someone takes their code instead. */
export function FirstSetupScreen({ me, past, onOpenPast }: { me: Me; past: Relationship[]; onOpenPast?(id: string): void }) {
  const create = useCreateRelationship();
  const [joining, setJoining] = useState(false);
  const start = (role: Role) =>
    create.mutate(
      { name: null, role },
      {
        onSuccess: (r) => {
          storage.set("obey.relationship", r.id);
          // Created and in it: nothing else on this list has happened yet.
          setFlag(r.id, "started");
        },
      },
    );
  return (
    <div className="flex min-h-dvh justify-center bg-surface">
      <div className="w-full max-w-lg pb-10">
        <TodayHeader me={me} />
        <div className="mx-4 md:mx-6">
          <SetupFrame done={0} total={5}>
            <Step done={false} title="Who are you in this?">
              <div className="grid grid-cols-3 gap-2 pb-4">
                {ROLES.map((r) => (
                  <GhostButton key={r} busy={create.isPending && create.variables?.role === r} disabled={create.isPending} onClick={() => start(r)}>
                    {ROLE_LABEL[r]}
                  </GhostButton>
                ))}
              </div>
              {create.error && <p className="pb-3 text-row-sub text-error">{errorMessage(create.error)}</p>}
            </Step>
            <Step done={false} title="Invite your partner" sub="A link or a code" />
            <Step done={false} title="Pick what you'll use" sub="Tasks and Notes are always on" />
            <Step done={false} title="Add a first task, or start from a kit" />
            <Step done={false} title="Turn on reminders" />
          </SetupFrame>
          <div className="flex justify-center pt-4">
            <TextAction onClick={() => setJoining(true)}>Joining your partner? Enter their code</TextAction>
          </div>
        </div>
        {past.length > 0 && onOpenPast && (
          <Group title="Past dynamics" className="mt-8">
            <Rows>
              {past.map((r) => (
                <ListRow key={r.id} title={relTitle(r, me.user.id)} sub={endedOn(r)} onClick={() => onOpenPast(r.id)} />
              ))}
            </Rows>
          </Group>
        )}
        <div className="mt-6 flex flex-col items-center gap-2 text-row-sub text-outline">
          <Icon name="task_alt" size={28} className="text-primary" />
          <span className="font-serif text-panel-title text-on-surface">Nothing due yet.</span>
          <span>Tasks show up here once you add them.</span>
        </div>
      </div>
      {joining && <JoinPanel onClose={() => setJoining(false)} />}
    </div>
  );
}

/** Joining with an invite link or code. */
export function JoinPanel({ onClose, onJoined }: { onClose(): void; onJoined?(id: string): void }) {
  const join = useJoinRelationship();
  const [code, setCode] = useState("");
  const dirty = useDirty([code]);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title="Join your partner"
      footer={
        <PrimaryButton
          busy={join.isPending}
          disabled={code.trim().length < 4}
          onClick={() =>
            join.mutate(
              { code: parseInvite(code) ?? code.trim() },
              {
                onSuccess: (r) => {
                  storage.set("obey.relationship", r.id);
                  onJoined?.(r.id);
                  onClose();
                },
              },
            )
          }
        >
          Join
        </PrimaryButton>
      }
    >
      <Field label="Invite link or code">
        <TextInput value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" spellCheck={false} />
      </Field>
      {join.error && <p className="text-row-sub text-error">{errorMessage(join.error)}</p>}
    </Panel>
  );
}

type Open = "invite" | "features" | "first" | "reminders" | null;

/**
 * The setup list on top of Today (boards 003–008), or, once it's done or hidden, the card for a dynamic nobody has
 * joined yet (board 011). Renders nothing when there's nothing to show.
 */
export function SetupCard() {
  const { me, rel, isDom, solo, self, features } = useRel();
  const tasks = useTasks(rel.id);
  const hidden = useFlag(rel.id, "hidden");
  const started = useFlag(rel.id, "started");
  const invited = useFlag(rel.id, "invited");
  const picked = useFlag(rel.id, "features");
  const kit = useFlag(rel.id, "kit");
  const reminders = useFlag(rel.id, "reminders");
  const [open, setOpen] = useState<Open>(null);
  const partner = rel.members.find((m) => m.userId !== me.user.id);
  const fresh = !!started || Date.now() - new Date(rel.createdAt).getTime() < 14 * DAY;
  const on = FEATURE_ROWS.filter((f) => features[f.key]).length;
  const firstDone = !!kit || (tasks.data?.length ?? 0) > 0;
  const remindersDone = !!reminders || pushState() === "granted";
  const steps = [
    true,
    rel.members.length > 1,
    ...(isDom ? [!!picked, firstDone] : []),
    remindersDone,
  ];
  const done = steps.filter(Boolean).length;
  const showList = !rel.endedAt && !hidden && fresh && done < steps.length;

  const panels = (
    <>
      {open === "invite" && <InvitePanel title="Invite your partner" onClose={() => setOpen(null)} onMade={() => setFlag(rel.id, "invited")} />}
      {open === "features" && <FeaturesPanel onClose={() => (setFlag(rel.id, "features"), setOpen(null))} />}
      {open === "first" && <FirstPanel onClose={() => setOpen(null)} onAdded={(title) => setFlag(rel.id, "kit", title)} />}
      {open === "reminders" && <RemindersPanel partner={partner?.displayName} onClose={() => setOpen(null)} onDone={() => setFlag(rel.id, "reminders")} />}
    </>
  );

  if (!showList) {
    if (!solo || rel.endedAt) return null;
    return (
      <div className="mx-4 mb-6 flex flex-col items-start gap-3 rounded-xl bg-inverse-surface p-4 md:mx-6">
        <span className="text-row text-inverse-on-surface">{invited ? "Your partner hasn't joined yet." : "Nobody has joined yet."}</span>
        <PrimaryButton onClick={() => setOpen("invite")}>Share invite</PrimaryButton>
        {panels}
      </div>
    );
  }

  return (
    <div className="mx-4 mb-6 md:mx-6">
      <SetupFrame done={done} total={steps.length}>
        <Step done title={self ? ROLE_LABEL[self.role] : "Your role"} sub="Your role" />
        {rel.members.length > 1 ? (
          <Step done title={`${partner?.displayName ?? "Your partner"} joined`} />
        ) : invited ? (
          <Step done={false} title="Waiting for your partner to join" sub="Invite sent · Share it again" onClick={() => setOpen("invite")} />
        ) : (
          <Step done={false} title="Invite your partner" sub="A link or a code" onClick={() => setOpen("invite")} />
        )}
        {isDom &&
          (picked ? (
            <Step done title={`${on} features on`} onClick={() => setOpen("features")} />
          ) : (
            <Step done={false} title="Pick what you'll use" sub="Tasks and Notes are always on" onClick={() => setOpen("features")} />
          ))}
        {isDom &&
          (firstDone ? (
            <Step done title={kit && kit !== "1" ? `${kit} kit added` : "First task added"} />
          ) : (
            <Step done={false} title="Add a first task, or start from a kit" onClick={() => setOpen("first")} />
          ))}
        {remindersDone ? <Step done title="Reminders on" /> : <Step done={false} title="Turn on reminders" onClick={() => setOpen("reminders")} />}
      </SetupFrame>
      <div className="flex justify-center pt-3">
        <TextAction onClick={() => setFlag(rel.id, "hidden")}>Hide this list</TextAction>
      </div>
      {panels}
    </div>
  );
}

/** Board 005. */
function FeaturesPanel({ onClose }: { onClose(): void }) {
  const { rel, features } = useRel();
  const update = useUpdateRelationship(rel.id);
  const snack = useSnackbar();
  return (
    <Panel open onClose={onClose} title="What you'll use" footer={<PrimaryButton onClick={onClose}>Done</PrimaryButton>}>
      <SwitchRows>
        {FEATURE_ROWS.map((f) => (
          <SwitchRow
            key={f.key}
            label={f.label}
            checked={features[f.key]}
            onChange={(on) => update.mutate({ features: { [f.key]: on } }, { onError: (e) => snack(errorMessage(e)) })}
          />
        ))}
      </SwitchRows>
    </Panel>
  );
}

/** Board 006: starter kits to tick, or writing a first task. */
function FirstPanel({ onClose, onAdded }: { onClose(): void; onAdded(title: string): void }) {
  const { rel, partners } = useRel();
  const navigate = useNavigate();
  const openTaskForm = useOpenTaskForm();
  const snack = useSnackbar();
  const kits = useKits();
  const apply = useApplyKit(rel.id);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(kits[0] ? [kits[0].id] : []));
  const [own, setOwn] = useState(false);
  const assignee = partners.find((p) => p.role === "submissive")?.userId;
  const counts = (items: { kind: string }[]) =>
    (["task", "rule", "protocol", "reward", "consequence"] as const)
      .map((k) => [k, items.filter((i) => i.kind === k).length] as const)
      .filter(([, n]) => n)
      .map(([k, n]) => `${n} ${k}${n === 1 ? "" : "s"}`)
      .join(" · ");
  const add = async () => {
    const chosen = kits.filter((k) => picked.has(k.id));
    try {
      for (const k of chosen)
        await apply.mutateAsync({ kit: k.id, items: k.items.map((i) => i.key), assigneeId: assignee, timezone: browserTimeZone(), start: today() });
      if (chosen[0]) onAdded(chosen.length === 1 ? chosen[0].title : "Starter");
      onClose();
      if (own) openTaskForm();
    } catch (e) {
      snack(errorMessage(e));
    }
  };
  return (
    <Panel
      open
      onClose={onClose}
      title="Start with"
      footer={
        <PrimaryButton busy={apply.isPending} disabled={!picked.size && !own} onClick={() => void add()}>
          {picked.size ? "Add these" : "Write it"}
        </PrimaryButton>
      }
    >
      <Rows>
        {kits.map((k) => (
          <ListRow
            key={k.id}
            lead={<Check on={picked.has(k.id)} />}
            title={k.title}
            sub={counts(k.items)}
            trailing={<span />}
            onClick={() =>
              setPicked((s) => {
                const n = new Set(s);
                if (n.has(k.id)) n.delete(k.id);
                else n.add(k.id);
                return n;
              })
            }
          />
        ))}
        <ListRow lead={<Check on={own} />} title="Write my own first task" trailing={<span />} onClick={() => setOwn(!own)} />
      </Rows>
      <p className="-mt-2 text-row-sub text-outline">You can change or delete anything a kit adds.</p>
    </Panel>
  );
}

/** Board 007: words in notifications, quiet hours, then the browser's own question. */
function RemindersPanel({ partner, onClose, onDone }: { partner?: string; onClose(): void; onDone(): void }) {
  const { me } = useRel();
  const updateMe = useUpdateMe();
  const snack = useSnackbar();
  const q = me.user.quietHours;
  const save = (patch: Parameters<typeof updateMe.mutate>[0]) => updateMe.mutate(patch, { onError: (e) => snack(errorMessage(e)) });
  return (
    <Panel
      open
      onClose={onClose}
      title="Turn on reminders"
      footer={
        <div className="flex items-center gap-4">
          <div className="flex-1">
            <PrimaryButton
              onClick={() =>
                void registerPush({ prompt: true }).then(
                  () => (onDone(), onClose()),
                  (e) => snack(errorMessage(e)),
                )
              }
            >
              Allow notifications
            </PrimaryButton>
          </div>
          <TextAction onClick={() => (onDone(), onClose())}>Not now</TextAction>
        </div>
      }
    >
      <p className="text-row-sub text-outline">Fealty reminds you before things are due{partner ? ` and tells you when ${partner} decides` : ""}.</p>
      <SwitchRows>
        <SwitchRow label="Hide words in notifications" checked={!me.user.notifyDetails} onChange={(hide) => save({ notifyDetails: !hide })} />
        <SwitchRow
          label={`Quiet hours, ${q ? `${fmtClock(q.start)} – ${fmtClock(q.end)}` : "10 PM – 7 AM"}`}
          checked={!!q}
          onChange={(on) => save({ quietHours: on ? { start: "22:00", end: "07:00", timezone: browserTimeZone() } : null })}
        />
      </SwitchRows>
    </Panel>
  );
}

/** "Join or start another", from the dynamic switcher: a new dynamic with your role, or joining with a code. */
export function AddDynamicScreen() {
  const { select } = useRel();
  const navigate = useNavigate();
  const create = useCreateRelationship();
  const join = useJoinRelationship();
  const [role, setRole] = useState<Role>("dominant");
  const [code, setCode] = useState("");
  const open = (r: { id: string }) => {
    select(r.id);
    void navigate({ to: "/" });
  };
  return (
    <div className="pb-6">
      <PageHeader title="Join or start another" />
      <Group title="Start a new one">
        <div className="flex flex-col gap-4 px-1">
          <Field label="Your role">
            <Chips<Role> label="Your role" value={role} options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} onChange={setRole} />
          </Field>
          <div>
            <PrimaryButton busy={create.isPending} onClick={() => create.mutate({ name: null, role }, { onSuccess: open })}>
              Start
            </PrimaryButton>
          </div>
          {create.error && <p className="text-row-sub text-error">{errorMessage(create.error)}</p>}
        </div>
      </Group>
      <Group title="Join with a code">
        <div className="flex flex-col gap-4 px-1">
          <Field label="Invite link or code">
            <TextInput value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" spellCheck={false} />
          </Field>
          <div>
            <PrimaryButton busy={join.isPending} disabled={code.trim().length < 4} onClick={() => join.mutate({ code: parseInvite(code) ?? code.trim() }, { onSuccess: open })}>
              Join
            </PrimaryButton>
          </div>
          {join.error && <p className="text-row-sub text-error">{errorMessage(join.error)}</p>}
        </div>
      </Group>
    </div>
  );
}
