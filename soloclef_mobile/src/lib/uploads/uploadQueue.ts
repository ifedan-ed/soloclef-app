// Files on their way to Soloclef (plan §5): one background multipart upload
// per file, one file at a time, a progress row per file with cancel and
// retry, kept on disk so the queue resumes after a restart. Nothing here
// draws anything: the Sources pane reads the queue (useUploads) and the Add
// sources sheet feeds it (enqueueFiles, enqueueFolder).
//
// - A plain file goes to POST /api/v1/documents/fileupload (one file per
//   request: a 500 MB file is one request, and a failure costs one file).
//   Its new document (or the duplicate the server already had) is then
//   linked to the notebook (POST …/sources).
// - A folder's files go one by one to POST /api/v1/documents/folder-upload
//   with their path inside the folder; the server makes the folder from the
//   first and answers with its id, which the rest reuse. The folder is linked
//   to the notebook as a folder source after the first file lands.
// - The transfer itself is the phone's (lib/uploads/uploadTransport.ts:
//   expo-file-system's UploadTask, a background session on iOS); in the
//   browser build it is XMLHttpRequest. A 401 is tried once more with a fresh
//   token. No connection or a 5xx: tried again after UPLOAD_RETRY_FIRST_MS,
//   doubling to UPLOAD_RETRY_MAX_MS. 400 (unsupported type, a parser not configured),
//   413 (too large) and the rest fail the file with the server's sentence.
// - A file the server keeps refusing (408, 429, 5xx, a 401 with a fresh
//   token) fails after UPLOAD_MAX_SERVER_TRIES, with what the server answered
//   and Retry; no connection never counts. A file waiting to be tried again
//   goes behind the others still queued, so one file never holds the rest.
// - Sending a large file again (at least MOBILE_DATA_WARN_BYTES) on mobile
//   data waits for Wi-Fi, the row offering "Send now"; the pick's own
//   question only covered the first send.
// - The busy flag "upload" holds off an over-the-air restart while a file is
//   on its way (lib/busy/busy.ts).
// - After a restart the JavaScript task is gone (expo-file-system: the
//   native transfer may finish, but nothing hears it), so a file that was
//   uploading goes back to the queue and is sent again; the server treats a
//   same-named file as the same document.
// Limits: docs/limits.md, "Uploads and images".
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { ApiMoment } from "../api/client";
import { api } from "../api/instance";
import { parseErrorBody } from "../api/errors";
import { serverUrl } from "../api/server";
import { setBusy } from "../busy/busy";
import { MOBILE_DATA_WARN_BYTES, type PickedFile } from "../files/picked";
import { onMobileData } from "../net/mobileData";
import { isOnline, onOnlineChange } from "../net/net";
import { removeCachedFile, startUpload, type UploadHandle } from "./uploadTransport";

/** A send that could not go is tried again after 2 s, doubling to 60 s. docs/limits.md, "Uploads and images". */
export const UPLOAD_RETRY_FIRST_MS = 2000;
export const UPLOAD_RETRY_MAX_MS = 60_000;
/** A file the server refused this many times (408, 429, 5xx) fails, with Retry: 4. docs/limits.md, "Uploads and images". */
export const UPLOAD_MAX_SERVER_TRIES = 4;

export type UploadStatus = "queued" | "uploading" | "done" | "failed" | "cancelled";

/** The parser by the server's own name (internal/parserchoice), or none for the server's default; and the vision switch. */
/** The parser is the server's own name for it (one of its capabilities), sent back as it came; a new one included. */
export type UploadOptions = { parser?: string; useVision: boolean };

