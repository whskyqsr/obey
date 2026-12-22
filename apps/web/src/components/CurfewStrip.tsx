import { useState, type ReactNode } from "react";
import {
  useAddComment,
  useAskCurfew,
  useChangePlanEnd,
  useConfirmMiss,
  useCurfew,
  useDecideCurfew,
  useDismissClashes,
  useEditOccurrence,
  useExcuseCurfew,
  useHomeForCurfew,
  useLibrary,
  useTellHome,
} from "../api/hooks";
import { ReplyDialog } from "./Comments";
import { errorMessage } from "../api/client";
import type { CurfewClash, CurfewNight, CurfewRequest } from "../api/types";
import { fmtDate, fmtTime, localDateOf } from "../lib/dates";
import { plusLabel, plusMinutes, timeAfter, toHHMM } from "../lib/curfewTimes";
import { useRel } from "../lib/relationship";
import { useNoteAfter } from "./DecisionNote";
import {
  Button,
  Chip,
  Dialog,
  Icon,
  IconButton,
  TextArea,
  TextField,
  cx,
  useSnackbar,
} from "./ui";

type Tone = "neutral" | "soon" | "home" | "broken";

/** Letters: a rule down the side carries the tone; the icon sits on paper. */
const TONE: Record<Tone, { box: string; badge: string }> = {
  neutral: { box: "border-outline-variant", badge: "text-on-surface-variant" },
  soon: { box: "border-primary", badge: "text-primary" },
  home: { box: "border-on-surface", badge: "text-on-surface" },
  broken: { box: "border-error", badge: "text-error" },
};

function Strip({
  tone,
  icon,
  title,
  body,
  actions,
}: {
  tone: Tone;
  icon: string;
  title: string;
  body: string;
  actions?: ReactNode;
}) {
  const t = TONE[tone];
  return (
    <div
      className={cx(
        "flex items-center gap-4 border-l-2 py-1 pl-4 text-on-surface",
        t.box,
      )}
    >
      <Icon name={icon} className={cx("shrink-0", t.badge)} />
      <div className="min-w-0 flex-1">
        <div className="text-body-large">{title}</div>
        <div className="text-body-medium text-on-surface-variant">{body}</div>
      </div>
      {actions}
    </div>
  );
}

/** Who a sub asks: the Dominant's name, or "your Dominant" when there's more than one. */
export function useAskWho() {
  const { rel, me } = useRel();
  const doms = rel.members.filter(
    (m) => m.userId !== me.user.id && m.role !== "submissive",
  );
  return doms.length === 1 ? doms[0]!.displayName : "your Dominant";
}

/** Today's curfew strip, from an hour before curfew until it ends, and asks for more time (for a Dominant). Plans that run into one are in Today's list. */
export function CurfewStrip() {
  const { rel, features, isDom } = useRel();
  const curfew = useCurfew(rel.id, features.location);
  if (!features.location || !curfew.data) return null;
  const { night, requests } = curfew.data;
  const asks = isDom ? requests : [];
  if (!night && !asks.length) return null;
  return (
    <div className="flex flex-col gap-3 px-4 pb-4 md:px-6">
      {night && (
        <Night
          night={night}
          request={requests.find((r) => r.occurrenceId === night.occurrenceId)}
        />
      )}
      {asks.map((r) => (
        <Ask key={r.id} request={r} />
      ))}
    </div>
  );
}

