/**
 * Rules and Protocols, round 3 (boards 072, 073, 077). One page with a header toggle between the numbered rules and the
 * protocols' full text. A Dominant taps a rule to edit it in a Panel, and reorders from "Reorder".
 */
import { Suspense, lazy, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useDeleteLibraryItem, useLibrary, useReorder, useRuleLog, useSaveLibraryItem } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { Protocol, Rule } from "../api/types";
import { ErrorBox, Icon, IconButton, Loading, PageHeader, useSnackbar } from "../components/ui";
import { Chips, EmptyState, Field, Group, ListRow, Panel, PrimaryButton, RowButton, RowValue, Rows, TextAction, TextBox, TextInput, ViewToggle, useAsk, useDirty } from "../components/kit";
import { SortableList } from "../components/SortableList";
import { importPage } from "../lib/staleBuild";
import { useOpenOnNew } from "../lib/newParam";
import { useRel } from "../lib/relationship";
import { today } from "../lib/dates";
import { sortRules } from "../pages/Rules";

const MarkdownEditor = lazy(importPage(() => import("../components/MarkdownEditor").then((m) => ({ default: m.MarkdownEditor }))));

type View = "rules" | "protocols";
const VIEWS: [{ id: View; icon: string; label: string }, { id: View; icon: string; label: string }] = [
  { id: "rules", icon: "gavel", label: "Rules" },
  { id: "protocols", icon: "assignment", label: "Protocols" },
];

/** The header's icons: the broken-rules log, then the switch to the other view when both are on. */
function Tools({ view }: { view: View }) {
  const { features } = useRel();
  const navigate = useNavigate();
  return (
    <>
      {view === "rules" && <IconButton icon="assignment_late" label="Broken rules" onClick={() => void navigate({ to: "/rule-log" })} />}
      {features.rules && features.protocols && (
        <ViewToggle<View> value={view} views={VIEWS} onChange={(v) => void navigate({ to: v === "rules" ? "/rules" : "/protocols", replace: true })} />
      )}
    </>
  );
}

export function RulesScreen() {
  const { rel, isDom, features } = useRel();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const list = useLibrary(rel.id, "rules");
  const reorder = useReorder(rel.id, "rules");
  const protocolsQ = useLibrary(rel.id, "protocols", features.protocols);
  const log = useRuleLog(rel.id);
  const [editing, setEditing] = useState<Rule | "new" | null>(null);
  useOpenOnNew(() => setEditing("new"), isDom);
  const [category, setCategory] = useState("");
  const [sorting, setSorting] = useState(false);

  const rules = useMemo(() => sortRules(list.data ?? []), [list.data]);
  const number = useMemo(() => new Map(rules.map((r, i) => [r.id, i + 1])), [rules]);
  const categories = useMemo(() => [...new Set(rules.map((r) => r.category).filter((c): c is string => !!c))].sort(), [rules]);
  const shown = rules.filter((r) => !category || r.category === category);
  const protocolsByRule = useMemo(() => {
    const m = new Map<string, Protocol[]>();
    for (const p of sortRules(protocolsQ.data ?? [])) if (p.ruleId) m.set(p.ruleId, [...(m.get(p.ruleId) ?? []), p]);
    return m;
  }, [protocolsQ.data]);
  const month = today().slice(0, 7);
  const brokenThisMonth = (log.data ?? []).filter((e) => e.occurredOn.startsWith(month)).length;

  return (
    <div className="pb-6">
      <PageHeader title={sorting ? "Reorder rules" : "Rules"} tools={!sorting && <Tools view="rules" />} actions={sorting && <RowButton onClick={() => setSorting(false)}>Done</RowButton>} />
      {categories.length > 0 && !sorting && (
        <div className="mx-4 mb-4 md:mx-6">
          <Chips label="Category" value={category} options={[{ value: "", label: "All" }, ...categories.map((c) => ({ value: c, label: c }))]} onChange={setCategory} />
        </div>
      )}
      <Group>
        {list.isLoading && <Loading />}
        {list.error && <ErrorBox error={list.error} onRetry={() => list.refetch()} />}
        {list.data && !list.data.length && (
          <EmptyState icon="gavel" title="No rules yet" action={isDom && <RowButton onClick={() => setEditing("new")}>Add one</RowButton>} />
        )}
        {shown.length > 0 && (
          // Board 072: the rules sit on the page as a numbered list, not in a card.
          <div className="-mx-1 [&>li]:border-b [&>li]:border-outline-variant [&>li:last-child]:border-b-0">
            <SortableList items={sorting ? rules : shown} enabled={sorting} onReorder={(next) => reorder.mutate(next, { onError: (e) => snack(errorMessage(e)) })}>
              {(r, _i, handle) => (
                <RuleRow
                  rule={r}
                  n={number.get(r.id) ?? 0}
                  handle={handle}
                  protocols={features.protocols && !sorting ? (protocolsByRule.get(r.id) ?? []) : []}
                  onEdit={isDom && !sorting ? () => setEditing(r) : undefined}
                  showCategory={!category}
                />
              )}
            </SortableList>
          </div>
        )}
        {isDom && !sorting && rules.length > 0 && (
          <div className="mt-2 flex gap-4">
            <TextAction onClick={() => setEditing("new")}>Add a rule</TextAction>
            {rules.length > 1 && <TextAction onClick={() => (setCategory(""), setSorting(true))}>Reorder</TextAction>}
          </div>
        )}
      </Group>
      {!sorting && rules.length > 0 && (
        <Group>
          <Rows>
            <ListRow
              lead={<Icon name="assignment_late" size={22} />}
              title="Broken this month"
              trailing={<RowValue>{brokenThisMonth}</RowValue>}
              chevron
              onClick={() => void navigate({ to: "/rule-log" })}
            />
          </Rows>
        </Group>
      )}
      {editing && <RuleEditor rule={editing === "new" ? null : editing} defaultCategory={category} onClose={() => setEditing(null)} />}
    </div>
  );
}

