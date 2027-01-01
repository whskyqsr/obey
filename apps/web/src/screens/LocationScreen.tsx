/**
 * Location, round 3 (boards 096, 097). The places on a map, the curfew row, the places, then what's watched today.
 * Pausing sits behind the header's pause icon. A place opens in a Panel with search, the map and its radius.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { Member, Place, PlaceInput, PlaceSearchResult } from "../api/types";
import { useAskLocation, useCurfew, useDeletePlace, useOccurrences, usePauseLocation, usePlaces, useSavePlace } from "../api/hooks";
import { errorMessage } from "../api/client";
import { usePlaceLookup } from "../components/Location";
import { MAX_RADIUS, MIN_RADIUS, PlaceMap, PlacesMap, fmtRadius, useAddressSearch, useImagery } from "../components/PlaceMap";
import { Icon, IconButton, PageHeader, Spinner, useSnackbar } from "../components/ui";
import { Chips, EmptyState, Field, GhostButton, Group, ListRow, Panel, PrimaryButton, Rows, RowValue, Status, TextAction, TextInput, useAsk, useDirty } from "../components/kit";
import { fmtDateTime, fmtTime, today } from "../lib/dates";
import { useRel } from "../lib/relationship";
import { fmtClock } from "../pages/Curfew";

const stay = (m: number) => (m >= 60 && m % 60 === 0 ? `${m / 60} hr` : `${m} min`);

/** "Weeknights 11:00 PM · Weekends 12:00 AM", or "Every night 10:00 PM". */
export function curfewLine(c: { time: string; weekendTime: string | null }) {
  return c.weekendTime ? `Weeknights ${fmtClock(c.time)} · Weekends ${fmtClock(c.weekendTime)}` : `Every night ${fmtClock(c.time)}`;
}

/** A short word on whether someone's phone can check location, or null when it can. */
function readiness(m: Member): string | null {
  if (m.locationPaused) return m.locationPausedUntil ? `Paused until ${fmtDateTime(m.locationPausedUntil)}` : "Paused";
  if (m.locationStatus === "ready") return null;
  if (m.locationStatus === "foreground_only") return "Only while Fealty is open";
  if (m.locationStatus === "denied" || m.locationStatus === "services_off") return "Location is off on their phone";
  return "Not set up yet";
}

