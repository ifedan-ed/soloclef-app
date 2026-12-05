// The text inside a block: bold, italics, struck, inline code, links, line
// breaks, inline maths, footnote marks and citation chips, as nested Text.
// In a selectable block on a phone (inNativeBlock: the native text view,
// ui/ReadingText.tsx) every piece is a run of the one text: a chip is a run
// of its number with its own tap, a drawn formula a picture in the line
// (ReadingPicture). Elsewhere (the browser build, a block that is not
// selectable) a chip and a drawn formula are views inside the line. A link to the
// container a deliverable was built in (`sandbox:`) is its words, as on the
// web.
//
// Inline HTML: the pairs the website's editor (Plate) writes for what
// Markdown has no mark for (<u>, <sub>, <sup>, <mark>, <kbd>, <s>, <br>) are
// applied as styles, so a note reads as it was written; any other tag is
// left out, as react-markdown leaves it out on the web, unless the drawing
// asks for it to show (a note's preview: nothing written is hidden).
//
// Plain functions, not components: a long paragraph is one Text with its
// runs, without a component per run.
import type { PhrasingContent } from "mdast";
import type { ReactNode } from "react";
import type { TextStyle } from "react-native";

import { NATIVE_TEXT, ReadingText } from "../ReadingText";

import { mayHoldCitation, parseTextWithCitations } from "../../lib/render/citations";
import { inlineDocumentPath, virtualPathDisplay } from "../../lib/render/docPaths";
import { CitationChip, citationRun } from "./CitationChip";
import type { MarkdownShared } from "./context";
import { inlineMathRun, MathInline } from "./MathView";
import type { MarkdownStyles } from "./styles";

/** Links that open: the web and mail. Anything else stays words. */
export const isOpenable = (url: string) => /^(https?:\/\/|mailto:)/i.test(url);

type Marks = { u?: boolean; sub?: boolean; sup?: boolean; mark?: boolean; kbd?: boolean; s?: boolean };
const OPEN_TAG = /^<(u|ins|sub|sup|mark|kbd|s|del|strike)>$/i;
const CLOSE_TAG = /^<\/(u|ins|sub|sup|mark|kbd|s|del|strike)>$/i;
const BREAK_TAG = /^<br\s*\/?>$/i;
const PLATE_TAG = /^<\/?(u|ins|sub|sup|mark|kbd|s|del|strike|br)\s*\/?>$/i;

/** Whether an inline HTML node is one of Plate's own tags (styling, not words). */
export function isPlateTag(html: string): boolean {
  return PLATE_TAG.test(html.trim());
}

const markOf = (tag: string): keyof Marks => {
  const t = tag.toLowerCase();
  return t === "ins" ? "u" : t === "del" || t === "strike" ? "s" : (t as keyof Marks);
};

function marksStyle(marks: Marks, st: MarkdownStyles): TextStyle[] {
  const out: TextStyle[] = [];
  if (marks.u) out.push(st.underline);
  if (marks.s) out.push(st.del);
  if (marks.mark) out.push(st.highlight);
  if (marks.kbd) out.push(st.inlineCode);
  if (marks.sub || marks.sup) out.push(st.smallText);
  return out;
}

/** The words of inline content, for a label or an image's alt. */
export function plainText(nodes: PhrasingContent[]): string {
  return nodes
    .map((n) => {
      if (n.type === "text" || n.type === "inlineCode" || n.type === "inlineMath") return n.value;
      if (n.type === "break") return "\n";
      if (n.type === "image") return n.alt ?? "";
      if (n.type === "html") return isPlateTag(n.value) ? "" : n.value;
      if ("children" in n) return plainText(n.children as PhrasingContent[]);
      return "";
    })
    .join("");
}

/** Whether inline content is drawn into the native text view: every block of words is a ReadingText selectable as the drawing says, which on a phone is that view. */
export const inNativeBlock = (shared: MarkdownShared) => NATIVE_TEXT && shared.selectable;

