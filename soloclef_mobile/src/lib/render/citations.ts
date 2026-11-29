// `[citation:…]` markers in an answer, parsed exactly as the web parses them
// (the website's lib/citations/citation-parser.ts and lib/markdown/
// code-regions.ts, copied; tests/render-web.test.ts runs the web's own
// files against these). The server writes them when a turn ends: while it
// streams, the model's bare `[n]` labels are plain text, on the web as here,
// and the saved answer that replaces the stream carries the markers
// (backend: shared/citations/normalizer.py).
//
// What a chip says: its number in the answer, 1, 2, 3… in the order the
// sources are first cited (numberCitations), so a reader sees a short
// sequence, not the server's chunk ids (2, 19, 20 on the iPhone simulator,
// 2026-11-12). A source cited again keeps its first number; web pages and
// scraper runs take numbers in the same sequence (with the globe beside
// theirs). The tap still opens the very passage cited: only the label
// changed, the token behind it is the same. A chip the numbering did not
// reach falls back to the web's own badges (components/assistant-ui/
// inline-citation.tsx, run-citation.tsx, tool-ui/citation): a notebook
// source's chunk id, "doc" for an old docs chunk or an anonymous upload (not
// pressable), the site's name for a web page, "Web" for a scraper run.

import { decodeSourceMarker, SOURCE_MARKER_PATTERN, type SourceCitationToken } from "./addresslessSource";

