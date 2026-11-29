// The "If already running" choices (execution.concurrency), as the form and
// the automation page name them; what each does is the backend's
// (app/automations/concurrency: a queue holds at most QUEUE_LIMIT, 20). A copy
// of the web's lib/automations/concurrency-options.ts (tests/automations-web.test.ts).
import type { Execution } from "../model";

export const CONCURRENCY_OPTIONS: readonly { value: Execution["concurrency"]; label: string; hint: string }[] = [
  { value: "drop_if_running", label: "Skip if already running", hint: "A trigger that fires during a run is skipped." },
  { value: "queue", label: "Queue the next run", hint: `It starts after the runs ahead of it, one at a time; the queue holds up to ${20}.` },
  { value: "always", label: "Always run", hint: "It starts at once, alongside the one running." },
];

export function concurrencyLabel(value: string): string {
  return CONCURRENCY_OPTIONS.find((option) => option.value === value)?.label ?? value;
}

export const BACKOFF_OPTIONS: readonly { value: Execution["retry_backoff"]; label: string }[] = [
  { value: "exponential", label: "Exponential" },
  { value: "linear", label: "Linear" },
  { value: "none", label: "None" },
];
