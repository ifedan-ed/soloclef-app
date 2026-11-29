// A row of choices where exactly one is on: All / Recent, Sources / Chat /
// Studio. Read out as tabs, the chosen one as selected.
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";

import { feel } from "./haptics";
import { Text } from "./Text";
import { makeStyles } from "./theme/ThemeProvider";
import { radius, space } from "./theme/tokens";

export function Segmented<T extends string>({ value, options, onChange, label, style, testID }: {
  value: T;
  options: { value: T; label: string; testID: string }[];
  onChange: (value: T) => void;
  /** What the whole control chooses, for a screen reader. */
  label: string;
  style?: StyleProp<ViewStyle>;
  testID: string;
}) {
  const st = useStyles();
  return (
    <View style={[st.track, style]} accessibilityRole="tablist" accessibilityLabel={label} testID={testID}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={o.testID}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            aria-selected={on}
            onPress={() => {
              if (on) return;
              feel("choice");
              onChange(o.value);
            }}
            style={[st.option, on && st.on]}
          >
            <Text variant="label" tone={on ? "default" : "muted"} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  track: { flexDirection: "row", backgroundColor: c.muted, borderRadius: radius.md, padding: 3, gap: 3 },
  option: { flex: 1, minHeight: 38, borderRadius: radius.sm + 1, alignItems: "center", justifyContent: "center", paddingHorizontal: space[2] },
  on: { backgroundColor: c.bg, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
}));