function Night({
  night,
  request,
}: {
  night: CurfewNight;
  request?: CurfewRequest;
}) {
  const { rel, me, isDom, memberName, features } = useRel();
  const snack = useSnackbar();
  const home = useHomeForCurfew(rel.id);
  const excuse = useExcuseCurfew(rel.id);
  const confirm = useConfirmMiss(rel.id);
  const curfew = useCurfew(rel.id);
  const consequences = useLibrary(
    rel.id,
    "consequences",
    isDom && features.consequences,
  );
  const askWho = useAskWho();
  const [asking, setAsking] = useState(false);
  const [telling, setTelling] = useState(false);
  const [replying, setReplying] = useState(false);
  const [wasHome, setWasHome] = useState(false);
  const mine = night.assigneeId === me.user.id;
  const who = memberName(night.assigneeId);
  const due = fmtTime(night.dueAt);
  const until = fmtTime(night.endsAt);
  const started = Date.now() >= Date.parse(night.dueAt);
  const fail = (e: unknown) => snack(errorMessage(e));
  // Before curfew and not yet home, a sub can ask for more time once.
  const canAsk =
    mine &&
    !started &&
    !night.arrivedAt &&
    night.status === "pending" &&
    !request;
  const sheet = asking && (
    <MoreTimeSheet night={night} onClose={() => setAsking(false)} />
  );
  const waiting =
    request && !started
      ? ` · asked ${mine ? askWho : "you"} for ${fmtTime(request.untilAt)}`
      : "";
  // A Dominant's note about tonight (with a decision, say), for the sub.
  const note = mine && night.note ? ` · ${askWho}: “${night.note}”` : "";
  const noteAfter = useNoteAfter();
  const target = (about: string) => ({
    relId: rel.id,
    occurrenceId: night.occurrenceId,
    to: who,
    about,
  });

  if (night.status === "missed") {
    const why = night.leftAt
      ? `Left home at ${fmtTime(night.leftAt)}`
      : `Not home by ${due}`;
    const s = curfew.data?.settings;
    const cost = [
      features.points && s?.missPenalty ? `−${s.missPenalty} pts` : null,
      features.consequences && s?.consequenceId
        ? consequences.data?.find((c) => c.id === s.consequenceId)?.title
        : null,
    ].filter(Boolean);
    return (
      <>
        <Strip
          tone="broken"
          icon="wrong_location"
          title={mine ? "You broke curfew" : `${who} broke curfew`}
          body={[why, cost.join(", ")].filter(Boolean).join(" · ") + note}
          actions={
            isDom &&
            !mine && (
              <div className="flex shrink-0">
                <IconButton
                  icon="home"
                  label={`${who} was home`}
                  onClick={() => setWasHome(true)}
                />
                <IconButton
                  icon="event_available"
                  label="Excuse this night"
                  onClick={() =>
                    excuse.mutate(night.occurrenceId, {
                      onSuccess: () =>
                        noteAfter("Excused", target("excusing curfew")),
                      onError: fail,
                    })
                  }
                />
                <IconButton
                  icon="check"
                  label="Leave it missed"
                  onClick={() =>
                    confirm.mutate(night.occurrenceId, {
                      onSuccess: () =>
                        noteAfter(
                          "Left as missed",
                          target("leaving curfew missed"),
                        ),
                      onError: fail,
                    })
                  }
                />
              </div>
            )
          }
        />
        {wasHome && (
          <WasHomeDialog
            night={night}
            who={who}
            onClose={() => setWasHome(false)}
          />
        )}
      </>
    );
  }
  // Marked kept by hand (say, from the history) with no arrival on record: kept, not "isn't home yet".
  if (night.status === "completed" && !night.arrivedAt)
    return (
      <Strip
        tone="home"
        icon="home"
        title={mine ? "Home for curfew" : `${who} is home for curfew`}
        body={`${mine ? "Stay" : "In"} until ${until}${note}`}
      />
    );
  if (night.arrivedAt && night.reportHome) {
    const told = night.toldAt;
    if (mine)
      return (
        <>
          <Strip
            tone={told ? "home" : "soon"}
            icon="home"
            title={told ? "Home for curfew" : "You're home"}
            body={
              told
                ? `Told ${askWho} at ${fmtTime(told)} · stay in until ${until}`
                : `Let ${askWho} know you're in · stay until ${until}`
            }
            actions={
              !told && (
                <Button
                  variant="tonal"
                  icon="waving_hand"
                  onClick={() => setTelling(true)}
                >
                  Tell {askWho}
                </Button>
              )
            }
          />
          {telling && (
            <TellHomeSheet night={night} onClose={() => setTelling(false)} />
          )}
        </>
      );
    return (
      <>
        <Strip
          tone="home"
          icon="home"
          title={`${who} is home`}
          body={
            told
              ? night.toldNote
                ? `“${night.toldNote}”`
                : `Told you at ${fmtTime(told)} · in until ${until}`
              : `Since ${fmtTime(night.arrivedAt)} · hasn't told you yet`
          }
          actions={
            told && (
              <Button
                variant="tonal"
                icon="chat"
                onClick={() => setReplying(true)}
              >
                Reply
              </Button>
            )
          }
        />
        {replying && (
          <ReplyDialog
            o={{ id: night.occurrenceId, commentCount: night.toldNote ? 1 : 0 }}
            title={`${who} is home`}
            intro={`Told you at ${fmtTime(told!)}. Your reply goes in tonight's curfew comments.`}
            onClose={() => setReplying(false)}
          />
        )}
      </>
    );
  }
  if (night.arrivedAt)
    return (
      <Strip
        tone="home"
        icon="home"
        title={mine ? "Home for curfew" : `${who} is home for curfew`}
        body={`Since ${fmtTime(night.arrivedAt)} · ${mine ? "stay" : "in"} until ${until}${note}`}
      />
    );
  if (!mine)
    return (
      <Strip
        tone="neutral"
        icon="bedtime"
        title={started ? `Curfew started at ${due}` : `Curfew at ${due}`}
        body={`${who} isn't home yet · in until ${until}`}
      />
    );
  const more = canAsk && (
    <Button variant="tonal" icon="more_time" onClick={() => setAsking(true)}>
      More time
    </Button>
  );
  if (night.canTap && !started)
    return (
      <>
        <Strip
          tone="neutral"
          icon="bedtime"
          title={`Curfew at ${due}`}
          body={`Stay in until ${until}${waiting}${note}`}
          actions={
            <div className="flex shrink-0 items-center gap-1">
              {canAsk && (
                <IconButton
                  icon="more_time"
                  label="More time"
                  onClick={() => setAsking(true)}
                />
              )}
              <Button
                variant="tonal"
                icon="home"
                busy={home.isPending}
                onClick={() =>
                  night.reportHome
                    ? setTelling(true)
                    : home.mutate(
                        { occurrenceId: night.occurrenceId },
                        {
                          onSuccess: () => snack("You're home for curfew"),
                          onError: fail,
                        },
                      )
                }
              >
                I'm home
              </Button>
            </div>
          }
        />
        {sheet}
        {telling && (
          <TellHomeSheet night={night} onClose={() => setTelling(false)} />
        )}
      </>
    );
  return (
    <>
      <Strip
        tone="soon"
        icon="directions_walk"
        title={
          started
            ? `Curfew started at ${due}`
            : `Curfew in ${Math.max(1, Math.round((Date.parse(night.dueAt) - Date.now()) / 60_000))} min`
        }
        body={
          (waiting
            ? `Be home by ${due}${waiting}`
            : `Be home by ${due}, stay in until ${until}`) + note
        }
        actions={more}
      />
      {sheet}
    </>
  );
}

