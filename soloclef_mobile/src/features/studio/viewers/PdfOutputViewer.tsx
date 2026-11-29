// A PDF output, a slide deck or a Word document, its pages in the app's PDF
// view (modules/pdf-view: PDFKit on the iPhone, PdfRenderer on Android), as
// the website shows it (features/file-viewers PdfFileViewer for a PDF, and
// features/artifacts PdfPreviewViewer for Word and PowerPoint, through the
// manifest's PDF preview). "Page N of M" as it scrolls; Pages or Text when
// the output has a Markdown text; Open in… and Share for the file itself
// (DocumentViewer.tsx's buttons). The file is the kept copy or a download
// into the automatic file cache (artifactFiles.ts). The pages sit inside the
// screen's side margins, as the buttons above them do: drawn edge to edge,
// a slide deck's dark pages ran into the glass (iPhone simulator,
// 2026-11-12). The view fits each page to its width, so the margin only
// narrows the pages, keeping their shape.
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { PdfView } from "../../../../modules/pdf-view";
import { WORDS } from "../../../lib/studio/labels";
import { type ArtifactFile, type ArtifactManifest, fileTypeLabel } from "../../../lib/studio/manifest";
import { Button } from "../../../ui/Button";
import { Markdown } from "../../../ui/markdown/Markdown";
import { Segmented } from "../../../ui/Segmented";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { gutter, space } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { artifactFileUri, useArtifactFile } from "./artifactFiles";
import { OpenFileButtons } from "./DocumentViewer";

export function PdfOutputViewer({ manifest, file, pdf, title }: { manifest: ArtifactManifest; file: ArtifactFile; pdf: ArtifactFile; title: string }) {
  const st = useStyles();
  const text = manifest.markdown_representation.trim();
  const [mode, setMode] = useState<"pages" | "text">("pages");
  const loaded = useArtifactFile(manifest, pdf, artifactFileUri);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const waiting = useDelayedFlag(loaded.status === "loading");
  const kind = fileTypeLabel(file) ?? "PDF";
  return (
    <View style={st.fill} testID="viewer-pdf">
      <View style={st.bar}>
        <OpenFileButtons manifest={manifest} file={file} testID="pdf-output" />
        {text ? (
          <Segmented
            value={mode}
            onChange={setMode}
            label="Show"
            testID="pdf-output-mode"
            options={[
              { value: "pages", label: pdf.file_id === file.file_id ? "Pages" : `${kind} pages`, testID: "pdf-output-pages" },
              { value: "text", label: "Text", testID: "pdf-output-text" },
            ]}
          />
        ) : null}
      </View>
      {mode === "text" ? (
        <ScrollView contentContainerStyle={st.text} testID="pdf-output-text-view">
          <Markdown text={text} testID="document-text" />
        </ScrollView>
      ) : loaded.status === "error" || failed ? (
        <View style={st.notice} testID="pdf-output-error">
          <Text tone="danger">{loaded.status === "error" ? loaded.message : "This PDF couldn't be opened."}</Text>
          <Button small kind="secondary" icon="retry" label={WORDS.try_again} onPress={() => { setFailed(false); loaded.retry(); }} testID="pdf-output-retry" />
        </View>
      ) : loaded.status === "ready" ? (
        <>
          <PdfView
            source={loaded.value}
            onLoad={(e) => setPages(e.nativeEvent.pageCount)}
            onPageChange={(e) => setPage(e.nativeEvent.page)}
            onError={() => setFailed(true)}
            style={[st.fill, st.pages]}
            accessibilityLabel={`${title}, ${pages ? `${pages} pages` : "pages"}`}
            testID="pdf-output-view"
          />
          {pages ? (
            <Text variant="caption" tone="muted" style={st.count} accessibilityLiveRegion="polite" testID="pdf-output-page">
              {`Page ${page} of ${pages}`}
            </Text>
          ) : null}
        </>
      ) : (
        <Text tone="muted" style={st.loading} testID="pdf-output-loading">
          {waiting ? WORDS.loading : ""}
        </Text>
      )}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  fill: { flex: 1 },
  // The screen's gutter at each side; the view scales each page to what is left (PDFKit autoScales, Android's fit to width).
  pages: { marginHorizontal: gutter },
  bar: { paddingHorizontal: gutter, paddingVertical: space[2], gap: space[2] },
  text: { padding: gutter, paddingBottom: space[8] },
  notice: { margin: gutter, gap: space[3] },
  loading: { padding: gutter },
  count: { textAlign: "center", paddingVertical: space[1] },
}));
