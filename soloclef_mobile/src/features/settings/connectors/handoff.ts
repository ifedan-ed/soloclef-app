// The browser hand-off for a connector's sign-in (plan §4.3): Google Drive
// (connect and reconnect) and Microsoft mail start in the phone's browser
// sheet and come back to soloclef://connectors/done?purpose&status. No token
// ever travels in a URL: the app asks the server for a one-time code (60 s,
// single use, one purpose; backend item B2, with B10 for the returns), and
// the browser opens the code's page, where the server itself starts the
// flow. For Microsoft that matters: the attempt's signed cookie is set in
// that same browser, so the callback's same-browser rule still holds.
//
// The server (soloclef_api/internal/apphandoff): POST /api/v1/app/handoff
// {purpose, account_id?, code_challenge} answers {code, expires_in: 60,
// path}; GET /api/v1/app/handoff/{code} starts the flow; the callback returns
// ?purpose&status, where status is the website's outcome ("connected",
// "google_drive_oauth_denied", "denied", …), "expired" (the code ran out or
// was spent), "not_configured", or "confirm" with a one-time `completion`.
//
// Both purposes are confirmed hand-offs. Whoever opens a
// code's page runs its flow in their own browser, so the server saves
// nothing there: it holds the mailbox or the Drive and sends the sheet back
// with `status=confirm&completion=…`, and saves it only when the app that
// asked posts POST /api/v1/app/handoff/complete {completion, code_verifier}
// with its own bearer token (the same account) and the verifier behind the
// S256 `code_challenge` it asked with (features/auth/pkce.ts, as the SSO
// sign-in does). The verifier lives in this one call only: never kept, never
// in a URL, sent once, to the server that made the code. A completion lives
// 5 minutes on the server (COMPLETION_LIFETIME_SECONDS) and is spent by its
// first try; the app posts it as soon as the sheet comes back. Without a
// challenge the server refuses both purposes (400 HANDOFF_CHALLENGE_REQUIRED).
// There is no second way in: a server that refuses the hand-off has said why,
// and that sentence is what the person sees.
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

import { checkAnswer } from "../../../lib/api/answers";
import { ApiError, ServerChangedError } from "../../../lib/api/errors";
import { api } from "../../../lib/api/instance";
import { serverUrl } from "../../../lib/api/server";
import { route, type Schemas } from "../../../lib/api/typed";
import { setBusy } from "../../../lib/busy/busy";
import { sheets } from "../../../ui/sheets/sheetQueue";
import { makePkce } from "../../auth/pkce";

export type HandoffPurpose = "drive_connect" | "microsoft_mail";

/** The status a confirmed hand-off comes back with, its `completion` beside it (backend app_handoff/returns.py `CONFIRM`). */
export const CONFIRM_STATUS = "confirm";

/** Where the browser comes back to: the app's scheme; in the browser build (tests), the page's own /connectors/done. */
export function handoffReturnUrl(): string {
  if (Platform.OS === "web" && typeof window !== "undefined") return `${window.location.origin}/connectors/done`;
  return "soloclef://connectors/done";
}

/** What came back: the purpose and status the server put in the return, and the completion of a "confirm". */
export function readHandoffReturn(url: string): { purpose: string | null; status: string; completion: string | null } {
  let params: URLSearchParams;
  try {
    params = new URL(url).searchParams;
  } catch {
    const at = url.indexOf("?");
    params = new URLSearchParams(at >= 0 ? url.slice(at + 1) : "");
  }
  return { purpose: params.get("purpose"), status: params.get("status") || "unknown", completion: params.get("completion") || null };
}

export type HandoffOutcome = { kind: "done"; status: string } | { kind: "cancelled" };

/** Opens the hand-off in the browser sheet, once no sheet of ours shows. */
function openInBrowser(url: string): Promise<WebBrowser.WebBrowserAuthSessionResult> {
  return new Promise((resolve, reject) => {
    sheets.whenClear(() => {
      WebBrowser.openAuthSessionAsync(url, handoffReturnUrl(), { preferEphemeralSession: false }).then(resolve, reject);
    });
  });
}

