// Changes made on this phone that the server never got, when the server ends
// the session itself (Sign out everywhere, a password change, this phone
// signed out from the devices list on the website): a sign-out the person
// chose warns first (the Sign-out sheet) and wipes; this one can't ask, so
// instead of wiping them with the rest it keeps them for that account alone.
//
// What is kept: the outbox's waiting changes, its refused ones (with the
// note's text), and that account's note and chat drafts (prefs
// "note-draft:<account>:…", "draft:<account>:…"). Sealed with AES-GCM
// (expo-crypto) under a new key kept in SecureStore, this device only
// ("held-key.<account>"); the sealed copy and its counts in AsyncStorage
// ("sc:held:<account>"). Nothing else of the account stays: the cache and
// the files are wiped as for any sign-out.
//
// When the same account signs in again (restoreHeld, from the app's layout),
// the changes come back: the waiting ones are sent (a note's check still
// stops one changed on the web meanwhile), the refused ones are back under
// More → Not saved, the drafts in their boxes; then the sealed copy and its
// key are deleted. Another account signing in never sees them. The sign-in
// screen says how many are kept, with Discard (discardHeld). If sealing fails
// (no AES on this phone), nothing is kept and the sign-in screen says how
// many changes were lost. docs/auth.md, "Signing out"; docs/limits.md.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import { useEffect, useState } from "react";

import { readPrefs, writePref } from "../storage/prefs";
import { loadSecure, removeSecure, saveSecure } from "../storage/secure";
import { restore, snapshot, type OutboxItem, type Refused } from "./outbox";

const PREFIX = "sc:held:";
const keyName = (accountId: string) => `held-key.${accountId.replace(/[^A-Za-z0-9._-]/g, "_")}`;
const draftsOf = (accountId: string) => (key: string) => key.startsWith(`note-draft:${accountId}:`) || key.startsWith(`draft:${accountId}:`);

export type HeldCounts = { changes: number; refused: number; drafts: number };
export type HeldSummary = HeldCounts & { accountId: string; at: number };

type Bundle = { v: 1; accountId: string; at: number; items: OutboxItem[]; refused: Refused[]; prefs: Record<string, unknown> };
type Record_ = { sealed: string; counts: HeldCounts; at: number };

const total = (c: HeldCounts) => c.changes + c.refused + c.drafts;
const countsOf = (b: Bundle): HeldCounts => ({ changes: b.items.length, refused: b.refused.length, drafts: Object.keys(b.prefs).length });

/** Changes that couldn't be sealed at the last forced sign-out: said on the sign-in screen, then forgotten. */
let lost: HeldCounts | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

async function seal(bundle: Bundle): Promise<void> {
  const key = await AESEncryptionKey.generate();
  const sealed = await aesEncryptAsync(new TextEncoder().encode(JSON.stringify(bundle)), key);
  const record: Record_ = { sealed: await sealed.combined("base64"), counts: countsOf(bundle), at: bundle.at };
  await saveSecure(keyName(bundle.accountId), await key.encoded("base64"));
  await AsyncStorage.setItem(PREFIX + bundle.accountId, JSON.stringify(record));
}

async function unseal(accountId: string): Promise<Bundle | null> {
  const raw = await AsyncStorage.getItem(PREFIX + accountId);
  const keyText = await loadSecure(keyName(accountId));
  if (!raw || !keyText) return null;
  const record = JSON.parse(raw) as Record_;
  const key = await AESEncryptionKey.import(keyText, "base64");
  const bytes = (await aesDecryptAsync(AESSealedData.fromCombined(record.sealed), key, { output: "bytes" })) as Uint8Array;
  const bundle = JSON.parse(new TextDecoder().decode(bytes)) as Bundle;
  return bundle.accountId === accountId ? bundle : null;
}

async function forget(accountId: string): Promise<void> {
  await AsyncStorage.removeItem(PREFIX + accountId).catch(() => {});
  await removeSecure(keyName(accountId)).catch(() => {});
}

