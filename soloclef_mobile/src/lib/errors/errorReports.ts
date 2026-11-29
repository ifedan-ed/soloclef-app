// The app's errors, for the server's collector (GlitchTip or any
// Sentry-compatible one). They go to the Soloclef server the phone talks to
// (POST /api/v1/errors/app), which checks and limits them and forwards them
// with its own collector key: the app never holds one, because its code is
// public, and so would the key be.
//
// Off until that server says it takes them: the first report of a run asks
// GET /api/v1/errors once, and while `app` is false nothing is sent. A run
// with no error asks nothing. Development builds show errors on screen and
// the browser build is the website's, so neither reports.
//
// What is caught: a screen's error boundary (lib/errors/clientErrors.ts), an
// error nothing caught (React Native's global handler), and a promise
// rejection nothing handled. An error that ends the app is kept on the phone
// and sent at the next start, since the app may be gone before a request
// could finish. Each distinct error goes once a run, and at most
// MAX_REPORTS_PER_RUN in all. What a report holds: lib/errors/errorEvent.ts.
import { Platform } from "react-native";

import { CLIENT_HEADER } from "../api/clientHeader";
import { retryAfterMs } from "../api/retryAfter";
import { serverUrl } from "../api/server";
import { installedVersion } from "../appVersion/installedVersion";
import { runningBuild } from "../appVersion/runningBuild";
import { readPref, removePrefs, writePref } from "../storage/prefs";
import { envelopeOf, errorEvent } from "./errorEvent";

/** At most this many reports a run. docs/limits.md, "Error reports". */
export const MAX_REPORTS_PER_RUN = 10;
/** How long asking whether the server takes reports, or sending one, may take. docs/limits.md, "Error reports". */
export const REPORT_TIMEOUT_MS = 10_000;
/** An error that ends the app waits this long for its report to be kept before the app closes. docs/limits.md, "Error reports". */
export const FATAL_SAVE_WAIT_MS = 1000;
/** A refusal (429, 503) without a usable Retry-After pauses reports this long. docs/limits.md, "Error reports". */
export const DEFAULT_PAUSE_MS = 60_000;

export const STATUS_PATH = "/api/v1/errors";
export const APP_REPORTS_PATH = "/api/v1/errors/app";

/** The kept report of an error that ended the app (prefs "error-reports:pending"). */
const PENDING_PREF = "error-reports:pending";

type Pending = { server: string; envelope: string };

const taking = new Map<string, Promise<boolean>>();
const seen = new Set<string>();
let sent = 0;
let pausedUntil = 0;

/** For tests: forget the servers' answers, what was sent and any pause. */
export function resetErrorReports(): void {
  taking.clear();
  seen.clear();
  sent = 0;
  pausedUntil = 0;
}

function active(): boolean {
  return !__DEV__ && Platform.OS !== "web";
}

