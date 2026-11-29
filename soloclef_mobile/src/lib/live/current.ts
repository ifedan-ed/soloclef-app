// What the screen hooks read of the change stream: its connection (connected
// or not decides whether a hook polls) and the change notices themselves (the
// chat engines listen for their thread's). Set by lib/live/runtime.ts; kept
// apart from it so a screen's module never loads the stream's plumbing.
import { useSyncExternalStore } from "react";

import type { Change, LiveConnection } from "./types";

let connection: LiveConnection = { status: "stopped" };
const connectionListeners = new Set<() => void>();
const changeListeners = new Set<(changes: readonly Change[]) => void>();

function subscribeConnection(listener: () => void): () => void {
  connectionListeners.add(listener);
  return () => {
    connectionListeners.delete(listener);
  };
}

/** The stream's connection now. */
export function liveConnection(): LiveConnection {
  return connection;
}

/** The runtime's: the stream's connection changed. */
export function setLiveConnection(next: LiveConnection): void {
  if (next.status === connection.status && next.reason === connection.reason) return;
  connection = next;
  connectionListeners.forEach((l) => l());
}

/** Told each time the connection changes (not a hook: lib/chat/liveProgress.ts). */
export function onLiveConnection(listener: () => void): () => void {
  return subscribeConnection(listener);
}

/** Whether changes reach the phone now: when true, a hook does not poll for what the stream carries. */
export function isStreamLive(): boolean {
  return connection.status === "connected";
}

/** The connection, redrawn on each change (Report an issue names it). */
export function useLiveConnection(): LiveConnection {
  return useSyncExternalStore(subscribeConnection, liveConnection, liveConnection);
}

/** Whether the stream is connected, redrawn when that changes: the screen hooks' poll-or-not. */
export function useStreamLive(): boolean {
  return useSyncExternalStore(subscribeConnection, isStreamLive, isStreamLive);
}

/** Told each coalesced batch of change notices (after the runtime has made the matching reads stale). */
export function onLiveChanges(listener: (changes: readonly Change[]) => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

/** The runtime's: a batch arrived. A listener's failure is its own. */
export function emitLiveChanges(changes: readonly Change[]): void {
  changeListeners.forEach((l) => {
    try {
      l(changes);
    } catch {
      // One listener's error must not keep the batch from the others.
    }
  });
}
