// Where a running turn's saved progress comes from (plan §3.3, §3.4), the
// chat engine's `progress` (lib/chat/progress.ts). The backend saves the
// turn's steps and partial text into its answer's row every 3 s, and each
// save sends a `chats` notice for the thread on the change stream
// (lib/live/). While the stream is connected, the rows are read once when the
// watch starts (or the stream reconnects: notices may have been missed) and
// again on each notice for this thread, so nothing is polled. While it is
// not connected, the polling source reads GET /threads/{id} every
// PROGRESS_POLL_MS, as it always has: the phone's documented behaviour for a
// dropped stream (docs/live.md). It switches by itself either way; the engine
// never knows which, and neither do the screens.
import { isStreamLive, onLiveChanges, onLiveConnection } from "../live/current";
import type { Change } from "../live/types";
import type { SavedMessage } from "./parts";
import type { LiveProgress } from "./progress";

/** What the source needs of the change stream (lib/live/current.ts; a fake in tests). */
export type StreamHooks = {
  isLive(): boolean;
  onConnection(listener: () => void): () => void;
  onChanges(listener: (changes: readonly Change[]) => void): () => void;
};

const STREAM: StreamHooks = { isLive: isStreamLive, onConnection: onLiveConnection, onChanges: onLiveChanges };

/**
 * Whether a batch of notices speaks of this thread: a `chats` notice naming
 * it, or one naming no thread (of its notebook, when both are known). Pure.
 */
export function touchesThread(changes: readonly Change[], threadId: number, notebookId?: number): boolean {
  return changes.some((c) => c.type === "chats" && (c.id !== undefined ? c.id === threadId : c.notebookId === undefined || notebookId === undefined || c.notebookId === notebookId));
}

/** The progress source over the change stream, with `polling` for while it is not connected; `fetchRows` is one read of the saved rows. */
export function liveProgress(polling: LiveProgress, fetchRows: (threadId: number) => Promise<SavedMessage[]>, stream: StreamHooks = STREAM): LiveProgress {
  return {
    watch(threadId, onRows) {
      let stopped = false;
      let stopPolling: (() => void) | null = null;
      let wasLive = false;
      let reading = false;
      let readAgain = false;

      // One read at a time; a notice during a read asks for one more after it, never a pile of them.
      const read = async () => {
        if (reading) {
          readAgain = true;
          return;
        }
        reading = true;
        try {
          do {
            readAgain = false;
            try {
              const rows = await fetchRows(threadId);
              if (!stopped) onRows(rows);
            } catch {
              // A blip: the next save's notice (3 s) reads again; a dropped stream hands over to polling.
            }
          } while (readAgain && !stopped);
        } finally {
          reading = false;
        }
      };

      const choose = () => {
        if (stopped) return;
        if (stream.isLive()) {
          stopPolling?.();
          stopPolling = null;
          if (!wasLive) {
            wasLive = true;
            void read();
          }
        } else {
          wasLive = false;
          if (!stopPolling) {
            stopPolling = polling.watch(threadId, (rows) => {
              if (!stopped) onRows(rows);
            });
          }
        }
      };

      const offConnection = stream.onConnection(choose);
      const offChanges = stream.onChanges((changes) => {
        if (!stopped && stream.isLive() && touchesThread(changes, threadId)) void read();
      });
      choose();
      return () => {
        stopped = true;
        offConnection();
        offChanges();
        stopPolling?.();
      };
    },
  };
}
