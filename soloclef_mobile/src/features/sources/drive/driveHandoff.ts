// Google Drive's picker, in the browser (plan §4.3, decision 7: Google's
// Picker only runs on a web page). The one browser hand-off: the app asks the
// server for a short code with its session (POST /api/v1/app/handoff:
// {purpose: "drive_picker", notebook_id} → {code, expires_in,
// path}; 60 s, single use, one purpose), opens the code's page in the browser
// sheet, the page runs Google's Picker with the person's own grant and
// imports what was picked into the notebook, and comes back to
// soloclef://drive/done?count=N&unsupported=M (or ?error=…). The return
// address is the server's, fixed per purpose: the app never names one. No
// token ever travels in a URL. The server's side is
// soloclef_api/internal/apphandoff; spike S9 checked the Picker in the
// phone's browser sheet. If it fails there: Import from Drive on the website.
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

import { checkAnswer } from "../../../lib/api/answers";
import { ApiError } from "../../../lib/api/errors";
import { api } from "../../../lib/api/instance";
import { serverUrl } from "../../../lib/api/server";
import { setBusy } from "../../../lib/busy/busy";

export const APP_DRIVE_RETURN = "soloclef://drive/done";

/** Where the sheet comes back to: the app's scheme; in the browser build (tests), the page's own /drive/done. */
export function driveReturnUrl(): string {
  if (Platform.OS === "web" && typeof window !== "undefined") return `${window.location.origin}/drive/done`;
  return APP_DRIVE_RETURN;
}

export type DriveReturn = { count: number; unsupported: number } | { error: string };

/** What came back to soloclef://drive/done: how many files were imported, or why not. */
export function readDriveReturn(url: string): DriveReturn {
  let params: URLSearchParams;
  try {
    params = new URL(url).searchParams;
  } catch {
    const at = url.indexOf("?");
    params = new URLSearchParams(at >= 0 ? url.slice(at + 1) : "");
  }
  const error = params.get("error");
  if (error) return { error };
  const count = Number(params.get("count") ?? "0");
  const unsupported = Number(params.get("unsupported") ?? "0");
  return { count: Number.isFinite(count) ? count : 0, unsupported: Number.isFinite(unsupported) ? unsupported : 0 };
}

export type HandoffStarted = { code: string; expires_in?: number; path?: string };

/** The hand-off page's full address: the server's own path, else the code's page. */
export function handoffPageUrl(started: HandoffStarted): string {
  const path = typeof started.path === "string" && started.path.startsWith("/api/v1/app/handoff/") ? started.path : `/api/v1/app/handoff/${encodeURIComponent(started.code)}`;
  return `${serverUrl()}${path}`;
}

/** Asks the server for a hand-off code (B2). The server's refusal (not connected, reconnect, not set up) is thrown as it came. */
export async function startDriveHandoff(scope: { notebookId: number }): Promise<HandoffStarted> {
  const started = checkAnswer<HandoffStarted>("POST /api/v1/app/handoff", await api.request("/api/v1/app/handoff", { method: "POST", body: { purpose: "drive_picker", notebook_id: scope.notebookId } }));
  if (!started || typeof started.code !== "string" || !started.code) throw new Error("The server did not start the hand-off.");
  return started;
}

/** Runs the Picker in the browser sheet (call inside sheets.whenClear). "cancelled": the person closed the sheet. */
export async function pickInDrive(scope: { notebookId: number }): Promise<DriveReturn | "cancelled"> {
  setBusy("drive-picker", true);
  try {
    const started = await startDriveHandoff(scope);
    const result = await WebBrowser.openAuthSessionAsync(handoffPageUrl(started), driveReturnUrl());
    if (result.type !== "success") return "cancelled";
    return readDriveReturn(result.url);
  } finally {
    setBusy("drive-picker", false);
  }
}

/** The web's wording for what came back (google_drive_connect messages). */
export function driveReturnText(back: DriveReturn): { text: string; error: boolean } {
  if ("error" in back) {
    if (back.error === "google_drive_reconnect") return { text: "Google Drive needs reconnecting. Reconnect it under Connectors.", error: true };
    if (back.error === "cancelled") return { text: "Nothing was picked.", error: false };
    if (back.error === "expired") return { text: "That took too long. Pick again.", error: true };
    if (back.error === "signed_out") return { text: "Your session ended. Sign in again, then pick again.", error: true };
    return { text: "Couldn't import from Google Drive.", error: true };
  }
  if (back.count === 0) return { text: back.unsupported ? "None of the picked files can be read." : "Nothing was picked.", error: false };
  const added = back.count === 1 ? "Adding 1 source" : `Adding ${back.count} sources`;
  return { text: back.unsupported ? `${added}; ${back.unsupported} skipped (unsupported type).` : added, error: false };
}

/** What a hand-off that could not start says (the server's refusals; a server without B2 yet). */
export function driveStartFailure(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "google_drive_reconnect") return "Google Drive needs reconnecting. Reconnect it under Connectors.";
    if (error.code === "google_drive_not_connected") return "Your Google Drive isn't connected yet.";
    if (error.code === "google_drive_not_configured") return "Google Drive isn't set up on this server.";
    if (error.status === 404 || error.status === 405) return "Picking from Google Drive in the app needs a server update. Use Import from Drive on the website for now.";
    if (error.status === 403) return error.message || "You don't have permission to add sources here.";
  }
  return "Couldn't open Google Drive.";
}
