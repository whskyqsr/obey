import { Link } from "@tanstack/react-router";
import { W_SETTINGS, useWarmSections } from "../components/WarmShell";
import { Icon, PageHeader } from "../components/ui";
import { useMenu } from "../lib/menu";
import { useCounts } from "./Us";

/** A card of rows: icon, name, a short status on the right, and a chevron (round 3, mockup 070). */
function Row({ to, icon, label, value, sub }: { to: string; icon: string; label: string; value?: string; sub?: string }) {
  return (
    <li className="border-b border-outline-variant last:border-b-0">
      <Link to={to} className="state-layer -mx-3.5 flex min-h-14 items-center gap-3.5 px-3.5 py-3 outline-none">
        <Icon name={icon} size={22} className="shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] text-on-surface">{label}</span>
          {sub && <span className="block text-[12px] text-outline">{sub}</span>}
        </span>
        {value && <span className="shrink-0 text-[13px] text-outline">{value}</span>}
        <Icon name="chevron_right" size={20} className="shrink-0 text-outline" />
      </Link>
    </li>
  );
}

/** More: every section the other tabs don't hold, then Settings on its own. */
export function MorePage() {
  // All tasks leads the list, as on boards 070–071.
  const sections = useWarmSections();
  const counts = useCounts(sections);
  const menu = useMenu();
  return (
    <>
      <PageHeader title="More" />
      <div className="px-4 pb-8 md:px-6">
        <ul className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest px-3.5">
          {sections.map((d) => (
            <Row key={d.to} to={d.to} icon={d.icon} label={d.label} value={counts[d.to]} />
          ))}
        </ul>
        <ul className="mt-6 overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest px-3.5">
          <Row to={W_SETTINGS.to} icon={W_SETTINGS.icon} label="Settings" sub="You, your dynamic, notifications, app" />
        </ul>
        {menu?.invite && (
          <button type="button" onClick={menu.invite} className="mt-4 flex h-12 items-center gap-3 text-label-large text-primary">
            <Icon name="person_add" size={20} />
            Invite a partner
          </button>
        )}
      </div>
    </>
  );
}
