// One block of an answer, drawn natively (plan §3.5): headings (the header
// role), paragraphs, lists (bullets, numbers from their start, task boxes),
// quotes, rules, code, maths, Mermaid, tables, images, footnotes. A block
// type it doesn't know is drawn as its words.
//
// BlockView is memoized on the block object: lib/render/blocks.ts hands back
// the same object for a finished block at every paint, so while an answer
// streams only its last block is drawn again.
//
// Every block of words is `selectable` when the drawing says so (context.ts):
// a paragraph, a heading, a quote's paragraphs, a list item's, a footnote's.
// Every Text here and in Inline.tsx is a ReadingText (ui/ReadingText.tsx),
// so on the iPhone a block is one text view and its runs are runs of it.
// A link, a document's path and a citation chip inside keep their own
// handlers as they were (a tap opens; a hold, with no onLongPress of its own,
// is the selection's on the iPhone's text view and opens on release on
// Android), so only the words around them gained a gesture.
import type { BlockContent, DefinitionContent, ListItem, Paragraph, PhrasingContent, RootContent } from "mdast";
import { memo, type ReactNode } from "react";
import { View } from "react-native";

import { ReadingText } from "../ReadingText";
import type { Block } from "../../lib/render/blocks";
import { standaloneDocumentsPath } from "../../lib/render/docPaths";
import { languageOf } from "../../lib/render/highlight";
import { Icon } from "../Icon";
import { useTheme } from "../theme/ThemeProvider";
import { MAX_FONT_SCALE } from "../theme/tokens";
import { CodeBlock } from "./CodeBlock";
import { useMarkdown, type MarkdownShared } from "./context";
import { drawable, ImageBlock } from "./ImageBlock";
import { DocumentPathChip, plainText, renderInline } from "./Inline";
import { MathBlock } from "./MathView";
import { MermaidBlock } from "./MermaidBlock";
import { HEADING, useMarkdownStyles, type MarkdownStyles } from "./styles";
import { TableBlock } from "./TableBlock";

type Node = RootContent | BlockContent | DefinitionContent;

/** A paragraph's runs of words and the images between them (an image is drawn as a card of its own). */
function paragraphParts(p: Paragraph): ({ words: PhrasingContent[] } | { image: { url: string; alt: string } })[] {
  const parts: ({ words: PhrasingContent[] } | { image: { url: string; alt: string } })[] = [];
  let words: PhrasingContent[] = [];
  const flush = () => {
    if (words.some((w) => w.type !== "text" || w.value.trim())) parts.push({ words });
    words = [];
  };
  for (const child of p.children) {
    const image = child.type === "image" ? child : child.type === "link" && child.children.length === 1 && child.children[0].type === "image" ? child.children[0] : null;
    if (image && drawable(image.url)) {
      flush();
      parts.push({ image: { url: image.url, alt: image.alt ?? "" } });
    } else {
      words.push(child);
    }
  }
  flush();
  return parts;
}

function ParagraphView({ node, st, shared, quote }: { node: Paragraph; st: MarkdownStyles; shared: MarkdownShared; quote?: boolean }) {
  // A paragraph that is only a document's path is the web's chip (lib/render/docPaths.ts).
  const only = node.children.length === 1 && node.children[0].type === "text" ? standaloneDocumentsPath(node.children[0].value) : null;
  if (only) {
    return (
      <ReadingText style={[st.body, quote && st.quoteText]} selectable={shared.selectable} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        <DocumentPathChip path={only} st={st} shared={shared} />
      </ReadingText>
    );
  }
  const parts = paragraphParts(node);
  if (parts.length === 1 && "words" in parts[0]) {
    return <ReadingText style={[st.body, quote && st.quoteText]} selectable={shared.selectable} maxFontSizeMultiplier={MAX_FONT_SCALE}>{renderInline(parts[0].words, st, shared)}</ReadingText>;
  }
  return (
    <View style={st.blocks}>
      {parts.map((part, i) =>
        "image" in part ? (
          <ImageBlock key={i} url={part.image.url} alt={part.image.alt} />
        ) : (
          <ReadingText key={i} style={[st.body, quote && st.quoteText]} selectable={shared.selectable} maxFontSizeMultiplier={MAX_FONT_SCALE}>{renderInline(part.words, st, shared)}</ReadingText>
        ),
      )}
    </View>
  );
}

