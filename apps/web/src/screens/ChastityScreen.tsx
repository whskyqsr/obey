/**
 * Chastity, round 3 (boards 093-095). The clock in a card; the wearer's two asks under it; the keyholder's asks to
 * answer, a Keyholder group of rows and Release now; then the history. Starting a lock and every ask open in a Panel.
 */
import { useEffect, useRef, useState } from "react";
import { useChastity, useChastityAsk, useDecideChastityAsk, useEndLock, useKeyboxUrl, useLockTime, useLockUp, usePhotoAsk, useStartLock } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { ChastityEvent, ChastityLock, Member } from "../api/types";
import { ASK_BREAK, DAY, MIN, PHOTO_DUE, TIME_CHOICES, eventText, fmtLockTime, fmtMinutes, fmtSpan, toLocalInput, useNow } from "../components/Chastity";
import { shrinkPhoto } from "../components/Proof";
import { ErrorBox, Icon, Loading, PageHeader, Spinner, useSnackbar } from "../components/ui";
import {
  Chips,
  EmptyState,
  Field,
  GhostButton,
  Group,
  ListRow,
  Panel,
  PrimaryButton,
  RowButton,
  Rows,
  SwitchRow,
  SwitchRows,
  TextAction,
  TextInput,
  Tile,
  ToggleChip,
  useAsk,
  useDirty,
} from "../components/kit";
import { fmtDateTime } from "../lib/dates";
import { useReadOnly, useRel } from "../lib/relationship";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const dayTime = (iso: string) => `${day(iso)}, ${new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** "4 d 07 h", "5 h 20 m", "12 m" (board 093). */
function bigClock(ms: number) {
  const m = Math.max(0, Math.round(ms / MIN));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (d) return `${d} d ${pad(h)} h`;
  if (h) return `${h} h ${pad(m % 60)} m`;
  return `${m % 60} m`;
}

/** The big clock and the line under it, from the side of whoever is looking. */
function clockLines(l: ChastityLock, now: number, meId: string, wearerName: string) {
  const wearer = l.wearerId === meId;
  const started = l.startedAt ? new Date(l.startedAt).getTime() : now;
  if (l.status === "break" && l.breakEndsAt) {
    const left = new Date(l.breakEndsAt).getTime() - now;
    return left > 0 ? { big: bigClock(left), small: `On a break · relock by ${clock(l.breakEndsAt)}` } : { big: "Relock", small: `The break ended at ${clock(l.breakEndsAt)}` };
  }
  if (l.endsAt) {
    const release = `release ${day(l.endsAt)}`;
    return { big: bigClock(new Date(l.endsAt).getTime() - now), small: wearer ? `left · ${release}` : `${wearerName} · ${release}${l.hideTime ? " · hidden from them" : ""}` };
  }
  const since = l.startedAt ? `locked since ${dayTime(l.startedAt)}` : "locked so far";
  return { big: bigClock(now - started), small: wearer ? (l.timeHidden ? `${since} · the time left is hidden` : since) : `${wearerName} · until you release` };
}

type Sheet = null | "time" | "photo" | "keybox" | "ask-release" | "ask-break";

export function ChastityScreen() {
  const { rel, me, isDom, memberName } = useRel();
  const readOnly = useReadOnly();
  const view = useChastity(rel.id, true);
  const [starting, setStarting] = useState(false);
  const open = view.data?.open ?? [];
  const events = view.data?.events ?? [];
  // Anyone else in the dynamic who isn't already locked or asked.
  const wearers = isDom && !readOnly ? rel.members.filter((m) => m.userId !== me.user.id && !open.some((l) => l.wearerId === m.userId)) : [];
  const lockLabel = wearers.length === 1 ? `Lock ${wearers[0]!.displayName}` : "Lock someone";
  return (
    <div className="pb-6">
      <PageHeader title="Chastity" />
      {view.isLoading && <Loading />}
      {view.error && <ErrorBox error={view.error} onRetry={() => view.refetch()} />}
      {view.data && !open.length && (
        <Group>
          <EmptyState icon="lock_open" title="Nobody is locked" action={wearers.length > 0 && <RowButton onClick={() => setStarting(true)}>{lockLabel}</RowButton>} />
        </Group>
      )}
      {open.map((l) => (
        <Lock key={l.id} l={l} events={events} showWho={open.length > 1} />
      ))}
      {open.length > 0 && wearers.length > 0 && (
        <div className="mx-4 mb-6 md:mx-6">
          <TextAction onClick={() => setStarting(true)}>{lockLabel}</TextAction>
        </div>
      )}
      {!!view.data?.past.length && (
        <Group title="Past locks">
          <Rows>
            {view.data.past.map((l) => (
              <PastLock key={l.id} l={l} />
            ))}
          </Rows>
        </Group>
      )}
      {starting && <StartPanel wearers={wearers} onClose={() => setStarting(false)} />}
    </div>
  );
}

function PastLock({ l }: { l: ChastityLock }) {
  const { memberName } = useRel();
  const length = l.startedAt && l.endedAt ? fmtSpan(new Date(l.endedAt).getTime() - new Date(l.startedAt).getTime()) : null;
  return (
    <ListRow
      title={`${memberName(l.wearerId)}${length ? `, ${length}` : l.status === "declined" ? ", declined" : ", not started"}`}
      sub={
        (l.startedAt ? `${fmtLockTime(l.startedAt)} to ${l.endedAt ? fmtLockTime(l.endedAt) : "?"}` : fmtDateTime(l.createdAt)) +
        (l.endReason === "released" ? " · released early" : l.endReason === "time" ? " · time's up" : "")
      }
    />
  );
}

/** One lock, from the side of whoever is looking. */
export function Lock({ l, events, showWho }: { l: ChastityLock; events: ChastityEvent[]; showWho: boolean }) {
  const { rel, me, memberName } = useRel();
  const readOnly = useReadOnly();
  const now = useNow();
  const snack = useSnackbar();
  const end = useEndLock(rel.id);
  const [ask, askEl] = useAsk();
  const [sheet, setSheet] = useState<Sheet>(null);
  const wearer = l.wearerId === me.user.id;
  const keyholder = l.keyholderId === me.user.id;
  const wearerName = memberName(l.wearerId);
  const kh = memberName(l.keyholderId);
  const asks = events.filter((e) => e.lockId === l.id && e.status === "pending" && (e.kind === "break" || e.kind === "release_ask"));
  const asked = (kind: string) => asks.some((e) => e.kind === kind);
  const history = events.filter((e) => e.lockId === l.id);

  if (l.status === "pending") {
    const length = l.minutes ? `For ${fmtMinutes(l.minutes)}` : l.timeHidden ? "For a time" : "Until released";
    if (wearer && !readOnly) {
      return (
        <>
          <Group>
            <Tile className="px-5 py-5">
              <p className="font-serif text-panel-title text-on-surface">{kh} asked you to lock</p>
              <p className="mt-1 text-row-sub text-outline">
                {length}
                {l.keyMode === "keybox" ? ", keybox" : `, ${kh} keeps the key`}.{l.timeHidden ? " The time left will be hidden from you." : ""}
              </p>
            </Tile>
          </Group>
          <LockUp l={l} />
        </>
      );
    }
    return (
      <Group>
        <Rows>
          <ListRow
            lead={<Icon name="schedule" size={22} className="text-warn" />}
            title={keyholder ? `Waiting for ${wearerName} to lock up` : `${wearerName} has been asked to lock up`}
            sub={`${length}${l.keyMode === "keybox" ? " · keybox" : ""}`}
            trailing={
              keyholder && !readOnly ? (
                <GhostButton busy={end.isPending} onClick={() => end.mutate(l.id, { onError: (e) => snack(errorMessage(e)) })}>
                  Take back
                </GhostButton>
              ) : undefined
            }
          />
        </Rows>
      </Group>
    );
  }

  const t = clockLines(l, now, me.user.id, wearerName);
  const keyboxSealed = wearer && l.hasKeybox && !l.canSeeKeybox;
  return (
    <>
      <Group title={showWho ? wearerName : undefined}>
        <Tile className="px-5 py-6 text-center">
          <span className="block font-serif text-stat text-on-surface tabular-nums">{t.big}</span>
          <span className="mt-2 block text-row-sub text-outline">{t.small}</span>
        </Tile>
      </Group>

      {wearer && l.status === "active" && !readOnly && (
        <div className="mx-4 mb-6 flex flex-wrap gap-2 md:mx-6">
          <GhostButton disabled={asked("break")} onClick={() => setSheet("ask-break")}>
            {asked("break") ? "Break asked" : "Ask for a break"}
          </GhostButton>
          <GhostButton disabled={asked("release_ask")} onClick={() => setSheet("ask-release")}>
            {asked("release_ask") ? "Release asked" : "Ask to be released"}
          </GhostButton>
          {asks.length > 0 && <p className="basis-full px-1 text-row-sub text-outline">Waiting for {kh} to answer.</p>}
        </div>
      )}
      {wearer && l.status === "break" && !readOnly && <LockUp l={l} relock />}
      {keyboxSealed && (
        <Group>
          <Rows>
            <ListRow lead={<Icon name="lock" size={22} className="text-outline" />} title="The keybox code is sealed" sub={`Only ${kh} can see it until the lock ends.`} />
          </Rows>
        </Group>
      )}
      {wearer && l.canSeeKeybox && (
        <Group>
          <Rows>
            <ListRow title="Show the keybox code" chevron onClick={() => setSheet("keybox")} />
          </Rows>
        </Group>
      )}

      {keyholder && !readOnly && asks.map((e) => <AskToAnswer key={e.id} e={e} l={l} />)}
      {keyholder && !readOnly && (
        <>
          <Group title="Keyholder">
            <Rows>
              {l.endsAt && <ListRow title="Add or take off time" chevron onClick={() => setSheet("time")} />}
              {l.status === "active" && <ListRow title="Ask for a photo check" chevron onClick={() => setSheet("photo")} />}
              {l.canSeeKeybox && <ListRow title="Show the keybox code" chevron onClick={() => setSheet("keybox")} />}
            </Rows>
          </Group>
          <div className="mx-4 mb-6 md:mx-6">
            <TextAction
              tone="danger"
              onClick={() =>
                ask(
                  {
                    title: `Release ${wearerName}?`,
                    body: `The lock ends now${l.keyMode === "keybox" ? ` and ${wearerName} can see the keybox code` : ""}.`,
                    action: "Release",
                    danger: true,
                  },
                  () => end.mutate(l.id, { onSuccess: () => snack("Released"), onError: (e) => snack(errorMessage(e)) }),
                )
              }
            >
              Release now
            </TextAction>
          </div>
        </>
      )}

      {history.length > 0 && (
        <Group title="History">
          <Rows>
            {history.map((e) => {
              const x = eventText(e, wearerName);
              return <ListRow key={e.id} title={x.title} sub={[x.note, dayTime(e.createdAt)].filter(Boolean).join(" · ")} />;
            })}
          </Rows>
        </Group>
      )}
      {sheet === "time" && <TimePanel l={l} onClose={() => setSheet(null)} />}
      {sheet === "photo" && <PhotoPanel l={l} onClose={() => setSheet(null)} />}
      {sheet === "keybox" && <KeyboxPanel l={l} onClose={() => setSheet(null)} />}
      {sheet === "ask-release" && <AskPanel l={l} kind="release" onClose={() => setSheet(null)} />}
      {sheet === "ask-break" && <AskPanel l={l} kind="break" onClose={() => setSheet(null)} />}
      {askEl}
    </>
  );
}

/** A person's initial, coloured as their plans are. */
function Initial({ userId }: { userId: string }) {
  const { rel } = useRel();
  const m = rel.members.find((x) => x.userId === userId);
  return (
    <span
      className={
        "flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-container-high text-meta font-semibold " +
        (m?.role === "submissive" ? "text-plan-2" : "text-plan-1")
      }
    >
      {(m?.displayName ?? "?").charAt(0)}
    </span>
  );
}

/** A pending ask, for the keyholder to answer (board 094). */
function AskToAnswer({ e, l }: { e: ChastityEvent; l: ChastityLock }) {
  const { rel, memberName } = useRel();
  const decide = useDecideChastityAsk(rel.id);
  const snack = useSnackbar();
  const [changing, setChanging] = useState(false);
  const [minutes, setMinutes] = useState(String(e.minutes ?? 20));
  const answer = (approve: boolean, m?: number) => decide.mutate({ askId: e.id, approve, minutes: m }, { onSuccess: () => setChanging(false), onError: (err) => snack(errorMessage(err)) });
  return (
    <Group>
      <Tile className="flex flex-col gap-3 px-4 py-4">
        <div className="flex items-center gap-2">
          <Initial userId={l.wearerId} />
          <span className="text-row-sub text-outline">{memberName(l.wearerId)}</span>
        </div>
        <p className="text-row text-on-surface">{e.kind === "break" ? `Asks for a ${e.minutes}-minute break.` : "Asks to be released."}</p>
        {e.note && <p className="text-row text-on-surface-variant italic">“{e.note}”</p>}
        {changing && (
          <Chips
            label="Break length"
            value={minutes}
            onChange={setMinutes}
            options={[10, 15, 20, 30, 45].map((m) => ({ value: String(m), label: `${m} min` }))}
          />
        )}
        <div className="flex flex-wrap gap-2">
          <RowButton busy={decide.isPending} onClick={() => answer(true, e.kind === "break" ? (changing ? Number(minutes) : e.minutes!) : undefined)}>
            {e.kind === "break" ? (changing ? `Allow ${minutes} min` : "Allow") : "Release"}
          </RowButton>
          {e.kind === "break" && !changing && <GhostButton onClick={() => setChanging(true)}>Change</GhostButton>}
          <GhostButton onClick={() => answer(false)}>Not now</GhostButton>
        </div>
      </Tile>
    </Group>
  );
}

/** Takes a photo of the keybox code; it's shown blurred, since the wearer mustn't read it. */
function KeyboxPhoto({ photo, onPhoto }: { photo: Blob | null; onPhoto(b: Blob | null): void }) {
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!photo) return setUrl(null);
    const u = URL.createObjectURL(photo);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          try {
            onPhoto(await shrinkPhoto(f));
          } finally {
            setBusy(false);
          }
        }}
      />
      <ListRow
        lead={url ? <img src={url} alt="" className="size-10 rounded-sm object-cover blur-md" /> : <Icon name="photo_camera" size={22} className="text-outline" />}
        title={url ? "Sealed" : "2. Photograph the code"}
        sub={url ? "It stays hidden from you." : "It's sealed straight away."}
        trailing={<GhostButton busy={busy} onClick={() => input.current?.click()}>{url ? "Retake" : "Take it"}</GhostButton>}
      />
    </>
  );
}

/** The wearer locking up, or relocking after a break: the keybox steps, then "I'm locked". */
function LockUp({ l, relock }: { l: ChastityLock; relock?: boolean }) {
  const { rel, memberName } = useRel();
  const lockUp = useLockUp(rel.id);
  const decline = useEndLock(rel.id);
  const snack = useSnackbar();
  const [photo, setPhoto] = useState<Blob | null>(null);
  const keybox = l.keyMode === "keybox";
  const kh = memberName(l.keyholderId);
  return (
    <Group title={relock ? "Relock" : undefined}>
      {keybox && (
        <Rows className="mb-4">
          <ListRow lead={<Icon name="password" size={22} className="text-outline" />} title="1. Scramble the code without looking" />
          <KeyboxPhoto photo={photo} onPhoto={setPhoto} />
        </Rows>
      )}
      {keybox && <p className="-mt-2 mb-4 px-1 text-row-sub text-outline">Only {kh} can see the photo, until the lock ends or you call red.</p>}
      <PrimaryButton
        disabled={keybox && !photo}
        busy={lockUp.isPending}
        onClick={() => lockUp.mutate({ lockId: l.id, photo: photo ?? undefined }, { onSuccess: () => snack(relock ? "Relocked" : "You're locked"), onError: (e) => snack(errorMessage(e)) })}
      >
        {relock ? "I've relocked" : "I'm locked"}
      </PrimaryButton>
      {!relock && (
        <div className="mt-3 text-center">
          <TextAction onClick={() => decline.mutate(l.id, { onError: (e) => snack(errorMessage(e)) })}>Not now</TextAction>
        </div>
      )}
    </Group>
  );
}

function KeyboxPanel({ l, onClose }: { l: ChastityLock; onClose(): void }) {
  const url = useKeyboxUrl(l.id, true);
  return (
    <Panel open onClose={onClose} title="Keybox code">
      <div className="flex min-h-40 items-center justify-center">
        {url.isLoading ? <Spinner /> : url.data ? <img src={url.data} alt="Keybox code" className="max-h-[60dvh] w-full rounded-lg object-contain" /> : "The photo couldn't load."}
      </div>
    </Panel>
  );
}

function AskPanel({ l, kind, onClose }: { l: ChastityLock; kind: "release" | "break"; onClose(): void }) {
  const { rel, memberName } = useRel();
  const ask = useChastityAsk(rel.id);
  const snack = useSnackbar();
  const [minutes, setMinutes] = useState("20");
  const [note, setNote] = useState("");
  const dirty = useDirty([minutes, note]);
  const name = memberName(l.keyholderId);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={kind === "release" ? "Ask to be released" : "Ask for a break"}
      footer={
        <PrimaryButton
          busy={ask.isPending}
          onClick={() =>
            ask.mutate(
              { lockId: l.id, kind, minutes: kind === "break" ? Number(minutes) : undefined, note: note.trim() || undefined },
              { onSuccess: () => (onClose(), snack(`Asked ${name}`)), onError: (e) => snack(errorMessage(e)) },
            )
          }
        >
          Ask {name}
        </PrimaryButton>
      }
    >
      {kind === "break" && (
        <Field label="How long" hint={`The lock's clock keeps running. When the break is over, you relock${l.keyMode === "keybox" ? " and seal a new code" : ""}.`}>
          <Chips label="How long" value={minutes} onChange={setMinutes} options={ASK_BREAK.map((m) => ({ value: String(m), label: `${m} minutes` }))} />
        </Field>
      )}
      <Field label="Why">
        <TextInput value={note} maxLength={500} placeholder="Optional" onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Panel>
  );
}