export type UploadItem = {
  id: string;
  file: PickedFile;
  notebookId: number;
  /** A folder upload: which folder (every file of one pick shares a batch). */
  folder?: { name: string; batch: string };
  options: UploadOptions;
  status: UploadStatus;
  /** Bytes sent and the request's size (multipart framing included), while uploading. */
  sent: number;
  total: number;
  /** Why it failed, in the server's words. */
  error?: string;
  /** The documents the server made (or already had), once done. */
  documentIds?: number[];
  at: number;
  /** Sends begun so far (a send again is a resend: on mobile data a large one waits for Wi-Fi). */
  sends?: number;
  /** Times the server refused it in a way worth trying again (408, 429, 5xx), and its last answer. */
  serverTries?: number;
  lastStatus?: number;
  /** A large resend waiting for Wi-Fi; the row's "Send now" says yes to mobile data (mobileDataOk). */
  waitingForWifi?: boolean;
  mobileDataOk?: boolean;
};

/** What a folder batch learned from the server: its root folder, and whether it is linked yet. */
type Batch = { rootFolderId: number | null; linked: boolean; notebookId: number };

const KEY = "sc:uploads";
const BATCH_KEY = "sc:upload-batches";

let items: UploadItem[] = [];
let batches: Record<string, Batch> = {};
let loaded: Promise<void> | null = null;
let running: UploadHandle | null = null;
let runningId: string | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let backoff = UPLOAD_RETRY_FIRST_MS;
const listeners = new Set<() => void>();
const linkedListeners = new Set<(notebookId: number) => void>();
let seq = 0;

const newId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

function notify() {
  listeners.forEach((fn) => fn());
}

async function load(): Promise<void> {
  if (!loaded) {
    loaded = (async () => {
      try {
        items = JSON.parse((await AsyncStorage.getItem(KEY)) || "[]");
      } catch {
        items = [];
      }
      try {
        batches = JSON.parse((await AsyncStorage.getItem(BATCH_KEY)) || "{}");
      } catch {
        batches = {};
      }
      items = afterRestart(items);
      notify();
    })();
  }
  return loaded;
}

/** The queue as a fresh start reads it: a file that was on its way goes back in the queue (the task that was carrying it is gone). */
export function afterRestart(stored: UploadItem[]): UploadItem[] {
  return stored.map((it) => (it.status === "uploading" ? { ...it, status: "queued", sent: 0 } : it));
}

async function persist(): Promise<void> {
  notify();
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(items.map((it) => ({ ...it, sent: 0 }))));
    await AsyncStorage.setItem(BATCH_KEY, JSON.stringify(batches));
  } catch {
    // Storage full: still in memory.
  }
}

function update(id: string, patch: Partial<UploadItem>): void {
  items = items.map((it) => (it.id === id ? { ...it, ...patch } : it));
}

/** Plain files for a notebook: each becomes a document, linked to the notebook. */
export async function enqueueFiles(files: PickedFile[], scope: { notebookId: number }, options: UploadOptions): Promise<void> {
  await load();
  const at = Date.now();
  items = [...items, ...files.map((file) => ({ id: newId(), file, notebookId: scope.notebookId, options, status: "queued" as const, sent: 0, total: file.size, at }))];
  await persist();
  void pump();
}

/** A folder: its files with their paths inside it, kept as one batch so they share the server's folder. */
export async function enqueueFolder(folder: { name: string; files: PickedFile[] }, scope: { notebookId: number }, options: UploadOptions): Promise<void> {
  await load();
  const batch = newId();
  batches[batch] = { rootFolderId: null, linked: false, notebookId: scope.notebookId };
  const at = Date.now();
  items = [
    ...items,
    ...folder.files.map((file) => ({ id: newId(), file, notebookId: scope.notebookId, folder: { name: folder.name, batch }, options, status: "queued" as const, sent: 0, total: file.size, at })),
  ];
  await persist();
  void pump();
}

export async function cancelUpload(id: string): Promise<void> {
  await load();
  const it = items.find((i) => i.id === id);
  if (!it || it.status === "done") return;
  if (runningId === id) running?.cancel();
  update(id, { status: "cancelled", sent: 0 });
  if (it.file.cached) removeCachedFile(it.file.uri);
  await persist();
}

