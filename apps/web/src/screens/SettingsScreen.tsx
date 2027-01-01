/**
 * Settings, round 3 (boards 112–118, 126): one page of groups (You, the dynamic, Notifications, App) with each setting's
 * value; small choices open a panel, bigger ones their own page (Name and photo, Notifications, Features, Past
 * dynamics). On desktop the groups sit in two columns.
 */
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LIMIT_STARTERS } from "@obey/contracts";
import { api, errorMessage } from "../api/client";
import type { QuietHours, WeekStart } from "../api/types";
import { useDevices, useLimitProfile, useSetAvatar, useTestPush, useUpdateMe, useUpdateRelationship } from "../api/hooks";
import { getSession, signOut } from "../auth/session";
import { Avatar, squareJpeg } from "../components/Avatar";
import { Icon, PageHeader, cx, useSnackbar } from "../components/ui";
import {
  Chips,
  Confirm,
  Field,
  GhostButton,
  Group,
  ListRow,
  Panel,
  PrimaryButton,
  RowButton,
  RowValue,
  Rows,
  SwitchRow,
  SwitchRows,
  TextAction,
  TextInput,
  Tile,
  useDirty,
} from "../components/kit";
import { WarmDynamicsPanel } from "../components/DynamicSwitcher";
import { NOTIFY_TYPES } from "../components/NotificationTypes";
import { aiAccessState } from "../pages/AiAccess";
import { FEATURE_ROWS, useDynamicTitle } from "../pages/Dynamic";
import { endedOn } from "../components/PastDynamics";
import { clearPin, setLockAfter, setPin, useLockConfig } from "../lib/appLock";
import { fmtClock } from "../lib/dates";
import { look, setLook, type Look } from "../lib/design";
import { pastDynamics, relTitle, useRel } from "../lib/relationship";
import { type PushState, lastReceived, myTokenTail, pushState, registerPush } from "../push";
import { type ThemeMode, useTheme } from "../theme/ThemeProvider";
import { WARM_ACCENTS } from "../theme/tokens";

export type WarmSettingsSection = "you" | "notifications" | "look" | "features" | "past";

/** "11 PM – 7 AM". */
const span = (start: string, end: string) => `${fmtClock(start).replace(":00", "")} – ${fmtClock(end).replace(":00", "")}`;
const THEME: Record<ThemeMode, string> = { system: "System", light: "Light", dark: "Dark" };

export function SettingsScreen({ section }: { section?: WarmSettingsSection }) {
  if (section === "you") return <YouScreen />;
  if (section === "notifications") return <NotificationsScreen />;
  if (section === "features") return <FeaturesScreen />;
  if (section === "past") return <PastScreen />;
  return <SettingsList appearance={section === "look"} />;
}

type Open = "quiet" | "lock" | "look" | "week" | "switch" | "reveal" | "delete" | null;

