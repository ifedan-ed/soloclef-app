// A notebook on the home, as a card in the grid or a row in the list: its
// emoji, name, sources and date, and a "working" badge while something runs
// in it (the working strip's store). Its menu (Rename, Pin, Copy, Delete)
// opens from the … button, or by holding the card.
import { Pressable, View } from "react-native";

import type { Notebook } from "../../../lib/api/models";
import { feel } from "../../../ui/haptics";
import { IconButton } from "../../../ui/IconButton";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { headline, useWork } from "../working/workingStore";
import { notebookCover, notebookDate, notebookIcon, sourcesLine } from "./homeSections";

export function NotebookCard({ notebook, layout, featured, onOpen, onMenu }: { notebook: Notebook; layout: "grid" | "list"; featured?: boolean; onOpen: () => void; onMenu?: () => void }) {
  const st = useStyles();
  const { scheme } = useTheme();
  const work = headline(useWork(notebook.id));
  const title = notebook.title || "Untitled notebook";
  const line = [sourcesLine(notebook, false), notebookDate(notebook.updated_at)].filter(Boolean).join(" · ");
  const label = [title, line, work ? `${work.label}, working` : null, notebook.featured ? "featured" : null].filter(Boolean).join(". ");
  const testID = `${featured ? "featured" : "notebook"}-${notebook.id}`;
  return (
    <View style={layout === "grid" ? st.cell : st.rowCell}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={onMenu ? "Hold for more actions" : undefined}
        onPress={() => {
          feel("choice");
          onOpen();
        }}
        onLongPress={
          onMenu
            ? () => {
                feel("choice");
                onMenu();
              }
            : undefined
        }
        delayLongPress={350}
        style={({ pressed }) => [layout === "grid" ? st.card : st.row, featured && { backgroundColor: notebookCover(notebook.id, scheme), borderColor: "transparent" }, pressed && st.pressed]}
      >
        <Text style={layout === "grid" ? st.emojiBig : st.emoji}>{notebookIcon(notebook)}</Text>
        <View style={st.text}>
          <Text variant="label" numberOfLines={2} style={layout === "grid" && onMenu ? st.titleRoom : undefined}>
            {title}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {line}
          </Text>
        </View>
        {work ? (
          <View style={st.badge} testID={`${testID}-working`}>
            <Text variant="caption" tone="brand" numberOfLines={1}>
              Working
            </Text>
          </View>
        ) : null}
      </Pressable>
      {onMenu ? (
        <View style={layout === "grid" ? st.menuOnCard : st.menuOnRow}>
          <IconButton icon="menu" label={`More actions for ${title}`} onPress={onMenu} size={18} testID={`${testID}-menu`} />
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  cell: { flex: 1, minWidth: 0 },
  rowCell: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.bg },
  card: { flex: 1, minHeight: 132, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, padding: space[3], gap: space[2], justifyContent: "space-between" },
  row: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 64, paddingLeft: space[4], paddingRight: space[2], paddingVertical: space[2] },
  pressed: { opacity: 0.85 },
  emojiBig: { fontSize: 28, lineHeight: 34 },
  emoji: { fontSize: 22, lineHeight: 28, width: 30, textAlign: "center" },
  text: { flex: 1, gap: 2, minWidth: 0 },
  titleRoom: { paddingRight: space[6] },
  badge: { alignSelf: "flex-start", borderRadius: radius.pill, paddingHorizontal: space[2], paddingVertical: 2, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg },
  menuOnCard: { position: "absolute", top: 2, right: 2 },
  menuOnRow: { paddingRight: space[1] },
}));
