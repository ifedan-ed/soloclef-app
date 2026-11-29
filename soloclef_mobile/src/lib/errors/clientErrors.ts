// A screen that fell over leaves a trace on the server (POST
// /api/v1/client-errors: one log line, nothing stored), with no content: the
// error's class, its stack frames, the route's pattern (no ids, no query)
// and the build. Never its message, which can quote what was typed or read.
// The server caps reports per person (10 a minute) and in all. With the
// server's error reports on, the error goes to its collector too
// (lib/errors/errorReports.ts).
import { api } from "../api/instance";
import { buildLabel } from "./build";
import { sendErrorReport } from "./errorReports";
import { noteScreenError } from "./lastError";

/** The route with its ids taken out: "/notebook/12/output/7" -> "/notebook/:id/output/:id". */
export function routePattern(pathname: string): string {
  return pathname.split("?")[0].split("#")[0].replace(/\/\d+(?=\/|$)/g, "/:id").slice(0, 500);
}

/** Stack frames only: file and line, never the message line that heads a JS stack. */
export function framesOnly(stack: string | undefined): string {
  if (!stack) return "";
  return stack.split("\n").filter((line) => /^\s*at\s|@/.test(line)).slice(0, 12).join("\n").slice(0, 6000);
}

export { buildLabel };

const sent = new WeakSet<object>();

export function reportScreenError(error: Error, pathname: string): void {
  if (sent.has(error)) return;
  sent.add(error);
  noteScreenError((error.name || "Error").slice(0, 100), routePattern(pathname));
  api
    .request("/api/v1/client-errors", {
      method: "POST",
      body: { kind: "error-boundary", name: (error.name || "Error").slice(0, 100), stack: framesOnly(error.stack), path: routePattern(pathname), build: buildLabel() },
    })
    .catch(() => {
      // Offline or signed out: the trace is lost, the screen still shows what to do.
    });
  // The same error to the collector, when the server takes the app's reports (lib/errors/errorReports.ts).
  void sendErrorReport("error-boundary", error, routePattern(pathname));
}
