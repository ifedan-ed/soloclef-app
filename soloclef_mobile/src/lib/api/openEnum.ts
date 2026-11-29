// Values the app does not know (docs/data.md, "Values the app does not
// know"). The server's enums are open: it may add a notification type, a
// status or a kind that this build has never heard of, and an installed app
// must draw it, not trip over it. The checker lets such a value through and
// reports it once (lib/api/contract.ts); these two helpers are the rest.
//
// - `known(table, value)`: a table's entry for a server value, or undefined
//   for one the table does not have, so the caller draws its neutral
//   fallback. A plain `table[value]` would read off undefined (or, for a
//   name like "constructor", off the object's prototype).
// - `openEnum(field, values)`: a zod enum for an answer, with the same
//   rule: any string passes, a value not listed is noted as drift for the
//   route `parseAnswer` is reading (lib/api/answers.ts), and the type keeps
//   the listed values for autocompletion.
import { z } from "zod";

/** The table's entry for `value`, or undefined when the table has none (its own keys only). */
export function known<T extends object>(table: T, value: string | number | null | undefined): T[keyof T] | undefined {
  if (value === null || value === undefined) return undefined;
  return Object.prototype.hasOwnProperty.call(table, value) ? table[value as keyof T] : undefined;
}

/** Whether `value` is one of the values this build lists (narrows it for a switch or a table). */
export function isKnown<const V extends readonly string[]>(values: V, value: string | null | undefined): value is V[number] {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

/** Values noted while one answer is parsed (parseAnswer drains them right after: parsing is synchronous). */
const noted: { at: string; value: string }[] = [];

/** Takes the values `openEnum` noted during the last parse. */
export function takeOpenEnumDrift(): { at: string; value: string }[] {
  return noted.splice(0, noted.length);
}

/** An open enum for an answer's zod schema: `field` names it in drift reports (a path, never a value of the answer's text). */
export function openEnum<const V extends readonly [string, ...string[]]>(field: string, values: V): z.ZodType<V[number] | (string & {})> {
  return z.string().superRefine((value) => {
    if (!(values as readonly string[]).includes(value)) noted.push({ at: field, value });
  }) as unknown as z.ZodType<V[number] | (string & {})>;
}

/** A server identifier this build has no words for, as plain words: "needs_review" -> "Needs review". */
export function plainWords(value: string): string {
  const words = value.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Unknown";
}
