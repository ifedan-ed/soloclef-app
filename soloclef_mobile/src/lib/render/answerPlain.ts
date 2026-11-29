// An answer as plain readable text: what Copy puts on the clipboard and what
// the Select text sheet shows. The website's plain form of a copy
// (features/markdown-copy/clipboard-formats.ts, `plain`, and
// numbered-markdown.ts), ported rule for rule so the phone and the website
// give the same text for the same answer (tests/web/answer-plain.test.ts runs
// the web's own function against this one):
//
// - citations as the numbers the chips show ("[1]"), a marker with no number
//   dropped with the space before it, code left as it is;
// - the Markdown flattened: headings and paragraphs as their words, bullets
//   as "- ", numbers from the list's start, task boxes as "[x] "/"[ ] ",
//   quotes as "> ", tables as " | " between cells, maths as readable text
//   (r² ≤ α/2), a link as its words with the address after them;
// - a "Sources" list at the end naming what each number points at.
//
// Where the app differs: the numbers are the app's own (lib/render/
// citations.ts, numberCitations), so "[3]" here is the chip the reader saw
// as 3. For today's markers (passages, web pages, emails, connected apps)
// that is the website's numbering too; the app also numbers an old docs
// chunk and a scraper run, which the website leaves unnumbered.
//
// Pure: no React and no requests. The caller names the passages
// (features/chat/answerCopy.ts asks the server for their titles).
import type { Nodes, Parent, PhrasingContent, RootContent } from "mdast";

import { citationKey, CITATION_REGEX, FENCED_OR_INLINE_CODE, mayHoldCitation, numberCitations, parseTextWithCitations, type CitationNumbers, type CitationToken } from "./citations";
import { texAsText } from "./mathAsText";
import { parseMarkdown } from "./parse";
import { preprocessAnswer } from "./preprocess";

/** The heading of the list of sources the text ends with (the web's SOURCES_HEADING). */
export const SOURCES_HEADING = "Sources";

/** Said for a cited passage whose document could not be named: deleted since, or the lookup failed (the web's UNNAMED_SOURCE). */
export const UNNAMED_SOURCE = "Source title unavailable";

/** One entry of the Sources list. */
export type CitedSource = {
  number: number;
  /** The document's title (with its page when known), or the page's address. */
  name: string;
  /** Where it opens outside the app: only a web address has one. */
  href?: string;
};

/** A cited passage's document, as GET /api/v1/chunks/sources names it. */
export type PassageName = { title: string; page: number | null };

/** One answer's text parts read for citations: the text, each citation's number, and the token behind each number. */
export type AnswerCitations = {
  /** The text parts that hold words, a blank line between them (the web's join). */
  text: string;
  numbers: CitationNumbers;
  /** The first token cited under each key, in number order. */
  cited: { key: string; number: number; token: CitationToken }[];
};

const NO_URLS = new Map<string, string>();

/** The text parts that hold words, a blank line between them: the one text an answer is numbered and flattened from. */
const joined = (texts: readonly string[]) => texts.filter((t) => t.trim() !== "").join("\n\n");

/** The chips' numbers for a whole answer, across its text parts (features/chat/timeline/TurnTimeline.tsx): the same as the Sources list's. */
export function answerNumbers(texts: readonly string[]): CitationNumbers {
  return numberCitations(joined(texts));
}

/** The citations of an answer's text parts, numbered as answerNumbers numbers them, with the token behind each number. */
export function answerCitations(texts: readonly string[]): AnswerCitations {
  const text = joined(texts);
  const numbers = numberCitations(text);
  if (numbers.size === 0) return { text, numbers, cited: [] };
  // The tokens are read the same way the numbers were (code skipped), so every numbered key has one.
  const tokens = new Map<string, CitationToken>();
  text.split(FENCED_OR_INLINE_CODE).forEach((part, i) => {
    if (i % 2 === 1 || !mayHoldCitation(part)) return;
    for (const segment of parseTextWithCitations(part, NO_URLS)) {
      if (typeof segment === "string") continue;
      const key = citationKey(segment);
      if (!tokens.has(key)) tokens.set(key, segment);
    }
  });
  const cited = [...numbers].map(([key, number]) => ({ key, number, token: tokens.get(key)! })).sort((a, b) => a.number - b.number);
  return { text, numbers, cited };
}

/** The notebook passages the Sources list needs named: positive ids, not docs chunks. */
export function passagesToName(citations: AnswerCitations): number[] {
  const ids = citations.cited.flatMap(({ token }) => (token.kind === "chunk" && !token.isDocsChunk && token.chunkId > 0 ? [token.chunkId] : []));
  return [...new Set(ids)].sort((a, b) => a - b);
}

/** The Sources list in number order; `passages` holds the names the server gave (a passage missing from it is unnamed). */
export function citedSources(citations: AnswerCitations, passages: ReadonlyMap<number, PassageName>): CitedSource[] {
  return citations.cited.map(({ number, token }) => {
    switch (token.kind) {
      case "url":
        return { number, name: token.url, href: token.url };
      case "source":
        return { number, name: `${token.source === "mail" ? "Email" : "Connected app"}: ${token.label}` };
      case "run":
        return { number, name: "Web results" };
      case "chunk": {
        // An old docs chunk or an anonymous upload has no document to name: the words its chip says.
        if (token.isDocsChunk) return { number, name: "Documentation reference" };
        if (token.chunkId < 0) return { number, name: "Uploaded document" };
        const found = passages.get(token.chunkId);
        return { number, name: found ? (found.page ? `${found.title}, p. ${found.page}` : found.title) : UNNAMED_SOURCE };
      }
    }
  });
}

