// A document (plan §2.2, the web's document-viewer-panel.tsx): Reading (its
// Markdown drawn natively), Source (the Markdown as text, which is also what
// the web shows for a document too big for its editor), and Original when
// the server keeps the file: an image inline, a PDF in the PDF page (spike
// S6), anything else through Download original and the share sheet (Open
// in…). Versions (files from a synced folder) with restore are a sheet. An
// original still being prepared is checked every 2 s, as on the web.
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";

import { api } from "../../../lib/api/instance";
import { accountKey } from "../../../lib/api/queryKeys";
import { formatBytes, extensionLabel } from "../../../lib/files/bytes";
import { downloadAndShare } from "../../../lib/files/download";
import { Button } from "../../../ui/Button";
import { Header } from "../../../ui/Header";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { useReadingWidth } from "../../../ui/layout";
import { Markdown } from "../../../ui/markdown/Markdown";
import { ReadingScroll } from "../../../ui/ReadingScroll";
import { MONO } from "../../../ui/markdown/styles";
import { ProgressBar } from "../../../ui/ProgressBar";
import { Screen } from "../../../ui/Screen";
import { Segmented } from "../../../ui/Segmented";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../../ui/theme/tokens";
import { useToast } from "../../../ui/Toast";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { openSheet } from "../../sheets/catalog";
import { useAccountScope } from "../../settings/account";
import { type DocumentViewManifest, sourcesApi } from "../api";
import { documentTypeLabel } from "../documentTypes";

/** An original still being prepared is checked every 2 s (`2000` ms), as on the web. docs/limits.md, "Polling". */
export const MANIFEST_POLL_MS = 2000;

/** Documents whose history the server keeps (the web's VERSION_DOCUMENT_TYPES). */
export const VERSION_DOCUMENT_TYPES: ReadonlySet<string> = new Set(["LOCAL_FOLDER_FILE", "OBSIDIAN_CONNECTOR"]);

export const isVersionableType = (type: string | null | undefined) => !!type && VERSION_DOCUMENT_TYPES.has(type);

type Tab = "reading" | "source" | "original";

const preparing = (m: DocumentViewManifest | undefined) => m?.presentation === "missing_original" && (m.status === "pending" || m.status === "processing");

