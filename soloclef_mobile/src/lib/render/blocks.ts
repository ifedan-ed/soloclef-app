// An answer as a list of top-level blocks (paragraphs, headings, lists,
// tables, code, maths…), read again at every paint while it streams without
// reading what is already finished (plan §3.4, "Drawing"):
//
// - Every block but the last is finished: something after it has begun, and
//   nothing later in Markdown changes a block that is closed. (While the last
//   block is on its first, unfinished line, the one before it stays open
//   too: "2" turning into "2." joins the numbered list above.) Finished
//   blocks are kept, the same objects from paint to paint, so their rows are
//   not drawn again (React.memo on the block).
// - Only the text from the start of the first open block's line on is
//   parsed again, with one exception: a long list or table being written
//   (one block that keeps growing, 400 items or 200 rows) would be parsed
//   whole at every paint, so once it has CARRY_MIN_CHILDREN items or rows,
//   only its last two items (a list) or its last row (a table, under its
//   header) are parsed again, and the finished ones are kept, the same
//   objects, inside the growing block.
// - A fenced code block being written is not parsed again at all: its code
//   is the text after its first line, up to the line that closes the fence
//   (as micromark makes it for a fence at the start of a line); once that
//   line is written the block is finished.
// - If the answer's text before that point is not what it was (the saved
//   answer replaced the stream, with `[citation:…]` for `[n]`; maths whose
//   `\)` arrived later), everything is read again once.
// - A link or footnote definition (`[x]: url`, `[^1]: note`) refers across
//   blocks: while the text has one, the whole text is parsed each paint.
//
// tests/render-blocks.test.ts holds every paint to reading the whole text.
//
// A finished answer is read whole once, and kept (ANSWER_CACHE_SIZE) so a
// list that draws it again (scrolling back, a recycled row) does not parse it
// again.
import type { Code, List, ListItem, RootContent, Table, TableRow } from "mdast";

import type { CitationUrlMap } from "./citations";
import { parseMarkdown } from "./parse";
import { Preprocessor } from "./preprocess";
import { inSlices, SLICE_BUDGET_MS } from "./slices";

export type Block = {
  /** Its place in the answer, and its React key. */
  index: number;
  node: RootContent;
  /** Nothing written later can change it. */
  final: boolean;
};

export type ReadAnswer = { blocks: Block[]; urlMap: CitationUrlMap };

/** A definition at the start of a line: `[x]: url` or `[^x]: note`. */
const DEFINITION = /^ {0,3}\[[^\]\n]+\]:/m;

/** Finished answers kept already read, most recent first: 64. docs/limits.md, "Chat". */
export const ANSWER_CACHE_SIZE = 64;

/** A list or table being written is parsed in part from this many items or rows on: 8. docs/limits.md, "Chat". */
export const CARRY_MIN_CHILDREN = 8;

/**
 * A list or table still being written whose finished items or rows are kept:
 * `head` holds them; the text from `cut` (a line start in the answer) on is
 * parsed again, under `prefix` (a table's header and delimiter lines).
 */
type Carry =
  | { kind: "list"; head: List; start: number; cut: number; headEnd: number; prefix: "" }
  | { kind: "table"; head: Table; start: number; cut: number; prefix: string }
  | { kind: "code"; node: Code; start: number; body: number; closes: RegExp; prefix: "" };