function Marker({ ordered, start, index, item, st }: { ordered: boolean; start: number; index: number; item: ListItem; st: MarkdownStyles }) {
  const { colors } = useTheme();
  if (item.checked === true || item.checked === false) {
    return (
      <View style={{ width: 24, height: 26, justifyContent: "center" }} accessible accessibilityRole="checkbox" aria-checked={item.checked}>
        <Icon name={item.checked ? "checked" : "unchecked"} size={16} color={colors.mutedFg} />
      </View>
    );
  }
  const text = ordered ? `${start + index}.` : "•";
  return <ReadingText style={st.marker} maxFontSizeMultiplier={MAX_FONT_SCALE}>{text}</ReadingText>;
}

/** Any block node; `live`: its block is still being written. */
function renderNode(node: Node, key: string, st: MarkdownStyles, shared: MarkdownShared, live: boolean, first: boolean, quote = false): ReactNode {
  switch (node.type) {
    case "paragraph":
      return <ParagraphView key={key} node={node} st={st} shared={shared} quote={quote} />;
    case "heading": {
      const look = HEADING[Math.min(6, Math.max(1, node.depth)) - 1];
      return (
        <ReadingText key={key} style={[st.heading, look, !first && st.headingSpace]} accessibilityRole="header" selectable={shared.selectable} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {renderInline(node.children, st, shared)}
        </ReadingText>
      );
    }
    case "thematicBreak":
      return <View key={key} style={st.rule} accessibilityElementsHidden importantForAccessibility="no" />;
    case "blockquote":
      return (
        <View key={key} style={st.quote}>
          {node.children.map((c, i) => renderNode(c, `${key}.${i}`, st, shared, live, i === 0, true))}
        </View>
      );
    case "list":
      return (
        <View key={key} style={st.list}>
          {node.children.map((item, i) => (
            <ItemView key={i} item={item} index={i} ordered={!!node.ordered} start={node.start ?? 1} live={live} quote={quote} />
          ))}
        </View>
      );
    case "code":
      if (languageOf(node.lang) === "mermaid") return <MermaidBlock key={key} source={node.value} live={live} />;
      return <CodeBlock key={key} code={node.value} language={node.lang ?? ""} live={live} />;
    case "math":
      return <MathBlock key={key} tex={node.value} live={live} />;
    case "table":
      return <TableBlock key={key} node={node} />;
    case "footnoteDefinition":
      return (
        <View key={key} style={st.footnote}>
          <ReadingText style={st.footnoteLabel}>{`${node.label ?? node.identifier}.`}</ReadingText>
          <View style={st.itemBody}>{node.children.map((c, i) => renderNode(c, `${key}.${i}`, st, shared, live, i === 0))}</View>
        </View>
      );
    case "definition":
      // A link definition draws nothing.
      return null;
    case "html":
      // Raw HTML is left out, as on the web, unless the drawing shows it (a note's preview: nothing written is hidden).
      return shared.showHtml ? <ReadingText key={key} style={[st.body, st.rawHtml]} selectable={shared.selectable}>{node.value}</ReadingText> : null;
    default: {
      const words = "children" in node ? plainText(node.children as PhrasingContent[]) : "value" in node ? String(node.value) : "";
      return words ? <ReadingText key={key} style={st.body} selectable={shared.selectable}>{words}</ReadingText> : null;
    }
  }
}

/** A list item, drawn again only when it changes: a long list being written keeps its finished items, the same objects (lib/render/blocks.ts). */
const ItemView = memo(function ItemView({ item, index, ordered, start, live, quote }: { item: ListItem; index: number; ordered: boolean; start: number; live: boolean; quote: boolean }) {
  const st = useMarkdownStyles();
  const shared = useMarkdown();
  return (
    <View style={st.item}>
      <Marker ordered={ordered} start={start} index={index} item={item} st={st} />
      <View style={st.itemBody}>{item.children.map((c, j) => renderNode(c, `i${index}.${j}`, st, shared, live, j === 0, quote))}</View>
    </View>
  );
});

export const BlockView = memo(function BlockView({ block }: { block: Block }) {
  const st = useMarkdownStyles();
  const shared = useMarkdown();
  return <>{renderNode(block.node, "b", st, shared, !block.final, block.index === 0)}</>;
});
