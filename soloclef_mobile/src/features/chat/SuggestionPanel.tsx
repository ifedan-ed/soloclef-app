// The panel docked above the question box (plan §3.6: at the box, not at
// the caret) for @ (the notebook's sources, the web's NotebookSourcePicker)
// and / (saved prompts, the web's PromptPicker): the query typed after the
// trigger narrows the list; a tap picks. Read as a list; the heading says
// which it is.
import { Pressable, ScrollView, View } from "react-native";

import { Icon, type IconName } from "../../ui/Icon";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { radius, space } from "../../ui/theme/tokens";

export type SuggestionItem = { key: string; label: string; icon: IconName; detail?: string; selected?: boolean; muted?: boolean };

/** At most this many rows show at once; the rest scroll: 5 rows, about 220 pt (the web's max-h). */
const PANEL_MAX_HEIGHT = 224;

export function SuggestionPanel({ heading, items, loading, emptyText, onPick, testID }: { heading: string; items: SuggestionItem[]; loading: boolean; emptyText: string; onPick: (key: string) => void; testID: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <View style={st.panel} accessibilityRole="list" accessibilityLabel={heading} testID={testID}>
      <Text variant="caption" tone="muted" style={st.heading}>
        {heading}
      </Text>
      {loading ? (
        <Text variant="small" tone="muted" style={st.message} testID={`${testID}-loading`}>
          Loading…
        </Text>
      ) : items.length === 0 ? (
        <Text variant="small" tone="muted" style={st.message} testID={`${testID}-empty`}>
          {emptyText}
        </Text>
      ) : (
        <ScrollView style={{ maxHeight: PANEL_MAX_HEIGHT }} keyboardShouldPersistTaps="always">
          {items.map((item) => (
            <Pressable key={item.key} onPress={() => onPick(item.key)} accessibilityRole="button" accessibilityLabel={item.detail ? `${item.label}, ${item.detail}` : item.label} aria-selected={!!item.selected} style={({ pressed }) => [st.row, pressed && { backgroundColor: colors.muted }]} testID={`${testID}-item`}>
              <Icon name={item.icon} size={16} color={colors.mutedFg} />
              <View style={st.text}>
                <Text variant="small" tone={item.muted ? "muted" : "default"} numberOfLines={1}>
                  {item.label}
                </Text>
                {item.detail ? (
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {item.detail}
                  </Text>
                ) : null}
              </View>
              {item.selected ? <Icon name="check" size={14} color={colors.mutedFg} /> : null}
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  panel: { marginHorizontal: space[3], marginBottom: space[1], borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, paddingVertical: space[1] },
  heading: { paddingHorizontal: space[3], paddingVertical: space[1] },
  message: { paddingHorizontal: space[3], paddingVertical: space[2] },
  row: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 44, paddingHorizontal: space[3] },
  text: { flex: 1, minWidth: 0 },
}));
