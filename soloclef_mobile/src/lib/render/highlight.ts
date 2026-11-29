// Code in an answer, coloured as the web colours it (plan §3.5): the web's
// code blocks are Prism (react-syntax-highlighter, refractor 3); here
// refractor 5 (Prism 1.30) with its 36 common languages plus JSX, TSX,
// Docker, TOML and PowerShell, giving the same token classes. The colours
// are the web's Material themes (ui/markdown/codeTheme.ts).
//
// - Code longer than HIGHLIGHT_MAX_CHARS is shown uncoloured.
// - Code still being written (its block open) is coloured only while it is
//   under LIVE_HIGHLIGHT_MAX_CHARS, and again once its block is finished:
//   colouring is read again at each paint.
// - An unknown language is shown uncoloured, as on the web.
import type { Element, Root, RootContent } from "hast";
import { refractor } from "refractor";
import docker from "refractor/docker";
import jsx from "refractor/jsx";
import powershell from "refractor/powershell";
import toml from "refractor/toml";
import tsx from "refractor/tsx";

refractor.register(jsx);
refractor.register(tsx);
refractor.register(docker);
refractor.register(toml);
refractor.register(powershell);

/** Longer code is not coloured: 20 000 characters. docs/limits.md, "Chat". */
export const HIGHLIGHT_MAX_CHARS = 20_000;

/** Code still being written is coloured up to this length: 3000 characters. docs/limits.md, "Chat". */
export const LIVE_HIGHLIGHT_MAX_CHARS = 3_000;

/** A run of code text and the Prism token types around it, innermost last. */
export type CodeRun = { text: string; types: string[] };
export type CodeLine = CodeRun[];

const ALIASES: Record<string, string> = { sh: "bash", shell: "bash", zsh: "bash", console: "bash", "c++": "cpp", "objective-c": "objectivec", golang: "go", dockerfile: "docker", ps1: "powershell", text: "", plaintext: "", txt: "" };

export function languageOf(info: string | null | undefined): string {
  const raw = (info ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  return ALIASES[raw] ?? raw;
}

export function canHighlight(language: string): boolean {
  return !!language && refractor.registered(language);
}

function plain(code: string): CodeLine[] {
  return code.split("\n").map((text) => (text ? [{ text, types: [] }] : []));
}

/** The code as lines of coloured runs (uncoloured where it can't be). */
export function highlightCode(code: string, language: string, live = false): CodeLine[] {
  const limit = live ? LIVE_HIGHLIGHT_MAX_CHARS : HIGHLIGHT_MAX_CHARS;
  if (!canHighlight(language) || code.length > limit) return plain(code);
  let tree: Root;
  try {
    tree = refractor.highlight(code, language);
  } catch {
    return plain(code);
  }
  const lines: CodeLine[] = [[]];
  const walk = (nodes: RootContent[], types: string[]) => {
    for (const node of nodes) {
      if (node.type === "text") {
        const parts = node.value.split("\n");
        parts.forEach((part, i) => {
          if (i > 0) lines.push([]);
          if (part) lines[lines.length - 1].push({ text: part, types });
        });
      } else if (node.type === "element") {
        const classes = ((node as Element).properties?.className as string[] | undefined) ?? [];
        const own = classes.filter((c) => c !== "token");
        walk(node.children as RootContent[], own.length ? [...types, ...own] : types);
      }
    }
  };
  walk(tree.children, []);
  return lines;
}
