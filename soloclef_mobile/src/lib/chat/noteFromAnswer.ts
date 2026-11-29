// Save to note (plan §2.3): an answer kept as a note of the notebook, named
// as the web names it (the website's features/notebooks/lib/
// note-from-answer.ts, copied: the citation markers taken out, the first
// line of words as the title, its maths as text and its Markdown marks
// dropped (lib/render/plainText.ts), cut at MAX_NOTE_TITLE_CHARS).
// tests/web/chat.test.ts runs the web's file against this one.
import { CITATION_REGEX } from "../render/citations";
import { plainText } from "../render/plainText";

/** A note's title from an answer is cut at this many characters: 80 (the web's MAX_TITLE_CHARS). docs/limits.md, "Chat". */
export const MAX_NOTE_TITLE_CHARS = 80;

export function noteFromAnswer(markdown: string): { title: string; content: string } {
  const content = markdown
    .replace(new RegExp(CITATION_REGEX.source, "g"), "")
    .replace(/[ \t]+([.,;:!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  const firstLine =
    plainText(content)
      .split("\n")
      .map((line) => line.replace(/[ \t]+/g, " ").trim())
      .find((line) => line.length > 0) ?? "";
  const title = firstLine.length > MAX_NOTE_TITLE_CHARS ? `${firstLine.slice(0, MAX_NOTE_TITLE_CHARS - 1).trimEnd()}…` : firstLine;
  return { title, content };
}
