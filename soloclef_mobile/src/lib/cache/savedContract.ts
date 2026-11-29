// What a saved cache entry must look like to be shown again (docs/data.md,
// "The saved cache"). The phone keeps the server's answers for 7 days
// ("sc:cache", lib/storage/cacheStorage.ts) and draws them at launch before
// asking the server, so an answer saved from an older server, or by an older
// app that stored it in another shape, is drawn before anything can refetch
// it: on 2026-11-13 that crashed the tab bar on every launch. Here each
// saved key says what its data is, in the same shapes the answers are
// checked with (lib/api/contract.ts, generated from openapi.json), so a
// restore can drop what no longer fits (lib/cache/restore.ts).
//
// A contract is found by the query's key, not by anything stored with it:
// the caches already on phones were written before this file existed, and
// they are checked too (tonight's bad entry was one of them).
import { checkShape, type ContractFailure, type Shape } from "../api/contract";
import { RESPONSES, SHAPES } from "../api/contracts.gen";
import type { RouteKey } from "../api/answers";
import type { z } from "zod";

/** Data is fine (null), or where it is not. */
export type SavedCheck = (data: unknown) => ContractFailure | null;

/** Any one key part. */
export const ANY: unique symbol = Symbol("any key part");
type Part = string | typeof ANY;

/** The key's parts; an account's keys are matched after ["acct", <any account>]. Always the whole key (same length). */
export type SavedKey = { readonly account: boolean; readonly parts: readonly Part[] };

export type SavedContract = {
  readonly key: SavedKey;
  /** What reports name: the route the data came from, or the feature's own name for data it shaped itself. */
  readonly source: RouteKey | `app:${string}`;
  readonly check: SavedCheck;
  /**
   * The data is the app's own shape (built from answers by this build's
   * code, not an answer as the server sent it), too rich to describe here:
   * kept only from a cache written by this same build (lib/cache/restore.ts).
   */
  readonly thisBuildOnly?: boolean;
};

/** A key under the account: ["acct", <any>, ...parts]. */
export const underAccount = (...parts: Part[]): SavedKey => ({ account: true, parts });
/** A key outside any account (["me"], ["podcast-languages"]…). */
export const atRoot = (...parts: Part[]): SavedKey => ({ account: false, parts });

/** Whether `queryKey` is the one `key` describes. */
export function keyMatches(key: SavedKey, queryKey: readonly unknown[]): boolean {
  const offset = key.account ? 2 : 0;
  if (key.account && queryKey[0] !== "acct") return false;
  if (queryKey.length !== key.parts.length + offset) return false;
  for (let i = 0; i < key.parts.length; i++) {
    const part = key.parts[i];
    if (part !== ANY && queryKey[i + offset] !== part) return false;
  }
  return true;
}

/** The contract for a query key, if the key may be saved at all. */
export function contractFor(contracts: readonly SavedContract[], queryKey: readonly unknown[]): SavedContract | undefined {
  return contracts.find((c) => keyMatches(c.key, queryKey));
}

// ------------------------------------------------------------------ checks

const shapeCheck =
  (shape: Shape): SavedCheck =>
  (data) =>
    checkShape(shape, data, SHAPES);

function responseShape(route: RouteKey): Shape {
  const shape = RESPONSES[route];
  // A typo or a route without a JSON answer would check nothing: refused when the list is built (tests load it).
  if (!shape) throw new Error(`saved cache: ${route} has no JSON answer in openapi.json`);
  return shape;
}

/** The route's answer exactly as the server sent it. */
export const answerOf = (route: RouteKey): SavedCheck => shapeCheck(responseShape(route));

/** One field of the route's answer (a list's `items`, kept on its own by the screen). */
export function fieldOf(route: RouteKey, field: string): SavedCheck {
  return shapeCheck(fieldShape(responseShape(route), field, route));
}

function fieldShape(shape: Shape, field: string, route: string): Shape {
  const target = shape.type === "ref" ? SHAPES[shape.ref] : shape;
  if (!target || target.type !== "object" || !target.props?.[field]) throw new Error(`saved cache: ${route} has no field ${field}`);
  return target.props[field];
}

/** A shape written here, out of openapi.json's parts, for data a feature shapes itself (OpenedNote…). */
export const shaped = (shape: Shape): SavedCheck => shapeCheck(shape);

/** A component of openapi.json by name, for building `shaped` shapes. */
export function component(name: string): Shape {
  if (!SHAPES[name]) throw new Error(`saved cache: no component ${name} in contracts.gen.ts`);
  return { type: "ref", ref: name };
}

/** A component's own field's shape (the note's `origin`…). */
export const componentField = (name: string, field: string): Shape => fieldShape(component(name), field, name);

/** useInfiniteQuery's data: `{ pages, pageParams }`, every page the route's answer. */
export function pagesOf(route: RouteKey): SavedCheck {
  return shapeCheck({
    type: "object",
    required: ["pages", "pageParams"],
    props: { pages: { type: "array", items: responseShape(route) }, pageParams: { type: "array", items: { type: "any" } } },
  });
}

/** A loose route's answer as the feature's zod schema read it (lib/api/answers.ts parseAnswer). */
export function zodChecked<T>(schema: z.ZodType<T>): SavedCheck {
  return (data) => {
    const result = schema.safeParse(data);
    if (result.success) return null;
    const issue = result.error.issues[0];
    const at = (issue?.path ?? []).map((p) => (typeof p === "number" ? "[]" : String(p))).join(".") || "(the answer itself)";
    return { at, expected: issue?.code ?? "the schema", got: "something else" };
  };
}