export async function retryUpload(id: string): Promise<void> {
  await load();
  const it = items.find((i) => i.id === id);
  if (!it || (it.status !== "failed" && it.status !== "cancelled")) return;
  update(id, { status: "queued", sent: 0, error: undefined, serverTries: 0, lastStatus: undefined, waitingForWifi: false });
  await persist();
  void pump();
}

/** "Send now": a large resend waiting for Wi-Fi goes on mobile data after all. */
export async function sendOnMobileData(id: string): Promise<void> {
  await load();
  const it = items.find((i) => i.id === id);
  if (!it || it.status !== "queued") return;
  update(id, { waitingForWifi: false, mobileDataOk: true });
  await persist();
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  void pump();
}

/** Takes the finished rows (done, failed, cancelled) off the list, for one notebook or all. */
export async function clearFinished(notebookId?: number): Promise<void> {
  await load();
  items = items.filter((it) => (notebookId !== undefined && it.notebookId !== notebookId) || it.status === "queued" || it.status === "uploading");
  await persist();
}

/** Forget everything, cancelling what is on its way (signing out). */
export async function clearUploads(): Promise<void> {
  await load();
  running?.cancel();
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  backoff = UPLOAD_RETRY_FIRST_MS;
  for (const it of items) if (it.file.cached && it.status !== "done") removeCachedFile(it.file.uri);
  items = [];
  batches = {};
  setBusy("upload", false);
  try {
    await AsyncStorage.multiRemove([KEY, BATCH_KEY]);
  } catch {
    // Unreadable: nothing kept to remove.
  }
  notify();
}

/** Reads the queue kept on the phone and carries on with what is waiting (at sign-in, after a restart). */
export async function resumeUploads(): Promise<void> {
  await load();
  void pump();
}

/** The queue, newest pick last; `notebookId` narrows it to one notebook. */
export function uploads(notebookId?: number): UploadItem[] {
  return notebookId === undefined ? items : items.filter((it) => it.notebookId === notebookId);
}

export function onUploadsChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Called with the notebook's id each time an upload's document (or folder) is linked to it: the sources list should be read again. */
export function onLinked(fn: (notebookId: number) => void): () => void {
  linkedListeners.add(fn);
  return () => {
    linkedListeners.delete(fn);
  };
}

/** Whether any upload is on its way or waiting. */
export function uploadsPending(): boolean {
  return items.some((it) => it.status === "queued" || it.status === "uploading");
}

/** retry with `status`: the server answered (it counts towards UPLOAD_MAX_SERVER_TRIES); without, no connection. */
type Outcome = { kind: "done" } | { kind: "failed"; error: string } | { kind: "retry"; status?: number } | { kind: "cancelled" };

/** What the server's answer means for this file. */
export function outcomeOf(status: number, body: string): Outcome {
  if (status >= 200 && status < 300) return { kind: "done" };
  if (status === 408 || status === 429 || status >= 500) return { kind: "retry", status };
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(body);
  } catch {
    // Not JSON: a proxy's page.
  }
  const detail = (parsed as { detail?: unknown } | null)?.detail;
  if (detail && typeof detail === "object" && (detail as { code?: unknown }).code === "unsupported_file_type") {
    const d = detail as { parser?: string; files?: string[] };
    return { kind: "failed", error: `The ${d.parser ?? ""} parser can't read: ${(d.files ?? []).join(", ")}`.replace("The  parser", "The parser") };
  }
  if (detail && typeof detail === "object" && (detail as { code?: unknown }).code === "parser_unavailable") return { kind: "failed", error: "That parser isn't available on this server." };
  const message = parseErrorBody(parsed).message;
  if (status === 413) return { kind: "failed", error: message || "The file is larger than the server takes (500 MB)." };
  if (status === 402) return { kind: "failed", error: message || "Your plan doesn't allow this upload." };
  if (status === 401) return { kind: "retry", status };
  return { kind: "failed", error: message || `The server refused it (${status}).` };
}

