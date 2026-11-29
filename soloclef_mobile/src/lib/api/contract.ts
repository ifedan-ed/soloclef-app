// The checker for the server's answers: walks a shape generated from
// openapi.json (contracts.gen.ts, by scripts/openapi-contracts.mjs) over a
// parsed JSON value and says where the first thing the app relies on is
// missing or of another kind. Pure, and allocation-free while the answer is
// right (a failure builds its path on the way back up), because every answer
// of every screen passes through it (docs/data.md, "What the app checks").
//
// Rules (why each: scripts/openapi-contracts.mjs): required names must be
// there (null only where the schema allows null), types must match, array
// items and map values are checked one by one. Extra names are always fine.
//
// An enum is open: a value the document does not list (a new notification
// type, a new status) is not a failure. A server that adds a value must
// never turn an installed app's screen into an error, so the value passes
// and is noted as drift instead (`Drift`, reported once per route and field
// by lib/errors/contractReports.ts); the screens draw a neutral fallback for
// it (docs/data.md, "Values the app does not know"). Required names and
// types stay strict.
//
// A path never carries a value from the answer: map keys (which can be
// names a person chose) are written `*` and array positions `[]`, so the
// path can go to the server's log as it is.

/** One schema, as the generator writes it. */
export type Shape = { readonly nullable?: boolean } & (
  | { readonly type: "any" }
  | { readonly type: "string"; readonly enum?: readonly string[] }
  | { readonly type: "integer"; readonly enum?: readonly number[] }
  | { readonly type: "number" }
  | { readonly type: "boolean" }
  | { readonly type: "null" }
  | { readonly type: "const"; readonly value: unknown }
  | { readonly type: "array"; readonly items: Shape }
  | {
      readonly type: "object";
      readonly props?: Readonly<Record<string, Shape>>;
      readonly required?: readonly string[];
      /** A map's values (additionalProperties with a schema). */
      readonly values?: Shape;
    }
  | { readonly type: "ref"; readonly ref: string }
  | { readonly type: "union"; readonly of: readonly Shape[] }
);

/** Where an answer broke its contract: a path like `status.total_unread` or `items[].type`, and what was found there. */
export type ContractFailure = { at: string; expected: string; got: string };

/** The component shapes a `ref` is looked up in. */
export type ShapeTable = Readonly<Record<string, Shape>>;

// The failure as it unwinds: path segments in reverse, joined once at the top.
type Miss = { segments: string[]; expected: string; got: string };

/** An enum's value the document does not list: where (as a failure's path), and the value. */
export type Drift = { at: string; value: string | number };

/**
 * How drift is noticed without costing a right answer anything: the first
 * walk only sets `drifted`; only then a second walk keeps a path (`stack`)
 * and writes each drift down (`found`).
 */
type Trail = { drifted: boolean; stack: string[] | null; found: Drift[] | null };

const enter = (trail: Trail, segment: string) => trail.stack?.push(segment);
const leave = (trail: Trail) => trail.stack?.pop();

function noteDrift(trail: Trail, value: string | number): void {
  trail.drifted = true;
  if (trail.found && trail.stack) trail.found.push({ at: pathOf([...trail.stack].reverse()), value });
}

