// Tells the server while the app is in front, so it sends no push the person
// would see in the app anyway (PUT /api/v1/presence; the web's tabs do the
// same, soloclef_web/features/presence). The server forgets a mark after
// 150 s, so the app beats well inside that while active, and says "gone" the
// moment it goes to the background, rather than leaving pushes held back
// until the mark runs out. Nothing is sent while the app is in the background
// apart from that one "gone".
import * as Crypto from "expo-crypto";

import { api } from "../api/instance";

/** How often the app beats while in front: under half the server's 150 s, so one lost beat never lets the mark lapse. docs/limits.md, "Inbox and push". */
export const PRESENCE_BEAT_MS = 60_000;

/** The part of React Native's AppState the heartbeat reads; a stand-in in tests. */
export type AppStateLike = {
  readonly currentState: string | null;
  addEventListener(type: "change", listener: (state: string) => void): { remove(): void };
};

/** One beat. It must never throw: a lost beat is a missed hint, not an error. */
export type SendPresence = (active: boolean) => void;

/**
 * Starts beating for this app and returns the function that stops it.
 * Stopping (signing out) also says the app is gone, if it had said it was here.
 */
export function startPresence({ appState, send }: { appState: AppStateLike; send: SendPresence }): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;
  // Whether the server was last told the app is here: "gone" is said once, and only after "here".
  let present = false;

  const here = () => {
    present = true;
    send(true);
    if (timer === null) timer = setInterval(() => send(true), PRESENCE_BEAT_MS);
  };
  const gone = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    if (!present) return;
    present = false;
    send(false);
  };
  // "inactive" (iOS: the app switcher, a call coming in, Control Centre) counts as gone: the app is not being looked at.
  const follow = (state: string | null) => (state === "active" ? here() : gone());

  const subscription = appState.addEventListener("change", follow);
  follow(appState.currentState);
  return () => {
    subscription.remove();
    gone();
  };
}

/** This app process's name in the beats: random, made once per start, 32 hex characters (the server takes 8 to 64 of [A-Za-z0-9_-]). */
let processClientId: string | null = null;

export function presenceClientId(random: (n: number) => Uint8Array = (n) => Crypto.getRandomBytes(n)): string {
  if (processClientId === null) {
    processClientId = Array.from(random(16), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  return processClientId;
}

/**
 * One beat through the app's API client (this phone's session, sent only to
 * its own server). A failure is dropped without a word: it is a hint to hold
 * back pushes, never something to show.
 */
export function sendPresence(clientId: string, active: boolean): void {
  api.request("/api/v1/presence", { method: "PUT", body: { client_id: clientId, active } }).catch(() => {});
}
