// A file picked on this phone, before it is uploaded: what the pickers
// (lib/files/pickFiles.ts, pickFolder.ts) hand over and the upload queue
// (lib/uploads/uploadQueue.ts) keeps. One shape for Files, Photos, the
// camera, a folder and the browser build.
import { fileExtension, mimeFor } from "./bytes";

export type PickedFile = {
  /** This pick's own id (not the server's). */
  id: string;
  name: string;
  /** Bytes; 0 when the picker did not say. */
  size: number;
  mimeType: string;
  /** file:// on a phone (a copy in the app's cache); on the web a blob: URL or "". */
  uri: string;
  /** Inside a folder upload: the path under the folder, "sub/dir/name.pdf". */
  relativePath?: string;
  /** The copy in the app's cache can be deleted once uploaded. */
  cached?: boolean;
};

let seq = 0;
export const pickId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** The largest file the server takes: 500 MB (the web's "Maximum file size: 500MB per file"). docs/limits.md, "Uploads and images". */
export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

/** Above this, an upload on mobile data is warned about first: 100 MB. docs/limits.md, "Uploads and images". */
export const MOBILE_DATA_WARN_BYTES = 100 * 1024 * 1024;

export function makePicked(input: { name: string; size?: number | null; mimeType?: string | null; uri: string; relativePath?: string; cached?: boolean }): PickedFile {
  return {
    id: pickId(),
    name: input.name || "file",
    size: input.size && Number.isFinite(input.size) ? input.size : 0,
    mimeType: mimeFor(input.name, input.mimeType),
    uri: input.uri,
    relativePath: input.relativePath,
    cached: input.cached,
  };
}

/** The files the server would refuse for their size, and the rest. */
export function splitOversized<T extends { size: number }>(files: T[], max = MAX_UPLOAD_BYTES): { ok: T[]; oversized: T[] } {
  const ok: T[] = [];
  const oversized: T[] = [];
  for (const file of files) (file.size > max ? oversized : ok).push(file);
  return { ok, oversized };
}

/** The files whose extension `accepted` covers, and those it does not (the web's partitionByExtension). */
export function splitByExtension<T extends { name: string }>(files: T[], accepted: ReadonlySet<string>): { accepted: T[]; rejected: T[] } {
  const result = { accepted: [] as T[], rejected: [] as T[] };
  for (const file of files) (accepted.has(fileExtension(file.name)) ? result.accepted : result.rejected).push(file);
  return result;
}

export function totalSize(files: readonly { size: number }[]): number {
  return files.reduce((sum, f) => sum + f.size, 0);
}
