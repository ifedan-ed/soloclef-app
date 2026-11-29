// The last thing that went wrong, for Report an issue (features/help): the
// error's id (the server's X-Request-ID), its status or its class, and when.
// Never a message, which can quote what was typed or read. Kept in memory
// only: a restart forgets it, and nothing of another account survives one.
export type LastError =
  | { kind: "api"; at: number; status: number; requestId?: string; code?: string }
  | { kind: "screen"; at: number; name: string; route: string }
  /** An answer that broke its contract (lib/errors/contractReports.ts): the API route and the place in the answer. */
  | { kind: "contract"; at: number; route: string; where: string };

let last: LastError | null = null;

/** A server answer that was an error (lib/api/client.ts). */
export function noteApiError(status: number, requestId?: string, code?: string): void {
  last = { kind: "api", at: Date.now(), status, requestId, code };
}

/** A screen that fell over (lib/errors/clientErrors.ts). */
export function noteScreenError(name: string, route: string): void {
  last = { kind: "screen", at: Date.now(), name, route };
}

/** An answer that broke its contract: "GET /api/v1/x" and where in it ("status.total_unread"). */
export function noteContractError(route: string, where: string): void {
  last = { kind: "contract", at: Date.now(), route, where };
}

export function lastError(): LastError | null {
  return last;
}

/** Tests and sign-out: forget it. */
export function forgetLastError(): void {
  last = null;
}
