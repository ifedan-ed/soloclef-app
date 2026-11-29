// An output's file on the phone, for a viewer that needs it whole (the PDF
// view, the workbook grid): the kept copy when the output was kept offline,
// otherwise downloaded once with this phone's session into the automatic
// file cache (500 MB, lib/files/fileCache.ts) under its artifact,
// generation and file id. Through a public link (studioAccess.tsx) the file
// is fetched with no session into the cache. In the browser build (tests
// only), fetched as a blob: address or as bytes. What arrives goes into
// state (the React Compiler rule).
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { downloadToCache } from "../../../lib/files/fileCache";
import { fs } from "../../../lib/files/fs";
import { keptFileUri } from "../../../lib/files/kept";
import type { ArtifactFile, ArtifactManifest } from "../../../lib/studio/manifest";
import { ACCOUNT_ACCESS, type StudioAccess, useStudioAccess } from "../studioAccess";
import { cacheKeyFor } from "./ImageViewer";

export type FileState<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; value: T };

/** The file's local address: kept, cached, or (browser build) a blob: address. */
export async function artifactFileUri(manifest: ArtifactManifest, file: ArtifactFile, access: StudioAccess = ACCOUNT_ACCESS): Promise<string> {
  const kept = access.public ? null : keptFileUri(manifest.artifact_id, file.file_id);
  if (kept) return kept;
  if (Platform.OS === "web") {
    const response = await access.fetchFile(file.content_url);
    if (!response.ok) throw new Error(`Could not load this file (${response.status}).`);
    return URL.createObjectURL(await response.blob());
  }
  if (access.public) {
    // A public file into the cache with no session (the link in its address is the key).
    const system = fs();
    if (!system) throw new Error("Files are kept on the phone only.");
    const folder = system.join(system.cache(), "public", String(manifest.artifact_id)) + "/";
    system.mkdir(folder);
    const uri = system.join(folder, `${file.file_id}-${file.filename.replace(/[\\/:*?"<>|]+/g, "-")}`);
    if (!system.exists(uri)) {
      const response = await access.fetchFile(file.content_url);
      if (!response.ok) throw new Error(`Could not load this file (${response.status}).`);
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { File } = require("expo-file-system") as typeof import("expo-file-system");
      new File(uri).write(new Uint8Array(await response.arrayBuffer()));
    }
    return uri;
  }
  return downloadToCache(file.content_url, file.filename, cacheKeyFor(manifest, file));
}

/** The file's bytes, from where artifactFileUri puts it. */
export async function artifactFileBytes(manifest: ArtifactManifest, file: ArtifactFile, access: StudioAccess = ACCOUNT_ACCESS): Promise<Uint8Array> {
  if (Platform.OS === "web" || access.public) {
    const response = await access.fetchFile(file.content_url);
    if (!response.ok) throw new Error(`Could not load this file (${response.status}).`);
    return new Uint8Array(await response.arrayBuffer());
  }
  const system = fs();
  if (!system) throw new Error("Files are kept on the phone only.");
  return system.readBytes(await artifactFileUri(manifest, file, access));
}

/** A load of one file of one generation; `retry` loads it again. */
export function useArtifactFile<T>(manifest: ArtifactManifest, file: ArtifactFile, load: (manifest: ArtifactManifest, file: ArtifactFile, access: StudioAccess) => Promise<T>): FileState<T> & { retry: () => void } {
  const access = useStudioAccess();
  const key = `${access.public ? "public:" : ""}${manifest.artifact_id}:${manifest.generation}:${file.file_id}`;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<(FileState<T> & { key?: string }) | null>(null);
  useEffect(() => {
    let live = true;
    load(manifest, file, access).then(
      (value) => live && setState({ status: "ready", value, key: `${key}#${attempt}` }),
      (e: unknown) => live && setState({ status: "error", message: e instanceof Error && e.message ? e.message : "Couldn't open this file.", key: `${key}#${attempt}` }),
    );
    return () => {
      live = false;
    };
    // One file of one generation: a manifest read again (a resync) loads nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  const retry = () => setAttempt((n) => n + 1);
  return state && state.key === `${key}#${attempt}` ? { ...state, retry } : { status: "loading", retry };
}
