// An open Studio output (plan §2.5), the web's output-view.tsx on a phone:
// "Studio › Kind" with Back, the title, "View prompt and N sources", the
// viewer for its kind (lib/studio/manifest.ts decides which), and
// "Made with <model>" at the foot ("(fallback)" when the fallback model made
// it), the website's words for it (its output menu's; left out 2026-10-10,
// back 2026-10-11: the owner's call). In the header: Share publicly (those
// the server lets be shared), Keep offline, and the output's menu. Explain from
// any viewer goes back to the notebook's chat (explainStore.ts). An output
// kept offline opens from its kept copy when the server can't be reached.
import { useRef, useState } from "react";
import { Platform, ScrollView, useWindowDimensions, View } from "react-native";
import { captureRef } from "react-native-view-shot";

import type { StudioOutput } from "../../lib/api/models";
import { filesAvailable } from "../../lib/files/fs";
import { keepOffline, keptItem, removeKept, useIsKept } from "../../lib/files/kept";
import { isInFlight, isStudioKind } from "../../lib/studio/catalog";
import { KIND_LABELS, WORDS } from "../../lib/studio/labels";
import { type ArtifactManifest, primaryFile, resolvePresentation } from "../../lib/studio/manifest";
import { goBack } from "../../ui/Header";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/IconButton";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { outputStatus } from "../notebooks/working/fromOutputs";
import { openSheet } from "../sheets/catalog";
import { askInChat } from "./explainStore";
import { type StudioScope, useManifest, useOutputView, useStudioOutput, useStudioScope } from "./queries";
import { AudioViewer } from "./viewers/AudioViewer";
import { DocumentViewer, openArtifactFile } from "./viewers/DocumentViewer";
import { PdfOutputViewer } from "./viewers/PdfOutputViewer";
import { TableViewer } from "./viewers/TableViewer";
import { FlashcardsViewer } from "./viewers/FlashcardsViewer";
import { ImageViewer } from "./viewers/ImageViewer";
import { MindMapViewer } from "./viewers/MindMapViewer";
import { QuizViewer } from "./viewers/QuizViewer";
import { ReportViewer } from "./viewers/ReportViewer";
import { VideoViewer } from "./viewers/VideoViewer";