function timed(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REPORT_TIMEOUT_MS);
  return fetch(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

/** Whether server takes the app's reports, asked once a run. */
function serverTakesReports(server: string): Promise<boolean> {
  let answer = taking.get(server);
  if (!answer) {
    answer = timed(`${server}${STATUS_PATH}`, { headers: CLIENT_HEADER })
      .then((response) => (response.ok ? response.json() : null))
      .then((status: unknown) => (status as { app?: unknown } | null)?.app === true)
      // Unreachable, or a server older than the route: send nothing. Asked
      // again next run.
      .catch(() => false);
    taking.set(server, answer);
  }
  return answer;
}

async function post(server: string, envelope: string): Promise<void> {
  const response = await timed(`${server}${APP_REPORTS_PATH}`, {
    method: "POST",
    headers: { ...CLIENT_HEADER, "Content-Type": "application/x-sentry-envelope" },
    body: envelope,
  });
  if (response.status === 429 || response.status === 503) {
    const wait = retryAfterMs(response.headers.get("Retry-After"));
    pausedUntil = Date.now() + (wait && wait > 0 ? wait : DEFAULT_PAUSE_MS);
  }
}

/** The report for error, or null when it is not to be sent (a repeat, over the run's cap). */
function reportOf(kind: string, error: unknown, route?: string): string | null {
  const event = errorEvent(error, {
    kind,
    route,
    release: `soloclef-app@${installedVersion() ?? "unknown"}`,
    bundle: runningBuild(),
    os: Platform.OS,
    osVersion: String(Platform.Version),
  });
  const top = event.exception.values[0].stacktrace?.frames.at(-1);
  const key = `${kind} ${event.exception.values[0].type} ${top?.filename}:${top?.lineno}:${top?.colno}`;
  if (seen.has(key) || sent >= MAX_REPORTS_PER_RUN) return null;
  seen.add(key);
  sent += 1;
  return envelopeOf(event);
}

/** Sends one error to the server the app talks to, when it takes them. Never throws. */
export async function sendErrorReport(kind: string, error: unknown, route?: string): Promise<void> {
  try {
    if (!active() || Date.now() < pausedUntil) return;
    const server = serverUrl();
    if (!(await serverTakesReports(server))) return;
    const envelope = reportOf(kind, error, route);
    if (envelope) await post(server, envelope);
  } catch {
    // Offline, or the server is down: the report is lost, nothing else.
  }
}

/** Keeps the report of an error that is ending the app, for the next start. */
async function keepForNextStart(error: unknown): Promise<void> {
  const envelope = reportOf("fatal-error", error);
  if (envelope) await writePref(PENDING_PREF, { server: serverUrl(), envelope } satisfies Pending);
}

/** At a start: sends the report an error that ended the last run left, to the server it happened on. */
export async function sendKeptReport(): Promise<void> {
  try {
    if (!active()) return;
    const kept = await readPref<Pending>(PENDING_PREF);
    if (!kept) return;
    await removePrefs((key) => key === PENDING_PREF);
    if (typeof kept.server !== "string" || typeof kept.envelope !== "string") return;
    if (await serverTakesReports(kept.server)) await post(kept.server, kept.envelope);
  } catch {
    // The report is lost; nothing else.
  }
}

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;
type ErrorUtilsLike = { getGlobalHandler(): GlobalHandler; setGlobalHandler(handler: GlobalHandler): void };
type HermesLike = {
  enablePromiseRejectionTracker?: (options: {
    allRejections: boolean;
    onUnhandled: (id: number, rejection: unknown) => void;
    onHandled: (id: number) => void;
  }) => void;
};

let installed = false;

/**
 * Catches what no error boundary did. React Native's own handler still runs
 * after (it is what closes the app on a fatal error); a fatal error's report
 * is kept first, waiting at most FATAL_SAVE_WAIT_MS. Idempotent.
 */
export function installErrorReports(
  errorUtils: ErrorUtilsLike | undefined = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils,
  hermes: HermesLike | undefined = (globalThis as { HermesInternal?: HermesLike }).HermesInternal,
): void {
  if (installed || !active()) return;
  installed = true;
  if (errorUtils) {
    const previous = errorUtils.getGlobalHandler();
    errorUtils.setGlobalHandler((error, isFatal) => {
      if (!isFatal) {
        void sendErrorReport("global-error", error);
        previous(error, isFatal);
        return;
      }
      const wait = new Promise<void>((resolve) => setTimeout(resolve, FATAL_SAVE_WAIT_MS));
      void Promise.race([keepForNextStart(error).catch(() => {}), wait]).then(() => previous(error, isFatal));
    });
  }
  // A release build tracks no rejections (React Native does so only in
  // development, to warn); this is Hermes' own tracker, the one it uses.
  hermes?.enablePromiseRejectionTracker?.({
    allRejections: true,
    onUnhandled: (_id, rejection) => void sendErrorReport("unhandled-rejection", rejection),
    onHandled: () => {},
  });
}
