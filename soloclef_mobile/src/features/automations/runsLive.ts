// An automation's runs, live (plan §2.6: "Recent runs (last 20, live)"). The
// change stream (lib/live/) sends an `automations` notice when a run's status
// or steps change, which makes the runs list and the run's page stale, so the
// screen in front reads them again; nothing is polled then. While the stream
// is not connected, the REST list (and an open run) is read every
// RUNS_POLL_MS while a run is waiting or running: the phone's documented
// behaviour for a dropped stream (docs/live.md). Pure:
// tests/automations-runs-live.test.ts.
import { isRunInFlight } from "./lib/runOutcome";
import { stepResultsOf, type RunStatus, type RunStepResult, type RunSummary } from "./model";

/** Without the stream: the runs list (and an open run) read every 4 s while a run is waiting or running. docs/limits.md, "Polling" (Automations). */
export const RUNS_POLL_MS = 4000;
/** The automation page shows the newest 20 runs (the web's LIMIT). docs/limits.md, "Mirrored from the server" (Automations). */
export const RUNS_SHOWN = 20;

/** A run as the automation page lists it: the REST summary, with the step progress when the read has it. */
export type RunRow = RunSummary & { step_results?: RunStepResult[] };

/** Whether to read the runs list again now: the stream not connected, in front, and a run still going. */
export function runsPollMs(focused: boolean, streamLive: boolean, runs: readonly Pick<RunSummary, "status">[] | undefined): number | false {
  return focused && !streamLive && !!runs?.some((r) => isRunInFlight(r.status)) ? RUNS_POLL_MS : false;
}

/** Whether to read one run again now: the same rule, for the run page. */
export function runPollMs(focused: boolean, streamLive: boolean, status: RunStatus | undefined): number | false {
  return focused && !streamLive && !!status && isRunInFlight(status) ? RUNS_POLL_MS : false;
}

/** The rows the page shows: the newest RUNS_SHOWN of the REST page. */
export function shownRuns(rest: readonly RunSummary[] | undefined): RunRow[] | undefined {
  return rest?.slice(0, RUNS_SHOWN);
}

/** The run page's row: the REST detail's summary, its steps read as the web reads them. */
export function runRow<T extends RunSummary & { step_results: unknown }>(rest: T | undefined): RunRow | undefined {
  return rest ? { ...rest, step_results: stepResultsOf(rest.step_results) } : undefined;
}
