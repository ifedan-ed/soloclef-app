// The browser build's stand-in for the native PDF view: the pages as frames
// (sized as A4), "Page N" in each, the marked boxes drawn over them, opened
// at `page` and scrolled to the first box, saying onLoad, onPageChange and
// onError as the native views do. The browser tests drive the app through
// it; what a person sees on a phone is PDFKit or PdfRenderer.
import { useEffect, useRef, useState } from "react";
import { ScrollView, Text, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

import type { PdfViewProps } from "./PdfView.types";
import { standinDocument, STANDIN_LINE_CHARS } from "./standin";

const ASPECT = 297 / 210;
const GAP = 8;
// The stand-in sets a page's text as PdfViewModule.web.ts lays it out (6% margins, lines 2.4% of the page high).
const MARGIN = 0.06;
const LINE = 0.024;

export function PdfView({ source, page, highlights, onLoad, onPageChange, onError, style, testID, accessibilityLabel }: PdfViewProps) {
  const scroll = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const [count, setCount] = useState(0);
  const reported = useRef(0);
  const doc = standinDocument(source);

  useEffect(() => {
    if (!doc) {
      onError?.({ nativeEvent: { message: "This PDF couldn't be opened." } });
      return;
    }
    setCount(doc.pageCount);
    onLoad?.({ nativeEvent: { pageCount: doc.pageCount } });
    // Opened once per file, as the native views open it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  const pageHeight = width * ASPECT;
  useEffect(() => {
    if (!width || !count || !page || page < 1 || page > count) return;
    const first = highlights?.find((h) => h.page === page)?.rects[0];
    const y = (page - 1) * (pageHeight + GAP) + (first ? (first.top / 100) * pageHeight - (first.height / 100) * pageHeight * 1.5 : 0);
    scroll.current?.scrollTo({ y: Math.max(0, y), animated: false });
  }, [width, count, page, highlights, pageHeight]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!pageHeight) return;
    const middle = e.nativeEvent.contentOffset.y + e.nativeEvent.layoutMeasurement.height / 2;
    const at = Math.min(count, Math.max(1, Math.floor(middle / (pageHeight + GAP)) + 1));
    if (at !== reported.current) {
      reported.current = at;
      onPageChange?.({ nativeEvent: { page: at } });
    }
  };

  return (
    <ScrollView ref={scroll} style={style} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} onScroll={onScroll} scrollEventThrottle={64} testID={testID} accessibilityLabel={accessibilityLabel}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width, height: pageHeight, marginBottom: GAP, backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#d4d4d4" }} accessibilityLabel={`Page ${i + 1} of ${count}`} testID={`pdf-page-${i + 1}`}>
          <Text style={{ position: "absolute", top: 8, right: 10, color: "#737373", fontSize: 12 }}>{`Page ${i + 1}`}</Text>
          {(lines(doc?.text?.[i + 1]) ?? []).map((line, j) => (
            <Text key={`l${j}`} numberOfLines={1} style={{ position: "absolute", left: width * MARGIN, top: pageHeight * (MARGIN + j * LINE), width: width * (1 - 2 * MARGIN), height: pageHeight * LINE, fontFamily: "monospace", fontSize: (width * (1 - 2 * MARGIN)) / STANDIN_LINE_CHARS / 0.6, lineHeight: pageHeight * LINE, color: "#262626" }}>
              {line}
            </Text>
          ))}
          {(highlights ?? [])
            .filter((h) => h.page === i + 1)
            .flatMap((h) => h.rects)
            .map((r, j) => (
              <View key={j} testID="pdf-highlight" style={{ position: "absolute", left: `${r.left}%`, top: `${r.top}%`, width: `${r.width}%`, height: `${r.height}%`, backgroundColor: "rgba(250, 204, 21, 0.45)" }} />
            ))}
        </View>
      ))}
    </ScrollView>
  );
}

function lines(text: string | undefined): string[] | null {
  if (!text) return null;
  const out: string[] = [];
  for (let i = 0; i < text.length; i += STANDIN_LINE_CHARS) out.push(text.slice(i, i + STANDIN_LINE_CHARS));
  return out;
}
