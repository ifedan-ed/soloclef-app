// Words a reader may select part of: the phone's own long press, the
// selection handles, and the system menu (Copy, Look Up, Translate, Share).
//
// Why this exists (the owner, 2026-11-27: "I can't select text in phone like by
// normal highlight and select"): on the iPhone, React Native's Text is drawn
// like a UILabel. `selectable` there only offers Copy of the whole block on a
// long press, with no handles, so part of an answer could never be chosen.
// Here a selectable block on the iPhone is a UITextView instead
// (@bsky.app/react-native-uitextview, the Bluesky app's own text view for the
// same problem), which keeps React Native's layout, nested styled runs, taps
// on nested runs (links, document paths) and views placed in the line
// (drawn formulas), and adds real selection. A view in the line can't be
// tapped there (the library's UITextView lies over it and takes every
// touch: EAS workflow run 01a21b85, 2026-11-27), so a citation chip in such
// a block is a run of its words instead (ui/markdown/CitationChip.tsx,
// useInReadingBlock).
//
// Android and the browser build keep React Native's Text: a selectable
// TextView on Android already has handles and partial selection, and the
// browser selects text natively.
//
// The rules for a caller:
// - The block is `<ReadingText selectable>`; every run nested in it
//   (bold, a link, a code span) is a `<ReadingText>` too. A react-native
//   Text nested inside would become a box in the line, which can't be
//   selected and doesn't wrap with the words.
// - A view placed in the line (a drawn formula) draws any words of its own
//   with react-native's Text: inside it, ReadingText would still believe it
//   is a run of the block around it (the library's own context). It can't be
//   tapped: anything tappable in the line is a run (a link, a chip).
// - The block is the unit of selection: a selection can't run from one
//   paragraph into the next (each is its own text view). The Select text
//   sheet (features/chat/SelectTextSheet.tsx) has a whole message as one text.
//
// Dynamic Type: the app honours the phone's text size up to MAX_FONT_SCALE
// (ui/theme/tokens.ts). The UITextView doesn't read `maxFontSizeMultiplier`,
// so above that size the block turns the system's scaling off and is given
// its sizes already multiplied by the cap: what React Native's Text does
// itself with maxFontSizeMultiplier (docs/limits.md, "Text size").
import { UITextView } from "@bsky.app/react-native-uitextview";
import { createContext, useContext } from "react";
import { Platform, StyleSheet, Text as RNText, useWindowDimensions, type StyleProp, type TextProps, type TextStyle } from "react-native";

import { MAX_FONT_SCALE } from "./theme/tokens";

/** React Native's default text size, which a block without its own size is drawn at. */
const RN_DEFAULT_FONT_SIZE = 14;

/**
 * Inside a selectable block on the iPhone: the factor its sizes are drawn
 * multiplied by (the text-size cap reached), or null while the system scales
 * them itself. Outside one: undefined.
 */
const BlockScale = createContext<number | null | undefined>(undefined);

/** Whether this is drawn inside a selectable block's text view on the iPhone, where a view in the line can't be tapped. */
export function useInReadingBlock(): boolean {
  return useContext(BlockScale) !== undefined;
}

/** A style with its font size and line height multiplied by `k` (a block's own size falls back to React Native's default). */
export function scaledStyle(style: StyleProp<TextStyle>, k: number, block: boolean): TextStyle {
  const flat: TextStyle = StyleSheet.flatten(style) ?? {};
  const fontSize = flat.fontSize ?? (block ? RN_DEFAULT_FONT_SIZE : undefined);
  return {
    ...flat,
    ...(fontSize !== undefined ? { fontSize: fontSize * k } : null),
    ...(flat.lineHeight !== undefined ? { lineHeight: flat.lineHeight * k } : null),
  };
}

/** Where a ReadingText draws on the iPhone: a selectable block, a run inside one, or plain React Native Text. */
export function readingRole(os: string, insideBlock: boolean, selectable: boolean | undefined): "block" | "run" | "plain" {
  if (os !== "ios") return "plain";
  if (insideBlock) return "run";
  return selectable === true ? "block" : "plain";
}

export function ReadingText({ style, maxFontSizeMultiplier, allowFontScaling, ...props }: TextProps) {
  const outer = useContext(BlockScale);
  const { fontScale } = useWindowDimensions();
  const role = readingRole(Platform.OS, outer !== undefined, props.selectable);

  if (role === "plain") {
    return <RNText style={style} maxFontSizeMultiplier={maxFontSizeMultiplier} allowFontScaling={allowFontScaling} {...props} />;
  }

  if (role === "run") {
    // A run inherits the block's sizes; only a size of its own needs the cap's factor.
    return <UITextView style={outer ? scaledStyle(style, outer, false) : style} {...props} />;
  }

  // The block. Its cap: the caller's, else the app's.
  const cap = maxFontSizeMultiplier ?? MAX_FONT_SCALE;
  const capped = allowFontScaling !== false && cap >= 1 && fontScale > cap ? cap : null;
  return (
    <BlockScale.Provider value={capped}>
      <UITextView
        uiTextView
        style={capped ? scaledStyle(style, capped, true) : style}
        allowFontScaling={capped ? false : allowFontScaling}
        {...props}
      />
    </BlockScale.Provider>
  );
}
