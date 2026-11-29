// Markdown to a syntax tree (mdast), with the web's own reader: remark-gfm
// and remark-math are micromark-extension-gfm and -math with their mdast
// halves, and the app installs the very versions the web's pnpm-lock.yaml
// has (package.json "overrides"; tests/render-web.test.ts compares them).
// Single dollars are not maths, as on the web (`singleDollarTextMath:
// false`): lib/render/preprocess.ts has already turned every form of maths
// into `$$…$$`.
import type { Root } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { mathFromMarkdown } from "mdast-util-math";
import { gfm } from "micromark-extension-gfm";
import { math } from "micromark-extension-math";

const extensions = [gfm(), math({ singleDollarTextMath: false })];
const mdastExtensions = [gfmFromMarkdown(), mathFromMarkdown()];

export function parseMarkdown(text: string): Root {
  return fromMarkdown(text, { extensions, mdastExtensions });
}
