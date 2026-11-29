/**
 * Typed failures from the server, mirroring the web client's
 * error classes (the website's lib/error.ts) closely enough that the same
 * backend responses produce the same kinds of error here.
 */
export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly code?: string,
		readonly requestId?: string
	) {
		super(message);
		this.name = "ApiError";
	}
}

/** The server said 401 and the refresh token could not mint a new session. */
export class SessionExpiredError extends ApiError {
	constructor(message = "Your session has ended. Please sign in again.") {
		super(message, 401, "SESSION_EXPIRED");
		this.name = "SessionExpiredError";
	}
}

/**
 * A sign-in whose server changed (Change server) or that a sign-out overtook
 * while it was on its way: its answer is dropped, so one server's session is
 * never kept for, or sent to, another (lib/api/client.ts, features/auth/sso.ts).
 * The same for a request, its resend after a 401, a refresh or a download
 * begun before the change: not sent (again), nothing kept, nothing ended. The
 * outbox counts it as not sent yet, never as refused (lib/outbox/outbox.ts).
 */
export class ServerChangedError extends ApiError {
	constructor(message = "The server changed while you were signing in. Sign in again.") {
		super(message, 409, "SERVER_CHANGED");
		this.name = "ServerChangedError";
	}
}

/**
 * The server answered, and the answer broke the contract the app is built on
 * (openapi.json, checked by lib/api/contract.ts): a required field missing, a
 * field of another type, a value outside its enum. Thrown where the answer
 * comes in, never left for a screen to trip over while drawing, so a query
 * shows its error state and a layout keeps going (docs/data.md). `kind`
 * tells it from the server refusing (an ApiError with a 4xx/5xx status):
 * nothing here is the request's fault, and asking again gets the same answer,
 * so it is not retried (src/app/_layout.tsx, `retry`). `route` is "VERB
 * /path/{template}" and `at` the place in the answer (contract.ts): neither
 * carries anything from the answer itself, so both go to the server's log
 * (lib/errors/contractReports.ts). The status is the answer's own 2xx: the
 * request did reach the server and was answered.
 */
export class ContractError extends ApiError {
	readonly kind = "contract";
	constructor(
		readonly route: string,
		readonly at: string,
		readonly expected: string,
		readonly got: string,
		/** Where the answer came from: the server just now, or the phone's saved cache at start (lib/cache/restore.ts). */
		readonly source: "answer" | "saved" = "answer"
	) {
		super("The server sent an answer this version of the app can't read.", 200, "CONTRACT");
		this.name = "ContractError";
	}
}

export function isContractError(error: unknown): error is ContractError {
	return error instanceof ContractError;
}

/** The request never reached the server (offline, DNS, TLS, wrong URL). */
export class NetworkError extends Error {
	constructor(
		message = "Unable to connect to the server. Check your connection and try again.",
		readonly cause?: unknown
	) {
		super(message);
		this.name = "NetworkError";
	}
}

export class AbortedError extends Error {
	constructor() {
		super("The request was cancelled.");
		this.name = "AbortedError";
	}
}

export function isAbortError(error: unknown): boolean {
	return (
		error instanceof AbortedError ||
		(typeof error === "object" && error !== null && (error as { name?: unknown }).name === "AbortError")
	);
}

/**
 * Pull the human message out of an error body. The backend answers with the
 * structured envelope ``{error: {message, code, request_id}}`` from its global
 * handlers, or a plain ``{detail}`` (a string, or a list of validation
 * issues) from the routes that answer that way.
 */
export function parseErrorBody(body: unknown): { message: string; code?: string; requestId?: string } {
	if (typeof body !== "object" || body === null) return { message: "" };
	const record = body as Record<string, unknown>;
	const envelope = record.error;
	if (typeof envelope === "object" && envelope !== null) {
		const e = envelope as Record<string, unknown>;
		return {
			message: typeof e.message === "string" ? e.message : "",
			code: typeof e.code === "string" ? e.code : undefined,
			requestId: typeof e.request_id === "string" ? e.request_id : undefined,
		};
	}
	const detail = record.detail;
	if (typeof detail === "string") return { message: detail };
	if (Array.isArray(detail)) {
		const first = detail.find(
			(item): item is { msg: string } =>
				typeof item === "object" && item !== null && typeof (item as { msg?: unknown }).msg === "string"
		);
		return { message: first?.msg ?? "" };
	}
	return { message: "" };
}

/** The wording a person should see for any thrown value. */
export function errorMessage(error: unknown, fallback: string): string {
	if (error instanceof ApiError || error instanceof NetworkError) {
		return error.message || fallback;
	}
	return fallback;
}

/** The server's own sentence when the request reached it and it said why (an ApiError with a message); otherwise `fallback`. */
export function failureText(error: unknown, fallback: string): string {
	return error instanceof ApiError && error.message ? error.message : fallback;
}