export function OutputScreen({ notebookId, outputId }: { notebookId: number; outputId: number }) {
  const st = useStyles();
  const { scope } = useStudioScope(notebookId);
  const { output, loading, failed, retry } = useStudioOutput(notebookId, outputId);
  const manifestQuery = useManifest(scope, output?.artifact_id);
  const kept = useIsKept(output?.artifact_id);
  // Offline, or the server gone: the kept copy's manifest.
  const manifest: ArtifactManifest | null = manifestQuery.data ?? (output?.artifact_id && kept ? (keptItem(output.artifact_id)?.manifest ?? null) : null);
  const slow = useDelayedFlag(loading || (!!output?.artifact_id && manifestQuery.isPending && !manifest));
  const kindLabel = output ? (KIND_LABELS[output.kind] ?? output.kind) : "";

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-output">
      <View style={st.header}>
        <IconButton icon="back" label={WORDS.back} onPress={goBack} testID="output-back" />
        <View style={st.crumbs} accessibilityRole="header" accessible accessibilityLabel={`Studio, ${kindLabel}`}>
          <Text variant="small" tone="muted" numberOfLines={1}>
            Studio{kindLabel ? " › " : ""}
            <Text variant="small">{kindLabel}</Text>
          </Text>
        </View>
        {output && scope ? <HeaderActions scope={scope} notebookId={notebookId} output={output} manifest={manifest} kept={kept} /> : null}
      </View>
      {output && scope ? (
        // A manifest that failed, or whose read is held until the phone is back online, says so with Try again (never "Loading…" for ever).
        <Body scope={scope} notebookId={notebookId} output={output} manifest={manifest} manifestError={(manifestQuery.isError || manifestQuery.isPaused) && !manifest} retry={() => void manifestQuery.refetch()} />
      ) : (
        // The notebook's outputs not read (failed, or held until the phone is back online, with none kept): Try again, never "Loading…" for ever.
        <View style={st.centre} testID="output-missing">
          {slow && !failed ? <Text tone="muted">{WORDS.loading}</Text> : null}
          {failed || (!loading && !output) ? (
            <>
              <Text tone="danger">{WORDS.open_failed}</Text>
              <Text variant="small" tone="brand" onPress={retry} accessibilityRole="button" testID="output-missing-retry">
                {WORDS.try_again}
              </Text>
            </>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

function HeaderActions({ scope, notebookId, output, manifest, kept }: { scope: StudioScope; notebookId: number; output: StudioOutput; manifest: ArtifactManifest | null; kept: boolean }) {
  const toast = useToast();
  const [keeping, setKeeping] = useState<number | null>(null);
  const ready = output.status === "ready";
  const keep = async () => {
    if (!manifest || keeping !== null) return;
    if (kept) {
      await removeKept(manifest.artifact_id).catch(() => {});
      toast("Removed from this phone.");
      return;
    }
    setKeeping(0);
    try {
      const item = await keepOffline({ outputId: output.id, notebookId, title: output.title, kind: output.kind }, manifest, (f) => setKeeping(Math.round(f * 100)));
      toast(`Kept on this phone (${formatBytes(item.bytes)}).`);
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't keep it on this phone.", { error: true });
    } finally {
      setKeeping(null);
    }
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {ready ? <IconButton icon="globe" label={WORDS.share_output} onPress={() => openSheet("share-output", { notebookId, outputId: output.id })} testID="output-share" /> : null}
      {ready && manifest && filesAvailable() ? <IconButton icon={kept ? "kept" : "keep"} label={keeping !== null ? `Keeping offline, ${keeping}%` : kept ? "Kept offline. Remove from this phone" : "Keep offline"} selected={kept} disabled={keeping !== null} onPress={() => void keep()} testID="output-keep" /> : null}
      <IconButton icon="ellipsis" label={WORDS.more_actions} onPress={() => openSheet("output-menu", { notebookId, outputId: output.id, keep: () => void keep() })} testID="output-menu-open" />
    </View>
  );
}

/** From 768 pt wide a reading viewer (a report, a deck, the quiz, the player) keeps to a 760 pt column. docs/limits.md, "Studio". */
export const READING_COLUMN_FROM = 768;
export const READING_COLUMN_PT = 760;

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function Body({ scope, notebookId, output, manifest, manifestError, retry }: { scope: StudioScope; notebookId: number; output: StudioOutput; manifest: ArtifactManifest | null; manifestError: boolean; retry: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const view = useOutputView(scope, output.id);
  const [details, setDetails] = useState(false);
  const canvas = useRef<View>(null);
  const explain = (message: string) => askInChat(notebookId, message);
  const sourceCount = view.data?.sources.length ?? output.source_count;
  const madeWith = output.generated_by?.model ? (output.generated_by.fallback ? WORDS.made_with_fallback(String(output.generated_by.model)) : WORDS.made_with(String(output.generated_by.model))) : null;

  const share = async () => {
    const file = primaryFile(manifest);
    if (!manifest || !file) return;
    try {
      await openArtifactFile(manifest, file);
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't share this file.", { error: true });
    }
  };

  // On an iPad (or a phone on its side) text reads in a column; pictures, maps and pages use the width.
  const { width } = useWindowDimensions();
  const presentationKind = manifest ? resolvePresentation(manifest).kind : null;
  const column = width >= READING_COLUMN_FROM && !(presentationKind === "mindmap" || presentationKind === "image" || presentationKind === "interactive" || presentationKind === "video");
  let viewer: React.ReactNode = null;
  if (output.status !== "ready") {
    viewer = (
      <View style={st.centre} testID="output-not-ready">
        <Text tone={output.status === "failed" ? "danger" : "muted"} accessibilityLiveRegion="polite">
          {outputStatus(output)}
        </Text>
        {isInFlight(output.status) ? (
          <Text variant="caption" tone="muted">
            It opens here when it is ready.
          </Text>
        ) : null}
      </View>
    );
  } else if (!output.artifact_id) {
    // Ready, but with nothing to show (an old output whose file is gone): say so rather than wait.
    viewer = (
      <View style={st.centre} testID="output-no-artifact">
        <Text tone="danger">{WORDS.open_failed}</Text>
      </View>
    );
  } else if (!manifest) {
    viewer = (
      <View style={st.centre} testID="output-manifest-wait">
        {manifestError ? (
          <>
            <Text tone="danger">{WORDS.open_failed}</Text>
            <Text variant="small" tone="brand" onPress={retry} accessibilityRole="button" testID="output-retry">
              {WORDS.try_again}
            </Text>
          </>
        ) : (
          <Text tone="muted">{WORDS.loading}</Text>
        )}
      </View>
    );
  } else {
    const presentation = resolvePresentation(manifest);
    const kind = isStudioKind(output.kind) ? output.kind : null;
    if (kind === "report" && presentation.kind !== "flashcards" && presentation.kind !== "quiz" && presentation.kind !== "mindmap") {
      viewer = <ReportViewer scope={scope} notebookId={notebookId} output={output} manifest={manifest} onExplain={explain} />;
    } else if (presentation.kind === "audio") {
      viewer = <AudioViewer notebookId={notebookId} outputId={output.id} manifest={manifest} file={presentation.file} title={output.title} durationSeconds={output.duration_seconds ?? null} />;
    } else if (presentation.kind === "video") {
      viewer = <VideoViewer manifest={manifest} file={presentation.file} title={output.title} />;
    } else if (presentation.kind === "flashcards") {
      viewer = <FlashcardsViewer scope={scope} manifest={manifest} onExplain={explain} />;
    } else if (presentation.kind === "quiz") {
      viewer = <QuizViewer scope={scope} manifest={manifest} onExplain={explain} />;
    } else if (presentation.kind === "mindmap") {
      viewer = <MindMapViewer manifest={manifest} onExplain={explain} canvasRef={canvas} onCapture={() => (Platform.OS === "web" ? Promise.resolve(null) : captureRef(canvas, { format: "png", quality: 1, result: "tmpfile" }))} />;
    } else if (presentation.kind === "image") {
      viewer = <ImageViewer manifest={manifest} file={presentation.file} title={output.title} onShare={() => void share()} />;
    } else if (presentation.kind === "interactive") {
      viewer = <ReportViewer scope={scope} notebookId={notebookId} output={output} manifest={manifest} onExplain={explain} />;
    } else if (presentation.kind === "pdf") {
      viewer = <PdfOutputViewer manifest={manifest} file={presentation.file} pdf={presentation.pdf} title={output.title} />;
    } else if (presentation.kind === "table") {
      viewer = <TableViewer manifest={manifest} file={presentation.file} />;
    } else {
      viewer = <DocumentViewer manifest={manifest} file={"file" in presentation ? presentation.file : undefined} />;
    }
  }

  return (
    <View style={st.fill}>
      <View style={[st.titleBlock, width >= READING_COLUMN_FROM && st.column]}>
        <Text variant="heading" accessibilityRole="header" testID="output-title">
          {output.title}
        </Text>
        <Text
          variant="caption"
          tone="muted"
          accessibilityRole="button"
          aria-expanded={details}
          accessibilityState={{ expanded: details }}
          onPress={() => setDetails((d) => !d)}
          style={[st.chip, { borderColor: colors.border }]}
          testID="output-details-toggle"
        >
          {WORDS.view_prompt(sourceCount)} {details ? "▴" : "▾"}
        </Text>
        {details ? (
          <ScrollView style={[st.details, { borderColor: colors.border, backgroundColor: colors.panel }]} nestedScrollEnabled testID="output-details">
            <Text variant="caption" tone="muted">
              {WORDS.prompt_title}
            </Text>
            <Text variant="small" testID="output-prompt">
              {view.data ? view.data.prompt || WORDS.no_prompt : WORDS.loading}
            </Text>
            <Text variant="caption" tone="muted" style={{ marginTop: space[2] }}>
              {WORDS.sources_title}
            </Text>
            {view.data?.sources.length ? (
              view.data.sources.map((s) => (
                <View key={s.id} style={st.sourceRow}>
                  <Icon name="document" size={14} color={colors.mutedFg} />
                  <Text variant="small" style={{ flex: 1 }}>
                    {s.title}
                  </Text>
                </View>
              ))
            ) : (
              <Text variant="small" tone="muted">
                {view.data ? WORDS.no_sources : WORDS.loading_sources}
              </Text>
            )}
          </ScrollView>
        ) : null}
      </View>
      <View style={[st.viewer, { borderTopColor: colors.border }]}>
        <View style={[st.fill, column && st.column]}>{viewer}</View>
      </View>
      {madeWith ? (
        <Text variant="caption" tone="muted" style={st.madeWith} testID="output-made-with">
          {madeWith}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: space[1], minHeight: 52, paddingHorizontal: space[1], borderBottomWidth: 1, borderBottomColor: c.border },
  crumbs: { flex: 1, minWidth: 0 },
  titleBlock: { paddingHorizontal: gutter, paddingTop: space[2], paddingBottom: space[3], gap: space[2] },
  chip: { alignSelf: "flex-start", borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space[3], paddingVertical: 6, overflow: "hidden" },
  details: { maxHeight: 220, borderWidth: 1, borderRadius: radius.md, padding: space[3] },
  sourceRow: { flexDirection: "row", alignItems: "center", gap: space[2], paddingVertical: 2 },
  viewer: { flex: 1, borderTopWidth: 1 },
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: gutter, gap: space[2] },
  madeWith: { paddingHorizontal: gutter, paddingVertical: space[2], textAlign: "center" },
  column: { width: "100%", maxWidth: READING_COLUMN_PT, alignSelf: "center" },
}));
