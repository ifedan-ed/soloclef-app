// Changes made on this phone, kept until the server has them (plan §3.3:
// note edits, source switches, pin, rename, customize, mark read, flashcard
// and quiz progress, report-suggestion add and dismiss; never a chat send or
// anything else that costs credits). Carried from PedsHub Tools' outbox.
// Each is sent at once when online;
// offline (or on a dropped connection)
// it waits here, on the phone, and the queue is sent in order as soon as
// the connection is back — before anything is refreshed, so what the
// server says afterwards already includes it. A change the server refuses
// for good is never dropped without a word: it is kept in `refused()` with
// the server's reason (and the note's text, to copy back), the person is told
// at once (features/sync/RefusedToasts.tsx, through onRefused), and More → Not saved lists it until it is
// dismissed. Retries: docs/limits.md, "Cache and offline".
//
// A change may carry a check (`check`): before it is sent, the outbox reads
// that path and, when the server's `updated_at` there is newer than the one
// the change started from, does not send it. It goes to refused() as
// CONFLICT (409), with its text, for the screen to offer "Keep mine" (sent
// again with no check) or the other version. A notes editor asks for the
// check until its first save of a session lands (features/notes/noteSave.ts),
// so an edit made offline never quietly replaces one made on the web
// meanwhile. When a change lands and the server's answer has an
// `updated_at`, a newer change with the same key waiting behind it starts
// from that, so a phone's own saves never look like someone else's.
import AsyncStorage from "@react-native-async-storage/async-storage";

import { ApiError, NetworkError, ServerChangedError } from "../api/errors";
import { api } from "../api/instance";
import { isOnline, onOnlineChange } from "../net/net";

/** Read `path` before sending; do not send if its `updated_at` is newer than `updatedAt`. */
export type Check = { path: string; updatedAt: string };

/** `goneIsDone`: a 404 means the thing was deleted meanwhile (on the website, say), which leaves nothing to change: the change is done, not refused. */
type Item = { id: string; method: "POST" | "PUT" | "PATCH" | "DELETE"; path: string; body?: unknown; key?: string; label?: string; at: number; check?: Check; goneIsDone?: boolean };

/** A change waiting to go, as kept (for held.ts). */
export type OutboxItem = Item;

/** A change the server took, with its answer. */
export type Sent = { id: string; key?: string; body?: unknown; response: unknown };

/** The status refused() gives a change the check stopped (changed elsewhere meanwhile). */
export const CONFLICT = 409;

/** A change the server refused for good: what it was, why, and (for a note)
 * its text, so nothing typed is lost without the person knowing. */
export type Refused = { id: string; what: string; reason: string; status: number; at: number; refusedAt: number; text?: string; key?: string; method?: Item["method"]; path?: string; body?: unknown; label?: string };

const KEY = "sc:outbox";
const REFUSED_KEY = "sc:outbox-refused";
let items: Item[] = [];
let refusedItems: Refused[] = [];
const refusedListeners = new Set<(r: Refused) => void>();
const sentListeners = new Set<(s: Sent) => void>();
let loaded = false;
let flushing: Promise<void> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
/** A send that could not go is tried again after 2 s, doubling up to 60 s. docs/limits.md. */
export const RETRY_FIRST_MS = 2000;
export const RETRY_MAX_MS = 60_000;
let backoff = RETRY_FIRST_MS;
// The last send stopped on trouble (no route to the server, a 5xx, a 429)
// while the phone says it is online; cleared when a send goes through.
let troubled = false;
const listeners = new Set<() => void>();
const afterSync = new Set<() => void>();

/**
 * A change kept on this phone before the server lost its workspaces names
 * its path under one (`/api/v1/workspaces/7/notebooks/3`); the server now
 * answers the same change at `/api/v1/notebooks/3`. So a kept path is read
 * without the prefix, and the change still goes. One the server has no route
 * for any more (a notebook note's old save) is refused by it and kept in
 * refused() with its text, never dropped.
 */
export function withoutWorkspace(path: string): string {
  return path.replace(/^\/api\/v1\/workspaces\/\d+\//, "/api/v1/");
}

function current(item: Item): Item {
  const path = withoutWorkspace(item.path);
  const check = item.check ? { ...item.check, path: withoutWorkspace(item.check.path) } : undefined;
  return path === item.path && check?.path === item.check?.path ? item : { ...item, path, ...(check ? { check } : {}) };
}

async function load() {
  if (loaded) return;
  try { items = (JSON.parse((await AsyncStorage.getItem(KEY)) || "[]") as Item[]).map(current); } catch { items = []; }
  try { refusedItems = JSON.parse((await AsyncStorage.getItem(REFUSED_KEY)) || "[]"); } catch { refusedItems = []; }
  loaded = true;
}

async function persist() {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(items)); } catch { /* storage full: still in memory */ }
  try { await AsyncStorage.setItem(REFUSED_KEY, JSON.stringify(refusedItems)); } catch { /* still in memory */ }
  listeners.forEach((l) => l());
}

