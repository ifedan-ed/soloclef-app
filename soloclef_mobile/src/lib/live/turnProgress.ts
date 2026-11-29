// A running turn's progress, read from its saved assistant row: the backend
// saves the turn's steps, partial text and running time there at most every
// 3 s while it runs (backend tasks/chat/streaming/flows/shared/live_progress.py,
// custom/docs/chat-turns.md, "Progress on every open page"). The phone reads
// it from GET /threads/{id} on each change-stream notice, or polled
// (lib/chat/liveProgress.ts). Pure: tests/turn-progress.test.ts.

export type StepStatus = "running" | "awaiting_approval" | "completed" | "error" | "cancelled" | "interrupted";

export type TurnStep = { id: string; title: string; status: StepStatus };

export type TurnProgress = {
  /** The turn's clock as last saved: running (counting), paused (waiting for an approval) or completed. */
  timing: "running" | "paused" | "completed" | null;
  /** Running time when it was saved, in ms. */
  activeMs: number | null;
  steps: TurnStep[];
  /** The step running now, in the backend's words ("Searching email", "Reading pages (2/3)"). */
  current: string | null;
  /** Characters of answer text written so far. */
  textChars: number;
};

const STEP_STATUSES = new Set<string>(["running", "awaiting_approval", "completed", "error", "cancelled", "interrupted"]);

type Part = { type?: unknown; text?: unknown; data?: unknown };

function partsOf(content: unknown): Part[] {
  return Array.isArray(content) ? (content.filter((p) => p && typeof p === "object") as Part[]) : [];
}

/** The progress in one assistant message's parts; null when it has no step journal (an answer saved before progress saves, or a user message). */
export function turnProgress(content: unknown): TurnProgress | null {
  const parts = partsOf(content);
  const journal = parts.find((p) => p.type === "data-activities");
  if (!journal) return null;
  const data = (journal.data ?? {}) as { activities?: unknown; timing?: { status?: unknown; activeDurationMs?: unknown } };
  const activities = Array.isArray(data.activities) ? data.activities : [];
  const steps = activities
    .filter((a): a is { id: unknown; sequence?: unknown; title?: unknown; progressTitle?: unknown; status?: unknown } => !!a && typeof a === "object")
    .map((a, index) => ({ a, order: typeof a.sequence === "number" ? a.sequence : index }))
    .sort((x, y) => x.order - y.order)
    .map(({ a }) => {
      const status = (typeof a.status === "string" && STEP_STATUSES.has(a.status) ? a.status : "running") as StepStatus;
      const title = status === "running" && typeof a.progressTitle === "string" && a.progressTitle.trim() ? a.progressTitle : typeof a.title === "string" ? a.title : "";
      return { id: String(a.id ?? ""), title: title.trim(), status };
    })
    .filter((s) => s.title);
  const timingStatus = data.timing?.status;
  const timing = timingStatus === "running" || timingStatus === "paused" || timingStatus === "completed" ? timingStatus : null;
  const activeMs = Number.isSafeInteger(data.timing?.activeDurationMs) ? (data.timing!.activeDurationMs as number) : null;
  const waiting = steps.find((s) => s.status === "awaiting_approval");
  const running = [...steps].reverse().find((s) => s.status === "running");
  const textChars = parts.reduce((n, p) => n + (p.type === "text" && typeof p.text === "string" ? p.text.length : 0), 0);
  return { timing, activeMs, steps, current: waiting?.title ?? running?.title ?? null, textChars };
}

/** The last message, when it is the assistant's: where a running turn writes. */
export function lastAssistant<T extends { role: string }>(messages: readonly T[] | undefined): T | null {
  const last = messages?.[messages.length - 1];
  return last && String(last.role).toLowerCase() === "assistant" ? last : null;
}

/**
 * Where a turn's clock started, on this phone's clock. The saved running time
 * moves only when a save lands, so it is anchored to when the phone first saw
 * each saved value, as the web does (the website's features/chat-thread/server-turn/live-elapsed.ts),
 * and the strip's clock counts up smoothly in between.
 */
export class ClockAnchor {
  private seen: { activeMs: number | null; startedAt: number } | null = null;

  /** The clock's start for this saved running time; with none saved yet, when the phone first saw the turn. */
  startedAt(activeMs: number | null, now: number): number {
    if (activeMs === null) {
      if (!this.seen) this.seen = { activeMs: null, startedAt: now };
      return this.seen.startedAt;
    }
    if (!this.seen || this.seen.activeMs !== activeMs) this.seen = { activeMs, startedAt: now - activeMs };
    return this.seen.startedAt;
  }

  reset(): void {
    this.seen = null;
  }
}
