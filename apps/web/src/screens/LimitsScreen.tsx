/**
 * Limits, round 3 (boards 084, 085). Results: Yes / Maybe / No / All once you've both finished, each row a sentence with
 * your answer and your partner's as icons, and a one-line key. Filling in: one item at a time, a card for each way round
 * with the five answers as round icon buttons (Jake picked "Icons", 2026-12-30). The same steps fill in your own limits
 * from Settings.
 */
import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { LIMIT_CATEGORIES, LIMIT_STARTERS, OWN_CATEGORY, limitSentence } from "@obey/contracts";
import { errorMessage } from "../api/client";
import {
  useAddLimitItem,
  useAnswerLimit,
  useAnswerLimitProfile,
  useApplyLimitProfile,
  useFinishLimits,
  useLimitList,
  useLimitProfile,
  useLimitProfileMatches,
  useRemoveLimitItem,
} from "../api/hooks";
import type { LimitAnswer, LimitItem, LimitProfileMatch, LimitRating, LimitSide } from "../api/types";
import { ErrorBox, Icon, IconButton, Loading, OverflowMenu, PageHeader, cx, useSnackbar } from "../components/ui";
import { Chips, Field, GhostButton, Group, Panel, PrimaryButton, Rows, SelectBox, SwitchRow, SwitchRows, TextAction, TextBox, TextInput, useDirty } from "../components/kit";
import { type LimitRow, RATINGS, type Verdict, byCategory, chartImage, limitRows, otherSide, usualSide, verdict } from "../lib/limits";
import { useRel } from "../lib/relationship";
import { useBack } from "../lib/useBack";

/** Each answer's icon and colour: the two yeses in the accent, curious grey, a soft limit gold, a hard limit red. */
const MARK: Record<LimitRating, { icon: string; tone: string }> = {
  love: { icon: "favorite", tone: "text-primary" },
  like: { icon: "thumb_up", tone: "text-primary/60" },
  curious: { icon: "help", tone: "text-outline" },
  soft: { icon: "front_hand", tone: "text-warn" },
  hard: { icon: "block", tone: "text-error" },
};

function RatingIcon({ rating, size = 20 }: { rating: LimitRating | null | undefined; size?: number }) {
  if (!rating)
    return (
      <span role="img" aria-label="Not answered" className="inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <span aria-hidden className="block h-0.5 w-2.5 rounded-full bg-outline-variant" />
      </span>
    );
  const label = RATINGS.find((r) => r.value === rating)!.label;
  return (
    <span role="img" aria-label={label} title={label} className={cx("inline-flex", MARK[rating].tone)}>
      <Icon name={MARK[rating].icon} filled size={size} />
    </span>
  );
}

/** The key under the results, on one line (Jake). */
function Key() {
  return (
    <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 px-1 text-meta text-outline">
      {RATINGS.map((r) => (
        <span key={r.value} className="inline-flex items-center gap-1 whitespace-nowrap">
          <RatingIcon rating={r.value} size={14} />
          {r.label}
        </span>
      ))}
    </div>
  );
}

