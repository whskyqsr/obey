import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useCreateInvite, useLeaveRelationship } from "../api/hooks";
import { errorMessage } from "../api/client";
import type { Features, Invite, Member, Role } from "../api/types";
import { Avatar } from "../components/Avatar";
import { SubHeader, Button, Checkbox, Chip, Dialog, Icon, cx, useSnackbar } from "../components/ui";
import { ReportDialog } from "../components/Proof";
import { fmtDateTime } from "../lib/dates";
import { inviteLink } from "../lib/invite";
import { ROLE_LABEL, isCollared, relTitle, useRel } from "../lib/relationship";
import { useBack } from "../lib/useBack";
import { DynamicScreen, HowItWorksScreen } from "../screens/DynamicScreen";

export const FEATURE_ROWS: { key: keyof Features; label: string; help: string }[] = [
  { key: "points", label: "Points and rewards", help: "Tasks earn points that can be spent on rewards." },
  { key: "consequences", label: "Consequences", help: "A list of consequences, and one per task if it's missed." },
  { key: "rules", label: "Rules", help: "A shared list of standing rules." },
  { key: "protocols", label: "Protocols", help: "Exactly what's expected, and when and how it's done." },
  { key: "journal", label: "Journal", help: "Dated entries with a mood." },
  { key: "stats", label: "Stats", help: "How tasks are going: done and missed over time, by weekday and by task." },
  { key: "review", label: "Monthly review", help: "A focus for each month, and a look back on it together at the end." },
  { key: "limits", label: "Limits", help: "A shared list you each rate, from love to hard limit, seen side by side once you've both finished." },
  { key: "agreement", label: "Agreement", help: "One page you both sign: why you're doing this, what each of you will do, limits and safewords." },
  { key: "scenes", label: "Scenes", help: "Log scenes and how each of you felt about them, keep aftercare plans, and check in the day after." },
  {
    key: "chastity",
    label: "Chastity",
    help: "Locks with a set time or until released, a sealed keybox code, asks for a break or release, and consequences and rewards that add or take off time.",
  },
  { key: "location", label: "Location tasks", help: "Tasks done by getting somewhere, like the gym by 6, checked by the sub's phone." },
];

/** "Jake & Kitten": the relationship's own name, or everyone in it with you first. */
export function useDynamicTitle() {
  const { rel, me } = useRel();
  if (rel.name) return rel.name;
  const names = [...rel.members].sort((a, b) => Number(b.userId === me.user.id) - Number(a.userId === me.user.id)).map((m) => m.displayName);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} & ${names.at(-1)}` : `${names[0]} (waiting for a partner)`;
}

export const Label = ({ children, id }: { children: ReactNode; id?: string }) => (
  <h2 id={id} className="scroll-mt-4 pt-8 pb-1 eyebrow">
    {children}
  </h2>
);
/** Rows between hairlines, as in the mockups. */
export const Group = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col divide-y divide-outline-variant border-b border-outline-variant">{children}</div>
);

export function Row({
  leading,
  headline,
  supporting,
  trailing,
  onClick,
}: {
  leading?: ReactNode;
  headline: ReactNode;
  supporting?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cx("flex min-h-16 w-full items-center gap-4 py-3.5 text-left", onClick && "state-layer state-row")}
    >
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block text-body-large text-on-surface md:text-[17px]">{headline}</span>
        {supporting && <span className="block text-body-medium text-on-surface-variant">{supporting}</span>}
      </span>
      {trailing}
    </Comp>
  );
}

/** Everything about the relationship itself: who's in it, inviting and how it works. */
export function DynamicPage() {
  return <DynamicScreen />;
}

/** Who's in it, inviting, other dynamics, and leaving or blocking. Opened from Your dynamic. */
export function PeoplePage() {
  const { me, rel, select } = useRel();
  const navigate = useNavigate();
  const back = useBack(() => navigate({ to: "/dynamic" }));
  const [invite, setInvite] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<{ target: Member | null } | null>(null);
  const ended = rel.endedAt !== null;
  const others = rel.members.filter((m) => m.userId !== me.user.id);
  return (
    <div className="flex flex-col pb-10">
      <div className={cx("w-full")}><SubHeader title="People" back="Your dynamic" onBack={back} /></div>
      <div className={cx("w-full px-4 md:px-6")}>
        <Group>
          {rel.members.map((m) => (
            <Row
              key={m.userId}
              leading={<Avatar userId={m.userId} name={m.displayName} version={m.avatarVersion} size={44} serif collared={isCollared(rel, m.userId)} />}
              headline={m.displayName}
              supporting={m.userId === me.user.id ? `${ROLE_LABEL[m.role]} · you` : ROLE_LABEL[m.role]}
              trailing={
                m.userId !== me.user.id && (
                  <button type="button" onClick={() => setReporting(m.userId)} className="state-layer rounded-sm px-1 py-1 text-body-large text-primary">
                    Report
                  </button>
                )
              }
            />
          ))}
        </Group>
        {!ended && (
          <Button variant="outlined" icon="person_add" className="mt-5 h-14! w-full" onClick={() => setInvite(true)}>
            Invite someone
          </Button>
        )}

        <Label>Other dynamics</Label>
        <Group>
          {me.relationships
            .filter((r) => r.id !== rel.id && !r.endedAt)
            .map((r) => (
              <Row
                key={r.id}
                headline={relTitle(r, me.user.id)}
                trailing={<Icon name="chevron_right" className="text-on-surface-variant" />}
                onClick={() => {
                  select(r.id);
                  void navigate({ to: "/" });
                }}
              />
            ))}
          <button type="button" onClick={() => void navigate({ to: "/onboarding" })} className="state-layer state-row py-3.5 text-left text-body-large text-primary">
            Join or start another
          </button>
        </Group>

        <Label>{ended ? "Blocking" : "Leaving"}</Label>
        <p className="pt-1 text-body-large text-on-surface-variant">
          {ended
            ? "Blocking stops them pairing with you again."
            : "Leaving or blocking ends this dynamic for everyone in it. You each keep a read-only copy. Proof photos are deleted."}
        </p>
        <div className="mt-4 flex gap-3">
          {!ended && (
            <Button variant="outlined" onClick={() => setLeaving({ target: null })}>
              Leave
            </Button>
          )}
          {others.map((m) => (
            <Button key={m.userId} variant="outlined" className="border-error! text-error" onClick={() => setLeaving({ target: m })}>
              {others.length > 1 ? `Block ${m.displayName}` : "Block"}
            </Button>
          ))}
        </div>
      </div>
      {reporting && <ReportDialog subjectId={reporting} onClose={() => setReporting(null)} />}
      {leaving && <LeaveDialog target={leaving.target} onClose={() => setLeaving(null)} />}
      <InviteSheet open={invite} onClose={() => setInvite(false)} />
    </div>
  );
}

/**
 * Leaving ends the dynamic for both (Jake's "archive for both"). Blocking one person does the same and stops that
 * person pairing with you again; it still works on a dynamic that already ended.
 */
function LeaveDialog({ target, onClose }: { target: Member | null; onClose(): void }) {
  const { rel, partners } = useRel();
  const snack = useSnackbar();
  const leave = useLeaveRelationship(rel.id);
  const [block, setBlock] = useState<string[]>(target ? [target.userId] : []);
  const ended = rel.endedAt !== null;
  const toggle = (id: string, on: boolean) => setBlock((b) => (on ? [...b, id] : b.filter((x) => x !== id)));
  return (
    <Dialog
      open
      onClose={onClose}
      title={target ? (ended ? `Block ${target.displayName}?` : `Block ${target.displayName} and end this dynamic?`) : "Leave this dynamic?"}
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            busy={leave.isPending}
            onClick={() =>
              leave.mutate(block, {
                onSuccess: () => {
                  onClose();
                  snack(target ? `Blocked ${target.displayName}` : "You left the dynamic");
                },
                onError: (e) => snack(errorMessage(e)),
              })
            }
          >
            {target ? "Block" : "Leave"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {!ended && (
          <p>
            This ends the dynamic for everyone in it. You each keep a read-only copy of its tasks, notes and history. Open tasks and requests are cancelled, and
            proof photos are deleted.
          </p>
        )}
        {target ? (
          <p>{target.displayName} won't be able to pair with you again. They aren't told you blocked them.</p>
        ) : (
          partners.map((p) => (
            <Checkbox
              key={p.userId}
              checked={block.includes(p.userId)}
              onChange={(on) => toggle(p.userId, on)}
              label={`Also block ${p.displayName}, so they can't pair with you again`}
            />
          ))
        )}
      </div>
    </Dialog>
  );
}