/** A fence at the start of a line, and what follows it on that line. */
const FENCE = /^(`{3,}|~{3,})([^\n]*)\n/;

const startOf = (n: { position?: { start: { offset?: number } } }) => n.position?.start.offset ?? 0;
const endOf = (n: { position?: { end: { offset?: number } } }) => n.position?.end.offset ?? 0;
const lineStart = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1;
const BLANK_LINE = /\n[ \t]*\n/;

/** Reads one answer as it grows. One per answer on screen. */
export class BlockReader {
  private finished: Block[] = [];
  /** The preprocessed text the finished blocks came from. */
  private finishedText = "";
  private carry: Carry | null = null;
  /** How many reads parsed from the start of the text: for the tests and the benchmark. */
  fullReads = 0;
  /** How many characters the last read parsed. */
  lastParsed = 0;
  /** How many times the finished blocks were dropped because the text before them changed. */
  resets = 0;
  /** The answer's `urlciteN` map: one Map, brought up to date at each read, so a drawing can hold on to it. */
  readonly urls: CitationUrlMap = new Map();
  private readonly preprocessor = new Preprocessor();
  /** What the last read gave, and how much of the answer's text it had. */
  last: ReadAnswer | null = null;
  readTo = 0;

  /** Whether reading `raw` would go on from what was read (nothing before the finished blocks changed), parsing only what follows. */
  readsOn(raw: string): boolean {
    const { content } = this.preprocessor.run(raw);
    return !DEFINITION.test(content) && content.startsWith(this.finishedText);
  }

  private forget(): void {
    this.finished = [];
    this.finishedText = "";
    this.carry = null;
  }

  read(raw: string, done: boolean): ReadAnswer {
    const read = this.readOnce(raw, done);
    this.last = read;
    this.readTo = raw.length;
    return read;
  }

  private readOnce(raw: string, done: boolean): ReadAnswer {
    const pre = this.preprocessor.run(raw);
    const { content } = pre;
    this.urls.clear();
    pre.urlMap.forEach((url, key) => this.urls.set(key, url));
    const urlMap = this.urls;
    if (DEFINITION.test(content)) {
      this.forget();
      this.fullReads += 1;
      this.lastParsed = content.length;
      const nodes = parseMarkdown(content).children;
      return { blocks: nodes.map((node, index) => ({ index, node, final: done })), urlMap };
    }
    if (!content.startsWith(this.finishedText)) {
      this.forget();
      this.resets += 1;
    }
    if (this.finishedText === "") this.fullReads += 1;
    const base = this.finishedText.length;
    const carry = this.carry;
    this.carry = null;
    if (carry?.kind === "code" && !done) {
      // Its code is what follows its first line, up to the line that closes it (micromark's value: less one line ending at each end).
      const body = content.slice(carry.body);
      const closing = carry.closes.exec(body);
      const value = (closing ? body.slice(0, closing.index) : body).replace(/\r?\n$/, "");
      const node: Code = { ...carry.node, value };
      const lineEnd = closing ? body.indexOf("\n", closing.index) : -1;
      if (closing && lineEnd >= 0) {
        // Closed, its last line written: finished. What follows is read as usual.
        this.finished.push({ index: this.finished.length, node, final: true });
        this.finishedText = content.slice(0, carry.body + lineEnd + 1);
        return this.readOnce(raw, done);
      }
      this.carry = carry;
      this.lastParsed = 0;
      return { blocks: [...this.finished, { index: this.finished.length, node, final: false }], urlMap };
    }
    const prefix = carry?.prefix ?? "";
    const text = prefix + content.slice(base);
    this.lastParsed = text.length;
    const parsed = parseMarkdown(text).children;
    // Where each node starts in the answer (`content`); a carried block, where it started.
    const merges = !!carry && carry.kind !== "code";
    const at = (n: RootContent, i: number) => (merges && carry && i === 0 ? carry.start : base + startOf(n) - prefix.length);
    let fragment: List | Table | null = null;
    let nodes: RootContent[] = parsed;
    if (carry) {
      const first = parsed[0];
      if (carry.kind === "list" && first?.type === "list") {
        fragment = first;
        const between = BLANK_LINE.test(content.slice(carry.headEnd, carry.cut));
        nodes = [{ ...carry.head, spread: !!(carry.head.spread || first.spread || between), children: [...carry.head.children, ...first.children] }, ...parsed.slice(1)];
      } else if (carry.kind === "code") {
        // Only when the answer is done: parsed from the top of the code block.
        nodes = parsed;
      } else if (carry.kind === "table" && first?.type === "table") {
        fragment = first;
        nodes = [{ ...carry.head, children: [...carry.head.children, ...first.children.slice(1)] }, ...parsed.slice(1)];
      } else {
        // Not what was being written after all: read the whole answer again.
        this.forget();
        this.resets += 1;
        return this.readOnce(raw, done);
      }
    }
    const blockIndex = this.finished.length;
    const lastAt = nodes.length ? at(nodes[nodes.length - 1], nodes.length - 1) : 0;
    const onFirstLine = !done && !content.endsWith("\n") && lastAt > content.lastIndexOf("\n");
    const open = done ? 0 : Math.min(nodes.length, onFirstLine ? 2 : 1);
    const settled = nodes.length - open;
    for (let i = 0; i < settled; i += 1) this.finished.push({ index: blockIndex + i, node: nodes[i], final: true });
    if (done) {
      this.finishedText = content;
      return { blocks: this.finished.slice(), urlMap };
    }
    if (!open) {
      this.finishedText = content;
      return { blocks: this.finished.slice(), urlMap };
    }
    const first = nodes[settled];
    const firstAt = at(first, settled);
    // From the start of the line the first open block starts on (its own indent included)…
    let cut = lineStart(content, firstAt);
    // …or, for a long list or table that is the only open block, from its last items or row.
    if (open === 1) {
      const fresh = settled === 0 && merges ? fragment : first;
      const offsetIn = (n: { position?: { start: { offset?: number } } }) => (fresh === first || !merges ? at(n as RootContent, -1) : base + startOf(n) - prefix.length);
      const fence = first.type === "code" && lineStart(content, firstAt) === firstAt ? FENCE.exec(content.slice(firstAt, content.indexOf("\n", firstAt) + 1)) : null;
      if (fence && content.indexOf("\n", firstAt) >= 0) {
        // A fence at the start of a line whose first line is written: its code is read without parsing from now on, until a line closes it.
        const mark = fence[1];
        const closes = new RegExp(`^ {0,3}${mark[0] === "`" ? "`" : "~"}{${mark.length},}[ \\t]*$`, "m");
        const body = firstAt + fence[0].length;
        this.carry = { kind: "code", node: first as Code, start: firstAt, body, closes, prefix: "" };
      }
      if (first.type === "list" && first.children.length >= CARRY_MIN_CHILDREN && fresh && (fresh as List).children.length >= 2) {
        const items = first.children;
        const keep = items[items.length - 2] as ListItem;
        const before = items[items.length - 3] as ListItem;
        const keepAt = offsetIn(keep);
        // The item before the two kept open: where it ends in the answer (from this parse, or carried already).
        const beforeEnd = (fresh as List).children.includes(before) ? base + endOf(before) - prefix.length : (carry as Extract<Carry, { kind: "list" }>).headEnd;
        cut = lineStart(content, keepAt);
        this.carry = { kind: "list", head: { ...first, children: items.slice(0, -2) }, start: firstAt, cut, headEnd: beforeEnd, prefix: "" };
      } else if (first.type === "table" && first.children.length >= CARRY_MIN_CHILDREN && fresh && (fresh as Table).children.length >= 2) {
        const rows = first.children;
        const last = rows[rows.length - 1] as TableRow;
        cut = lineStart(content, offsetIn(last));
        // Going on with the table carried here, its header lines are known; else they are read from the answer.
        let head = prefix;
        if (!(merges && settled === 0)) {
          // The table's header and delimiter lines, parsed again above each new row.
          const headerEnd = content.indexOf("\n", firstAt);
          const delimiterEnd = content.indexOf("\n", headerEnd + 1);
          head = content.slice(lineStart(content, firstAt), delimiterEnd + 1);
        }
        this.carry = { kind: "table", head: { ...first, children: rows.slice(0, -1) }, start: firstAt, cut, prefix: head };
      }
    }
    this.finishedText = content.slice(0, cut);
    const opened = nodes.slice(settled).map((node, i) => ({ index: blockIndex + settled + i, node, final: false }));
    return { blocks: [...this.finished, ...opened], urlMap };
  }
}

const cache = new Map<string, ReadAnswer>();

function keep(raw: string, read: ReadAnswer): void {
  cache.set(raw, read);
  if (cache.size > ANSWER_CACHE_SIZE) cache.delete(cache.keys().next().value as string);
}

/** A finished answer if it has been read whole already. */
export function peekFinished(raw: string): ReadAnswer | undefined {
  const hit = cache.get(raw);
  if (hit) {
    cache.delete(raw);
    cache.set(raw, hit);
  }
  return hit;
}

/** A finished answer, read whole at once (and kept: ANSWER_CACHE_SIZE). */
export function readFinished(raw: string): ReadAnswer {
  const hit = peekFinished(raw);
  if (hit) return hit;
  const read = new BlockReader().read(raw, true);
  keep(raw, read);
  return read;
}

/** An answer this long or shorter is read whole at once when first shown: 6000 characters. docs/limits.md, "Chat". */
export const READ_AT_ONCE_CHARS = 6000;

/** A longer one is read a part at a time between frames, starting with parts of about this many characters: 1500. docs/limits.md, "Chat". */
export const FIRST_PART_CHARS = 1500;

/** The end of the part that starts at `from` and is about `size` long: after the next blank line, or the end. */
function partEnd(raw: string, from: number, size: number): number {
  const blank = raw.indexOf("\n\n", Math.min(raw.length, from + size));
  return blank < 0 ? raw.length : blank + 2;
}

/**
 * A finished answer read a part at a time between frames
 * (lib/render/slices.ts), with the streaming reader: each part parses only
 * what follows the last, so the whole answer costs one reading, spread out.
 * `show` is called after each part with what is read so far, and last with
 * all of it (`done`, kept as readFinished keeps it). `reader`: the reader
 * that read the answer as it streamed, if the saved answer goes on from it
 * (then one step finishes it). The part size follows how long the last one
 * took, aiming at SLICE_BUDGET_MS. Returns a way to stop.
 */
export function readFinishedInSlices(raw: string, show: (read: ReadAnswer, done: boolean) => void, reader?: BlockReader): () => void {
  const hit = peekFinished(raw);
  if (hit) {
    show(hit, true);
    return () => {};
  }
  const goesOn = !!reader && reader.readTo > 0 && reader.readsOn(raw);
  const own = goesOn && reader ? reader : new BlockReader();
  let end = own === reader ? reader.readTo : 0;
  let size = FIRST_PART_CHARS;
  const now = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
  return inSlices(() => {
    const started = now();
    end = partEnd(raw, end, size);
    const done = end >= raw.length;
    const read = own.read(done ? raw : raw.slice(0, end), done);
    const took = Math.max(0.5, now() - started);
    size = Math.max(200, Math.min(20_000, Math.round((size * SLICE_BUDGET_MS) / took)));
    if (done) keep(raw, read);
    show(read, done);
    return done;
  });
}

/** Forgets every answer read (sign-out). */
export function forgetReadAnswers(): void {
  cache.clear();
}
