// One automation in the tab's list: its name, status pill, description and
// when it last changed; tap opens it, the … button (or a long press) opens
// its actions (Pause or Resume, Delete, by role).
import { Pressable, View } from "react-native";

import { feel } from "../../ui/haptics";
import { IconButton } from "../../ui/IconButton";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { formatRelativeDate } from "./lib/relativeDate";
import { AUTOMATION_STATUS_WORDS } from "./lib/words";
import type { AutomationSummary } from "./model";
import { AutomationStatusPill } from "./StatusPills";

export function AutomationRow({ automation, onOpen, onActions }: { automation: AutomationSummary; onOpen: () => void; onActions: (() => void) | null }) {
  const st = useStyles();
  const { colors } = useTheme();
  const updated = formatRelativeDate(automation.updated_at);
  const label = [automation.name, AUTOMATION_STATUS_WORDS[automation.status]?.label ?? automation.status, automation.description, `updated ${updated}`].filter(Boolean).join(". ");
  return (
    <Pressable
      testID={`automation-${automation.id}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens the automation"
      onPress={() => {
        feel("choice");
        onOpen();
      }}
      onLongPress={onActions ?? undefined}
      style={({ pressed }) => [st.row, pressed && { backgroundColor: colors.muted }]}
    >
      <View style={st.text}>
        <View style={st.nameRow}>
          <Text variant="label" numberOfLines={2} style={st.name} testID={`automation-${automation.id}-name`}>
            {automation.name}
          </Text>
          <AutomationStatusPill status={automation.status} testID={`automation-${automation.id}-status`} />
        </View>
        {automation.description ? (
          <Text variant="small" tone="muted" numberOfLines={2}>
            {automation.description}
          </Text>
        ) : null}
        <Text variant="caption" tone="muted" numberOfLines={1}>
          Updated {updated}
        </Text>
      </View>
      {onActions ? <IconButton icon="ellipsis" label={`Actions for ${automation.name}`} onPress={onActions} testID={`automation-${automation.id}-actions`} /> : null}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 64, paddingLeft: space[4], paddingRight: space[1], paddingVertical: space[3], borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.bg },
  text: { flex: 1, minWidth: 0, gap: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
  name: { flexShrink: 1 },
}));
