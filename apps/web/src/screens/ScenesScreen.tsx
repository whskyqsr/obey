/**
 * Scenes, round 3 (boards 090-092). The list leads with your aftercare plan, then each logged scene; logging one is a
 * Panel; a scene's page shows each side (yours to write in a Panel, theirs hidden until you share), the morning-after
 * check-ins, and comments. Aftercare plans for everyone sit on their own page.
 */
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AFTERCARE } from "@obey/contracts";
import { useAftercarePlans, useDeleteScene, useSaveAftercarePlan, useSaveScene, useScene, useSceneCheck, useScenes, useShareSide } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { AftercarePlan, Scene, SceneSide } from "../api/types";
import { ErrorBox, Icon, Loading, OverflowMenu, PageHeader, cx, useSnackbar } from "../components/ui";
import { Chips, EmptyState, Field, Group, ListRow, Panel, PrimaryButton, RowButton, Rows, TextAction, TextBox, TextInput, ToggleChip, useAsk, useDirty } from "../components/kit";
import { MOOD_LABELS } from "../components/Mood";
import { SceneComments } from "../pages/Scenes";
import { useOpenOnNew } from "../lib/newParam";
import { fmtDate, fmtDateTime, fromLocalInput, localDateOf, toLocalInput, today } from "../lib/dates";
import { useReadOnly, useRel } from "../lib/relationship";