/** What a value is, in a word ("missing", "null", "array", "object", "string"…); never the value itself. */
export function kindOf(value: unknown): string {
  if (value === undefined) return "missing";
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

/** A shape in a few words, for the failure's `expected`. */
export function describe(shape: Shape, table: ShapeTable): string {
  const base = ((): string => {
    switch (shape.type) {
      case "ref":
        return `${shape.ref} (${describe(table[shape.ref] ?? { type: "any" }, table)})`;
      case "string":
      case "integer":
        return shape.enum ? `one of ${shape.enum.length} ${shape.type} values` : shape.type;
      case "const":
        return "a fixed value";
      case "union":
        return shape.of.map((s) => describe(s, table)).join(" or ");
      default:
        return shape.type;
    }
  })();
  return shape.nullable ? `${base} or null` : base;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The shape's first problem with `value`, or null. Recursive: the server's answers are trees a few levels deep. */
function walk(shape: Shape, value: unknown, table: ShapeTable, trail: Trail): Miss | null {
  if (value === null && shape.nullable) return null;
  switch (shape.type) {
    case "any":
      // Anything but missing: a required name with "any" type must still be there (checked by its object).
      return null;
    case "string":
      if (typeof value !== "string") return { segments: [], expected: describe(shape, table), got: kindOf(value) };
      // An open enum: an unlisted value passes, as drift (see the head of this file).
      if (shape.enum && !shape.enum.includes(value)) noteDrift(trail, value);
      return null;
    case "integer":
      if (typeof value !== "number" || !Number.isInteger(value)) return { segments: [], expected: describe(shape, table), got: kindOf(value) };
      if (shape.enum && !shape.enum.includes(value)) noteDrift(trail, value);
      return null;
    case "number":
      return typeof value === "number" ? null : { segments: [], expected: describe(shape, table), got: kindOf(value) };
    case "boolean":
      return typeof value === "boolean" ? null : { segments: [], expected: describe(shape, table), got: kindOf(value) };
    case "null":
      return value === null ? null : { segments: [], expected: "null", got: kindOf(value) };
    case "const":
      return value === shape.value ? null : { segments: [], expected: describe(shape, table), got: kindOf(value) };
    case "ref": {
      const target = table[shape.ref];
      // A ref the table lacks is a generator bug (tests/contract.test.ts holds every ref resolvable), never a pass.
      if (!target) return { segments: [], expected: `${shape.ref} (not in contracts.gen.ts)`, got: kindOf(value) };
      return walk(target, value, table, trail);
    }
    case "array": {
      if (!Array.isArray(value)) return { segments: [], expected: describe(shape, table), got: kindOf(value) };
      for (let i = 0; i < value.length; i++) {
        enter(trail, "[]");
        const miss = walk(shape.items, value[i], table, trail);
        leave(trail);
        if (miss) {
          miss.segments.push("[]");
          return miss;
        }
      }
      return null;
    }
    case "object": {
      if (!isRecord(value)) return { segments: [], expected: "object", got: kindOf(value) };
      if (shape.required) {
        for (const name of shape.required) {
          if (value[name] === undefined) {
            const expected = shape.props?.[name] ? describe(shape.props[name], table) : "a value";
            return { segments: [name], expected, got: "missing" };
          }
        }
      }
      if (shape.props) {
        for (const name in shape.props) {
          const field = value[name];
          // Optional and absent: fine. Present: it must be what the schema says.
          if (field === undefined) continue;
          enter(trail, name);
          const miss = walk(shape.props[name], field, table, trail);
          leave(trail);
          if (miss) {
            miss.segments.push(name);
            return miss;
          }
        }
      }
      if (shape.values) {
        for (const key in value) {
          if (shape.props && key in shape.props) continue;
          enter(trail, "*");
          const miss = walk(shape.values, value[key], table, trail);
          leave(trail);
          if (miss) {
            // The key is not written: a map's keys can be names a person chose.
            miss.segments.push("*");
            return miss;
          }
        }
      }
      return null;
    }
    case "union": {
      let closest: Miss | null = null;
      for (const option of shape.of) {
        // Drift counts only from the option that matches: an option tried and refused leaves none behind.
        const found = trail.found ? trail.found.length : 0;
        const drifted = trail.drifted;
        const miss = walk(option, value, table, trail);
        if (!miss) return null;
        trail.drifted = drifted;
        if (trail.found) trail.found.length = found;
        // The option of the same kind as the value (an object for an object) says the most: its deeper reason is kept.
        if (miss.segments.length && (!closest || miss.segments.length > closest.segments.length)) closest = miss;
      }
      return closest ?? { segments: [], expected: describe(shape, table), got: kindOf(value) };
    }
  }
}

/** Joins reversed segments into `a.b[].c`. */
function pathOf(segments: string[]): string {
  let out = "";
  for (let i = segments.length - 1; i >= 0; i--) {
    const segment = segments[i];
    out += segment === "[]" ? "[]" : out ? `.${segment}` : segment;
  }
  return out || "(the answer itself)";
}

/**
 * Null when `value` keeps the contract; otherwise where and how it does not.
 * `onDrift` hears the enum values the document does not list (only when
 * there are any: a right answer is walked once).
 */
export function checkShape(shape: Shape, value: unknown, table: ShapeTable, onDrift?: (drift: Drift[]) => void): ContractFailure | null {
  const trail: Trail = { drifted: false, stack: null, found: null };
  const miss = walk(shape, value, table, trail);
  if (miss) return { at: pathOf(miss.segments), expected: miss.expected, got: miss.got };
  if (trail.drifted && onDrift) {
    const again: Trail = { drifted: false, stack: [], found: [] };
    walk(shape, value, table, again);
    onDrift(again.found!);
  }
  return null;
}
