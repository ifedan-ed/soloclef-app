// What the conversation list draws. The chat engine (spike S2, the chat
// engine branch) owns where messages come from; the list takes them as this
// shape. An answer being written is not a new message at every token: it
// carries a live source (an external store, as PedsHub Tools' chatStreams.ts
// is) that its row alone subscribes to, so the list's data changes only
// when a message is added.

export type LiveText = {
  subscribe: (onChange: () => void) => () => void;
  /** The text so far. */
  text: () => string;
  /** Still being written. */
  streaming: () => boolean;
};

export type ListMessage =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; text: string; live?: LiveText };

/** A live source over a value set from outside: for the benchmark and the tests (the chat engine has its own). */
export function liveText(initial = ""): LiveText & { set: (text: string, streaming?: boolean) => void } {
  let text = initial;
  let streaming = true;
  const listeners = new Set<() => void>();
  return {
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    text: () => text,
    streaming: () => streaming,
    set: (next, still = true) => {
      text = next;
      streaming = still;
      listeners.forEach((fn) => fn());
    },
  };
}