function SettingsList({ appearance }: { appearance: boolean }) {
  const { me, rel, features, solo: isSolo } = useRel();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const snack = useSnackbar();
  const updateMe = useUpdateMe();
  const theme = useTheme();
  const limits = useLimitProfile();
  const title = useDynamicTitle();
  const session = getSession();
  const lock = useLockConfig(session?.uid ?? "");
  const [open, setOpen] = useState<Open>(appearance ? "look" : null);
  const go = (to: string) => void navigate({ to });
  const past = pastDynamics(me);
  const live = me.relationships.filter((r) => !r.endedAt);
  const partner = rel.members.find((m) => m.userId !== me.user.id);
  const on = FEATURE_ROWS.filter((f) => features[f.key]).length;
  const q = me.user.quietHours;
  const push = pushState();
  const muted = new Set(me.user.mutedNotifications ?? []);
  const allMuted = NOTIFY_TYPES.every((t) => muted.has(t.key));

  const you = (
    <Group title="You">
      <Rows>
        <ListRow title="Name and photo" trailing={<RowValue>{me.user.displayName}</RowValue>} chevron onClick={() => go("/settings/you")} />
        <ListRow
          title="Your limits"
          trailing={limits.data && limits.data.rated > 0 ? <RowValue>{`${limits.data.rated} of ${LIMIT_STARTERS.length}`}</RowValue> : undefined}
          chevron
          onClick={() => go("/settings/limits")}
        />
        <ListRow
          title="Email"
          trailing={<RowValue>{<span className="block max-w-32 truncate">{me.user.email ?? "None"}</span>}</RowValue>}
          chevron
          onClick={() => go("/settings/you")}
        />
      </Rows>
    </Group>
  );
  const dynamic = (
    <Group title={partner && !isSolo ? `${partner.displayName} and you` : "Your dynamic"}>
      <Rows>
        <ListRow title="Your dynamic" trailing={<RowValue>{<span className="block max-w-40 truncate">{title}</span>}</RowValue>} chevron onClick={() => go("/dynamic")} />
        {!rel.endedAt && <ListRow title="Features" trailing={<RowValue>{`${on} on`}</RowValue>} chevron onClick={() => go("/settings/features")} />}
        {!rel.endedAt && <ListRow title="How it works" onClick={() => go("/dynamic/how")} />}
        {!isSolo && <ListRow title="AI access" trailing={<RowValue>{aiAccessState(rel, me.user.id)}</RowValue>} chevron onClick={() => go("/dynamic/ai")} />}
        <ListRow title="Switch dynamic" trailing={<RowValue>{live.length}</RowValue>} chevron onClick={() => setOpen("switch")} />
        {past.length > 0 && <ListRow title="Past dynamics" trailing={<RowValue>{past.length}</RowValue>} chevron onClick={() => go("/settings/past")} />}
      </Rows>
    </Group>
  );
  const notifications = (
    <Group title="Notifications">
      <Rows>
        <ListRow
          title="Notifications"
          trailing={<RowValue>{push === "granted" && !allMuted ? "On" : "Off"}</RowValue>}
          chevron
          onClick={() => go("/settings/notifications")}
        />
        <ListRow title="Quiet hours" trailing={<RowValue>{q ? span(q.start, q.end) : "Off"}</RowValue>} chevron onClick={() => setOpen("quiet")} />
      </Rows>
    </Group>
  );
  const app = (
    <Group title="App">
      <Rows>
        <ListRow title="App lock" trailing={<RowValue>{lock ? "PIN" : "Off"}</RowValue>} chevron onClick={() => setOpen("lock")} />
        <SwitchRow
          label="Blur proof photos"
          checked={!me.user.revealProofs}
          onChange={(blur) => (blur ? updateMe.mutate({ revealProofs: false }, { onError: (e) => snack(errorMessage(e)) }) : setOpen("reveal"))}
        />
        <ListRow title="Week starts on" trailing={<RowValue>{me.user.weekStart === "mon" ? "Monday" : "Sunday"}</RowValue>} chevron onClick={() => setOpen("week")} />
        <ListRow title="Theme" trailing={<RowValue>{THEME[theme.mode]}</RowValue>} chevron onClick={() => setOpen("look")} />
      </Rows>
    </Group>
  );
  const account = (
    <div className="mx-4 mb-8 flex flex-col items-start gap-4 md:mx-6">
      <GhostButton onClick={() => void signOut().then(() => qc.clear())}>Sign out</GhostButton>
      <TextAction tone="danger" onClick={() => setOpen("delete")}>
        Delete account
      </TextAction>
    </div>
  );
  const staff = me.admin && (
    <Group title="Staff">
      <Rows>
        <ListRow title="Reports to review" onClick={() => go("/admin/reports")} />
      </Rows>
    </Group>
  );

  return (
    <div className="pb-6">
      <PageHeader title="Settings" />
      <div className="lg:hidden">
        {you}
        {dynamic}
        {notifications}
        {app}
        {staff}
        {account}
      </div>
      <div className="hidden grid-cols-2 gap-x-2 lg:grid">
        <div>
          {you}
          {dynamic}
        </div>
        <div>
          {notifications}
          {app}
          {staff}
          {account}
        </div>
      </div>
      {open === "quiet" && <QuietPanel onClose={() => setOpen(null)} />}
      {open === "lock" && session && <LockPanel uid={session.uid} onClose={() => setOpen(null)} />}
      {open === "look" && <LookPanel onClose={() => (setOpen(null), appearance && go("/settings"))} />}
      {open === "week" && <WeekPanel onClose={() => setOpen(null)} />}
      {open === "switch" && <WarmDynamicsPanel onClose={() => setOpen(null)} />}
      <Confirm
        open={open === "reveal"}
        title="Show photos unblurred?"
        body="Anyone who can see your screen will see them too."
        action="Show them"
        onConfirm={() => updateMe.mutate({ revealProofs: true }, { onSuccess: () => setOpen(null), onError: (e) => snack(errorMessage(e)) })}
        onClose={() => setOpen(null)}
      />
      {open === "delete" && <DeleteConfirm onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Board 118. Anyone sharing a live dynamic is named, since it ends for them too. */
function DeleteConfirm({ onClose }: { onClose(): void }) {
  const { me } = useRel();
  const qc = useQueryClient();
  const snack = useSnackbar();
  const [busy, setBusy] = useState(false);
  const partners = [
    ...new Set(me.relationships.filter((r) => !r.endedAt).flatMap((r) => r.members.filter((m) => m.userId !== me.user.id).map((m) => m.displayName))),
  ];
  return (
    <Confirm
      open
      danger
      busy={busy}
      title="Delete your account?"
      body={partners.length ? `Your dynamic with ${partners.join(" and ")} ends for both of you. This can't be undone.` : "This can't be undone."}
      action="Delete"
      onClose={() => !busy && onClose()}
      onConfirm={async () => {
        setBusy(true);
        try {
          await api("/me", { method: "DELETE" });
          await signOut();
          qc.clear();
        } catch (e) {
          snack(errorMessage(e));
          setBusy(false);
        }
      }}
    />
  );
}

/** Board 115, with the Warm / Classic choice above the theme, and the accent under it. */
function LookPanel({ onClose }: { onClose(): void }) {
  const theme = useTheme();
  return (
    <Panel open onClose={onClose} title="Theme" footer={<PrimaryButton onClick={onClose}>Done</PrimaryButton>}>
      <Field label="Look">
        <Chips
          label="Look"
          value={look}
          options={[
            { value: "warm", label: "Warm" },
            { value: "classic", label: "Classic" },
          ]}
          onChange={(v) => v !== look && setLook(v as Look)}
        />
      </Field>
      <Field label="Theme">
        <Chips
          label="Theme"
          value={theme.mode}
          options={[
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
            { value: "system", label: "System" },
          ]}
          onChange={(v) => theme.setMode(v as ThemeMode)}
        />
      </Field>
      <Field label="Accent">
        <div className="flex flex-wrap gap-3">
          {WARM_ACCENTS.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-label={a.name}
              title={a.name}
              aria-pressed={theme.seed === a.light}
              onClick={() => theme.setSeed(a.light)}
              className={cx("flex size-10 items-center justify-center rounded-full", theme.seed === a.light && "ring-2 ring-on-surface ring-offset-2 ring-offset-surface")}
              style={{ background: a.light }}
            >
              {theme.seed === a.light && <Icon name="check" className="text-on-primary" size={18} />}
            </button>
          ))}
        </div>
      </Field>
    </Panel>
  );
}

function WeekPanel({ onClose }: { onClose(): void }) {
  const { me } = useRel();
  const updateMe = useUpdateMe();
  const snack = useSnackbar();
  return (
    <Panel open onClose={onClose} title="Week starts on" footer={<PrimaryButton onClick={onClose}>Done</PrimaryButton>}>
      <Chips
        label="Week starts on"
        value={me.user.weekStart ?? "sun"}
        options={[
          { value: "sun", label: "Sunday" },
          { value: "mon", label: "Monday" },
        ]}
        onChange={(weekStart) => updateMe.mutate({ weekStart: weekStart as WeekStart }, { onError: (e) => snack(errorMessage(e)) })}
      />
    </Panel>
  );
}

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Quiet hours: notifications still come, without sound, on every device. */
function QuietPanel({ onClose }: { onClose(): void }) {
  const { me } = useRel();
  const updateMe = useUpdateMe();
  const snack = useSnackbar();
  const saved = me.user.quietHours;
  const [on, setOn] = useState(!!saved);
  const [start, setStart] = useState(saved?.start ?? "22:00");
  const [end, setEnd] = useState(saved?.end ?? "07:00");
  const dirty = useDirty([on, start, end]);
  const valid = /^\d\d:\d\d$/.test(start) && /^\d\d:\d\d$/.test(end);
  const save = () => {
    const q: QuietHours | null = on ? { start, end, timezone: zone() } : null;
    updateMe.mutate({ quietHours: q }, { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) });
  };
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title="Quiet hours"
      footer={
        <PrimaryButton busy={updateMe.isPending} disabled={on && !valid} onClick={save}>
          Done
        </PrimaryButton>
      }
    >
      <SwitchRows>
        <SwitchRow label="Quiet hours" sub="No sound or vibration" checked={on} onChange={setOn} />
      </SwitchRows>
      {on && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="From">
            <TextInput type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Until">
            <TextInput type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
      )}
    </Panel>
  );
}

