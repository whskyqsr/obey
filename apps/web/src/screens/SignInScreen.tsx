/**
 * Sign-in, round 3 (boards 001, 002, 009): the name and tagline, Google first, then email and password; the "check your
 * email" page for new email accounts; and an invite to accept. Each is a plain page with no tab bar.
 */
import { useEffect, useState, type ReactNode } from "react";
import { FIREBASE_ENABLED, API_URL } from "../env";
import {
  UUID_RE,
  authErrorMessage,
  createAccount,
  refreshVerification,
  resendVerification,
  signInDev,
  signInWithEmail,
  signInWithGoogle,
  signOut,
} from "../auth/session";
import { errorMessage } from "../api/client";
import { IconButton } from "../components/ui";
import { Field, GhostButton, PrimaryButton, TextAction, TextInput } from "../components/kit";
import { clearPendingInvite, pendingInvite } from "../lib/invite";
import { useInvitePreview, useJoinRelationship } from "../api/hooks";
import type { Role } from "../api/types";
import { Avatar } from "../components/Avatar";
import { joinAs } from "../components/InviteRole";
import { Chips } from "../components/kit";
import { ROLE_LABEL } from "../lib/relationship";
import { storage } from "../lib/storage";

/** A first-run page: paper edge to edge, a back arrow when there's somewhere to go back to, a title, then the rest. */
export function FirstRunFrame({ onBack, title, sub, children, top }: { onBack?: () => void; title?: ReactNode; sub?: ReactNode; children: ReactNode; top?: ReactNode }) {
  return (
    <div className="flex min-h-dvh justify-center bg-surface px-5 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),24px)]">
      <div className="flex w-full max-w-md flex-col">
        {top}
        {onBack && (
          <div className="-ml-2 flex min-h-12 items-center">
            <IconButton icon="arrow_back" label="Back" onClick={onBack} />
          </div>
        )}
        {title && <h1 className="pt-2 font-serif text-page-title text-on-surface">{title}</h1>}
        {sub && <p className="mt-1 text-row-sub text-outline">{sub}</p>}
        <div className="flex flex-col pt-6">{children}</div>
      </div>
    </div>
  );
}

export function SignInScreen() {
  const [uid, setUid] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      const friendly = authErrorMessage(e);
      const code = (e as { code?: string } | null)?.code;
      if (friendly) setError(friendly);
      else if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-surface px-5 py-10">
      <div className="flex w-full max-w-md flex-col">
        <div className="pb-12 text-center">
          <h1 className="font-serif text-display-medium text-on-surface">Fealty</h1>
          <p className="mt-2 text-body-large text-on-surface-variant">Less upkeep. More of each other.</p>
        </div>
        {FIREBASE_ENABLED ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => signInWithEmail(email, password));
            }}
          >
            <PrimaryButton onClick={() => void run(signInWithGoogle)} disabled={busy}>
              <span className="font-bold">G</span>&nbsp; Continue with Google
            </PrimaryButton>
            <Field label="Email">
              <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            </Field>
            <Field label="Password">
              <TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </Field>
            <div className="flex items-center gap-4 pt-1">
              <GhostButton type="submit" busy={busy} disabled={!email.trim() || !password}>
                Sign in
              </GhostButton>
              <TextAction onClick={() => (email.trim() && password.length >= 6 ? void run(() => createAccount(email, password)) : setError("Enter an email and a password of 6 or more characters."))}>
                Create account
              </TextAction>
            </div>
          </form>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              try {
                signInDev(uid);
              } catch (err) {
                setError(errorMessage(err));
              }
            }}
          >
            <p className="text-row-sub text-outline">Dev sign-in: requests send X-Dev-User to {API_URL}, which needs DEV_AUTH=1.</p>
            <Field label="User id">
              <TextInput value={uid} onChange={(e) => setUid(e.target.value)} placeholder="00000000-0000-4000-8000-000000000000" autoComplete="off" spellCheck={false} />
            </Field>
            <div className="flex items-center gap-4">
              <GhostButton type="submit" disabled={!UUID_RE.test(uid.trim())}>
                Sign in
              </GhostButton>
              <TextAction onClick={() => setUid(crypto.randomUUID())}>New user</TextAction>
            </div>
          </form>
        )}
        {error && <p className="mt-4 text-row-sub text-error">{error}</p>}
        <p className="mt-6 text-center text-row-sub text-outline">
          {pendingInvite() ? "Sign in or create an account to accept your invite." : "Have an invite link? Open it and you'll join straight away."}
        </p>
        <p className="mt-3 text-center text-row-sub text-outline">
          18+ only ·{" "}
          <a href="https://fealty.me/privacy" className="hover:underline">
            Privacy
          </a>{" "}
          ·{" "}
          <a href="https://fealty.me/terms" className="hover:underline">
            Terms
          </a>
        </p>
      </div>
    </div>
  );
}