/**
 * Saves what a confirmed hand-off holds: its completion with the verifier
 * behind the code's challenge, as this account. "connected", or "expired"
 * when the server no longer holds it (5 minutes, or spent); any other
 * refusal (another account's link, a verifier not its own, no permission
 * any more) is thrown with the server's sentence.
 */
async function confirmHandoff(completion: string, verifier: string): Promise<string> {
  const body: Schemas["HandoffCompletion"] = { completion, code_verifier: verifier };
  try {
    const done = checkAnswer<Schemas["HandoffCompleted"]>("POST /api/v1/app/handoff/complete", await api.request("/api/v1/app/handoff/complete", { method: "POST", body }));
    return typeof done?.status === "string" && done.status ? done.status : "connected";
  } catch (e) {
    if (e instanceof ApiError && e.status === 410) return "expired";
    throw e;
  }
}

/**
 * Runs the hand-off for `purpose`, for the signed-in account. "done" carries
 * the status the server reported ("connected", or why not); "cancelled"
 * means the person closed the sheet. A refused start (not set up here, no
 * Drive connected) is thrown with the server's sentence.
 */
export async function runHandoff(purpose: HandoffPurpose, options: { accountId?: string } = {}): Promise<HandoffOutcome> {
  setBusy(`handoff:${purpose}`, true);
  try {
    // Both purposes are confirmed ones: the challenge goes with the code, the verifier stays in this call.
    const { verifier, challenge } = await makePkce();
    const server = serverUrl();
    const body: Schemas["HandoffRequest"] = { purpose, account_id: options.accountId ?? null, code_challenge: challenge };
    const started = checkAnswer<{ code?: unknown }>("POST /api/v1/app/handoff", await api.request("/api/v1/app/handoff", { method: "POST", body }));
    if (typeof started?.code !== "string" || !started.code) throw new ApiError("The server didn't start the sign-in. Try again.", 500);
    const result = await openInBrowser(`${server}${route("/api/v1/app/handoff/{code}", { code: started.code })}`);
    if (result.type !== "success") return { kind: "cancelled" };
    const back = readHandoffReturn(result.url);
    if (back.status !== CONFIRM_STATUS) return { kind: "done", status: back.status };
    if (!back.completion) return { kind: "done", status: "failed" };
    // The server changed while the sheet was open: the completion (and the verifier behind it) is that server's, never sent to another.
    if (serverUrl() !== server) throw new ServerChangedError("The server changed while you were connecting. Connect again.");
    return { kind: "done", status: await confirmHandoff(back.completion, verifier) };
  } finally {
    setBusy(`handoff:${purpose}`, false);
  }
}

/** The words for a Google Drive return (the web's google_drive_connect messages). */
export function driveOutcomeMessage(status: string): { text: string; error: boolean } | null {
  switch (status) {
    case "connected":
      return { text: "Google Drive connected", error: false };
    case "google_drive_oauth_denied":
    case "denied":
      return null;
    case "google_drive_scope_missing":
      return { text: "Google Drive access was not granted. Connect again and allow access to the files you pick.", error: true };
    case "expired":
      return { text: "The sign-in took too long. Try again.", error: true };
    case "not_configured":
      return { text: "Google Drive is not set up on this server yet.", error: true };
    default:
      return { text: "Couldn't connect Google Drive. Try again.", error: true };
  }
}

/** The words for a Microsoft return (the web's microsoft_mail outcomes). */
export function microsoftOutcomeMessage(status: string): { text: string; error: boolean } | null {
  switch (status) {
    case "connected":
      return { text: "Microsoft account connected", error: false };
    case "denied":
      return null;
    case "admin_approval":
      return { text: "Your organization's administrator has to approve this app first.", error: true };
    case "scope_missing":
    case "no_refresh_token":
      return { text: "Microsoft didn't grant mailbox access. Try again and accept the permissions.", error: true };
    case "expired":
      return { text: "The Microsoft sign-in timed out. Try again.", error: true };
    case "not_configured":
      return { text: "Microsoft accounts aren't set up on this server yet.", error: true };
    case "no_address":
      return { text: "This Microsoft account has no email address to connect.", error: true };
    default:
      return { text: "Couldn't connect the Microsoft account. Try again.", error: true };
  }
}
