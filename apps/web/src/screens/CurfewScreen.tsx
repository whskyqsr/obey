/**
 * Curfew, round 3 (board 098): the nights' times, points and what happens if it's broken, then the last seven nights.
 * A Dominant edits it; everyone else sees what it is.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { Curfew, CurfewInput } from "../api/types";
import { useCurfew, useLibrary, usePlaces, useSaveCurfew } from "../api/hooks";
import { errorMessage } from "../api/client";
import { ErrorBox, Icon, Loading, PageHeader, cx, useSnackbar } from "../components/ui";
import { EmptyState, Field, Group, ListRow, PrimaryButton, Rows, RowValue, SelectBox, SwitchRow, SwitchRows, TextAction, TextInput } from "../components/kit";
import { browserTimeZone } from "../lib/dates";
import { useRel } from "../lib/relationship";
import { fmtClock } from "../pages/Curfew";

const num = (v: string) => (v === "" ? 0 : Math.max(0, Math.trunc(Number(v)) || 0));

export function CurfewScreen() {
  const { rel, isDom, me, features, memberName } = useRel();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const curfew = useCurfew(rel.id);
  const places = usePlaces(rel.id);
  const consequences = useLibrary(rel.id, "consequences");
  const save = useSaveCurfew(rel.id);
  const canEdit = isDom && rel.endedAt === null;
  const subs = rel.members.filter((m) => m.userId !== me.user.id && m.role !== "dominant");
  const [form, setForm] = useState<CurfewInput | null>(null);

  useEffect(() => {
    if (form || !curfew.data || !places.data) return;
    const home = places.data.find((p) => /home/i.test(p.name)) ?? places.data[0];
    setForm(
      curfew.data.settings ?? {
        enabled: false,
        assigneeId: subs[0]?.userId ?? "",
        placeId: home?.id ?? "",
        time: "22:00",
        weekendTime: null,
        until: "06:00",
        points: 0,
        missPenalty: 0,
        consequenceId: null,
        timezone: browserTimeZone(),
        reportHome: false,
      },
    );
  }, [curfew.data, places.data, form, subs]);

  const header = <PageHeader title="Curfew" />;
  if (curfew.error || places.error)
    return (
      <div className="pb-6">
        {header}
        <ErrorBox error={curfew.error ?? places.error} onRetry={() => (curfew.refetch(), places.refetch())} />
      </div>
    );
  if (!form || !curfew.data)
    return (
      <div className="pb-6">
        {header}
        <Loading />
      </div>
    );

  const saved = curfew.data.settings;
  const nights = <LastNights recent={curfew.data.recent} />;

  if (!canEdit) {
    const home = places.data?.find((p) => p.id === saved?.placeId);
    return (
      <div className="pb-6 md:max-w-xl">
        {header}
        {saved?.enabled ? (
          <>
            <Group>
              <Rows>
                <ListRow title="Weeknights" trailing={<RowValue>{fmtClock(saved.time)}</RowValue>} />
                <ListRow title="Weekends" trailing={<RowValue>{fmtClock(saved.weekendTime ?? saved.time)}</RowValue>} />
                <ListRow title="Stay in until" trailing={<RowValue>{fmtClock(saved.until)}</RowValue>} />
                <ListRow title="At" trailing={<RowValue>{home?.name ?? "Home"}</RowValue>} />
                {features.points && saved.points > 0 && <ListRow title="Points for a kept night" trailing={<RowValue>{saved.points}</RowValue>} />}
              </Rows>
            </Group>
            {nights}
          </>
        ) : (
          <Group>
            <EmptyState icon="bedtime" title="No curfew" />
          </Group>
        )}
      </div>
    );
  }

  if (!places.data?.length)
    return (
      <div className="pb-6 md:max-w-xl">
        {header}
        <Group>
          <EmptyState
            icon="home"
            title="Add Home first"
            action={<TextAction onClick={() => void navigate({ to: "/location" })}>Add a place</TextAction>}
          />
        </Group>
      </div>
    );

  const set = (patch: Partial<CurfewInput>) => setForm({ ...form, ...patch });
  const who = memberName(form.assigneeId);
  const dirty = JSON.stringify(saved ?? null) !== JSON.stringify({ ...form, enabled: true });
  const submit = (next: CurfewInput) =>
    save.mutate(next, {
      onSuccess: () => snack(next.enabled ? (saved?.enabled ? "Curfew saved" : "Curfew is on") : "Curfew is off"),
      onError: (e) => snack(errorMessage(e)),
    });
  const weekend = form.weekendTime ?? form.time;

  return (
    <div className="pb-6 md:max-w-xl">
      {header}
      <div className="mx-4 mb-6 flex flex-col gap-5 md:mx-6">
        {subs.length > 1 && (
          <Field label="Who">
            <SelectBox value={form.assigneeId} onChange={(assigneeId) => set({ assigneeId })}>
              {subs.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.displayName}
                </option>
              ))}
            </SelectBox>
          </Field>
        )}
        <Field label="Weeknights">
          <TextInput type="time" value={form.time} onChange={(e) => e.target.value && set({ time: e.target.value, weekendTime: form.weekendTime ?? null })} />
        </Field>
        <Field label="Weekends">
          <TextInput type="time" value={weekend} onChange={(e) => e.target.value && set({ weekendTime: e.target.value === form.time ? null : e.target.value })} />
        </Field>
        <Field label="Stay in until">
          <TextInput type="time" value={form.until} onChange={(e) => e.target.value && set({ until: e.target.value })} />
        </Field>
        <Field label="At">
          <SelectBox value={form.placeId} onChange={(placeId) => set({ placeId })}>
            {places.data.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectBox>
        </Field>
        {features.points && (
          <>
            <Field label="Points for a kept night">
              <TextInput type="number" inputMode="numeric" min={0} value={form.points} onChange={(e) => set({ points: num(e.target.value) })} />
            </Field>
            <Field label="Points lost if it's broken">
              <TextInput type="number" inputMode="numeric" min={0} value={form.missPenalty} onChange={(e) => set({ missPenalty: num(e.target.value) })} />
            </Field>
          </>
        )}
        {features.consequences && (
          <Field label="If it's broken">
            <SelectBox value={form.consequenceId ?? ""} onChange={(v) => set({ consequenceId: v || null })}>
              <option value="">No consequence</option>
              {consequences.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </SelectBox>
          </Field>
        )}
        {who !== "You" && subs.length > 0 && (
          <SwitchRows>
            <SwitchRow label={`${who} tells you they're home`} checked={form.reportHome} onChange={(reportHome) => set({ reportHome })} />
          </SwitchRows>
        )}
        {!subs.length && <p className="text-row-sub text-outline">Curfew is for a submissive. Invite them first.</p>}
        <PrimaryButton
          busy={save.isPending}
          disabled={!form.placeId || !form.assigneeId || (saved?.enabled && !dirty)}
          onClick={() => submit({ ...form, enabled: true })}
        >
          {saved?.enabled ? "Save" : "Turn on curfew"}
        </PrimaryButton>
        {saved?.enabled && (
          <div className="-mt-3 flex justify-center">
            <TextAction tone="danger" onClick={() => submit({ ...form, enabled: false })}>
              Turn curfew off
            </TextAction>
          </div>
        )}
      </div>
      {saved?.enabled && nights}
    </div>
  );
}

const DAY = ["S", "M", "T", "W", "T", "F", "S"];

/** The last seven nights as boxes: ticked when kept, ! when broken, empty while under way or excused. */
function LastNights({ recent }: { recent: Curfew["recent"] }) {
  if (!recent.length) return null;
  return (
    <Group title="Last 7 nights">
      <div className="flex gap-3 px-1">
        {recent.map((n) => {
          // A night just after midnight belongs to the evening before.
          const d = new Date(n.dueAt);
          if (d.getHours() < 12) d.setDate(d.getDate() - 1);
          const kept = n.status === "completed";
          const broken = n.status === "missed";
          return (
            <div key={n.dueAt} className="flex flex-1 flex-col items-center gap-1" title={d.toLocaleDateString(undefined, { weekday: "long" })}>
              <span
                className={cx(
                  "flex size-6 items-center justify-center rounded-sm",
                  kept ? "bg-primary text-on-primary" : broken ? "bg-error text-on-error" : "border border-outline-strong",
                )}
              >
                {kept && <Icon name="check" size={16} />}
                {broken && <Icon name="priority_high" size={16} />}
              </span>
              <span className="text-meta text-outline">{DAY[d.getDay()]}</span>
            </div>
          );
        })}
      </div>
    </Group>
  );
}
