// Files from the server, and files the app writes, handed to the system
// (plan §5 "Downloads"): a document's original, an answer as a PDF, a
// saved artifact, a sandbox file, an image, a run list as CSV, the
// knowledge-base ZIP. Fetched with this phone's session into the cache (never
// a token in a URL) and handed to the share sheet (Open in…, Save to Files,
// AirDrop, Mail, Save Image), which opens only once no sheet shows (the
// one-modal rule, ui/sheets' whenClear). In the browser build (tests and
// screenshots only) each is a browser download instead.
//
// Where they land: a document's original for the PDF page goes into the
// automatic file cache (lib/files/fileCache.ts, keyed by its file id and
// size), with Studio's outputs. A file handed to the share sheet lands in
// the cache's "downloads" folder (artifacts, sandbox files, the files the
// app writes) or its "exports" folder (the ZIP, under the server's name).
// Both folders count towards the same 500 MB cap: after each new file the
// oldest of them go first while the cache and they are over it
// (trimDownloads); More → Offline and storage shows them in the cache's size
// and its Clear cache empties them. Both are emptied at sign-out
// (features/auth/signOutSteps.ts, the "files" step). docs/limits.md, "Cache
// and offline".
//
// One module for what the chat and sources each wrote (chat: fetchAndShare,
// originalInCache; sources: progress and a 401 retried with a fresh token).
import { Directory, File, Paths } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { onSignOut } from "../../features/auth/signOutSteps";
import { sheets } from "../../ui/sheets/sheetQueue";
import { parseErrorBody } from "../api/errors";
import { api } from "../api/instance";
import { cacheBytes, CACHE_MAX_BYTES, downloadToCache as downloadToFileCache } from "./fileCache";

const DIR_NAME = "downloads";
/** Where exports land: a folder of the cache, deleted at sign-out. */
export const EXPORTS_DIR = "exports";

const folder = () => new Directory(Paths.cache, DIR_NAME);
const exportsDir = () => `${FileSystem.cacheDirectory ?? ""}${EXPORTS_DIR}/`;

/** A file name the phone's file system takes: no path separators or control characters, the extension kept, at most 120 characters. */
export function safeFileName(name: string, fallback = "download"): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
  return (cleaned || fallback).slice(0, 120);
}

/**
 * The file name the server suggests (Content-Disposition), else the fallback.
 * The UTF-8 name (`filename*`) is preferred when both are given: the API sends
 * an ASCII name first for old clients, and a question in Yoruba or Arabic
 * would otherwise be saved as "download.pdf".
 */
export function filenameFrom(contentDisposition: string | null | undefined, fallback: string): string {
  const header = contentDisposition ?? "";
  const m = /filename\*=UTF-8''([^;]+)/i.exec(header) ?? /filename=(?:")?([^";]+)/i.exec(header);
  let name = "";
  try {
    name = m ? decodeURIComponent(m[1].trim().replace(/"$/, "")) : "";
  } catch {
    // A malformed escape: the fallback stands in.
  }
  return name.replace(/[/\\]/g, "_") || fallback;
}

export type DownloadProgress = { written: number; total: number | null };

/** "12.3 MB", "640 KB", "4 B": a download's progress in words. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export type Downloaded = { filename: string; skippedDocuments: number };

/** In the browser build, a download; `href` is a blob: address. */
function browserDownload(href: string, name: string): void {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.setAttribute("data-testid", "download-link");
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

/** The share sheet for a file on the phone, once no sheet shows; Cancel in it is not an error. */
function shareWhenClear(uri: string, options: Sharing.SharingOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    sheets.whenClear(() => {
      Sharing.shareAsync(uri, options).then(() => resolve(), reject);
    });
  });
}