/** Board 002: shown to email accounts until they open the link. Coming back to the tab checks again. */
export function VerifyScreen({ email, onVerified }: { email: string | null; onVerified?: () => void }) {
  const [busy, setBusy] = useState<"check" | "resend" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  async function check(quiet = false) {
    if (!quiet) setBusy("check");
    try {
      const ok = await refreshVerification();
      if (ok) onVerified?.();
      else if (!quiet) setNote("Not verified yet. Open the link in the email, then try again.");
    } catch (e) {
      if (!quiet) setNote(authErrorMessage(e) ?? errorMessage(e));
    } finally {
      if (!quiet) setBusy(null);
    }
  }
  useEffect(() => {
    const onFocus = () => void check(true);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
  async function resend() {
    setBusy("resend");
    try {
      await resendVerification();
      setNote("Sent another link. Check your spam folder too.");
    } catch (e) {
      setNote(authErrorMessage(e) ?? errorMessage(e));
    } finally {
      setBusy(null);
    }
  }
  return (
    <FirstRunFrame onBack={() => void signOut()} title="Check your email." sub={`We sent a link to ${email ?? "your address"}.`}>
      <div className="flex items-center gap-4">
        <div className="flex-1">
          <PrimaryButton busy={busy === "check"} disabled={busy !== null} onClick={() => void check()}>
            I've opened it
          </PrimaryButton>
        </div>
        <TextAction onClick={() => void resend()}>Send it again</TextAction>
      </div>
      {note && <p className="mt-4 text-row-sub text-outline">{note}</p>}
      <div className="mt-6">
        <TextAction onClick={() => void signOut()}>Wrong address? Change it</TextAction>
      </div>
    </FirstRunFrame>
  );
}


/** Board 009: an opened invite link, after sign-in. Both pictures, who invited you and as what, then Accept or Not now. */
export function AcceptInviteScreen({ code, me, onDone }: { code: string; me: { id: string; displayName: string; avatarVersion: string | null }; onDone(): void }) {
  const preview = useInvitePreview(code);
  const join = useJoinRelationship();
  const [role, setRole] = useState<Role>("submissive");
  const finish = (relationshipId?: string) => {
    if (relationshipId) storage.set("obey.relationship", relationshipId);
    clearPendingInvite();
    onDone();
  };
  const p = preview.data;
  useEffect(() => {
    if (p?.alreadyMember) finish(p.relationshipId);
  }, [p]); // eslint-disable-line react-hooks/exhaustive-deps
  if (p?.alreadyMember || preview.isLoading) return <div className="min-h-dvh bg-surface" />;
  if (preview.error || !p)
    return (
      <FirstRunFrame onBack={() => finish()} title="This invite can't be used." sub="It may have expired or already been accepted. Ask for a new link.">
        <div>
          <PrimaryButton onClick={() => finish()}>Continue</PrimaryButton>
        </div>
      </FirstRunFrame>
    );
  return (
    <FirstRunFrame
      top={
        <div className="flex justify-center pt-6 pb-4">
          <Avatar userId="inviter" name={p.inviterName} version={null} size={56} />
          <span className="-ml-2 rounded-full ring-2 ring-surface">
            <Avatar userId={me.id} name={me.displayName} version={me.avatarVersion} size={56} />
          </span>
        </div>
      }
      onBack={() => finish()}
      title={`${p.inviterName} invited you.`}
      sub={p.role ? joinAs(p.role) : "Pick your role to join."}
    >
      {!p.role && (
        <div className="mb-5">
          <Chips<Role>
            label="Your role"
            value={role}
            options={(["dominant", "submissive", "switch"] as const).map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
            onChange={setRole}
          />
        </div>
      )}
      <div className="flex items-center gap-4">
        <div className="flex-1">
          <PrimaryButton busy={join.isPending} onClick={() => join.mutate({ code, role: p.role ? undefined : role }, { onSuccess: (r) => finish(r.id) })}>
            Accept
          </PrimaryButton>
        </div>
        <TextAction onClick={() => finish()}>Not now</TextAction>
      </div>
      {join.error && <p className="mt-4 text-row-sub text-error">{errorMessage(join.error)}</p>}
    </FirstRunFrame>
  );
}
