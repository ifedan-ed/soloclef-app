// Words a reader may select part of: the phone's own long press, the
// selection handles, and the system menu (Copy, Look Up, Translate, Share).
//
// Why this exists (the owner, 2026-11-27: "I can't select text in phone like by
// normal highlight and select"): on the iPhone, React Native's Text is drawn
// like a UILabel; `selectable` there only offers Copy of the whole block on a
// long press, with no handles. So on the phones a selectable block is the
// app's own native text view (modules/rich-text: a UITextView on the iPhone,
// a selectable TextView on Android), which the other apps share:
// - part of a paragraph can be chosen, across its formulas too: a formula is
//   a picture in the line (MathJax's own outlines), and Copy gives it as text;
// - links, document paths and citations are the system's own links, tapped
//   in the text and found and opened by VoiceOver and TalkBack;
// - every run has an explicit font size (the Bluesky text view this replaced
//   drew a run with none at size 0).
// The browser build keeps React Native's Text, which the browser selects.
//
// The rules for a caller:
// - The block is `<ReadingText selectable>`; every run nested in it (bold, a
//   link, a code span) is a `<ReadingText>` (or a Text) with a style and, to
//   be tappable, an onPress. On the phones the block reads them as its runs
//   (runsOf); they are never drawn as views of their own.
// - A picture in the line is a `<ReadingPicture>` (a formula:
//   ui/markdown/MathView.tsx, inlineMathElement). Anything else in a block
//   is a mistake and throws.
// - The block is the unit of selection: a selection can't run from one
//   paragraph into the next (each is its own text view). The Select text
//   sheet (features/chat/SelectTextSheet.tsx) has a whole message as one text.
// - A heading (accessibilityRole "header") is a heading to VoiceOver and
//   TalkBack: the text view's own trait. No other accessibility prop of a
//   block or a run reaches the phone's text view: its links are the system's.
// - Its width is its parent's, as a paragraph in a column; in a box that
//   shrinks to its words (a bubble, a code block scrolling sideways) it is
//   `fit` (modules/rich-text, fitContent).
// - A block cut to a number of lines (numberOfLines) stays React Native's
//   Text: the text view always shows all of its text.
//
// Dynamic Type: the app honours the phone's text size up to MAX_FONT_SCALE
// (ui/theme/tokens.ts). Above it the block turns the system's scaling off and
// is given its sizes already multiplied by the cap, pictures included: what
// React Native's Text does itself with maxFontSizeMultiplier (docs/limits.md,
// "Text size").
import { Children, isValidElement, useCallback, useEffect, useMemo, useReducer, useRef, type ReactElement, type ReactNode } from "react";
import { Platform, StyleSheet, Text as RNText, useWindowDimensions, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from "react-native";

import { isPicture, RichTextView, type ParagraphStyle, type PictureRun, type RichRun, type TextRun } from "../../modules/rich-text";
import { MAX_FONT_SCALE } from "./theme/tokens";

/** React Native's default text size, which a block without its own size is drawn at. */
const RN_DEFAULT_FONT_SIZE = 14;

/** Whether this build draws selectable blocks with the native text view: the phones, not the browser. */
export const NATIVE_TEXT = Platform.OS === "ios" || Platform.OS === "android";

/** Where a ReadingText draws: the native text view (a selectable block on a phone) or React Native's Text. Pure. */
export function readingRole(os: string, selectable: boolean | undefined, numberOfLines?: number): "block" | "plain" {
  return (os === "ios" || os === "android") && selectable === true && !numberOfLines ? "block" : "plain";
}

/** The factor a block's sizes are drawn multiplied by when the phone's text size passes the cap; null while the system scales them. */
export function capFactor(fontScale: number, cap: number, allowFontScaling: boolean | undefined): number | null {
  return allowFontScaling !== false && cap >= 1 && fontScale > cap ? cap : null;
}

/** A block's style, flattened, as the paragraph's text style (a font size always set) and the box's style (margins, padding, flex). Pure. */
export function blockStyle(style: StyleProp<TextStyle>, k = 1): { text: ParagraphStyle; box: ViewStyle | undefined } {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const text: Record<string, unknown> = {};
  const box: Record<string, unknown> = {};
  let boxed = false;
  for (const [key, v] of Object.entries(flat)) {
    if (v === undefined) continue;
    if (TEXT_KEYS.has(key)) text[key] = v;
    else {
      box[key] = v;
      boxed = true;
    }
  }
  const fontSize = ((text.fontSize as number | undefined) || RN_DEFAULT_FONT_SIZE) * k;
  const lineHeight = text.lineHeight !== undefined ? (text.lineHeight as number) * k : undefined;
  return { text: { ...text, fontSize, ...(lineHeight !== undefined ? { lineHeight } : null) } as ParagraphStyle, box: boxed ? (box as ViewStyle) : undefined };
}

/** The keys that style the words; any other key lays out or paints the block's box. */
const TEXT_KEYS: ReadonlySet<string> = new Set<keyof TextStyle>([
  "color", "fontFamily", "fontSize", "fontStyle", "fontWeight", "fontVariant", "letterSpacing", "lineHeight",
  "textAlign", "textAlignVertical", "textDecorationLine", "textDecorationStyle", "textDecorationColor",
  "textShadowColor", "textShadowOffset", "textShadowRadius", "textTransform", "writingDirection", "includeFontPadding", "verticalAlign", "userSelect",
]);

/** A run's style from a React Native text style: the keys the text view draws. The family is the system's, or monospaced for code. */
export function runStyle(style: StyleProp<TextStyle>): Omit<TextRun, "text"> {
  const s = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const deco = s.textDecorationLine ?? "";
  const out: Omit<TextRun, "text"> = {};
  if (s.fontSize !== undefined) out.fontSize = s.fontSize;
  if (s.fontWeight !== undefined) out.fontWeight = s.fontWeight;
  if (s.fontStyle !== undefined) out.fontStyle = s.fontStyle;
  if (s.fontFamily && /mono|menlo|courier/i.test(s.fontFamily)) out.monospace = true;
  if (s.color !== undefined) out.color = s.color;
  if (s.backgroundColor !== undefined) out.backgroundColor = s.backgroundColor;
  if (deco.includes("underline")) out.underline = true;
  if (deco.includes("line-through")) out.strike = true;
  if (s.letterSpacing !== undefined) out.letterSpacing = s.letterSpacing;
  return out;
}

/** What a picture in the line is given: its run, or null while it is not ready (or can't be drawn). */
type PictureProps = {
  /** The picture now, read each time the block is drawn: null shows `fallback`. */
  resolve: () => PictureRun | null;
  /** Words shown while there is no picture (a formula's TeX), in their own style. */
  fallback: string;
  fallbackStyle?: StyleProp<TextStyle>;
  /** Calls back once when the picture may be ready (a formula converted between frames); returns a cancel. */
  wait?: (ready: () => void) => () => void;
};

/** A picture in the line of a selectable block (a formula). Only a block reads it; anywhere else it draws its fallback words. */
export function ReadingPicture({ fallback, fallbackStyle }: PictureProps) {
  return <RNText style={fallbackStyle}>{fallback}</RNText>;
}

/** What a block's children come to: its runs, the press handlers its links call (a link's id is its index), and the waits of pictures not yet ready. */
export type BlockRuns = { runs: RichRun[]; presses: (() => void)[]; waits: ((ready: () => void) => () => void)[] };

/**
 * A block's children as its runs: strings as words in the style around them,
 * each nested ReadingText or Text adding its own style (and its onPress
 * making its words a link), each ReadingPicture its picture or, until it is
 * ready, its fallback words (its wait kept). Anything else in a block throws.
 *
 * `version` is the block's count of pictures arrived. It changes nothing
 * here, but the React Compiler keeps a call's result while its arguments are
 * the same, and a picture's arrival is read from its cache: with the count an
 * argument, the call runs again when one arrives (AGENTS.md, "The React
 * Compiler is on").
 */
export function runsOf(children: ReactNode, version = 0): BlockRuns {
  const out: BlockRuns = { runs: [], presses: [], waits: [] };
  void version;
  collect(children, out, {}, undefined);
  return out;
}

function collect(children: ReactNode, out: BlockRuns, around: Omit<TextRun, "text">, link: string | undefined) {
  Children.forEach(children, (child) => {
    if (child === null || child === undefined || typeof child === "boolean") return;
    if (typeof child === "string" || typeof child === "number") {
      const text = String(child);
      if (text) out.runs.push({ ...around, text, ...(link ? { link } : null) });
      return;
    }
    if (isValidElement(child) && child.type === ReadingPicture) {
      const p = (child as ReactElement<PictureProps>).props;
      const run = p.resolve();
      if (run) out.runs.push({ ...run, ...(link ? { link } : null) });
      else {
        if (p.wait) out.waits.push(p.wait);
        out.runs.push({ ...around, ...runStyle(p.fallbackStyle), text: p.fallback, ...(link ? { link } : null) });
      }
      return;
    }
    if (isValidElement(child) && (child.type === ReadingText || child.type === RNText)) {
      const props = (child as ReactElement<TextProps>).props;
      let id = link;
      if (props.onPress) {
        id = String(out.presses.length);
        const press = props.onPress;
        out.presses.push(() => press(undefined as never));
      }
      collect(props.children, out, { ...around, ...runStyle(props.style) }, id);
      return;
    }
    throw new Error("ReadingText: a selectable block holds only words, nested ReadingText or Text runs and ReadingPicture");
  });
}

/** Every size in the runs multiplied by k (the text-size cap reached), pictures included. */
function scaleRuns(runs: RichRun[], k: number): RichRun[] {
  if (k === 1) return runs;
  return runs.map((r) => (isPicture(r)
    ? { ...r, picture: { ...r.picture, width: r.picture.width * k, height: r.picture.height * k, descent: r.picture.descent * k } }
    : { ...r, ...(r.fontSize !== undefined ? { fontSize: r.fontSize * k } : null), ...(r.letterSpacing !== undefined ? { letterSpacing: r.letterSpacing * k } : null) }));
}

export function ReadingText(props: TextProps & { fit?: boolean }) {
  const { fit, ...rest } = props;
  if (readingRole(Platform.OS, rest.selectable, rest.numberOfLines) === "plain") return <RNText {...rest} />;
  return <ReadingBlock {...rest} fit={fit} />;
}

/** A selectable block on a phone: its children read as runs, drawn by the native text view. */
function ReadingBlock({ children, style, testID, fit, maxFontSizeMultiplier, allowFontScaling, accessibilityRole }: TextProps & { fit?: boolean }) {
  const { fontScale } = useWindowDimensions();
  const k = capFactor(fontScale, maxFontSizeMultiplier ?? MAX_FONT_SCALE, allowFontScaling);
  // The count of pictures arrived: drawn again when one may be ready.
  const [version, arrived] = useReducer((n: number) => n + 1, 0);
  // The press handlers and waits change on every draw; the runs only when the
  // words, their styles or a picture do, so the native view is given a new
  // paragraph only then. Handlers are read at the moment of a press.
  const presses = useRef<(() => void)[]>([]);
  const read = runsOf(children, version);
  const built = scaleRuns(read.runs, k ?? 1);
  useEffect(() => {
    presses.current = read.presses;
  });
  const key = JSON.stringify(built);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by content
  const runs = useMemo(() => built, [key]);
  const styleKey = JSON.stringify(StyleSheet.flatten(style) ?? null) + (k ?? 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by content
  const { text, box } = useMemo(() => blockStyle(style, k ?? 1), [styleKey]);
  const waits = read.waits;
  useEffect(() => {
    if (!waits.length) return;
    const stops = waits.map((w) => w(arrived));
    return () => stops.forEach((s) => s());
    // The waits are for the pictures this draw lacks; a new draw brings new ones.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const onLink = useCallback((id: string) => presses.current[Number(id)]?.(), []);
  return (
    <RichTextView runs={runs} textStyle={text} style={box} selectable header={accessibilityRole === "header"} onLinkPress={read.presses.length ? onLink : undefined}
      allowFontScaling={k ? false : allowFontScaling !== false} fitContent={fit} testID={testID} />
  );
}
