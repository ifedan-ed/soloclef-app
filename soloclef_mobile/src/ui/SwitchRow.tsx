// A setting with a switch: its name (and a line under it) on the left, the
// switch on the right. The switch is named by the row's label (or
// `accessibilityLabel` when several alike share a page), so a screen reader
// says what it turns on; its state is aria-checked and aria-disabled, which
// the browser build reads too. A switch that can't be changed now is dimmed.
// (One component for what the account, automations and settings screens each
// need.)
import { Switch, View } from "react-native";

import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { space, TOUCH } from "./theme/tokens";

export function SwitchRow({ label, detail, value, onChange, disabled, testID, accessibilityLabel }: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  testID: string;
  /** What a screen reader calls the switch when the label alone is not enough (several alike on one page). */
  accessibilityLabel?: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[st.row, disabled && st.off]} testID={`${testID}-row`}>
      <View style={st.text}>
        <Text>{label}</Text>
        {detail ? (
          <Text variant="caption" tone="muted">
            {detail}
          </Text>
        ) : null}
      </View>
      <Switch
        testID={testID}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        aria-disabled={!!disabled}
        aria-checked={value}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={detail}
        // The off track in the field-border colour: the browser build (and Android) draw none otherwise.
        trackColor={{ true: colors.brand, false: colors.input }}
        ios_backgroundColor={colors.input}
        // Android draws the thumb white on a white track: the theme's text colour there.
        thumbColor={value ? colors.primaryFg : undefined}
      />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: TOUCH, paddingVertical: space[1] },
  off: { opacity: 0.5 },
  text: { flex: 1, minWidth: 0, gap: 2 },
}));
