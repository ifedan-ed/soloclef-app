// An artifact file's content for a native viewer (a flashcard deck's JSON,
// a quiz's JSON, an HTML report): read with this phone's session, or from
// the kept copy when the output was kept offline, or through a public link
// (studioAccess.tsx), never above the web's viewer size cap. What arrives goes into state (the React Compiler rule).
// A read that fails (or, through lib/api/client.ts, gets no answer within
// READ_ANSWER_MS) is an error the viewer shows with Try again (`retry`).
import { useEffect, useState } from "react";

import { fs } from "../../lib/files/fs";
import { keptFileUri } from "../../lib/files/kept";
import type { ArtifactFile } from "../../lib/studio/manifest";
import { ACCOUNT_ACCESS, type StudioAccess, useStudioAccess } from "./studioAccess";

export type Loaded<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; value: T };
export type LoadedWithRetry<T> = Loaded<T> & { retry: () => void };

/** Decode bytes as UTF-8 text, refusing a BOM and anything that is not UTF-8 (as the web's viewers do). */
export function decodeUtf8(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) throw new Error("A byte order mark is not allowed.");
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** The file's text, from the kept copy or the server; over `maxBytes` it is not read. */
export async function readArtifactText(artifactId: number, file: ArtifactFile, maxBytes: number, signal?: AbortSignal, access: StudioAccess = ACCOUNT_ACCESS): Promise<string> {
  if (file.size_bytes > maxBytes) throw new Error("This file is too large to show here.");
  const kept = access.public ? null : keptFileUri(artifactId, file.file_id);
  const system = fs();
  if (kept && system) return system.readText(kept);
  const response = await access.fetchFile(file.content_url, signal);
  if (!response.ok) throw new Error(`Could not load this file (${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > maxBytes) throw new Error("This file is too large to show here.");
  return decodeUtf8(bytes);
}

/** The file's text, parsed with `parse`, as a load state the viewer draws; `retry` reads it again. */
export function useArtifactContent<T>(artifactId: number, generation: number, file: ArtifactFile | undefined, maxBytes: number, parse: (text: string) => T): LoadedWithRetry<T> {
  const [state, setState] = useState<Loaded<T> & { key?: string }>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((n) => n + 1);
  const access = useStudioAccess();
  const key = `${access.public ? "public:" : ""}${artifactId}:${generation}:${file?.file_id ?? 0}#${attempt}`;
  useEffect(() => {
    if (!file) return;
    const controller = new AbortController();
    // Until this file's text arrives the state is another key's, which reads as "loading" below.
    readArtifactText(artifactId, file, maxBytes, controller.signal, access)
      .then((text) => {
        if (!controller.signal.aborted) setState({ status: "ready", value: parse(text), key });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ status: "error", message: error instanceof Error ? error.message : "Couldn't open this output.", key });
      });
    return () => controller.abort();
    // `parse` is a pure function of the text; the content changes only with the file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, maxBytes]);
  if (!file) return { status: "error", message: "This output has no file.", retry };
  return state.key === key ? { ...state, retry } : { status: "loading", retry };
}
