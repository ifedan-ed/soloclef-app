// A checkbox in the web's shadcn look (the Sources pane's switches, Select
// all, a research result, a Nextcloud file): read out as a checkbox with its
// state, "mixed" for a Select all with some on, 44 pt to touch. Drawn by
// itself or with a label beside it; the whole row is the target.
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";

import { feel } from "./haptics";
import { Icon } from "./Icon";
import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { radius, space, TOUCH } from "./theme/tokens";

export type Checked = boolean | "mixed";

export function Checkbox({ checked, onChange, label, detail, showLabel, disabled, style, testID }: {
  checked: Checked;
  onChange: (next: boolean) => void;
  /** What it switches, for the screen reader (and shown beside it when `detail` is set or `showLabel`). */
  label: string;
  /** A second line under the label; with it the label shows too. */
  detail?: string;
  /** Show the label beside the box without a second line (a list of choices, as an API key's tool groups). */
  showLabel?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const on = checked === true;
  const withText = !!detail || !!showLabel;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled: !!disabled }}
      aria-checked={checked}
      aria-disabled={!!disabled}
      disabled={disabled}
      hitSlop={4}
      onPress={() => {
        feel("choice");
        onChange(checked !== true);
      }}
      style={[st.hit, withText ? st.withText : null, disabled && st.off, style]}
    >
      {withText ? (
        <View style={st.text}>
          <Text numberOfLines={detail ? 1 : 2}>{label}</Text>
          {detail ? (
            <Text variant="caption" tone="muted" numberOfLines={2}>
              {detail}
            </Text>
          ) : null}
        </View>
      ) : null}
      <View style={[st.box, { borderColor: on || checked === "mixed" ? colors.primary : colors.ring, backgroundColor: on || checked === "mixed" ? colors.primary : "transparent" }]}>
        {on ? <Icon name="check" size={14} color={colors.primaryFg} strokeWidth={3} /> : checked === "mixed" ? <Icon name="minus" size={14} color={colors.primaryFg} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles(() => ({
  hit: { minWidth: TOUCH, minHeight: TOUCH, alignItems: "center", justifyContent: "center" },
  withText: { flexDirection: "row", gap: space[3], paddingHorizontal: space[4], justifyContent: "space-between" },
  text: { flex: 1, minWidth: 0 },
  box: { width: 22, height: 22, borderRadius: radius.sm - 2, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  off: { opacity: 0.45 },
}));
