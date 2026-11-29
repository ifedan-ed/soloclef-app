// The card for the chat's add_sources tool: which papers and pages the
// assistant added to the notebook's sources, each row opening its source,
// and what was not added and why. Labels only (UI text minimal): the title,
// and one or two words for its state.
//
// The Sources list is read again when the card first shows a finished call,
// so the new sources are there when the person switches to Sources: with the
// change stream connected its `documents` notice would also do it, but the
// notice says a document changed, not that the notebook gained a source, and
// without the stream the list polls only while one is indexing.
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect } from "react";
import { Pressable, View } from "react-native";

import type { AddSourcesItem, AddSourcesResult } from "../../../lib/chat/addSources";
import { addedTitle, itemName, itemState } from "../../../lib/chat/addSources";
import { Icon } from "../../../ui/Icon";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { notebookKey } from "../../notebooks/notebook/notebookQueries";
import { useAccountScope } from "../../settings/account";
import { CardDivider, CardFrame, CardHead } from "./CardFrame";

export function AddSourcesCard({ result }: { result: AddSourcesResult }) {
  const st = useStyles();
  const queryClient = useQueryClient();
  const { accountId } = useAccountScope();
  const notebookId = result.notebookId;
  useEffect(() => {
    if (!accountId) return;
    const scope = { accountId, notebookId, focused: false };
    // The sources, and the notebook itself (its source count).
    void queryClient.invalidateQueries({ queryKey: notebookKey(scope, "sources") });
    void queryClient.invalidateQueries({ queryKey: notebookKey(scope), exact: true });
  }, [accountId, notebookId, queryClient]);
  return (
    <CardFrame testID="tool-add-sources">
      <CardHead icon="sourceIn" title={addedTitle(result)} testID="tool-add-sources-head" />
      {result.items.length ? <CardDivider /> : null}
      <View style={st.rows}>
        {result.items.map((item, index) => (
          <Row key={`${item.documentId ?? item.ref ?? "row"}-${index}`} item={item} notebookId={notebookId} index={index} />
        ))}
      </View>
    </CardFrame>
  );
}

function Row({ item, notebookId, index }: { item: AddSourcesItem; notebookId: number; index: number }) {
  const st = useStyles();
  const { colors } = useTheme();
  const name = itemName(item);
  const state = itemState(item);
  const failed = item.status === "not_added";
  const opens = !failed && item.documentId !== null;
  const body = (
    <View style={st.row}>
      <Icon name={failed ? "circleX" : item.reading ? "clock" : "circleCheck"} size={16} color={failed ? colors.dangerText : colors.mutedFg} />
      <View style={st.texts}>
        <Text variant="small" numberOfLines={2} testID={`tool-add-sources-name-${index}`}>
          {name}
        </Text>
        <Text variant="caption" tone={failed ? "danger" : "muted"} numberOfLines={3} testID={`tool-add-sources-state-${index}`}>
          {state}
        </Text>
      </View>
      {opens ? <Icon name="forward" size={16} color={colors.mutedFg} /> : null}
    </View>
  );
  if (!opens) return <View testID={`tool-add-sources-row-${index}`}>{body}</View>;
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/notebook/[id]/document/[documentId]", params: { id: String(notebookId), documentId: String(item.documentId), title: name } })}
      accessibilityRole="link"
      accessibilityLabel={`Open ${name}, ${state}`}
      testID={`tool-add-sources-row-${index}`}
    >
      {body}
    </Pressable>
  );
}

const useStyles = makeStyles(() => ({
  rows: { paddingHorizontal: space[4], paddingVertical: space[2] },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 44, paddingVertical: space[1] },
  texts: { flex: 1, minWidth: 0, gap: 2 },
}));