const AFTER = [
  { value: "0", label: "Right away" },
  { value: "60", label: "1 min" },
  { value: "300", label: "5 min" },
];

/** App lock: on with a PIN, when it locks again, and changing the PIN. Kept on this browser only. */
function LockPanel({ uid, onClose }: { uid: string; onClose(): void }) {
  const config = useLockConfig(uid);
  const snack = useSnackbar();
  const [choosing, setChoosing] = useState(!config);
  const [pin, setPinText] = useState("");
  const [again, setAgain] = useState("");
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 8);
  const mismatch = again.length > 0 && again.length >= pin.length && again !== pin;
  const ready = pin.length >= 4 && pin === again;
  return (
    <Panel
      open
      onClose={onClose}
      title="App lock"
      footer={
        choosing ? (
          <PrimaryButton
            disabled={!ready}
            onClick={() =>
              void setPin(uid, pin, config?.after ?? 60).then(() => {
                snack("PIN saved");
                onClose();
              })
            }
          >
            Save PIN
          </PrimaryButton>
        ) : (
          <PrimaryButton onClick={onClose}>Done</PrimaryButton>
        )
      }
    >
      {config && (
        <SwitchRows>
          <SwitchRow
            label="Lock with a PIN"
            checked
            onChange={() => {
              clearPin(uid);
              snack("App lock off");
              onClose();
            }}
          />
        </SwitchRows>
      )}
      {config && !choosing && (
        <>
          <Field label="Lock again after">
            <Chips label="Lock again after" value={String(config.after)} options={AFTER} onChange={(v) => setLockAfter(uid, Number(v))} />
          </Field>
          <div>
            <RowButton onClick={() => setChoosing(true)}>Change PIN</RowButton>
          </div>
        </>
      )}
      {choosing && (
        <>
          <Field label="PIN" hint="4 to 8 digits">
            <TextInput type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPinText(digits(e.target.value))} />
          </Field>
          <Field label="PIN again" hint={mismatch ? <span className="text-error">The PINs don't match</span> : undefined}>
            <TextInput type="password" inputMode="numeric" autoComplete="new-password" value={again} onChange={(e) => setAgain(digits(e.target.value))} />
          </Field>
        </>
      )}
    </Panel>
  );
}