/** "Tell Sam I'm home": the sub reporting in, with an optional line that starts the night's comments. */
function TellHomeSheet({
  night,
  onClose,
}: {
  night: CurfewNight;
  onClose(): void;
}) {
  const { rel } = useRel();
  const snack = useSnackbar();
  const tell = useTellHome(rel.id);
  const tap = useHomeForCurfew(rel.id);
  const who = useAskWho();
  const [note, setNote] = useState("");
  // Without a phone that checks, the same tap says they're home and tells the Dominant.
  const send = night.arrivedAt ? tell : tap;
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Tell ${who} you're home`}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button
            busy={send.isPending}
            icon="send"
            onClick={() =>
              send.mutate(
                { occurrenceId: night.occurrenceId, note: note.trim() || null },
                {
                  onSuccess: () => {
                    onClose();
                    snack(`Told ${who}`);
                  },
                  onError: (e) => snack(errorMessage(e)),
                },
              )
            }
          >
            Tell {who}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField
          label="Add a line (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={280}
          autoFocus
        />
        <p className="text-body-small">
          {who} gets a notification that you're home. Your line goes with it
          when {who} has details turned on, and it starts tonight's comments.
        </p>
      </div>
    </Dialog>
  );
}

/** Ready-made times plus "Pick a time"; [value] is an ISO instant. */
function TimeChoices({
  options,
  value,
  onChange,
  after,
  before,
}: {
  options: { label: string; at: string }[];
  value: string | null;
  onChange(at: string): void;
  /** Picked times land on the first such time after this. */
  after: string;
  before?: string;
}) {
  const [picking, setPicking] = useState(false);
  const custom = value && !options.some((o) => o.at === value);
  const valid = (at: string) =>
    Date.parse(at) > Date.parse(after) &&
    (!before || Date.parse(at) < Date.parse(before));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {options
          .filter((o) => valid(o.at))
          .map((o) => (
            <Chip
              key={o.at}
              selected={value === o.at && !picking}
              onClick={() => {
                setPicking(false);
                onChange(o.at);
              }}
            >
              {o.label}
            </Chip>
          ))}
        <Chip
          icon="schedule"
          selected={picking || !!custom}
          onClick={() => setPicking(true)}
        >
          Pick a time
        </Chip>
      </div>
      {(picking || custom) && (
        <TextField
          label="Time"
          type="time"
          value={value ? toHHMM(value) : ""}
          onChange={(e) => {
            if (!e.target.value) return;
            const at = timeAfter(after, e.target.value);
            if (valid(at)) onChange(at);
          }}
        />
      )}
    </div>
  );
}

