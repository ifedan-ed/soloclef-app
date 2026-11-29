// Single sign-on (plan §4.1): the chosen server's own sign-in, in the phone's
// browser sheet, coming back to soloclef://auth with a one-time code that
// only this app can spend (it is tied to our PKCE challenge). The button's
// words and the provider's name are the server's (features/auth/signInOptions.ts:
// "Continue with Danvics SSO" on notes.danvics.com).
//
// - iPhone: a private sheet (preferEphemeralSession), so it keeps nothing
//   for the next person and the provider asks who is signing in.
// - Android: a Chrome Custom Tab with Chrome's cookies: someone already
//   signed in to the provider in Chrome is signed in without being asked.
//   "Use a different account" (chooseAccount) asks the server for the
//   account chooser instead.
// - Never prompt=login: Authentik 2026.8 loops on it (PedsHub Tools,
//   2026-10-08).
//
// The routes are backend item B1 (/api/v1/auth/oidc/app/start and
// /exchange, app/auth_oidc/app_sign_in.py): verified in the browser build
// against stubs (e2e/signin.spec.js) and on the iPhone simulator.
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

import { ApiError, ServerChangedError } from "../../lib/api/errors";
import { api, backend } from "../../lib/api/instance";
import { serverUrl } from "../../lib/api/server";
import { setBusy } from "../../lib/busy/busy";
import { deviceLabel } from "./deviceLabel";
import { makePkce } from "./pkce";
import { isReasonCode, ssoReason } from "./reasons";

export const APP_SCHEME_RETURN = "soloclef://auth";

/** Where the sheet comes back to: the app's scheme; in the browser build (tests), the page's own /auth. */
export function appReturnUrl(): string {
  if (Platform.OS === "web" && typeof window !== "undefined") return `${window.location.origin}/auth`;
  return APP_SCHEME_RETURN;
}

export function ssoStartUrl(server: string, { challenge, device, returnUrl, chooseAccount }: { challenge: string; device: string; returnUrl: string; chooseAccount?: boolean }): string {
  const query = new URLSearchParams({ app_redirect: returnUrl, challenge, challenge_method: "S256", device });
  if (chooseAccount) query.set("choose_account", "1");
  return `${server}/api/v1/auth/oidc/app/start?${query.toString()}`;
}

/** What came back to soloclef://auth: a code to spend, an error code, or nothing usable. */
export function readReturn(url: string): { code: string } | { error: string } {
  let params: URLSearchParams;
  try {
    params = new URL(url).searchParams;
  } catch {
    const at = url.indexOf("?");
    params = new URLSearchParams(at >= 0 ? url.slice(at + 1) : "");
  }
  const code = params.get("code");
  if (code) return { code };
  return { error: params.get("error") || "sso_failed" };
}

/** The browser sheet's answer: the one-time code and the verifier that spends it, or "cancelled". */
type SheetCode = { code: string; verifier: string } | "cancelled";

/**
 * Opens the provider in the browser sheet and reads what comes back. Shared by the sign-in and the
 * confirmation below: the same start, sheet and code, spent at a different route.
 */
async function codeFromSheet({ chooseAccount = false, providerName }: { chooseAccount?: boolean; providerName?: string }, server: string): Promise<SheetCode> {
  const { verifier, challenge } = await makePkce();
  const returnUrl = appReturnUrl();
  const url = ssoStartUrl(server, { challenge, device: deviceLabel(), returnUrl, chooseAccount });
  const result = await WebBrowser.openAuthSessionAsync(url, returnUrl, { preferEphemeralSession: true });
  if (result.type !== "success") return "cancelled";
  // The server changed while the sheet was open: the code (and the verifier behind it) is that server's,
  // and is never sent to another.
  if (serverUrl() !== server) throw new ServerChangedError();
  const back = readReturn(result.url);
  if ("error" in back) throw new ApiError(ssoReason(back.error, providerName), 400, back.error);
  return { code: back.code, verifier };
}

/** A refused code comes back as its code (APP_CODE_EXPIRED…): said in words. */
function worded(e: unknown, providerName?: string): unknown {
  if (e instanceof ApiError && isReasonCode(e.message)) return new ApiError(ssoReason(e.message, providerName), e.status, e.message, e.requestId);
  return e;
}

/** Signs in through the browser sheet. "cancelled": the person closed the sheet. Throws ApiError with the reason in words. */
export async function signInWithSso({ chooseAccount = false, providerName }: { chooseAccount?: boolean; providerName?: string } = {}): Promise<"signed-in" | "cancelled"> {
  setBusy("sign-in", true);
  try {
    const server = serverUrl();
    const sheet = await codeFromSheet({ chooseAccount, providerName }, server);
    if (sheet === "cancelled") return "cancelled";
    try {
      await api.signInWithSsoCode(sheet.code, sheet.verifier, deviceLabel());
    } catch (e) {
      throw worded(e, providerName);
    }
    return "signed-in";
  } finally {
    setBusy("sign-in", false);
  }
}

/**
 * Confirms the person through the provider while staying signed in (POST /api/v1/auth/oidc/app/confirm):
 * the server records that this phone's own sign-in was proved just now, which is what lets an account
 * single sign-on made set its first password (features/account/ChangePasswordScreen.tsx). No new session
 * is made, so the phone keeps its push registration, its offline copies and its place in the devices list.
 * The sheet offers the account chooser, so the person can pick the identity this account signs in with.
 */
export async function confirmWithSso({ providerName }: { providerName?: string } = {}): Promise<"confirmed" | "cancelled"> {
  const server = serverUrl();
  const sheet = await codeFromSheet({ chooseAccount: true, providerName }, server);
  if (sheet === "cancelled") return "cancelled";
  try {
    await backend.post("/api/v1/auth/oidc/app/confirm", {}, { code: sheet.code, verifier: sheet.verifier });
  } catch (e) {
    throw worded(e, providerName);
  }
  return "confirmed";
}
