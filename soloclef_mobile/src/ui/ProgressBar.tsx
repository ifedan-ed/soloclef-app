// A thin bar from 0 to 100, read out as a progress bar with its value.
import { View, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "./theme/ThemeProvider";
import { radius } from "./theme/tokens";

export function ProgressBar({ value, label, style, testID }: { value: number; label: string; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <View
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      style={[{ height: 6, borderRadius: radius.pill, backgroundColor: colors.muted, overflow: "hidden" }, style]}
    >
      <View style={{ width: `${pct}%`, height: "100%", backgroundColor: colors.brand, borderRadius: radius.pill }} />
    </View>
  );
}
