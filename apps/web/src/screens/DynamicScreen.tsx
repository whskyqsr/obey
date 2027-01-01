/**
 * Your dynamic, round 3 (boards 105–107, 110, 111): who's in it, its dates, both moods, then Together (how it works,
 * swapping roles, pausing, AI access, inviting) and Leaving (ending, blocking, reporting). An ended dynamic shows what's
 * kept and the way to delete it. How it works (board 106) is its own page of fields.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { DynamicDate, Invite, Member, ReportReason, ReschedulePolicy, Role, SubTasks } from "../api/types";
import {
  useAskRoleSwap,
  useCreateInvite,
  useDeleteRelationship,
  useEndPause,
  useEndRoleSwap,
  useLeaveRelationship,
  useLibrary,
  useMoodCheckins,
  useMoods,
  useReport,
  useStartPause,
  useTasks,
  useUpdateRelationship,
} from "../api/hooks";
import { errorMessage } from "../api/client";
import { Avatar } from "../components/Avatar";
import { Icon, IconButton, PageHeader, cx, useSnackbar } from "../components/ui";
import {
  Chips,
  Field,
  GhostButton,
  Group,
  ListRow,
  Panel,
  PrimaryButton,
  RowButton,
  RowValue,
  Rows,
  SelectBox,
  SwitchRow,
  SwitchRows,
  TextAction,
  TextBox,
  TextInput,
  Tile,
  useAsk,
  useDirty,
} from "../components/kit";
import { REASONS } from "../components/Proof";
import { fmtSwapEnd, swapPartner } from "../components/RoleSwap";
import { fmtPauseStart } from "../components/Pause";
import { fmtClock, fmtDate, fmtDateTime, localDateOf, today } from "../lib/dates";
import { anniversary } from "../lib/dynamicDates";
import { inviteLink } from "../lib/invite";
import { planPeople } from "../lib/planColors";
import { ROLE_LABEL, useRel } from "../lib/relationship";
import { aiAccessState } from "../pages/AiAccess";
import { useDynamicTitle } from "../pages/Dynamic";

const DATE_PRESETS = ["Anniversary", "Together since", "Collaring", "First met"];
const PROOF_DAYS = [
  { value: "", label: "Until you delete them" },
  { value: "1", label: "A day after review" },
  { value: "7", label: "7 days after review" },
  { value: "30", label: "30 days after review" },
];
/** Each person's line on the mood chart, in their calendar colour. */
const STROKE = ["stroke-plan-1", "stroke-plan-2", "stroke-plan-3", "stroke-plan-4"];
const DOT = ["bg-plan-1", "bg-plan-2", "bg-plan-3", "bg-plan-4"];

/** "In 5 days", "Tomorrow", "Today": only when the date (or its anniversary) is within two weeks. */
function soon(date: string, on: string) {
  const days = date > on ? Math.round((new Date(date).getTime() - new Date(on).getTime()) / 86_400_000) : anniversary(date, on).daysUntil;
  if (days > 14) return undefined;
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
}

/** "Ended Aug 3" */
const endedOn = (iso: string) => `Ended ${fmtDate(localDateOf(new Date(iso)), { month: "short", day: "numeric" })}`;

