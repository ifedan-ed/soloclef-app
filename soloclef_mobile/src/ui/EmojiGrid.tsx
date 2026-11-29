// The emoji a notebook wears (Customize notebook): the web's twelve, six to a
// row, read out as radio buttons with the chosen one checked.
import { Pressable, View } from "react-native";

import { feel } from "./haptics";
import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { radius, space, TOUCH } from "./theme/tokens";

export function EmojiGrid({ value, options, onChange, label, testID }: {
  value: string;
  options: readonly string[];
  onChange: (emoji: string) => void;
  /** What the group chooses, for a screen reader. */
  label: string;
  testID: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <View style={st.grid} accessibilityRole="radiogroup" accessibilityLabel={label} testID={testID}>
      {options.map((emoji, i) => {
        const on = emoji === value;
        return (
          <Pressable
            key={emoji}
            testID={`${testID}-${i}`}
            accessibilityRole="radio"
            accessibilityLabel={emoji}
            accessibilityState={{ checked: on }}
            aria-checked={on}
            onPress={() => {
              if (on) return;
              feel("choice");
              onChange(emoji);
            }}
            style={({ pressed }) => [st.cell, on && { borderColor: colors.fg, backgroundColor: colors.muted }, pressed && !on && { backgroundColor: colors.muted }]}
          >
            <Text style={st.emoji} accessibilityElementsHidden importantForAccessibility="no">
              {emoji}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[1] },
  // Six to a row: a sixth of the row less the gaps between.
  cell: { width: "15.5%", minHeight: TOUCH, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, borderWidth: 1, borderColor: "transparent" },
  emoji: { fontSize: 24, lineHeight: 30 },
}));
