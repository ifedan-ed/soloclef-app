// Work that can wait a frame, done a little at a time: reading a finished
// answer the screen has not read before, converting formulas. Each turn runs
// queued jobs, oldest first, for at most SLICE_BUDGET_MS (one job's step at
// least), then lets a frame go by (SLICE_GAP_MS) before the next turn, so
// none of it holds the JavaScript thread long enough to drop frames.
//
// A job is a step function: it does a piece and says whether it is done.

/** One turn of waiting work lasts at most 8 ms (one step at least). docs/limits.md, "Chat". */
export const SLICE_BUDGET_MS = 8;

/** Turns of waiting work are a frame apart: 16 ms. docs/limits.md, "Chat". */
export const SLICE_GAP_MS = 16;

export type Step = () => boolean;

const jobs: { step: Step; cancelled: boolean }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

const now = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

function turn(): void {
  timer = null;
  const start = now();
  while (jobs.length && now() - start < SLICE_BUDGET_MS) {
    const job = jobs[0];
    if (job.cancelled || job.step()) jobs.shift();
  }
  if (jobs.length) timer = setTimeout(turn, SLICE_GAP_MS);
}

/** Queues `step` until it says it is done; returns a way to stop it. */
export function inSlices(step: Step): () => void {
  const job = { step, cancelled: false };
  jobs.push(job);
  if (!timer) timer = setTimeout(turn, 0);
  return () => {
    job.cancelled = true;
  };
}

/** Drops every waiting job (sign-out). */
export function dropSlices(): void {
  jobs.length = 0;
  if (timer) clearTimeout(timer);
  timer = null;
}

/** Runs every waiting job to its end at once (tests). */
export function runSlicesNow(): void {
  while (jobs.length) {
    const job = jobs[0];
    if (job.cancelled || job.step()) jobs.shift();
  }
}