export function DynamicScreen() {
  const { me, rel, isDom: dom, memberName, partners, solo } = useRel();
  const ended = rel.endedAt !== null;
  const isDom = dom && !ended;
  const navigate = useNavigate();
  const snack = useSnackbar();
  const title = useDynamicTitle();
  const update = useUpdateRelationship(rel.id);
  const endPause = useEndPause(rel.id);
  const endSwap = useEndRoleSwap(rel.id);
  const leave = useLeaveRelationship(rel.id);
  const del = useDeleteRelationship(rel.id);
  const tasks = useTasks(rel.id);
  const rules = useLibrary(rel.id, "rules", ended && rel.features.rules);
  const [ask, askEl] = useAsk();
  const [panel, setPanel] = useState<"invite" | "swap" | "pause" | null>(null);
  const [editingDate, setEditingDate] = useState<DynamicDate | null>(null);
  const [reporting, setReporting] = useState<Member | null>(null);
  const swapWith = swapPartner(rel, me.user.id);
  const swap = rel.roleSwap;
  const inSwap = swap && (swap.requestedBy === me.user.id || swap.partnerId === me.user.id);
  const pause = rel.pause;
  const now = today();
  const dates = [...(rel.dates ?? [])].sort(
    (a, b) => (a.date > now ? 0 : anniversary(a.date, now).daysUntil) - (b.date > now ? 0 : anniversary(b.date, now).daysUntil),
  );
  const people = planPeople(rel);
  const fail = (e: unknown) => snack(errorMessage(e));
  const saveDates = (next: DynamicDate[], msg: string) => update.mutate({ dates: next }, { onSuccess: () => snack(msg), onError: fail });

  const header = (
    <>
      <PageHeader eyebrow={ended ? endedOn(rel.endedAt!) : "Your dynamic"} title={title} subtitle={ended ? "This dynamic has ended." : undefined} />
      {!ended && (
        <div className="mb-6 flex flex-col items-center gap-3 px-4">
          <div className="flex">
            {people.map((m, i) => (
              <span key={m.userId} className={cx("rounded-full ring-4 ring-surface", i > 0 && "-ml-3")}>
                <Avatar userId={m.userId} name={m.displayName} version={m.avatarVersion} size={56} />
              </span>
            ))}
          </div>
          <div className="text-meta text-outline">{people.map((m) => `${m.displayName} · ${ROLE_LABEL[m.role]}`).join("  ·  ")}</div>
        </div>
      )}
    </>
  );

  const blockRows = partners.map((p) => (
    <ListRow
      key={`block-${p.userId}`}
      danger title={`Block ${p.displayName}`}
      trailing={<span />}
      onClick={() =>
        ask(
          {
            title: `Block ${p.displayName}?`,
            body: `${ended ? "" : "This ends the dynamic. "}${p.displayName} won't be able to pair with you again. They aren't told you blocked them.`,
            action: "Block",
            danger: true,
          },
          () => leave.mutate([p.userId], { onSuccess: () => snack(`Blocked ${p.displayName}`), onError: fail }),
        )
      }
    />
  ));
  const reportRows = partners.map((p) => (
    <ListRow key={`report-${p.userId}`} title={`Report ${p.displayName}`} trailing={<span />} onClick={() => setReporting(p)} />
  ));

  if (ended)
    return (
      <div className="pb-6">
        {header}
        <Group>
          <Rows>
            <ListRow title="Tasks" sub={tasks.data ? String(tasks.data.length) : undefined} onClick={() => void navigate({ to: "/tasks" })} />
            {rel.features.rules && <ListRow title="Rules" sub={rules.data ? String(rules.data.length) : undefined} onClick={() => void navigate({ to: "/rules" })} />}
            <ListRow title="Notes" onClick={() => void navigate({ to: "/notes" })} />
            {rel.features.journal && <ListRow title="Journal" onClick={() => void navigate({ to: "/journal" })} />}
            {rel.members.some((m) => m.userId === me.user.id && m.aiAccess) && <ListRow title="AI access" onClick={() => void navigate({ to: "/dynamic/ai" })} />}
          </Rows>
        </Group>
        <Group>
          <Rows>
            <ListRow
              danger title="Delete for me"
              sub={partners.length ? "It's erased once both of you delete it." : undefined}
              trailing={<span />}
              onClick={() =>
                ask({ title: "Delete this dynamic?", body: "It goes from your list, with your private notes in it. This can't be undone.", action: "Delete", danger: true }, () =>
                  del.mutate(undefined, { onSuccess: () => (snack("Deleted"), void navigate({ to: "/" })), onError: fail }),
                )
              }
            />
            {blockRows}
            {reportRows}
          </Rows>
        </Group>
        {reporting && <ReportPanel person={reporting} onClose={() => setReporting(null)} />}
        {askEl}
      </div>
    );

  return (
    <div className="pb-6">
      {header}
      {(isDom || dates.length > 0) && (
        <Group>
          <Rows>
            {dates.map((d) => (
              <ListRow
                key={d.id}
                title={d.label}
                sub={soon(d.date, now)}
                trailing={<RowValue>{fmtDate(d.date, { month: "short", day: "numeric", year: "numeric" })}</RowValue>}
                onClick={isDom ? () => setEditingDate(d) : undefined}
              />
            ))}
            {isDom && <ListRow title={<span className="text-primary">Add a date</span>} trailing={<span />} onClick={() => setEditingDate({ id: "", label: "", date: "" })} />}
          </Rows>
        </Group>
      )}
      <BothMoods />
      <Group title="Together">
        <Rows>
          <ListRow title="How it works" onClick={() => void navigate({ to: "/dynamic/how" })} />
          <CheckinsRow />
          {(swapWith || inSwap) && (
            <ListRow
              title={swap?.status === "active" ? "Roles swapped" : swap ? "Swap asked for" : "Swap roles"}
              sub={
                swap?.status === "active"
                  ? swap.endsAt
                    ? `Until ${fmtSwapEnd(swap.endsAt)}`
                    : "Until one of you swaps back"
                  : swap
                    ? swap.requestedBy === me.user.id
                      ? `Waiting for ${memberName(swap.partnerId)}`
                      : `${memberName(swap.requestedBy)} asked; answer on Today`
                    : undefined
              }
              onClick={
                !swap
                  ? () => setPanel("swap")
                  : swap.status === "active" || swap.requestedBy === me.user.id
                    ? () =>
                        ask(
                          {
                            title: swap.status === "active" ? "End the swap now?" : "Take back your request?",
                            action: swap.status === "active" ? "End swap" : "Take back",
                          },
                          () => endSwap.mutate(undefined, { onSuccess: () => snack(swap.status === "active" ? "Your roles are back" : "Request taken back"), onError: fail }),
                        )
                    : undefined
              }
            />
          )}
          <ListRow
            title={pause?.status === "active" ? "Paused" : pause ? "Pause asked for" : "Pause the dynamic"}
            sub={
              pause?.status === "active"
                ? [`Since ${fmtPauseStart(pause.startedAt!)}`, pause.reason && `“${pause.reason}”`].filter(Boolean).join(" · ")
                : pause
                  ? pause.requestedBy === me.user.id
                    ? "Waiting for an answer"
                    : `${memberName(pause.requestedBy)} asked; answer on Today`
                  : undefined
            }
            onClick={
              !pause
                ? () => setPanel("pause")
                : pause.status === "active" || pause.requestedBy === me.user.id
                  ? () =>
                      ask(
                        { title: pause.status === "active" ? "Resume the dynamic?" : "Take back your request?", action: pause.status === "active" ? "Resume" : "Take back" },
                        () => endPause.mutate(undefined, { onSuccess: () => snack(pause.status === "active" ? "Resumed" : "Request taken back"), onError: fail }),
                      )
                  : undefined
            }
          />
          {!solo && <ListRow title="AI access" sub={aiAccessState(rel, me.user.id)} onClick={() => void navigate({ to: "/dynamic/ai" })} />}
          <ListRow title="Invite someone" onClick={() => setPanel("invite")} />
        </Rows>
      </Group>
      <Group title="Leaving">
        <Rows>
          <ListRow
            danger title={partners.length ? "End the dynamic" : "Leave"}
            trailing={<span />}
            onClick={() =>
              ask(
                {
                  title: partners.length === 1 ? `End your dynamic with ${partners[0]!.displayName}?` : partners.length ? "End this dynamic?" : "Leave this dynamic?",
                  body: "Everything waiting is dismissed. You can both still read it under Past dynamics.",
                  action: "End it",
                  danger: true,
                },
                () => leave.mutate([], { onSuccess: () => snack("The dynamic has ended"), onError: fail }),
              )
            }
          />
          {blockRows}
          {reportRows}
        </Rows>
      </Group>
      {panel === "invite" && <InvitePanel onClose={() => setPanel(null)} />}
      {panel === "swap" && <SwapPanel onClose={() => setPanel(null)} />}
      {panel === "pause" && <PausePanel onClose={() => setPanel(null)} />}
      {editingDate && (
        <DatePanel
          value={editingDate}
          onClose={() => setEditingDate(null)}
          onSave={(d) => {
            const exists = (rel.dates ?? []).some((x) => x.id === d.id);
            saveDates(exists ? (rel.dates ?? []).map((x) => (x.id === d.id ? d : x)) : [...(rel.dates ?? []), { ...d, id: crypto.randomUUID() }], "Date saved");
          }}
          onDelete={(id) => saveDates((rel.dates ?? []).filter((x) => x.id !== id), "Date removed")}
        />
      )}
      {reporting && <ReportPanel person={reporting} onClose={() => setReporting(null)} />}
      {askEl}
    </div>
  );
}

