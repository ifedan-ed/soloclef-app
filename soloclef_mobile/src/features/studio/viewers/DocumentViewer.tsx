// What the phone shows as text (plan §2.5): a Word or PowerPoint file with no
// PDF preview, a text file, a Markdown-only output: its text (the artifact's
// Markdown representation, drawn as an answer is) with the file itself a tap
// away. Its buttons (OpenFileButtons, also under the PDF view, the workbook
// grid and a report) hand the file to the phone's own apps through the share
// sheet (another app that opens it, Save to Files, AirDrop, Print), once
// downloaded with this phone's session into the cache or from the kept copy;
// a Markdown-only output shares a .md file. A PDF, and a Word or PowerPoint
// file's PDF preview, are drawn in the app's PDF view (PdfOutputViewer.tsx);
// a workbook is a grid (TableViewer.tsx).
import { useState } from "react";
import { View } from "react-native";

import { filesAvailable, fs } from "../../../lib/files/fs";
import { downloadToCache } from "../../../lib/files/fileCache";
import { keptFileUri } from "../../../lib/files/kept";
import { downloadPublicAndShare } from "../../../lib/files/download";
import { shareFileAt } from "../../../lib/files/open";
import { WORDS } from "../../../lib/studio/labels";
import { type ArtifactFile, type ArtifactManifest, fileTypeLabel, previewFile } from "../../../lib/studio/manifest";
import { Button } from "../../../ui/Button";
import { Markdown } from "../../../ui/markdown/Markdown";
import { ReadingScroll } from "../../../ui/ReadingScroll";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { gutter, space } from "../../../ui/theme/tokens";
import { useToast } from "../../../ui/Toast";
import { useStudioAccess } from "../studioAccess";

/** Download (or find kept) an artifact file and hand it to the phone. */
export async function openArtifactFile(manifest: ArtifactManifest, file: ArtifactFile, onProgress?: (f: number) => void): Promise<void> {
  const kept = keptFileUri(manifest.artifact_id, file.file_id);
  const uri = kept ?? (await downloadToCache(file.content_url, file.filename, `artifact-${manifest.artifact_id}-${manifest.generation}-${file.file_id}`, onProgress));
  await shareFileAt(uri, { mime: file.mime_type, name: file.filename });
}

/** The output's text as a .md file, written to the cache and handed to the phone. */
export async function shareMarkdown(manifest: ArtifactManifest): Promise<void> {
  const system = fs();
  if (!system) throw new Error("Not available in the browser.");
  const dir = system.join(system.cache(), "outputs", `md-${manifest.artifact_id}`) + "/";
  system.mkdir(dir);
  const uri = system.join(dir, `${manifest.title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "output"}.md`);
  system.writeText(uri, manifest.markdown_representation);
  await shareFileAt(uri, { mime: "text/markdown", name: manifest.title });
}

export function OpenFileButtons({ manifest, file, testID = "doc" }: { manifest: ArtifactManifest; file: ArtifactFile | undefined; testID?: string }) {
  const toast = useToast();
  // Through a public link a file is fetched with no session (studioAccess.tsx).
  const access = useStudioAccess();
  const [busy, setBusy] = useState<string | null>(null);
  const preview = previewFile(manifest);
  if (!filesAvailable()) {
    return (
      <Text variant="caption" tone="muted" testID={`${testID}-no-files`}>
        Open in… and Share are on the phone.
      </Text>
    );
  }
  const open = async (which: ArtifactFile, key: string) => {
    setBusy(key);
    try {
      if (access.public) await downloadPublicAndShare(which.content_url, which.filename, which.mime_type);
      else await openArtifactFile(manifest, which);
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't open this file.", { error: true });
    } finally {
      setBusy(null);
    }
  };
  const shareText = async () => {
    setBusy("md");
    try {
      await shareMarkdown(manifest);
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't share the text.", { error: true });
    } finally {
      setBusy(null);
    }
  };
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
      {file ? <Button small kind="primary" icon="openOutside" label={`Open ${fileTypeLabel(file) ?? "file"}`} busy={busy === "primary"} disabled={!!busy} onPress={() => void open(file, "primary")} testID={`${testID}-open`} /> : null}
      {preview && preview.file_id !== file?.file_id ? <Button small kind="outline" icon="document" label={`Open ${fileTypeLabel(preview) ?? "preview"} preview`} busy={busy === "preview"} disabled={!!busy} onPress={() => void open(preview, "preview")} testID={`${testID}-open-preview`} /> : null}
      {manifest.markdown_representation.trim() ? <Button small kind="outline" icon="share" label="Share as text" busy={busy === "md"} disabled={!!busy} onPress={() => void shareText()} testID={`${testID}-share-md`} /> : null}
    </View>
  );
}

export function DocumentViewer({ manifest, file }: { manifest: ArtifactManifest; file: ArtifactFile | undefined }) {
  const st = useStyles();
  const text = manifest.markdown_representation.trim();
  return (
    <ReadingScroll contentContainerStyle={st.body} testID="viewer-document">
      <OpenFileButtons manifest={manifest} file={file} />
      {text ? (
        <Markdown text={text} testID="document-text" />
      ) : (
        <Text tone="muted" testID="document-no-text">
          {file ? `This output is a ${fileTypeLabel(file) ?? "file"} with no text to show here: open it in another app.` : WORDS.open_failed}
        </Text>
      )}
    </ReadingScroll>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: gutter, gap: space[4], paddingBottom: space[8] },
}));
