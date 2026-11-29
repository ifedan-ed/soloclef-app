// A report's numbered contents (plan §2.5), as a sheet on a phone (the web's
// report-toc.tsx in its compact mode): the section being read is marked
// current; tapping one closes the sheet and scrolls the report there.
import { Pressable, ScrollView, View } from "react-native";

import { WORDS } from "../../lib/studio/labels";
import { feel } from "../../ui/haptics";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { radius, space, TOUCH } from "../../ui/theme/tokens";

export type TocItem = { index: number; label: string };

export function ReportContentsSheet({ props, close }: SheetContentProps<{ items: TocItem[]; active: number; onJump: (index: number) => void }>) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <View>
      <SheetHeader title={WORDS.contents} onClose={() => close()} testID="report-contents-sheet" />
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={st.list}>
        {props.items.map((item) => {
          const current = item.index === props.active;
          return (
            <Pressable
              key={item.index}
              accessibilityRole="button"
              accessibilityLabel={`${item.index + 1}. ${item.label}`}
              aria-current={current}
              accessibilityState={{ selected: current }}
              onPress={() => {
                feel("choice");
                close(() => props.onJump(item.index));
              }}
              style={[st.row, current && { backgroundColor: colors.muted }]}
              testID={`report-toc-${item.index}`}
            >
              <Text variant="small" tone="muted" style={{ width: 28 }}>
                {item.index + 1}.
              </Text>
              <Text variant={current ? "label" : "small"} tone={current ? "default" : "muted"} style={{ flex: 1 }}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  list: { padding: space[2] },
  row: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: TOUCH, paddingHorizontal: space[3], borderRadius: radius.sm },
}));