/** Name and photo: the picture, the name, the email and how you sign in. */
function YouScreen() {
  const { me } = useRel();
  const snack = useSnackbar();
  const updateMe = useUpdateMe();
  const setAvatar = useSetAvatar();
  const fileInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(me.user.displayName);
  useEffect(() => setName(me.user.displayName), [me.user.displayName]);
  const session = getSession();
  const saveName = () => {
    const n = name.trim();
    if (!n || n === me.user.displayName) return setName(me.user.displayName);
    updateMe.mutate({ displayName: n }, { onSuccess: () => snack("Name updated"), onError: (e) => snack(errorMessage(e)) });
  };
  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      setAvatar.mutate(await squareJpeg(file), { onError: (e) => snack(errorMessage(e)) });
    } catch (e) {
      snack(errorMessage(e));
    }
  }
  return (
    <div className="pb-6">
      <PageHeader title="Name and photo" />
      <div className="mx-4 mb-6 flex items-center gap-4 md:mx-6">
        <Avatar userId={me.user.id} name={me.user.displayName} version={me.user.avatarVersion} size={72} />
        <div className="flex flex-wrap gap-2">
          <RowButton busy={setAvatar.isPending} onClick={() => fileInput.current?.click()}>
            {me.user.avatarVersion ? "Change photo" : "Add photo"}
          </RowButton>
          {me.user.avatarVersion && (
            <GhostButton disabled={setAvatar.isPending} onClick={() => setAvatar.mutate(null, { onError: (e) => snack(errorMessage(e)) })}>
              Remove
            </GhostButton>
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      <div className="mx-4 mb-6 md:mx-6">
        <Field label="Name">
          <TextInput value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === "Enter" && saveName()} />
        </Field>
      </div>
      <Group>
        <Rows>
          <ListRow title="Email" trailing={<RowValue>{me.user.email ?? "None"}</RowValue>} />
          <ListRow
            title="Signed in with"
            trailing={
              <RowValue>
                {session?.kind === "dev" ? "Dev sign-in" : session?.kind === "firebase" && session.provider === "password" ? "Email" : "Google"}
              </RowValue>
            }
          />
        </Rows>
      </Group>
    </div>
  );
}