function TimePanel({ l, onClose }: { l: ChastityLock; onClose(): void }) {
  const { rel } = useRel();
  const change = useLockTime(rel.id);
  const snack = useSnackbar();
  const [sign, setSign] = useState<"add" | "off">("add");
  const [minutes, setMinutes] = useState("1440");
  const [note, setNote] = useState("");
  const dirty = useDirty([sign, minutes, note]);
  const m = Number(minutes);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title="Add or take off time"
      footer={
        <PrimaryButton
          busy={change.isPending}
          onClick={() =>
            change.mutate(
              { lockId: l.id, minutes: (sign === "add" ? 1 : -1) * m, note: note.trim() || undefined },
              { onSuccess: () => (onClose(), snack(sign === "add" ? `Added ${fmtMinutes(m)}` : `Took off ${fmtMinutes(m)}`)), onError: (e) => snack(errorMessage(e)) },
            )
          }
        >
          {sign === "add" ? "Add" : "Take off"} {fmtMinutes(m)}
        </PrimaryButton>
      }
    >
      <Chips<"add" | "off">
        label="Add or take off"
        value={sign}
        onChange={setSign}
        options={[
          { value: "add", label: "Add" },
          { value: "off", label: "Take off" },
        ]}
      />
      <Field label="How much">
        <Chips label="How much" value={minutes} onChange={setMinutes} options={TIME_CHOICES.map((x) => ({ value: String(x), label: fmtMinutes(x) }))} />
      </Field>
      <Field label="Why">
        <TextInput value={note} maxLength={500} placeholder="Optional" onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Panel>
  );
}

