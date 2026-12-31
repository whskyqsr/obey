/**
 * AI access, round 3 (board 116): who has allowed it, the address to give an AI app, the apps connected, and what they
 * did in the last 30 days. Apps reach a dynamic only once everyone in it allows it.
 */
import { useAiAccess, useDisconnectAiApp, useSetAiAccess } from "../api/hooks";
import { errorMessage } from "../api/client";
import { IconButton, PageHeader, useSnackbar } from "../components/ui";
import { Check, Group, ListRow, PrimaryButton, RowValue, Rows, Tile } from "../components/kit";
import { MCP_URL, didWords } from "../pages/AiAccess";
import { fmtDate, fmtTime, localDateOf, today } from "../lib/dates";
import { useRel } from "../lib/relationship";

const when = (iso: string) => (localDateOf(new Date(iso)) === today() ? "today" : fmtDate(localDateOf(new Date(iso)), { month: "short", day: "numeric" }));
const at = (iso: string) => (localDateOf(new Date(iso)) === today() ? fmtTime(iso) : fmtDate(localDateOf(new Date(iso)), { month: "short", day: "numeric" }));

export function AiAccessScreen() {
  const { rel, me, memberName } = useRel();
  const snack = useSnackbar();
  const q = useAiAccess(rel.id);
  const set = useSetAiAccess(rel.id);
  const disconnect = useDisconnectAiApp(rel.id);
  const data = q.data;
  const ended = rel.endedAt !== null;
  const allowed = (id: string) => data?.members.find((m) => m.userId === id)?.allowed ?? rel.members.find((m) => m.userId === id)?.aiAccess ?? false;
  const mine = allowed(me.user.id);
  const who = (id: string) => (id === me.user.id ? "You" : memberName(id));
  const calls = (data?.calls ?? []).filter((c) => c.ok);
  const others = rel.members.filter((m) => m.userId !== me.user.id);

  return (
    <div className="pb-6 md:max-w-2xl">
      <PageHeader title="AI access" />
      <Group>
        <Rows>
          <ListRow
            lead={<Check on={mine} />}
            title="You"
            trailing={<RowValue>{mine ? "Allowed" : "Off"}</RowValue>}
            label={mine ? "Turn off AI access for you" : "Allow AI access for you"}
            onClick={ended && !mine ? undefined : () => set.mutate(!mine, { onError: (e) => snack(errorMessage(e)) })}
          />
          {others.map((m) => (
            <ListRow
              key={m.userId}
              lead={<Check on={allowed(m.userId)} />}
              title={m.displayName}
              trailing={<RowValue>{allowed(m.userId) ? "Allowed" : "Not yet"}</RowValue>}
            />
          ))}
        </Rows>
        <p className="px-1 pt-3 text-row-sub text-outline">
          Apps can connect once {others.length > 1 ? "you all" : "you both"} allow it. Either of you can turn it off.
        </p>
      </Group>

      {!ended && (
        <Group title="Address for AI apps">
          <Tile className="flex items-center gap-2 py-1 pr-1 pl-4">
            <span className="min-w-0 flex-1 truncate text-row text-on-surface">{MCP_URL.replace(/^https?:\/\//, "")}</span>
            <IconButton icon="content_copy" label="Copy address" onClick={() => void navigator.clipboard?.writeText(MCP_URL).then(() => snack("Address copied"))} />
          </Tile>
        </Group>
      )}

      {data && data.apps.length > 0 && (
        <Group title="Connected apps">
          <Rows>
            {data.apps.map((a) => (
              <ListRow
                key={a.id}
                title={a.app}
                sub={`${a.userId === me.user.id ? "" : `${who(a.userId)} · `}Connected ${when(a.connectedAt)}${a.lastUsedAt ? ` · last used ${when(a.lastUsedAt)}` : ""}`}
                trailing={
                  a.userId === me.user.id && (
                    <PrimaryButton
                      busy={disconnect.isPending && disconnect.variables === a.id}
                      onClick={() => disconnect.mutate(a.id, { onSuccess: () => snack(`${a.app} disconnected`), onError: (e) => snack(errorMessage(e)) })}
                    >
                      Disconnect
                    </PrimaryButton>
                  )
                }
              />
            ))}
          </Rows>
        </Group>
      )}

      {data?.reachable && calls.length > 0 && (
        <Group title="Last 30 days">
          <Rows>
            {calls.map((c, i) => (
              <ListRow key={i} title={`${who(c.userId)} ${didWords(c.tool)}`} sub={data.apps.find((a) => a.kind === c.kind)?.app} trailing={<RowValue>{at(c.at)}</RowValue>} />
            ))}
          </Rows>
        </Group>
      )}
    </div>
  );
}
