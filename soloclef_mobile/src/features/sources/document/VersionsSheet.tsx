// A document's versions (the web's version-history.tsx), for files the
// server keeps history of: the list (newest first, "2 hours ago"), one
// version's text with Copy, and Restore confirmed on a page of the same
// sheet. A restore snapshots the current text first, then reindexes; the
// document page reads again afterwards.
import * as Clipboard from "expo-clipboard";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { errorMessage } from "../../../lib/api/errors";
import { accountKey } from "../../../lib/api/queryKeys";
import { Button } from "../../../ui/Button";
import { ListRow } from "../../../ui/ListRow";
import { MONO } from "../../../ui/markdown/styles";
import { SheetHeader } from "../../../ui/sheets/Sheet";
import type { SheetContentProps } from "../../../ui/sheets/SheetHost";
import { useSheetPages } from "../../../ui/sheets/SheetPages";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { gutter, space } from "../../../ui/theme/tokens";
import { useToast } from "../../../ui/Toast";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { type DocumentVersionSummary, sourcesApi } from "../api";

export type VersionsProps = { accountId: string; documentId: number; title: string; onRestored?: () => void };

/** "Just now", "5 minutes ago", "3 hours ago", else the date (the web's formatRelativeTime). */
export function relativeTime(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const diffMin = Math.floor((now - then) / 60_000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin} minute${diffMin !== 1 ? "s" : ""} ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hour${diffHr !== 1 ? "s" : ""} ago`;
  return new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function VersionsSheet({ props, close }: SheetContentProps<VersionsProps>) {
  const { accountId, documentId, title, onRestored } = props;
  const versionsKey = accountKey(accountId, "document", documentId, "versions");
  const st = useStyles();
  const toast = useToast();
  const queryClient = useQueryClient();
  const pages = useSheetPages<"list" | "version" | "restore">("list");
  const [selected, setSelected] = useState<DocumentVersionSummary | null>(null);
  const [busy, setBusy] = useState(false);
  // Never kept on the phone: read fresh each time the sheet opens.
  const versions = useQuery({ queryKey: versionsKey, queryFn: () => sourcesApi.versions(documentId), staleTime: 0, gcTime: 0, meta: { noPersist: true } });
  const version = useQuery({
    queryKey: [...versionsKey, selected?.version_number ?? 0],
    queryFn: () => sourcesApi.version(documentId, selected!.version_number),
    enabled: selected !== null,
    staleTime: 5 * 60_000,
  });
  const text = version.data ? version.data.source_markdown || "" : version.error ? `Couldn’t load this version. ${errorMessage(version.error, "")}`.trim() : null;
  const slow = useDelayedFlag(versions.isPending);

  const open = (v: DocumentVersionSummary) => {
    setSelected(v);
    pages.push("version");
  };

  const restore = () => {
    if (!selected) return;
    setBusy(true);
    sourcesApi
      .restoreVersion(documentId, selected.version_number)
      .then(() =>
        close(() => {
          toast(`Restored version ${selected.version_number}.`);
          onRestored?.();
          void queryClient.invalidateQueries({ queryKey: versionsKey });
        }),
      )
      .catch((error) => toast(errorMessage(error, "Failed to restore version"), { error: true }))
      .finally(() => setBusy(false));
  };

  if (pages.page === "restore" && selected) {
    return (
      <View>
        <SheetHeader title="Restore this version?" onBack={pages.back} onClose={() => close()} testID="document-versions-restore" />
        <View style={st.pad}>
          <Text>
            The document’s text becomes version {selected.version_number}’s ({selected.created_at ? relativeTime(selected.created_at) : "undated"}). Today’s text is kept as a new version first, and the document is indexed again.
          </Text>
          <Button label="Restore" onPress={restore} busy={busy} feelAs="approve" testID="document-versions-restore-confirm" />
          <Button kind="ghost" label="Cancel" onPress={pages.back} disabled={busy} testID="document-versions-restore-cancel" />
        </View>
      </View>
    );
  }
  if (pages.page === "version" && selected) {
    return (
      <View style={st.fill}>
        <SheetHeader title={selected.title || `Version ${selected.version_number}`} onBack={pages.back} onClose={() => close()} testID="document-versions-version" />
        <View style={st.actions}>
          <Button small kind="outline" icon="copy" label="Copy" disabled={text === null} onPress={() => void Clipboard.setStringAsync(text ?? "").then(() => toast("Copied."))} testID="document-versions-copy" />
          <Button small kind="outline" icon="restore" label="Restore" disabled={text === null} onPress={() => pages.push("restore")} testID="document-versions-restore-open" />
        </View>
        <ScrollView style={st.fill} contentContainerStyle={st.pad}>
          {text === null ? (
            <Text tone="muted">Loading…</Text>
          ) : (
            <ScrollView horizontal>
              <Text variant="small" style={st.mono} selectable testID="document-versions-text">
                {text || "(empty)"}
              </Text>
            </ScrollView>
          )}
        </ScrollView>
      </View>
    );
  }
  return (
    <View style={st.fill}>
      <SheetHeader title={`Versions of ${title}`} onClose={() => close()} testID="document-versions" />
      <ScrollView>
        {versions.error ? (
          <View style={st.pad}>
            <Text tone="danger">{errorMessage(versions.error, "Failed to load version history")}</Text>
            <Button small kind="secondary" label="Try again" onPress={() => void versions.refetch()} testID="document-versions-retry" />
          </View>
        ) : versions.isPending ? (
          slow ? (
            <Text tone="muted" style={st.pad}>
              Loading…
            </Text>
          ) : null
        ) : versions.data.length === 0 ? (
          <View style={st.pad} testID="document-versions-none">
            <Text tone="muted">No version history available yet</Text>
            <Text variant="caption" tone="muted">
              Versions are created when file content changes
            </Text>
          </View>
        ) : (
          versions.data.map((v) => <ListRow key={v.version_number} icon="clock" label={v.created_at ? relativeTime(v.created_at) : `Version ${v.version_number}`} detail={v.title || undefined} onPress={() => open(v)} testID={`document-version-${v.version_number}`} />)
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  fill: { flex: 1, minHeight: 0 },
  pad: { padding: gutter, gap: space[3] },
  actions: { flexDirection: "row", gap: space[2], paddingHorizontal: gutter, paddingTop: space[2] },
  mono: { fontFamily: MONO, lineHeight: 20 },
}));
