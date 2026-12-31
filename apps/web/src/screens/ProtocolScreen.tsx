/**
 * One protocol, round 3 (board 074): the rule it spells out above the title, the text, then the times it was broken this
 * month. A Dominant edits it in place (the same page with a close button and Save, as the note editor, board 079).
 */
import { Suspense, lazy, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useDeleteLibraryItem, useLibrary, useRuleLog, useSaveLibraryItem, useTasks } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { Protocol } from "../api/types";
import { ErrorBox, Icon, IconButton, Loading, OverflowMenu, PageHeader, useSnackbar } from "../components/ui";
import { Field, Group, ListRow, RowButton, Rows, SelectBox, useAsk } from "../components/kit";
import { importPage } from "../lib/staleBuild";
import { fmtDate, today } from "../lib/dates";
import { useRel } from "../lib/relationship";
import { useBack } from "../lib/useBack";
import { sortRules } from "../pages/Rules";

const MarkdownEditor = lazy(importPage(() => import("../components/MarkdownEditor").then((m) => ({ default: m.MarkdownEditor }))));

export function ProtocolScreen({ protocolId }: { protocolId: string }) {
  const { rel } = useRel();
  const list = useLibrary(rel.id, "protocols");
  const isNew = protocolId === "new";
  const protocol = list.data?.find((p) => p.id === protocolId);
  if (!isNew && list.isLoading) return <Loading />;
  if (!isNew && list.error) return <ErrorBox error={list.error} onRetry={() => list.refetch()} />;
  if (!isNew && !protocol) return <ErrorBox error="That protocol doesn't exist any more." />;
  return <ProtocolView key={protocolId} protocol={protocol} />;
}

function ProtocolView({ protocol }: { protocol?: Protocol }) {
  const { rel, isDom, features } = useRel();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const rulesQ = useLibrary(rel.id, "rules", features.rules);
  const save = useSaveLibraryItem(rel.id, "protocols");
  const del = useDeleteLibraryItem(rel.id, "protocols");
  const [ask, askEl] = useAsk();
  const rules = features.rules ? sortRules(rulesQ.data ?? []) : [];
  const [editing, setEditing] = useState(!protocol);
  const [form, setForm] = useState({ title: protocol?.title ?? "", bodyMd: protocol?.bodyMd ?? "", ruleId: protocol?.ruleId ?? null });
  const [dirty, setDirty] = useState(false);
  const set = (patch: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setDirty(true);
  };
  const back = useBack(() => void navigate({ to: "/protocols" }));
  const ruleIndex = rules.findIndex((r) => r.id === form.ruleId);

  const submit = () =>
    save.mutate(
      { id: protocol?.id, input: { title: form.title.trim(), bodyMd: form.bodyMd, ...(rules.length || !protocol ? { ruleId: form.ruleId } : {}) } },
      {
        onSuccess: (saved) => {
          setDirty(false);
          setEditing(false);
          snack("Saved");
          if (!protocol && saved?.id) void navigate({ to: "/protocols/$protocolId", params: { protocolId: saved.id }, replace: true });
        },
        onError: (e) => snack(errorMessage(e)),
      },
    );
  const leave = () => {
    const go = () => {
      if (!protocol) return back();
      setForm({ title: protocol.title, bodyMd: protocol.bodyMd, ruleId: protocol.ruleId });
      setDirty(false);
      setEditing(false);
    };
    if (dirty) ask({ title: "Discard your changes?", action: "Discard", danger: true }, go);
    else go();
  };
  const remove = () =>
    protocol &&
    ask({ title: `Delete “${protocol.title}”?`, action: "Delete", danger: true }, () =>
      del.mutate(protocol.id, {
        onSuccess: () => {
          snack("Protocol deleted");
          void navigate({ to: "/protocols", replace: true });
        },
        onError: (e) => snack(errorMessage(e)),
      }),
    );

  if (protocol && !editing) {
    return (
      <div className="pb-6 lg:max-w-3xl">
        <PageHeader
          eyebrow={ruleIndex >= 0 ? `Spells out rule ${ruleIndex + 1}` : undefined}
          title={form.title}
          tools={
            isDom && (
              <>
                <IconButton icon="edit" label="Edit" onClick={() => setEditing(true)} />
                <OverflowMenu items={[{ label: "Delete", icon: "delete", danger: true, onClick: remove }]} />
              </>
            )
          }
        />
        <div className="mx-4 mb-6 text-on-surface md:mx-6 [&_.prose-m3]:py-0 [&_.prose-m3]:text-row">
          {form.bodyMd ? (
            <Suspense fallback={null}>
              <MarkdownEditor value={form.bodyMd} onChange={() => {}} editable={false} bare />
            </Suspense>
          ) : (
            <p className="text-row-sub text-outline">Nothing written yet</p>
          )}
        </div>
        <Broken protocolId={protocol.id} />
        {askEl}
      </div>
    );
  }

  return (
    <div className="pb-6 lg:max-w-3xl">
      <div className="flex items-center gap-2 px-2 pt-3 pb-2 md:px-4 md:pt-6">
        <IconButton icon="close" label={protocol ? "Stop editing" : "Close"} onClick={leave} />
        <div className="flex-1" />
        <RowButton onClick={submit} busy={save.isPending} disabled={!form.title.trim() || (!dirty && !!protocol)}>
          Save
        </RowButton>
      </div>
      <div className="mx-4 flex flex-col gap-5 md:mx-6">
        <input
          value={form.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder="Name it"
          aria-label="Name"
          maxLength={200}
          className="w-full bg-transparent font-serif text-page-title text-on-surface outline-none placeholder:text-outline"
        />
        {rules.length > 0 && (
          <Field label="Spells out">
            <SelectBox value={form.ruleId ?? ""} onChange={(v) => set({ ruleId: v || null })}>
              <option value="">No rule</option>
              {rules.map((r, i) => (
                <option key={r.id} value={r.id}>
                  {i + 1}. {r.title}
                </option>
              ))}
            </SelectBox>
          </Field>
        )}
        <Suspense fallback={<Loading />}>
          <MarkdownEditor value={form.bodyMd} onChange={(bodyMd) => set({ bodyMd })} placeholder="What's expected, and when and how it's done" letters />
        </Suspense>
      </div>
      {askEl}
    </div>
  );
}

/** This protocol's broken-rule entries since the 1st, with the consequence each one got. */
function Broken({ protocolId }: { protocolId: string }) {
  const { rel, features } = useRel();
  const log = useRuleLog(rel.id);
  const tasks = useTasks(rel.id);
  const month = today().slice(0, 7);
  const entries = (log.data ?? []).filter((e) => e.protocolId === protocolId && e.occurredOn.startsWith(month));
  if (!features.rules || !entries.length) return null;
  return (
    <Group title="Broken this month">
      <Rows>
        {entries.map((e) => {
          const consequence = e.consequenceTaskId ? (tasks.data?.find((t) => t.id === e.consequenceTaskId)?.title.toLowerCase() ?? "consequence") : "no consequence";
          return (
            <ListRow
              key={e.id}
              lead={<Icon name={e.consequenceTaskId ? "error" : "indeterminate_check_box"} size={22} className={e.consequenceTaskId ? "text-error" : "text-outline"} />}
              title={fmtDate(e.occurredOn, { weekday: "short", month: "short", day: "numeric" })}
              sub={[e.loggedBy === e.subjectId ? "Owned up" : null, consequence, e.note || null].filter(Boolean).join(" · ")}
            />
          );
        })}
      </Rows>
    </Group>
  );
}