/** Board 114: whether push works here (with a test), whether partners' words show, then each kind. */
function NotificationsScreen() {
  const { me, features, rel } = useRel();
  const updateMe = useUpdateMe();
  const snack = useSnackbar();
  const qc = useQueryClient();
  const [push, setPush] = useState<PushState>(pushState);
  const partner = rel.members.find((m) => m.userId !== me.user.id)?.displayName;
  const muted = new Set(me.user.mutedNotifications ?? []);
  const set = (key: (typeof NOTIFY_TYPES)[number]["key"], on: boolean) => {
    const next = new Set(muted);
    if (on) next.delete(key);
    else next.add(key);
    updateMe.mutate({ mutedNotifications: [...next] }, { onError: (e) => snack(errorMessage(e)) });
  };
  const turnOn = () =>
    registerPush({ prompt: true }).then(
      (s) => {
        setPush(s);
        void qc.invalidateQueries({ queryKey: ["me", "devices"] });
      },
      (e) => snack(errorMessage(e)),
    );
  return (
    <div className="pb-6">
      <PageHeader title="Notifications" />
      <div className="mx-4 mb-4 md:mx-6">{push === "granted" ? <PushHealthTile onRegister={turnOn} /> : <PushOffTile push={push} onTurnOn={turnOn} />}</div>
      <Group>
        <SwitchRows>
          <SwitchRow
            label={partner ? `Show ${partner}'s words` : "Show your partner's words"}
            sub='Otherwise they say "You have an update"'
            checked={me.user.notifyDetails ?? false}
            onChange={(notifyDetails) => updateMe.mutate({ notifyDetails }, { onError: (e) => snack(errorMessage(e)) })}
          />
        </SwitchRows>
      </Group>
      <Group title="Send me">
        <SwitchRows>
          {NOTIFY_TYPES.filter((t) => !t.feature || features[t.feature]).map((t) => (
            <SwitchRow key={t.key} label={t.label} checked={!muted.has(t.key)} onChange={(on) => set(t.key, on)} />
          ))}
        </SwitchRows>
      </Group>
    </div>
  );
}

