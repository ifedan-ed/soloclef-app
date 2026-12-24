// What a refused sign-in says, by the code the server sends back. The SSO
// codes are the backend's own (app/auth_oidc/errors.py, worded as the web's
// lib/auth-errors.ts words them; the callback redirects to
// soloclef://auth?error=<code>), the app's exchange codes
// (app/auth_oidc/app_sign_in.py), the provider's own (RFC 6749 4.1.2.1), and
// the ones PedsHub's sign-in uses; the password ones are /auth/desktop/login's.
// The provider is named as the server names it (signInOptions.ts: "Danvics
// SSO" on notes.danvics.com), "single sign-on" when it doesn't say.
import { YOUR_SERVER } from "../../lib/appName/appName";

type Words = (provider: string, Provider: string) => string;

const SSO: Record<string, Words> = {
  // The backend's OIDC codes.
  OIDC_INVALID_STATE: () => "That sign-in was started too long ago. Try again.",
  OIDC_UNAVAILABLE: (_p, P) => `${P} can't be reached right now. Try again shortly, or use another way to sign in.`,
  OIDC_PROVIDER_ERROR: (_p, P) => `${P} ended the sign-in without letting you through.`,
  OIDC_EXCHANGE_FAILED: (_p, P) => `${P} didn't accept the sign-in. Try again.`,
  OIDC_INVALID_ID_TOKEN: (p) => `The answer from ${p} didn't pass its checks. Try again.`,
  OIDC_EMAIL_NOT_VERIFIED: (_p, P) => `${P} didn't confirm your email address, so it can't be matched to an account.`,
  OIDC_NO_ACCOUNT: (p) => `You signed in at ${p}, but no Soloclef account uses that email. Ask the administrator for one.`,
  USER_INACTIVE: () => "Your account has been deactivated. Contact support.",
  RATE_LIMIT_EXCEEDED: () => "Too many attempts. Wait a minute and try again.",
  // The app's exchange (/api/v1/auth/oidc/app/exchange).
  APP_CODE_EXPIRED: () => "Sign-in took too long. Try again.",
  APP_WRONG_VERIFIER: () => "This sign-in wasn't started by this app. Try again.",
  APP_REDIRECT_NOT_ALLOWED: () => "This version of the app can't sign in here. Update it.",
  APP_BAD_CHALLENGE: () => "This version of the app can't sign in here. Update it.",
  // The app's confirmation of its own sign-in (/api/v1/auth/oidc/app/confirm, features/account/ChangePasswordScreen.tsx).
  APP_CONFIRM_OTHER_ACCOUNT: (p) => `That ${p} sign-in is a different account. Choose the one this account uses.`,
  // The provider's own answers, passed through as they are.
  temporarily_unavailable: (_p, P) => `${P} is unavailable right now. Try again shortly.`,
  server_error: (_p, P) => `${P} is unavailable right now. Try again shortly.`,
  // PedsHub's codes, kept so a shared sign-in page reads the same.
  sso_failed: () => "Sign-in didn't finish. Try again.",
  sso_disabled: (_p, P) => `${P} is switched off on this server. Use another way to sign in.`,
  access_denied: (_p, P) => `${P} didn't let this account into ${YOUR_SERVER}. Ask for access, or use another way to sign in.`,
  disabled: () => "This account is disabled. Ask an administrator.",
  no_email: (p) => `Your ${p} account has no email address.`,
  email_unverified: (p) => `Verify your email address with ${p} first.`,
  account_link_required: () => "This account needs linking on the website first.",
  sub_mismatch: () => "This email belongs to a different sign-in. Ask an administrator.",
  invalid_identity: (_p, P) => `${P} sent back an identity the server couldn't read.`,
  code_expired: () => "Sign-in took too long. Try again.",
};

/** What the provider is called when the server names none (the website's own default words). */
export const GENERIC_PROVIDER = "single sign-on";

export function ssoReason(code: string, provider: string = GENERIC_PROVIDER): string {
  const words = known(code) ? SSO[code] : undefined;
  if (!words) return `Sign-in failed (${code.replace(/_/g, " ").toLowerCase()}).`;
  const name = provider.trim() || GENERIC_PROVIDER;
  return words(name, name.charAt(0).toUpperCase() + name.slice(1));
}

/** Whether a server's detail is one of these codes rather than a sentence. */
export function isReasonCode(message: string): boolean {
  return /^[A-Za-z_]+$/.test(message) && known(message);
}

// Own keys only: "constructor" or "toString" coming back from a server are no code of ours.
const known = (code: string) => Object.prototype.hasOwnProperty.call(SSO, code);

const PASSWORD: Record<string, string> = {
  LOGIN_BAD_CREDENTIALS: "Wrong email or password.",
  LOGIN_USER_NOT_VERIFIED: "Verify your email address first.",
};

/** The server's sentence for a refused password sign-in, in words a person reads. */
export function passwordReason(message: string, status: number): string {
  if (PASSWORD[message]) return PASSWORD[message];
  if (status === 429) return "Too many tries. Wait a minute and try again.";
  return message || "Sign-in failed. Try again.";
}