export function LocationScreen() {
  const { rel, me, self, isDom, solo, memberName } = useRel();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const pause = usePauseLocation(rel.id);
  const places = usePlaces(rel.id);
  const placeOf = usePlaceLookup();
  const day = today();
  const occurrences = useOccurrences(rel.id, day, day);
  const curfew = useCurfew(rel.id);
  const ask = useAskLocation(rel.id);
  const [editing, setEditing] = useState<{ place: Place | null } | null>(null);
  const [pausing, setPausing] = useState(false);

  const placeTasks = (occurrences.data ?? []).filter((o) => o.placeId && o.status === "pending");
  const mine = placeTasks.filter((o) => o.assigneeId === me.user.id);
  const others = rel.members.filter((m) => m.userId !== me.user.id);
  const c = curfew.data?.settings?.enabled ? curfew.data.settings : null;
  const onCurfew = !!c && c.assigneeId === me.user.id;
  const ended = rel.endedAt !== null;
  const canEdit = isDom && !ended;
  // A sub (or switch, or someone on their own) carries the phone that checks in; a Dominant only does if a task or curfew names them.
  const watched = !ended && (solo || self?.role !== "dominant" || mine.length > 0 || onCurfew);
  const watchedOthers = others.filter((m) => m.role !== "dominant");
  const paused = !!self?.locationPaused;
  const who = others.map((m) => memberName(m.userId)).join(" and ");

  const subtitle = !watched
    ? undefined
    : paused
      ? `Paused ${self!.locationPausedUntil ? `until ${fmtDateTime(self!.locationPausedUntil)}` : "until you turn it back on"}`
      : self?.locationStatus === "ready"
        ? solo || !who
          ? "Sharing arrivals"
          : `Sharing arrivals with ${who}`
        : "Tap I'm here on Today when you arrive";

  const setPause = (until: string | null | false, msg: string) => {
    setPausing(false);
    pause.mutate(until, { onSuccess: () => snack(msg), onError: (e) => snack(errorMessage(e)) });
  };
  const endOfDay = () => {
    const d = new Date();
    d.setHours(23, 59, 0, 0);
    return d.toISOString();
  };

  const list = places.data ?? [];
  const todays = watched ? mine : placeTasks.filter((o) => o.assigneeId !== me.user.id);
  const notReady = !watched ? watchedOthers.filter((m) => readiness(m)) : [];

  return (
    <div className="pb-6">
      <PageHeader
        title="Location"
        subtitle={subtitle}
        tools={
          watched &&
          (paused ? (
            <IconButton icon="play_arrow" label="Turn location back on" onClick={() => setPause(false, "Location is back on")} />
          ) : (
            <IconButton icon="pause" label="Pause location" onClick={() => setPausing(true)} />
          ))
        }
      />
      <div>
        <div>
          {notReady.length > 0 && (
            <Group>
              <Rows>
                {notReady.map((m) => (
                  <ListRow
                    key={m.userId}
                    title={m.displayName}
                    sub={<Status tone="waiting">{readiness(m)}</Status>}
                    trailing={
                      !m.locationPaused && (
                        <GhostButton
                          busy={ask.isPending}
                          onClick={() => ask.mutate(undefined, { onSuccess: () => snack(`Asked ${m.displayName}`), onError: (e) => snack(errorMessage(e)) })}
                        >
                          Ask
                        </GhostButton>
                      )
                    }
                  />
                ))}
              </Rows>
            </Group>
          )}
          {list.length > 0 && (
            <div className="mx-4 mb-4 overflow-hidden rounded-xl ring-1 ring-outline-variant md:mx-6">
              <PlacesMap places={list} className="h-56 md:h-72" />
            </div>
          )}
          {(c || canEdit) && (
            <Group>
              <Rows>
                <ListRow
                  title="Curfew"
                  sub={c ? `${curfewLine(c)}${others.length > 1 ? ` · ${memberName(c.assigneeId)}` : ""}` : "Off"}
                  onClick={() => void navigate({ to: "/curfew" })}
                />
              </Rows>
            </Group>
          )}
          <Group title="Places">
            {list.length === 0 ? (
              <EmptyState icon="location_on" title="No places yet" />
            ) : (
              <Rows>
                {list.map((p) => (
                  <ListRow
                    key={p.id}
                    title={p.name}
                    sub={fmtRadius(p.radiusM)}
                    onClick={canEdit ? () => setEditing({ place: p }) : undefined}
                    label={`Edit ${p.name}`}
                  />
                ))}
              </Rows>
            )}
            {canEdit && (
              <div className="mt-2 flex justify-center">
                <TextAction onClick={() => setEditing({ place: null })}>+ Add a place</TextAction>
              </div>
            )}
          </Group>
        </div>
        {(watched || watchedOthers.length > 0) && todays.length > 0 && (
          <Group title="Today">
            <Rows>
              {todays.map((o) => (
                <ListRow
                  key={o.id}
                  title={placeOf(o.placeId)?.name ?? "A place"}
                  sub={`${o.title} · by ${fmtTime(o.dueAt)}${o.stayMinutes ? `, stay ${stay(o.stayMinutes)}` : ""}`}
                  trailing={!watched && watchedOthers.length > 1 ? <RowValue>{memberName(o.assigneeId)}</RowValue> : undefined}
                />
              ))}
            </Rows>
          </Group>
        )}
      </div>
      <Panel open={pausing} onClose={() => setPausing(false)} title="Pause location">
        <Rows>
          <ListRow title="For an hour" onClick={() => setPause(new Date(Date.now() + 3_600_000).toISOString(), "Paused for an hour")} />
          <ListRow title="For the rest of today" onClick={() => setPause(endOfDay(), "Paused for the rest of today")} />
          <ListRow title="Until I turn it back on" onClick={() => setPause(null, "Paused until you turn it back on")} />
        </Rows>
        {onCurfew && <p className="text-row-sub text-outline">Curfew still counts: tap I'm home on Today instead.</p>}
      </Panel>
      {editing && <PlacePanel place={editing.place} onClose={() => setEditing(null)} />}
    </div>
  );
}

const NEW_PLACE: PlaceInput = { name: "", address: null, lat: 40.7128, lng: -74.006, radiusM: 150 };

/** Add or change a place (board 097): search, drag the map to the spot, name it, and set how close counts. */
export function PlacePanel({ place, onClose, onSaved }: { place: Place | null; onClose(): void; onSaved?(p: Place): void }) {
  const { rel } = useRel();
  const snack = useSnackbar();
  const save = useSavePlace(rel.id);
  const remove = useDeletePlace(rel.id);
  const [ask, askEl] = useAsk();
  const [draft, setDraft] = useState<PlaceInput>(
    place ? { name: place.name, address: place.address, lat: place.lat, lng: place.lng, radiusM: place.radiusM } : NEW_PLACE,
  );
  const [q, setQ] = useState(place?.address ?? "");
  // The address picked from the list stays in the field without searching for it again.
  const [chosen, setChosen] = useState<string | null>(place?.address ?? null);
  const [view, setView] = useState<"map" | "satellite">("map");
  const dirty = useDirty([draft, q, chosen]);
  const imagery = useImagery(true).data ?? null;
  const { found, state: searching } = useAddressSearch(q, draft, chosen);
  const set = (p: Partial<PlaceInput>) => setDraft((d) => ({ ...d, ...p }));
  const here = (quiet: boolean) =>
    navigator.geolocation?.getCurrentPosition(
      (pos) => set({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => !quiet && snack("Allow location in your browser to use this"),
      { timeout: 10_000 },
    );
  // A new place starts where the Dominant is, when the browser says.
  useEffect(() => {
    if (!place) here(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (f: PlaceSearchResult) => {
    const address = [f.name, f.address].filter(Boolean).join(", ").slice(0, 200);
    set({ lat: f.lat, lng: f.lng, address, name: draft.name || f.name.slice(0, 40) });
    setChosen(address);
    setQ(address);
  };
  const ok = draft.name.trim().length > 0;
  const submit = () =>
    save.mutate(
      { id: place?.id, input: draft },
      {
        onSuccess: (p) => {
          snack(place ? "Place saved" : `${p.name} added`);
          onSaved?.(p);
          onClose();
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  const results = found.length > 0 && q !== chosen;

  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={place ? place.name : "New place"}
      footer={
        <>
          <PrimaryButton onClick={submit} disabled={!ok} busy={save.isPending}>
            Save
          </PrimaryButton>
          {place && (
            <TextAction
              tone="danger"
              onClick={() =>
                ask({ title: `Delete ${place.name}?`, body: place.taskTitles.length ? `Used by ${place.taskTitles.join(", ")}.` : undefined, action: "Delete", danger: true }, () =>
                  remove.mutate(place.id, { onSuccess: () => (snack("Place deleted"), onClose()), onError: (e) => snack(errorMessage(e)) }),
                )
              }
            >
              Delete place
            </TextAction>
          )}
        </>
      }
    >
      <Field label="Search" hint={searching === "failed" ? "Search isn't working right now. Drag the map instead." : searching === "done" && !found.length ? "No matches. Try just the street and city." : undefined}>
        <span className="relative block">
          <TextInput
            name="fealty-place-search"
            autoComplete="off"
            placeholder="An address or business"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), found[0] && pick(found[0]))}
          />
          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-outline">
            {searching === "searching" ? <Spinner size={18} /> : <Icon name="search" size={20} />}
          </span>
        </span>
      </Field>
      {results ? (
        <Rows>
          {found.map((f, i) => (
            <ListRow key={i} title={f.name} sub={f.address} onClick={() => pick(f)} />
          ))}
        </Rows>
      ) : (
        <div className="relative overflow-hidden rounded-xl ring-1 ring-outline-variant">
          <PlaceMap
            lat={draft.lat}
            lng={draft.lng}
            radiusM={draft.radiusM}
            onMove={(p) => set(p)}
            imagery={imagery}
            satellite={view === "satellite"}
            className="h-72"
          />
          {imagery && (
            <div className="absolute top-3 right-3">
              <Chips<"map" | "satellite">
                label="Map or satellite"
                value={view}
                options={[
                  { value: "map", label: "Map" },
                  { value: "satellite", label: "Satellite" },
                ]}
                onChange={setView}
              />
            </div>
          )}
          {/* Esri's terms want its credit always visible while the photos are showing. */}
          {imagery && view === "satellite" && (
            <span className="pointer-events-none absolute right-12 bottom-3 left-3 text-meta text-inverse-on-surface">
              <span className="rounded-md bg-inverse-surface/70 px-1.5 py-0.5">{imagery.attribution}</span>
            </span>
          )}
        </div>
      )}
      <Field label="Name">
        <TextInput value={draft.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} placeholder="Gym, Home, Work" />
      </Field>
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline">
          <span className="flex-1 text-field-label text-on-surface-variant">Radius</span>
          <span className="text-row text-on-surface tabular-nums">{fmtRadius(draft.radiusM)}</span>
        </div>
        <input
          type="range"
          aria-label="Radius"
          min={MIN_RADIUS}
          max={MAX_RADIUS}
          step={50}
          value={draft.radiusM}
          onChange={(e) => set({ radiusM: Number(e.target.value) })}
          className="w-full accent-primary"
        />
      </div>
      <div className="flex justify-center">
        <TextAction onClick={() => here(false)}>Use my location</TextAction>
      </div>
      {askEl}
    </Panel>
  );
}
