// One JavaScript error as a Sentry envelope (https://develop.sentry.dev/sdk/envelopes/),
// the format the server's relay forwards to its collector (POST
// /api/v1/errors/app, soloclef_api/internal/errorrelay). Built here, not by
// @sentry/react-native: that package is a native module, and a native module
// would change the build's fingerprint, so this could not reach the installed
// app as an over-the-air update. It is also all a report needs.
//
// What goes is what the server's log line already gets (lib/errors/clientErrors.ts):
// the error's class, its stack frames, the route's pattern and the build, and
// the phone's system and version. Never the error's message, which can quote
// what was typed or read, and nothing about the person or the phone's name.
// The server scrubs again whatever arrives.

/** At most this many frames, nearest the error. docs/limits.md, "Error reports". */
export const MAX_FRAMES = 50;

export type StackFrame = { function?: string; filename: string; lineno?: number; colno?: number; in_app: boolean };

// Hermes writes "    at fn (address at /…/main.jsbundle:1:234)" in a release
// build and "    at fn (http://…/index.bundle?…:1:234)" in development; a
// frame without a function is "    at /…:1:234". Native frames are
// "    at fn (native)".
const LINE = /^\s*at (?:(.+?) \((.*)\)|(.*))$/;
const LOCATION = /^(?:address at )?(.*?)(?::(\d+))?(?::(\d+))?$/;

function frameOf(line: string): StackFrame | null {
  const match = LINE.exec(line);
  if (!match) return null;
  const fn = match[1];
  const [, path = "", lineno, colno] = LOCATION.exec((match[2] ?? match[3] ?? "").trim()) ?? [];
  if (!path) return null;
  const native = path === "native" || path === "[native code]";
  // The bundle by its own name: its path holds the app's install folder, a
  // per-phone id.
  const file = path.split("?")[0].split("/").pop() || path;
  return {
    ...(fn ? { function: fn.slice(0, 200) } : {}),
    filename: native ? "[native code]" : `app:///${file}`,
    ...(lineno ? { lineno: Number(lineno) } : {}),
    ...(colno ? { colno: Number(colno) } : {}),
    in_app: !native,
  };
}

/** The stack as frames, oldest first (the frame that threw is the last), as the collector reads them. */
export function stackFrames(stack: string | undefined): StackFrame[] {
  if (!stack) return [];
  const frames: StackFrame[] = [];
  for (const line of stack.split("\n")) {
    const frame = frameOf(line);
    if (frame) frames.push(frame);
    if (frames.length === MAX_FRAMES) break;
  }
  return frames.reverse();
}

export type ErrorPlace = {
  /** Which hook caught it: "error-boundary", "global-error", "fatal-error", "unhandled-rejection". */
  kind: string;
  /** The route's pattern ("/notebook/:id"), when known. */
  route?: string;
  release: string;
  /** The running JavaScript: the over-the-air update's id or "embedded <version>". */
  bundle: string;
  os: string;
  osVersion: string;
};

export type ErrorEvent = {
  event_id: string;
  timestamp: number;
  platform: "javascript";
  level: "error" | "fatal";
  logger: string;
  release: string;
  tags: Record<string, string>;
  contexts: { os: { name: string; version: string } };
  exception: { values: { type: string; value: string; stacktrace?: { frames: StackFrame[] } }[] };
};

function eventId(): string {
  let id = "";
  for (let i = 0; i < 32; i += 1) id += Math.floor(Math.random() * 16).toString(16);
  return id;
}

/** The error's class: its own name, or what kind of value was thrown. */
export function errorType(error: unknown): string {
  if (error && typeof error === "object") {
    const name = (error as { name?: unknown }).name;
    if (typeof name === "string" && name) return name.slice(0, 100);
    return "Error";
  }
  return "Thrown value";
}

export function errorEvent(error: unknown, place: ErrorPlace, now = Date.now()): ErrorEvent {
  const stack = error && typeof error === "object" ? (error as { stack?: unknown }).stack : undefined;
  const frames = stackFrames(typeof stack === "string" ? stack : undefined);
  return {
    event_id: eventId(),
    timestamp: now / 1000,
    platform: "javascript",
    level: place.kind === "fatal-error" ? "fatal" : "error",
    logger: place.kind,
    release: place.release,
    tags: { kind: place.kind, bundle: place.bundle.slice(0, 64), ...(place.route ? { route: place.route } : {}) },
    contexts: { os: { name: place.os, version: place.osVersion } },
    exception: { values: [{ type: errorType(error), value: "", ...(frames.length ? { stacktrace: { frames } } : {}) }] },
  };
}

/** UTF-8 bytes, which the item's length counts (a route or a file name can hold non-ASCII). */
function byteLength(text: string): number {
  let bytes = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** The event in its envelope: a header line, the item's line, the event. */
export function envelopeOf(event: ErrorEvent, now = Date.now()): string {
  const payload = JSON.stringify(event);
  const header = JSON.stringify({ event_id: event.event_id, sent_at: new Date(now).toISOString() });
  return `${header}\n${JSON.stringify({ type: "event", length: byteLength(payload) })}\n${payload}\n`;
}
