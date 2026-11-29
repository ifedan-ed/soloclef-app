// How long a run or a step took, in a short label (850ms, 4.2s, 1m 30s), or
// null when a bound is missing. A copy of the web's lib/automations/
// run-duration.ts (tests/automations-web.test.ts).

export function formatDuration(started: string | null | undefined, finished: string | null | undefined): string | null {
  if (!started || !finished) return null;
  const ms = new Date(finished).getTime() - new Date(started).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  return `${minutes}m ${seconds}s`;
}
