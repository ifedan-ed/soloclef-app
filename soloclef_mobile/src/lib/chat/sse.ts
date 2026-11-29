// Reads the chat stream (text/event-stream), following the web's readSSEStream
// (the website's lib/chat/streaming-state.ts): events are separated by a blank
// line (LF or CRLF), only `data: ` lines carry payloads, `[DONE]` and empty
// payloads are skipped, and a payload that is not JSON is dropped rather than
// failing the turn. Chunks may split anywhere, inside a multi-byte character
// too: the decoder handles bytes and the parser handles text.
//
// Added here: comment lines (`: keepalive`, sent by the backend every 15 s
// while a turn is silent, custom/docs/chat-turns.md) are counted, and every
// chunk, comments included, is reported to `onBytes`, so the chat engine's
// silence watchdog (lib/chat/engine.ts) knows the connection is alive.
// `[DONE]` is reported too: a stream that closes after it ended properly.
// The change stream (lib/live/eventStream.ts) reads the same way and needs
// one more field, `id:`: the last one seen is what it sends back as
// Last-Event-ID when it reconnects, so the server can replay what it missed.

export type SseRead = {
  /** The JSON payloads of the complete events in this chunk. */
  events: unknown[];
  /** Comment lines (keepalives) in this chunk. */
  comments: number;
  /** A `data: [DONE]` line was in this chunk. */
  done: boolean;
  /** The last `id:` of the complete events in this chunk (left out when there was none). */
  lastId?: string;
};

export class SseParser {
  private buffer = "";

  /** Feed decoded text; returns what the complete events in it carried. */
  push(text: string): SseRead {
    this.buffer += text;
    const blocks = this.buffer.split(/\r?\n\r?\n/);
    this.buffer = blocks.pop() ?? "";
    return merge(blocks.map(parseBlock));
  }

  /** The stream closed: a final event without its trailing blank line still counts. */
  end(): SseRead {
    const rest = this.buffer;
    this.buffer = "";
    return rest.trim() ? parseBlock(rest) : { events: [], comments: 0, done: false };
  }
}

function merge(reads: SseRead[]): SseRead {
  const out: SseRead = {
    events: reads.flatMap((r) => r.events),
    comments: reads.reduce((n, r) => n + r.comments, 0),
    done: reads.some((r) => r.done),
  };
  const lastId = reads.reduce<string | undefined>((id, r) => r.lastId ?? id, undefined);
  if (lastId !== undefined) out.lastId = lastId;
  return out;
}

function parseBlock(block: string): SseRead {
  const out: SseRead = { events: [], comments: 0, done: false };
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith(":")) {
      out.comments += 1;
      continue;
    }
    // `id:` with at most one space after the colon, as the SSE standard reads it.
    if (line.startsWith("id:")) {
      out.lastId = line.slice(line.startsWith("id: ") ? 4 : 3);
      continue;
    }
    if (!line.startsWith("data: ")) continue;
    const data = line.slice(6).trim();
    if (!data) continue;
    if (data === "[DONE]") {
      out.done = true;
      continue;
    }
    try {
      out.events.push(JSON.parse(data));
    } catch {
      // Malformed payload: skip it, as the web client does.
    }
  }
  return out;
}

export type SseHandlers = {
  onEvent: (event: unknown) => void;
  /** Any bytes arrived (an event, a keepalive comment, or part of either). */
  onBytes?: () => void;
  onComment?: () => void;
  onDone?: () => void;
  /** The last `id:` of a chunk's events, told after those events. */
  onId?: (id: string) => void;
};

/** Read a byte stream to its end, handing each event over as it completes. */
export async function readSseStream(body: ReadableStream<Uint8Array>, handlers: SseHandlers): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  const deliver = (read: SseRead) => {
    for (let i = 0; i < read.comments; i += 1) handlers.onComment?.();
    for (const event of read.events) handlers.onEvent(event);
    if (read.lastId !== undefined) handlers.onId?.(read.lastId);
    if (read.done) handlers.onDone?.();
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      handlers.onBytes?.();
      deliver(parser.push(decoder.decode(value, { stream: true })));
    }
    deliver(parser.push(decoder.decode()));
    deliver(parser.end());
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Already released by a cancel.
    }
  }
}
