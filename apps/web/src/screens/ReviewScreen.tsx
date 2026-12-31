/**
 * Monthly review, round 3 (boards 101, 102). While it's open: the questions as checked rows, the open one's answer
 * under them, the focus rating as five boxes, then Send. Once everyone has sent: each person's words with their
 * picture, then the focus. The month's focus, the month's numbers and past months follow as groups.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { errorMessage } from "../api/client";
import { useMonth, usePastMonths, useSaveMonthReview, useSetFocus, useTasks } from "../api/hooks";
import type { MonthFocus, MonthReview, MonthSummary } from "../api/types";
import { Avatar } from "../components/Avatar";
import { ErrorBox, Icon, IconButton, Loading, PageHeader, cx, useSnackbar } from "../components/ui";
import { Field, Group, ListRow, Panel, PrimaryButton, Rows, RowValue, TextAction, TextBox, TextInput, ToggleChip } from "../components/kit";
import { fmtDate, today } from "../lib/dates";
import { useRel } from "../lib/relationship";
import { MonthMoodLine } from "../pages/MonthReview";

const monthOf = (date: string) => date.slice(0, 7);
const nextMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};
const monthName = (month: string, year = false) =>
  new Date(`${month}-15T12:00:00`).toLocaleDateString(undefined, year ? { month: "long", year: "numeric" } : { month: "long" });
const pct = (rate: number | null) => (rate == null ? "–" : `${Math.round(rate * 100)}%`);
const daysLeft = (month: string) => Math.max(0, Math.ceil((new Date(`${nextMonth(month)}-01T00:00:00`).getTime() - Date.now()) / 86_400_000));

export function ReviewScreen() {
  const { rel, me, features } = useRel();
  const navigate = useNavigate();
  const current = monthOf(today());
  const [month, setMonth] = useState(current);
  const summary = useMonth(rel.id, month);
  const past = usePastMonths(rel.id);
  const [changing, setChanging] = useState(false);
  useEffect(() => setChanging(false), [month]);
  const viewingPast = month !== current;
  const s = summary.data;
  const mine = s?.reviews.find((r) => r.userId === me.user.id);
  const revealed = !!s?.reviewOpen && !!mine && s.waitingOn.length === 0 && s.reviews.length > 1 && !changing;
  const name = monthName(month, viewingPast && month.slice(0, 4) !== current.slice(0, 4));
  const title = revealed ? name : s?.reviewOpen && !mine ? `Looking back on ${name}` : viewingPast || s?.reviewOpen ? name : `${name} so far`;
  const eyebrow = !s
    ? "Monthly review"
    : revealed
      ? `Monthly review · ${s.reviews.length > 2 ? "all sent" : "both sent"}`
      : s.reviewOpen
        ? "Monthly review"
        : `Monthly review · opens ${fmtDate(s.reviewOpensOn, { month: "short", day: "numeric" })}`;

  return (
    <div className="pb-6">
      <PageHeader
        eyebrow={<span className="text-primary">{eyebrow}</span>}
        title={title}
        tools={
          <>
            {viewingPast && <TextAction onClick={() => setMonth(current)}>This month</TextAction>}
            {features.stats && s?.subjectId && (
              <IconButton icon="monitoring" label={`See ${name} in Stats`} onClick={() => void navigate({ to: "/stats", search: { month, who: s.subjectId! } })} />
            )}
          </>
        }
      />
      {summary.isPending ? (
        <Loading />
      ) : summary.error ? (
        <ErrorBox error={summary.error} onRetry={() => summary.refetch()} />
      ) : (
        <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-2">
          <div>
            {revealed ? (
              <Together s={summary.data} onChange={() => setChanging(true)} />
            ) : (
              summary.data.reviewOpen && <Questions s={summary.data} mine={mine} onSent={() => setChanging(false)} />
            )}
            {!revealed && <Focus s={summary.data} />}
            {summary.data.reviewOpen && !viewingPast && <NextFocus month={nextMonth(month)} />}
          </div>
          <div>
            <TheMonth s={summary.data} />
            {!!past.data?.length && (
              <Group title="Past months">
                <Rows>
                  {past.data.map((p) => (
                    <ListRow
                      key={p.month}
                      title={monthName(p.month, p.month.slice(0, 4) !== current.slice(0, 4))}
                      sub={p.goal ?? "No focus set"}
                      trailing={<RowValue>{[p.myRating != null ? `${p.myRating}/5` : null, pct(p.rate)].filter(Boolean).join(" · ")}</RowValue>}
                      chevron
                      onClick={() => (setMonth(p.month), window.scrollTo({ top: 0 }))}
                    />
                  ))}
                </Rows>
              </Group>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** A rounded square, ticked once done. */
