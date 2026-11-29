// A short boxed note on a page: information, a warning, an error or a
// success line. An error is announced (alert); the rest are read in turn.
import type { ReactNode } from "react";
import { View } from "react-native";

import { Icon, type IconName } from "./Icon";
import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { radius, space } from "./theme/tokens";

export type NoticeKind = "info" | "warning" | "error" | "success";

export function Notice({ kind = "info", title, children, testID }: { kind?: NoticeKind; title?: string; children?: ReactNode; testID?: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  const tone = { info: "muted", warning: "warning", error: "danger", success: "success" }[kind] as "muted" | "warning" | "danger" | "success";
  const color = { info: colors.mutedFg, warning: colors.warningText, error: colors.dangerText, success: colors.successText }[kind];
  const icon = ({ info: "info", warning: "warning", error: "warning", success: "check" } as const satisfies Record<NoticeKind, IconName>)[kind];
  return (
    <View style={[st.box, { borderColor: kind === "info" ? colors.border : color }]} accessibilityRole={kind === "error" ? "alert" : undefined} testID={testID}>
      <Icon name={icon} size={18} color={color} />
      <View style={st.text}>
        {title ? (
          <Text variant="label" tone={tone}>
            {title}
          </Text>
        ) : null}
        {typeof children === "string" ? (
          <Text variant="small" tone={kind === "info" ? "muted" : tone}>
            {children}
          </Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  box: { flexDirection: "row", gap: space[2], borderWidth: 1, borderRadius: radius.md, padding: space[3], alignItems: "flex-start" },
  text: { flex: 1, minWidth: 0, gap: 2 },
}));
