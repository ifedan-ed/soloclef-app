// One log entry on a sheet: when, its level, status and source, the whole
// message, its metadata as JSON, and Delete, confirmed on a page of this
// sheet.
import { ScrollView, View } from "react-native";

import { dateTime } from "../../../lib/format/dates";
import { Button } from "../../../ui/Button";
import { Pill } from "../../../ui/Pill";
import type { SheetContentProps } from "../../../ui/sheets/SheetHost";
import { SheetHeader } from "../../../ui/sheets/Sheet";
import { useSheetPages } from "../../../ui/sheets/SheetPages";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { settingsApi, type LogRead } from "../api";
import { useAction } from "../useAction";

export function LogSheet({ props, close }: SheetContentProps<{ log: LogRead }>) {
  const st = useStyles();
  const { colors } = useTheme();
  const { log } = props;
  const pages = useSheetPages<"detail" | "delete">("detail");
  const remove = useAction(() => settingsApi.deleteLog(log.id), { done: "Log deleted", failed: "Failed to delete log", refresh: [["logs"], ["logs-summary"]] });
  const metadata = log.log_metadata && Object.keys(log.log_metadata).length ? JSON.stringify(log.log_metadata, null, 2) : null;
  if (pages.page === "delete") {
    return (
      <View>
        <SheetHeader title="Delete this log entry?" onBack={pages.back} onClose={() => close()} testID="log-delete" />
        <View style={st.body}>
          <Text>This action cannot be undone. This will permanently delete the log entry.</Text>
          <Button label="Delete" kind="destructive" feelAs="delete" onPress={() => close(() => void remove.run())} testID="log-delete-confirm" />
          <Button label="Cancel" kind="ghost" onPress={pages.back} testID="log-delete-cancel" />
        </View>
      </View>
    );
  }
  return (
    <View>
      <SheetHeader title="Log details" onClose={() => close()} testID="log" />
      <ScrollView contentContainerStyle={st.body}>
        <Text variant="caption" tone="muted">
          {dateTime(log.created_at)}
        </Text>
        <View style={st.pills}>
          <Pill label={log.level} />
          <Pill label={log.status.replace("_", " ")} tone={log.status === "FAILED" ? "danger" : log.status === "SUCCESS" ? "success" : "brand"} />
          <Pill label={log.source || "System"} />
        </View>
        {typeof log.log_metadata?.task_name === "string" ? (
          <Text variant="caption" tone="muted" style={st.mono}>
            {log.log_metadata.task_name}
          </Text>
        ) : null}
        <View style={[st.box, { backgroundColor: colors.muted }]}>
          <Text variant="small" selectable testID="log-message">
            {log.message}
          </Text>
        </View>
        {metadata ? (
          <>
            <Text variant="label">Metadata</Text>
            <ScrollView horizontal style={[st.box, { backgroundColor: colors.muted }]} contentContainerStyle={st.code}>
              <Text variant="caption" selectable style={st.mono} testID="log-metadata">
                {metadata}
              </Text>
            </ScrollView>
          </>
        ) : null}
        <Button label="Delete" kind="destructive" icon="delete" onPress={() => pages.push("delete")} testID="log-delete-open" />
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: space[4], gap: space[3] },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: space[1] },
  box: { borderRadius: radius.md, padding: space[3] },
  code: { padding: space[3] },
  mono: { fontFamily: "monospace" },
}));