async function linkFile(it: UploadItem, documentIds: number[]): Promise<void> {
  if (!documentIds.length) return;
  await api.request(`/api/v1/notebooks/${it.notebookId}/sources`, { method: "POST", body: { targets: documentIds.map((id) => ({ kind: "document", id })) } });
  linkedListeners.forEach((fn) => fn(it.notebookId));
}

async function linkFolder(batch: Batch): Promise<void> {
  if (batch.linked || batch.rootFolderId === null) return;
  await api.request(`/api/v1/notebooks/${batch.notebookId}/sources`, { method: "POST", body: { targets: [{ kind: "folder", id: batch.rootFolderId }] } });
  batch.linked = true;
  linkedListeners.forEach((fn) => fn(batch.notebookId));
}

function requestFor(it: UploadItem): { url: string; parameters: Record<string, string> } {
  const common: Record<string, string> = { use_vision_llm: it.options.useVision ? "true" : "false" };
  if (it.options.parser) common.parser = it.options.parser;
  if (!it.folder) return { url: `${serverUrl()}/api/v1/documents/fileupload`, parameters: common };
  const batch = batches[it.folder.batch];
  const parameters: Record<string, string> = { ...common, folder_name: it.folder.name, relative_paths: JSON.stringify([it.file.relativePath ?? it.file.name]) };
  if (batch?.rootFolderId) parameters.root_folder_id = String(batch.rootFolderId);
  return { url: `${serverUrl()}/api/v1/documents/folder-upload`, parameters };
}

/**
 * One try of `it`, and once more with a fresh token after a 401. Both belong
 * to the server and the session of the moment the try began (`started`), as
 * the client's requests do (lib/api/client.ts fetchAuthed): a sign-out or a
 * change of server since then sends nothing (again), never this file to
 * another server or with another session's token. (The sign-out also takes
 * the queue: clearUploads.)
 */
async function sendOne(it: UploadItem, fresh: boolean, started: ApiMoment = api.moment()): Promise<Outcome> {
  let headers: Record<string, string>;
  try {
    headers = await api.authHeaders(fresh);
  } catch {
    if (api.changedSince(started)) return { kind: "failed", error: NOT_SENT };
    // No session at all fails the file; a refresh that could not reach the server waits like any other send.
    return (await api.hasSession().catch(() => true)) ? { kind: "retry" } : { kind: "failed", error: "You are signed out." };
  }
  if (api.changedSince(started)) return { kind: "failed", error: NOT_SENT };
  const { url, parameters } = requestFor(it);
  const handle = startUpload({
    url,
    uri: it.file.uri,
    name: it.file.relativePath ? it.file.relativePath.split("/").pop() || it.file.name : it.file.name,
    mimeType: it.file.mimeType,
    fieldName: "files",
    headers,
    parameters,
    onProgress: (sent, total) => {
      update(it.id, { sent, total: total || it.file.size });
      notify();
    },
  });
  running = handle;
  runningId = it.id;
  let reply: { status: number; body: string };
  try {
    reply = await handle.done;
  } catch (error) {
    if ((error as Error)?.name === "AbortError" || items.find((i) => i.id === it.id)?.status === "cancelled") return { kind: "cancelled" };
    if (/ENOENT|not exist|No such file/i.test(String((error as Error)?.message))) return { kind: "failed", error: "The file is no longer on this phone." };
    return { kind: "retry" };
  } finally {
    running = null;
    runningId = null;
  }
  if (reply.status === 401 && !fresh) return sendOne(it, true, started);
  const outcome = outcomeOf(reply.status, reply.body);
  if (outcome.kind !== "done") return outcome;
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(reply.body);
  } catch {
    // An empty 2xx: nothing to link.
  }
  try {
    if (it.folder) {
      const batch = batches[it.folder.batch];
      const rootFolderId = typeof body.root_folder_id === "number" ? body.root_folder_id : null;
      if (batch && rootFolderId && !batch.rootFolderId) batch.rootFolderId = rootFolderId;
      if (batch) await linkFolder(batch);
    } else {
      const ids = [...((body.document_ids as number[] | undefined) ?? []), ...((body.duplicate_document_ids as number[] | undefined) ?? [])].filter((n) => typeof n === "number");
      update(it.id, { documentIds: ids });
      await linkFile(it, ids);
    }
  } catch {
    // The file is on the server; linking it is tried again by the next
    // refresh of the sources list (the server lists the account's documents
    // in Add sources → From your library meanwhile).
  }
  return { kind: "done" };
}