/** Text written to a file of this name and offered through the share sheet (Download as Markdown, Export CSV). */
export async function shareText(name: string, text: string, mimeType: string, uti: string): Promise<void> {
  const fileName = safeFileName(name);
  if (Platform.OS === "web") {
    browserDownload(URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` })), fileName);
    return;
  }
  const dir = folder();
  dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, fileName);
  try {
    if (file.exists) file.delete();
  } catch {
    // replaced below
  }
  file.write(text);
  await trimDownloads(file.uri);
  await shareWhenClear(file.uri, { mimeType, UTI: uti, dialogTitle: fileName });
}

/** The account track's name for shareText (API access → Export CSV). */
export const shareTextFile = shareText;

/** "The server refused the file (404)." from expo-file-system's UnableToDownload message, or the message as it came. */
function refusal(error: unknown): string {
  const message = String((error as Error)?.message ?? "");
  const status = message.match(/\b(\d{3})\b/);
  return status ? `The server refused the file (${status[1]}).` : message || "Couldn't download the file.";
}

/**
 * Fetches `path` (a server path) with the session's header into the cache
 * and returns the file (its `uri` for a viewer or the share sheet). `name`:
 * the file's name on the phone, else the path's last part. A 401 (a token
 * that ran out between the header and the transfer) is tried once more with
 * a fresh one; any other refusal throws with the status, and no file is left
 * behind (expo-file-system makes none on a non-2xx answer). Like every
 * request (fetchAuthed, fs.ts downloadAuthed), it belongs to the server and
 * the session of the moment it starts: after a sign-out or a change of
 * server it fails with ServerChangedError and nothing more is sent, so no
 * file of one server is asked of another with the other's token.
 */
const NOT_SENT = "You signed out, or the server changed, before this download could start.";

export async function downloadToCache(path: string, name?: string, onProgress?: (received: number, total: number) => void): Promise<File> {
  const dir = folder();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, safeFileName(name ?? decodeURIComponent(path.split("?")[0].split("/").pop() ?? "file")));
  try {
    if (file.exists) file.delete();
  } catch {
    // replaced by the download
  }
  const started = api.moment();
  const url = api.url(path);
  const fetchWith = async (force: boolean) => {
    const headers = await api.authHeaders(force);
    api.stillSame(started, NOT_SENT);
    const task = File.createDownloadTask(url, file, { headers, onProgress: ({ bytesWritten, totalBytes }) => onProgress?.(bytesWritten, totalBytes) });
    return task.downloadAsync();
  };
  try {
    const got = await fetchWith(false);
    if (got) return got;
  } catch (error) {
    if (!/\b401\b/.test(String((error as Error)?.message))) {
      if ((error as Error)?.name === "ServerChangedError") throw error;
      throw new Error(refusal(error));
    }
  }
  // The 401's session may have gone since (a sign-out, a change of server): then nothing is sent again.
  api.stillSame(started, NOT_SENT);
  const again = await fetchWith(true);
  if (!again) throw new Error("The download was cancelled.");
  return again;
}

/**
 * A document's original for a viewer (the PDF page): downloaded once with
 * the session and kept in the cache under its file id, so opening another
 * citation of the same file opens at once; fetched again when the size the
 * server gives differs. In the browser build, a blob: address.
 */
export async function originalInCache(path: string, file: { file_id: number; filename: string; size_bytes: number }): Promise<string> {
  if (Platform.OS === "web") {
    const response = await api.fetchAuthed(path);
    if (!response.ok) throw new Error(`Could not download (${response.status})`);
    return URL.createObjectURL(await response.blob());
  }
  // In the automatic cache with Studio's files: the 500 MB cap, least recently used first.
  const uri = await downloadToFileCache(path, file.filename, originalCacheKey(file));
  await trimDownloads();
  return uri;
}

/** The cache key of a document's original: its file id and size, so another size is another download. */
export function originalCacheKey(file: { file_id: number; size_bytes: number }): string {
  return `original-${file.file_id}-${file.size_bytes}`;
}

type Landed = { uri: string; bytes: number; at: number };

/** Every file in the downloads and exports folders, with its size and when it was written. */
function landedFiles(): Landed[] {
  const out: Landed[] = [];
  const walk = (dir: Directory) => {
    try {
      if (!dir.exists) return;
      for (const entry of dir.list()) {
        if (entry instanceof Directory) walk(entry);
        else out.push({ uri: entry.uri, bytes: entry.size ?? 0, at: entry.modificationTime ?? 0 });
      }
    } catch {
      // Unreadable: not counted.
    }
  };
  walk(folder());
  walk(new Directory(exportsDir()));
  return out;
}

/** What the downloads and exports folders hold, in bytes (More → Offline and storage counts it with the cache). */
export async function downloadsBytes(): Promise<number> {
  if (Platform.OS === "web") return 0;
  return landedFiles().reduce((sum, f) => sum + f.bytes, 0);
}

/**
 * After a new file lands: while the automatic cache and these folders hold
 * more than CACHE_MAX_BYTES together, the oldest files here go first (`keep`,
 * the one just written for the share sheet, stays).
 */
export async function trimDownloads(keep?: string, max = CACHE_MAX_BYTES): Promise<number> {
  if (Platform.OS === "web") return 0;
  const files = landedFiles().sort((a, b) => a.at - b.at);
  let total = (await cacheBytes()) + files.reduce((sum, f) => sum + f.bytes, 0);
  let removed = 0;
  for (const f of files) {
    if (total <= max) break;
    if (f.uri === keep) continue;
    try {
      new File(f.uri).delete();
      total -= f.bytes;
      removed += 1;
    } catch {
      // Gone already.
    }
  }
  return removed;
}

/** Hands a cached file to the system's share sheet (Open in…, Save to Files…), once no sheet shows. */
export function shareFile(file: File, mimeType?: string): Promise<void> {
  return shareWhenClear(file.uri, { ...(mimeType ? { mimeType } : {}), dialogTitle: file.name });
}

/** Downloads a server path and offers it to the system (an original, an artifact, a sandbox file). In the browser build, a download. */
export async function downloadAndShare(path: string, name: string, mimeType?: string, onProgress?: (received: number, total: number) => void): Promise<void> {
  if (Platform.OS === "web") {
    const response = await api.fetchAuthed(path);
    if (!response.ok) throw new Error(`The server refused the file (${response.status}).`);
    const blob = await response.blob();
    onProgress?.(blob.size, blob.size);
    browserDownload(URL.createObjectURL(blob), safeFileName(name));
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this phone.");
  const file = await downloadToCache(path, name, onProgress);
  await trimDownloads(file.uri);
  await shareFile(file, mimeType);
}

/** The sentence a refused request's error envelope carries, when it was written for people; else `fallback`. */
async function refusalSentence(response: Response, fallback: string): Promise<string> {
  try {
    const { message } = parseErrorBody(await response.json());
    // A 500's sentence is the API's generic one: the caller's own says more.
    if (response.status !== 500 && message.trim()) return message;
  } catch {
    // Not JSON: a proxy's page, or nothing.
  }
  return fallback;
}

/**
 * A file the server makes on request (an answer as a PDF), offered to the
 * system under the name the server gives it. Read with fetchAuthed rather than
 * a download task, so a refusal's own sentence ("All of your code sandboxes
 * are in use…") reaches the person instead of a bare status. `failed` is said
 * when the server gives no sentence. In the browser build, a download.
 */
export async function fetchAndShare(path: string, fallbackName: string, file: { mimeType: string; uti: string; failed: string }): Promise<void> {
  const response = await api.fetchAuthed(path);
  if (!response.ok) throw new Error(await refusalSentence(response, file.failed));
  const name = safeFileName(filenameFrom(response.headers.get("Content-Disposition"), fallbackName), fallbackName);
  if (Platform.OS === "web") {
    browserDownload(URL.createObjectURL(await response.blob()), name);
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this phone.");
  const dir = folder();
  dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, name);
  try {
    if (target.exists) target.delete();
  } catch {
    // replaced below
  }
  target.write(new Uint8Array(await response.arrayBuffer()));
  await trimDownloads(target.uri);
  await shareWhenClear(target.uri, { mimeType: file.mimeType, UTI: file.uti, dialogTitle: name });
}

/**
 * A public link's file (a shared output's PDF or other file), fetched with no session at all: the link in its path is the key
 * (features/public). Then offered to the system as above; a download in the
 * browser build.
 */
export async function downloadPublicAndShare(path: string, name: string, mimeType?: string): Promise<void> {
  if (Platform.OS === "web") {
    const response = await fetch(api.url(path), { credentials: "omit", referrerPolicy: "no-referrer" });
    if (!response.ok) throw new Error(`The server refused the file (${response.status}).`);
    browserDownload(URL.createObjectURL(await response.blob()), safeFileName(name));
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this phone.");
  const dir = folder();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, safeFileName(name));
  try {
    if (target.exists) target.delete();
  } catch {
    // replaced by the download
  }
  let file: File;
  try {
    file = await File.downloadFileAsync(api.url(path), target, { idempotent: true });
  } catch (error) {
    throw new Error(refusal(error));
  }
  await trimDownloads(file.uri);
  await shareFile(file, mimeType);
}

/**
 * A file the server makes for the person (the knowledge-base ZIP): fetched
 * with its progress, shared under the name the server gives it
 * ("Biology-export.zip"), with how many documents it left out
 * (X-Skipped-Documents). Resolves once the share sheet has been offered (or
 * the browser's download started).
 */
export async function exportAndShare(path: string, fallbackName: string, onProgress?: (p: DownloadProgress) => void): Promise<Downloaded> {
  if (Platform.OS === "web") {
    const response = await api.fetchAuthed(path);
    if (!response.ok) throw new Error(`The server answered ${response.status}.`);
    const blob = await response.blob();
    const filename = filenameFrom(response.headers.get("Content-Disposition"), fallbackName);
    browserDownload(URL.createObjectURL(blob), filename);
    return { filename, skippedDocuments: Number(response.headers.get("X-Skipped-Documents") ?? 0) || 0 };
  }
  const dir = exportsDir();
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const headers = await api.authHeaders();
  const target = `${dir}${fallbackName}`;
  const task = FileSystem.createDownloadResumable(api.url(path), target, { headers }, (p) =>
    onProgress?.({ written: p.totalBytesWritten, total: p.totalBytesExpectedToWrite > 0 ? p.totalBytesExpectedToWrite : null }),
  );
  const result = await task.downloadAsync();
  if (!result) throw new Error("The download was interrupted.");
  if (result.status >= 400) {
    await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => {});
    throw new Error(`The server answered ${result.status}.`);
  }
  const filename = filenameFrom(result.headers["Content-Disposition"] ?? result.headers["content-disposition"], fallbackName);
  const skipped = Number(result.headers["X-Skipped-Documents"] ?? result.headers["x-skipped-documents"] ?? 0) || 0;
  // Shared under the server's name, not the fallback it was fetched to.
  let uri = result.uri;
  if (filename !== fallbackName) {
    const named = `${dir}${filename}`;
    await FileSystem.deleteAsync(named, { idempotent: true }).catch(() => {});
    uri = await FileSystem.moveAsync({ from: result.uri, to: named }).then(
      () => named,
      () => result.uri,
    );
  }
  await trimDownloads(uri);
  await shareWhenClear(uri, { mimeType: "application/zip", dialogTitle: filename, UTI: "public.zip-archive" }).catch(() => {});
  return { filename, skippedDocuments: skipped };
}

/** Removes every download and export (sign-out, the "files" step; Offline and storage → Clear cache). */
export async function clearDownloads(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const dir = folder();
    if (dir.exists) dir.delete();
  } catch {
    // nothing left to remove
  }
  await FileSystem.deleteAsync(exportsDir(), { idempotent: true }).catch(() => {});
}

onSignOut("files", clearDownloads);