/**
 * Before a sign-out the server forced: seal this account's unsent changes and
 * drafts (with any already held for it). Null when there was nothing to keep.
 */
export async function holdUnsaved(accountId: string, now = Date.now()): Promise<HeldCounts | null> {
  const { items, refused } = await snapshot();
  const prefs = await readPrefs(draftsOf(accountId));
  let bundle: Bundle = { v: 1, accountId, at: now, items, refused, prefs };
  if (!total(countsOf(bundle))) return null;
  try {
    const earlier = await unseal(accountId).catch(() => null);
    if (earlier) bundle = { ...bundle, items: [...earlier.items, ...items.filter((i) => !earlier.items.some((e) => e.id === i.id))], refused: [...earlier.refused, ...refused.filter((r) => !earlier.refused.some((e) => e.id === r.id))], prefs: { ...earlier.prefs, ...prefs } };
    await seal(bundle);
    emit();
    return countsOf(bundle);
  } catch {
    // No AES here (or storage full): nothing is kept, and the sign-in screen says so.
    lost = countsOf(bundle);
    emit();
    return null;
  }
}

/** What is held, by account (counts only: nothing is unsealed). */
export async function heldSummaries(): Promise<HeldSummary[]> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
    const out: HeldSummary[] = [];
    for (const [key, raw] of await AsyncStorage.multiGet(keys)) {
      if (!raw) continue;
      try {
        const record = JSON.parse(raw) as Record_;
        out.push({ accountId: key.slice(PREFIX.length), at: record.at, ...record.counts });
      } catch {
        // Unreadable: not counted.
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** After this account's sign-in: its held changes come back (sent, listed, in their boxes), then are deleted. */
export async function restoreHeld(accountId: string): Promise<HeldCounts | null> {
  let bundle: Bundle | null;
  try {
    bundle = await unseal(accountId);
  } catch {
    bundle = null;
  }
  if (!bundle) return null;
  for (const [key, value] of Object.entries(bundle.prefs)) {
    if (draftsOf(accountId)(key)) await writePref(key, value);
  }
  await restore({ items: bundle.items, refused: bundle.refused });
  await forget(accountId);
  emit();
  return countsOf(bundle);
}

/** The sign-in screen's Discard: held changes (every account's, or one's) are deleted unread. */
export async function discardHeld(accountId?: string): Promise<void> {
  const ids = accountId ? [accountId] : (await heldSummaries()).map((h) => h.accountId);
  for (const id of ids) await forget(id);
  lost = null;
  emit();
}

/** The sign-in screen's line: what is held, and what a forced sign-out couldn't keep. */
export function useHeld(): { held: HeldCounts | null; lost: HeldCounts | null } {
  const [held, setHeld] = useState<HeldCounts | null>(null);
  const [lostNow, setLost] = useState<HeldCounts | null>(lost);
  useEffect(() => {
    let live = true;
    const read = () => {
      setLost(lost);
      void heldSummaries().then((all) => {
        if (!live) return;
        const sum = all.reduce((acc, h) => ({ changes: acc.changes + h.changes, refused: acc.refused + h.refused, drafts: acc.drafts + h.drafts }), { changes: 0, refused: 0, drafts: 0 });
        setHeld(total(sum) ? sum : null);
      });
    };
    read();
    listeners.add(read);
    return () => {
      live = false;
      listeners.delete(read);
    };
  }, []);
  return { held, lost: lostNow };
}

/** "3 changes and 1 draft" (what a count says on the sign-in screen and in the toast). */
export function heldWords(c: HeldCounts): string {
  const changes = c.changes + c.refused;
  const parts = [changes ? `${changes} ${changes === 1 ? "change" : "changes"}` : null, c.drafts ? `${c.drafts} ${c.drafts === 1 ? "draft" : "drafts"}` : null].filter(Boolean);
  return parts.join(" and ");
}
