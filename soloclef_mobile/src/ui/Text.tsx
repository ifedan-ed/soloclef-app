// Text in the app's type scale. Dynamic Type is honoured up to 200%
// (MAX_FONT_SCALE); a header role makes a heading a heading to VoiceOver and
// TalkBack. Selectable text is a ReadingText (ui/ReadingText.tsx), so on the
// phones part of it can be chosen with the handles, not only Copy of all.
import { Text as RNText, type TextProps } from "react-native";

import { ReadingText } from "./ReadingText";

import { useTheme } from "./theme/ThemeProvider";
import { MAX_FONT_SCALE, type, type TypeVariant } from "./theme/tokens";

type Tone = "default" | "muted" | "danger" | "brand" | "success" | "warning" | "inverse";

export function Text({ variant = "body", tone = "default", style, ...props }: TextProps & { variant?: TypeVariant; tone?: Tone }) {
  const { colors } = useTheme();
  const color = {
    default: colors.fg,
    muted: colors.mutedFg,
    danger: colors.dangerText,
    brand: colors.brandText,
    success: colors.successText,
    warning: colors.warningText,
    inverse: colors.primaryFg,
  }[tone];
  const merged = [type[variant], { color }, style];
  // Selectable: the native text view, sized to its words (`fit`), as this
  // Text sizes itself wherever it stands: a question's bubble that shrinks
  // to its words, a row, a sheet. Without it the view takes only its
  // parent's width, and a bubble around it drew empty (EAS run 01a24337,
  // 2026-12-04).
  if (props.selectable) return <ReadingText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} fit style={merged} />;
  return <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} style={merged} />;
}
