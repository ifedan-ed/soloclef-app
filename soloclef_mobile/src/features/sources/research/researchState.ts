// One search's state, from the query to its results or an error, as the web
// keeps it (the website's features/notebooks/lib/research-state.ts): phase
// events, the results, one provider's progress at a time in a search of
// several, done. tests/sources-web.test.ts runs the web's own reducer
// against this one on the same events.
import type { ResearchResult, ResearchSearchRequest } from "../api";

export type ResearchPhase = "searching" | "reading" | "ranking";
export type ResearchProviderStatus = "searching" | "done" | "error";

export type ResearchEvent =
  | { type: "phase"; phase: ResearchPhase; progress: number }
  | { type: "results"; results: ResearchResult[] }
  | { type: "error"; message: string; code?: string | null; source?: string | null }
  | { type: "provider"; source: string; status: ResearchProviderStatus; count?: number | null; code?: string | null; message?: string | null }
  | { type: "done" };

/** One source of a several-source search: still looking, answered, or failed. */
export interface ProviderProgress {
  source: string;
  status: ResearchProviderStatus;
  count: number | null;
  code: string | null;
  message: string | null;
}

export type ResearchState =
  | { status: "idle" }
  | { status: "searching"; request: ResearchSearchRequest; phase: ResearchPhase | null; progress: number; results: ResearchResult[]; providers: ProviderProgress[] }
  | { status: "results"; request: ResearchSearchRequest; results: ResearchResult[]; providers: ProviderProgress[] }
  | { status: "error"; request: ResearchSearchRequest; message: string | null; code: string | null; source?: string | null };

export type ResearchAction =
  | { type: "start"; request: ResearchSearchRequest }
  | { type: "event"; event: ResearchEvent }
  /** The stream closed; without a "done" it still counts if results came. */
  | { type: "closed" }
  | { type: "failed"; message: string | null; code?: string | null }
  | { type: "clear" };

export const idleResearch: ResearchState = { status: "idle" };

export function researchReducer(state: ResearchState, action: ResearchAction): ResearchState {
  switch (action.type) {
    case "start":
      return { status: "searching", request: action.request, phase: null, progress: 0, results: [], providers: [] };
    case "clear":
      return idleResearch;
    case "failed":
      return state.status === "searching" ? { status: "error", request: state.request, message: action.message, code: action.code ?? null } : state;
    case "closed":
      return state.status === "searching" ? { status: "results", request: state.request, results: state.results, providers: state.providers } : state;
    case "event":
      return applyEvent(state, action.event);
  }
}

function applyEvent(state: ResearchState, event: ResearchEvent): ResearchState {
  if (state.status !== "searching") return state;
  switch (event.type) {
    case "phase":
      // Progress never walks backwards, even if phases arrive out of order.
      return { ...state, phase: event.phase, progress: Math.max(state.progress, event.progress) };
    case "results":
      return { ...state, results: event.results };
    case "error":
      return { status: "error", request: state.request, message: event.message || null, code: event.code ?? null, source: event.source ?? null };
    case "provider":
      return { ...state, providers: withProvider(state.providers, { source: event.source, status: event.status, count: event.count ?? null, code: event.code ?? null, message: event.message ?? null }) };
    case "done":
      return { status: "results", request: state.request, results: state.results, providers: state.providers };
  }
}

/** The list with this source's entry replaced, or added in arrival order. */
function withProvider(providers: ProviderProgress[], next: ProviderProgress): ProviderProgress[] {
  const index = providers.findIndex((p) => p.source === next.source);
  if (index === -1) return [...providers, next];
  return providers.map((p, i) => (i === index ? next : p));
}

const PHASES: ReadonlySet<string> = new Set(["searching", "reading", "ranking"]);
const PROVIDER_STATUSES: ReadonlySet<string> = new Set(["searching", "done", "error"]);

/** One research event from an SSE payload, or null when it is not one we know (the web's parseResearchEvent, without zod). */
export function parseResearchEvent(data: string): ResearchEvent | null {
  let json: unknown;
  try {
    json = JSON.parse(data);
  } catch {
    return null;
  }
  if (!json || typeof json !== "object") return null;
  const e = json as Record<string, unknown>;
  switch (e.type) {
    case "phase":
      return typeof e.phase === "string" && PHASES.has(e.phase) && typeof e.progress === "number" && e.progress >= 0 && e.progress <= 100 ? { type: "phase", phase: e.phase as ResearchPhase, progress: e.progress } : null;
    case "results":
      return Array.isArray(e.results) && e.results.every(isResult) ? { type: "results", results: e.results as ResearchResult[] } : null;
    case "error":
      if (typeof e.message !== "string" || !nullishString(e.code) || !nullishString(e.source)) return null;
      return { type: "error", message: e.message, code: e.code as string | null | undefined, source: e.source as string | null | undefined };
    case "provider":
      return typeof e.source === "string" && typeof e.status === "string" && PROVIDER_STATUSES.has(e.status) && (e.count == null || (typeof e.count === "number" && Number.isInteger(e.count) && e.count >= 0)) && nullishString(e.code) && nullishString(e.message)
        ? { type: "provider", source: e.source, status: e.status as ResearchProviderStatus, count: e.count as number | null | undefined, code: e.code as string | null | undefined, message: e.message as string | null | undefined }
        : null;
    case "done":
      return { type: "done" };
    default:
      return null;
  }
}

/** Absent, null, or a string (the web's zod `.nullish()`): the key is passed through as it came. */
function nullishString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "string";
}

function isResult(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  return typeof r.id === "string" && typeof r.url === "string" && typeof r.title === "string" && typeof r.snippet === "string" && typeof r.source === "string";
}

/** The web's phase wording (messages: phase_*). */
export function phaseLabel(phase: ResearchPhase | null): string {
  switch (phase) {
    case "searching":
      return "Searching…";
    case "reading":
      return "Reading sources…";
    case "ranking":
      return "Ranking the best sources…";
    default:
      return "Starting research…";
  }
}

const KNOWN_CODES = new Set(["out_of_credit", "search_failed", "source_blocked", "source_busy", "source_not_connected", "source_key_rejected", "source_quota", "source_timeout"]);

/** Why a source did not answer, in words when the reason is a known one; otherwise the server's own words (or nothing). The web's useSourceFailureReason. */
export function failureReason(source: string, code: string | null | undefined, message: string | null | undefined, name: (id: string) => string): string | null {
  if (!code || !KNOWN_CODES.has(code)) return message || null;
  const s = name(source);
  switch (code) {
    case "out_of_credit":
      // The web's sentence ends "Top up and try again."; the app points at no way to pay (decision 11).
      return "You're out of credit for this search.";
    case "search_failed":
      return "The search didn't go through. Try again, or pick another source.";
    case "source_blocked":
      return `${s} is blocking automated searches right now. Try again in a few minutes, or search PubMed, arXiv or medRxiv instead.`;
    case "source_busy":
      return `${s} didn't answer just now. Try again in a minute.`;
    case "source_not_connected":
      return `${s} isn't connected. Add its connector, then search again.`;
    case "source_key_rejected":
      return `${s} refused your API key. Check its connector.`;
    case "source_quota":
      return `${s} turned the search down: the key is out of credit or over its rate limit.`;
    case "source_timeout":
      return `${s} took too long to answer. Try it again on its own.`;
    default:
      return message || null;
  }
}
