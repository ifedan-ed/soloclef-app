// Keep offline (plan §2.5, §5): a Studio output a person chose to keep on
// the phone, outside the automatic cache's cap: its files (the primary
// file, and the PDF preview when there is one) in the documents folder,
// excluded from backups (modules/no-backup on iOS through noBackup.ts;
// Android takes no backup of the app at all), with the manifest, so
// the viewer opens it with no connection. Listed with sizes under More →
// Offline and storage, with Remove all. Wiped at sign-out (step 6).
import { useSyncExternalStore } from "react";

import { onSignOut } from "../../features/auth/signOutSteps";
import type { ArtifactManifest } from "../studio/manifest";
import { readPref, removePrefs, writePref } from "../storage/prefs";
import { downloadAuthed, FilesUnavailableError, fs, safeFilename } from "./fs";
import { excludeFromBackup } from "./noBackup";

const FOLDER = "kept";
const PREF = "kept";

export type KeptFile = { fileId: number; role: "primary" | "preview"; name: string; mime: string; bytes: number };

export type KeptItem = {
  artifactId: number;
  generation: number;
  outputId: number;
  notebookId: number;
  title: string;
  kind: string;
  keptAt: number;
  bytes: number;
  files: KeptFile[];
  manifest: ArtifactManifest;
};


let items: KeptItem[] = [];
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function loadKept(): Promise<void> {
  if (!loaded) {
    loaded = readPref<KeptItem[]>(PREF).then((saved) => {
      items = Array.isArray(saved) ? saved : [];
      emit();
    });
  }
  return loaded;
}

async function save(): Promise<void> {
  await writePref(PREF, items);
  emit();
}

function folderOf(artifactId: number): string {
  const system = fs();
  if (!system) throw new FilesUnavailableError();
  return system.join(system.document(), FOLDER, String(artifactId)) + "/";
}

/** The kept copy's URI of one of an output's files, or null. Synchronous: the index is in memory once loaded. */
export function keptFileUri(artifactId: number, fileId: number): string | null {
  const system = fs();
  const item = items.find((i) => i.artifactId === artifactId);
  const file = item?.files.find((f) => f.fileId === fileId);
  if (!system || !item || !file) return null;
  const uri = system.join(folderOf(artifactId), file.name);
  return system.exists(uri) ? uri : null;
}

export function keptItem(artifactId: number): KeptItem | null {
  return items.find((i) => i.artifactId === artifactId) ?? null;
}

export function isKept(artifactId: number): boolean {
  return items.some((i) => i.artifactId === artifactId);
}

/**
 * Download the output's files into the kept folder and remember them. The
 * files are fetched one by one with progress over the whole; a failure
 * leaves nothing half-kept.
 */
export async function keepOffline(
  where: { outputId: number; notebookId: number; title: string; kind: string },
  manifest: ArtifactManifest,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
  now = Date.now(),
): Promise<KeptItem> {
  const system = fs();
  if (!system) throw new FilesUnavailableError();
  await loadKept();
  const folder = folderOf(manifest.artifact_id);
  system.delete(folder);
  system.mkdir(folder);
  excludeFromBackup(folder);
  const files: KeptFile[] = [];
  // Only the primary file and its preview are kept; a file of another role (the server added one) is not.
  const wanted = manifest.files.filter((f): f is typeof f & { role: "primary" | "preview" } => f.role === "primary" || f.role === "preview");
  const total = wanted.reduce((sum, f) => sum + Math.max(1, f.size_bytes), 0);
  let done = 0;
  try {
    for (const file of wanted) {
      const name = safeFilename(`${file.role}-${file.filename}`);
      const uri = system.join(folder, name);
      await downloadAuthed(file.content_url, uri, (fraction) => onProgress?.((done + fraction * Math.max(1, file.size_bytes)) / total), signal);
      done += Math.max(1, file.size_bytes);
      files.push({ fileId: file.file_id, role: file.role, name, mime: file.mime_type, bytes: system.size(uri) });
    }
  } catch (error) {
    system.delete(folder);
    throw error;
  }
  const item: KeptItem = { artifactId: manifest.artifact_id, generation: manifest.generation, ...where, keptAt: now, bytes: files.reduce((s, f) => s + f.bytes, 0), files, manifest };
  items = [...items.filter((i) => i.artifactId !== manifest.artifact_id), item];
  await save();
  onProgress?.(1);
  return item;
}

export async function removeKept(artifactId: number): Promise<void> {
  await loadKept();
  const system = fs();
  if (system) system.delete(folderOf(artifactId));
  items = items.filter((i) => i.artifactId !== artifactId);
  await save();
}

export async function removeAllKept(): Promise<void> {
  await loadKept();
  const system = fs();
  if (system) {
    try {
      system.delete(system.join(system.document(), FOLDER) + "/");
    } catch {
      // Already gone.
    }
  }
  items = [];
  await save();
}

export function keptBytes(): number {
  return items.reduce((sum, i) => sum + i.bytes, 0);
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useKeptItems(): KeptItem[] {
  return useSyncExternalStore(subscribe, () => items, () => items);
}

export function useIsKept(artifactId: number | null | undefined): boolean {
  return useSyncExternalStore(subscribe, () => (artifactId ? isKept(artifactId) : false), () => false);
}

/** For tests. */
export function forgetKept(): void {
  items = [];
  loaded = null;
  emit();
}

onSignOut("files", async () => {
  await removeAllKept();
  await removePrefs((k) => k === PREF);
  forgetKept();
});