export function DocumentScreen({ notebookId, documentId, title: givenTitle }: { notebookId: number; documentId: number; title?: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  const reading = useReadingWidth();
  const toast = useToast();
  const { accountId } = useAccountScope();
  const ready = !!accountId;
  const manifest = useQuery({
    queryKey: accountKey(accountId ?? "-", "document", documentId, "manifest"),
    queryFn: () => sourcesApi.viewManifest(documentId),
    enabled: ready,
    staleTime: 30_000,
    refetchInterval: (q) => (preparing(q.state.data as DocumentViewManifest | undefined) ? MANIFEST_POLL_MS : false),
  });
  const content = useQuery({
    queryKey: accountKey(accountId ?? "-", "document", documentId, "content"),
    queryFn: () => sourcesApi.content(documentId),
    enabled: ready,
    staleTime: 30_000,
  });
  const m = manifest.data;
  const file = m?.file ?? null;
  const [tab, setTab] = useState<Tab | null>(null);
  const [headers, setHeaders] = useState<Record<string, string> | null>(null);
  const [downloading, setDownloading] = useState<number | null>(null);
  const isImage = !!file && /^image\//.test(file.mime_type);
  const isPdf = !!file && file.mime_type === "application/pdf";
  const hasOriginal = !!m && m.presentation !== "text";
  // As the web opens it: the original when there is one (or the line saying it is being prepared or gone), else the text.
  const shown: Tab = tab ?? (m && m.presentation !== "text" ? "original" : content.data?.viewer_mode === "monaco" ? "source" : "reading");
  const slow = useDelayedFlag(manifest.isPending || content.isPending);
  const title = m?.title ?? givenTitle ?? (manifest.isPending ? "" : "Document");

  useEffect(() => {
    if (!isImage) return;
    let alive = true;
    api.authHeaders().then((h) => alive && setHeaders(h));
    return () => {
      alive = false;
    };
  }, [isImage]);

  const download = () => {
    if (!file) return;
    setDownloading(0);
    downloadAndShare(sourcesApi.originalPath(documentId), file.filename, file.mime_type, (got, total) => setDownloading(total > 0 ? (got / total) * 100 : 0))
      .catch((error: Error) => toast(error.message || "Couldn't download the file.", { error: true }))
      .finally(() => setDownloading(null));
  };

  const options: { value: Tab; label: string; testID: string }[] = [
    { value: "reading", label: "Reading", testID: "document-tab-reading" },
    { value: "source", label: "Source", testID: "document-tab-source" },
    ...(hasOriginal ? [{ value: "original" as const, label: "Original", testID: "document-tab-original" }] : []),
  ];

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-notebook-document">
      <Header
        title={title}
        subtitle={m ? [documentTypeLabel(m.document_type), file ? extensionLabel(file.filename) : null].filter(Boolean).join(" · ") : undefined}
        right={
          <>
            {isVersionableType(m?.document_type) ? (
              <IconButton icon="clock" label="Versions" onPress={() => accountId && openSheet("document-versions", { accountId, documentId, title: m?.title ?? title, onRestored: () => void content.refetch() })} testID="document-versions" />
            ) : null}
            {file ? <IconButton icon="save" label="Download original" onPress={download} disabled={downloading !== null} testID="document-download" /> : null}
          </>
        }
      />
      {downloading !== null ? <ProgressBar value={downloading} label="Downloading the original" style={st.downloadBar} testID="document-download-progress" /> : null}
      <Segmented value={shown} onChange={setTab} label="Document views" options={options} style={st.tabs} testID="document-tabs" />
      {shown === "original" ? (
        <ScrollView contentContainerStyle={[st.body, reading]}>
          {manifest.error ? (
            <Problem message={manifest.error.message} onRetry={() => void manifest.refetch()} testID="document-manifest-error" />
          ) : m?.presentation === "missing_original" ? (
            <Text tone="muted" testID="document-missing-original">
              {preparing(m) ? "The original file is still being prepared." : "The original file is unavailable. Re-upload this document to preview it."}
            </Text>
          ) : file ? (
            <>
              <View style={st.fileCard}>
                <Icon name={isImage ? "fileImage" : isPdf ? "document" : "file"} size={22} color={colors.mutedFg} />
                <View style={st.fileText}>
                  <Text variant="label" numberOfLines={2}>
                    {file.filename}
                  </Text>
                  <Text variant="caption" tone="muted">
                    {[extensionLabel(file.filename), formatBytes(file.size_bytes)].join(" · ")}
                  </Text>
                </View>
              </View>
              {isImage && headers ? <Image source={{ uri: sourcesApi.absolute(file.content_url), headers }} style={st.image} contentFit="contain" accessibilityLabel={file.filename} cachePolicy="disk" testID="document-image" /> : null}
              {isPdf ? (
                <Button icon="document" label="Open PDF" onPress={() => router.push({ pathname: "/notebook/[id]/pdf/[documentId]", params: { id: String(notebookId), documentId: String(documentId) } })} testID="document-open-pdf" />
              ) : null}
              <Button kind="secondary" icon="save" label={isPdf || isImage ? "Download original" : "Download and open in…"} onPress={download} busy={downloading !== null} testID="document-download-button" />
              {!isPdf && !isImage ? (
                <Text variant="caption" tone="muted">
                  This file type has no preview here; another app on your phone can open it.
                </Text>
              ) : null}
            </>
          ) : slow ? (
            <Text tone="muted">Loading…</Text>
          ) : null}
        </ScrollView>
      ) : content.isPending ? (
        slow ? (
          <Text tone="muted" style={st.body} accessibilityState={{ busy: true }} testID="document-loading">
            Loading…
          </Text>
        ) : null
      ) : content.error ? (
        <View style={st.body}>
          <Problem message={content.error.message} onRetry={() => void content.refetch()} testID="document-content-error" />
        </View>
      ) : shown === "reading" ? (
        <ReadingScroll contentContainerStyle={[st.body, reading]} testID="document-reading-scroll">
          {content.data?.viewer_mode === "monaco" ? (
            <Text variant="caption" tone="muted" testID="document-too-big">
              This document is too long to draw as a page; here is its source.
            </Text>
          ) : null}
          {content.data?.viewer_mode === "monaco" ? <SourceText text={content.data.source_markdown} /> : <Markdown text={content.data?.source_markdown ?? ""} testID="document-reading" />}
        </ReadingScroll>
      ) : (
        <ScrollView contentContainerStyle={[st.body, reading]}>
          <SourceText text={content.data?.source_markdown ?? ""} />
        </ScrollView>
      )}
    </Screen>
  );
}

function SourceText({ text }: { text: string }) {
  const st = useStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <Text variant="small" style={st.mono} selectable testID="document-source">
        {text || "(empty)"}
      </Text>
    </ScrollView>
  );
}

function Problem({ message, onRetry, testID }: { message: string; onRetry: () => void; testID: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <View style={st.problem} testID={testID}>
      <Icon name="unknownFile" size={28} color={colors.mutedFg} />
      <Text tone="muted" style={st.problemText}>
        {message || "Document unavailable"}
      </Text>
      <Button small kind="secondary" label="Try again" onPress={onRetry} testID={`${testID}-retry`} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  tabs: { marginHorizontal: gutter, marginVertical: space[2] },
  body: { padding: gutter, gap: space[3] },
  downloadBar: { marginHorizontal: gutter, marginTop: space[2] },
  fileCard: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[3], borderRadius: radius.md, backgroundColor: c.panel },
  fileText: { flex: 1, minWidth: 0 },
  image: { width: "100%", aspectRatio: 1, borderRadius: radius.md, backgroundColor: c.muted },
  mono: { fontFamily: MONO, lineHeight: 20 },
  problem: { alignItems: "center", gap: space[2], padding: space[6] },
  problemText: { textAlign: "center" },
}));