function PhotoPanel({ l, onClose }: { l: ChastityLock; onClose(): void }) {
  const { rel, memberName } = useRel();
  const ask = usePhotoAsk(rel.id);
  const snack = useSnackbar();
  const [minutes, setMinutes] = useState("60");
  const name = memberName(l.wearerId);
  return (
    <Panel
      open
      onClose={onClose}
      title="Ask for a photo check"
      footer={
        <PrimaryButton
          busy={ask.isPending}
          onClick={() =>
            ask.mutate(
              { lockId: l.id, dueAt: new Date(Date.now() + Number(minutes) * MIN).toISOString(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
              { onSuccess: () => (onClose(), snack(`Asked ${name}`)), onError: (e) => snack(errorMessage(e)) },
            )
          }
        >
          Ask {name}
        </PrimaryButton>
      }
    >
      <Field label="Within" hint={`${name} gets a task with photo proof, and you approve it. Missing it counts like any missed task.`}>
        <Chips label="Within" value={minutes} onChange={setMinutes} options={PHOTO_DUE.map((x) => ({ value: String(x), label: fmtMinutes(x) }))} />
      </Field>
    </Panel>
  );
}

const LENGTHS = [1440, 3 * 1440, 7 * 1440, 14 * 1440];

/** Starting a lock (board 095). */
function StartPanel({ wearers, onClose }: { wearers: Member[]; onClose(): void }) {
  const { rel } = useRel();
  const start = useStartLock(rel.id);
  const snack = useSnackbar();
  const [wearerId, setWearerId] = useState(wearers[0]!.userId);
  const [length, setLength] = useState(String(7 * 1440));
  const [custom, setCustom] = useState(() => toLocalInput(new Date(Date.now() + 3 * DAY)));
  const [hide, setHide] = useState(false);
  const [keybox, setKeybox] = useState(false);
  const dirty = useDirty([wearerId, length, custom, hide, keybox]);
  const name = wearers.find((w) => w.userId === wearerId)!.displayName;
  const timed = length !== "open";
  const minutes = length === "open" ? null : length === "custom" ? Math.round((new Date(custom).getTime() - Date.now()) / MIN) : Number(length);
  const valid = minutes === null || (minutes >= 15 && minutes <= 90 * 1440);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title="Start a lock"
      footer={
        <PrimaryButton
          disabled={!valid}
          busy={start.isPending}
          onClick={() =>
            start.mutate(
              { wearerId, minutes, hideTime: timed && hide, keyMode: keybox ? "keybox" : "keyholder" },
              { onSuccess: () => (onClose(), snack(`Asked ${name} to lock`)), onError: (e) => snack(errorMessage(e)) },
            )
          }
        >
          Ask {name} to lock
        </PrimaryButton>
      }
    >
      {wearers.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {wearers.map((w) => (
            <ToggleChip key={w.userId} on={w.userId === wearerId} onClick={() => setWearerId(w.userId)}>
              {w.displayName}
            </ToggleChip>
          ))}
        </div>
      )}
      <div role="radiogroup" aria-label="For how long" className="flex flex-wrap gap-2">
        {[...LENGTHS.map((m) => ({ value: String(m), label: m === 7 * 1440 ? "1 week" : m === 14 * 1440 ? "2 weeks" : fmtMinutes(m) })), { value: "custom", label: "Set a time" }, { value: "open", label: "Until I say" }].map((o) => (
          <ToggleChip key={o.value} on={length === o.value} onClick={() => setLength(o.value)}>
            {o.label}
          </ToggleChip>
        ))}
      </div>
      {length === "custom" && (
        <Field label="Unlocks" hint={valid ? undefined : "Pick a time from 15 minutes to 90 days away"}>
          <TextInput type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)} />
        </Field>
      )}
      <SwitchRows>
        {timed && <SwitchRow label="Hide the time" checked={hide} onChange={setHide} />}
        <SwitchRow label="Keybox photo, sealed" checked={keybox} onChange={setKeybox} />
      </SwitchRows>
      <p className="px-1 text-row-sub text-outline">
        {keybox ? `${name} scrambles the keybox and photographs the code. You only see it when you choose to.` : "You keep the key."} {name} taps “I'm locked” to start the clock.
      </p>
    </Panel>
  );
}
