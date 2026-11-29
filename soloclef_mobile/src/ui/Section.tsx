// A titled part of a settings page: a heading (read as one), an optional
// line under it, and the controls. It sits in the page's column
// (SettingsPage gives the gutter), so it adds none of its own.
import type { ReactNode } from "react";
import { View } from "react-native";

import { Text } from "./Text";
import { makeStyles } from "./theme/ThemeProvider";
import { space } from "./theme/tokens";

export function Section({ title, intro, children, testID }: { title?: string; intro?: string; children: ReactNode; testID?: string }) {
  const st = useStyles();
  return (
    <View style={st.section} testID={testID}>
      {title ? (
        <Text variant="subheading" accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      {intro ? (
        <Text variant="small" tone="muted">
          {intro}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  section: { paddingTop: space[2], gap: space[3] },
}));
