/**
 * Rewards, round 3 (boards 061, 064, 065, 125). The reference screen for the kit: copy its shape for a new one.
 * Phone: the points, then what's owed or waiting, then the menu, History under it. Desktop: History in a right column.
 */
import { useState } from "react";
import { useAdjustPoints, useBalances, useDeleteLibraryItem, useLedger, useLibrary, useMarkRedeemed, useRedeemReward, useSaveLibraryItem } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { LedgerEntry, Reward } from "../api/types";
import { useNavigate } from "@tanstack/react-router";
import { ErrorBox, Icon, IconButton, Loading, PageHeader, useSnackbar } from "../components/ui";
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
  SelectBox,
  Summary,
  TextAction,
  TextBox,
  TextInput,
  useAsk,
  useDirty,
} from "../components/kit";
import { History, LetOffDialog } from "../pages/Rewards";
import { RedeemedDialog } from "../components/NeedsYou";
import { OwedList, useOwed } from "../components/Owed";
import { useAskWho } from "../components/CurfewStrip";
import { LOCK_TIME_OPTIONS, fmtMinutes } from "../components/Chastity";
import { useMediaQuery } from "../lib/useMediaQuery";
import { useOpenOnNew } from "../lib/newParam";
import { useRel } from "../lib/relationship";
import { ago } from "../lib/dates";

