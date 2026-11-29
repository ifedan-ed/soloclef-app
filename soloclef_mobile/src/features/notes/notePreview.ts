// A note row's opening words, on the Notes tab and in a notebook's Studio:
// the note as plain words, never its Markdown (the iPhone simulator showed
// "**Setting the goal.**" and "# Moonwalk timeline" under the titles,
// 2026-11-12), and never its title said twice.
//
// - Plain words: maths as text and the Markdown's marks dropped
//   (lib/render/plainText.ts), each line's spaces folded, and the lines kept
//   apart with " · " so a heading and the sentence under it do not run
//   together: the website's previewLine (the website's features/notes/lib/
//   note-text.ts, tests/web/note-preview.test.ts).
// - Not the title again: a note's title is most often its first line (a
//   heading, or the first line of a kept answer, cut at 80 characters with
//   "…": lib/chat/noteFromAnswer.ts). When the words open with the title, it
//   is taken off: a whole first line that is the title goes; a title cut
//   short leaves the rest of its line, from the next whole word, after "…".
//   A title the person wrote that the text does not open with changes nothing.
import { plainText } from "../../lib/render/plainText";

/** The ellipsis a title cut short ends with (lib/chat/noteFromAnswer.ts). */
const CUT = "…";

const fold = (line: string) => line.replace(/\s+/g, " ").trim();

/** The opening line without the title in front of it; null when nothing of that line is left. */
function afterTitle(first: string, title: string): string | null {
  const head = first.toLowerCase();
  const name = title.toLowerCase();
  if (head === name) return null;
  const short = name.endsWith(CUT);
  const opening = short ? fold(name.slice(0, -CUT.length)) : name;
  if (!opening || !head.startsWith(opening)) return first;
  let rest = first.slice(opening.length);
  // A title cut inside a word: the rest of that word went into the title's "…".
  if (short && /^\S/.test(rest)) rest = rest.replace(/^\S+/, "");
  rest = rest.trim();
  if (!rest) return null;
  return short ? `${CUT}${rest}` : rest;
}

/**
 * The words a note's row shows under its title: `preview` (the list's
 * opening words, Markdown) as plain words on one line, its lines joined with
 * " · ", without `title` in front. "" when nothing is left to show.
 */
export function previewLine(preview: string, title = ""): string {
  const lines = plainText(preview).split("\n").map(fold).filter(Boolean);
  const name = fold(title);
  if (name && lines.length) {
    const first = afterTitle(lines[0], name);
    if (first === null) lines.shift();
    else lines[0] = first;
  }
  return lines.join(" · ");
}
