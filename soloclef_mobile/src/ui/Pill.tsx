// A small rounded tag: a role, a status, a kind ("Active", "Timed out",
// "Off"), with an optional icon before its words.
import { View } from "react-native";

import { Icon, type IconName } from "./Icon";
import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { radius, space } from "./theme/tokens";

export type PillTone = "muted" | "danger" | "brand" | "success" | "warning";

export function Pill({ label, tone = "muted", icon, testID }: { label: string; tone?: PillTone; icon?: IconName; testID?: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  const color = { muted: colors.mutedFg, danger: colors.dangerText, brand: colors.brandText, success: colors.successText, warning: colors.warningText }[tone];
  return (
    <View style={[st.pill, { borderColor: tone === "muted" ? colors.border : color }]} testID={testID} accessibilityLabel={label}>
      {icon ? <Icon name={icon} size={12} color={color} /> : null}
      <Text variant="caption" tone={tone === "muted" ? "muted" : tone} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  pill: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space[2], paddingVertical: 2, backgroundColor: c.bg },
}));
