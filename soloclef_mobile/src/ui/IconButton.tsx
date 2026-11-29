// A 44 pt round button holding one icon, named for the person who can't see it.
import { ActivityIndicator, Pressable, type StyleProp, type ViewStyle } from "react-native";

import { feel } from "./haptics";
import { Icon, type IconName } from "./Icon";
import { useTheme } from "./theme/ThemeProvider";
import { TOUCH } from "./theme/tokens";

export function IconButton({ icon, label, hint, onPress, color, disabled, selected, busy, size = 22, style, testID }: {
  icon: IconName;
  label: string;
  /** Read out after the label: why it is off, or what it does when that isn't plain. */
  hint?: string;
  onPress?: () => void;
  color?: string;
  disabled?: boolean;
  /** For a toggle (grid or list): read out as selected. */
  selected?: boolean;
  /** Its work is under way (a file being made): a spinner in place of the icon, and it does not take a second press. */
  busy?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      aria-disabled={!!disabled}
      aria-selected={selected}
      aria-busy={!!busy}
      disabled={disabled || busy}
      hitSlop={4}
      onPress={() => {
        feel("choice");
        onPress?.();
      }}
      style={({ pressed }) => [
        { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : 1 },
        (pressed || selected) && { backgroundColor: colors.muted },
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={color ?? colors.fg} testID={`${testID}-spinner`} /> : <Icon name={icon} size={size} color={color ?? colors.fg} />}
    </Pressable>
  );
}