function Summary({
  icon,
  title,
  body,
}: {
  icon: string;
  title: string;
  body: string;
}) {
  return (
    <div className="border border-outline-variant flex items-center gap-3 rounded-lg px-4 py-3">
      <Icon name={icon} filled className="text-primary" />
      <div>
        <div className="text-title-medium text-on-surface">{title}</div>
        <div className="text-body-medium">{body}</div>
      </div>
    </div>
  );
}

/** "More time tonight": a sub asks for a later home-by. */
function MoreTimeSheet({
  night,
  onClose,
}: {
  night: CurfewNight;
  onClose(): void;
}) {
  const { rel } = useRel();
  const snack = useSnackbar();
  const ask = useAskCurfew(rel.id);
  const who = useAskWho();
  const options = [30, 60, 120].map((m) => ({
    label: plusLabel(m),
    at: plusMinutes(night.dueAt, m),
  }));
  const [until, setUntil] = useState<string | null>(options[1]!.at);
  const [reason, setReason] = useState("");
  const due = fmtTime(night.dueAt);
  return (
    <Dialog
      open
      onClose={onClose}
      title="More time tonight"
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button
            busy={ask.isPending}
            disabled={!until}
            onClick={() =>
              until &&
              ask.mutate(
                {
                  occurrenceId: night.occurrenceId,
                  until,
                  reason: reason.trim() || null,
                },
                {
                  onSuccess: () => {
                    onClose();
                    snack(`Asked ${who}`);
                  },
                  onError: (e) => snack(errorMessage(e)),
                },
              )
            }
          >
            Ask {who}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField
          label={`Tell ${who} why (optional)`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={280}
        />
        <p>
          Curfew is {due}. Ask {who} to make it:
        </p>
        <TimeChoices
          options={options}
          value={until}
          onChange={setUntil}
          after={night.dueAt}
          before={night.endsAt}
        />
        {until && (
          <Summary
            icon="home"
            title={`Home by ${fmtTime(until)} tonight`}
            body={`Still in until ${fmtTime(night.endsAt)}`}
          />
        )}
        <p className="text-body-small">
          Only tonight. If {who} hasn't answered by {due}, curfew stays at {due}
          .
        </p>
      </div>
    </Dialog>
  );
}

/** "On Friday night", or "tonight" for the night under way or about to start. */
function nightLabel(dueAt: string) {
  const night = localDateOf(new Date(Date.parse(dueAt) - 12 * 3_600_000));
  const now = localDateOf(new Date(Date.now() - 6 * 3_600_000));
  return night === now
    ? "tonight"
    : `on ${fmtDate(night, { weekday: "long" })} night`;
}

/** A sub's ask, for a Dominant: approve, approve a different time, or decline. */
function Ask({ request }: { request: CurfewRequest }) {
  const { rel, memberName } = useRel();
  const snack = useSnackbar();
  const decide = useDecideCurfew(rel.id);
  const [changing, setChanging] = useState(false);
  const who = memberName(request.requestedBy);
  const noteAfter = useNoteAfter();
  const done = (msg: string, about: string) => ({
    onSuccess: () =>
      noteAfter(msg, {
        relId: rel.id,
        occurrenceId: request.occurrenceId,
        to: who,
        about,
      }),
    onError: (e: unknown) => snack(errorMessage(e)),
  });
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-primary bg-surface-container-lowest px-5 py-4 text-on-surface">
      <div className="text-title-medium">
        {who} asks to be home by {fmtTime(request.untilAt)}{" "}
        {nightLabel(request.fromDueAt)}
      </div>
      <div className="text-body-medium">
        Curfew {fmtTime(request.fromDueAt)}{" "}
        <Icon name="arrow_forward" size={16} className="align-[-3px]" />{" "}
        {fmtTime(request.untilAt)}
        {request.eventTitle && ` · for ${request.eventTitle}`}
      </div>
      {request.reason && (
        <div className="text-body-medium italic opacity-85">
          "{request.reason}"
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          icon="check"
          busy={decide.isPending}
          onClick={() =>
            decide.mutate(
              { id: request.id, approve: true },
              done("Curfew moved", "moving curfew"),
            )
          }
        >
          Approve
        </Button>
        <Button variant="outlined" onClick={() => setChanging(true)}>
          Change
        </Button>
        <Button
          variant="text"
          onClick={() =>
            decide.mutate(
              { id: request.id, approve: false },
              done("Declined", "saying no to more time"),
            )
          }
        >
          Decline
        </Button>
      </div>
      {changing && (
        <ChangeSheet request={request} onClose={() => setChanging(false)} />
      )}
    </div>
  );
}

/** Approving a different time than asked: half-hour steps up to it, or any time in between. */
function ChangeSheet({
  request,
  onClose,
}: {
  request: CurfewRequest;
  onClose(): void;
}) {
  const { rel, memberName } = useRel();
  const snack = useSnackbar();
  const decide = useDecideCurfew(rel.id);
  const addNote = useAddComment(rel.id);
  const [note, setNote] = useState("");
  const steps: { label: string; at: string }[] = [];
  for (
    let m = 30;
    Date.parse(plusMinutes(request.fromDueAt, m)) <
      Date.parse(request.untilAt) && steps.length < 3;
    m += 30
  ) {
    const at = plusMinutes(request.fromDueAt, m);
    steps.push({ label: fmtTime(at), at });
  }
  const options = [
    ...steps,
    { label: `${fmtTime(request.untilAt)} · asked`, at: request.untilAt },
  ];
  const [until, setUntil] = useState<string | null>(options[0]!.at);
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Home by, ${nightLabel(request.fromDueAt)}`}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button
            busy={decide.isPending}
            disabled={!until}
            onClick={() =>
              until &&
              decide.mutate(
                { id: request.id, approve: true, until },
                {
                  onSuccess: () => {
                    onClose();
                    snack("Curfew moved");
                    if (note.trim())
                      addNote.mutate(
                        {
                          occurrenceId: request.occurrenceId,
                          body: note.trim(),
                        },
                        { onError: (e) => snack(errorMessage(e)) },
                      );
                  },
                  onError: (e) => snack(errorMessage(e)),
                },
              )
            }
          >
            Approve {until ? fmtTime(until) : ""}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TimeChoices
          options={options}
          value={until}
          onChange={setUntil}
          after={request.fromDueAt}
        />
        {until && (
          <Summary
            icon="home"
            title={`Home by ${fmtTime(until)}`}
            body={`${memberName(request.requestedBy)} asked for ${fmtTime(request.untilAt)}`}
          />
        )}
        <TextArea
          label={`Note to ${memberName(request.requestedBy)} (optional)`}
          value={note}
          maxLength={1000}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
    </Dialog>
  );
}

/** A plan running past curfew, for a Dominant: excuse that night, move the plan's end, or leave curfew as it is. */
export function Clash({ clash }: { clash: CurfewClash }) {
  const { rel, partners } = useRel();
  const noteAfter = useNoteAfter();
  const snack = useSnackbar();
  const excuse = useExcuseCurfew(rel.id);
  const dismiss = useDismissClashes(rel.id);
  const [moving, setMoving] = useState(false);
  const fail = (e: unknown) => snack(errorMessage(e));
  const when = `${fmtDate(localDateOf(new Date(clash.eventStartsAt)))}, ${fmtTime(clash.eventStartsAt)} – ${fmtTime(clash.eventEndsAt)}`;
  return (
    <div className="flex gap-4 border-l-2 border-error py-1 pl-4 text-on-surface">
      <Icon name="event_busy" className="mt-0.5 text-on-surface-variant" />
      <div className="min-w-0 flex-1">
        <div className="text-title-medium">{clash.eventTitle}</div>
        <div className="text-body-medium text-on-surface-variant">
          {when} · runs past curfew ({fmtTime(clash.dueAt)})
        </div>
        <div className="mt-3 flex flex-wrap gap-x-1 gap-y-2">
          <Button
            busy={excuse.isPending}
            onClick={() =>
              excuse.mutate(clash.occurrenceId, {
                onSuccess: () =>
                  noteAfter("Curfew excused that night", {
                    relId: rel.id,
                    occurrenceId: clash.occurrenceId,
                    to:
                      partners.map((p) => p.displayName).join(" and ") ||
                      "them",
                    about: "excusing curfew that night",
                  }),
                onError: fail,
              })
            }
          >
            Excuse that night
          </Button>
          <Button variant="outlined" onClick={() => setMoving(true)}>
            Change the end
          </Button>
          <Button
            variant="text"
            onClick={() =>
              dismiss.mutate(
                { id: clash.eventId, occurrenceIds: [clash.occurrenceId] },
                {
                  onSuccess: () => snack("Curfew stays that night"),
                  onError: fail,
                },
              )
            }
          >
            Leave it
          </Button>
        </div>
      </div>
      {moving && (
        <PlanEndSheet clash={clash} onClose={() => setMoving(false)} />
      )}
    </div>
  );
}

/** A Dominant moving when a plan ends, to curfew or earlier; its author is told. */
function PlanEndSheet({
  clash,
  onClose,
}: {
  clash: CurfewClash;
  onClose(): void;
}) {
  const { rel, partners } = useRel();
  const snack = useSnackbar();
  const change = useChangePlanEnd(rel.id);
  const options = [
    { label: `At curfew · ${fmtTime(clash.dueAt)}`, at: clash.dueAt },
    {
      label: fmtTime(plusMinutes(clash.dueAt, -30)),
      at: plusMinutes(clash.dueAt, -30),
    },
  ];
  const [endsAt, setEndsAt] = useState<string | null>(clash.dueAt);
  const [note, setNote] = useState("");
  const day = fmtDate(localDateOf(new Date(clash.eventStartsAt)));
  return (
    <Dialog
      open
      onClose={onClose}
      title={`When does ${clash.eventTitle} end?`}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button
            busy={change.isPending}
            disabled={!endsAt}
            onClick={() =>
              endsAt &&
              change.mutate(
                { id: clash.eventId, endsAt, note: note.trim() || null },
                {
                  onSuccess: () => {
                    onClose();
                    snack("Plan changed");
                  },
                  onError: (e) => snack(errorMessage(e)),
                },
              )
            }
          >
            Change end
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TimeChoices
          options={options}
          value={endsAt}
          onChange={setEndsAt}
          after={clash.eventStartsAt}
          before={clash.eventEndsAt}
        />
        {endsAt && (
          <Summary
            icon="event"
            title={`${day}, ${fmtTime(clash.eventStartsAt)} – ${fmtTime(endsAt)}`}
            body={`Was until ${fmtTime(clash.eventEndsAt)}`}
          />
        )}
        <TextArea
          label={`Note to ${partners.map((p) => p.displayName).join(" and ") || "them"} (optional)`}
          value={note}
          maxLength={280}
          onChange={(e) => setNote(e.target.value)}
        />
        <p className="text-body-small">
          They're told the plan now ends at{" "}
          {endsAt ? fmtTime(endsAt) : "the new time"}.{" "}
          {endsAt && new Date(endsAt) > new Date(clash.dueAt)
            ? `Curfew moves to ${fmtTime(endsAt)} that night.`
            : `Curfew stays at ${fmtTime(clash.dueAt)}.`}
        </p>
      </div>
    </Dialog>
  );
}

/** `2026-10-16T21:30` in the browser's zone, for <input type="datetime-local">. */
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};

/** A night marked broken when the sub was home after all (say, their phone couldn't tell): a Dominant puts it right. */
function WasHomeDialog({
  night,
  who,
  onClose,
}: {
  night: CurfewNight;
  who: string;
  onClose(): void;
}) {
  const { rel } = useRel();
  const snack = useSnackbar();
  const edit = useEditOccurrence(rel.id);
  const [at, setAt] = useState(toLocalInput(night.dueAt));
  const save = () =>
    edit.mutate(
      {
        id: night.occurrenceId,
        change: {
          status: "completed",
          completedAt: new Date(at).toISOString(),
        },
      },
      {
        onSuccess: () => {
          snack(`${who} was home for curfew`);
          onClose();
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${who} was home`}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={edit.isPending} disabled={!at} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <TextField
        label="Home by"
        type="datetime-local"
        value={at}
        onChange={(e) => setAt(e.target.value)}
      />
    </Dialog>
  );
}
