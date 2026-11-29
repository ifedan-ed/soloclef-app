// How an answer looks: the web's chat Markdown (the website's components/
// assistant-ui/markdown-text.tsx, the aui-md classes) at phone sizes. Body
// 16/26 (the web's leading-7), blocks 12 apart, lists indented 24 with 8
// between items, a quote with a 2 pt rule and italics, inline code on a 10%
// tint of the primary colour, links underlined in the text colour, code
// blocks and tables on the web's --accent. Headings are smaller than the
// web's desktop sizes (36/30/24 px) so a phone line holds them.
import { Platform } from "react-native";

import { makeStyles } from "../theme/ThemeProvider";
import { radius, space } from "../theme/tokens";

/** A colour of the palette at some opacity (the web's `bg-primary/10`). */
export function tint(hex: string, alpha: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
}

export const MONO = Platform.select({ ios: "Menlo", android: "monospace", default: "ui-monospace, Menlo, Consolas, monospace" });

/** The answer's text size: maths and diagrams are drawn to it. */
export const BODY_SIZE = 16;

export const HEADING = [
  { fontSize: 24, lineHeight: 30, fontWeight: "700" },
  { fontSize: 20, lineHeight: 27, fontWeight: "600" },
  { fontSize: 18, lineHeight: 25, fontWeight: "600" },
  { fontSize: 17, lineHeight: 24, fontWeight: "600" },
  { fontSize: 16, lineHeight: 24, fontWeight: "600" },
  { fontSize: 16, lineHeight: 24, fontWeight: "600" },
] as const;

export const useMarkdownStyles = makeStyles((c) => ({
  root: { gap: space[3] },
  blocks: { gap: space[3] },
  body: { color: c.fg, fontSize: BODY_SIZE, lineHeight: 26 },
  heading: { color: c.fg },
  headingSpace: { marginTop: space[2] },
  strong: { fontWeight: "600" },
  em: { fontStyle: "italic" },
  del: { textDecorationLine: "line-through" },
  // Plate's inline HTML marks (<u>, <mark>, <sub>, <sup>) and raw HTML shown as written.
  underline: { textDecorationLine: "underline" },
  highlight: { backgroundColor: c.highlight, color: "#0a0a0a" },
  smallText: { fontSize: 12 },
  rawHtml: { fontFamily: MONO, fontSize: 14, color: c.mutedFg },
  link: { color: c.fg, fontWeight: "500", textDecorationLine: "underline" },
  deadLink: { color: c.mutedFg, fontWeight: "500" },
  inlineCode: {
    fontFamily: MONO,
    fontSize: 14,
    // The web's text-primary/80 on bg-primary/10.
    color: tint(c.primary, 0.8),
    backgroundColor: tint(c.primary, 0.1),
    borderRadius: 4,
  },
  // A document's path (the web's MentionChip): the file's name on a quiet fill.
  pathChip: { color: c.fg, backgroundColor: c.muted, fontSize: 14, fontWeight: "500", borderRadius: 6 },
  quote: { borderLeftWidth: 2, borderLeftColor: c.border, paddingLeft: space[4], gap: space[3] },
  quoteText: { fontStyle: "italic" },
  rule: { height: 1, backgroundColor: c.border, marginVertical: space[1] },
  list: { gap: space[2] },
  item: { flexDirection: "row" },
  marker: { width: 24, color: c.fg, fontSize: BODY_SIZE, lineHeight: 26 },
  itemBody: { flex: 1, minWidth: 0, gap: space[2] },
  footnote: { flexDirection: "row", gap: space[1] },
  footnoteLabel: { color: c.mutedFg, fontSize: 13, lineHeight: 26 },
  footnoteRef: { color: c.mutedFg, fontSize: 12 },
  // A citation: the web's pill (h-5, min-w-5, px-1.5, rounded-md, 11 px, medium).
  chip: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 6, backgroundColor: c.muted, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, marginLeft: 2, transform: [{ translateY: 3 }] },
  chipPressed: { backgroundColor: c.border },
  chipText: { color: c.mutedFg, fontSize: 11.5, lineHeight: 14, fontWeight: "600" },
  // The chip as a run of a selectable block's text on the iPhone: the web's run without its line height,
  // which would set the whole line's (ui/ReadingText.tsx).
  chipRun: { color: c.mutedFg, backgroundColor: c.muted, fontSize: 11.5, fontWeight: "600" },
  chipWeb: { color: c.mutedFg, backgroundColor: c.muted, fontSize: 11.5, fontWeight: "600", borderRadius: 6, paddingHorizontal: 5, marginLeft: 2, lineHeight: 20 },
  // Code blocks.
  code: { borderRadius: radius.sm, overflow: "hidden" },
  codeHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: space[4], minHeight: 40 },
  codeLang: { color: c.mutedFg, fontSize: 12, lineHeight: 16, fontWeight: "600", textTransform: "lowercase" },
  codeBody: { paddingHorizontal: space[4], paddingBottom: space[3] },
  codeText: { fontFamily: MONO, fontSize: 13.5, lineHeight: 20 },
  codeNote: { color: c.mutedFg, fontSize: 12, lineHeight: 16, paddingHorizontal: space[4], paddingBottom: space[2] },
  // Tables.
  table: { borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, overflow: "hidden" },
  row: { flexDirection: "row", borderTopWidth: 1, borderTopColor: c.border },
  headRow: { flexDirection: "row", backgroundColor: c.muted },
  cell: { paddingHorizontal: space[3], paddingVertical: space[2] },
  cellText: { color: c.fg, fontSize: 14, lineHeight: 20 },
  headText: { color: c.fg, fontSize: 14, lineHeight: 20, fontWeight: "600" },
  hint: { color: c.mutedFg, fontSize: 12, lineHeight: 16, marginTop: space[1] },
  // Maths and diagrams.
  mathBlock: { alignItems: "center", paddingVertical: space[1] },
  diagram: { borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, overflow: "hidden", backgroundColor: c.card },
  diagramHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: space[3], minHeight: 40, borderBottomWidth: 1, borderBottomColor: c.border },
  diagramBody: { padding: space[3], alignItems: "center" },
  diagramNote: { color: c.mutedFg, fontSize: 13, lineHeight: 18 },
  // Images.
  image: { borderWidth: 1, borderColor: c.border, borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.muted },
  imageCaption: { flexDirection: "row", alignItems: "center", gap: space[3], paddingLeft: space[4], paddingRight: space[1], paddingVertical: space[1], backgroundColor: c.card },
  imageAlt: { color: c.fg, fontSize: 14, lineHeight: 19, fontWeight: "600" },
  imageDomain: { color: c.mutedFg, fontSize: 12, lineHeight: 16 },
}));

export type MarkdownStyles = ReturnType<typeof useMarkdownStyles>;