/** Everyone's mood over the last month, one line each in their calendar colour, with a key. */
function CheckinsRow() {
  const { rel, me } = useRel();
  const navigate = useNavigate();
  const q = useMoodCheckins(rel.id, 1);
  const mine = q.data?.settings.find((x) => x.userId === me.user.id);
  const anyOn = q.data?.settings.some((x) => x.on);
  return (
    <ListRow
      title="Mood check-ins"
      sub={mine?.on ? mine.times.map(fmtClock).join(", ") : anyOn ? "On" : "Off"}
      onClick={() => void navigate({ to: "/dynamic/checkins" })}
    />
  );
}

function BothMoods() {
  const { rel, me, memberName } = useRel();
  const navigate = useNavigate();
  const moods = useMoods(rel.id, 30);
  const list = moods.data ?? [];
  if (!list.length) return null;
  const people = planPeople(rel)
    .map((m, i) => ({ id: m.userId, i }))
    .filter((p) => list.some((m) => m.userId === p.id));
  const W = 600;
  const H = 90;
  const end = Date.now();
  const start = end - 30 * 86_400_000;
  const x = (iso: string) => Math.max(0, Math.min(W, ((new Date(iso).getTime() - start) / (end - start)) * W));
  const y = (m: number) => 6 + ((5 - m) / 4) * (H - 12);
  return (
    <Group title={people.length > 1 ? "Mood, both of you" : "Mood"} action={<TextAction onClick={() => void navigate({ to: "/dynamic/mood" })}>See all</TextAction>}>
      <div className="px-4 md:px-6">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-[90px] w-full" role="img" aria-label="Mood over the last 30 days">
          {people.map(({ id, i }) => {
            // One point a day (that day's average), so several check-ins in a day don't draw a cliff.
            const byDay = new Map<string, { at: string; sum: number; n: number }>();
            for (const m of list.filter((e) => e.userId === id).sort((a, b) => a.at.localeCompare(b.at))) {
              const d = localDateOf(new Date(m.at));
              const cur = byDay.get(d) ?? { at: `${d}T12:00:00`, sum: 0, n: 0 };
              byDay.set(d, { at: cur.at, sum: cur.sum + m.mood, n: cur.n + 1 });
            }
            const pts = [...byDay.values()].map((v) => ({ at: new Date(v.at).toISOString(), mood: v.sum / v.n }));
            const d = pts.length > 1 ? pts.map((p, j) => `${j ? "L" : "M"}${x(p.at).toFixed(1)},${y(p.mood).toFixed(1)}`).join(" ") : `M0,${y(pts[0]!.mood)} L${W},${y(pts[0]!.mood)}`;
            return <path key={id} d={d} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={2} strokeLinejoin="round" className={STROKE[i % STROKE.length]} />;
          })}
        </svg>
        {people.length > 1 && (
          <div className="mt-3 flex gap-4 text-meta text-outline">
            {people.map(({ id, i }) => (
              <span key={id} className="flex items-center gap-1.5">
                <span className={cx("size-2 rounded-xs", DOT[i % DOT.length])} />
                {id === me.user.id ? "You" : memberName(id)}
              </span>
            ))}
          </div>
        )}
      </div>
    </Group>
  );
}

