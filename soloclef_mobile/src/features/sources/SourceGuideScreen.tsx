// The source guide (plan §2.2, the web's source-guide.tsx): what one source
// covers, written by the server (kept 5 minutes), with Open document and
// Remove from notebook. Reached from a source's title or its menu.
import { router } from "expo-router";
import { ScrollView, View } from "react-native";

import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/IconButton";
import { useReadingWidth } from "../../ui/layout";
import { Markdown } from "../../ui/markdown/Markdown";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, space } from "../../ui/theme/tokens";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { openSheet } from "../sheets/catalog";
import { useNextcloudRefreshable, useNotebookSources, useSourceGuide, useSourceScope } from "./sourceQueries";

export function SourceGuideScreen({ notebookId, sourceId }: { notebookId: number; sourceId: number }) {
  const st = useStyles();
  const { colors } = useTheme();
  const reading = useReadingWidth();
  const scope = useSourceScope(notebookId);
  const sources = useNotebookSources(scope);
  const refreshable = useNextcloudRefreshable(scope);
  const source = sources.data?.find((s) => s.id === sourceId) ?? null;
  const guide = useSourceGuide(scope, source?.kind === "document" ? sourceId : null);
  const slow = useDelayedFlag(guide.isPending || sources.isPending);
  const title = source?.title ?? (sources.isPending ? "" : "Source");

  const openDocument = () => {
    if (!source) return;
    router.push({ pathname: "/notebook/[id]/document/[documentId]", params: { id: String(notebookId), documentId: String(source.target_id), title: source.title } });
  };

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-notebook-source">
      <Header
        title={title || "Source guide"}
        subtitle="Source guide"
        right={source && scope ? <IconButton icon="ellipsis" label="More actions" onPress={() => openSheet("source-menu", { scope, source, nextcloudConnectorId: refreshable.data?.[source.target_id] })} testID="source-guide-menu" /> : undefined}
      />
      <ScrollView contentContainerStyle={[st.body, reading]}>
        {!source && !sources.isPending ? (
          <Text tone="muted">This source is no longer in the notebook.</Text>
        ) : source?.kind === "folder" ? (
          <Text tone="muted">A folder has no guide; open one of its files instead.</Text>
        ) : guide.isPending ? (
          slow ? (
            <View accessibilityState={{ busy: true }} testID="source-guide-loading">
              <Text tone="muted">Writing the guide…</Text>
            </View>
          ) : null
        ) : guide.data?.summary ? (
          <Markdown text={guide.data.summary} testID="source-guide-summary" />
        ) : guide.error ? (
          <View style={st.notice}>
            <Icon name="warning" size={18} color={colors.warningText} />
            <Text tone="muted" style={st.noticeText}>
              Couldn’t load the guide. {guide.error.message}
            </Text>
            <Button small kind="secondary" label="Try again" onPress={() => void guide.refetch()} testID="source-guide-retry" />
          </View>
        ) : (
          <View style={st.notice} testID="source-guide-unavailable">
            <Icon name="warning" size={18} color={colors.warningText} />
            <Text tone="muted" style={st.noticeText}>
              No guide for this source yet. It is written once the source is indexed.
            </Text>
          </View>
        )}
        {source?.kind === "document" ? <Button kind="secondary" icon="document" label="Open document" onPress={openDocument} testID="source-guide-open-document" style={st.open} /> : null}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: gutter, gap: space[4] },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  noticeText: { flex: 1 },
  open: { alignSelf: "flex-start" },
}));