const NOT_SENT = "Not sent: you signed out, or the server changed.";

/** The failure a file gets once the server has refused it UPLOAD_MAX_SERVER_TRIES times. */
export function triesExhausted(status: number | undefined, tries: number): string {
  return `Not uploaded: the server answered ${status ?? "with an error"} ${tries} times. Try again later.`;
}

let pumping: Promise<void> | null = null;

/** Sends the queue, one file at a time, while there is a connection. */
export function pump(): Promise<void> {
  if (pumping) return pumping;
  pumping = (async () => {
    await load();
    let stuck = false;
    // This round's files that are waiting to be tried again: the others go first, then the timer.
    const waiting = new Set<string>();
    let mobile: boolean | null = null;
    while (isOnline()) {
      const next = items.find((it) => it.status === "queued" && !waiting.has(it.id));
      if (!next) break;
      // A large file sent again waits for Wi-Fi unless the person said Send now.
      if ((next.sends ?? 0) > 0 && next.file.size >= MOBILE_DATA_WARN_BYTES && !next.mobileDataOk) {
        mobile ??= await onMobileData();
        if (mobile) {
          if (!next.waitingForWifi) update(next.id, { waitingForWifi: true });
          waiting.add(next.id);
          stuck = true;
          await persist();
          continue;
        }
      }
      update(next.id, { status: "uploading", sent: 0, waitingForWifi: false, sends: (next.sends ?? 0) + 1 });
      setBusy("upload", true);
      await persist();
      const outcome = await sendOne(next, false);
      const current = items.find((it) => it.id === next.id);
      if (!current || current.status === "cancelled") {
        if (next.file.cached) removeCachedFile(next.file.uri);
        continue;
      }
      if (outcome.kind === "done") {
        update(next.id, { status: "done", sent: current.total });
        if (next.file.cached) removeCachedFile(next.file.uri);
        backoff = UPLOAD_RETRY_FIRST_MS;
      } else if (outcome.kind === "failed") {
        update(next.id, { status: "failed", error: outcome.error, sent: 0 });
      } else if (outcome.kind === "retry") {
        const serverTries = (current.serverTries ?? 0) + (outcome.status !== undefined ? 1 : 0);
        if (outcome.status !== undefined && serverTries >= UPLOAD_MAX_SERVER_TRIES) {
          update(next.id, { status: "failed", error: triesExhausted(outcome.status, serverTries), sent: 0, serverTries, lastStatus: outcome.status });
        } else {
          update(next.id, { status: "queued", sent: 0, serverTries, lastStatus: outcome.status ?? current.lastStatus });
          waiting.add(next.id);
          stuck = true;
        }
        // No connection: nothing else will go either.
        if (outcome.status === undefined) {
          await persist();
          break;
        }
      }
      await persist();
    }
    setBusy("upload", false);
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (stuck && isOnline()) {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void pump();
      }, backoff);
      backoff = Math.min(backoff * 2, UPLOAD_RETRY_MAX_MS);
    }
  })().finally(() => {
    pumping = null;
  });
  return pumping;
}

// Back online: carry on with what is waiting.
onOnlineChange(() => {
  if (isOnline()) void pump();
});
