// The toolbar's edits to Markdown text (plan decision 8: Markdown with a
// toolbar and Preview). Each takes the text and the selection and returns
// the new text and selection; nothing else is touched, so a note the website
// wrote keeps every character it had (the editor is lossless by
// construction: it edits the Markdown itself, never a model of it).
//
// Inline marks wrap the selection, or unwrap it when it is already wrapped;
// with nothing selected they leave the cursor between a pair. Line marks
// (heading, lists, checklist, quote) go on every line the selection touches,
// or come off when every one of those lines has them. The Return key
// continues a list (continueList).

export type Selection = { start: number; end: number };
export type Edit = { text: string; selection: Selection };

export type InlineMark = "bold" | "italic" | "strike" | "code";
export type LineMark = "bullet" | "numbered" | "checklist" | "quote";

/** Plate's own markers (the website writes bold as **, italic as _, strikethrough as ~~). */
export const INLINE_MARKERS: Record<InlineMark, string> = { bold: "**", italic: "_", strike: "~~", code: "`" };

const sorted = (s: Selection): Selection => (s.start <= s.end ? s : { start: s.end, end: s.start });

export function toggleInline(text: string, selection: Selection, mark: InlineMark): Edit {
  const marker = INLINE_MARKERS[mark];
  const { start, end } = sorted(selection);
  const n = marker.length;
  // Already wrapped just outside the selection: take the markers off.
  if (text.slice(start - n, start) === marker && text.slice(end, end + n) === marker && start >= n) {
    return { text: text.slice(0, start - n) + text.slice(start, end) + text.slice(end + n), selection: { start: start - n, end: end - n } };
  }
  const inner = text.slice(start, end);
  // The selection itself includes the markers: take them off.
  if (inner.length >= 2 * n && inner.startsWith(marker) && inner.endsWith(marker)) {
    const bare = inner.slice(n, inner.length - n);
    return { text: text.slice(0, start) + bare + text.slice(end), selection: { start, end: start + bare.length } };
  }
  // Markers hug words only: spaces at the edges of the selection stay outside.
  const lead = inner.length - inner.trimStart().length;
  const trail = inner.length - inner.trimEnd().length;
  const word = inner.trim();
  if (!word) {
    return { text: text.slice(0, start) + marker + marker + text.slice(end), selection: { start: start + n, end: start + n } };
  }
  const from = start + lead;
  const to = end - trail;
  return {
    text: text.slice(0, from) + marker + word + marker + text.slice(to),
    selection: { start: from + n, end: from + n + word.length },
  };
}

/** The [start, end) of the lines the selection touches. */
export function lineRange(text: string, selection: Selection): { from: number; to: number } {
  const { start, end } = sorted(selection);
  const from = text.lastIndexOf("\n", start - 1) + 1;
  // A selection ending at the very start of a line does not take that line.
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const nl = text.indexOf("\n", last);
  return { from, to: nl === -1 ? text.length : nl };
}

const LIST_PREFIX = /^(\s*)(?:[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s?)/;
const PREFIX: Record<LineMark, RegExp> = {
  bullet: /^(\s*)[-*+]\s+(?!\[[ xX]\]\s)/,
  numbered: /^(\s*)\d+[.)]\s+/,
  checklist: /^(\s*)[-*+]\s+\[[ xX]\]\s+/,
  quote: /^(\s*)>\s?/,
};

function rewriteLines(text: string, selection: Selection, rewrite: (lines: string[]) => string[]): Edit {
  const { from, to } = lineRange(text, selection);
  const lines = text.slice(from, to).split("\n");
  const next = rewrite(lines).join("\n");
  const s = sorted(selection);
  const delta = next.length - (to - from);
  // The cursor stays at the end of what changed; a selection keeps the whole block selected.
  const selectionAfter = s.start === s.end ? { start: to + delta, end: to + delta } : { start: from, end: to + delta };
  return { text: text.slice(0, from) + next + text.slice(to), selection: selectionAfter };
}

export function toggleLine(text: string, selection: Selection, mark: LineMark): Edit {
  return rewriteLines(text, selection, (lines) => {
    const content = lines.filter((l) => l.trim() !== "");
    const all = content.length > 0 && content.every((l) => PREFIX[mark].test(l));
    let n = 0;
    return lines.map((line) => {
      if (all) return line.replace(PREFIX[mark], "$1");
      if (line.trim() === "" && content.length > 0 && lines.length > 1) return line;
      const indent = /^\s*/.exec(line)?.[0] ?? "";
      const bare = line.replace(LIST_PREFIX, "$1").slice(indent.length);
      n += 1;
      const marker = { bullet: "- ", numbered: `${n}. `, checklist: "- [ ] ", quote: "> " }[mark];
      return indent + marker + bare;
    });
  });
}

