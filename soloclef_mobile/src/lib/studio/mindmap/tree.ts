// A mind map's Markdown (the artifact's markdown_representation, which the
// web parses with markmap-lib) as a plain tree: headings nest by level,
// list items nest under the heading above them by indentation, the one top
// heading is the centre (the rules in full above draftTree). Labels are plain
// text (links and emphasis dropped, an image its alt text), as the web's
// transformer makes them. tests/web/mindmap.test.ts parses the same
// maps with markmap-lib itself and expects the same tree.
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import type { Content, Parent } from "mdast";

export interface MindMapNode {
  id: string;
  label: string;
  depth: number;
  children: MindMapNode[];
}

/** A map's Markdown over 50 000 characters is not drawn (the web's MAX_SOURCE_LENGTH). docs/limits.md, "Studio". */
export const MAX_SOURCE_LENGTH = 50_000;
/** At most 1000 topics, 32 levels deep (the web's). docs/limits.md, "Studio". */
export const MAX_NODES = 1_000;
export const MAX_DEPTH = 32;

type Draft = { label: string; children: Draft[] };

function plain(node: Content | Parent): string {
  // The web's markmap runs with HTML off, so a tag in a label is text.
  if ("value" in node && typeof node.value === "string") return node.value;
  if (node.type === "image") return (node as { alt?: string | null }).alt ?? "";
  if ("children" in node) return (node.children as Content[]).map(plain).join("");
  return "";
}

/** The inline text of one line of Markdown, as markmap renders it (no links, no emphasis, an image's alt). */
export function inlineLabel(text: string): string {
  const root = fromMarkdown(text, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
  return root.children
    .map(plain)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/;
const LIST_ITEM = /^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(.*)$/;
const FENCE = /^(\s*)(`{3,}|~{3,})/;

const indentOf = (spaces: string) => spaces.replace(/\t/g, "    ").length;

/**
 * Lines into a draft tree, by markmap's rules (as the web's viewer runs it):
 * headings nest by level; list items under the heading above them, by
 * indentation; an ordered item keeps its number ("2. IV if needed"); a
 * paragraph is part of the list item it continues (indented, or straight
 * after it) and dropped anywhere else; a fenced block is a topic of its own
 * under a heading, and part of the item it is indented under.
 */
function draftTree(markdown: string): Draft {
  const body = markdown.replace(/\r\n?/g, "\n").replace(/^---\n[\s\S]*?\n---\n/, "");
  const root: Draft = { label: "", children: [] };
  // A stack of open nodes with their depth: headings at level × 100, list items at the heading's depth + 1 + indent, blocks at + 1.
  const stack: { depth: number; node: Draft }[] = [{ depth: -1, node: root }];
  let headingDepth = 0;
  let fence: { token: string; indent: number; lines: string[] } | null = null;
  // The list item the next lines may continue: its indent, and whether a blank line came since.
  let item: { node: Draft; indent: number; blank: boolean } | null = null;

  const attach = (depth: number, label: string, isHeading: boolean): Draft | null => {
    if (!label) return null;
    while (stack.length > 1 && (stack[stack.length - 1].depth >= depth || (isHeading && stack[stack.length - 1].depth % 100 !== 0))) stack.pop();
    const parent = stack[stack.length - 1].node;
    const node: Draft = { label, children: [] };
    parent.children.push(node);
    stack.push({ depth, node });
    return node;
  };
  const continues = (indent: number) => !!item && (indent > item.indent || !item.blank);
  const extend = (text: string, separator: string) => {
    if (!item || !text) return;
    item.node.label = `${item.node.label}${separator}${text}`.replace(/\s+/g, " ").trim();
  };

  for (const line of body.split("\n")) {
    const marker = FENCE.exec(line);
    if (fence) {
      if (marker && marker[2][0] === fence.token[0] && marker[2].length >= fence.token.length) {
        const code = fence.lines.join("\n").replace(/\s+/g, " ").trim();
        // In an item, its code follows its text with no space (the HTML's text, as the web reads it).
        if (fence.indent > 0 && continues(fence.indent)) extend(code, "");
        else attach(headingDepth + 1, code, false);
        fence = null;
      } else fence.lines.push(line);
      continue;
    }
    if (marker) {
      fence = { token: marker[2], indent: indentOf(marker[1]), lines: [] };
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      headingDepth = heading[1].length * 100;
      attach(headingDepth, inlineLabel(heading[2]), true);
      item = null;
      continue;
    }
    const listItem = LIST_ITEM.exec(line);
    if (listItem) {
      const indent = indentOf(listItem[1]);
      const text = inlineLabel(listItem[3]);
      const node = attach(headingDepth + 1 + indent, listItem[2] !== undefined && text ? `${Number(listItem[2])}. ${text}` : text, false);
      item = node ? { node, indent, blank: false } : null;
      continue;
    }
    if (!line.trim()) {
      if (item) item.blank = true;
      continue;
    }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) continue;
    // A paragraph line: part of the item it continues, else not a topic.
    if (continues(indentOf(/^\s*/.exec(line)![0]))) extend(inlineLabel(line), " ");
  }
  return root;
}

function finish(draft: Draft, depth: number, id: string, count: { n: number }): MindMapNode {
  if (depth > MAX_DEPTH || ++count.n > MAX_NODES) throw new Error("Invalid mind-map hierarchy");
  return { id, label: draft.label, depth, children: draft.children.map((child, index) => finish(child, depth + 1, `${id}.${index}`, count)) };
}

/**
 * The tree, or null when the Markdown holds no map (empty, too long, no
 * labelled topics). As markmap does, one top heading becomes the centre; with
 * several (or none), the centre is `fallbackTitle` (the output's title; the
 * web shows such a map as unviewable).
 */
export function parseMindMap(markdown: string, fallbackTitle = ""): MindMapNode | null {
  try {
    if (!markdown.trim() || markdown.length > MAX_SOURCE_LENGTH) return null;
    const draft = draftTree(markdown);
    const centre = draft.children.length === 1 ? draft.children[0] : { label: fallbackTitle.replace(/\s+/g, " ").trim(), children: draft.children };
    if (!centre.label || centre.children.length === 0) return null;
    return finish(centre, 0, "root", { n: 0 });
  } catch {
    return null;
  }
}

export function walk(node: MindMapNode, visit: (node: MindMapNode) => void): void {
  visit(node);
  for (const child of node.children) walk(child, visit);
}

/** What opens first: the centre and its first level, as NotebookLM does. */
export function initiallyExpanded(tree: MindMapNode): Set<string> {
  return new Set([tree.id]);
}

/** Every node that has children. */
export function allExpandable(tree: MindMapNode): Set<string> {
  const ids = new Set<string>();
  walk(tree, (node) => {
    if (node.children.length > 0) ids.add(node.id);
  });
  return ids;
}

/** Whether "Expand all" still has anything to open. */
export function hasCollapsed(tree: MindMapNode, expanded: ReadonlySet<string>): boolean {
  let collapsed = false;
  walk(tree, (node) => {
    if (node.children.length > 0 && !expanded.has(node.id)) collapsed = true;
  });
  return collapsed;
}

export function toggled(expanded: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(expanded);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function findNode(tree: MindMapNode, id: string): MindMapNode | null {
  if (tree.id === id) return tree;
  for (const child of tree.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

export function countNodes(node: MindMapNode): number {
  return 1 + node.children.reduce((sum, child) => sum + countNodes(child), 0);
}
