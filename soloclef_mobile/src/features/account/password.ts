// The password change's rules and words (More → Profile → Password,
// ChangePasswordScreen.tsx), kept apart from the screen so they are tested
// on their own. The server decides (soloclef_api/internal/signin,
// password_change.go); the phone checks the same rules first only so a person is
// told at once, without a request, what to fix.
import { ApiError } from "../../lib/api/errors";

/** A new password is at least 8 characters, the server's minimum (signin.minPasswordLength). docs/limits.md, "Account". */
export const PASSWORD_MIN = 8;
/** And at most 256, the server's maximum (signin.maxPasswordLength). docs/limits.md, "Account". */
export const PASSWORD_MAX = 256;

/** The server's refusals (password_change.go), and the confirmation's (app_confirm.go). */
export const BAD_CURRENT = "CHANGE_PASSWORD_BAD_CURRENT";
export const INVALID_PASSWORD = "CHANGE_PASSWORD_INVALID_PASSWORD";
export const CONFIRM_SSO = "CHANGE_PASSWORD_CONFIRM_SSO";

/** What to say about the new password before sending it, or null when it may be sent. */
export function newPasswordProblem(next: string, again: string, email: string | undefined): string | null {
  // Characters as the server counts them (runes), not UTF-16 units: an emoji is one.
  const length = [...next].length;
  if (length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (email && next.trim().toLowerCase() === email.trim().toLowerCase()) return "Use something other than your email address.";
  if (next !== again) return "The two new passwords are different.";
  return null;
}

/** Whether the server asked for a confirmation through single sign-on first (an account with no password). */
export function needsSsoConfirmation(e: unknown): boolean {
  return e instanceof ApiError && e.status === 403 && e.message === CONFIRM_SSO;
}

/** The server's refusal, in words a person reads; null for anything that is not one (the caller's fallback says it). */
export function changeRefusal(e: unknown): string | null {
  if (!(e instanceof ApiError)) return null;
  if (e.message === BAD_CURRENT) return "That isn't your current password.";
  if (e.message === INVALID_PASSWORD) return `Use at least ${PASSWORD_MIN} characters, and not your email address.`;
  if (e.status === 429) return "Too many tries. Wait a minute and try again.";
  return null;
}

/** The toast after a change: what happened to the other devices too. */
export function changedToast(first: boolean, signedOut: number): string {
  const what = first ? "Password set" : "Password changed";
  if (signedOut === 0) return what;
  return `${what}. Signed out of ${signedOut} other ${signedOut === 1 ? "device" : "devices"}.`;
}
