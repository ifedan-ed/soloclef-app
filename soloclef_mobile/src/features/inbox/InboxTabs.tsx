// All (12) · Unread (5): the web's two tabs with their counts, in a row that
// scrolls sideways when the text is large. Read out as tabs, the chosen one
// as selected.
import { Pressable, ScrollView, View } from "react-native";

import { feel } from "../../ui/haptics";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space, TOUCH } from "../../ui/theme/tokens";
import { formatCount, INBOX_FILTERS, type InboxFilter } from "./inboxModel";

export function InboxTabs({ value, counts, onChange }: { value: InboxFilter; counts: Record<InboxFilter, number>; onChange: (next: InboxFilter) => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.bar} contentContainerStyle={st.row} accessibilityRole="tablist" accessibilityLabel="Show notifications" testID="inbox-tabs">
      {INBOX_FILTERS.map((f) => {
        const on = f.value === value;
        const count = counts[f.value];
        return (
          <Pressable
            key={f.value}
            testID={`inbox-tab-${f.value}`}
            accessibilityRole="tab"
            accessibilityLabel={`${f.label}, ${count}`}
            aria-selected={on}
            onPress={() => {
              if (on) return;
              feel("choice");
              onChange(f.value);
            }}
            style={[st.pill, on && { backgroundColor: colors.primary, borderColor: colors.primary }]}
          >
            <Text variant="label" style={{ color: on ? colors.primaryFg : colors.fg }}>
              {f.label}
            </Text>
            <View style={[st.count, { backgroundColor: on ? colors.primaryFg : colors.muted }]}>
              <Text variant="caption" style={{ color: on ? colors.primary : colors.mutedFg }} testID={`inbox-tab-${f.value}-count`}>
                {formatCount(count)}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  // A ScrollView grows and shrinks by default: next to the list it was squeezed until the pills were cut off.
  bar: { flexGrow: 0, flexShrink: 0 },
  row: { flexDirection: "row", gap: space[2], paddingHorizontal: gutter, paddingVertical: space[2] },
  pill: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: TOUCH - 4, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: 1, borderColor: c.border },
  count: { minWidth: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
}));
