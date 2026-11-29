// What a page shows when its read failed: the server's sentence (or the
// caller's fallback) and Retry. Nothing shows for a read still on its way
// under 250 ms; after that, a spinner (Loading).
import { ActivityIndicator, View } from "react-native";

import { errorMessage } from "../lib/api/errors";
import { Button } from "./Button";
import { Icon, type IconName } from "./Icon";
import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { gutter, radius, space } from "./theme/tokens";
import { useDelayedFlag } from "./useDelayedFlag";

export function Problem({ error, fallback, onRetry, testID = "problem" }: { error: unknown; fallback: string; onRetry?: () => void; testID?: string }) {
  const st = useStyles();
  return (
    <View style={st.problem} testID={testID} accessibilityRole="alert">
      <Text tone="danger">{errorMessage(error, fallback)}</Text>
      {onRetry ? <Button small kind="secondary" icon="refresh" label="Retry" onPress={onRetry} testID={`${testID}-retry`} /> : null}
    </View>
  );
}

export function Loading({ on, testID = "loading" }: { on: boolean; testID?: string }) {
  const { colors } = useTheme();
  const st = useStyles();
  const shown = useDelayedFlag(on);
  if (!shown) return null;
  return (
    <View style={st.loading} testID={testID} accessibilityLabel="Loading">
      <ActivityIndicator color={colors.mutedFg} />
    </View>
  );
}

/**
 * An empty list or page: an icon, a title and a line, and whatever the caller
 * adds (a button), in a dashed box. With no title, a quiet line in the middle
 * (a settings page's "No mailboxes yet").
 */
export function Empty({ icon, title, children, actions, testID }: { icon?: IconName; title?: string; children?: string; actions?: React.ReactNode; testID?: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  if (!title && !icon) {
    return (
      <View style={st.quiet} testID={testID}>
        <Text tone="muted" style={st.center}>
          {children}
        </Text>
        {actions ? <View style={st.emptyActions}>{actions}</View> : null}
      </View>
    );
  }
  return (
    <View style={st.empty} testID={testID}>
      {icon ? (
        <View style={st.emptyIcon}>
          <Icon name={icon} size={26} color={colors.mutedFg} />
        </View>
      ) : null}
      {title ? (
        <Text variant="subheading" accessibilityRole="header" style={st.center}>
          {title}
        </Text>
      ) : null}
      {children ? (
        <Text variant="small" tone="muted" style={st.center}>
          {children}
        </Text>
      ) : null}
      {actions ? <View style={st.emptyActions}>{actions}</View> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  problem: { marginHorizontal: gutter, marginTop: space[3], padding: space[3], gap: space[2], borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  loading: { padding: space[6], alignItems: "center" },
  empty: { margin: gutter, padding: space[6], alignItems: "center", gap: space[2], borderRadius: radius.lg, borderWidth: 1, borderStyle: "dashed", borderColor: c.border },
  emptyIcon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: c.muted, marginBottom: space[1] },
  emptyActions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space[2], paddingTop: space[2] },
  center: { textAlign: "center" },
  quiet: { padding: space[6], alignItems: "center", gap: space[2] },
}));