/** A marker with the spaces and tabs before it, so a marker with no number goes with its space ("see [citation:x]." → "see."). */
const MARKER_WITH_SPACE = new RegExp(`([ \\t]*)(?:${CITATION_REGEX.source})`, "g");

/**
 * "[1]" for the parser, as character references: read back as brackets in
 * the text. A backslash escape would be read as display maths ("\[1\]"), and
 * a bare "[1][2]" is a reference link's shape (the web's escapedNumber).
 */
const escapedNumber = (n: number) => `&#91;${n}&#93;`;

/** Each marker as its numbers (one per id of a comma list); code left as it is, since a marker there was typed as an example. */
export function numberMarkers(text: string, numbers: CitationNumbers, write: (n: number) => string = (n) => `[${n}]`): string {
  if (!mayHoldCitation(text)) return text;
  return text
    .split(FENCED_OR_INLINE_CODE)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part.replace(MARKER_WITH_SPACE, (_whole, space: string, captured: string) => {
            // The marker's value read as the chips read it (a comma list is several ids).
            const found = parseTextWithCitations(`[citation:${captured.trim()}]`, NO_URLS)
              .filter((s): s is CitationToken => typeof s !== "string")
              .map((token) => numbers.get(citationKey(token)))
              .filter((n): n is number => n !== undefined);
            return found.length === 0 ? "" : space + found.map(write).join("");
          }),
    )
    .join("");
}

/** The answer as plain text, its Sources list at the end. */
export function answerPlainText(citations: AnswerCitations, sources: readonly CitedSource[]): string {
  const tree = parseMarkdown(preprocessAnswer(numberMarkers(citations.text, citations.numbers, escapedNumber)).content);
  return (plainBlocks(tree.children, "").trim() + plainSources(sources)).trim();
}

/** Addresses a link keeps after its words: anything else could run on a tap (the web's SAFE_HREF). */
const SAFE_HREF = /^(?:https?:|mailto:|#)/i;

/** Blocks separated by a blank line (or by a line break inside a tight list item), each line under `indent`. */
function plainBlocks(blocks: readonly RootContent[], indent: string, separator = "\n\n"): string {
  return blocks
    .map((block) => plainBlock(block, indent))
    .filter((text) => text !== "")
    .join(separator);
}

function plainBlock(node: RootContent, indent: string): string {
  switch (node.type) {
    case "heading":
    case "paragraph":
      return indentLines(plainInline(node), indent);
    case "code":
      return indentLines(node.value, indent);
    case "math":
      return indentLines(texAsText(node.value), indent);
    case "thematicBreak":
      return `${indent}---`;
    case "blockquote":
      return plainBlocks(node.children, `${indent}> `);
    case "list": {
      const start = node.start ?? 1;
      return node.children
        .map((item, i) => {
          const check = item.checked === true ? "[x] " : item.checked === false ? "[ ] " : "";
          const marker = `${node.ordered ? `${start + i}.` : "-"} ${check}`;
          // The item's first line follows its marker; the rest line up under it.
          const body = plainBlocks(item.children, " ".repeat(marker.length), node.spread || item.spread ? "\n\n" : "\n");
          return `${indent}${marker}${body.trimStart()}`.replace(/\n(?=.)/g, `\n${indent}`);
        })
        .join(node.spread ? "\n\n" : "\n");
    }
    case "table":
      // " | " between cells reads as a table in a plain field.
      return node.children.map((row) => indent + row.children.map((cell) => plainInline(cell)).join(" | ")).join("\n");
    case "footnoteDefinition":
      return `${indent}[${node.label ?? node.identifier}] ${plainBlocks(node.children, "").trim()}`;
    case "html":
      // Raw HTML is not drawn in an answer either.
      return "";
    default:
      return "children" in node ? plainBlocks((node as Parent).children as RootContent[], indent) : "";
  }
}

function plainInline(node: Nodes): string {
  switch (node.type) {
    case "text":
    case "inlineCode":
      return node.value;
    case "inlineMath":
      return texAsText(node.value);
    case "break":
      return "\n";
    case "image":
      return node.alt ?? "";
    case "footnoteReference":
      return `[${node.label ?? node.identifier}]`;
    case "html":
      return "";
    case "link": {
      const words = node.children.map(plainInline).join("");
      // The address after the words, since plain text has nowhere else to keep it; not twice when the words are the address.
      return SAFE_HREF.test(node.url) && words !== node.url && !node.url.startsWith("#") ? `${words} (${node.url})` : words;
    }
    default:
      return "children" in node ? ((node as Parent).children as PhrasingContent[]).map(plainInline).join("") : "";
  }
}

function indentLines(text: string, indent: string): string {
  return indent === "" ? text : text.replace(/^/gm, indent);
}

function plainSources(sources: readonly CitedSource[]): string {
  if (sources.length === 0) return "";
  const lines = sources.map((s) => `[${s.number}] ${s.name}${s.href && s.href !== s.name ? ` (${s.href})` : ""}`);
  return `\n\n${SOURCES_HEADING}\n${lines.join("\n")}`;
}
