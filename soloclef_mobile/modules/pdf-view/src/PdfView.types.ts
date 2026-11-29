// What the PDF module takes and says (modules/pdf-view): the same on the
// iPhone (PDFKit), Android (PdfRenderer) and in the browser build's
// stand-in. Boxes are percentages of the page with a top-left origin.
import type { StyleProp, ViewStyle } from "react-native";

export type PercentRect = { left: number; top: number; width: number; height: number };

/** Passages to mark on one page (1-based). */
export type PageHighlight = { page: number; rects: PercentRect[] };

export type PdfViewProps = {
  /** The PDF on the phone: a file:// address (a blob: one in the browser build). */
  source: string;
  /** The page to show, 1-based; a new value moves the view there. */
  page?: number;
  /** Marked passages; the view scrolls to the first box of `page`. */
  highlights?: PageHighlight[];
  onLoad?: (event: { nativeEvent: { pageCount: number } }) => void;
  onPageChange?: (event: { nativeEvent: { page: number } }) => void;
  onError?: (event: { nativeEvent: { message: string } }) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
};

export type PdfViewModuleType = {
  /** A page's text (null: this phone can't read it, Android before 15, or no such page). */
  pageText(source: string, page: number): Promise<string | null>;
  /** The boxes of characters [start, end) of that text, one per line (null: can't be read here). */
  rangeBoxes(source: string, page: number, start: number, end: number): Promise<PercentRect[] | null>;
};
