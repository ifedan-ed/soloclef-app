// Requests typed from the server's OpenAPI document (openapi.d.ts): a path
// the server does not have, a method it does not take there, a missing path
// parameter or a body of the wrong shape fails `tsc`, and the answer comes
// back as the server declares it. openapi.json is made by
// scripts/openapi-go-tier.mjs; `npm run api:types` regenerates the
// types, and tests/api-contract.test.ts fails when they fall behind it.
//
// The types hold the app's code to the document; they say nothing about what
// a server really sends. So every answer is also checked at run time against
// the same document (lib/api/answers.ts, shapes generated into
// contracts.gen.ts), and one that breaks it is a ContractError here, where it
// comes in, never a crash later in a screen or a layout that reads it.
import { checkAnswer, type RouteKey } from "./answers";
import type { ApiClient } from "./client";
import type { components, paths } from "./openapi";

export type Schemas = components["schemas"];

type Verb = "get" | "post" | "put" | "patch" | "delete";

/** The paths that take `verb`. */
export type PathsWith<V extends Verb> = {
  [P in keyof paths]: [NonNullable<paths[P][V]>] extends [never] ? never : P;
}[keyof paths] & string;

type Operation<P extends keyof paths, V extends Verb> = NonNullable<paths[P][V]>;

type JsonContent<R> = R extends { content: { "application/json": infer B } } ? B : unknown;

/** What the backend answers with on success (200, else 201). */
export type ResponseOf<P extends keyof paths, V extends Verb> = Operation<P, V> extends { responses: infer R }
  ? R extends { 200: infer OK } ? JsonContent<OK> : R extends { 201: infer Made } ? JsonContent<Made> : unknown
  : unknown;

/** What the backend takes as the JSON body. */
export type BodyOf<P extends keyof paths, V extends Verb> = Operation<P, V> extends { requestBody?: infer B }
  ? JsonContent<NonNullable<B>>
  : never;

/** The `{name}` parts of a path, each a number or a string. */
export type PathParams<P extends string> = P extends `${string}{${infer K}}${infer Rest}` ? { [Key in K | keyof PathParams<Rest>]: string | number } : Record<never, never>;

type Query = Record<string, string | number | boolean | null | undefined>;

/** A backend path with its parameters filled in and its query string added. */
export function route<P extends string>(path: P, params: PathParams<P>, query?: Query): string {
  const filled = path.replace(/\{([^}]+)\}/g, (_match, name: string) => {
    const value = (params as Record<string, string | number | undefined>)[name];
    if (value === undefined || value === "") throw new Error(`route ${path}: no value for {${name}}`);
    return encodeURIComponent(String(value));
  });
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null) search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${filled}?${qs}` : filled;
}

type Args<P extends string> = keyof PathParams<P> extends never ? [params?: PathParams<P>, query?: Query] : [params: PathParams<P>, query?: Query];

/** The contract's name for a call: "GET /api/v1/notebooks/{notebook_id}". */
const key = (verb: Verb, path: string) => `${verb.toUpperCase()} ${path}` as RouteKey;

/** The typed calls, over one ApiClient. Each answer is checked against openapi.json before it is returned. */
export function typed(api: ApiClient) {
  const call = <T>(verb: Verb, path: string, url: string, init?: Parameters<ApiClient["request"]>[1]) =>
    api.request<unknown>(url, init).then((body) => checkAnswer<T>(key(verb, path), body));
  return {
    get: <P extends PathsWith<"get">>(path: P, ...[params, query]: Args<P>) =>
      call<ResponseOf<P, "get">>("get", path, route(path, (params ?? {}) as PathParams<P>, query)),
    delete: <P extends PathsWith<"delete">>(path: P, ...[params, query]: Args<P>) =>
      call<ResponseOf<P, "delete">>("delete", path, route(path, (params ?? {}) as PathParams<P>, query), { method: "DELETE" }),
    post: <P extends PathsWith<"post">>(path: P, params: PathParams<P>, body?: BodyOf<P, "post">, query?: Query) =>
      call<ResponseOf<P, "post">>("post", path, route(path, params, query), { method: "POST", body }),
    put: <P extends PathsWith<"put">>(path: P, params: PathParams<P>, body?: BodyOf<P, "put">, query?: Query) =>
      call<ResponseOf<P, "put">>("put", path, route(path, params, query), { method: "PUT", body }),
    patch: <P extends PathsWith<"patch">>(path: P, params: PathParams<P>, body?: BodyOf<P, "patch">, query?: Query) =>
      call<ResponseOf<P, "patch">>("patch", path, route(path, params, query), { method: "PATCH", body }),
    // The "loose" calls: for a route openapi.json leaves open (a body or an
    // answer declared as a bare `object`, or no answer at all). The path and
    // the method are still checked against the document; the caller reads the
    // answer through a zod schema of its own with lib/api/answers.ts's
    // parseAnswer/parsedAs, which refuses a mismatch the same way.
    getLoose: <P extends PathsWith<"get">>(path: P, ...[params, query]: Args<P>) => api.request<unknown>(route(path, (params ?? {}) as PathParams<P>, query)),
    postLoose: <P extends PathsWith<"post">>(path: P, params: PathParams<P>, body?: unknown, query?: Query) =>
      api.request<unknown>(route(path, params, query), { method: "POST", body }),
    putLoose: <P extends PathsWith<"put">>(path: P, params: PathParams<P>, body?: unknown, query?: Query) =>
      api.request<unknown>(route(path, params, query), { method: "PUT", body }),
  };
}

export type Typed = ReturnType<typeof typed>;
