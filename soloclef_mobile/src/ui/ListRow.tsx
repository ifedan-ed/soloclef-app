// One row of a settings-style list: an icon, a label (and a line under it),
// and a chevron when it opens a page. A row that is off (offline, or not
// allowed) is dimmed, read out as disabled, and ignores the tap.
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { feel } from "./haptics";
import { Icon, type IconName } from "./Icon";
import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { space, TOUCH } from "./theme/tokens";

export function ListRow({ icon, label, detail, onPress, danger, disabled, chevron = true, testID }: {
  icon?: IconName;
  label: string;
  detail?: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
  chevron?: boolean;
  testID: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      aria-disabled={!!disabled}
      disabled={!!disabled}
      onPress={() => {
        feel("choice");
        onPress();
      }}
      style={({ pressed }) => [st.row, pressed && !disabled && { backgroundColor: colors.muted }, disabled && st.off]}
    >
      {icon ? <Icon name={icon} size={20} color={danger ? colors.dangerText : colors.fg} /> : null}
      <View style={st.text}>
        <Text tone={danger ? "danger" : "default"} numberOfLines={1}>
          {label}
        </Text>
        {detail ? (
          <Text variant="caption" tone="muted" numberOfLines={2}>
            {detail}
          </Text>
        ) : null}
      </View>
      {chevron ? <Icon name="forward" size={18} color={colors.mutedFg} /> : null}
    </Pressable>
  );
}

export function ListSection({ title, children }: { title?: string; children: ReactNode }) {
  const st = useStyles();
  return (
    <View style={st.section}>
      {title ? (
        <Text variant="caption" tone="muted" style={st.sectionTitle} accessibilityRole="header">
          {title.toUpperCase()}
        </Text>
      ) : null}
      <View style={st.group}>{children}</View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: TOUCH + 8, paddingHorizontal: space[4], paddingVertical: space[2] },
  off: { opacity: 0.5 },
  text: { flex: 1, minWidth: 0 },
  section: { marginTop: space[5] },
  sectionTitle: { paddingHorizontal: space[4], marginBottom: space[2], letterSpacing: 0.5 },
  group: { backgroundColor: c.card, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.border },
}));
