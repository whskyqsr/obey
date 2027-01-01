import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useChastity, useDecideChastityAsk, useEndLock, useLockUp } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { ChastityEvent, ChastityLock } from "../api/types";
import { useReadOnly, useRel } from "../lib/relationship";
import { shrinkPhoto } from "./Proof";
import { Button, Chip, cx, useSnackbar } from "./ui";
import { ListRow, Rows } from "./kit";
import { Lock } from "../screens/ChastityScreen";

export const MIN = 60_000;
const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

/** "2 days 4 hours", "3 hours 10 minutes", "12 minutes": the two largest units. */
export function fmtSpan(ms: number) {
  const m = Math.max(0, Math.round(ms / MIN));
  const parts: [number, string][] = [
    [Math.floor(m / 1440), "day"],
    [Math.floor((m % 1440) / 60), "hour"],
    [m % 60, "minute"],
  ];
  const first = parts.findIndex(([n]) => n > 0);
  if (first < 0) return "less than a minute";
  return parts
    .slice(first, first + 2)
    .filter(([n]) => n > 0)
    .map(([n, u]) => `${n} ${u}${n === 1 ? "" : "s"}`)
    .join(" ");
}

/** "1 day", "6 hours", "45 minutes", for an amount of minutes. */
export const fmtMinutes = (minutes: number) => fmtSpan(Math.abs(minutes) * MIN);

/** Lock-time choices for a consequence or reward; "" means it doesn't touch the lock. */
export const LOCK_TIME_OPTIONS = [
  { value: "", label: "None" },
  ...[60, 180, 360, 720, 1440, 2880, 4320, 10080].map((m) => ({ value: String(m), label: fmtMinutes(m) })),
];

/** "Sat, Oct 25 at 8:00 PM" */
export function fmtLockTime(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} at ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** Re-renders every half minute, for the countdowns. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

