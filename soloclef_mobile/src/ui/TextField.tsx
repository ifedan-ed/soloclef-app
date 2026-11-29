// A labelled text field (a notebook's name, custom chat instructions, a
// search box): the label above it is read with it; the cap, when there is
// one, keeps the server's limit on the phone.
import { forwardRef } from "react";
import { Platform, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";

import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { MAX_FONT_SCALE, radius, space, type } from "./theme/tokens";

export const TextField = forwardRef<TextInput, Omit<TextInputProps, "style"> & { label: string; hideLabel?: boolean; testID: string; style?: StyleProp<ViewStyle>; inputStyle?: TextInputProps["style"] }>(function TextField(
  { label, hideLabel, testID, style, inputStyle, multiline, ...props },
  ref,
) {
  const st = useStyles();
  const { colors, scheme } = useTheme();
  return (
    <View style={[st.wrap, style]}>
      {hideLabel ? null : (
        <Text variant="label" style={st.label}>
          {label}
        </Text>
      )}
      <TextInput
        ref={ref}
        testID={testID}
        accessibilityLabel={label}
        placeholderTextColor={colors.mutedFg}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        keyboardAppearance={scheme}
        multiline={multiline}
        {...props}
        style={[st.input, multiline && st.multiline, { color: colors.fg, borderColor: colors.input, backgroundColor: colors.bg }, Platform.OS === "web" && st.noOutline, inputStyle]}
      />
    </View>
  );
});

const useStyles = makeStyles(() => ({
  wrap: { gap: space[1] },
  label: { paddingHorizontal: 2 },
  input: { ...type.body, minHeight: 44, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space[3], paddingVertical: space[2] },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  // The browser build draws a focus ring round the field; the frame is the field's own.
  noOutline: { outlineWidth: 0, outlineStyle: "solid" },
}));
