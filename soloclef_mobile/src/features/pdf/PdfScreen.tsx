// A cited document's original (plan §2.3 "Citations: … Open p. N", §3.5
// "PDF"; docs/pdf.md): what the citation sheet's "Open p. N" opens. The
// server says what the document has (view-manifest): a PDF is downloaded
// once into the cache with the session (never a token in a URL) and shown by
// the app's PDF module (modules/pdf-view: PDFKit, PdfRenderer), opened at the
// cited page with the cited passage marked; a picture is shown with pinch to
// zoom; a document with no original file opens its Document page. "Open in…"
// hands the file to another app through the share sheet, once no sheet shows.
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { AccessibilityInfo, ScrollView, View } from "react-native";

import { PdfView, PdfViewModule, type PageHighlight } from "../../../modules/pdf-view";
import { api } from "../../lib/api/instance";
import { downloadAndShare, originalInCache } from "../../lib/files/download";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { IconButton } from "../../ui/IconButton";
import { Screen } from "../../ui/Screen";
import { sheets } from "../../ui/sheets/sheetQueue";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { useViewManifest } from "../chat/chatQueries";
import { useAccountScope } from "../settings/account";
import { citedMarkWords, findCitedMark, type CitedMark } from "./citedMark";

export type PdfScreenProps = { notebookId: number; documentId: number; page?: number; highlight?: string; title?: string };

export function PdfScreen({ notebookId, documentId, page, highlight, title }: PdfScreenProps) {
  const st = useStyles();
  const toast = useToast();
  const { accountId } = useAccountScope();
  const manifest = useViewManifest({ accountId }, documentId);
  const m = manifest.data;
  const file = m?.presentation === "original" ? (m.file ?? null) : null;
  const isPdf = !!file && (file.mime_type === "application/pdf" || /\.pdf$/i.test(file.filename));
  const isImage = !!file && file.mime_type.startsWith("image/");
  const [got, setGot] = useState<{ fileId: number; uri?: string; failed?: boolean } | null>(null);
  const [retry, setRetry] = useState(0);
  const [pageCount, setPageCount] = useState(0);
  const [current, setCurrent] = useState(page ?? 1);
  const [mark, setMark] = useState<CitedMark>({ state: "none" });
  const [highlights, setHighlights] = useState<PageHighlight[]>([]);
  const uri = got && file && got.fileId === file.file_id ? got.uri : undefined;
  const failed = !!got?.failed || !!manifest.error;
  const slow = useDelayedFlag(!uri && !failed && (manifest.isPending || isPdf));

  // No original file: the document's own page (its text) instead.
  useEffect(() => {
    if (m && (m.presentation !== "original" || (!isPdf && !isImage))) {
      router.replace({ pathname: "/notebook/[id]/document/[documentId]", params: { id: String(notebookId), documentId: String(documentId) } });
    }
  }, [m, isPdf, isImage, notebookId, documentId]);

  // The PDF into the cache, once per file (a citation of the same file opens at once).
  useEffect(() => {
    if (!file || !isPdf) return;
    let live = true;
    originalInCache(file.content_url, file).then(
      (u) => live && setGot({ fileId: file.file_id, uri: u }),
      () => live && setGot({ fileId: file.file_id, failed: true }),
    );
    return () => {
      live = false;
    };
  }, [file, isPdf, retry]);

  const onLoad = (count: number) => {
    setPageCount(count);
    if (!uri) return;
    void findCitedMark(PdfViewModule, uri, page, count, highlight).then((found) => {
      setMark(found);
      setHighlights(found.state === "marked" ? found.highlights : []);
      const words = citedMarkWords(found);
      if (words) AccessibilityInfo.announceForAccessibility(words);
    });
  };

  const openElsewhere = () => {
    if (!file) return;
    sheets.whenClear(() => {
      downloadAndShare(file.content_url, file.filename, file.mime_type).catch((e) => toast(e instanceof Error && e.message ? e.message : "Couldn't open the file in another app.", { error: true }));
    });
  };

  const heading = m?.title ?? title ?? "Document";
  const subtitle = isPdf && pageCount ? `Page ${current} of ${pageCount}` : undefined;
  const words = citedMarkWords(mark);
  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-pdf">
      <Header title={heading} subtitle={subtitle} testID="pdf-header" right={file ? <IconButton icon="openOutside" label="Open in another app" onPress={openElsewhere} testID="pdf-open-elsewhere" /> : undefined} />
      {failed ? (
        <View style={st.center} testID="pdf-failed">
          <Text tone="danger">The document couldn&apos;t be opened. Check your connection and try again.</Text>
          <Button kind="outline" label="Try again" onPress={() => { setGot(null); setRetry((n) => n + 1); void manifest.refetch(); }} testID="pdf-retry" />
        </View>
      ) : isPdf && uri ? (
        <>
          <PdfView
            source={uri}
            page={page}
            highlights={highlights}
            onLoad={(e) => onLoad(e.nativeEvent.pageCount)}
            onPageChange={(e) => setCurrent(e.nativeEvent.page)}
            onError={() => setGot({ fileId: file!.file_id, failed: true })}
            style={st.fill}
            accessibilityLabel={`${heading}, PDF`}
            testID="pdf-view"
          />
          {words ? (
            <View style={st.status} accessibilityLiveRegion="polite" testID="pdf-mark">
              <Text variant="caption" tone="muted" testID="pdf-mark-text">
                {words}
              </Text>
            </View>
          ) : null}
        </>
      ) : isImage && file ? (
        <OriginalImage path={file.content_url} alt={heading} />
      ) : (
        <View style={st.center} testID="pdf-loading">
          {slow ? <Text tone="muted">Opening the document…</Text> : null}
        </View>
      )}
    </Screen>
  );
}

/** A picture original: the page's width inside the safe area, pinch to zoom on an iPhone. */
function OriginalImage({ path, alt }: { path: string; alt: string }) {
  const [width, setWidth] = useState(0);
  const [headers, setHeaders] = useState<Record<string, string> | null>(null);
  const [aspect, setAspect] = useState(1);
  useEffect(() => {
    let live = true;
    void api.authHeaders().then((h) => live && setHeaders(h));
    return () => {
      live = false;
    };
  }, []);
  return (
    <ScrollView maximumZoomScale={4} minimumZoomScale={1} centerContent contentContainerStyle={{ alignItems: "center", padding: space[2] }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} testID="pdf-image">
      {headers && width ? <Image source={{ uri: api.url(path), headers }} style={{ width: width - space[4], aspectRatio: aspect }} contentFit="contain" accessibilityLabel={alt} onLoad={(e) => e.source.width && e.source.height && setAspect(e.source.width / e.source.height)} /> : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, backgroundColor: c.panel },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: gutter, gap: space[3] },
  status: { paddingHorizontal: gutter, paddingVertical: space[2], borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.bg },
}));
