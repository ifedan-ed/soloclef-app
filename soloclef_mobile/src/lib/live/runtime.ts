// The change stream's wiring (lib/live/eventStream.ts does the work): started
// for the signed-in account (src/app/(app)/_layout.tsx), stopped when they
// leave and at sign-out's first step ("streams"). Each batch of notices makes
// the matching cached reads stale (lib/live/invalidation.ts) and is then told
// to whoever listens (the chat engines: features/chat/chatStore.ts).
import type { QueryClient } from "@tanstack/react-query";
import { AppState } from "react-native";

import { onSignOut } from "../../features/auth/signOutSteps";
import { api } from "../api/instance";
import { readSseStream } from "../chat/sse";
import { isOnline, onOnlineChange } from "../net/net";
import { streamFetch } from "../net/streamFetch";
import { emitLiveChanges, setLiveConnection } from "./current";
import { EVENTS_PATH, EventStream, eventsRequest } from "./eventStream";
import { EVERY_LIVE_PATTERN, patternsFor, staleFilter } from "./invalidation";
import { dropZeroLeftovers } from "./zeroLeftovers";

/** Where the stream is asked for now (Change server moves it with everything else). */
export const eventsUrl = () => api.url(EVENTS_PATH);

let run: { accountId: string; stream: EventStream } | null = null;

/** Starts the stream for this account. Safe to call again. */
export function startLive(accountId: string, queryClient: QueryClient): void {
  if (run?.accountId === accountId) return;
  stopLive();
  dropZeroLeftovers();
  const stream = new EventStream({
    // expo/fetch on a phone: React Native's own fetch hands a body over only when it ends, which a stream never does.
    open: (lastEventId, signal) => api.fetchAuthed(EVENTS_PATH, eventsRequest(lastEventId, signal), streamFetch),
    read: readSseStream,
    // No state yet (the browser build at its first draw) counts as in front, as the chat engine reads it.
    isActive: () => AppState.currentState === "active" || AppState.currentState == null,
    onActive: (listener) => {
      const sub = AppState.addEventListener("change", (state) => listener(state === "active"));
      return () => sub.remove();
    },
    onOnline: (listener) =>
      onOnlineChange(() => {
        if (isOnline()) listener();
      }),
    onChanges: (changes) => {
      void queryClient.invalidateQueries(staleFilter(accountId, changes.flatMap(patternsFor)));
      emitLiveChanges(changes);
    },
    onResync: () => void queryClient.invalidateQueries(staleFilter(accountId, EVERY_LIVE_PATTERN)),
    onStatus: setLiveConnection,
  });
  run = { accountId, stream };
  stream.start();
}

/** Stops the stream (leaving the signed-in part of the app, or signing out). */
export function stopLive(): void {
  const current = run;
  run = null;
  current?.stream.stop();
}

// Sign-out's first step (features/auth/signOutSteps.ts), with the chat streams: nothing of the account is listened for after it.
onSignOut("streams", stopLive);
