// One source of the notebook (the web's source-row.tsx): its kind's icon,
// the title (a tap opens the source guide; a folder has none), "Still being
// indexed" with a spinner while the server reads it, "Indexing failed" when
// it could not, a … menu (guide, document, Refresh from Nextcloud, Remove),
// and the switch that puts it in or out of Chat's reach.
import { ActivityIndicator, Pressable, View } from "react-native";

import type { NotebookSource } from "../../lib/api/models";
import { Checkbox } from "../../ui/Checkbox";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/IconButton";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { space, TOUCH } from "../../ui/theme/tokens";
import { isIndexing } from "../notebooks/notebook/notebookQueries";
import { documentTypeIcon } from "./documentTypes";

export function sourceStatusLine(source: Pick<NotebookSource, "status" | "enabled">): string | null {
  const parts: string[] = [];
  if (isIndexing(source)) parts.push("Still being indexed");
  else if (source.status === "failed") parts.push("Indexing failed");
  if (!source.enabled) parts.push("Off");
  return parts.length ? parts.join(" · ") : null;
}

export function SourceRow({ source, onToggle, onOpen, onMenu }: { source: NotebookSource; onToggle: (enabled: boolean) => void; onOpen: () => void; onMenu: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const indexing = isIndexing(source);
  const failed = source.status === "failed";
  const line = sourceStatusLine(source);
  const isFolder = source.kind === "folder";
  return (
    <View style={[st.row, !source.enabled && st.off]} testID={`source-${source.id}`}>
      <Icon name={isFolder ? "folder" : documentTypeIcon(source.document_type)} size={20} color={failed ? colors.dangerText : colors.mutedFg} />
      <Pressable
        style={st.text}
        onPress={onOpen}
        disabled={isFolder}
        accessibilityRole={isFolder ? "text" : "button"}
        accessibilityLabel={isFolder ? `${source.title}, folder` : `${source.title}. Opens the source guide`}
        testID={`source-${source.id}-open`}
      >
        <Text numberOfLines={2}>{source.title}</Text>
        {line ? (
          <Text variant="caption" tone={failed ? "danger" : "muted"} numberOfLines={1} testID={`source-${source.id}-status`}>
            {line}
          </Text>
        ) : null}
      </Pressable>
      {indexing ? <ActivityIndicator size="small" color={colors.mutedFg} accessibilityLabel="Still being indexed" testID={`source-${source.id}-indexing`} /> : null}
      <IconButton icon="ellipsis" label={`More actions for ${source.title}`} size={18} onPress={onMenu} testID={`source-${source.id}-menu`} />
      <Checkbox checked={source.enabled} onChange={onToggle} label={`Use ${source.title} in chat`} testID={`source-${source.id}-toggle`} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: TOUCH + 8, paddingLeft: space[4], paddingRight: space[1], paddingVertical: space[1], borderBottomWidth: 1, borderBottomColor: c.border },
  text: { flex: 1, minWidth: 0, paddingVertical: space[1] },
  off: { opacity: 0.7 },
}));
