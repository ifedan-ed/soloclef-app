// One "label: value" line of a summary card (a run's Started, Finished,
// Fired by), read as one.
import { View } from "react-native";

import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";

export function StatusLine({ label, value, hint, testID }: { label: string; value: string; hint?: string; testID?: string }) {
  const st = useStyles();
  return (
    <View style={st.line} accessibilityLabel={`${label}: ${value}${hint ? `, ${hint}` : ""}`} testID={testID}>
      <Text variant="caption" tone="muted" style={st.label}>
        {label}
      </Text>
      <View style={st.value}>
        <Text variant="small">{value}</Text>
        {hint ? (
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  line: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  label: { width: 72, paddingTop: 2 },
  value: { flex: 1, minWidth: 0 },
}));
