// A search's server-sent events (POST …/research/search), read as the bytes
// arrive through expo/fetch (lib/net/streamFetch.ts), reassembled from
// arbitrary chunks the way the web does it (the website's features/notebooks/
// lib/research-sse.ts: a chunk may end mid-line, mid-"\r\n" or mid-event),
// and handed over one event at a time. Resolves when the stream closes;
// abort through `signal`. tests/sources-web.test.ts runs the web's own
// reader against this one on the same chunks.
import { ApiError } from "../../../lib/api/errors";
import { api } from "../../../lib/api/instance";
import { streamFetch, utf8Decoder } from "../../../lib/net/streamFetch";
import type { ResearchSearchRequest } from "../api";
import { parseResearchEvent, type ResearchEvent } from "./researchState";

export interface SseDataReader {
  /** Feed the next decoded chunk; returns the data payloads it completed. */
  push: (chunk: string) => string[];
  /** The stream closed: return a final payload left without its blank line. */
  end: () => string[];
}

export function createSseDataReader(): SseDataReader {
  let buffer = "";
  let dataLines: string[] = [];

  const takeLine = (line: string, out: string[]) => {
    if (line === "") {
      if (dataLines.length > 0) out.push(dataLines.join("\n"));
      dataLines = [];
      return;
    }
    if (line.startsWith(":")) return;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    if (field !== "data") return;
    const value = colon === -1 ? "" : line.slice(colon + 1);
    dataLines.push(value.startsWith(" ") ? value.slice(1) : value);
  };

  return {
    push(chunk) {
      buffer += chunk;
      // A trailing "\r" may be the first half of "\r\n"; wait for the next chunk.
      const holdCarriageReturn = buffer.endsWith("\r");
      const ready = holdCarriageReturn ? buffer.slice(0, -1) : buffer;
      const lines = ready.replace(/\r\n?/g, "\n").split("\n");
      buffer = (lines.pop() ?? "") + (holdCarriageReturn ? "\r" : "");
      const out: string[] = [];
      for (const line of lines) takeLine(line, out);
      return out;
    },
    end() {
      const out: string[] = [];
      const rest = buffer.replace(/\r\n?/g, "\n").split("\n");
      buffer = "";
      for (const line of rest) takeLine(line, out);
      takeLine("", out);
      return out;
    },
  };
}

/** The search endpoint refused the request before streaming anything. */
export class ResearchRequestError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string | null,
  ) {
    super(detail ?? `Research search failed (${status})`);
    this.name = "ResearchRequestError";
  }
}

/** Runs one search, handing each event over as it streams in. */
export async function streamResearchSearch({ path, request, signal, onEvent }: { path: string; request: ResearchSearchRequest; signal: AbortSignal; onEvent: (event: ResearchEvent) => void }): Promise<void> {
  let response: Response;
  try {
    response = await api.fetchAuthed(path, { method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream" }, body: JSON.stringify(request), signal }, streamFetch);
  } catch (error) {
    if (error instanceof ApiError) throw new ResearchRequestError(error.status, error.message);
    throw error;
  }
  if (!response.ok || !response.body) {
    let detail: string | null = null;
    try {
      const body = (await response.json()) as { detail?: unknown };
      detail = typeof body.detail === "string" ? body.detail : null;
    } catch {
      detail = null;
    }
    throw new ResearchRequestError(response.status, detail);
  }
  const reader = response.body.getReader();
  const decoder = utf8Decoder();
  const sse = createSseDataReader();
  const emit = (payloads: string[]) => {
    for (const payload of payloads) {
      const event = parseResearchEvent(payload);
      if (event) onEvent(event);
    }
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      emit(sse.push(decoder.decode(value)));
    }
    emit(sse.push(decoder.decode(new Uint8Array(0), true)));
    emit(sse.end());
  } finally {
    reader.releaseLock();
  }
}
