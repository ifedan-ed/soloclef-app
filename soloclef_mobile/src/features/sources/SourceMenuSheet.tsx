// A source's … menu (the web's source-row.tsx menu): Source guide, Open
// document, Refresh from Nextcloud (for a file this person picked from
// Nextcloud; the row itself reports the outcome), and Remove from notebook,
// confirmed on a page of the same sheet (never a system alert).
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";

import type { NotebookSource } from "../../lib/api/models";
import { Button } from "../../ui/Button";
import { ListRow } from "../../ui/ListRow";
import { SheetHeader } from "../../ui/sheets/Sheet";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { sourcesApi } from "./api";
import { refreshFailure, refreshLabel, refreshOutcome, type RefreshState } from "./nextcloud/pickerSelection";
import { type Scope, useSourceMutations } from "./sourceQueries";

export type SourceMenuProps = { scope: Scope; source: NotebookSource; nextcloudConnectorId?: number };

export function SourceMenuSheet({ props, close }: SheetContentProps<SourceMenuProps>) {
  const { scope, source, nextcloudConnectorId } = props;
  const st = useStyles();
  const pages = useSheetPages<"menu" | "remove">("menu");
  const toast = useToast();
  const { remove } = useSourceMutations(scope);
  const [refreshing, setRefreshing] = useState<RefreshState>({ phase: "idle" });
  const isDocument = source.kind === "document";

  const refresh = async () => {
    if (!nextcloudConnectorId || refreshing.phase === "pending") return;
    setRefreshing({ phase: "pending" });
    try {
      setRefreshing(refreshOutcome((await sourcesApi.nextcloudRefresh(nextcloudConnectorId, source.target_id)).status));
    } catch (error) {
      setRefreshing(refreshFailure(error));
    }
  };

  if (pages.page === "remove") {
    return (
      <View>
        <SheetHeader title="Remove from notebook" onBack={pages.back} onClose={() => close()} testID="source-menu-remove" />
        <View style={st.confirm}>
          <Text>
            Remove “{source.title}” from this notebook? {isDocument ? "The document itself stays in your library." : "The folder and its files stay in your library."}
          </Text>
          <Button
            kind="destructive"
            label="Remove"
            feelAs="delete"
            testID="source-menu-remove-confirm"
            onPress={() =>
              close(() => {
                remove.mutate(source.id, { onError: () => toast("Couldn't update the sources.", { error: true }) });
              })
            }
          />
          <Button kind="ghost" label="Cancel" onPress={pages.back} testID="source-menu-remove-cancel" />
        </View>
      </View>
    );
  }
  return (
    <View>
      <SheetHeader title={source.title} onClose={() => close()} testID="source-menu" />
      <ScrollView>
        {isDocument ? (
          <ListRow
            icon="notebooks"
            label="Source guide"
            detail="What this source covers"
            testID="source-menu-guide"
            onPress={() => close(() => router.push({ pathname: "/notebook/[id]/source/[sourceId]", params: { id: String(scope.notebookId), sourceId: String(source.id) } }))}
          />
        ) : null}
        {isDocument ? (
          <ListRow
            icon="document"
            label="Open document"
            detail="Reading view, source and the original file"
            testID="source-menu-document"
            onPress={() => close(() => router.push({ pathname: "/notebook/[id]/document/[documentId]", params: { id: String(scope.notebookId), documentId: String(source.target_id), title: source.title } }))}
          />
        ) : null}
        {isDocument && nextcloudConnectorId ? (
          <ListRow icon="refresh" label={refreshLabel(refreshing)} detail={refreshing.phase === "idle" ? "Reads the file again if it changed in Nextcloud" : undefined} chevron={false} testID="source-menu-nextcloud-refresh" onPress={() => void refresh()} />
        ) : null}
        <ListRow icon="delete" label="Remove from notebook" danger testID="source-menu-remove-open" onPress={() => pages.push("remove")} />
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  confirm: { padding: gutter, gap: space[3] },
}));
