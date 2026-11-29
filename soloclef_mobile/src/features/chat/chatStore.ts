// The app's chat engines (lib/chat/engine.ts), one per thread, over the
// app's one API client, and what they tell the rest of the app:
//
// - the working strip on every pane of the notebook ("Answer being written ·
//   0:42 · Stop", "Stopping…"), whichever pane is drawn;
// - the busy flag, so no over-the-air update restarts the app mid-answer
//   (lib/busy/busy.ts);
// - the app's state: on an iPhone going to the background a stream is let go
//   of (iOS would cut it off) and rejoined on return; coming back to the
//   front, or back online, every open chat looks again at turn-status;
// - sign-out's first step: every stream stopped and forgotten;
// - the change stream's `chats` notices (lib/live/): a turn started or ended
//   on a thread, anywhere, makes its engine look at turn-status.
//
// A turn this phone is not streaming shows its saved progress, read on each
// notice while the change stream is connected and polled otherwise
// (lib/chat/liveProgress.ts); the strip names the step the turn is on, in the
// backend's words.
import { useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

import { api } from "../../lib/api/instance";
import { setBusy } from "../../lib/busy/busy";
import { ChatEngine, isRunning, type ChatState } from "../../lib/chat/engine";
import { liveProgress, touchesThread } from "../../lib/chat/liveProgress";
import { streamFetch } from "../../lib/chat/streamFetch";
import { onLiveChanges } from "../../lib/live/current";
import { lastAssistant, turnProgress } from "../../lib/live/turnProgress";
import { onOnlineChange, isOnline } from "../../lib/net/net";
import { maybeAskPushPermission } from "../../lib/push/permission";
import { sheets } from "../../ui/sheets/sheetQueue";
import { onSignOut } from "../auth/signOutSteps";
import { setWork } from "../notebooks/working/workingStore";
import { stripStatus } from "./turn/stripStatus";

type Entry = { engine: ChatEngine; notebookId: number; off: () => void };

const engines = new Map<number, Entry>();
const titleListeners = new Set<(threadId: number, title: string) => void>();

/** The engine of a notebook's chat, made on first use. */
export function chatFor(threadId: number, { notebookId }: { notebookId: number }): ChatEngine {
  const known = engines.get(threadId);
  if (known) return known.engine;
  const engine = new ChatEngine(threadId, {
    api,
    fetchStream: streamFetch,
    isHidden: () => Platform.OS !== "web" && AppState.currentState !== "active",
    wrapProgress: (polling, fetchRows) => liveProgress(polling, fetchRows),
    onTitle: (title) => titleListeners.forEach((fn) => fn(threadId, title)),
  });
  const off = engine.subscribe(() => reflect(threadId, notebookId, engine));
  engines.set(threadId, { engine, notebookId, off });
  return engine;
}

/** The phase each chat was last seen in, to tell when this phone's own answer has just come in. */
const lastPhase = new Map<number, ChatState["phase"]>();

/** What the strip and the busy flag show for one chat. */
function reflect(threadId: number, notebookId: number, engine: ChatEngine): void {
  const s = engine.getState();
  const before = lastPhase.get(threadId);
  lastPhase.set(threadId, s.phase);
  // The first answer this phone streamed earns the app's one ask to send notifications (plan §6), once no sheet shows.
  if (before === "streaming" && s.phase === "settled") sheets.whenClear(() => void maybeAskPushPermission("answer"));
  const running = isRunning(s);
  setBusy(`chat:${threadId}`, running);
  setWork(
    notebookId,
    "chat",
    running
      ? [
          {
            key: String(threadId),
            kind: "answer",
            label: "Answer being written",
            // The step it is on ("Reading pages (2/3)"), from the stream or the saved progress.
            status: stripStatus(progressOf(s), s.stopping),
            startedAt: s.startedAt ?? undefined,
            stopping: s.stopping,
            stop: () => void engine.stop(),
          },
        ]
      : [],
  );
}

/** The running answer's steps, as the strip reads them. */
function progressOf(s: ChatState) {
  const last = lastAssistant(s.messages);
  return last ? turnProgress(last.parts) : null;
}

/** A chat named itself (data-thread-title-update): the notebook's own name may have changed with it. */
export function onChatTitle(fn: (threadId: number, title: string) => void): () => void {
  titleListeners.add(fn);
  return () => {
    titleListeners.delete(fn);
  };
}

export function useChatState(engine: ChatEngine | null): ChatState | null {
  return useSyncExternalStore(engine?.subscribe ?? noSubscribe, engine?.getState ?? none, engine?.getState ?? none);
}

const none = () => null;
const noSubscribe = () => () => {};

/** Every open chat looks at its turn again soon (the app came to the front, the connection came back). */
export function hintAllChats(): void {
  engines.forEach(({ engine }) => engine.hint());
}

/** Sign-out's first step (features/auth/signOutSteps.ts): stop reading every stream and forget every chat. The turns on the server are not touched. */
export function disposeAllChats(): void {
  engines.forEach(({ engine, notebookId, off }, threadId) => {
    off();
    engine.dispose();
    setBusy(`chat:${threadId}`, false);
    setWork(notebookId, "chat", []);
  });
  engines.clear();
  lastPhase.clear();
}

onSignOut("streams", disposeAllChats);

if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") hintAllChats();
    else if (state === "background") engines.forEach(({ engine }) => engine.background(Platform.OS));
  });
} else if (typeof document !== "undefined") {
  // The browser build: a tab coming back into view is the app coming to the front.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") hintAllChats();
  });
}

onOnlineChange(() => {
  if (isOnline()) hintAllChats();
});

// A `chats` notice for a thread with an engine (a turn started or ended there, its messages saved): the
// engine asks turn-status (SERVER_TURN_SETTLE_MS later), as the web does when its "AI is responding" flag
// changes. Only a connected stream sends notices; while it isn't, useTurnHints.ts polls instead.
onLiveChanges((changes) => {
  engines.forEach(({ engine, notebookId }, threadId) => {
    if (touchesThread(changes, threadId, notebookId)) engine.hint();
  });
});
