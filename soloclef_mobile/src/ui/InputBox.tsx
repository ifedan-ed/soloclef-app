// A one-line text box in the web's input look (the Sources track's search and link
// boxes; ui/TextField.tsx is the labelled field): a label for the screen reader,
// an icon on the left, Clear on the right when there is text, the theme's
// colours and keyboard, Dynamic Type to 200%.
import { forwardRef } from "react";
import { Platform, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";

import { Icon, type IconName } from "./Icon";
import { IconButton } from "./IconButton";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { MAX_FONT_SCALE, radius, space, TOUCH, type } from "./theme/tokens";

export const InputBox = forwardRef<TextInput, Omit<TextInputProps, "style"> & { label: string; icon?: IconName; onClear?: () => void; style?: StyleProp<ViewStyle>; testID: string }>(
  function InputBox({ label, icon, onClear, style, value, testID, ...props }, ref) {
    const st = useStyles();
    const { colors, scheme } = useTheme();
    return (
      <View style={[st.box, style]}>
        {icon ? (
          <View style={st.icon}>
            <Icon name={icon} size={18} color={colors.mutedFg} />
          </View>
        ) : null}
        <TextInput
          ref={ref}
          testID={testID}
          value={value}
          accessibilityLabel={label}
          placeholderTextColor={colors.mutedFg}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          keyboardAppearance={scheme}
          style={[st.input, { color: colors.fg }, Platform.OS === "web" && st.noOutline]}
          {...props}
        />
        {onClear && value ? <IconButton icon="close" label="Clear" size={18} onPress={onClear} testID={`${testID}-clear`} /> : null}
      </View>
    );
  },
);

const useStyles = makeStyles((c) => ({
  box: { flexDirection: "row", alignItems: "center", minHeight: TOUCH, borderWidth: 1, borderColor: c.input, borderRadius: radius.md, backgroundColor: c.card, paddingLeft: space[3] },
  icon: { marginRight: space[2] },
  input: { flex: 1, minWidth: 0, paddingVertical: space[2], paddingRight: space[3], ...type.body },
  noOutline: { outlineStyle: "none" } as object,
}));
