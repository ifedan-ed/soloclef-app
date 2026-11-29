// A labelled text field in a form: the label above (with "(optional)", and a
// count or another small thing at its right), the field, then a hint or an
// error line under it. The field is named for a screen reader by its label,
// and says when its value is wrong (aria-invalid). A multiline field grows
// with its text up to `maxLines` when given, then scrolls. `style` is the
// field's own, `wrapStyle` the block's.
// (One component for what the account, automations and settings screens each
// need.)
import { forwardRef, type ReactNode } from "react";
import { Platform, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";

import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { MAX_FONT_SCALE, radius, space, type } from "./theme/tokens";

/** A line of text in a multiline field, for maxLines: 22 pt (the body's line height). */
const LINE = 22;

export const Field = forwardRef<TextInput, TextInputProps & {
  label: string;
  /** A line under the field; a string is also read as the field's hint. */
  hint?: ReactNode;
  error?: string | null;
  /** Says "(optional)" after the label. */
  optional?: boolean;
  /** Monospace, for JSON, cron and addresses. */
  mono?: boolean;
  /** The label is for screen readers only (the field sits where its meaning is plain). */
  hideLabel?: boolean;
  /** A line at the right of the label (a character count). */
  counter?: string;
  /** Something at the right of the label (a counter drawn by the screen). */
  right?: ReactNode;
  /** A multiline field grows to this many lines, then scrolls. */
  maxLines?: number;
  wrapStyle?: StyleProp<ViewStyle>;
  testID: string;
}>(function Field({ label, hint, error, optional, mono, hideLabel, counter, right, maxLines, wrapStyle, style, testID, ...input }, ref) {
  const st = useStyles();
  const { colors, scheme } = useTheme();
  const lines = maxLines ? Math.max(3, maxLines) : null;
  return (
    <View style={[st.wrap, wrapStyle]}>
      {hideLabel ? null : (
        <View style={st.labelRow}>
          <Text variant="label" testID={`${testID}-label`} nativeID={`${testID}-label`} style={st.label}>
            {label}
            {optional ? (
              <Text variant="label" tone="muted">
                {" "}
                (optional)
              </Text>
            ) : null}
          </Text>
          {counter ? (
            <Text variant="caption" tone="muted" testID={`${testID}-counter`}>
              {counter}
            </Text>
          ) : null}
          {right}
        </View>
      )}
      <TextInput
        ref={ref}
        testID={testID}
        accessibilityLabel={label}
        accessibilityHint={typeof hint === "string" ? hint : undefined}
        aria-invalid={!!error}
        placeholderTextColor={colors.mutedFg}
        keyboardAppearance={scheme}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        {...input}
        style={[
          st.input,
          { color: colors.fg, borderColor: error ? colors.destructive : colors.input, backgroundColor: colors.bg },
          input.multiline && st.multiline,
          input.multiline && lines !== null && { minHeight: LINE * 3 + space[3] * 2, maxHeight: LINE * lines + space[3] * 2, paddingVertical: space[3] },
          input.editable === false && { backgroundColor: colors.muted },
          mono && st.mono,
          Platform.OS === "web" && st.noOutline,
          style,
        ]}
      />
      {error ? (
        <Text variant="caption" tone="danger" accessibilityRole="alert" testID={`${testID}-error`}>
          {error}
        </Text>
      ) : hint ? (
        typeof hint === "string" ? (
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        ) : (
          hint
        )
      ) : null}
    </View>
  );
});

const useStyles = makeStyles(() => ({
  wrap: { gap: space[1] },
  labelRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space[2] },
  label: { flexShrink: 1 },
  input: { ...type.body, minHeight: 48, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space[3], paddingVertical: space[2] },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  mono: { fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }), fontSize: 14, lineHeight: 20 },
  // The browser build draws a focus ring round the field; the border is the field's frame.
  noOutline: { outlineWidth: 0, outlineStyle: "solid" },
}));