/** Fenced (```…```) and inline (`…`) code: the web's FENCED_OR_INLINE_CODE. */
export const FENCED_OR_INLINE_CODE = /(```[\s\S]*?```|`[^`\n]+`)/g;

/**
 * The web's CITATION_REGEX: numeric ids (negative, `doc-`, comma-separated),
 * URLs, `urlciteN` placeholders and `run_<uuid>` handles, and the live web's
 * addressless sources (`src_mail_…`, `src_app_…`, lib/render/addresslessSource.ts)
 * with their `srcciteN` placeholders; 【】 and zero-width spaces accepted.
 */
export const CITATION_REGEX =
  /[[【]\u200B?citation:\s*(https?:\/\/[^\]】\u200B]+|urlcite\d+|srccite\d+|src_(?:mail|app)_[A-Za-z0-9_-]+|run_[0-9a-fA-F-]+|(?:doc-)?-?\d+(?:\s*,\s*(?:doc-)?-?\d+)*)\s*\u200B?[\]】]/g;

export type CitationToken =
  | { kind: "url"; url: string }
  | { kind: "run"; runId: string }
  | { kind: "chunk"; chunkId: number; isDocsChunk: boolean }
  | SourceCitationToken;

export type ParsedSegment = string | CitationToken;

/** `urlciteN` → the URL it stands for, per answer. */
export type CitationUrlMap = Map<string, string>;

const URL_CITATION_REGEX = /[[【]\u200B?citation:\s*(https?:\/\/[^\]】\u200B]+)\s*\u200B?[\]】]/g;

/**
 * Only the addressless markers. Their base64url letters hold "_" and "-",
 * which Markdown can read as emphasis ("…-_b_…") and split the marker across
 * nodes before it is seen, so they are put aside like a URL is.
 */
const SOURCE_CITATION_REGEX = new RegExp(`[[【]\\u200B?citation:\\s*(${SOURCE_MARKER_PATTERN})\\s*\\u200B?[\\]】]`, "g");

/** Both kinds a preprocessing puts aside, in one pattern: group 1 an address, group 2 an addressless marker. */
const PUT_ASIDE_REGEX = new RegExp(`${URL_CITATION_REGEX.source}|${SOURCE_CITATION_REGEX.source}`, "g");

/**
 * `[citation:URL]` → `[citation:urlciteN]` outside code, so the URL inside
 * the brackets is not turned into a link by GFM before the citation is seen
 * (the web's preprocessCitationMarkdown). `first`: the N to start from (the
 * app reads a streaming answer's text on from where it read it before).
 */
export function preprocessCitationMarkdown(content: string, first = 0): { content: string; urlMap: CitationUrlMap } {
  const urlMap: CitationUrlMap = new Map();
  let counter = first;
  const parts = content.split(FENCED_OR_INLINE_CODE);
  const transformed = parts.map((part, index) => {
    if (index % 2 === 1) return part;
    // One pass and one counter for both placeholders, in reading order: the
    // streaming Preprocessor goes on from the map's size, so a part read
    // alone and the whole answer must number them alike.
    return part.replace(PUT_ASIDE_REGEX, (_match, url: string | undefined, ref: string | undefined) => {
      const key = `${url ? "urlcite" : "srccite"}${counter++}`;
      urlMap.set(key, (url ?? ref ?? "").trim());
      return `[citation:${key}]`;
    });
  });
  return { content: transformed.join(""), urlMap };
}

/** Text and citation tokens, interleaved (the web's parseTextWithCitations). */
export function parseTextWithCitations(text: string, urlMap: CitationUrlMap): ParsedSegment[] {
  const segments: ParsedSegment[] = [];
  let lastIndex = 0;
  const regex = new RegExp(CITATION_REGEX.source, "g");
  let match = regex.exec(text);
  while (match !== null) {
    if (match.index > lastIndex) segments.push(text.substring(lastIndex, match.index));
    const captured = match[1];
    if (captured.startsWith("http://") || captured.startsWith("https://")) {
      segments.push({ kind: "url", url: captured.trim() });
    } else if (captured.startsWith("urlcite")) {
      const url = urlMap.get(captured);
      if (url) segments.push({ kind: "url", url });
    } else if (captured.startsWith("srccite") || captured.startsWith("src_")) {
      // A marker that does not decode is dropped, not shown raw.
      const source = decodeSourceMarker(captured.startsWith("srccite") ? (urlMap.get(captured) ?? "") : captured);
      if (source) segments.push(source);
    } else if (captured.startsWith("run_")) {
      segments.push({ kind: "run", runId: captured.trim() });
    } else {
      for (const rawId of captured.split(",").map((s) => s.trim())) {
        const isDocsChunk = rawId.startsWith("doc-");
        const chunkId = Number.parseInt(isDocsChunk ? rawId.slice(4) : rawId, 10);
        if (!Number.isNaN(chunkId)) segments.push({ kind: "chunk", chunkId, isDocsChunk });
      }
    }
    lastIndex = match.index + match[0].length;
    match = regex.exec(text);
  }
  if (lastIndex < text.length) segments.push(text.substring(lastIndex));
  // A text that was nothing but dropped markers is nothing, not the markers shown raw.
  return segments.length > 0 || lastIndex > 0 ? segments : [text];
}

/** A quick test before the full parse: most text holds no marker. */
export function mayHoldCitation(text: string): boolean {
  return text.includes("citation:");
}

export type Chip = {
  /** What the chip shows. */
  text: string;
  /** What VoiceOver and TalkBack say. */
  spoken: string;
  /** Whether a tap opens something (a docs chunk or anonymous upload does not, as on the web). */
  pressable: boolean;
  icon: "file" | "globe" | "mail" | "connector" | null;
};

/** Where an addressless source is from, in the web chip's words (components/assistant-ui/source-citation.tsx). */
export const SOURCE_WHERE = { mail: "An email in your mailbox", app: "A result from a connected app" } as const;

/** The web's tryGetHostname (lib/url.ts) without `new URL`: the host, lower-cased, without a leading "www.". */
export function hostname(url: string): string | null {
  const m = /^https?:\/\/(?:[^@/?#]*@)?([^/?#:]+)/i.exec(url);
  return m ? m[1].toLowerCase().replace(/^www\./, "") : null;
}

/**
 * What a citation's chip shows and says. `number`: its place in the answer
 * (numberCitations); without one, the web's badges (see the top of this file).
 */
export function citationChip(token: CitationToken, number?: number): Chip {
  const n = number === undefined ? null : String(number);
  // Spoken with its number first, so a listener hears the same sequence a reader sees.
  const say = (words: string) => (n ? `Source ${n}, ${words.charAt(0).toLowerCase()}${words.slice(1)}` : words);
  if (token.kind === "url") {
    const domain = hostname(token.url) ?? token.url;
    return { text: n ?? domain, spoken: say(`Web page, ${domain}, opens the page`), pressable: true, icon: "globe" };
  }
  if (token.kind === "run") return { text: n ?? "Web", spoken: say("Web result: see the pages this came from"), pressable: true, icon: "globe" };
  if (token.kind === "source") {
    // Nothing to open: the tap shows the label (CitationChip, the cited-source sheet).
    const where = SOURCE_WHERE[token.source];
    return { text: n ?? (token.source === "mail" ? "Email" : "App"), spoken: say(`${where}, ${token.label}`), pressable: true, icon: token.source === "mail" ? "mail" : "connector" };
  }
  if (token.chunkId < 0 || token.isDocsChunk) {
    return { text: n ?? "doc", spoken: say(token.isDocsChunk ? "Documentation reference" : "Uploaded document"), pressable: false, icon: "file" };
  }
  return { text: n ?? String(token.chunkId), spoken: `Source ${n ?? token.chunkId}, opens the passage`, pressable: true, icon: null };
}

// ---- numbering: the one rule (the website is taking the same one; to match a change there, change these two)

/** A citation's number, by citationKey; empty when the text cites nothing. */
export type CitationNumbers = ReadonlyMap<string, number>;

/**
 * What counts as the same source for numbering: a chunk by its id (a docs
 * chunk apart from a notebook chunk of the same id), a web page by its
 * address, a scraper run by its handle. Two cites of one key share a number.
 */
export function citationKey(token: CitationToken): string {
  if (token.kind === "url") return `url:${token.url}`;
  if (token.kind === "run") return `run:${token.runId}`;
  // The marker's value already says which kind of source it is (the web's key).
  if (token.kind === "source") return `source:${token.ref}`;
  return `${token.isDocsChunk ? "doc" : "chunk"}:${token.chunkId}`;
}

/** One empty numbering for every text without a citation: the same object each time, so a streaming answer's drawing (whose markers come only with the saved answer) is never redrawn for it. */
const NO_NUMBERS: CitationNumbers = new Map();

/**
 * Every citation of one answer's Markdown numbered 1, 2, 3… in the order it
 * is first cited (reading order, code left out as the chips leave it out);
 * a repeat keeps its first number, and every kind shares the one sequence.
 * One pass over the text: run once per text, not per chip.
 */
export function numberCitations(markdown: string): CitationNumbers {
  if (!mayHoldCitation(markdown)) return NO_NUMBERS;
  const numbers = new Map<string, number>();
  // Raw text: a web page's marker still holds its address, so no urlcite map is needed.
  const none: CitationUrlMap = new Map();
  markdown.split(FENCED_OR_INLINE_CODE).forEach((part, index) => {
    if (index % 2 === 1 || !mayHoldCitation(part)) return;
    for (const segment of parseTextWithCitations(part, none)) {
      if (typeof segment === "string") continue;
      const key = citationKey(segment);
      if (!numbers.has(key)) numbers.set(key, numbers.size + 1);
    }
  });
  return numbers.size ? numbers : NO_NUMBERS;
}