const plain = (html: string) => html.replace(/<(br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&")
  .replace(/\n{3,}/g, "\n\n").trim();

// "Save note “Clinic follow-up”": the label, and the title when there is one.
function describe(it: Item): string {
  const body = (it.body || {}) as { title?: unknown };
  const title = typeof body.title === "string" && body.title.trim() ? ` “${body.title.trim()}”` : "";
  return `${it.label || `${it.method} ${it.path}`}${title}`;
}

// A note's own words, to copy back: its title and its text (Markdown as
// `content` or `source_markdown`; Tools' HTML `body` as plain text).
function textOf(it: Item): string | undefined {
  const body = (it.body || {}) as { title?: unknown; body?: unknown; content?: unknown; source_markdown?: unknown };
  const words = typeof body.content === "string" ? body.content : typeof body.source_markdown === "string" ? body.source_markdown : typeof body.body === "string" ? plain(body.body) : "";
  const parts = [typeof body.title === "string" ? body.title.trim() : "", words.trim()].filter(Boolean);
  return parts.length ? parts.join("\n\n") : undefined;
}

const updatedAtOf = (value: unknown): string | null => {
  const at = (value as { updated_at?: unknown } | null)?.updated_at;
  return typeof at === "string" && at ? at : null;
};

// The server writes microseconds ("…24.339791Z"); milliseconds are what every
// JS engine's Date.parse reads, Hermes included.
const toMs = (at: string) => Date.parse(at.replace(/(\.\d{3})\d+/, "$1"));

/** Whether the server's updated_at is later than the one a change started from. */
export const newer = (server: string, base: string) => {
  const a = toMs(server);
  const b = toMs(base);
  return Number.isFinite(a) && Number.isFinite(b) ? a > b : server !== base;
};

let seq = 0;
const newId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** Send a change now, or keep it for later. `key` replaces an older change
 * with the same key that hasn't gone yet (the latest text of a note). */
export async function send(method: Item["method"], path: string, body?: unknown, opts: { key?: string; label?: string; check?: Check; goneIsDone?: boolean } = {}) {
  await load();
  if (opts.key) items = items.filter((i) => i.key !== opts.key);
  items.push({ id: newId(), method, path, body, key: opts.key, label: opts.label, at: Date.now(), check: opts.check, ...(opts.goneIsDone ? { goneIsDone: true } : {}) });
  await persist();
  return flush();
}

/** Send what's waiting, in order. Stops at the first one that can't go yet
 * (no connection, server trouble) and leaves it and the rest for later; a
 * change the server refuses for good (the note was deleted on the web, say)
 * leaves the queue and is kept in refused() with the server's reason, and the
 * person is told (onRefused). A send that could not go is tried again after
 * 2 s, doubling to a minute. docs/limits.md. */
export function flush(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    await load();
    let sent = 0;
    let stuck = false;
    while (items.length && isOnline()) {
      const it = items[0];
      let refusal: { status: number; reason: string } | null = null;
      try {
        if (it.check) {
          const now = await api.request(it.check.path);
          const there = updatedAtOf(now);
          if (there && newer(there, it.check.updatedAt)) {
            refusal = { status: CONFLICT, reason: "Changed somewhere else while this phone had it. Your version is kept here." };
          }
        }
        if (!refusal) {
          const response = await api.request(it.path, { method: it.method, body: it.method === "DELETE" ? undefined : (it.body ?? {}) });
          // A newer change of the same thing, waiting, starts from what the server just said.
          const at = updatedAtOf(response);
          if (at && it.key) items = items.map((i) => (i.id !== it.id && i.key === it.key && i.check ? { ...i, check: { ...i.check, updatedAt: at } } : i));
          const done: Sent = { id: it.id, key: it.key, body: it.body, response };
          sentListeners.forEach((fn) => fn(done));
        }
      } catch (e) {
        // Overtaken by a sign-out or a change of server (lib/api/client.ts): never sent, so waiting, not refused.
        // Its own 409 is not a server's; the sign-out's cleanup takes the queue (or seals it for its account).
        if (e instanceof ServerChangedError) { stuck = true; break; }
        const status = e instanceof ApiError ? e.status : e instanceof NetworkError ? 0 : -1;
        if (status === -1) { stuck = true; break; }
        if (status === 0 || status === 401 || status === 408 || status === 429 || status >= 500) { stuck = true; break; }
        // Gone already (a notification deleted on the website): nothing left to change. Once the queue
        // is empty, onSynced reads the screens again, and the gone thing leaves them.
        if (!(status === 404 && it.goneIsDone)) refusal = { status, reason: (e instanceof Error && e.message) || "The server refused it" };
      }
      if (refusal) {
        const entry: Refused = {
          id: it.id, what: describe(it), status: refusal.status, at: it.at, refusedAt: Date.now(), text: textOf(it), reason: refusal.reason,
          key: it.key, method: it.method, path: it.path, body: it.body, label: it.label,
        };
        refusedItems = [...refusedItems.filter((r) => r.id !== it.id), entry];
        refusedListeners.forEach((fn) => fn(entry));
      }
      // By its id: a newer save with the same key, made while this one was on
      // its way, has already taken it out of the queue and must stay.
      items = items.filter((i) => i.id !== it.id);
      sent += 1;
      await persist();
    }
    if (sent && !items.length) afterSync.forEach((fn) => fn());
    const wasTroubled = troubled;
    troubled = stuck && isOnline() && items.length > 0;
    if (troubled !== wasTroubled) listeners.forEach((l) => l());
    // Online but the send failed (a connection that has just come back, a
    // busy server): try again shortly, waiting longer each time, up to a minute.
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    if (stuck && isOnline()) {
      retryTimer = setTimeout(() => { retryTimer = null; flush(); }, backoff);
      backoff = Math.min(backoff * 2, RETRY_MAX_MS);
    } else {
      backoff = RETRY_FIRST_MS;
    }
  })().finally(() => { flushing = null; });
  return flushing;
}

