// Starting a turn on the server: one POST to /new_chat, /threads/{id}/
// regenerate or /threads/{id}/resume, answered with the turn's stream.
//
// The rule this file keeps: a paid turn is asked for once per tap. The only
// request sent again is one the server refused before starting anything:
// 409 TURN_CANCELLING (the previous reply is still stopping), and 409
// THREAD_BUSY within RECENT_STOP_WINDOW_MS of a Stop pressed on this phone
// (the stopped turn has not let go yet), as the web does
// (fetchWithTurnCancellingRetry). A refused 401 is refreshed and sent once
// more by the API client (lib/api/client.ts), also before anything ran. A
// dropped connection, a timeout or a 5xx is never sent again: the engine
// rejoins the turn instead (engine.ts). Limits: docs/limits.md, "Chat".
import type { ApiClient, FetchLike } from "../api/client";
import { ApiError, parseErrorBody } from "../api/errors";
import { retryAfterMs as retryAfterOf } from "../api/retryAfter";

/** A refused turn is tried at most this many times in all (TURN_CANCELLING only). docs/limits.md. */
export const TURN_CANCELLING_MAX_ATTEMPTS = 4;

/** THREAD_BUSY this soon after this phone pressed Stop is the stopped turn letting go: tried again. docs/limits.md. */
export const RECENT_STOP_WINDOW_MS = 5000;

/** Waits between those tries when the server gives none: 200 ms, doubling, at most 1.5 s (the web's). */
export function cancellingRetryDelay(attempt: number): number {
  return Math.min(200 * 2 ** (Math.max(1, attempt) - 1), 1500);
}

/** Why the server would not start the turn (it ran nothing). */
export class TurnRefused extends ApiError {
  constructor(
    message: string,
    status: number,
    code?: string,
    readonly retryAfterMs?: number,
  ) {
    super(message, status, code);
    this.name = "TurnRefused";
  }
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/**
 * A refused turn, read like the web's toHttpResponseError
 * (the website's lib/chat/chat-request-errors.ts): the code and retry hint
 * sit in `detail` (an object), at the top level, in the error envelope, or in
 * the Retry-After headers. The real 409 has both the envelope
 * ({error: {code: "CONFLICT", message}}) and {detail: {errorCode: "THREAD_BUSY", message}}
 * (tests/fixtures/streams/stop.json).
 */
export async function refusalOf(response: Response): Promise<TurnRefused> {
  let body: Record<string, unknown> = {};
  try {
    const parsed = await response.json();
    if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
  } catch {
    // Not JSON (a proxy's page).
  }
  const detail = body.detail && typeof body.detail === "object" ? (body.detail as Record<string, unknown>) : {};
  const envelope = parseErrorBody(body);
  const code = str(detail.errorCode) ?? str(detail.error_code) ?? str(body.errorCode) ?? str(body.error_code) ?? envelope.code;
  // The body's retry_after_ms (a cancelling turn's) is the exact wait; the
  // standard header (the rate limiter's 429) is the fallback.
  const retryAfterMs = num(detail.retry_after_ms) ?? num(body.retry_after_ms) ?? retryAfterOf(response.headers.get("retry-after"));
  const message = str(detail.message) ?? (envelope.message || undefined) ?? `The chat request was refused (${response.status}).`;
  return new TurnRefused(message, response.status, code, retryAfterMs);
}

export type OpenTurn = {
  api: ApiClient;
  path: string;
  body: unknown;
  fetchImpl: FetchLike;
  signal?: AbortSignal;
  /** When this phone last pressed Stop on this thread (epoch ms), for the THREAD_BUSY rule. */
  stoppedAt?: number | null;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Each POST, for the tests' count of paid requests. */
  onPost?: () => void;
};

/** POST the turn and return its streaming response; throws TurnRefused, or NetworkError / AbortedError. */
export async function openTurn({ api, path, body, fetchImpl, signal, stoppedAt, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), onPost }: OpenTurn): Promise<Response> {
  for (let attempt = 1; ; attempt += 1) {
    onPost?.();
    const response = await api.fetchAuthed(
      path,
      { method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream" }, body: JSON.stringify(body), signal },
      fetchImpl,
    );
    if (response.ok) return response;
    const refused = await refusalOf(response);
    const stopping = refused.code === "TURN_CANCELLING" || (refused.code === "THREAD_BUSY" && stoppedAt != null && now() - stoppedAt <= RECENT_STOP_WINDOW_MS);
    if (!stopping || attempt >= TURN_CANCELLING_MAX_ATTEMPTS) throw refused;
    await sleep(refused.retryAfterMs ?? cancellingRetryDelay(attempt));
    if (signal?.aborted) throw refused;
  }
}
