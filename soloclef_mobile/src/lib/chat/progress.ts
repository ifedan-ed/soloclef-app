// How a turn this phone is not streaming shows its progress (plan §3.3, §3.4):
// the backend saves the turn's steps, partial text and running time into the
// answer's row every 3 s while it runs (custom/docs/chat-turns.md), and the
// phone reads that row. One interface, two sources: a read per change notice
// while the change stream is connected (lib/chat/liveProgress.ts), or polling
// GET /threads/{id} at PROGRESS_POLL_MS while it is not. Screens never know
// which. Polling runs only while a turn is known to be running and the app is
// in front (the engine starts and stops it).
import type { SavedMessage } from "./parts";

/** A running turn's saved row is read this often when nothing pushes it: 4 s (the web's turn-status rate). docs/limits.md. */
export const PROGRESS_POLL_MS = 4000;

export interface LiveProgress {
  /** Read the thread's saved rows until the returned function is called; `onRows` gets each copy. */
  watch(threadId: number, onRows: (rows: SavedMessage[]) => void): () => void;
}

export type PollingDeps = {
  fetchRows: (threadId: number) => Promise<SavedMessage[]>;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  intervalMs?: number;
};

/** The polling source: a read at once, then one every PROGRESS_POLL_MS, never two at a time. */
export function pollingProgress({ fetchRows, setTimer = (run, ms) => setTimeout(run, ms), clearTimer = (h) => clearTimeout(h as ReturnType<typeof setTimeout>), intervalMs = PROGRESS_POLL_MS }: PollingDeps): LiveProgress {
  return {
    watch(threadId, onRows) {
      let stopped = false;
      let timer: unknown = null;
      const tick = async () => {
        timer = null;
        try {
          const rows = await fetchRows(threadId);
          if (!stopped) onRows(rows);
        } catch {
          // Offline or a blip: the next tick tries again.
        }
        if (!stopped) timer = setTimer(() => void tick(), intervalMs);
      };
      void tick();
      return () => {
        stopped = true;
        if (timer !== null) clearTimer(timer);
      };
    },
  };
}
