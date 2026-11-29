// One note in a notebook's Studio, as the website's NoteRow: "Note", "Read by
// the chat" once the source switch is on for this notebook, when it was last
// edited, and its opening words as plain words without the title again
// (notePreview.ts). The words come last, so a long one is what the line's
// "…" cuts, never the time (it cut "1 hour ago" to "1 …" on the iPhone
// simulator, 2026-11-12). Laid out as an output's row is
// (features/studio/studioRow.ts). Tap: the note's page; long-press: what it
// can become.
import { Pressable, View } from "react-native";

import { feel } from "../../../ui/haptics";
import { Icon } from "../../../ui/Icon";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { relativeTime } from "../list/noteDetails";
import { studioBadge, studioRow, studioRowEnd } from "../../studio/studioRow";
import { previewLine } from "../notePreview";
import type { StudioNote } from "./studioItems";

export function StudioNoteRow({ note, notebookId, onOpen, onActions, testID }: { note: StudioNote; notebookId: number; onOpen: () => void; onActions: () => void; testID: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  const title = note.title || "Untitled note";
  const readHere = note.sources.some((nb) => nb.id === notebookId);
  const detail = ["Note", readHere ? "Read by the chat" : null, relativeTime(note.updated_at), previewLine(note.preview, note.title) || null].filter(Boolean).join(" · ");
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${detail}`}
      accessibilityHint="Opens the note. Long-press for more"
      onPress={() => {
        feel("choice");
        onOpen();
      }}
      onLongPress={() => {
        feel("choice");
        onActions();
      }}
      delayLongPress={400}
      style={({ pressed }) => [st.row, pressed && st.pressed]}
    >
      <View style={st.badge}>
        <Icon name="notes" size={18} color={colors.mutedFg} />
      </View>
      <View style={st.text}>
        <Text variant="label" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {detail}
        </Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  // The Studio list's one row layout, shared with an output's row (features/studio/studioRow.ts).
  row: { ...studioRow, ...studioRowEnd },
  pressed: { backgroundColor: c.muted },
  badge: studioBadge(c),
  text: { flex: 1, minWidth: 0, gap: 2 },
}));