/** None → # → ## → ### → none, on the selection's lines. */
export function cycleHeading(text: string, selection: Selection): Edit {
  return rewriteLines(text, selection, (lines) =>
    lines.map((line) => {
      const m = /^(#{1,6})\s+/.exec(line);
      const level = m ? m[1].length : 0;
      const bare = m ? line.slice(m[0].length) : line.replace(LIST_PREFIX, "$1").trimStart();
      const next = level >= 3 ? 0 : level + 1;
      return next ? `${"#".repeat(next)} ${bare}` : bare;
    }),
  );
}

/** The selected lines in a fenced code block; with nothing selected, an empty block with the cursor in it. */
export function codeBlock(text: string, selection: Selection): Edit {
  const s = sorted(selection);
  if (s.start === s.end) {
    const before = text.slice(0, s.start);
    const lead = before === "" || before.endsWith("\n") ? "" : "\n";
    const insert = `${lead}\`\`\`\n\n\`\`\`\n`;
    const cursor = s.start + lead.length + 4;
    return { text: before + insert + text.slice(s.end), selection: { start: cursor, end: cursor } };
  }
  const { from, to } = lineRange(text, s);
  const body = text.slice(from, to);
  const wrapped = `\`\`\`\n${body}\n\`\`\``;
  return { text: text.slice(0, from) + wrapped + text.slice(to), selection: { start: from + 4, end: from + 4 + body.length } };
}

/** [selection](https://) with the address selected to type over; with nothing selected, [text](https://) with "text" selected. */
export function link(text: string, selection: Selection): Edit {
  const s = sorted(selection);
  const label = text.slice(s.start, s.end) || "text";
  const inserted = `[${label}](https://)`;
  const next = text.slice(0, s.start) + inserted + text.slice(s.end);
  if (s.start === s.end) return { text: next, selection: { start: s.start + 1, end: s.start + 1 + label.length } };
  const urlStart = s.start + label.length + 3;
  return { text: next, selection: { start: urlStart, end: urlStart + "https://".length } };
}

const CONTINUES = /^(\s*)([-*+]\s+\[[ xX]\]\s+|[-*+]\s+|(\d+)([.)])\s+|>\s?)(.*)$/;

/**
 * Return pressed at the end of a list item, a checklist item or a quote line:
 * the next line gets the same mark (the next number, an unchecked box); on an
 * empty item the mark comes off instead, ending the list. Anything else
 * (text pasted, a Return in the middle of a line) is left as typed: null.
 */
export function continueList(before: string, after: string, cursorBefore: number): Edit | null {
  if (after.length !== before.length + 1 || after[cursorBefore] !== "\n") return null;
  if (after.slice(0, cursorBefore) !== before.slice(0, cursorBefore) || after.slice(cursorBefore + 1) !== before.slice(cursorBefore)) return null;
  const lineStart = before.lastIndexOf("\n", cursorBefore - 1) + 1;
  const lineEnd = before.indexOf("\n", cursorBefore);
  // Only at the end of the line.
  if ((lineEnd === -1 ? before.length : lineEnd) !== cursorBefore) return null;
  const line = before.slice(lineStart, cursorBefore);
  // Not inside a fenced code block.
  const fences = (before.slice(0, lineStart).match(/^\s*(```|~~~)/gm) ?? []).length;
  if (fences % 2 === 1) return null;
  const m = CONTINUES.exec(line);
  if (!m) return null;
  const [, indent, marker, number, delimiter, rest] = m;
  if (rest.trim() === "") {
    // An empty item: end the list (the line loses its mark, no new line).
    const text = before.slice(0, lineStart) + indent + before.slice(cursorBefore);
    const cursor = lineStart + indent.length;
    return { text, selection: { start: cursor, end: cursor } };
  }
  let next: string;
  if (number) next = `${Number(number) + 1}${delimiter} `;
  else if (/\[[ xX]\]/.test(marker)) next = `${marker.replace(/\[[ xX]\]/, "[ ]")}`;
  else next = marker;
  const insert = `\n${indent}${next}`;
  const text = before.slice(0, cursorBefore) + insert + before.slice(cursorBefore);
  const cursor = cursorBefore + insert.length;
  return { text, selection: { start: cursor, end: cursor } };
}