export function RewardsScreen() {
  const { rel, me, isDom, solo, memberName, features } = useRel();
  const snack = useSnackbar();
  const balances = useBalances(rel.id);
  const ledger = useLedger(rel.id);
  const rewards = useLibrary(rel.id, "rewards");
  const redeem = useRedeemReward(rel.id);
  const [editing, setEditing] = useState<Reward | "new" | null>(null);
  useOpenOnNew(() => setEditing("new"), isDom);
  const [adjusting, setAdjusting] = useState(false);
  const [lettingOff, setLettingOff] = useState<Reward | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [ask, askEl] = useAsk();
  const wide = useMediaQuery("(min-width: 1024px)");
  const domName = useAskWho();
  const navigate = useNavigate();

  const spender = solo || !isDom;
  // Whose consequences show as owed and whose points lead: your own, or for a Dominant, the submissive's.
  const earner = isDom && !solo ? rel.members.find((m) => m.role === "submissive" && m.userId !== me.user.id)?.userId : me.user.id;
  const owed = useOwed(earner);
  const balanceOf = (id?: string) => balances.data?.find((b) => b.userId === id)?.balance ?? 0;
  const myBalance = balanceOf(me.user.id);
  // Rewards spent but not yet given: a Dominant gives them; the one who spent them sees them waiting.
  const waiting = (ledger.data ?? []).filter(
    (e) => e.kind === "redemption" && !e.redeemedAt && (solo || (isDom ? e.userId !== me.user.id : e.userId === me.user.id)),
  );

  const spend = (r: Reward) =>
    r.letsOff
      ? setLettingOff(r)
      : ask(
          {
            title: `Spend ${r.cost} points on “${r.title}”?`,
            body: solo ? "Mark it redeemed once you've had it." : `${domName} marks it redeemed once it's given.`,
            action: "Spend",
          },
          () =>
            redeem.mutate(
              { id: r.id },
              {
                onSuccess: () => snack(solo ? `Spent ${r.cost} points.` : `Spent ${r.cost} points. ${domName} has been told.`),
                onError: (e) => snack(errorMessage(e)),
              },
            ),
        );

  const history = <History ledger={ledger} />;
  return (
    <div className="pb-6">
      <PageHeader
        title="Rewards"
        // With points on, Consequences sit under Rewards (board 067's back arrow); this is the way there.
        tools={features.consequences && <IconButton icon="bolt" label="Consequences" onClick={() => void navigate({ to: "/consequences" })} />}
      />
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-2">
        <div>
          <Summary
            value={spender ? myBalance : balanceOf(earner)}
            label={spender || !earner ? "points" : `${memberName(earner)}'s points`}
            action={isDom ? <GhostButton onClick={() => setAdjusting(true)}>Adjust</GhostButton> : <Icon name="stars" size={32} className="text-warn" />}
          />
          {spender && owed.owed.length + owed.excused.length > 0 && (
            <Group title="Owed" count={owed.owed.length}>
              <Rows>
                <OwedList {...owed} />
              </Rows>
            </Group>
          )}
          {waiting.length > 0 && (
            <Group title={isDom ? "To give" : `Waiting on ${domName}`} count={waiting.length}>
              <Rows>
                {waiting.map((e) => (
                  <WaitingRow key={e.id} e={e} />
                ))}
              </Rows>
            </Group>
          )}
          <Group title={spender ? "Spend" : "Menu"}>
            {rewards.isLoading && <Loading />}
            {rewards.error && <ErrorBox error={rewards.error} />}
            {rewards.data && !rewards.data.length && (
              <EmptyState icon="redeem" title="No rewards yet" action={isDom && <RowButton onClick={() => setEditing("new")}>Add one</RowButton>} />
            )}
            {!!rewards.data?.length && (
              <Rows>
                {rewards.data.map((r) => {
                  const short = spender && myBalance < r.cost;
                  const sub = [
                    String(r.cost),
                    r.letsOff ? "Gets you out of a consequence" : null,
                    features.chastity && r.lockMinutes ? `Takes ${fmtMinutes(r.lockMinutes)} off the lock` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return isDom ? (
                    <ListRow key={r.id} title={r.title} sub={sub} onClick={() => setEditing(r)} label={`Edit “${r.title}”`} />
                  ) : (
                    <ListRow
                      key={r.id}
                      title={r.title}
                      sub={short ? `${sub} · ${r.cost - myBalance} more` : sub}
                      dim={short}
                      trailing={
                        !short && (
                          <RowButton onClick={() => spend(r)} disabled={redeem.isPending} label={`Spend ${r.cost} points on “${r.title}”`}>
                            Spend
                          </RowButton>
                        )
                      }
                    />
                  );
                })}
              </Rows>
            )}
            {!wide && (
              <div className="mt-2">
                <TextAction onClick={() => setHistoryOpen(true)}>History</TextAction>
              </div>
            )}
          </Group>
        </div>
        {wide && (
          <Group title="History">
            <Rows>{history}</Rows>
          </Group>
        )}
      </div>
      <Panel open={historyOpen} onClose={() => setHistoryOpen(false)} title="History">
        {history}
      </Panel>
      {editing && <RewardEditor reward={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {adjusting && <AdjustPanel open onClose={() => setAdjusting(false)} userId={earner} />}
      {lettingOff && <LetOffDialog reward={lettingOff} onClose={() => setLettingOff(null)} />}
      {askEl}
    </div>
  );
}

/** A spent reward: the Dominant gets "Give it" (and can add a word); the one who spent it sees it waiting. */
function WaitingRow({ e }: { e: LedgerEntry }) {
  const { rel, isDom } = useRel();
  const snack = useSnackbar();
  const mark = useMarkRedeemed(rel.id);
  const [marking, setMarking] = useState(false);
  const sub = (isDom ? `Asked ${ago(e.createdAt)}` : `${-e.delta} spent ${ago(e.createdAt)}`) + (e.consequenceTitle ? ` · out of ${e.consequenceTitle}` : "");
  return (
    <>
      <ListRow
        title={e.note ?? ""}
        sub={sub}
        trailing={
          isDom && (
            <>
              <TextAction onClick={() => setMarking(true)}>Add a word</TextAction>
              <RowButton
                busy={mark.isPending}
                onClick={() => mark.mutate({ id: e.id, note: null }, { onSuccess: () => snack("Given"), onError: (x) => snack(errorMessage(x)) })}
              >
                Give it
              </RowButton>
            </>
          )
        }
      />
      {marking && <RedeemedDialog e={e} onClose={() => setMarking(false)} />}
    </>
  );
}

type Does = "treat" | "letsOff" | "lock";

/**
 * The reward form (board 065) in a Panel: name, points, what it does, then the description. The finished example of a
 * form: fields in `Field`s, one `PrimaryButton`, Delete as a `TextAction` under it behind a `Confirm`.
 */
export function RewardEditor({ reward, onClose }: { reward: Reward | null; onClose(): void }) {
  const { rel, features } = useRel();
  const snack = useSnackbar();
  const save = useSaveLibraryItem(rel.id, "rewards");
  const del = useDeleteLibraryItem(rel.id, "rewards");
  const [ask, askEl] = useAsk();
  const [title, setTitle] = useState(reward?.title ?? "");
  const [cost, setCost] = useState(String(reward?.cost ?? 10));
  const [body, setBody] = useState(reward?.bodyMd ?? "");
  const [does, setDoes] = useState<Does>(reward?.letsOff ? "letsOff" : reward?.lockMinutes ? "lock" : "treat");
  const [lock, setLock] = useState(String(reward?.lockMinutes ?? LOCK_TIME_OPTIONS.find((o) => o.value)?.value ?? ""));
  const dirty = useDirty([title, cost, body, does, lock]);
  const options: { value: Does; label: string }[] = [
    { value: "treat", label: "A treat" },
    { value: "letsOff", label: "Gets out of a consequence" },
    ...(features.chastity || reward?.lockMinutes ? [{ value: "lock" as const, label: "Time off the lock" }] : []),
  ];
  const ok = title.trim() !== "" && cost !== "" && Number(cost) >= 0;
  const submit = () =>
    save.mutate(
      {
        id: reward?.id,
        input: {
          title: title.trim(),
          bodyMd: body,
          cost: Math.max(0, Math.round(Number(cost)) || 0),
          needsApproval: reward?.needsApproval ?? true,
          letsOff: does === "letsOff",
          lockMinutes: does === "lock" ? Number(lock) || null : does === "letsOff" ? (reward?.lockMinutes ?? null) : null,
        },
      },
      { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) },
    );
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={reward ? "Edit reward" : "New reward"}
      footer={
        <>
          <PrimaryButton onClick={submit} disabled={!ok} busy={save.isPending}>
            Save
          </PrimaryButton>
          {reward && (
            <TextAction
              tone="danger"
              onClick={() =>
                ask({ title: `Delete “${reward.title}”?`, action: "Delete", danger: true }, () =>
                  del.mutate(reward.id, { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) }),
                )
              }
            >
              Delete reward
            </TextAction>
          )}
        </>
      }
    >
      <form
        className="contents"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) submit();
        }}
      >
        <Field label="Name">
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Breakfast in bed" />
        </Field>
        <Field label="Points">
          <TextInput type="number" inputMode="numeric" min={0} value={cost} onChange={(e) => setCost(e.target.value)} />
        </Field>
        <Field label="What it does">
          <Chips<Does> label="What it does" value={does} options={options} onChange={setDoes} />
        </Field>
        {does === "lock" && (
          <Field label="Time off the lock">
            <SelectBox value={lock} onChange={setLock}>
              {LOCK_TIME_OPTIONS.filter((o) => o.value).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectBox>
          </Field>
        )}
        <Field label="Description">
          <TextBox value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />
        </Field>
        <button type="submit" hidden />
      </form>
      {askEl}
    </Panel>
  );
}