type Safeword = Scene["safeword"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const sceneDay = (s: Scene, weekday: "short" | undefined = "short") => {
  const d = localDateOf(new Date(s.occurredAt));
  return fmtDate(d, d.slice(0, 4) === today().slice(0, 4) ? { weekday, month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
};
const mood = (m: number) => MOOD_LABELS[m - 1]!.toLowerCase();

export function ScenesScreen() {
  const { rel, me, memberName } = useRel();
  const readOnly = useReadOnly();
  const scenes = useScenes(rel.id);
  const plans = useAftercarePlans(rel.id);
  const navigate = useNavigate();
  const [logging, setLogging] = useState(false);
  const [editingPlan, setEditingPlan] = useState<AftercarePlan | null>(null);
  useOpenOnNew(() => setLogging(true), !readOnly);
  const mine = plans.data?.find((p) => p.userId === me.user.id);
  const others = (plans.data ?? []).filter((p) => p.userId !== me.user.id && (p.needs.length || p.note));
  const planLine = (p: AftercarePlan) => cap([p.needs.join(", "), p.note].filter(Boolean).join(", "));

  // "Both wrote · check-in good", "Your side waiting" (board 090).
  const rowSub = (s: Scene) => {
    const meShared = s.shared.includes(me.user.id);
    const all = rel.members.every((m) => s.shared.includes(m.userId));
    const myCheck = s.checks.find((c) => c.userId === me.user.id);
    return [
      s.title ? sceneDay(s) : null,
      s.safeword !== "none" ? `${cap(s.safeword)} called` : null,
      all ? (rel.members.length > 1 ? "Both wrote" : "Written") : meShared ? "Waiting on theirs" : "Your side waiting",
      myCheck ? `check-in ${mood(myCheck.mood)}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  };

  return (
    <div className="pb-6">
      <PageHeader title="Scenes" />
      {mine && (
        <Group>
          <Rows>
            <ListRow
              title="Your aftercare plan"
              sub={planLine(mine) || "Not written yet"}
              onClick={readOnly ? undefined : () => setEditingPlan(mine)}
            />
            {others.length > 0 && <ListRow title={others.map((p) => memberName(p.userId)).join(" and ")} sub={others.map(planLine).join(" · ")} onClick={() => void navigate({ to: "/aftercare" })} />}
          </Rows>
        </Group>
      )}
      <Group title="Logged">
        {scenes.isLoading && <Loading />}
        {scenes.error && <ErrorBox error={scenes.error} onRetry={() => scenes.refetch()} />}
        {scenes.data?.length === 0 && <EmptyState icon="favorite" title="No scenes yet" action={!readOnly && <RowButton onClick={() => setLogging(true)}>Log one</RowButton>} />}
        {!!scenes.data?.length && (
          <Rows>
            {scenes.data.map((s) => {
              const waiting = !s.shared.includes(me.user.id);
              return (
                <ListRow
                  key={s.id}
                  lead={waiting ? <Icon name="schedule" size={22} className="text-warn" /> : undefined}
                  title={s.title || sceneDay(s)}
                  sub={rowSub(s)}
                  onClick={() => void navigate({ to: "/scenes/$sceneId", params: { sceneId: s.id } })}
                />
              );
            })}
          </Rows>
        )}
        {!readOnly && !!scenes.data?.length && (
          <div className="mt-2">
            <TextAction onClick={() => setLogging(true)}>Log a scene</TextAction>
          </div>
        )}
      </Group>
      {logging && <ScenePanel onClose={() => setLogging(false)} />}
      {editingPlan && <PlanPanel plan={editingPlan} onClose={() => setEditingPlan(null)} />}
    </div>
  );
}

/** Aftercare to pick from: the usual ones plus anything already chosen, and Other for the rest. Any number can be on. */
function AftercarePicker({ value, onChange }: { value: string[]; onChange(v: string[]): void }) {
  const [text, setText] = useState("");
  const options = [...AFTERCARE, ...value.filter((v) => !(AFTERCARE as readonly string[]).includes(v))];
  const toggle = (a: string) => onChange(value.includes(a) ? value.filter((x) => x !== a) : [...value, a]);
  const add = () => {
    const t = text.trim();
    if (t && !value.includes(t)) onChange([...value, t]);
    setText("");
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {options.map((a) => (
          <ToggleChip key={a} on={value.includes(a)} onClick={() => toggle(a)}>
            {cap(a)}
          </ToggleChip>
        ))}
      </div>
      <TextInput
        value={text}
        maxLength={60}
        placeholder="Something else"
        aria-label="Something else"
        onChange={(e) => setText(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.preventDefault(), add());
        }}
      />
    </div>
  );
}

/** Logging a scene, or changing one (board 091). Only when is needed. */
function ScenePanel({ scene, onClose }: { scene?: Scene; onClose(): void }) {
  const { rel } = useRel();
  const snack = useSnackbar();
  const save = useSaveScene(rel.id);
  const navigate = useNavigate();
  const [title, setTitle] = useState(scene?.title ?? "");
  const [at, setAt] = useState(toLocalInput(scene?.occurredAt ?? new Date().toISOString()));
  const [what, setWhat] = useState(scene?.what ?? "");
  const [safeword, setSafeword] = useState<Safeword>(scene?.safeword ?? "none");
  const [aftercare, setAftercare] = useState<string[]>(scene?.aftercare ?? []);
  const dirty = useDirty([title, at, what, safeword, aftercare]);
  const submit = () =>
    save.mutate(
      {
        id: scene?.id,
        body: {
          title: title.trim(),
          occurredAt: fromLocalInput(at),
          timezone: scene?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
          what: what.trim(),
          safeword,
          aftercare,
        },
      },
      {
        onSuccess: (s) => {
          onClose();
          if (!scene) void navigate({ to: "/scenes/$sceneId", params: { sceneId: s.id } });
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={scene ? "Edit scene" : "Log a scene"}
      footer={
        <PrimaryButton onClick={submit} disabled={!at} busy={save.isPending}>
          {scene ? "Save" : "Log it"}
        </PrimaryButton>
      }
    >
      <Field label="When">
        <TextInput type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
      </Field>
      <Field label="What we did">
        <TextBox rows={2} value={what} maxLength={4000} onChange={(e) => setWhat(e.target.value)} placeholder="Rope, light. Spanking." />
      </Field>
      <Field label="Name">
        <TextInput value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Safeword">
        <Chips<Safeword>
          label="Safeword"
          value={safeword}
          onChange={setSafeword}
          options={[
            { value: "none", label: "None" },
            { value: "yellow", label: "Yellow" },
            { value: "red", label: "Red" },
          ]}
        />
      </Field>
      <Field label="Aftercare given">
        <AftercarePicker value={aftercare} onChange={setAftercare} />
      </Field>
    </Panel>
  );
}

/** A scene (board 092): what you did over the day, each side as a message, the morning after, then comments. */
export function SceneScreen({ sceneId }: { sceneId: string }) {
  const { rel, me } = useRel();
  const readOnly = useReadOnly();
  const q = useScene(rel.id, sceneId);
  const navigate = useNavigate();
  const snack = useSnackbar();
  const del = useDeleteScene(rel.id);
  const [ask, askEl] = useAsk();
  const [editing, setEditing] = useState(false);
  const [writing, setWriting] = useState(false);
  const [checking, setChecking] = useState(false);
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data;
  const mine = s.sides.find((x) => x.userId === me.user.id);
  const others = rel.members.filter((m) => m.userId !== me.user.id);
  const checkOpen = Date.now() >= Date.parse(s.checkFrom);
  const myCheck = s.checks.find((c) => c.userId === me.user.id);
  const eyebrow = [s.what && s.what.length <= 40 ? s.what.replace(/\.$/, "") : null, s.safeword !== "none" ? `${cap(s.safeword)} called` : null].filter(Boolean).join(" · ");
  return (
    <div className="pb-6">
      <PageHeader
        eyebrow={eyebrow ? <span className="text-primary">{eyebrow}</span> : undefined}
        title={s.title || sceneDay(s, undefined)}
        subtitle={s.title ? sceneDay(s) : undefined}
        tools={
          !readOnly && (
            <OverflowMenu
              items={[
                { label: "Edit", icon: "edit", onClick: () => setEditing(true) },
                ...(s.loggedBy === me.user.id
                  ? [
                      {
                        label: "Delete",
                        icon: "delete",
                        danger: true,
                        onClick: () =>
                          ask({ title: `Delete this scene?`, body: "Both sides, the check-ins and comments go with it.", action: "Delete", danger: true }, () =>
                            del.mutate(s.id, { onSuccess: () => void navigate({ to: "/scenes" }), onError: (e) => snack(errorMessage(e)) }),
                          ),
                      },
                    ]
                  : []),
              ]}
            />
          )
        }
      />
      {s.what && s.what.length > 40 && <p className="mx-4 mb-6 text-row whitespace-pre-wrap text-on-surface md:mx-6">{s.what}</p>}
      {s.aftercare.length > 0 && <p className="mx-4 mb-6 text-row-sub text-outline md:mx-6">Aftercare: {s.aftercare.join(", ")}</p>}

      <div className="mx-4 mb-6 flex flex-col gap-4 md:mx-6">
        {others.map((m) => {
          const side = s.sides.find((x) => x.userId === m.userId);
          if (side) return <SideView key={m.userId} side={side} />;
          return (
            <div key={m.userId} className="flex items-start gap-3">
              <Initial userId={m.userId} />
              <p className="pt-0.5 text-row text-outline">
                {s.shared.includes(m.userId) ? `${m.displayName} has written theirs. You'll see it once you share yours.` : `${m.displayName} hasn't written theirs yet`}
              </p>
            </div>
          );
        })}
        {mine ? <SideView side={mine} /> : !readOnly && <RowButton onClick={() => setWriting(true)}>Write your side</RowButton>}
      </div>

      {(checkOpen || s.checks.length > 0) && (
        <Group>
          <Rows>
            <ListRow
              lead={<Icon name={myCheck ? "check_box" : "schedule"} filled={!!myCheck} size={22} className={myCheck ? "text-primary" : "text-warn"} />}
              title="Morning after"
              sub={
                rel.members
                  .map((m) => {
                    const c = s.checks.find((x) => x.userId === m.userId);
                    return `${m.userId === me.user.id ? "You" : m.displayName}: ${c ? mood(c.mood) + (c.note ? `, “${c.note}”` : "") : "not yet"}`;
                  })
                  .join(" · ") || undefined
              }
              trailing={!myCheck && checkOpen && !readOnly ? <RowButton onClick={() => setChecking(true)}>Answer</RowButton> : undefined}
            />
          </Rows>
        </Group>
      )}
      <div className="mx-4 md:mx-6">
        <SceneComments sceneId={s.id} />
      </div>
      {editing && <ScenePanel scene={s} onClose={() => setEditing(false)} />}
      {writing && <SidePanel s={s} onClose={() => setWriting(false)} />}
      {checking && <CheckPanel s={s} onClose={() => setChecking(false)} />}
      {askEl}
    </div>
  );
}

/** A person's initial, coloured as their plans are: the submissive in the accent, anyone else in the Dominant's blue. */
function Initial({ userId }: { userId: string }) {
  const { rel } = useRel();
  const m = rel.members.find((x) => x.userId === userId);
  return (
    <span className={cx("flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-container-high text-meta font-semibold", m?.role === "submissive" ? "text-plan-2" : "text-plan-1")}>
      {(m?.displayName ?? "?").charAt(0)}
    </span>
  );
}

/** A side as a short message from its writer: what worked, then next time and what they still need. */
function SideView({ side }: { side: SceneSide }) {
  const { me, rel } = useRel();
  const name = rel.members.find((m) => m.userId === side.userId)?.displayName ?? "?";
  return (
    <div className="flex items-start gap-3">
      <Initial userId={side.userId} />
      <div className="min-w-0 flex-1 text-row text-on-surface">
        {side.worked && <p className="whitespace-pre-wrap">{side.worked}</p>}
        {side.change && <p className="mt-1 whitespace-pre-wrap">Next time: {side.change}</p>}
        {side.need && <p className="mt-1 whitespace-pre-wrap">Still needs: {side.need}</p>}
        <p className="text-meta text-outline">
          {side.userId === me.user.id ? "You" : name} · {mood(side.mood)}
        </p>
      </div>
    </div>
  );
}

function MoodChips({ value, onChange }: { value: number | null; onChange(m: number): void }) {
  return (
    <div role="radiogroup" aria-label="How do you feel?" className="flex flex-wrap gap-2">
      {MOOD_LABELS.map((label, i) => (
        <ToggleChip key={label} on={value === i + 1} onClick={() => onChange(i + 1)}>
          {label}
        </ToggleChip>
      ))}
    </div>
  );
}

/** Your side, written alone and shared once; theirs opens up then. */
function SidePanel({ s, onClose }: { s: Scene; onClose(): void }) {
  const { rel, me, partners } = useRel();
  const snack = useSnackbar();
  const share = useShareSide(rel.id);
  const [m, setM] = useState<number | null>(null);
  const [worked, setWorked] = useState("");
  const [change, setChange] = useState("");
  const [need, setNeed] = useState("");
  const dirty = useDirty([m, worked, change, need]);
  const to = partners
    .filter((p) => p.userId !== me.user.id)
    .map((p) => p.displayName)
    .join(" and ");
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title="Your side"
      footer={
        <PrimaryButton
          busy={share.isPending}
          disabled={m === null}
          onClick={() =>
            m && share.mutate({ id: s.id, body: { mood: m, worked: worked.trim(), change: change.trim(), need: need.trim() } }, { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) })
          }
        >
          {to ? `Share with ${to}` : "Save"}
        </PrimaryButton>
      }
    >
      <Field label="How you feel">
        <MoodChips value={m} onChange={setM} />
      </Field>
      <Field label="What worked">
        <TextBox rows={2} value={worked} maxLength={2000} onChange={(e) => setWorked(e.target.value)} />
      </Field>
      <Field label="Next time">
        <TextBox rows={2} value={change} maxLength={2000} onChange={(e) => setChange(e.target.value)} />
      </Field>
      <Field label="Anything you still need">
        <TextBox rows={2} value={need} maxLength={2000} onChange={(e) => setNeed(e.target.value)} />
      </Field>
    </Panel>
  );
}

export function CheckPanel({ s, onClose }: { s: Scene; onClose(): void }) {
  const { rel } = useRel();
  const snack = useSnackbar();
  const check = useSceneCheck(rel.id);
  const [m, setM] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const dirty = useDirty([m, note]);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title="The morning after"
      footer={
        <PrimaryButton
          busy={check.isPending}
          disabled={m === null}
          onClick={() => m !== null && check.mutate({ id: s.id, mood: m, note: note.trim() }, { onSuccess: () => (snack("Saved with the scene"), onClose()), onError: (e) => snack(errorMessage(e)) })}
        >
          Send
        </PrimaryButton>
      }
    >
      <Field label="How you feel">
        <MoodChips value={m} onChange={setM} />
      </Field>
      <Field label="Anything you still need">
        <TextInput value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Panel>
  );
}

/** Everyone's aftercare plan; each person edits only their own. */
export function AftercareScreen() {
  const { rel, me, memberName } = useRel();
  const readOnly = useReadOnly();
  const plans = useAftercarePlans(rel.id);
  const [editing, setEditing] = useState<AftercarePlan | null>(null);
  const list = [...(plans.data ?? [])].sort((a, b) => Number(b.userId === me.user.id) - Number(a.userId === me.user.id));
  return (
    <div className="pb-6">
      <PageHeader title="Aftercare" />
      <Group>
        {plans.isLoading && <Loading />}
        {plans.error && <ErrorBox error={plans.error} onRetry={() => plans.refetch()} />}
        <Rows>
          {list.map((p) => {
            const isMe = p.userId === me.user.id;
            const line = cap([p.needs.join(", "), p.note].filter(Boolean).join(", ")) || (isMe ? "You haven't written yours yet" : "Not written yet");
            return (
              <ListRow
                key={p.userId}
                title={isMe ? "You" : memberName(p.userId)}
                sub={p.updatedAt ? `${line} · updated ${fmtDateTime(p.updatedAt)}` : line}
                onClick={isMe && !readOnly ? () => setEditing(p) : undefined}
              />
            );
          })}
        </Rows>
      </Group>
      {editing && <PlanPanel plan={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function PlanPanel({ plan, onClose }: { plan: AftercarePlan; onClose(): void }) {
  const { rel } = useRel();
  const snack = useSnackbar();
  const save = useSaveAftercarePlan(rel.id);
  const [needs, setNeeds] = useState(plan.needs);
  const [note, setNote] = useState(plan.note);
  const dirty = useDirty([needs, note]);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title="Your aftercare"
      footer={
        <PrimaryButton busy={save.isPending} onClick={() => save.mutate({ needs, note: note.trim() }, { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) })}>
          Save
        </PrimaryButton>
      }
    >
      <Field label="What you need afterwards">
        <AftercarePicker value={needs} onChange={setNeeds} />
      </Field>
      <Field label="Anything else">
        <TextBox rows={3} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Panel>
  );
}


