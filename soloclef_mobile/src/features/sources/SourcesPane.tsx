// The Sources pane (plan §2.2, the web's sources-panel.tsx): Add sources,
// Search the web for new sources (the Research page), what is uploading,
// Select all, and a row per source with its indexing status, its … menu and
// its switch. A switch shows at once and goes through the outbox; the list is
// read every 5 s while a source is being indexed (notebookQueries.ts) and
// again whenever an upload of this notebook's lands.
import { router } from "expo-router";
import { useCallback } from "react";
import { FlatList, Pressable, View } from "react-native";

import type { NotebookSource } from "../../lib/api/models";
import { useOnLinked } from "../../lib/uploads/useUploads";
import { Button } from "../../ui/Button";
import { Checkbox } from "../../ui/Checkbox";
import { Icon } from "../../ui/Icon";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space, TOUCH } from "../../ui/theme/tokens";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { openSheet } from "../sheets/catalog";
import { nextSelectAllValue, selectAllChecked, selectAllState } from "./sourceSelection";
import { useNextcloudRefreshable, useSourceMutations, useSourceScope } from "./sourceQueries";
import { SourceRow } from "./SourceRow";
import { UploadRows } from "./uploads/UploadRows";

export function SourcesPane({ notebookId, sources, loading }: { notebookId: number; sources: NotebookSource[] | undefined; loading: boolean }) {
  const st = useStyles();
  const { colors } = useTheme();
  const scope = useSourceScope(notebookId);
  const { toggle, refresh } = useSourceMutations(scope);
  const refreshable = useNextcloudRefreshable(scope);
  const list = sources ?? [];
  const allState = selectAllState(list);
  const slow = useDelayedFlag(loading);

  useOnLinked(
    useCallback(
      (linked: number) => {
        if (linked === notebookId) refresh();
      },
      [notebookId, refresh],
    ),
  );

  const openResearch = () => router.push({ pathname: "/notebook/[id]/research", params: { id: String(notebookId) } });

  return (
    <View style={st.fill} testID="pane-sources">
      <FlatList
        data={list}
        keyExtractor={(s) => String(s.id)}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View>
            <View style={st.top}>
              <Button kind="outline" icon="plus" label="Add sources" onPress={() => openSheet("add-sources", { notebookId })} testID="sources-add" style={st.add} />
              <Pressable onPress={openResearch} accessibilityRole="button" accessibilityLabel="Search the web for new sources" testID="sources-research" style={({ pressed }) => [st.research, pressed && { backgroundColor: colors.muted }]}>
                <Icon name="search" size={18} color={colors.mutedFg} />
                <Text tone="muted" style={st.researchText} numberOfLines={1}>
                  Search the web for new sources
                </Text>
                <Icon name="forward" size={18} color={colors.mutedFg} />
              </Pressable>
            </View>
            <UploadRows notebookId={notebookId} />
            {list.length > 0 ? (
              <View style={st.selectAll}>
                <Text variant="small" tone="muted" style={st.count} testID="sources-count">
                  {list.length === 1 ? "1 source" : `${list.length} sources`}
                </Text>
                <Checkbox checked={selectAllChecked(allState)} onChange={() => toggle("all", nextSelectAllValue(allState))} label="Select all" detail="Use every source in chat" testID="sources-select-all" style={st.selectAllBox} />
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <SourceRow
            source={item}
            onToggle={(enabled) => toggle(item.id, enabled)}
            onOpen={() => router.push({ pathname: "/notebook/[id]/source/[sourceId]", params: { id: String(notebookId), sourceId: String(item.id) } })}
            onMenu={() => scope && openSheet("source-menu", { scope, source: item, nextcloudConnectorId: item.kind === "document" ? refreshable.data?.[item.target_id] : undefined })}
          />
        )}
        ListEmptyComponent={
          loading ? (
            slow ? (
              <Text tone="muted" style={st.empty} accessibilityState={{ busy: true }}>
                Loading sources…
              </Text>
            ) : null
          ) : (
            <View style={st.empty} testID="sources-empty">
              <Icon name="document" size={32} color={colors.mutedFg} />
              <Text variant="subheading">Saved sources will appear here</Text>
              <Text tone="muted" style={st.emptyText}>
                Add files, websites, or more. Then ask questions or create things based on these sources.
              </Text>
              <Button kind="secondary" icon="upload" label="Add a file" onPress={() => openSheet("add-sources", { notebookId })} testID="sources-empty-add" />
            </View>
          )
        }
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  top: { paddingHorizontal: gutter, paddingVertical: space[2], gap: space[2] },
  add: { alignSelf: "stretch", borderRadius: radius.pill },
  research: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: TOUCH, paddingHorizontal: space[3], borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
  researchText: { flex: 1 },
  selectAll: { flexDirection: "row", alignItems: "center", paddingLeft: gutter, borderBottomWidth: 1, borderBottomColor: c.border },
  count: { flex: 1 },
  selectAllBox: { flex: 2, paddingLeft: 0 },
  empty: { padding: gutter, paddingTop: space[8], gap: space[2], alignItems: "center" },
  emptyText: { textAlign: "center" },
}));