/** "3d 4h", "5h 20m", "12m": the big serif clock. */
export function fmtClock(ms: number) {
  const m = Math.max(0, Math.round(ms / MIN));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m % 60}m`;
  return `${m % 60}m`;
}

/** "Thu 1:00 AM" */
export const fmtWhen = (iso: string) => `${new Date(iso).toLocaleDateString(undefined, { weekday: "short" })} ${clock(iso)}`;

/** The big clock and the line under it: time left, or time locked so far when there's no end the viewer can see. */
function lockLines(l: ChastityLock, now: number, wearerName: string) {
  const started = l.startedAt ? new Date(l.startedAt).getTime() : now;
  if (l.status === "break" && l.breakEndsAt) {
    const left = new Date(l.breakEndsAt).getTime() - now;
    return left > 0
      ? { big: fmtClock(left), small: `hygiene break · relock by ${clock(l.breakEndsAt)}` }
      : { big: "Relock", small: `the break ended at ${clock(l.breakEndsAt)}` };
  }
  if (l.endsAt) {
    return { big: fmtClock(new Date(l.endsAt).getTime() - now), small: `until ${fmtWhen(l.endsAt)}${l.hideTime ? ` · hidden from ${wearerName}` : ""}` };
  }
  return { big: fmtClock(now - started), small: l.timeHidden ? "locked so far · the time left is hidden" : "locked so far · until released" };
}

/** Takes or shows a photo of the keybox code; the code itself never goes through the app as text. */
function KeyboxPicker({ photo, onPhoto }: { photo: Blob | null; onPhoto(b: Blob | null): void }) {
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
    <div className="flex flex-col gap-2">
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
      {url ? (
        <div className="flex items-center gap-3">
          <img src={url} alt="" className="size-16 rounded-sm object-cover blur-md" />
          <div className="flex-1 text-body-medium text-on-surface-variant">Sealed. It stays hidden from you.</div>
          <Button variant="outlined" onClick={() => input.current?.click()}>
            Retake
          </Button>
        </div>
      ) : (
        <Button icon="photo_camera" busy={busy} onClick={() => input.current?.click()} className="self-start">
          Take the photo
        </Button>
      )}
    </div>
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
    <div className="flex flex-col gap-3">
      {keybox && (
        <>
          <div className="rounded-md border border-outline-variant bg-surface-container-lowest p-5">
            <div className="eyebrow">Step 1</div>
            <p className="mt-2 text-body-large text-on-surface">Scramble the keybox code without looking.</p>
          </div>
          <div className="rounded-md border border-outline-variant bg-surface-container-lowest p-5">
            <div className="eyebrow">Step 2</div>
            <p className="mt-2 text-body-large text-on-surface">
              Photograph the code. It's sealed straight away: only {kh} can see it, until the lock ends or you call red.
            </p>
            <div className="mt-4">
              <KeyboxPicker photo={photo} onPhoto={setPhoto} />
            </div>
          </div>
        </>
      )}
      <Button
        className="mt-3 h-12 w-full"
        disabled={keybox && !photo}
        busy={lockUp.isPending}
        onClick={() =>
          lockUp.mutate(
            { lockId: l.id, photo: photo ?? undefined },
            { onSuccess: () => snack(relock ? "Relocked" : "You're locked"), onError: (e) => snack(errorMessage(e)) },
          )
        }
      >
        {relock ? "I've relocked" : "I'm locked"}
      </Button>
      {!relock && (
        <Button
          variant="plain"
          className="h-12 w-full"
          busy={decline.isPending}
          onClick={() => decline.mutate(l.id, { onError: (e) => snack(errorMessage(e)) })}
        >
          Not now
        </Button>
      )}
    </div>
  );
}

export const ASK_BREAK = [10, 20, 30];

export const TIME_CHOICES = [60, 360, 1440, 3 * 1440];

export const PHOTO_DUE = [30, 60, 180];

/** A pending ask, for the keyholder to answer. */
function AskToAnswer({ e, l }: { e: ChastityEvent; l: ChastityLock }) {
  const { rel, memberName } = useRel();
  const decide = useDecideChastityAsk(rel.id);
  const snack = useSnackbar();
  const [changing, setChanging] = useState(false);
  const [minutes, setMinutes] = useState(e.minutes ?? 20);
  const name = memberName(l.wearerId);
  const answer = (approve: boolean, m?: number) =>
    decide.mutate({ askId: e.id, approve, minutes: m }, { onSuccess: () => setChanging(false), onError: (err) => snack(errorMessage(err)) });
  return (
    <div className="flex flex-col gap-3 rounded-md border border-outline-variant bg-surface-container-lowest p-5 text-on-surface">
      <p className="text-body-large">
        {e.kind === "break" ? (
          <>
            {name} asks for a <b className="font-semibold">hygiene break</b>, {e.minutes} minutes.
          </>
        ) : (
          <>
            {name} asks to be <b className="font-semibold">released</b>.
          </>
        )}
      </p>
      {e.note && <p className="text-body-medium text-on-surface-variant italic">“{e.note}”</p>}
      {changing && (
        <div className="flex flex-wrap gap-2">
          {[10, 15, 20, 30, 45].map((m) => (
            <Chip key={m} selected={minutes === m} onClick={() => setMinutes(m)}>
              {m} min
            </Chip>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {e.kind === "break" ? (
          <>
            <Button busy={decide.isPending} onClick={() => answer(true, changing ? minutes : e.minutes!)}>
              {changing ? `Allow ${minutes} min` : "Allow"}
            </Button>
            {!changing && (
              <Button variant="outlined" onClick={() => setChanging(true)}>
                Change
              </Button>
            )}
          </>
        ) : (
          <Button busy={decide.isPending} onClick={() => answer(true)}>
            Release
          </Button>
        )}
        <Button variant="outlined" onClick={() => answer(false)}>
          Not now
        </Button>
      </div>
    </div>
  );
}

/** On Today: a line per lock that opens the Chastity page, with any ask to answer, an ask to lock up, or a relock. */
export function ChastityToday() {
  const { rel, me, features, memberName } = useRel();
  const readOnly = useReadOnly();
  const view = useChastity(rel.id, features.chastity);
  const now = useNow();
  const navigate = useNavigate();
  if (!features.chastity || !view.data) return null;
  const mine = view.data.open.filter((l) => l.wearerId === me.user.id || l.keyholderId === me.user.id);
  if (!mine.length) return null;
  return (
    <div className={cx("flex flex-col px-4 md:px-6", "gap-3 pb-4")}>
      {mine.map((l) => {
        const wearer = l.wearerId === me.user.id;
        if (l.status === "pending")
          // Round 3 draws an ask to lock up as on the Chastity page; its groups bring their own margin.
          return <div key={l.id} className="-mx-4 md:-mx-6">
              <Lock l={l} events={view.data.events} showWho={false} />
            </div>;
        const t = lockLines(l, now, memberName(l.wearerId));
        const asks = view.data.events.filter((e) => e.lockId === l.id && e.status === "pending" && (e.kind === "break" || e.kind === "release_ask"));
        return (
          <div key={l.id} className="flex flex-col gap-3">
            {/* Round 3: a kit row in a card, with the time as its value. */}
            <Rows>
              <ListRow
                title={wearer ? (l.status === "break" ? "You're on a hygiene break" : "You're locked") : `${memberName(l.wearerId)} is ${l.status === "break" ? "on a hygiene break" : "locked"}`}
                sub={t.small}
                trailing={<span className="font-serif text-panel-title text-on-surface">{t.big}</span>}
                onClick={() => void navigate({ to: "/chastity" })}
              />
            </Rows>
            {!wearer && !readOnly && asks.map((e) => <AskToAnswer key={e.id} e={e} l={l} />)}
            {wearer && l.status === "break" && !readOnly && <LockUp l={l} relock />}
          </div>
        );
      })}
    </div>
  );
}

export function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** One line of a lock's history: what happened, and any reason given. */
export function eventText(e: ChastityEvent, wearerName: string): { title: string; note?: string } {
  switch (e.kind) {
    case "started":
      return { title: e.minutes ? `Locked for ${fmtMinutes(e.minutes)}` : "Locked" };
    case "time":
      if (e.minutes === null) return { title: "Time changed", note: e.note ?? undefined };
      return { title: `${e.minutes > 0 ? "+" : "−"}${fmtMinutes(e.minutes)}`, note: e.note ?? undefined };
    case "release_ask":
      return {
        title: `${wearerName} asked to be released${e.status === "declined" ? ": not yet" : e.status === "approved" ? ": released" : ""}`,
        note: e.note ?? undefined,
      };
    case "break":
      return {
        title: `Hygiene break, ${e.minutes} min${e.status === "pending" ? " (asked)" : e.status === "declined" ? ": declined" : e.status === "overdue" ? ": not relocked in time" : ""}`,
        note: e.note ?? undefined,
      };
    case "photo_ask":
      return { title: "Photo asked for" };
    case "relocked":
      return { title: e.note ? `Relocked, ${e.note.toLowerCase()}` : "Relocked" };
    case "ended":
      return { title: e.note ?? "Released" };
  }
}