export function pending(): number {
  return items.length;
}

/** Online, but the last try could not reach the server (or it was busy): retrying. */
export function isTroubled(): boolean {
  return troubled;
}

/** Whether a change with this key is still waiting to go. */
export function isWaiting(key: string): boolean {
  return items.some((i) => i.key === key);
}

/** Called once for each change the server takes, with its answer. */
export function onSent(fn: (s: Sent) => void): () => void {
  sentListeners.add(fn);
  return () => { sentListeners.delete(fn); };
}

/** Send a refused change again as it was, with no check ("Keep mine"). */
export async function retryRefused(id: string) {
  await load();
  const r = refusedItems.find((x) => x.id === id);
  if (!r || !r.method || !r.path) return;
  refusedItems = refusedItems.filter((x) => x.id !== id);
  await persist();
  return send(r.method, r.path, r.body, { key: r.key, label: r.label });
}

/** Changes still waiting, oldest first (what signing out would lose). */
export function waiting(): { label?: string; at: number }[] {
  return items.map((i) => ({ label: i.label, at: i.at }));
}

/** Changes the server refused for good, oldest first, until dismissed. */
export function refused(): Refused[] {
  return refusedItems;
}

/** Called once for each change the server refuses for good. */
export function onRefused(fn: (r: Refused) => void): () => void {
  refusedListeners.add(fn);
  return () => { refusedListeners.delete(fn); };
}

/** The person has read it: take one (or, with no id, every one) off the list. */
export async function dismissRefused(id?: string) {
  await load();
  refusedItems = id ? refusedItems.filter((r) => r.id !== id) : [];
  await persist();
}

/** Take back changes that haven't gone yet (a note deleted before it was sent, a Mark read of a notification deleted), by key. */
export async function drop(keys: string | readonly string[]) {
  await load();
  const gone = new Set(typeof keys === "string" ? [keys] : keys);
  const kept = items.filter((i) => !i.key || !gone.has(i.key));
  if (kept.length === items.length) return;
  items = kept;
  await persist();
}

/** What is waiting and what the server refused, as kept: held.ts seals them before a sign-out the server forced wipes them. */
export async function snapshot(): Promise<{ items: OutboxItem[]; refused: Refused[] }> {
  await load();
  return { items: items.map((i) => ({ ...i })), refused: refusedItems.map((r) => ({ ...r })) };
}

/**
 * Changes held for this account come back after its sign-in (held.ts): the
 * waiting ones go before anything made since (they are older) and are sent;
 * the refused ones are back on the Not saved list. A change already here
 * (the same id) is not doubled.
 */
export async function restore(held: { items: OutboxItem[]; refused: Refused[] }): Promise<void> {
  await load();
  const ids = new Set(items.map((i) => i.id));
  const keys = new Set(items.filter((i) => i.key).map((i) => i.key));
  // A newer change of the same thing made since replaces the held one, as send() would.
  items = [...held.items.filter((i) => !ids.has(i.id) && !(i.key && keys.has(i.key))), ...items];
  const refusedIds = new Set(refusedItems.map((r) => r.id));
  refusedItems = [...held.refused.filter((r) => !refusedIds.has(r.id)), ...refusedItems];
  await persist();
  void flush();
}

/** Forget everything waiting, and every refusal (signing out). */
export async function clear() {
  items = [];
  refusedItems = [];
  try { await AsyncStorage.multiRemove([KEY, REFUSED_KEY]); } catch { /* unreadable: nothing kept to remove */ }
  listeners.forEach((l) => l());
}

export function onChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Called once everything waiting has reached the server. */
export function onSynced(fn: () => void): () => void {
  afterSync.add(fn);
  return () => afterSync.delete(fn);
}

// Back online: send what's waiting first.
onOnlineChange(() => { if (isOnline()) flush(); });
load().then(() => { listeners.forEach((l) => l()); flush(); });
