// The one place an answer from the server is let into the app: checked
// against the contract it is typed by, or refused with a ContractError
// (lib/api/errors.ts) before any screen reads it. The typed calls
// (lib/api/typed.ts) check every answer here against the shapes generated
// from openapi.json (contracts.gen.ts); a route the document leaves open is
// read through a zod schema of the feature's own, refused the same way
// (`parseAnswer`); the saved cache is checked with the same shapes when it is
// restored (lib/cache/restore.ts). docs/data.md says why and what.
//
// A refusal is told to whoever listens (`onContractError`): src/lib/api/
// instance.ts wires the server report (lib/errors/contractReports.ts) once,
// so a caller never has to remember to report, and nothing here imports the
// API client (no import cycle with instance.ts).
import type { z } from "zod";

import { checkShape, type Drift } from "./contract";
import { RESPONSES, SHAPES } from "./contracts.gen";
import { ContractError } from "./errors";
import { takeOpenEnumDrift } from "./openEnum";
import type { PathsWith } from "./typed";

type Verb = "get" | "post" | "put" | "patch" | "delete";

/** A route as the contracts name it: "GET /api/v1/notebooks/{notebook_id}" (the path's template, never its ids). */
export type RouteKey = { [V in Verb]: `${Uppercase<V>} ${PathsWith<V>}` }[Verb];

type Listener = (error: ContractError) => void;
const listeners = new Set<Listener>();

/** Hears every refused answer (instance.ts: the server report). Returns the unsubscribe. */
export function onContractError(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Tells the listeners (the saved cache's restore tells them of an entry it drops, without throwing). */
export function tell(error: ContractError): void {
  for (const listener of listeners) {
    try {
      listener(error);
    } catch {
      // A listener that fails (a report that could not be built) never hides the refusal itself.
    }
  }
}

/** Tells the listeners and throws: the one way out of this module for a broken answer. */
export function refuse(error: ContractError): never {
  tell(error);
  throw error;
}

/** An enum value the document does not list, in a route's answer (or a saved copy of one): accepted, and told once. */
export type ContractDrift = { route: string; at: string; value: string | number; source: "answer" | "saved" };
type DriftListener = (drift: ContractDrift) => void;
const driftListeners = new Set<DriftListener>();

/** Hears every value an open enum let through (instance.ts: the server report). Returns the unsubscribe. */
export function onContractDrift(listener: DriftListener): () => void {
  driftListeners.add(listener);
  return () => driftListeners.delete(listener);
}

/** Tells the drift listeners about each unlisted value found in one answer. */
export function tellDrift(route: string, found: readonly Drift[], source: ContractDrift["source"] = "answer"): void {
  for (const drift of found) {
    for (const listener of driftListeners) {
      try {
        listener({ route, at: drift.at, value: drift.value, source });
      } catch {
        // A report that could not be built never stops the answer.
      }
    }
  }
}

/** Whether openapi.json declares a JSON answer for the route (a 204, a file or a stream has none to check). */
export function hasContract(route: string): boolean {
  return route in RESPONSES;
}

/**
 * `body` as the route's success answer, or a ContractError. A route without a
 * JSON answer in openapi.json passes its body through (null for a 204).
 */
export function checkAnswer<T>(route: RouteKey, body: unknown): T {
  const shape = RESPONSES[route];
  if (!shape) return body as T;
  const failure = checkShape(shape, body, SHAPES, (found) => tellDrift(route, found));
  if (failure) refuse(new ContractError(route, failure.at, failure.expected, failure.got));
  return body as T;
}

/** A zod issue's path as the contracts write one: names joined by dots, positions as `[]` (never a value). */
function zodPath(path: readonly PropertyKey[]): string {
  let out = "";
  for (const part of path) {
    if (typeof part === "number") out += "[]";
    else out += out ? `.${String(part)}` : String(part);
  }
  return out || "(the answer itself)";
}

/**
 * A "loose" route's answer (one openapi.json leaves open: a bare object, or
 * none) read through the feature's zod schema: the parsed value, or a
 * ContractError naming the first issue's place. Features call this, never
 * `schema.parse` on an answer (a ZodError would go unreported and untyped).
 */
export function parseAnswer<T>(route: RouteKey, schema: z.ZodType<T>, body: unknown): T {
  takeOpenEnumDrift();
  const result = schema.safeParse(body);
  // Values an open enum let through (lib/api/openEnum.ts): told, never refused.
  const drift = takeOpenEnumDrift();
  if (drift.length) tellDrift(route, drift);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const expected = issue && "expected" in issue && typeof issue.expected === "string" ? issue.expected : (issue?.code ?? "the schema");
  return refuse(new ContractError(route, zodPath(issue?.path ?? []), expected, issue?.code ?? "invalid"));
}

/** `parseAnswer` as a `.then` step: `backend.getLoose(path).then(parsedAs("GET /path", schema))`. */
export const parsedAs =
  <T>(route: RouteKey, schema: z.ZodType<T>) =>
  (body: unknown): T =>
    parseAnswer(route, schema, body);
