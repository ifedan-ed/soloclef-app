// Whether the app is locked right now (App lock, decision 13), kept outside
// React so the gate (LockGate.tsx), the settings page and the sign-in can all
// move it without effects setting state. The app starts locked: a cold start
// with the lock on always asks. Unlocking asks the phone (Face ID, Touch ID,
// fingerprint, or the phone's passcode as its own fallback).
//
//   noteAway(now, background) the app left the foreground: the cover goes up; the
//                            clock starts only in the background ("inactive" is also
//                            the phone's own unlock prompt, Control Centre, a call)
//   noteBack(now, grace)     back in front: the cover comes down; locked if away >= grace
//   ask()                    the phone's unlock prompt, once at a time
//   markUnlocked()           a fresh sign-in, or turning the lock on (both just proved who it is)
import * as LocalAuthentication from "expo-local-authentication";

import { APP_NAME } from "../../lib/appName/appName";
import { shouldLock } from "./appLock";

export type LockSnapshot = {
  /** Locked: the cover stays up with Unlock until the phone says yes. */
  locked: boolean;
  /** Away from the foreground: the cover is up so the app switcher shows nothing. */
  away: boolean;
  /** The phone's prompt is showing. */
  asking: boolean;
  /** Why the last try didn't unlock, in words. */
  problem: string | null;
};

let state: LockSnapshot = { locked: true, away: false, asking: false, problem: null };
let awayAt: number | null = null;
const listeners = new Set<() => void>();

function set(next: Partial<LockSnapshot>): void {
  state = { ...state, ...next };
  listeners.forEach((fn) => fn());
}

export const lockState = {
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },

  snapshot(): LockSnapshot {
    return state;
  },

  noteAway(now: number, background: boolean): void {
    if (background && awayAt === null) awayAt = now;
    if (!state.away) set({ away: true });
  },

  noteBack(now: number, graceSeconds: number): void {
    const lock = state.locked || (awayAt !== null && shouldLock(true, awayAt, now, graceSeconds));
    // Back from the background: the prompt may open by itself again. Back from
    // "inactive" (the prompt itself, cancelled) it waits for Unlock, or it would
    // open again and again.
    const problem = lock && awayAt === null ? state.problem : null;
    awayAt = null;
    set({ away: false, locked: lock, problem });
  },

  markUnlocked(): void {
    awayAt = null;
    set({ locked: false, problem: null });
  },

  async ask(): Promise<void> {
    if (state.asking || !state.locked) return;
    set({ asking: true, problem: null });
    try {
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: `Unlock ${APP_NAME}`, cancelLabel: "Not now" });
      set({ asking: false, locked: !result.success, problem: result.success ? null : "Not unlocked. Try again." });
    } catch {
      set({ asking: false, problem: "The phone couldn't unlock. Try again." });
    }
  },

  /** Tests: back to a cold start. */
  reset(): void {
    awayAt = null;
    state = { locked: true, away: false, asking: false, problem: null };
    listeners.forEach((fn) => fn());
  },
};
