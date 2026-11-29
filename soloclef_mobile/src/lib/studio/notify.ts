// A word when an output this phone started finishes (plan §2.5): an in-app
// toast ("Your audio overview is ready") while the app is open; the push
// notification is the backend's (B9, on feat/sn-backend, not deployed) and
// reaches the phone through lib/push/. The web's studio-notify.ts: the
// outputs started here are remembered (the last 50), and one that was in
// flight at the last look and is ready or failed now has "just finished".
import { readPref, removePrefs, writePref } from "../storage/prefs";
import { isInFlight } from "./catalog";

/** The last 50 outputs started on this phone are remembered (the web's MAX_REMEMBERED). docs/limits.md, "Studio". */
export const MAX_REMEMBERED_STARTED = 50;

const PREF = "studio-started";

let started: number[] = [];
let loaded: Promise<void> | null = null;

export function loadStarted(): Promise<void> {
  if (!loaded) {
    loaded = readPref<number[]>(PREF).then((saved) => {
      if (Array.isArray(saved)) started = saved.filter((id) => Number.isSafeInteger(id));
    });
  }
  return loaded;
}

/** Remember an output this phone started, newest last, bounded. */
export function rememberStarted(current: readonly number[], outputId: number): number[] {
  return [...current.filter((id) => id !== outputId), outputId].slice(-MAX_REMEMBERED_STARTED);
}

export function markStarted(outputId: number): void {
  started = rememberStarted(started, outputId);
  void writePref(PREF, started);
}

export function startedHere(): readonly number[] {
  return started;
}

/**
 * A change of server (features/server/changeServer.ts): the ids remembered
 * are the old server's outputs, which another server's may share. Kept across
 * a sign-out on the same server, as the web keeps them per browser.
 */
export async function dropStartedOutputs(): Promise<void> {
  started = [];
  loaded = Promise.resolve();
  await removePrefs((key) => key === PREF);
}

type OutputLike = { id: number; status: string; title: string; kind: string };

/** Outputs the person started that have just finished: in flight at the last look, ready or failed now. */
export function justFinished<T extends OutputLike>(previous: ReadonlyMap<number, string>, outputs: readonly T[], startedIds: readonly number[]): T[] {
  return outputs.filter((output) => startedIds.includes(output.id) && isInFlight(previous.get(output.id) ?? "") && (output.status === "ready" || output.status === "failed"));
}

/** For tests. */
export function forgetStarted(): void {
  started = [];
  loaded = null;
}
