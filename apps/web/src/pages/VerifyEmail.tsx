import { VerifyScreen } from "../screens/SignInScreen";

/** Shown to email-and-password accounts until they click the link Firebase emailed them. */
export function VerifyEmailPage(props: { email: string | null; onVerified?: () => void }) {
  return <VerifyScreen {...props} />;
}
