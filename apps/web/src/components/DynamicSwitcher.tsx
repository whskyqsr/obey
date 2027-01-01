import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { allFeatures } from "@obey/contracts";
import type { Relationship } from "../api/types";
import { ROLE_LABEL, pastDynamics, relTitle, useRel } from "../lib/relationship";
import { ListRow, Panel, Rows } from "./kit";
import { Avatar } from "./Avatar";
import { Icon, cx } from "./ui";

/** Sections that fill a tab-bar spot, and the switch each needs in the dynamic being switched to. */
const TAB_FEATURE: Record<string, string | null> = {
  "/calendar": null,
  "/more": null,
  "/notes": null,
  "/rewards": "points",
  "/rules": "rules",
  "/protocols": "protocols",
  "/journal": "journal",
  "/limits": "limits",
  "/agreement": "agreement",
  "/scenes": "scenes",
  "/location": "location",
  "/chastity": "chastity",
  "/stats": "stats",
  "/review": "review",
};

/** Switching from a tab keeps you on it, unless the other dynamic has that section off: then Today. */
export function landingAfterSwitch(pathname: string, r: Relationship): string {
  if (!(pathname in TAB_FEATURE)) return "/";
  const feature = TAB_FEATURE[pathname];
  if (!feature) return pathname;
  return (allFeatures(r.features) as unknown as Record<string, boolean>)[feature] ? pathname : "/";
}

/** A dynamic's mark: the partner's picture, or your own in a dynamic nobody has joined yet. */
export function DynamicMark({ rel, size = 40 }: { rel: Relationship; size?: number }) {
  const { me } = useRel();
  const who = rel.members.find((m) => m.userId !== me.user.id) ?? rel.members.find((m) => m.userId === me.user.id);
  if (!who) return null;
  return <Avatar userId={who.userId} name={who.displayName} version={who.avatarVersion ?? null} size={size} />;
}

/** "with Sam", or the dynamic's own name. */
function label(rel: Relationship, myId: string) {
  return rel.name || rel.members.length < 2 ? relTitle(rel, myId) : `with ${relTitle(rel, myId)}`;
}

/** The phone header: "with Sam" whenever there's one other person, whatever the dynamic is called. */
function chipLabel(rel: Relationship, myId: string) {
  const others = rel.members.filter((m) => m.userId !== myId);
  return others.length === 1 ? `with ${others[0]!.displayName}` : label(rel, myId);
}

function subtitle(rel: Relationship, myId: string) {
  const self = rel.members.find((m) => m.userId === myId);
  if (rel.endedAt) return "Ended";
  // On your own you set and do your own tasks, whatever role you picked for when someone joins.
  if (rel.members.length === 1) return "On your own";
  return self ? `You're the ${ROLE_LABEL[self.role]}` : "";
}

/** Every live dynamic, the current one checked, and a way to join or start another. Ended ones are under Settings, Past dynamics. */
function DynamicList({ onPick }: { onPick(): void }) {
  const { me, rel, select } = useRel();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  return (
    <ul className="flex flex-col gap-0.5">
      {me.relationships
        .filter((r) => !r.endedAt || r.id === rel.id)
        .sort((a, b) => Number(b.id === rel.id) - Number(a.id === rel.id))
        .map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => {
                onPick();
                if (r.id !== rel.id) {
                  select(r.id);
                  void navigate({ to: landingAfterSwitch(pathname, r) as "/" });
                }
              }}
              className={cx("state-layer flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left", r.id === rel.id && "bg-surface-container")}
            >
              <DynamicMark rel={r} size={36} />
              <span className="min-w-0 flex-1">
                <span className={cx("block truncate text-label-large", r.endedAt ? "text-on-surface-variant" : "text-on-surface")}>{label(r, me.user.id)}</span>
                <span className="block truncate text-body-small text-on-surface-variant">{subtitle(r, me.user.id)}</span>
              </span>
              {r.id === rel.id && <Icon name="check" className="text-on-surface" />}
            </button>
          </li>
        ))}
      <li>
        <button
          type="button"
          onClick={() => {
            onPick();
            void navigate({ to: "/onboarding" });
          }}
          className="state-layer flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-label-large text-on-surface-variant"
        >
          <span className="flex size-9 items-center justify-center rounded-full border border-dashed border-outline">
            <Icon name="add" size={20} />
          </span>
          Join or start another
        </button>
      </li>
    </ul>
  );
}

/**
 * Where the Fealty mark was: the dynamic in view. With more than one dynamic it opens a list to switch.
 * `inline` expands the list in place (the phone menu); otherwise it pops over (sidebar and rail).
 */