function RuleRow({
  rule,
  n,
  handle,
  protocols,
  onEdit,
  showCategory,
}: {
  rule: Rule;
  n: number;
  handle: React.ReactNode;
  protocols: Protocol[];
  onEdit?: () => void;
  showCategory: boolean;
}) {
  const navigate = useNavigate();
  const body = (
    <>
      <span className="w-6 shrink-0 pt-0.5 font-serif text-row text-primary tabular-nums">{n}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-row text-on-surface">{rule.title}</span>
        {(rule.bodyMd || (showCategory && rule.category)) && (
          <span className="block text-row-sub whitespace-pre-wrap text-outline">{[showCategory ? rule.category : null, rule.bodyMd || null].filter(Boolean).join(" · ")}</span>
        )}
      </span>
    </>
  );
  return (
    <div className="flex items-start gap-1">
      {handle && <span className="pt-2">{handle}</span>}
      <div className="min-w-0 flex-1 py-3">
        {onEdit ? (
          <button type="button" onClick={onEdit} aria-label={`Edit rule ${n}`} className="state-layer -mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-md px-2 text-left">
            {body}
          </button>
        ) : (
          <div className="flex items-start gap-3">{body}</div>
        )}
        {protocols.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => void navigate({ to: "/protocols/$protocolId", params: { protocolId: p.id } })}
            className="state-layer mt-1 ml-9 flex items-center gap-1.5 rounded-md text-row-sub text-outline"
          >
            <Icon name="assignment" size={16} />
            Protocol: <span className="font-semibold text-primary">{p.title}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The rule form in a Panel: the rule, its details and a category. */
function RuleEditor({ rule, defaultCategory, onClose }: { rule: Rule | null; defaultCategory: string; onClose(): void }) {
  const { rel } = useRel();
  const snack = useSnackbar();
  const save = useSaveLibraryItem(rel.id, "rules");
  const del = useDeleteLibraryItem(rel.id, "rules");
  const [ask, askEl] = useAsk();
  const [title, setTitle] = useState(rule?.title ?? "");
  const [body, setBody] = useState(rule?.bodyMd ?? "");
  const [category, setCategory] = useState(rule?.category ?? defaultCategory);
  const dirty = useDirty([title, body, category]);
  const ok = title.trim() !== "";
  const submit = () =>
    save.mutate(
      { id: rule?.id, input: { title: title.trim(), bodyMd: body, category: category.trim() || null } },
      { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) },
    );
  return (
    <Panel dirty={dirty}
      open
      onClose={onClose}
      title={rule ? "Edit rule" : "New rule"}
      footer={
        <>
          <PrimaryButton onClick={submit} disabled={!ok} busy={save.isPending}>
            Save
          </PrimaryButton>
          {rule && (
            <TextAction
              tone="danger"
              onClick={() =>
                ask({ title: `Delete “${rule.title}”?`, action: "Delete", danger: true }, () =>
                  del.mutate(rule.id, { onSuccess: onClose, onError: (e) => snack(errorMessage(e)) }),
                )
              }
            >
              Delete rule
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
        <Field label="Rule">
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Phone down at dinner" />
        </Field>
        <Field label="Details">
          <TextBox value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />
        </Field>
        <Field label="Category">
          <TextInput value={category} onChange={(e) => setCategory(e.target.value)} maxLength={60} placeholder="Speech, conduct, health" />
        </Field>
        <button type="submit" hidden />
      </form>
      {askEl}
    </Panel>
  );
}

/** Protocols (board 073): each one in full, with the rule it spells out above the text. Tap to open it. */
export function ProtocolsScreen() {
  const { rel, isDom, features } = useRel();
  const navigate = useNavigate();
  const snack = useSnackbar();
  const list = useLibrary(rel.id, "protocols");
  const rulesQ = useLibrary(rel.id, "rules", features.rules);
  const reorder = useReorder(rel.id, "protocols");
  const [sorting, setSorting] = useState(false);
  const protocols = useMemo(() => sortRules(list.data ?? []), [list.data]);
  const rules = useMemo(() => (features.rules ? sortRules(rulesQ.data ?? []) : []), [rulesQ.data, features.rules]);
  const ruleLabel = (id: string | null) => {
    const i = rules.findIndex((r) => r.id === id);
    return i < 0 ? null : `Rule ${i + 1} · ${rules[i]!.title}`;
  };
  const open = (protocolId: string) => void navigate({ to: "/protocols/$protocolId", params: { protocolId } });
  useOpenOnNew(() => open("new"), isDom);

  return (
    <div className="pb-6">
      <PageHeader title={sorting ? "Reorder protocols" : "Protocols"} tools={!sorting && <Tools view="protocols" />} actions={sorting && <RowButton onClick={() => setSorting(false)}>Done</RowButton>} />
      <Group>
        {list.isLoading && <Loading />}
        {list.error && <ErrorBox error={list.error} onRetry={() => list.refetch()} />}
        {list.data && !list.data.length && (
          <EmptyState icon="assignment" title="No protocols yet" action={isDom && <RowButton onClick={() => open("new")}>Add one</RowButton>} />
        )}
        {sorting ? (
          <Rows>
            <SortableList items={protocols} enabled onReorder={(next) => reorder.mutate(next, { onError: (e) => snack(errorMessage(e)) })}>
              {(p, _i, handle) => (
                <div className="flex items-center gap-1">
                  {handle}
                  <ListRow title={p.title} sub={ruleLabel(p.ruleId)} />
                </div>
              )}
            </SortableList>
          </Rows>
        ) : (
          <div className="flex flex-col gap-3">
            {protocols.map((p) => {
              const rule = ruleLabel(p.ruleId);
              return (
                <Rows key={p.id}>
                  <button type="button" onClick={() => open(p.id)} className="state-layer -mx-4 block w-[calc(100%+2rem)] px-4 py-4 text-left">
                    <span className="block font-serif text-panel-title text-on-surface">{p.title}</span>
                    {rule && <span className="block truncate text-row-sub text-outline">{rule}</span>}
                    {p.bodyMd && (
                      <span className="mt-2 block text-on-surface [&_.prose-m3]:py-0 [&_.prose-m3]:text-row [&_.prose-m3>*:last-child]:mb-0">
                        <Suspense fallback={null}>
                          <MarkdownEditor value={p.bodyMd} onChange={() => {}} editable={false} bare />
                        </Suspense>
                      </span>
                    )}
                  </button>
                </Rows>
              );
            })}
          </div>
        )}
        {isDom && !sorting && protocols.length > 1 && (
          <div className="mt-2 flex gap-4">
            <TextAction onClick={() => open("new")}>Add a protocol</TextAction>
            <TextAction onClick={() => setSorting(true)}>Reorder</TextAction>
          </div>
        )}
      </Group>
    </div>
  );
}