function Box({ on }: { on: boolean }) {
  return (
    <span className={cx("flex size-6 items-center justify-center rounded-sm", on ? "bg-primary text-on-primary" : "border border-outline-strong")}>
      {on && <Icon name="check" size={16} />}
    </span>
  );
}

/** Five boxes, one picked: how well the focus was kept. */
function Rating({ value, onChange, label }: { value: number; onChange?(n: number): void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-5 gap-2">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          disabled={!onChange}
          onClick={() => onChange?.(n)}
          className={cx(
            "state-layer h-11 rounded-lg text-row tabular-nums disabled:cursor-default",
            value === n ? "bg-primary text-on-primary" : "bg-surface-container-high text-on-surface",
          )}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

type Draft = { rating: number; wentWell: string; workOn: string };
const QUESTIONS = [
  { key: "wentWell", q: "What went well?" },
  { key: "workOn", q: "What to work on?" },
] as const;

/** The questions as rows, ticked once answered; the open one's answer sits under them. Nothing is sent until Send. */
function Questions({ s, mine, onSent }: { s: MonthSummary; mine?: MonthReview; onSent(): void }) {
  const { rel, me, memberName } = useRel();
  const save = useSaveMonthReview(rel.id, s.month);
  const snack = useSnackbar();
  const saved: Draft = { rating: mine?.rating ?? 0, wentWell: mine?.wentWell ?? "", workOn: mine?.workOn ?? "" };
  const [draft, setDraft] = useState<Draft>(saved);
  const [open, setOpen] = useState<"wentWell" | "workOn" | null>(mine ? null : "wentWell");
  useEffect(() => setDraft({ rating: mine?.rating ?? 0, wentWell: mine?.wentWell ?? "", workOn: mine?.workOn ?? "" }), [mine, s.month]);
  const dirty = draft.rating !== saved.rating || draft.wentWell.trim() !== saved.wentWell || draft.workOn.trim() !== saved.workOn;
  const waiting = s.waitingOn.filter((id) => id !== me.user.id).map(memberName);
  const others = rel.members.filter((m) => m.userId !== me.user.id).map((m) => memberName(m.userId));
  const readOnly = !!rel.endedAt;
  return (
    <>
      <Group>
        <Rows>
          {QUESTIONS.map(({ key, q }) => (
            <ListRow
              key={key}
              lead={<Box on={!!draft[key].trim()} />}
              title={q}
              sub={draft[key].trim() ? "Answered" : undefined}
              trailing={<Icon name={open === key ? "expand_less" : "expand_more"} size={20} className="text-outline" />}
              onClick={readOnly ? undefined : () => setOpen(open === key ? null : key)}
            />
          ))}
        </Rows>
      </Group>
      {open && (
        <div className="mx-4 mb-6 md:mx-6">
          <TextBox
            aria-label={QUESTIONS.find((x) => x.key === open)!.q}
            autoFocus
            value={draft[open]}
            maxLength={2000}
            onChange={(e) => setDraft({ ...draft, [open]: e.target.value })}
          />
        </div>
      )}
      <Group title={s.focus ? `How did ${monthName(s.month)}'s focus go?` : `How did ${monthName(s.month)} go?`}>
        <Rating label="How well was the focus kept" value={draft.rating} onChange={readOnly ? undefined : (rating) => setDraft({ ...draft, rating })} />
      </Group>
      {!readOnly && (
        <div className="mx-4 mb-6 flex flex-col gap-3 md:mx-6">
          {(mine ? waiting.length > 0 : others.length > 0) && (
            <p className="text-row-sub text-outline">
              {mine ? `Waiting on ${waiting.join(" and ")}.` : `${others.join(" and ")} won't see your answers until you ${others.length > 1 ? "all" : "both"} send.`}
            </p>
          )}
          {(dirty || !mine) && (
            <PrimaryButton
              busy={save.isPending}
              disabled={!draft.rating}
              onClick={() => save.mutate(draft, { onSuccess: () => (setOpen(null), onSent()), onError: (e) => snack(errorMessage(e)) })}
            >
              {mine ? "Save" : "Send"}
            </PrimaryButton>
          )}
        </div>
      )}
    </>
  );
}

/** Everyone has sent: each person's words with their picture, then the focus and its ratings. */
function Together({ s, onChange }: { s: MonthSummary; onChange(): void }) {
  const { rel, me, memberName } = useRel();
  const isSub = (id: string) => rel.members.find((m) => m.userId === id)?.role === "submissive";
  const order = [...s.reviews].sort((a, b) => Number(isSub(b.userId)) - Number(isSub(a.userId)));
  const who = (id: string) => (id === me.user.id ? "You" : memberName(id));
  const quotes = (k: "wentWell" | "workOn", title: string) => {
    const said = order.filter((r) => r[k].trim());
    if (!said.length) return null;
    return (
      <Group title={title}>
        <div className="flex flex-col gap-4 px-1">
          {said.map((r) => (
            <div key={r.userId} className="flex gap-3">
              <Avatar userId={r.userId} name={memberName(r.userId)} version={rel.members.find((m) => m.userId === r.userId)?.avatarVersion ?? null} size={28} />
              <div className="min-w-0 flex-1">
                <p className="text-row whitespace-pre-wrap text-on-surface">{r[k].trim()}</p>
                <p className="text-row-sub text-outline">{who(r.userId)}</p>
              </div>
            </div>
          ))}
        </div>
      </Group>
    );
  };
  return (
    <>
      {quotes("wentWell", "What went well?")}
      {quotes("workOn", "What to work on?")}
      {s.focus && (
        <Group title="Focus">
          <Rows>
            <ListRow title={s.focus.goal} sub={s.totals.rate != null ? `${pct(s.totals.rate)} of tasks done` : undefined} />
          </Rows>
        </Group>
      )}
      <Group title={s.focus ? `How did ${monthName(s.month)}'s focus go?` : `How did ${monthName(s.month)} go?`}>
        <div className="flex flex-col gap-3">
          {order.map((r) => (
            <div key={r.userId} className="flex flex-col gap-1.5">
              {order.length > 1 && <span className="px-1 text-row-sub text-outline">{who(r.userId)}</span>}
              <Rating label={`${who(r.userId)}: how well the focus was kept`} value={r.rating} />
            </div>
          ))}
        </div>
        {!rel.endedAt && (
          <div className="mt-2">
            <TextAction onClick={onChange}>Change my answers</TextAction>
          </div>
        )}
      </Group>
    </>
  );
}

/** The month's focus and how its tasks are going. A Dominant sets or changes it from here. */
function Focus({ s }: { s: MonthSummary }) {
  const { isDom, memberName, rel } = useRel();
  const [editing, setEditing] = useState(false);
  const f = s.focus;
  const isCurrent = s.month === monthOf(today());
  const canEdit = isDom && !rel.endedAt;
  if (!f && !canEdit) return null;
  return (
    <Group title="Focus">
      <Rows>
        {f ? (
          <ListRow
            title={f.goal}
            sub={[f.setBy ? (memberName(f.setBy) === "You" ? "Set by you" : `Set by ${memberName(f.setBy)}`) : null, isCurrent && !s.reviewOpen ? `${daysLeft(s.month)} days left` : null]
              .filter(Boolean)
              .join(" · ")}
            onClick={canEdit ? () => setEditing(true) : undefined}
            label="Change the focus"
          />
        ) : (
          <ListRow title={`Set ${monthName(s.month)}'s focus`} onClick={() => setEditing(true)} />
        )}
        {s.focusTasks.map((t) => (
          <ListRow key={t.taskId} title={t.title} trailing={<RowValue>{pct(t.rate)}</RowValue>} />
        ))}
      </Rows>
      {editing && <FocusPanel month={s.month} focus={f} onClose={() => setEditing(false)} />}
    </Group>
  );
}

/** Once the review is open, the Dominant sets next month's focus from here. */
function NextFocus({ month }: { month: string }) {
  const { rel, isDom } = useRel();
  const next = useMonth(rel.id, month);
  const [editing, setEditing] = useState(false);
  const focus = next.data?.focus ?? null;
  if (!isDom || rel.endedAt || next.isPending) return null;
  return (
    <Group title={`Focus for ${monthName(month)}`}>
      <Rows>
        <ListRow title={focus?.goal ?? `Set ${monthName(month)}'s focus`} onClick={() => setEditing(true)} />
      </Rows>
      {editing && <FocusPanel month={month} focus={focus} onClose={() => setEditing(false)} />}
    </Group>
  );
}

/** How the month went for the submissive: the done rate, and the way to Stats. */
function TheMonth({ s }: { s: MonthSummary }) {
  const { memberName, features } = useRel();
  const navigate = useNavigate();
  if (!s.subjectId) return null;
  const t = s.totals;
  const isCurrent = s.month === monthOf(today());
  const any = t.done + t.missed + t.excused > 0;
  return (
    <Group title={memberName(s.subjectId)}>
      <Rows>
        <ListRow
          title={any ? `${pct(t.rate)} of tasks done${isCurrent ? " so far" : ""}` : isCurrent ? "Nothing finished yet" : `No tasks were due in ${monthName(s.month)}`}
          sub={any ? `${t.done} done · ${t.missed} missed` : undefined}
          onClick={features.stats ? () => void navigate({ to: "/stats", search: { month: s.month, who: s.subjectId! } }) : undefined}
          label={`See ${monthName(s.month)} in Stats`}
        />
        {s.moods.length > 0 && (
          <div className="pb-3">
            <MonthMoodLine month={s.month} moods={s.moods} />
          </div>
        )}
      </Rows>
    </Group>
  );
}

/** The Dominant picks the goal and up to ten of the submissive's tasks that count towards it. */
function FocusPanel({ month, focus, onClose }: { month: string; focus: MonthFocus | null; onClose(): void }) {
  const { rel, me } = useRel();
  const tasks = useTasks(rel.id);
  const save = useSetFocus(rel.id, month);
  const snack = useSnackbar();
  const [goal, setGoal] = useState(focus?.goal ?? "");
  const [picked, setPicked] = useState<string[]>(focus?.taskIds ?? []);
  const sub = rel.members.find((m) => m.role === "submissive")?.userId ?? rel.members.find((m) => m.role === "switch" && m.userId !== me.user.id)?.userId;
  const pickable = (tasks.data ?? []).filter((t) => t.active && !t.draft && !t.assignedConsequenceId && t.assigneeId === sub);
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id].slice(0, 10));
  return (
    <Panel
      open
      onClose={onClose}
      title={`${monthName(month)}'s focus`}
      footer={
        <PrimaryButton
          disabled={!goal.trim()}
          busy={save.isPending}
          onClick={() => save.mutate({ goal, taskIds: picked }, { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) })}
        >
          Save
        </PrimaryButton>
      }
    >
      <Field label="Focus">
        <TextInput value={goal} maxLength={200} onChange={(e) => setGoal(e.target.value)} placeholder="Be on time without being reminded" />
      </Field>
      {pickable.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-field-label text-on-surface-variant">Tasks that count towards it</span>
          <div className="flex flex-wrap gap-2">
            {pickable.map((t) => (
              <ToggleChip key={t.id} on={picked.includes(t.id)} onClick={() => toggle(t.id)}>
                {t.title}
              </ToggleChip>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}