/** Pick what they'll join as, then copy or share a link. */
export function InviteSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const { rel, self } = useRel();
  const snack = useSnackbar();
  const create = useCreateInvite(rel.id);
  // A Dominant usually invites a submissive and the other way round; a Switch leaves it open.
  const [role, setRole] = useState<Role | null>(self?.role === "dominant" ? "submissive" : self?.role === "submissive" ? "dominant" : null);
  const [invite, setInvite] = useState<Invite | null>(null);
  useEffect(() => {
    if (open) setInvite(null);
  }, [open, role]);
  const link = invite && inviteLink(invite.code);
  const choices: { value: Role | null; label: string }[] = [
    { value: "submissive", label: ROLE_LABEL.submissive },
    { value: "dominant", label: ROLE_LABEL.dominant },
    { value: "switch", label: ROLE_LABEL.switch },
    { value: null, label: "Let them choose" },
  ];
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Invite someone"
      actions={
        link ? (
          <>
            <Button
              variant="outlined"
              icon="content_copy"
              onClick={() =>
                navigator.clipboard?.writeText(link).then(
                  () => snack("Link copied"),
                  () => snack("Couldn't copy"),
                )
              }
            >
              Copy
            </Button>
            {"share" in navigator && (
              <Button icon="share" onClick={() => navigator.share({ title: "Join me on Fealty", url: link }).catch(() => {})}>
                Share
              </Button>
            )}
          </>
        ) : (
          <>
            <Button variant="text" onClick={onClose}>
              Cancel
            </Button>
            <Button
              icon="add_link"
              busy={create.isPending}
              onClick={() => create.mutate(role, { onSuccess: setInvite, onError: (e) => snack(errorMessage(e)) })}
            >
              Create link
            </Button>
          </>
        )
      }
    >
      <p className="mb-5">They open the link, sign in or create an account, and accept.</p>
      <div className="mb-2 text-label-large">They'll join as</div>
      <div className="mb-5 flex flex-wrap gap-2">
        {choices.map((c) => (
          <Chip key={c.label} selected={role === c.value} onClick={() => setRole(c.value)}>
            {c.label}
          </Chip>
        ))}
      </div>
      {invite && link && (
        <>
          <div className="flex items-center gap-3 rounded-md bg-surface px-4 py-3">
            <Icon name="link" className="text-on-surface-variant" />
            <span className="min-w-0 flex-1 text-body-large break-all text-on-surface">{link.replace(/^https?:\/\//, "")}</span>
          </div>
          <div className="mt-2 text-body-small">
            Works once · code {invite.code} · expires {fmtDateTime(invite.expiresAt)}
          </div>
        </>
      )}
    </Dialog>
  );
}

export function HowItWorksPage() {
  return <HowItWorksScreen />;
}