function PushOffTile({ push, onTurnOn }: { push: PushState; onTurnOn(): void }) {
  return (
    <Tile className="flex items-start gap-3 p-4">
      <Icon name="notifications_off" size={22} className="text-on-surface-variant" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
        <span className="text-row text-on-surface">
          {push === "denied" ? "Notifications are blocked for this site." : push === "unavailable" ? "This browser can't get notifications." : "Notifications are off here."}
        </span>
        {push === "default" && <RowButton onClick={onTurnOn}>Turn on</RowButton>}
      </div>
    </Tile>
  );
}

/** "Push is set up here", or what's wrong, the account's other devices, and a test. */
function PushHealthTile({ onRegister }: { onRegister(): void }) {
  const snack = useSnackbar();
  const devices = useDevices();
  const test = useTestPush();
  const [received, setReceived] = useState<Date | null>(null);
  const tail = myTokenTail();
  const here = (devices.data ?? []).find((d) => d.tokenTail === tail);
  useEffect(() => {
    void lastReceived().then(setReceived);
    if (!test.isSuccess) return;
    const t = setTimeout(() => void lastReceived().then(setReceived), 4000);
    return () => clearTimeout(t);
  }, [test.isSuccess, test.data]);
  const problem = here?.lastError ? "The last push to this browser failed." : !devices.isLoading && !here ? "This browser isn't registered yet." : null;
  return (
    <Tile className="flex items-start gap-3 p-4">
      <Icon name={problem ? "error" : "check_circle"} size={22} className={problem ? "text-error" : "text-on-surface"} />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
        <div>
          <span className="block text-row text-on-surface">{problem ?? "Push is set up in this browser."}</span>
          {received && <span className="block text-row-sub text-outline">Last one arrived {received.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>}
        </div>
        {problem ? (
          <RowButton onClick={onRegister}>Set up again</RowButton>
        ) : (
          <PrimaryButton
            busy={test.isPending}
            onClick={() =>
              test.mutate(undefined, {
                onSuccess: (r) => snack(r.length ? "Test sent" : "No devices to send to yet"),
                onError: (e) => snack(errorMessage(e)),
              })
            }
          >
            Send a test
          </PrimaryButton>
        )}
      </div>
    </Tile>
  );
}

/** Board 113. Only a Dominant changes these. */
function FeaturesScreen() {
  const { rel, features, isDom } = useRel();
  const update = useUpdateRelationship(rel.id);
  const snack = useSnackbar();
  const canChange = isDom && !rel.endedAt;
  return (
    <div className="pb-6">
      <PageHeader title="Features" subtitle={canChange ? "Tasks and Notes are always on." : rel.endedAt ? "This dynamic has ended." : "Only a Dominant can change these."} />
      <Group>
        <SwitchRows>
          {FEATURE_ROWS.map((f) => (
            <SwitchRow
              key={f.key}
              label={f.label}
              checked={features[f.key]}
              disabled={!canChange}
              onChange={(on) => update.mutate({ features: { [f.key]: on } }, { onError: (e) => snack(errorMessage(e)) })}
            />
          ))}
        </SwitchRows>
      </Group>
    </div>
  );
}

/** Ended dynamics, each opening read-only. */
function PastScreen() {
  const { me, select } = useRel();
  const navigate = useNavigate();
  const past = pastDynamics(me);
  return (
    <div className="pb-6">
      <PageHeader title="Past dynamics" />
      <Group>
        <Rows>
          {past.map((r) => {
            const who = r.members.find((m) => m.userId !== me.user.id);
            return (
              <ListRow
                key={r.id}
                lead={who ? <Avatar userId={who.userId} name={who.displayName} version={who.avatarVersion ?? null} size={36} /> : undefined}
                title={relTitle(r, me.user.id)}
                sub={endedOn(r)}
                onClick={() => {
                  select(r.id);
                  void navigate({ to: "/dynamic" });
                }}
              />
            );
          })}
        </Rows>
      </Group>
    </div>
  );
}

