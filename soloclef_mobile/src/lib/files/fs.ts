// The phone's files, behind one small interface (plan §5): the cache
// (cleared by the system when space is short, and by the app's own cap),
// the documents folder (Keep offline), and authenticated downloads into
// either. Expo's File and Directory on a phone; in the browser build and in
// tests there is no file system, so every caller asks `filesAvailable()`
// first and a test injects a fake with `useFs()`.
import { Platform } from "react-native";

import { api } from "../api/instance";

export interface Fs {
  /** The cache folder's URI. */
  cache(): string;
  /** The documents folder's URI (backed up unless excluded). */
  document(): string;
  join(...parts: string[]): string;
  exists(uri: string): boolean;
  isDirectory(uri: string): boolean;
  size(uri: string): number;
  mkdir(uri: string): void;
  delete(uri: string): void;
  list(uri: string): string[];
  download(url: string, toUri: string, headers: Record<string, string>, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
  readText(uri: string): Promise<string>;
  /** A file's bytes (a workbook to read on the phone). */
  readBytes(uri: string): Promise<Uint8Array>;
  writeText(uri: string, text: string): void;
}

/** The phone's own file system; null in the browser build. */
function expoFs(): Fs | null {
  if (Platform.OS === "web") return null;
  // Required here, not imported, so the browser build never loads the native module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fsModule = require("expo-file-system") as typeof import("expo-file-system");
  const { Directory, File, Paths } = fsModule;
  const node = (uri: string) => (uri.endsWith("/") ? new Directory(uri) : new File(uri));
  return {
    cache: () => Paths.cache.uri,
    document: () => Paths.document.uri,
    join: (...parts) => parts.map((p, i) => (i === 0 ? p.replace(/\/+$/, "") : p.replace(/^\/+|\/+$/g, ""))).join("/"),
    exists: (uri) => {
      try {
        return node(uri).exists;
      } catch {
        return false;
      }
    },
    isDirectory: (uri) => {
      try {
        return new Directory(uri).exists;
      } catch {
        return false;
      }
    },
    size: (uri) => {
      try {
        const f = new File(uri);
        return f.exists ? f.size : 0;
      } catch {
        return 0;
      }
    },
    mkdir: (uri) => new Directory(uri).create({ intermediates: true, idempotent: true }),
    delete: (uri) => {
      try {
        const dir = new Directory(uri);
        if (dir.exists) {
          dir.delete();
          return;
        }
        const f = new File(uri);
        if (f.exists) f.delete();
      } catch {
        // Already gone.
      }
    },
    list: (uri) => {
      try {
        return new Directory(uri).list().map((entry) => entry.uri);
      } catch {
        return [];
      }
    },
    download: async (url, toUri, headers, onProgress, signal) => {
      await File.downloadFileAsync(url, new File(toUri), { headers, idempotent: true, signal, onProgress: onProgress ? ({ bytesWritten, totalBytes }) => totalBytes > 0 && onProgress(bytesWritten / totalBytes) : undefined });
    },
    readText: (uri) => new File(uri).text(),
    readBytes: (uri) => new File(uri).bytes(),
    writeText: (uri, text) => new File(uri).write(text),
  };
}

let current: Fs | null | undefined;

export function fs(): Fs | null {
  if (current === undefined) current = expoFs();
  return current;
}

/** The phone has a file system the app may use (not the browser build). */
export function filesAvailable(): boolean {
  return fs() !== null;
}

/** For tests: a fake file system (null to be the browser build). */
export function useFs(fake: Fs | null | undefined): void {
  current = fake;
}

/** Filenames become titles elsewhere: keep the original, minus path separators. */
export function safeFilename(name: string): string {
  const cleaned = name.replace(/[/\\:*?"<>|\u0000-\u001f]/g, "_").trim();
  return cleaned || "file";
}

/**
 * An authenticated download to `toUri`. The headers carry this phone's
 * token, waited for no longer than READ_ANSWER_MS (lib/api/client.ts: a
 * refresh that never answers ends the wait, not the refresh); a 401 (the
 * token revoked or raced a rotation) is tried once more after a refresh.
 * It belongs to the server and the session of the moment it starts, as a
 * request through the client does (fetchAuthed): a sign-out or a change of
 * server since then fails it with ServerChangedError, never sent (again), so
 * no token minted before the change goes out after it, and no file of one
 * server is asked of another.
 */
export async function downloadAuthed(path: string, toUri: string, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void> {
  const system = fs();
  if (!system) throw new FilesUnavailableError();
  const started = api.moment();
  const url = api.url(path);
  const go = async () => {
    const headers = await api.authHeaders(false, { signal });
    api.stillSame(started, NOT_SENT);
    return system.download(url, toUri, headers, onProgress, signal);
  };
  try {
    await go();
  } catch (error) {
    // authHeaders() refreshes ahead of expiry, so a 401 here means the token was revoked or raced a
    // rotation: a request through the client refreshes the session (or ends it), then the download goes again.
    if (/\b401\b/.test(String(error))) {
      // Unless the session it was refused with has gone since: then nothing is refreshed or sent again.
      api.stillSame(started, NOT_SENT);
      await api.request("/users/me");
      await go();
      return;
    }
    throw error;
  }
}

const NOT_SENT = "You signed out, or the server changed, before this download could start.";

export class FilesUnavailableError extends Error {
  constructor() {
    super("Files are not available in the browser.");
    this.name = "FilesUnavailableError";
  }
}
