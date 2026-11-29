// An answer's text before it is parsed: the web's preprocessMarkdown
// (the website's components/assistant-ui/markdown-text.tsx), step for step;
// tests/render-web.test.ts runs the web's own function against this one.
//
// 1. `[citation:URL]` → `[citation:urlciteN]` (lib/render/citations.ts).
// 2. `[words](sandbox:/…)` → the words: a path inside the container a
//    deliverable was built in, gone when its job ended (the card above the
//    message is the real download).
// 3. Every form of maths → `$$…$$`, so single dollars stay money ("$3 and
//    $4"): `\[…\]`, `\(…\)`, `\begin{equation}`, `{displaymath}`, `{math}`,
//    and math wrapped in backticks.
// 4. A heading run on from the text before it starts on its own line.
//
// Step 4 is the web's (lib/markdown/answer-markdown.ts): "##"…"######" after
// anything but a "#" or a line break, and a single "#" only after sentence
// punctuation, so "C# is" and "item # 3" stay text. It also leaves code
// alone, which the web's does not: a "## " inside a code block is never
// split here.
import { FENCED_OR_INLINE_CODE, preprocessCitationMarkdown, type CitationUrlMap } from "./citations";

export type Preprocessed = { content: string; urlMap: CitationUrlMap };

/** `firstUrlCite`: the first `urlciteN` number to give (Preprocessor, below, goes on from an earlier part). */
export function preprocessAnswer(raw: string, firstUrlCite = 0): Preprocessed {
  const { content: rewritten, urlMap } = preprocessCitationMarkdown(raw, firstUrlCite);
  let content = rewritten;
  content = content.replace(/\[([^\]]*)\]\(\s*sandbox:[^)]*\)/gi, (_, label) => label);
  content = content.replace(/\\\[([\s\S]*?)\\\]/g, (_, inner) => `$$${inner}$$`);
  content = content.replace(/\\\(([\s\S]*?)\\\)/g, (_, inner) => `$$${inner}$$`);
  content = content.replace(/\\begin\{equation\}([\s\S]*?)\\end\{equation\}/g, (_, inner) => `$$${inner}$$`);
  content = content.replace(/\\begin\{displaymath\}([\s\S]*?)\\end\{displaymath\}/g, (_, inner) => `$$${inner}$$`);
  content = content.replace(/\\begin\{math\}([\s\S]*?)\\end\{math\}/g, (_, inner) => `$$${inner}$$`);
  content = content.replace(/`(\${1,2})((?:(?!\1).)+)\1`/g, "$1$2$1");
  content = headingsOnTheirOwnLine(content);
  return { content, urlMap };
}

const runOn = (text: string) => text.replace(/([^\n#])(#{2,6}[ \t])/g, "$1\n\n$2").replace(/([.!?:;)\]])(#[ \t])/g, "$1\n\n$2");

/** Step 4: a heading run on from the text before it (`text ## Heading`) starts on its own line; code is left as it is (a fence still being written too). */
export function headingsOnTheirOwnLine(content: string): string {
  return content
    .split(FENCED_OR_INLINE_CODE)
    .map((part, index) => {
      if (index % 2 === 1) return part;
      // A closed fence was split out above: a ``` left here opens one not closed yet.
      const open = part.indexOf("```");
      return open < 0 ? runOn(part) : runOn(part.slice(0, open)) + part.slice(open);
    })
    .join("");
}

/** A streaming answer's text is kept preprocessed up to a safe point once this much more has arrived since: 2000 characters. docs/limits.md, "Chat". */
export const PREPROCESS_STEP_CHARS = 2000;

const MATH_PAIRS: [string, string][] = [["\\[", "\\]"], ["\\(", "\\)"], ["\\begin{equation}", "\\end{equation}"], ["\\begin{displaymath}", "\\end{displaymath}"], ["\\begin{math}", "\\end{math}"]];

/**
 * Whether `part` (text that starts at a safe point) can be preprocessed on its
 * own and its end be a safe point: it ends after a blank line, and nothing in
 * it is left open that a later character could close (a code fence, maths in
 * `\(…\)` and the like, a `[citation:` URL), so no step's pattern can reach
 * across its end.
 */
export function closesCleanly(part: string): boolean {
  if (!part.endsWith("\n\n")) return false;
  for (const [open, close] of MATH_PAIRS) {
    const o = part.lastIndexOf(open);
    if (o >= 0 && part.lastIndexOf(close) < o) return false;
  }
  const c = part.lastIndexOf("citation:");
  if (c >= 0 && part.indexOf("]", c) < 0 && part.indexOf("】", c) < 0) return false;
  return !part.split(FENCED_OR_INLINE_CODE).some((p, i) => i % 2 === 0 && p.includes("```"));
}

/**
 * Preprocesses a streaming answer at each paint without going over all of it
 * again: the text up to its last safe point (closesCleanly) is kept
 * preprocessed, and only what follows is preprocessed, numbering its
 * `urlciteN` on from the kept part. The safe point moves on once
 * PREPROCESS_STEP_CHARS more have arrived. Any change before it (the saved
 * answer replaced the stream) starts again from the top; so does a `sandbox:`
 * link, whose pattern can reach across lines.
 * tests/render-preprocess.test.ts holds it to preprocessAnswer at every paint.
 */
export class Preprocessor {
  private keptRaw = "";
  private keptContent = "";
  private keptUrls: CitationUrlMap = new Map();

  run(raw: string): Preprocessed {
    if (raw.includes("sandbox:") || !raw.startsWith(this.keptRaw)) {
      this.keptRaw = "";
      this.keptContent = "";
      this.keptUrls = new Map();
    }
    const tailRaw = raw.slice(this.keptRaw.length);
    const tail = preprocessAnswer(tailRaw, this.keptUrls.size);
    const urlMap: CitationUrlMap = new Map(this.keptUrls);
    tail.urlMap.forEach((url, key) => urlMap.set(key, url));
    const result = { content: this.keptContent + tail.content, urlMap };
    if (tailRaw.length >= PREPROCESS_STEP_CHARS && !raw.includes("sandbox:")) this.advance(tailRaw);
    return result;
  }

  /** Moves the safe point to the last blank line in `tailRaw` (the text after the kept part) that closes cleanly. */
  private advance(tailRaw: string): void {
    let cut = tailRaw.lastIndexOf("\n\n");
    for (let tries = 0; cut > 0 && tries < 4; tries += 1, cut = tailRaw.lastIndexOf("\n\n", cut - 1)) {
      const part = tailRaw.slice(0, cut + 2);
      if (!closesCleanly(part)) continue;
      const done = preprocessAnswer(part, this.keptUrls.size);
      this.keptRaw += part;
      this.keptContent += done.content;
      done.urlMap.forEach((url, key) => this.keptUrls.set(key, url));
      return;
    }
  }
}
