// The rows of a one-of-many choice: each option's label (and a line under
// it), the chosen one ticked. Drawn by the choose sheet (features/sheets/
// ChooseSheet.tsx) and by a choice page inside another sheet (sheets/
// SheetChoice.tsx); `onPick` decides what a tap does in each.
import { Pressable, ScrollView, View } from "react-native";

import { feel } from "./haptics";
import { Icon } from "./Icon";
import { Text } from "./Text";
import { makeStyles } from "./theme/ThemeProvider";
import { space, TOUCH } from "./theme/tokens";

export type Choice = { value: string; label: string; detail?: string; disabled?: boolean; /** A heading above this row (the first of a group: the automations' model lists). */ group?: string };

export function ChoiceList({ options, value, onPick, testID }: {
  options: Choice[];
  value?: string | null;
  /** A row was tapped: `chosen` is false when it was the one already ticked. */
  onPick: (value: string, chosen: boolean) => void;
  /** The rows are `${testID}-${value}`. */
  testID: string;
}) {
  const st = useStyles();
  return (
    <ScrollView contentContainerStyle={st.list} keyboardShouldPersistTaps="handled">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <View key={o.value}>
            {o.group ? (
              <Text variant="caption" tone="muted" accessibilityRole="header" style={st.group}>
                {o.group.toUpperCase()}
              </Text>
            ) : null}
            <Pressable
              testID={`${testID}-${o.value}`}
              accessibilityRole="button"
              accessibilityLabel={o.detail ? `${o.label}, ${o.detail}` : o.label}
              aria-selected={on}
              aria-disabled={!!o.disabled}
              disabled={o.disabled}
              onPress={() => {
                feel("choice");
                onPick(o.value, !on);
              }}
              style={({ pressed }) => [st.row, pressed && st.pressed, o.disabled && st.off]}
            >
              <View style={st.text}>
                <Text numberOfLines={2}>{o.label}</Text>
                {o.detail ? (
                  <Text variant="caption" tone="muted" numberOfLines={2}>
                    {o.detail}
                  </Text>
                ) : null}
              </View>
              {on ? <Icon name="check" size={20} /> : null}
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  list: { paddingVertical: space[2] },
  group: { paddingHorizontal: space[4], paddingTop: space[3], paddingBottom: space[1], letterSpacing: 0.5 },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: TOUCH + 8, paddingHorizontal: space[4], paddingVertical: space[2] },
  pressed: { backgroundColor: c.muted },
  off: { opacity: 0.5 },
  text: { flex: 1, minWidth: 0 },
}));
