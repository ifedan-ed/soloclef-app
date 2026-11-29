// A stack of cards where exactly one is chosen (Configure chat's goal, a
// link's expiry): each has a title and a line under it, and is read out as
// a radio button with its state.
import { Pressable, View } from "react-native";

import { feel } from "./haptics";
import { Icon } from "./Icon";
import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { radius, space, TOUCH } from "./theme/tokens";

export function ChoiceCards<T extends string>({ value, options, onChange, label, testID }: {
  value: T;
  options: { value: T; label: string; description?: string; testID: string }[];
  onChange: (value: T) => void;
  /** What the whole group chooses, for a screen reader. */
  label: string;
  testID: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <View style={st.group} accessibilityRole="radiogroup" accessibilityLabel={label} testID={testID}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={o.testID}
            accessibilityRole="radio"
            accessibilityLabel={o.description ? `${o.label}, ${o.description}` : o.label}
            accessibilityState={{ checked: on }}
            aria-checked={on}
            onPress={() => {
              if (on) return;
              feel("choice");
              onChange(o.value);
            }}
            style={({ pressed }) => [st.card, on && { borderColor: colors.fg }, pressed && st.pressed]}
          >
            <View style={st.text}>
              <Text variant="label">{o.label}</Text>
              {o.description ? (
                <Text variant="small" tone="muted">
                  {o.description}
                </Text>
              ) : null}
            </View>
            {on ? <Icon name="check" size={18} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  group: { gap: space[2] },
  card: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: TOUCH + 4, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingHorizontal: space[3], paddingVertical: space[2], backgroundColor: c.bg },
  pressed: { backgroundColor: c.muted },
  text: { flex: 1, minWidth: 0, gap: 2 },
}));