/** Round 3 Adjust (board 066): a Panel with − and + in fives, the change in big figures, why, and one button. */
export function AdjustPanel({ open, onClose, userId: initial }: { open: boolean; onClose(): void; userId?: string }) {
  const { rel, partners, me, memberName } = useRel();
  const snack = useSnackbar();
  const adjust = useAdjustPoints(rel.id);
  const [userId, setUserId] = useState(initial ?? partners[0]?.userId ?? me.user.id);
  const [delta, setDelta] = useState(25);
  const [note, setNote] = useState("");
  const dirty = useDirty([userId, delta, note]);
  const who = memberName(userId);
  const ok = delta !== 0 && !!note.trim();
  return (
    <Panel dirty={dirty}
      open={open}
      onClose={onClose}
      title={`Adjust ${who}'s points`}
      footer={
        <PrimaryButton
          busy={adjust.isPending}
          disabled={!ok}
          onClick={() =>
            adjust.mutate(
              { userId, delta, note: note.trim() },
              { onSuccess: () => (snack("Points adjusted"), setNote(""), onClose()), onError: (e) => snack(errorMessage(e)) },
            )
          }
        >
          {delta >= 0 ? `Add ${delta}` : `Take ${-delta}`}
        </PrimaryButton>
      }
    >
      {rel.members.length > 2 && (
        <Chips label="Who" value={userId} options={rel.members.map((m) => ({ value: m.userId, label: m.displayName }))} onChange={setUserId} />
      )}
      <div className="flex items-center justify-center gap-6">
        <IconButton icon="remove" label="Five fewer" variant="tonal" onClick={() => setDelta((d) => d - 5)} />
        <span className="min-w-24 text-center font-serif text-stat text-on-surface">{delta > 0 ? `+${delta}` : delta}</span>
        <IconButton icon="add" label="Five more" variant="tonal" onClick={() => setDelta((d) => d + 5)} />
      </div>
      <Field label="Why">
        <TextInput value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Panel>
  );
}