/** Board 107: pausing (a Dominant, or someone on their own) or asking to, with an optional reason. */
function PausePanel({ onClose }: { onClose(): void }) {
  const { rel, isDom, solo } = useRel();
  const start = useStartPause(rel.id);
  const snack = useSnackbar();
  const [reason, setReason] = useState("");
  const dirty = useDirty([reason]);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={isDom ? "Pause the dynamic?" : "Ask to pause the dynamic?"}
      footer={
        <PrimaryButton busy={start.isPending} onClick={() => start.mutate(reason, { onSuccess: () => (onClose(), snack(isDom ? "Paused" : "Asked")), onError: (e) => snack(errorMessage(e)) })}>
          {isDom ? "Pause" : "Ask"}
        </PrimaryButton>
      }
    >
      <p className="text-row-sub text-outline">
        Nothing is due and no reminders go out until {solo ? "you resume" : "one of you resumes"}. Chastity, safe calls and scenes carry on.
      </p>
      <Field label="Say why (optional)">
        <TextInput value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Panel>
  );
}

/** "The coming Sunday at 8 PM", as a datetime-local value. */
function defaultEnd() {
  const d = new Date();
  d.setDate(d.getDate() + (7 - d.getDay() || 7));
  d.setHours(20, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Asking to swap: who becomes what, for how long, and whether the submissive's tasks are skipped meanwhile. */
function SwapPanel({ onClose }: { onClose(): void }) {
  const { rel, me, self } = useRel();
  const partner = swapPartner(rel, me.user.id);
  const ask = useAskRoleSwap(rel.id);
  const snack = useSnackbar();
  const [timed, setTimed] = useState<"timed" | "open">("timed");
  const [end, setEnd] = useState(defaultEnd);
  const [pause, setPause] = useState(true);
  const dirty = useDirty([timed, end, pause]);
  if (!partner || !self || self.role === "switch") return null;
  const sub = self.role === "submissive" ? self : partner;
  const endsAt = timed === "timed" && end ? new Date(end) : null;
  const valid = timed === "open" || (endsAt !== null && endsAt.getTime() > Date.now());
  const flip = (r: Role): "dominant" | "submissive" => (r === "dominant" ? "submissive" : "dominant");
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={`Swap roles with ${partner.displayName}`}
      footer={
        <PrimaryButton
          disabled={!valid}
          busy={ask.isPending}
          onClick={() =>
            ask.mutate(
              { endsAt: endsAt?.toISOString() ?? null, pauseTasks: pause },
              { onSuccess: () => (onClose(), snack(`Asked ${partner.displayName}`)), onError: (e) => snack(errorMessage(e)) },
            )
          }
        >
          Ask {partner.displayName}
        </PrimaryButton>
      }
    >
      <Rows>
        {[self, partner].map((m) => (
          <ListRow
            key={m.userId}
            lead={<Avatar userId={m.userId} name={m.displayName} version={m.avatarVersion} size={36} />}
            title={m.userId === me.user.id ? "You" : m.displayName}
            sub={`${ROLE_LABEL[m.role]} → ${ROLE_LABEL[flip(m.role)]}`}
          />
        ))}
      </Rows>
      <Chips<"timed" | "open">
        label="For how long"
        value={timed}
        options={[
          { value: "timed", label: "Until a set time" },
          { value: "open", label: "Until we swap back" },
        ]}
        onChange={setTimed}
      />
      {timed === "timed" && (
        <Field label="Swap back on">
          <TextInput type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      )}
      <SwitchRows>
        <SwitchRow label={`Skip ${sub.userId === me.user.id ? "your" : `${sub.displayName}'s`} tasks meanwhile`} checked={pause} onChange={setPause} />
      </SwitchRows>
      <p className="text-row-sub text-outline">{partner.displayName} has to accept first.</p>
    </Panel>
  );
}

/** Who they'll join as, then the link to copy or send. */
/** Board 004: who they'll join as, then a fresh link for that choice to share or copy. */
export function InvitePanel({ onClose, title = "Invite someone", onMade }: { onClose(): void; title?: string; onMade?(): void }) {
  const { rel, self } = useRel();
  const snack = useSnackbar();
  const create = useCreateInvite(rel.id);
  const [role, setRole] = useState<Role | "any">(self?.role === "dominant" ? "submissive" : self?.role === "submissive" ? "dominant" : "any");
  const [invite, setInvite] = useState<Invite | null>(null);
  // A fresh link for each choice, so what's shown always matches it.
  useEffect(() => {
    setInvite(null);
    create.mutate(role === "any" ? null : role, {
      onSuccess: (i) => {
        setInvite(i);
        onMade?.();
      },
      onError: (e) => snack(errorMessage(e)),
    });
  }, [role]); // eslint-disable-line react-hooks/exhaustive-deps
  const link = invite && inviteLink(invite.code);
  const copy = () =>
    link &&
    navigator.clipboard?.writeText(link).then(
      () => snack("Link copied"),
      () => snack("Couldn't copy"),
    );
  const suggested: Role = self?.role === "submissive" ? "dominant" : "submissive";
  return (
    <Panel
      open
      onClose={onClose}
      title={title}
      footer={
        <div className="flex gap-3">
          <div className="flex-1">
            <PrimaryButton
              disabled={!link}
              onClick={() =>
                typeof navigator.share === "function" && link ? void navigator.share({ title: "Join me on Fealty", url: link }).catch(() => {}) : void copy()
              }
            >
              <Icon name="ios_share" size={18} />
              &nbsp;Share link
            </PrimaryButton>
          </div>
          <GhostButton disabled={!link} onClick={() => void copy()}>
            Copy
          </GhostButton>
        </div>
      }
    >
      <Field label="They'll join as">
        <Chips<Role | "any">
          label="They'll join as"
          value={role}
          options={[
            { value: suggested, label: ROLE_LABEL[suggested] },
            ...(self?.role === "switch" ? [] : [{ value: "switch" as const, label: ROLE_LABEL.switch }]),
            { value: "any", label: "Let them choose" },
          ]}
          onChange={setRole}
        />
      </Field>
      <Tile className="flex items-center gap-2 py-1 pr-1 pl-4">
        <span className="min-w-0 flex-1 truncate py-2.5 text-row text-on-surface">{link ? link.replace(/^https?:\/\//, "") : "Making a link…"}</span>
        <IconButton icon="content_copy" label="Copy the link" disabled={!link} onClick={() => void copy()} />
      </Tile>
      {invite && <p className="-mt-2 text-center text-row-sub text-outline">Code {invite.code} · expires {fmtDateTime(invite.expiresAt)}</p>}
    </Panel>
  );
}

/** Adding or changing one of the dynamic's dates. */
function DatePanel({ value, onClose, onSave, onDelete }: { value: DynamicDate; onClose(): void; onSave(d: DynamicDate): void; onDelete(id: string): void }) {
  const preset = (l: string) => (DATE_PRESETS.includes(l) ? l : "Other");
  const [kind, setKind] = useState(value.label ? preset(value.label) : "Anniversary");
  const [other, setOther] = useState(value.label && !DATE_PRESETS.includes(value.label) ? value.label : "");
  const [date, setDate] = useState(value.date);
  const dirty = useDirty([kind, other, date]);
  const label = kind === "Other" ? other.trim() : kind;
  const valid = label.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={value.id ? value.label : "Add a date"}
      footer={
        <>
          <PrimaryButton disabled={!valid} onClick={() => (onSave({ id: value.id, label, date }), onClose())}>
            Save
          </PrimaryButton>
          {value.id && (
            <TextAction tone="danger" onClick={() => (onDelete(value.id), onClose())}>
              Remove date
            </TextAction>
          )}
        </>
      }
    >
      <Chips label="What" value={kind} options={[...DATE_PRESETS, "Other"].map((p) => ({ value: p, label: p }))} onChange={setKind} />
      {kind === "Other" && (
        <Field label="Name">
          <TextInput value={other} maxLength={40} onChange={(e) => setOther(e.target.value)} />
        </Field>
      )}
      <Field label="Date">
        <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
    </Panel>
  );
}

/** Reporting someone to the Fealty team. */
export function ReportPanel({ person, photoId, onClose }: { person: Member; photoId?: string; onClose(): void }) {
  const report = useReport();
  const snack = useSnackbar();
  const [reason, setReason] = useState<ReportReason>("other");
  const [details, setDetails] = useState("");
  const dirty = useDirty([reason, details]);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={`Report ${person.displayName}`}
      footer={
        <PrimaryButton
          busy={report.isPending}
          onClick={() =>
            report.mutate(
              { subjectId: person.userId, photoId, reason, details: details.trim() || undefined },
              { onSuccess: () => (onClose(), snack("Reported. Thanks for telling us.")), onError: (e) => snack(errorMessage(e)) },
            )
          }
        >
          Report
        </PrimaryButton>
      }
    >
      <p className="text-row-sub text-outline">Reports go to the Fealty team, not to {person.displayName}.</p>
      <Rows>
        {REASONS.map((r) => (
          <ListRow
            key={r.value}
            title={r.label}
            trailing={reason === r.value ? <Icon name="check" size={20} className="text-primary" /> : <span />}
            onClick={() => setReason(r.value)}
          />
        ))}
      </Rows>
      <Field label="Anything else (optional)">
        <TextBox value={details} maxLength={1000} rows={2} onChange={(e) => setDetails(e.target.value)} />
      </Field>
    </Panel>
  );
}

/** "Every day at 6:00 PM": hourly from noon to 11 PM, plus whatever is stored if it's off the hour. */
function anytimeTimes(current: string) {
  const hours = Array.from({ length: 12 }, (_, i) => `${String(12 + i).padStart(2, "0")}:00`);
  return hours.includes(current) ? hours : [...hours, current].sort();
}

/** Board 106: how the app works for this dynamic. A Dominant changes it; everyone else reads it. */
export function HowItWorksScreen() {
  const { rel, me, isDom: dom } = useRel();
  const isDom = dom && rel.endedAt === null;
  const snack = useSnackbar();
  const update = useUpdateRelationship(rel.id);
  const [name, setName] = useState(rel.name ?? "");
  const [allowance, setAllowance] = useState(String(rel.weeklyDelayAllowance));
  useEffect(() => setAllowance(String(rel.weeklyDelayAllowance)), [rel.weeklyDelayAllowance]);
  useEffect(() => setName(rel.name ?? ""), [rel.name]);
  const patch = (body: Parameters<typeof update.mutate>[0]) => update.mutate(body, { onSuccess: () => snack("Saved"), onError: (e) => snack(errorMessage(e)) });
  const sub = rel.members.find((m) => m.role === "submissive");
  const subName = sub?.displayName ?? "The submissive";
  const asker = sub && sub.userId !== me.user.id ? sub.displayName : "They";
  const policies: { value: ReschedulePolicy; label: string }[] = [
    { value: "dominant_only", label: "Only a Dominant" },
    { value: "request", label: isDom ? `${asker} asks, you decide` : "You ask, a Dominant decides" },
    { value: "allowance", label: "A few free moves a week" },
  ];
  const adding: { value: SubTasks; label: string }[] = [
    { value: "off", label: "Only a Dominant" },
    { value: "ask", label: isDom ? `${asker} suggests, you approve` : "Suggest, a Dominant approves" },
    { value: "on", label: isDom ? `${asker} adds their own` : "Add your own" },
  ];
  const proof = rel.proofDays === null ? "" : String(rel.proofDays);
  const fallback = useDynamicTitleFallback();
  const label = <T extends string>(list: { value: T; label: string }[], v: T) => list.find((o) => o.value === v)?.label ?? "";

  if (!isDom)
    return (
      <div className="pb-6">
        <PageHeader title="How it works" />
        <Group>
          <Rows>
            {rel.name && <ListRow title="Name" trailing={<RowValue>{rel.name}</RowValue>} />}
            <ListRow title="Who moves deadlines" trailing={<RowValue>{label(policies, rel.reschedulePolicy)}</RowValue>} />
            {rel.reschedulePolicy === "allowance" && <ListRow title="Free moves a week" trailing={<RowValue>{rel.weeklyDelayAllowance}</RowValue>} />}
            <ListRow title={`${subName} adds tasks`} trailing={<RowValue>{label(adding, rel.subTasks)}</RowValue>} />
            <ListRow title="Reminder for tasks with no time" trailing={<RowValue>{fmtClock(rel.anytimeReminder)}</RowValue>} />
            <ListRow title={`${subName} can write notes`} trailing={<RowValue>{rel.subNotes ? "Yes" : "No"}</RowValue>} />
          </Rows>
        </Group>
        {/* Anyone in it may set how long proof photos stay. */}
        {!rel.endedAt && (
          <div className="mx-4 md:mx-6">
            <Field label="Keep proof photos" hint="A reported photo stays until it's reviewed.">
              <SelectBox value={proof} onChange={(v) => patch({ proofDays: v ? Number(v) : null })}>
                {PROOF_DAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </SelectBox>
            </Field>
          </div>
        )}
      </div>
    );

  return (
    <div className="pb-6">
      <PageHeader title="How it works" />
      <div className="mx-4 flex flex-col gap-5 md:mx-6">
        <Field label="Name">
          <TextInput
            value={name}
            maxLength={80}
            placeholder={fallback}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => (name.trim() || null) !== rel.name && patch({ name: name.trim() || null })}
          />
        </Field>
        <Field label="Who moves deadlines">
          <SelectBox value={rel.reschedulePolicy} onChange={(v) => patch({ reschedulePolicy: v as ReschedulePolicy })}>
            {policies.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </SelectBox>
        </Field>
        {rel.reschedulePolicy === "allowance" && (
          <Field label="Free moves a week">
            <TextInput
              type="number"
              inputMode="numeric"
              min={0}
              max={50}
              value={allowance}
              onChange={(e) => setAllowance(e.target.value)}
              onBlur={() => {
                const n = Math.max(0, Math.min(50, Math.trunc(Number(allowance) || 0)));
                if (n !== rel.weeklyDelayAllowance) patch({ reschedulePolicy: "allowance", weeklyDelayAllowance: n });
              }}
            />
          </Field>
        )}
        <Field label={`${subName} adds tasks`}>
          <SelectBox value={rel.subTasks} onChange={(v) => patch({ subTasks: v as SubTasks })}>
            {adding.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </SelectBox>
        </Field>
        <Field label="Reminder for tasks with no time">
          <SelectBox value={rel.anytimeReminder} onChange={(v) => patch({ anytimeReminder: v })}>
            {anytimeTimes(rel.anytimeReminder).map((t) => (
              <option key={t} value={t}>
                {fmtClock(t)}
              </option>
            ))}
          </SelectBox>
        </Field>
        <Field label="Keep proof photos" hint="A reported photo stays until it's reviewed.">
          <SelectBox value={proof} onChange={(v) => patch({ proofDays: v ? Number(v) : null })}>
            {PROOF_DAYS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </SelectBox>
        </Field>
        <SwitchRows>
          <SwitchRow label={`${subName} can write notes`} checked={rel.subNotes} onChange={(on) => patch({ subNotes: on })} />
        </SwitchRows>
      </div>
    </div>
  );
}

/** What the app calls the dynamic without a name: the partner's name. */
function useDynamicTitleFallback() {
  const { partners } = useRel();
  return partners.map((p) => p.displayName).join(", ") || "No name";
}
