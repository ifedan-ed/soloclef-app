// Where the saved cache goes (AsyncStorage, "sc:cache"), sealed for a moment
// at sign-out. The persister writes at most once a second
// (CACHE_WRITE_THROTTLE_MS) with the cache as it was when the write was asked
// for, so a write asked for just before sign-out landed after the cache was
// removed, and put the last account's notebooks back on the phone (seen in
// the browser tests, 2026-10-10). For CACHE_SEAL_MS after sign-out every
// write is dropped; then the cache is removed again.
//
// Each write also says which server's lists it holds (cachePersister): the
// buster of the server chosen when the lists were taken, never the one the
// provider was first drawn with.
//
// And what comes back is checked before anything draws it (lib/cache/
// restore.ts): each entry against its key's contract, the same shapes the
// server's answers are checked with. An entry that no longer fits (saved from
// an older server, or by an app that stored it in another shape) is left out
// and its screen reads the server instead; the rest is restored as it was
// (docs/data.md, "The saved cache").
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";

import { isDefaultServer, serverUrl } from "../api/server";
import { checkRestored, type StampedClient } from "../cache/restore";
import type { SavedContract } from "../cache/savedContract";

/** The saved cache's key, for every server: the one every install already has. */
export const CACHE_KEY = "sc:cache";

/** The persister's own throttle: one write a second. docs/limits.md, "Cache and offline". */
export const CACHE_WRITE_THROTTLE_MS = 1000;
/** Writes dropped for 2 s after sign-out: longer than one throttled write. docs/limits.md. */
export const CACHE_SEAL_MS = 2000;

let sealedUntil = 0;

export const cacheStorage = {
  getItem: (key: string) => AsyncStorage.getItem(key),
  setItem: (key: string, value: string) => (Date.now() < sealedUntil ? Promise.resolve() : AsyncStorage.setItem(key, value)),
  removeItem: (key: string) => AsyncStorage.removeItem(key),
};

/** Sign-out: no write for CACHE_SEAL_MS, then `remove` once more. */
export function sealCache(remove: () => unknown, now = Date.now()): void {
  sealedUntil = now + CACHE_SEAL_MS;
  setTimeout(() => void remove(), CACHE_SEAL_MS);
}

export function isCacheSealed(now = Date.now()): boolean {
  return now < sealedUntil;
}

/**
 * The saved cache is for one server: it is restored only for the server it
 * was saved against (the persister's `buster`). The default's stays "1", the
 * cache every install already has; another server's adds its address. A
 * change of server clears the cache anyway (features/server/changeServer.ts):
 * this keeps one that survived it from ever showing.
 */
export function cacheBuster(server: string = serverUrl()): string {
  return isDefaultServer(server) ? "1" : `1 ${server}`;
}

/**
 * The persister the root layout hands PersistQueryClientProvider (src/app/_layout.tsx).
 * The provider reads its options once, at its first render, so the buster it
 * stamps on each save stayed the first server's after a change of server in
 * the same run: the next start then restored another server's lists as this
 * one's, or threw this one's away. Here each save carries the buster of the
 * server chosen when its lists were taken, and a save still waiting for its
 * turn (up to CACHE_WRITE_THROTTLE_MS) when the server changes is dropped, not
 * written under the new server's name. The restore at start compares with the
 * server chosen then (the provider's buster, read after the choice is loaded).
 */
export type CachePersisterOptions = {
  /** Every key that may be saved, and what its data must be (features/savedCache/contracts.ts). */
  contracts: readonly SavedContract[];
  /** The running JavaScript's id (lib/appVersion/runningBuild.ts), stamped on each write. */
  build: () => string;
  storage?: typeof cacheStorage;
};

export function cachePersister({ contracts, build, storage = cacheStorage }: CachePersisterOptions): Persister {
  const inner = createAsyncStoragePersister({
    storage,
    key: CACHE_KEY,
    throttleTime: CACHE_WRITE_THROTTLE_MS,
    serialize: (client: PersistedClient) => {
      // Thrown, the write is dropped (the persister keeps no error and tries no other).
      if (client.buster !== cacheBuster()) throw new Error("The server changed before the saved cache was written.");
      return JSON.stringify(client);
    },
  });
  return {
    persistClient: (client) => inner.persistClient({ ...client, buster: cacheBuster(), writtenBy: build() } as StampedClient),
    // Checked before the provider hydrates it: nothing that fails its contract is ever drawn.
    restoreClient: async () => {
      const saved = (await inner.restoreClient()) as StampedClient | undefined;
      return saved ? checkRestored(saved, contracts, build()).client : saved;
    },
    removeClient: () => inner.removeClient(),
  };
}
