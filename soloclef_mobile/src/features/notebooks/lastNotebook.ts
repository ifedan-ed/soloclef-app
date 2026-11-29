// A cold start reopens the last notebook if it was used within REOPEN_MS (the
// PedsHub Tools rule, plan §1); Back from it goes to the Notebooks home. Kept
// per account on the phone; forgotten at sign-out, and when that notebook is
// deleted or turns out to be gone (deleted elsewhere, access taken away), so
// a start never lands on a notebook that is no longer there.
import { readPref, removePrefs, writePref } from "../../lib/storage/prefs";
import { onSignOut } from "../auth/signOutSteps";

/** 12 hours. docs/limits.md, "Chat". */
export const REOPEN_MS = 12 * 3600_000;

export type LastNotebook = { notebookId: number; at: number };

const key = (accountId: string) => `last-notebook:${accountId}`;

export function rememberNotebook(accountId: string, notebookId: number, now = Date.now()): void {
  void writePref(key(accountId), { notebookId, at: now } satisfies LastNotebook);
}

/** The notebook to reopen, if it was used recently enough. */
export function toReopen(last: LastNotebook | null, now: number): LastNotebook | null {
  if (!last || typeof last.at !== "number" || typeof last.notebookId !== "number") return null;
  const age = now - last.at;
  return age >= 0 && age <= REOPEN_MS ? last : null;
}

/** Forget the last notebook if it is this one: it was deleted, or the server says it is not there. */
export async function forgetLastNotebook(accountId: string, notebookId: number): Promise<void> {
  const last = await readPref<LastNotebook>(key(accountId));
  if (last?.notebookId === notebookId) await removePrefs((k) => k === key(accountId));
}

let askedThisStart = false;

/** Once per start of the app: the notebook to reopen, or null. */
export async function reopenAtStart(accountId: string, now = Date.now()): Promise<LastNotebook | null> {
  if (askedThisStart) return null;
  askedThisStart = true;
  return toReopen(await readPref<LastNotebook>(key(accountId)), now);
}

onSignOut("cache", () => removePrefs((k) => k.startsWith("last-notebook:")));
