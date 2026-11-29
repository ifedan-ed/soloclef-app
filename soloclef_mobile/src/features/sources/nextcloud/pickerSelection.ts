// What is ticked in the Nextcloud picker, and the path's crumbs, as the web
// keeps them (the website's features/nextcloud-files/lib/picker-selection.ts,
// import-errors.ts, refresh-state.ts). tests/sources-web.test.ts runs
// the web's own file against this one.
import { ApiError } from "../../../lib/api/errors";
import { fileExtension } from "../../../lib/files/bytes";
import type { RemoteEntry } from "../api";

export type PickedItem = { path: string; kind: "file" | "folder" };

export type Crumb = { name: string; path: string };

/** The folders from the root down to `path`; the root's name is left to the caller. */
export function breadcrumbs(path: string): Crumb[] {
  const parts = path.split("/").filter(Boolean);
  return [{ name: "", path: "/" }, ...parts.map((name, index) => ({ name, path: `/${parts.slice(0, index + 1).join("/")}` }))];
}

export function parentPath(path: string): string {
  const parts = path.split("/").filter(Boolean);
  return parts.length > 1 ? `/${parts.slice(0, -1).join("/")}` : "/";
}

/** Folders can always be picked; a file only when the chosen parser reads its type. */
export function isPickable(entry: Pick<RemoteEntry, "name" | "is_folder">, accepted: Set<string> | null): boolean {
  if (entry.is_folder) return true;
  if (!accepted) return false;
  return accepted.has(fileExtension(entry.name));
}

export type Selection = ReadonlyMap<string, PickedItem>;

export function toggleEntry(selection: Selection, entry: Pick<RemoteEntry, "path" | "is_folder">): Map<string, PickedItem> {
  const next = new Map(selection);
  if (next.has(entry.path)) next.delete(entry.path);
  else next.set(entry.path, { path: entry.path, kind: entry.is_folder ? "folder" : "file" });
  return next;
}

/** Tick every pickable entry shown, or clear them all when they are already ticked. */
export function toggleAll(selection: Selection, entries: Pick<RemoteEntry, "path" | "name" | "is_folder">[], accepted: Set<string> | null): Map<string, PickedItem> {
  const pickable = entries.filter((entry) => isPickable(entry, accepted));
  const allPicked = pickable.length > 0 && pickable.every((entry) => selection.has(entry.path));
  const next = new Map(selection);
  for (const entry of pickable) {
    if (allPicked) next.delete(entry.path);
    else next.set(entry.path, { path: entry.path, kind: entry.is_folder ? "folder" : "file" });
  }
  return next;
}

/** Drop picked files the new parser choice cannot read. */
export function withoutUnreadable(selection: Selection, accepted: Set<string>): Map<string, PickedItem> {
  const next = new Map<string, PickedItem>();
  for (const [path, item] of selection) {
    if (item.kind === "folder" || accepted.has(fileExtension(path))) next.set(path, item);
  }
  return next;
}

export function countPicked(selection: Selection): { files: number; folders: number } {
  let files = 0;
  let folders = 0;
  for (const item of selection.values()) {
    if (item.kind === "folder") folders += 1;
    else files += 1;
  }
  return { files, folders };
}

export type ImportErrorKind = "auth" | "too_many" | "not_found" | "other";

/** Which message to show for a failed browse or import (the web's import-errors.ts). */
export function importErrorKind(error: unknown): ImportErrorKind {
  if (!(error instanceof ApiError)) return "other";
  if (error.code === "nextcloud_auth" || error.code === "nextcloud_reconnect") return "auth";
  if (error.code === "too_many_files") return "too_many";
  if (error.status === 404) return "not_found";
  return "other";
}

/** The web's nextcloud_files messages for a failed browse or import. */
export function importErrorText(kind: ImportErrorKind, during: "browse" | "import"): string {
  switch (kind) {
    case "auth":
      return "Nextcloud refused this connection. Reconnect Nextcloud to keep picking files.";
    case "too_many":
      return "That is too many files for one import. Pick a smaller folder.";
    case "not_found":
      return "That file or folder is no longer in Nextcloud, or this connection belongs to another member.";
    default:
      return during === "browse" ? "Couldn't reach Nextcloud. Try again in a moment." : "Couldn't import from Nextcloud. Try again in a moment.";
  }
}

/** Where one "Refresh from Nextcloud" tap stands (the web's refresh-state.ts). */
export type RefreshState = { phase: "idle" } | { phase: "pending" } | { phase: "updated" } | { phase: "unchanged" } | { phase: "error"; kind: ImportErrorKind };

/** "queued": a new version is coming; anything else the server says (unchanged, or a word this build does not know) changes nothing here. */
export function refreshOutcome(status: string): RefreshState {
  return status === "queued" ? { phase: "updated" } : { phase: "unchanged" };
}

export function refreshFailure(error: unknown): RefreshState {
  return { phase: "error", kind: importErrorKind(error) };
}

export function refreshLabel(state: RefreshState): string {
  switch (state.phase) {
    case "idle":
      return "Refresh from Nextcloud";
    case "pending":
      return "Refreshing…";
    case "updated":
      return "Updated";
    case "unchanged":
      return "Already up to date";
    case "error":
      return state.kind === "auth" ? "Reconnect Nextcloud" : state.kind === "not_found" ? "No longer in Nextcloud" : "Couldn't refresh. Try again.";
  }
}