async function saveImage(rows: LimitRow[], names: string[], snack: (m: string) => void) {
  try {
    const blob = await chartImage(rows, names, true);
    const file = new File([blob], "limits.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], title: "Limits" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "limits.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (e) {
    if ((e as Error).name !== "AbortError") snack(errorMessage(e));
  }
}

/** The item the fill-in page opens on, when the list sends someone to change one answer. */
let openAt: string | undefined;
const items0 = (list: { items: LimitItem[] }) => byCategory(list.items)[0]?.[1][0]?.key;

const TABS: { value: Verdict | "all"; label: string }[] = [
  { value: "yes", label: "Yes" },
  { value: "maybe", label: "Maybe" },
  { value: "no", label: "No" },
  { value: "all", label: "All" },
];

export function LimitsScreen() {
  const { rel, me, partners, solo } = useRel();
  const list = useLimitList(rel.id);
  const navigate = useNavigate();
  const snack = useSnackbar();
  const [picked, setPicked] = useState<Verdict | "all" | null>(null);
  const [adding, setAdding] = useState(false);
  const partner = solo ? undefined : partners[0];
  const self = rel.members.find((m) => m.userId === me.user.id)!;
  const usual = usualSide(self.role, partner?.role);
  const edit = (key?: string) => {
    openAt = key;
    void navigate({ to: "/limits/edit" });
  };

  const data = list.data;
  const mine = data?.people.find((p) => p.userId === me.user.id);
  const theirs = partner ? data?.people.find((p) => p.userId === partner.userId) : undefined;
  const both = !!partner && !!mine?.sides && !!theirs?.sides;
  const total = data?.items.length ?? 0;
  const rows = useMemo(
    () => (data ? limitRows(data, me.user.id, both ? partner!.userId : undefined, partner?.displayName, usual) : []),
    [data, me.user.id, both, partner, usual],
  );
  const counts = { yes: 0, maybe: 0, no: 0 } as Record<Verdict, number>;
  for (const r of rows) {
    const v = verdict(r);
    if (v) counts[v]++;
  }
  const answered = rows.filter((r) => r.mine?.rating || r.mine?.note || (both && (r.theirs?.rating || r.theirs?.note)));
  const tab: Verdict | "all" = picked ?? TABS.find((t) => t.value !== "all" && counts[t.value] > 0)?.value ?? "all";
  const shown = !both || tab === "all" ? answered : rows.filter((r) => verdict(r) === tab);
  const names = both ? [self.displayName, partner!.displayName] : [self.displayName];
  const finishedOn = both && mine?.finishedAt && theirs?.finishedAt ? [mine.finishedAt, theirs.finishedAt].sort().at(-1)! : null;

  const status = !mine
    ? undefined
    : mine.fromProfile
      ? `Filled in from your limits. Change anything ${partner ? `for ${partner.displayName}` : "here"}, then finish.`
      : finishedOn
        ? `Both finished ${new Date(finishedOn).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
        : !partner
          ? `${mine.rated} of ${total} rated`
          : mine.finishedAt
            ? `You've finished. ${partner.displayName} has rated ${theirs?.rated ?? 0} of ${total}.`
            : theirs?.finishedAt
              ? `${partner.displayName} has finished. You'll see each other's once you do.`
              : `${mine.rated} of ${total} rated. ${partner.displayName} sees yours once you've both finished.`;

  return (
    <div className="pb-6">
      <PageHeader
        title="Limits"
        subtitle={status}
        tools={data && <IconButton icon="ios_share" label="Save as image" onClick={() => void saveImage(rows, names, snack)} />}
      />
      {list.isLoading && <Loading />}
      {list.error && <ErrorBox error={list.error} onRetry={() => list.refetch()} />}
      {data && mine && (
        <>
          {!mine.finishedAt && (
            <Group>
              <PrimaryButton onClick={() => edit(mine.fromProfile ? items0(data) : undefined)}>
                {mine.fromProfile ? "Review and finish" : mine.rated ? "Carry on" : "Start"}
              </PrimaryButton>
            </Group>
          )}
          {both && (
            <div className="mx-4 mb-4 md:mx-6">
              <Chips<Verdict | "all">
                label="Show"
                value={tab}
                onChange={setPicked}
                options={TABS.map((t) => ({ value: t.value, label: t.value === "all" ? t.label : `${t.label} ${counts[t.value]}` }))}
              />
            </div>
          )}
          {shown.length > 0 && (
            <Group>
              <Rows>
                <div className="flex items-center gap-2 pt-3 pb-1 text-meta text-outline">
                  <span className="flex-1" />
                  {(both ? ["You", partner!.displayName] : ["You"]).map((n) => (
                    <span key={n} className="w-10 truncate text-center">
                      {n}
                    </span>
                  ))}
                </div>
                {shown.map((r) => (
                  <ResultRow key={`${r.item.key}-${r.side}`} r={r} both={both} partnerName={partner?.displayName} onOpen={() => edit(r.item.key)} />
                ))}
              </Rows>
              <div className="mt-3">
                <Key />
              </div>
            </Group>
          )}
          <div className="flex flex-wrap justify-center gap-4">
            <TextAction onClick={() => setAdding(true)}>Add your own</TextAction>
            {mine.finishedAt && <TextAction onClick={() => edit()}>Change your answers</TextAction>}
          </div>
        </>
      )}
      {adding && <AddPanel onClose={() => setAdding(false)} onAdded={(key) => edit(key)} />}
    </div>
  );
}

/** "Sam spanks you" with your icon and theirs; notes under it ("Kitten: wrists only to start"). Tap to change yours. */
function ResultRow({ r, both, partnerName, onOpen }: { r: LimitRow; both: boolean; partnerName?: string; onOpen(): void }) {
  const notes = [r.mine?.note && `You: ${r.mine.note}`, both && r.theirs?.note && `${partnerName}: ${r.theirs.note}`].filter(Boolean) as string[];
  return (
    <button type="button" onClick={onOpen} className="state-layer -mx-4 flex min-h-12 w-[calc(100%+2rem)] items-center gap-2 px-4 py-2.5 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-row text-on-surface">{r.text}</span>
        {notes.map((n) => (
          <span key={n} className="block text-meta text-outline italic">
            {n}
          </span>
        ))}
      </span>
      {[r.mine, r.theirs].slice(0, both ? 2 : 1).map((a, i) => (
        <span key={i} className="flex w-10 justify-center">
          <RatingIcon rating={a?.rating} />
        </span>
      ))}
    </button>
  );
}

type Answers = Record<LimitSide, Record<string, LimitAnswer>>;

/** Filling in for this dynamic (board 084). */
export function LimitsFillScreen() {
  const { rel, me, partners, solo } = useRel();
  const list = useLimitList(rel.id);
  const answer = useAnswerLimit(rel.id, me.user.id);
  const finish = useFinishLimits(rel.id);
  const remove = useRemoveLimitItem(rel.id);
  const snack = useSnackbar();
  const navigate = useNavigate();
  const back = useBack(() => void navigate({ to: "/limits" }));
  const [adding, setAdding] = useState(false);
  const self = rel.members.find((m) => m.userId === me.user.id)!;
  const partner = solo ? undefined : partners[0];
  const usual = usualSide(self.role, partner?.role);
  const [at, setAt] = useState<number | null>(null);
  if (list.isLoading) return <Loading />;
  if (list.error || !list.data) return <ErrorBox error={list.error} onRetry={() => list.refetch()} />;
  const data = list.data;
  const mine = data.people.find((p) => p.userId === me.user.id)!;
  const answers = mine.sides ?? { dom: {}, sub: {} };
  const items = byCategory(data.items).flatMap(([, xs]) => xs);
  const first = () => {
    const asked = openAt ? items.findIndex((i) => i.key === openAt) : -1;
    if (asked >= 0) return asked;
    const unrated = items.findIndex((i) => !(answers.dom[i.key]?.rating || answers.sub[i.key]?.rating));
    return unrated >= 0 ? unrated : items.length;
  };
  const index = at ?? first();
  const done = () => {
    if (mine.finishedAt) return back();
    finish.mutate(undefined, {
      onSuccess: () => {
        snack(partner ? `Finished. ${partner.displayName} sees yours once they've finished too.` : "Finished");
        void navigate({ to: "/limits" });
      },
      onError: (e) => snack(errorMessage(e)),
    });
  };
  const item = items[index];
  return (
    <>
      <Steps
        items={items}
        index={index}
        onGo={setAt}
        answers={answers}
        sides={[usual, otherSide(usual)]}
        optional={otherSide(usual)}
        partnerName={partner?.displayName}
        onClose={back}
        onAnswer={(i, side, rating, note) => answer.mutate({ itemKey: i.key, side, rating, note }, { onError: (e) => snack(errorMessage(e)) })}
        menu={
          item?.custom && item.createdBy === me.user.id ? (
            <OverflowMenu
              items={[
                {
                  label: "Remove from the list",
                  icon: "delete",
                  danger: true,
                  onClick: () => remove.mutate(item.key, { onSuccess: () => snack(`Removed “${item.title}”`), onError: (e) => snack(errorMessage(e)) }),
                },
              ]}
            />
          ) : undefined
        }
        end={
          <>
            <PrimaryButton busy={finish.isPending} onClick={done}>
              {mine.finishedAt ? "Done" : "Finish"}
            </PrimaryButton>
            <div className="flex flex-wrap justify-center gap-4">
              <TextAction onClick={() => setAdding(true)}>Add your own</TextAction>
              {items.length > 0 && <TextAction onClick={() => setAt(0)}>Start again from the top</TextAction>}
            </div>
          </>
        }
        endTitle={mine.finishedAt ? "All saved" : "That's all of them"}
        rated={mine.rated}
      />
      {adding && (
        <AddPanel
          onClose={() => setAdding(false)}
          onAdded={(key) => {
            openAt = key;
            setAt(null);
          }}
        />
      )}
    </>
  );
}

const PROFILE_ITEMS: LimitItem[] = byCategory(LIMIT_STARTERS.map((s) => ({ ...s, custom: false, createdBy: null }))).flatMap(([, xs]) => xs);

/** Your own limits, from Settings: the same steps, said about "your partner"; leaving asks which dynamics to update. */
export function LimitsProfileScreen() {
  const { rel, me, partners, solo } = useRel();
  const profile = useLimitProfile();
  const answer = useAnswerLimitProfile();
  const matches = useLimitProfileMatches();
  const snack = useSnackbar();
  const navigate = useNavigate();
  const back = useBack(() => void navigate({ to: "/settings" }));
  const [at, setAt] = useState<number | null>(null);
  const [changed, setChanged] = useState<Map<string, { itemKey: string; side: LimitSide }>>(new Map());
  const [asking, setAsking] = useState<LimitProfileMatch[] | null>(null);
  const self = rel.members.find((m) => m.userId === me.user.id);
  const usual = usualSide(self?.role ?? "dominant", solo ? undefined : partners[0]?.role);
  if (profile.isLoading) return <Loading />;
  if (profile.error || !profile.data) return <ErrorBox error={profile.error} onRetry={() => profile.refetch()} />;
  const answers = profile.data.sides;
  const items = PROFILE_ITEMS;
  const first = () => {
    const unrated = items.findIndex((i) => !(answers.dom[i.key]?.rating || answers.sub[i.key]?.rating));
    return unrated >= 0 ? unrated : items.length;
  };
  const leave = () => {
    if (!changed.size) return back();
    matches.mutate([...changed.values()], { onSuccess: (found) => (found.length ? setAsking(found) : back()), onError: (e) => snack(errorMessage(e)) });
  };
  return (
    <>
      <Steps
        title="Your limits"
        items={items}
        index={at ?? first()}
        onGo={setAt}
        answers={answers}
        sides={[usual, otherSide(usual)]}
        partnerName={null}
        onClose={leave}
        onAnswer={(i, side, rating, note) => {
          setChanged((m) => new Map(m).set(`${i.key}:${side}`, { itemKey: i.key, side }));
          answer.mutate({ itemKey: i.key, side, rating, note }, { onError: (e) => snack(errorMessage(e)) });
        }}
        end={
          <>
            <PrimaryButton busy={matches.isPending} onClick={leave}>
              Done
            </PrimaryButton>
            <div className="flex justify-center">
              <TextAction onClick={() => setAt(0)}>Start again from the top</TextAction>
            </div>
          </>
        }
        endTitle="All saved"
        rated={profile.data.rated}
      />
      {asking && (
        <UpdateDynamicsPanel
          matches={asking}
          changes={[...changed.values()]}
          onClose={() => {
            setAsking(null);
            setChanged(new Map());
            back();
          }}
        />
      )}
    </>
  );
}

/**
 * The fill-in steps (board 084): close and "14 of 60" on top, the title and a dotted progress line, the category, then a
 * card for each way round with the five answers; Skip (or Next), Previous and Add a note under them.
 */
function Steps({
  title = "Limits",
  items,
  index,
  onGo,
  answers,
  sides,
  optional,
  partnerName,
  onClose,
  onAnswer,
  menu,
  end,
  endTitle,
  rated,
}: {
  title?: string;
  items: LimitItem[];
  index: number;
  onGo(i: number): void;
  answers: Answers;
  sides: [LimitSide, LimitSide];
  optional?: LimitSide;
  partnerName: string | null | undefined;
  onClose(): void;
  onAnswer(item: LimitItem, side: LimitSide, rating: LimitRating | null, note: string): void;
  menu?: React.ReactNode;
  end: React.ReactNode;
  endTitle: string;
  rated: number;
}) {
  const [noting, setNoting] = useState<LimitItem | null>(null);
  const item = items[index];
  const go = (n: number) => {
    onGo(Math.max(0, Math.min(items.length, n)));
    window.scrollTo({ top: 0 });
  };
  const isRated = (i: LimitItem) => !!(answers.dom[i.key]?.rating || answers.sub[i.key]?.rating);
  const dots = 40;
  const filled = Math.round((Math.min(index, items.length) / Math.max(1, items.length)) * dots);
  return (
    <div className="pb-8">
      <div className="flex items-center gap-2 px-2 pt-3 md:px-4 md:pt-6">
        <IconButton icon="close" label="Close" onClick={onClose} />
        <span className="flex-1 text-center text-row-sub text-outline tabular-nums">{item ? `${index + 1} of ${items.length}` : `${rated} of ${items.length} rated`}</span>
        <span className="flex w-10 justify-end">{menu}</span>
      </div>
      <div className="mx-4 md:mx-6">
        <h1 className="mt-2 font-serif text-page-title text-on-surface">{item ? title : endTitle}</h1>
        <div className="mt-3 mb-6 flex gap-1" aria-hidden>
          {Array.from({ length: dots }, (_, i) => (
            <span key={i} className={cx("h-1 flex-1 rounded-full", i < filled ? "bg-primary" : "bg-outline-variant")} />
          ))}
        </div>
        {item ? (
          <>
            <div className="mb-2 text-group text-primary uppercase">{item.category}</div>
            <div className="flex flex-col gap-3">
              {sides.map((side) => {
                const a = answers[side][item.key];
                const text = limitSentence(item.sentences[side], partnerName ?? null);
                return (
                  <Rows key={side}>
                    <div className="py-4">
                      {side === optional && <div className="text-meta text-outline">The other way round · optional</div>}
                      <div className="mt-1 font-serif text-panel-title text-on-surface">{item.custom ? `${item.title}: ${text}` : text}</div>
                      <div role="radiogroup" aria-label={text} className="mt-4 grid grid-cols-5 gap-1">
                        {RATINGS.map((r) => {
                          const on = a?.rating === r.value;
                          return (
                            <button
                              key={r.value}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              onClick={() => {
                                const rating = on ? null : r.value;
                                // Move on only when this tap finishes the item; changing an answer stays until Next.
                                const finishes = rating && !a?.rating && answers[otherSide(side)][item.key]?.rating;
                                onAnswer(item, side, rating, a?.note ?? "");
                                if (finishes) go(index + 1);
                              }}
                              className="state-layer flex flex-col items-center gap-1.5 rounded-lg py-1"
                            >
                              <span
                                className={cx(
                                  "flex size-12 items-center justify-center rounded-full border",
                                  on ? "border-primary bg-primary text-on-primary" : cx("border-outline-variant", MARK[r.value].tone),
                                )}
                              >
                                <Icon name={MARK[r.value].icon} filled={on} size={24} />
                              </span>
                              <span className={cx("text-meta whitespace-nowrap", on ? "text-on-surface" : "text-on-surface-variant")}>{r.label}</span>
                            </button>
                          );
                        })}
                      </div>
                      {a?.note && <div className="mt-3 text-row-sub text-outline italic">{a.note}</div>}
                    </div>
                  </Rows>
                );
              })}
            </div>
            <div className="mt-5 flex flex-wrap justify-center gap-6">
              {index > 0 && <TextAction onClick={() => go(index - 1)}>Previous</TextAction>}
              <TextAction onClick={() => go(index + 1)}>{isRated(item) ? "Next" : "Skip"}</TextAction>
              <TextAction onClick={() => setNoting(item)}>{answers[sides[0]][item.key]?.note || answers[sides[1]][item.key]?.note ? "Change the note" : "Add a note"}</TextAction>
            </div>
            {partnerName && <p className="mt-8 text-center text-row-sub text-outline">{partnerName} sees your answers once you've both finished</p>}
          </>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-row text-on-surface-variant">
              You've rated {rated} of {items.length}.
            </p>
            {end}
          </div>
        )}
      </div>
      {noting && (
        <NotePanel
          item={noting}
          sides={sides}
          optional={optional}
          answers={answers}
          partnerName={partnerName}
          onClose={() => setNoting(null)}
          onSave={(side, note) => onAnswer(noting, side, answers[side][noting.key]?.rating ?? null, note)}
        />
      )}
    </div>
  );
}

/** A note on either way round of one item. */
function NotePanel({
  item,
  sides,
  optional,
  answers,
  partnerName,
  onClose,
  onSave,
}: {
  item: LimitItem;
  sides: [LimitSide, LimitSide];
  optional?: LimitSide;
  answers: Answers;
  partnerName: string | null | undefined;
  onClose(): void;
  onSave(side: LimitSide, note: string): void;
}) {
  const [notes, setNotes] = useState(() => Object.fromEntries(sides.map((s) => [s, answers[s][item.key]?.note ?? ""])) as Record<LimitSide, string>);
  const dirty = useDirty([notes]);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title="Add a note"
      footer={
        <PrimaryButton
          onClick={() => {
            for (const s of sides) if (notes[s].trim() !== (answers[s][item.key]?.note ?? "")) onSave(s, notes[s].trim());
            onClose();
          }}
        >
          Save
        </PrimaryButton>
      }
    >
      {sides.map((s) => (
        <Field key={s} label={limitSentence(item.sentences[s], partnerName ?? null) + (s === optional ? " (optional)" : "")}>
          <TextBox rows={2} value={notes[s]} maxLength={500} onChange={(e) => setNotes((n) => ({ ...n, [s]: e.target.value }))} placeholder="Only soft ones, and not for long" />
        </Field>
      ))}
    </Panel>
  );
}

function AddPanel({ onClose, onAdded }: { onClose(): void; onAdded(key: string): void }) {
  const { rel } = useRel();
  const add = useAddLimitItem(rel.id);
  const snack = useSnackbar();
  const [title, setTitle] = useState("");
  const [cat, setCat] = useState<string>(OWN_CATEGORY);
  const dirty = useDirty([title, cat]);
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title="Add your own"
      footer={
        <PrimaryButton
          busy={add.isPending}
          disabled={!title.trim()}
          onClick={() =>
            add.mutate(
              { title: title.trim(), category: cat },
              {
                onSuccess: (item) => {
                  onAdded(item.key);
                  onClose();
                },
                onError: (e) => snack(errorMessage(e)),
              },
            )
          }
        >
          Add
        </PrimaryButton>
      }
    >
      <Field label="What">
        <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
      </Field>
      <Field label="Category">
        <SelectBox value={cat} onChange={setCat}>
          {[...LIMIT_CATEGORIES, OWN_CATEGORY].map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </SelectBox>
      </Field>
    </Panel>
  );
}

/** After changing your own limits: which dynamics to bring the changes to. Finished ones start off, since your partner would see it. */
function UpdateDynamicsPanel({ matches, changes, onClose }: { matches: LimitProfileMatch[]; changes: { itemKey: string; side: LimitSide }[]; onClose(): void }) {
  const apply = useApplyLimitProfile();
  const snack = useSnackbar();
  const [picked, setPicked] = useState(() => new Set(matches.filter((m) => !m.finished).map((m) => m.relationshipId)));
  return (
    <Panel
      open
      onClose={onClose}
      title="Update them too?"
      footer={
        <>
          <PrimaryButton
            busy={apply.isPending}
            disabled={!picked.size}
            onClick={() =>
              apply.mutate(
                { changes, relationshipIds: [...picked] },
                {
                  onSuccess: () => {
                    snack(picked.size === 1 ? "Updated" : `Updated ${picked.size}`);
                    onClose();
                  },
                  onError: (e) => snack(errorMessage(e)),
                },
              )
            }
          >
            Update
          </PrimaryButton>
          <GhostButton onClick={onClose}>Not now</GhostButton>
        </>
      }
    >
      <p className="text-row-sub text-outline">
        You changed {changes.length} {changes.length === 1 ? "answer" : "answers"}.
      </p>
      <SwitchRows>
        {[...matches]
          .sort((a, b) => Number(a.finished) - Number(b.finished))
          .map((m) => (
            <SwitchRow
              key={m.relationshipId}
              label={m.name}
              sub={`${m.differ} differ${m.finished ? " · finished" : ""}`}
              checked={picked.has(m.relationshipId)}
              onChange={(on) =>
                setPicked((p) => {
                  const next = new Set(p);
                  if (on) next.add(m.relationshipId);
                  else next.delete(m.relationshipId);
                  return next;
                })
              }
            />
          ))}
      </SwitchRows>
    </Panel>
  );
}

