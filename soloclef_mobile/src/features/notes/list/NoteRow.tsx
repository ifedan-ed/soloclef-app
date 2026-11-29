// One note on the Notes tab, as the website's note rows: its icon (a pin
// when pinned), title, opening words (plain words, two lines, without the
// title again: notePreview.ts), where it is filed, what made it, the
// notebooks whose chat reads it, and when (noteDetails.ts). A note whose save is still on the
// phone says so instead of its details. Tap: the note; long-press: what it
// can become (the note actions sheet).
import { Pressable, View } from "react-native";

import { feel } from "../../../ui/haptics";
import { Icon } from "../../../ui/Icon";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space, TOUCH } from "../../../ui/theme/tokens";
import { previewLine } from "../notePreview";
import { noteDetails } from "./noteDetails";
import type { NoteGroup, NoteSummary } from "./noteGroups";

export function NoteRow({ note, groupedBy, waiting, onOpen, onActions, testID }: {
  note: NoteSummary;
  groupedBy?: NoteGroup["kind"];
  /** A save of this note is still on the phone, not sent yet. */
  waiting: boolean;
  onOpen: () => void;
  onActions: () => void;
  testID: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const title = note.title || "Untitled note";
  const details = noteDetails(note, groupedBy);
  const line = details.map((d) => d.text).join(" · ");
  const preview = previewLine(note.preview, note.title);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}${waiting ? ", not sent yet" : ""}. ${line}`}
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
        <Icon name={note.pinned ? "pin" : "notes"} size={18} color={colors.mutedFg} />
      </View>
      <View style={st.text}>
        <Text variant="label" numberOfLines={1}>
          {title}
        </Text>
        {preview ? (
          <Text variant="small" tone="muted" numberOfLines={2} testID={`${testID}-preview`}>
            {preview}
          </Text>
        ) : null}
        {waiting ? (
          <Text variant="caption" tone="warning" numberOfLines={1} testID={`${testID}-waiting`}>
            Saved on this phone, not sent yet
          </Text>
        ) : (
          <Text variant="caption" tone="muted" numberOfLines={2} testID={`${testID}-details`}>
            {details.map((d, i) => (
              <Text key={d.key} variant="caption" tone="muted" style={d.italic ? st.italic : undefined}>
                {i > 0 ? " · " : ""}
                {d.text}
              </Text>
            ))}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "flex-start", gap: space[3], minHeight: TOUCH + 12, paddingVertical: space[3], borderBottomWidth: 1, borderBottomColor: c.border },
  pressed: { backgroundColor: c.muted },
  badge: { width: 32, height: 32, borderRadius: radius.sm, backgroundColor: c.muted, alignItems: "center", justifyContent: "center", marginTop: 2 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  italic: { fontStyle: "italic" },
}));
