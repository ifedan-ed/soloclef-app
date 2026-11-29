// The automatic file cache (plan §5): downloads the app made to show or
// open something (an output's file, a PDF preview, an infographic) stay in
// the phone's cache folder, 500 MB at most, the least recently used going
// first. What a person chose to keep (Keep offline, kept.ts) lives outside
// this cap. Each cached download is one folder, keyed by what it is for
// (an artifact and its generation), so a new generation is a new download.
// Wiped at sign-out (step 6, "files"). docs/limits.md, "Cache and offline".
import { onSignOut } from "../../features/auth/signOutSteps";
import { readPref, removePrefs, writePref } from "../storage/prefs";
import { downloadAuthed, FilesUnavailableError, fs, safeFilename } from "./fs";

/** The automatic cache holds at most 500 MB; the least recently used goes first. docs/limits.md, "Cache and offline". */
export const CACHE_MAX_BYTES = 500 * 1024 * 1024;

const FOLDER = "outputs";
const INDEX_PREF = "file-cache";

export type CacheEntry = { key: string; name: string; bytes: number; usedAt: number };

type Index = Record<string, CacheEntry>;
let index: Index | null = null;
let loading: Promise<Index> | null = null;

async function loadIndex(): Promise<Index> {
  if (index) return index;
  if (!loading) {
    loading = readPref<Index>(INDEX_PREF).then((saved) => {
      index = saved && typeof saved === "object" ? saved : {};
      return index;
    });
  }
  return loading;
}

async function saveIndex(): Promise<void> {
  if (index) await writePref(INDEX_PREF, index);
}

function root(): string {
  const system = fs();
  if (!system) throw new FilesUnavailableError();
  return system.join(system.cache(), FOLDER) + "/";
}

function folderOf(key: string): string {
  const system = fs()!;
  return system.join(root(), encodeURIComponent(key)) + "/";
}

/** The cached file for `key`, if it is there whole. */
export async function cachedFile(key: string, filename: string, now = Date.now()): Promise<string | null> {
  const system = fs();
  if (!system) return null;
  const idx = await loadIndex();
  const uri = system.join(folderOf(key), safeFilename(filename));
  if (!system.exists(uri) || system.size(uri) <= 0) {
    if (idx[key]) {
      delete idx[key];
      await saveIndex();
    }
    return null;
  }
  idx[key] = { key, name: safeFilename(filename), bytes: system.size(uri), usedAt: now };
  await saveIndex();
  return uri;
}

/**
 * Download `path` (a backend path) into the cache under `key`, or hand back
 * the copy already there. After a download the cache is brought back under
 * its cap, this download staying.
 */
export async function downloadToCache(path: string, filename: string, key: string, onProgress?: (fraction: number) => void, signal?: AbortSignal, now = Date.now()): Promise<string> {
  const system = fs();
  if (!system) throw new FilesUnavailableError();
  const have = await cachedFile(key, filename, now);
  if (have) return have;
  const folder = folderOf(key);
  system.mkdir(folder);
  const uri = system.join(folder, safeFilename(filename));
  await downloadAuthed(path, uri, onProgress, signal);
  const idx = await loadIndex();
  idx[key] = { key, name: safeFilename(filename), bytes: system.size(uri), usedAt: now };
  await saveIndex();
  await evictToCap(CACHE_MAX_BYTES, key);
  return uri;
}

/** What the cache holds, the most recently used first. */
export async function cacheEntries(): Promise<CacheEntry[]> {
  const idx = await loadIndex();
  return Object.values(idx).sort((a, b) => b.usedAt - a.usedAt);
}

export async function cacheBytes(): Promise<number> {
  return (await cacheEntries()).reduce((sum, e) => sum + e.bytes, 0);
}

/** Drop the least recently used downloads until the cache is under `max`; `keep` is never dropped. */
export async function evictToCap(max = CACHE_MAX_BYTES, keep?: string): Promise<CacheEntry[]> {
  const system = fs();
  if (!system) return [];
  const idx = await loadIndex();
  const entries = Object.values(idx).sort((a, b) => a.usedAt - b.usedAt);
  let total = entries.reduce((sum, e) => sum + e.bytes, 0);
  const dropped: CacheEntry[] = [];
  for (const entry of entries) {
    if (total <= max) break;
    if (entry.key === keep) continue;
    system.delete(folderOf(entry.key));
    delete idx[entry.key];
    total -= entry.bytes;
    dropped.push(entry);
  }
  if (dropped.length) await saveIndex();
  return dropped;
}

/** Everything in the cache goes (Offline and storage → Clear cache; sign-out). */
export async function clearCache(): Promise<void> {
  const system = fs();
  if (system) {
    try {
      system.delete(root());
    } catch {
      // Already gone.
    }
  }
  index = {};
  loading = null;
  await removePrefs((k) => k === INDEX_PREF);
}

/** For tests. */
export function forgetCacheIndex(): void {
  index = null;
  loading = null;
}

onSignOut("files", clearCache);
