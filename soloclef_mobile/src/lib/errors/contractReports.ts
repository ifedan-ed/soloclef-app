// An answer that broke its contract (lib/api/contract.ts) leaves one line in
// the server's log, once per run for each route and place: the screen shows
// its error state on its own, and this is how the mismatch reaches someone
// who can fix the server or the app. It goes through the client-error route
// the screens' error boundary uses (POST /api/v1/client-errors, the
// server's internal/clienterrors), with nothing from the answer in it: the
// route's template ("GET /api/v1/notebooks/{notebook_id}"), the place
// ("items[].type") and the kinds expected and found. Never a value.
//
// The server takes four kinds of report (internal/clienterrors `kinds`) and
// refuses any other with a 422, so this goes as "error-boundary" (what the
// person sees is that screen's error state) and is told apart by its name:
// "ContractError" for an answer from the server, "SavedContractError" for one
// restored from the phone's saved cache (lib/cache/restore.ts).
import type { ApiClient } from "../api/client";
import type { ContractDrift } from "../api/answers";
import type { ContractError } from "../api/errors";
import { buildLabel } from "./build";
import { noteContractError } from "./lastError";

export type ContractReport = (error: ContractError) => void;

/** One report per route, place and source in a run: a list polled every 30 s must not send a line each time. */
export function contractReporter(api: Pick<ApiClient, "request">): ContractReport {
  const sent = new Set<string>();
  return (error) => {
    noteContractError(error.route, error.at);
    const key = `${error.source} ${error.route} ${error.at}`;
    if (sent.has(key)) return;
    sent.add(key);
    const [, path = ""] = error.route.split(" ");
    api
      .request("/api/v1/client-errors", {
        method: "POST",
        body: {
          kind: "error-boundary",
          name: error.source === "saved" ? "SavedContractError" : "ContractError",
          message: `${error.route}: ${error.at} expected ${error.expected}, got ${error.got}`.slice(0, 500),
          path: path.slice(0, 300),
          build: buildLabel(),
        },
      })
      .catch(() => {
        // Offline or signed out: the line is lost; the screen's error state still says what happened.
      });
  };
}

/** A server's own identifier (a type, a status), safe to quote in the log; anything else is not quoted. */
const IDENTIFIER = /^[A-Za-z0-9_.:-]{1,64}$/;

export type DriftReport = (drift: ContractDrift) => void;

/**
 * A value an open enum let through (lib/api/contract.ts): not an error, the
 * screen draws it with its neutral fallback; one line in the server's log per
 * route and field in a run, so the app can learn the value. Named
 * "ContractDrift" (the route takes no kind of its own for it). The value is
 * quoted only when it looks like the server's own identifier.
 */
export function driftReporter(api: Pick<ApiClient, "request">): DriftReport {
  const sent = new Set<string>();
  return (drift) => {
    const key = `${drift.route} ${drift.at}`;
    if (sent.has(key)) return;
    sent.add(key);
    const [, path = ""] = drift.route.split(" ");
    const value = typeof drift.value === "number" || IDENTIFIER.test(drift.value) ? JSON.stringify(drift.value) : "(not quoted)";
    api
      .request("/api/v1/client-errors", {
        method: "POST",
        body: {
          kind: "error-boundary",
          name: "ContractDrift",
          message: `${drift.route}: ${drift.at} has a value the app does not list: ${value}${drift.source === "saved" ? " (saved copy)" : ""}`.slice(0, 500),
          path: path.slice(0, 300),
          build: buildLabel(),
        },
      })
      .catch(() => {
        // Offline or signed out: the line is lost; nothing on the screen depends on it.
      });
  };
}