export function DynamicSwitcher({
  compact,
  inline,
  chip,
  hero,
  onSwitched,
}: {
  compact?: boolean;
  inline?: boolean;
  chip?: boolean;
  /** Us: the dynamic's name large beside the people in it, with a line under it. */
  hero?: { title: ReactNode; sub: ReactNode; people: ReactNode };
  onSwitched?(): void;
}) {
  const { me, rel } = useRel();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  // The rail scrolls, so its popover is placed against the window rather than clipped inside it.
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const many = me.relationships.filter((r) => !r.endedAt || r.id === rel.id).length > 1;
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => !inline && !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", click);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", click);
      window.removeEventListener("keydown", key);
    };
  }, [open, inline]);
  const name = label(rel, me.user.id);
  const toggle = () => {
    // Round 3's phone header always opens the list (board 109): it also holds Join or start another and Past dynamics.
    if (chip) return setOpen(true);
    if (!many) return void navigate({ to: "/dynamic" });
    const r = ref.current?.getBoundingClientRect();
    if (r) setAt({ top: r.top, left: r.right + 8 });
    setOpen((o) => !o);
  };

  return (
    <div ref={ref} className={cx("relative", !compact && !chip && "w-full")}>
      {hero ? (
        <button type="button" onClick={toggle} aria-expanded={many ? open : undefined} className="state-layer -mx-2 flex w-[calc(100%+1rem)] items-center gap-4 rounded-lg p-2 text-left">
          {hero.people}
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1">
              <span className="truncate font-serif text-[26px] leading-[30px] text-on-surface">{hero.title}</span>
              <Icon name={many ? "expand_more" : "chevron_right"} size={20} className="shrink-0 text-on-surface-variant" />
            </span>
            <span className="block text-body-small text-on-surface-variant">{hero.sub}</span>
          </span>
        </button>
      ) : chip ? (
        // The phone's header: the partner's picture and the dynamic's name, opening the list below it.
        <button type="button" onClick={toggle} aria-expanded={many ? open : undefined} className="state-layer flex max-w-full items-center gap-2 rounded-full py-1 pr-3 pl-1 text-left">
          <DynamicMark rel={rel} size={36} />
          <span className="truncate text-body-large text-on-surface-variant">{chipLabel(rel, me.user.id)}</span>
          {<Icon name="expand_more" size={18} className="text-on-surface-variant" />}
        </button>
      ) : compact ? (
        <button type="button" onClick={toggle} title={name} aria-expanded={many ? open : undefined} className="state-layer relative rounded-2xl p-1">
          <DynamicMark rel={rel} size={48} />
          {many && (
            <span className="absolute right-0 bottom-0 flex size-5 items-center justify-center rounded-full bg-surface-container-highest text-on-surface-variant ring-2 ring-surface">
              <Icon name="unfold_more" size={14} />
            </span>
          )}
        </button>
      ) : (
        <button type="button" onClick={toggle} aria-expanded={many ? open : undefined} className="state-layer flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left">
          <DynamicMark rel={rel} size={40} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-title-medium text-on-surface">{name}</span>
            <span className="block truncate text-body-small text-on-surface-variant">{subtitle(rel, me.user.id)}</span>
          </span>
          {many && <Icon name={inline && open ? "expand_less" : "unfold_more"} className="text-on-surface-variant" />}
        </button>
      )}
      {open && chip ? (
        <WarmDynamicsPanel onClose={() => setOpen(false)} />
      ) : open &&
        (inline ? (
          <div className="mt-1 mb-2 rounded-3xl bg-surface-container p-1.5">
            <DynamicList onPick={() => (setOpen(false), onSwitched?.())} />
          </div>
        ) : (
          <div
            className={cx("z-50 rounded-lg border border-outline-variant bg-surface-container-lowest p-1.5 shadow-elev-2", compact ? "fixed w-72" : chip || hero ? "absolute top-full left-0 mt-1 w-72" : "mt-1")}
            style={compact && at ? at : undefined}
          >
            <DynamicList onPick={() => setOpen(false)} />
          </div>
        ))}
    </div>
  );
}

/** Round 3 (board 109): every live dynamic, the current one ticked (tap it for Your dynamic), then joining and past ones. */
export function WarmDynamicsPanel({ onClose }: { onClose(): void }) {
  const { me, rel, select } = useRel();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const past = pastDynamics(me);
  const go = (to: "/" | "/dynamic" | "/onboarding" | "/settings/past") => (onClose(), void navigate({ to: to as "/" }));
  return (
    <Panel open onClose={onClose} title="Your dynamics">
      <Rows>
        {me.relationships
          .filter((r) => !r.endedAt || r.id === rel.id)
          .sort((a, b) => Number(b.id === rel.id) - Number(a.id === rel.id))
          .map((r) => {
            const self = r.members.find((m) => m.userId === me.user.id);
            return (
              <ListRow
                key={r.id}
                lead={<DynamicMark rel={r} size={32} />}
                title={relTitle(r, me.user.id)}
                sub={r.endedAt ? "Ended" : r.members.length === 1 ? "On your own" : self ? `You're the ${ROLE_LABEL[self.role]}` : undefined}
                trailing={r.id === rel.id ? <Icon name="check" size={20} className="text-primary" /> : <span />}
                onClick={() => {
                  if (r.id === rel.id) return go("/dynamic");
                  select(r.id);
                  onClose();
                  void navigate({ to: landingAfterSwitch(pathname, r) as "/" });
                }}
              />
            );
          })}
        <ListRow lead={<Icon name="add" size={22} className="text-primary" />} title="Join or start another" trailing={<span />} onClick={() => go("/onboarding")} />
        {past.length > 0 && <ListRow title="Past dynamics" sub={String(past.length)} onClick={() => go("/settings/past")} />}
      </Rows>
    </Panel>
  );
}
