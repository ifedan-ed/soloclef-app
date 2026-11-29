// Buttons in the web's shadcn look: primary (solid), secondary (quiet fill),
// outline, ghost and destructive. 44 pt tall at least; a busy button shows
// its spinner after 250 ms; every one has a testID.
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { feel, type Feel } from "./haptics";
import { Icon, type IconName } from "./Icon";
import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { radius, space, TOUCH } from "./theme/tokens";
import { useDelayedFlag } from "./useDelayedFlag";

export type ButtonKind = "primary" | "secondary" | "outline" | "ghost" | "destructive";

export function Button({ label, onPress, kind = "primary", icon, disabled, busy, small, feelAs = "choice", style, testID, accessibilityHint }: {
  label: string;
  onPress?: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
  /** What the press feels like (haptics.ts): "send", "stop", "approve", "delete" or a plain "choice". */
  feelAs?: Feel;
  style?: StyleProp<ViewStyle>;
  testID: string;
  accessibilityHint?: string;
}) {
  const { colors } = useTheme();
  const st = useStyles();
  const showBusy = useDelayedFlag(!!busy);
  const look = {
    primary: { bg: colors.primary, fg: colors.primaryFg, border: colors.primary },
    secondary: { bg: colors.muted, fg: colors.fg, border: colors.muted },
    outline: { bg: "transparent", fg: colors.fg, border: colors.border },
    ghost: { bg: "transparent", fg: colors.fg, border: "transparent" },
    destructive: { bg: colors.destructive, fg: colors.destructiveFg, border: colors.destructive },
  }[kind];
  const off = !!disabled || !!busy;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      aria-disabled={off}
      aria-busy={!!busy}
      disabled={off}
      onPress={() => {
        feel(feelAs);
        onPress?.();
      }}
      style={({ pressed }) => [st.button, small && st.small, { backgroundColor: look.bg, borderColor: look.border, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, style]}
    >
      {showBusy ? <ActivityIndicator size="small" color={look.fg} testID={`${testID}-spinner`} /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={look.fg} /> : null}
      <View style={st.labelBox}>
        <Text variant={small ? "small" : "label"} numberOfLines={1} style={{ color: look.fg, fontWeight: "600" }}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles(() => ({
  button: {
    minHeight: TOUCH + 4,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth * 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    paddingHorizontal: space[4],
  },
  small: { minHeight: TOUCH, paddingHorizontal: space[3], borderRadius: radius.sm },
  labelBox: { flexShrink: 1 },
}));
