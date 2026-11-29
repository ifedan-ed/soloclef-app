// How a run (or one of its steps) ended, in words: the `error.type` values
// the backend writes (app/automations/runtime/time_limit.py: TimedOut;
// runtime/step.py: StepTimedOut; runtime/cancellation.py: Cancelled). A copy
// of the web's lib/automations/run-outcome.ts (tests/automations-web.test.ts).
import type { RunStatus } from "../model";

export type RunErrorTone = "destructive" | "warning" | "muted";

const RUN_ERRORS: Record<string, { title: string; tone: RunErrorTone }> = {
  NeedsAttention: { title: "Needs your attention", tone: "warning" },
  AgentReportedFailure: { title: "The agent couldn't do this task", tone: "destructive" },
  AutomationBillingDeniedError: { title: "Not charged: billing refused the step", tone: "destructive" },
  TimedOut: { title: "Hit its time limit", tone: "warning" },
  StepTimedOut: { title: "A task ran out of time", tone: "warning" },
  Cancelled: { title: "Cancelled", tone: "muted" },
};

/** Title and tone for a run or step `error.type`; an unknown type shows as it is. */
export function describeRunError(type: string | undefined, fallback = "Run failed"): { title: string; tone: RunErrorTone } {
  if (type && type in RUN_ERRORS) return RUN_ERRORS[type];
  return { title: type ?? fallback, tone: "destructive" };
}

/** A run that hasn't finished: waiting to start or running. Only these can be cancelled. */
export function isRunInFlight(status: RunStatus): boolean {
  return status === "pending" || status === "running";
}

/** The heading of a run's outcome section: "Timed out" for the time limits, else by tone. */
export function runErrorHeading(type: string | undefined): string {
  if (type === "TimedOut" || type === "StepTimedOut") return "Timed out";
  const { tone } = describeRunError(type);
  return tone === "destructive" ? "Error" : tone === "warning" ? "Needs attention" : "Outcome";
}

/** The run's status pill: its words, and how it reads. */
export const RUN_STATUS_WORDS: Record<RunStatus, { label: string; tone: "muted" | "brand" | "success" | "danger" | "warning"; spinning?: boolean }> = {
  pending: { label: "Pending", tone: "muted" },
  running: { label: "Running", tone: "brand", spinning: true },
  succeeded: { label: "Succeeded", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  needs_attention: { label: "Needs attention", tone: "warning" },
  cancelled: { label: "Cancelled", tone: "muted" },
  timed_out: { label: "Timed out", tone: "warning" },
};

/** A step's status pill (a step may carry statuses a run doesn't: skipped). */
export const STEP_STATUS_WORDS: Record<string, { label: string; tone: "muted" | "success" | "danger" | "warning" }> = {
  succeeded: { label: "Succeeded", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  needs_attention: { label: "Needs attention", tone: "warning" },
  skipped: { label: "Skipped", tone: "muted" },
  timed_out: { label: "Timed out", tone: "warning" },
  cancelled: { label: "Cancelled", tone: "muted" },
};
