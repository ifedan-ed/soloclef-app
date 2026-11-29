// Whether the notebook's chat has a turn running, whoever started it (the
// laptop, another phone, this phone before a restart), for the chat and the
// working strip on every pane (plan §1, §3.4). The chat's engine
// (lib/chat/engine.ts) follows the turn itself: turn-status, the saved
// progress (lib/chat/liveProgress.ts), Stop. Something must tell it when to
// look, by the web's rules for a page that didn't start the turn
// (the website's features/chat-thread/server-turn/):
//
// - the change stream connected: its `chats` notice for the thread does
//   (features/chat/chatStore.ts hints the engine), so nothing is polled;
// - the stream not connected (offline, reconnecting, refused): this hook
//   hints the engine every TURN_POLL_MS while the notebook is in front, as
//   the phone has always done for a dropped stream (docs/live.md).
import { useEffect } from "react";

import { isRunning, type ChatEngine } from "../../../lib/chat/engine";
import { useStreamLive } from "../../../lib/live/current";
import type { Scope } from "../../notebooks/notebook/notebookQueries";
import { useChatState } from "../chatStore";

/** Without the stream: the engine looks at turn-status this often while the notebook is in front and idle: 4 s, the web's SERVER_TURN_POLL_MS. docs/limits.md, "Polling". */
export const TURN_POLL_MS = 4000;

/** Whether this hook polls: in front, the engine idle (a running turn is its own to follow), and the stream not connected. Pure. */
export function turnHintPolls(focused: boolean, streamLive: boolean, following: boolean): boolean {
  return focused && !streamLive && !following;
}

/**
 * Tells the notebook's chat engine to look at its turn every TURN_POLL_MS
 * while the change stream is not connected. The engine then shows the turn,
 * with its saved progress, in the chat and the working strip
 * (features/chat/chatStore.ts), and Stop works from there.
 */
export function useTurnHints(scope: Scope, engine: ChatEngine | null): void {
  const streamLive = useStreamLive();
  const state = useChatState(engine);
  const following = !!state && isRunning(state);
  const polls = !!engine && turnHintPolls(scope.focused, streamLive, following);
  useEffect(() => {
    if (!polls || !engine) return;
    const timer = setInterval(() => engine.hint(), TURN_POLL_MS);
    return () => clearInterval(timer);
  }, [engine, polls]);
}