export function renderInline(nodes: PhrasingContent[], st: MarkdownStyles, shared: MarkdownShared, prefix = ""): ReactNode[] {
  const out: ReactNode[] = [];
  const native = inNativeBlock(shared);
  const marks: Marks = {};
  // A run of words under Plate's marks is wrapped in one styled Text.
  const push = (key: string, ...pieces: ReactNode[]) => {
    const style = marksStyle(marks, st);
    if (!style.length) {
      out.push(...pieces);
      return;
    }
    out.push(
      <ReadingText key={`${key}m`} style={style}>
        {pieces}
      </ReadingText>,
    );
  };
  nodes.forEach((node, i) => {
    const key = `${prefix}${i}`;
    switch (node.type) {
      case "text": {
        if (!mayHoldCitation(node.value)) {
          push(key, node.value);
          break;
        }
        push(key, ...parseTextWithCitations(node.value, shared.urls).map((part, j) => (typeof part === "string" ? part : native ? citationRun(part, st, shared, `${key}c${j}`) : <CitationChip key={`${key}c${j}`} token={part} />)));
        break;
      }
      case "strong":
        push(key, <ReadingText key={key} style={st.strong}>{renderInline(node.children, st, shared, `${key}.`)}</ReadingText>);
        break;
      case "emphasis":
        push(key, <ReadingText key={key} style={st.em}>{renderInline(node.children, st, shared, `${key}.`)}</ReadingText>);
        break;
      case "delete":
        push(key, <ReadingText key={key} style={st.del}>{renderInline(node.children, st, shared, `${key}.`)}</ReadingText>);
        break;
      case "inlineCode": {
        // A document's path is the web's chip, opening the document (lib/render/docPaths.ts).
        const path = inlineDocumentPath(node.value);
        push(key, path ? documentPathRun(path, st, shared, key) : <ReadingText key={key} style={st.inlineCode}>{node.value}</ReadingText>);
        break;
      }
      case "break":
        push(key, "\n");
        break;
      case "inlineMath":
        push(key, native ? inlineMathRun(node.value, st, key) : <MathInline key={key} tex={node.value} />);
        break;
      case "link": {
        const url = node.url;
        if (!url || /^sandbox:/i.test(url) || !isOpenable(url)) {
          push(key, <ReadingText key={key} style={st.deadLink}>{renderInline(node.children, st, shared, `${key}.`)}</ReadingText>);
          break;
        }
        const open = shared.onLink;
        push(
          key,
          <ReadingText key={key} style={st.link} accessibilityRole="link" onPress={open ? () => open(url) : undefined} testID="md-link">
            {renderInline(node.children, st, shared, `${key}.`)}
          </ReadingText>,
        );
        break;
      }
      case "linkReference":
        push(key, ...renderInline(node.children, st, shared, `${key}.`));
        break;
      case "image":
      case "imageReference":
        // Inside the words of a link or a bold run: its alt text (a paragraph's own images are drawn as cards).
        if (node.alt) push(key, node.alt);
        break;
      case "footnoteReference":
        push(key, <ReadingText key={key} style={st.footnoteRef}>{`[${node.label ?? node.identifier}]`}</ReadingText>);
        break;
      case "html": {
        const v = node.value.trim();
        const open = OPEN_TAG.exec(v);
        const close = CLOSE_TAG.exec(v);
        if (open) marks[markOf(open[1])] = true;
        else if (close) marks[markOf(close[1])] = false;
        else if (BREAK_TAG.test(v)) push(key, "\n");
        else if (shared.showHtml) push(key, <ReadingText key={key} style={st.rawHtml}>{node.value}</ReadingText>);
        break;
      }
      default:
        // Anything unknown: left out.
        break;
    }
  });
  return out;
}

/**
 * A document's path in an answer: its file's name, a link that opens the
 * document (the caller resolves it). A run of the line made by a plain call,
 * not a component, so a selectable block on a phone reads it as one of its
 * runs (ui/ReadingText.tsx, runsOf).
 */
export function documentPathRun(path: string, st: MarkdownStyles, shared: MarkdownShared, key?: string) {
  const { displayName } = virtualPathDisplay(path);
  const open = shared.onDocumentPath;
  return (
    <ReadingText key={key} style={st.pathChip} accessibilityRole={open ? "link" : "text"} accessibilityLabel={`Open ${displayName}`} onPress={open ? () => open(path) : undefined} testID="md-document-path">
      {` ▤ ${displayName} `}
    </ReadingText>
  );
}
