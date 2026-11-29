// The agent's tools switched off on this phone (plan §2.3 "+ menu: Manage
// tools"), per account: sent as `disabled_tools` with every
// turn, as the web sends what it keeps in the browser. One store, so the +
// sheet's switches and the chat that sends the next question see the same
// list the moment it changes (the web keeps them in one atom); kept with the
// phone's prefs, and removed at sign-out with the rest of the cache.
import { onSignOut } from "../../features/auth/signOutSteps";
import { readPref, removePrefs, writePref } from "../storage/prefs";

type Entry = { names: string[]; loaded: boolean };

const entries = new Map<string, Entry>();
const loading = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const EMPTY: string[] = [];
const PREFIX = "disabled-tools:";

const notify = () => listeners.forEach((fn) => fn());

/**
 * One list per account. (Before workspaces went, a list was kept per
 * account and workspace, "disabled-tools:<account>:<workspace>"; those are
 * left behind and go at sign-out with the rest, so a switch is set again
 * once after this update.)
 */
export const disabledToolsKey = (accountId: string) => `${PREFIX}${accountId}`;

export function subscribeDisabledTools(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** The list for a key (the same array until it changes, as useSyncExternalStore wants). */
export function disabledToolsOf(key: string): string[] {
  return entries.get(key)?.names ?? EMPTY;
}

export function disabledToolsLoaded(key: string): boolean {
  return entries.get(key)?.loaded ?? false;
}

/** Read once from the phone; a change made meanwhile wins over what was read. */
export function loadDisabledTools(key: string): Promise<void> {
  if (entries.get(key)?.loaded) return Promise.resolve();
  const known = loading.get(key);
  if (known) return known;
  const job = readPref<string[]>(key).then((value) => {
    loading.delete(key);
    if (entries.get(key)?.loaded) return;
    entries.set(key, { names: Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : EMPTY, loaded: true });
    notify();
  });
  loading.set(key, job);
  return job;
}

export function setDisabledTools(key: string, names: readonly string[]): void {
  const next = [...new Set(names)];
  entries.set(key, { names: next, loaded: true });
  void writePref(key, next);
  notify();
}

export function toggleDisabledTool(key: string, name: string): void {
  const was = disabledToolsOf(key);
  setDisabledTools(key, was.includes(name) ? was.filter((n) => n !== name) : [...was, name]);
}

/** A connector's group switch (the web's toggleToolGroup): all on when every one is off already, else all off. */
export function toggleDisabledGroup(key: string, names: readonly string[]): void {
  const was = disabledToolsOf(key);
  const allOff = names.every((n) => was.includes(n));
  setDisabledTools(key, allOff ? was.filter((n) => !names.includes(n)) : [...was, ...names]);
}

/** Sign-out (step 5, the cache): forgotten here and on the phone. */
export function forgetDisabledTools(): Promise<void> {
  entries.clear();
  loading.clear();
  notify();
  return removePrefs((k) => k.startsWith(PREFIX));
}

onSignOut("cache", forgetDisabledTools);
