// "Explain" on a Studio output (plan §2.5): the question goes to the
// notebook's chat, which answers from the sources. An output's page sits
// over the notebook, so the message is put here, the page goes back, and
// the notebook switches to Chat and sends it as soon as the chat can take a
// question (a turn running, or an approval waiting, holds it until then).
// Opened from a link with no notebook under it, the notebook is opened on
// Chat instead.
import { router } from "expo-router";
import { useEffect, useSyncExternalStore } from "react";

import { canSend, type ChatEngine } from "../../lib/chat/engine";

const pending = new Map<number, string>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

/** Ask the notebook's chat `message`, from an output's page. */
export function askInChat(notebookId: number, message: string): void {
  pending.set(notebookId, message);
  emit();
  if (router.canGoBack()) router.back();
  else router.replace({ pathname: "/notebook/[id]", params: { id: String(notebookId), pane: "chat" } });
}

export function pendingExplain(notebookId: number): string | null {
  return pending.get(notebookId) ?? null;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * For the notebook screen: when an Explain waits for this notebook, show
 * Chat and send it once the chat can take it.
 */
export function useExplainRequest(notebookId: number, engine: ChatEngine | null, showChat: () => void): void {
  const message = useSyncExternalStore(subscribe, () => pending.get(notebookId) ?? null, () => null);
  useEffect(() => {
    if (!message) return;
    showChat();
    if (!engine) return;
    const trySend = () => {
      if (pending.get(notebookId) !== message || !canSend(engine.getState())) return;
      pending.delete(notebookId);
      emit();
      void engine.send(message);
    };
    trySend();
    return engine.subscribe(trySend);
    // showChat is the screen's own setter; a new one would not change what is sent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, engine, notebookId]);
}

/** For tests. */
export function forgetExplains(): void {
  pending.clear();
  emit();
}
