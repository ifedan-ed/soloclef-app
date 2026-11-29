// A Studio output opened through a public link, in the viewer its owner sees
// (features/studio/OutputScreen.tsx): the same switch, over the link's
// manifest, inside PublicStudioAccess (studio/studioAccess.tsx), so every
// file is read through the link, signed out, and nothing is written back.
// Studying stays on the page; Explain is not offered (the visitor has no
// notebook chat to ask); a report reads as the owner's does, contents and
// all, without the owner's recommended outputs. The shared output's page
// (PublicOutputScreen.tsx) draws the output with it.
import { useRef } from "react";
import { Platform, View } from "react-native";
import { captureRef } from "react-native-view-shot";

import { downloadPublicAndShare } from "../../lib/files/download";
import { type ArtifactManifest, resolvePresentation } from "../../lib/studio/manifest";
import { AudioViewer } from "../studio/viewers/AudioViewer";
import { DocumentViewer } from "../studio/viewers/DocumentViewer";
import { FlashcardsViewer } from "../studio/viewers/FlashcardsViewer";
import { ImageViewer } from "../studio/viewers/ImageViewer";
import { MindMapViewer } from "../studio/viewers/MindMapViewer";
import { PdfOutputViewer } from "../studio/viewers/PdfOutputViewer";
import { QuizViewer } from "../studio/viewers/QuizViewer";
import { ReportViewer } from "../studio/viewers/ReportViewer";
import { TableViewer } from "../studio/viewers/TableViewer";
import { VideoViewer } from "../studio/viewers/VideoViewer";
import { InteractiveReport } from "../studio/viewers/InteractiveReport";

/** The scope a public page's viewers are filed under: no account and no notebook of the visitor's. */
export const PUBLIC_SCOPE = { accountId: "public", notebookId: -1 };

/** The output in its owner's viewer. `kind` is the Studio kind ("report" opens the reading view, as the owner's Studio does). */
export function SharedArtifact({ manifest, title, kind }: { manifest: ArtifactManifest; title: string; kind: string }) {
  const canvas = useRef<View>(null);
  const presentation = resolvePresentation(manifest);
  const reading = (kind === "report" || presentation.kind === "interactive") && presentation.kind !== "flashcards" && presentation.kind !== "quiz" && presentation.kind !== "mindmap";
  if (reading) {
    return <ReportViewer shared scope={PUBLIC_SCOPE} notebookId={-1} output={{ id: 0, title, options: {} }} manifest={manifest} onExplain={null} />;
  }
  switch (presentation.kind) {
    case "audio":
      return <AudioViewer notebookId={-1} outputId={-manifest.artifact_id} manifest={manifest} file={presentation.file} title={title} durationSeconds={null} />;
    case "video":
      return <VideoViewer manifest={manifest} file={presentation.file} title={title} />;
    case "image":
      return <ImageViewer manifest={manifest} file={presentation.file} title={title} onShare={() => void downloadPublicAndShare(presentation.file.content_url, presentation.file.filename, presentation.file.mime_type).catch(() => {})} />;
    case "mindmap":
      return <MindMapViewer manifest={manifest} onExplain={null} canvasRef={canvas} onCapture={() => (Platform.OS === "web" ? Promise.resolve(null) : captureRef(canvas, { format: "png", quality: 1, result: "tmpfile" }))} />;
    case "flashcards":
      return <FlashcardsViewer scope={PUBLIC_SCOPE} manifest={manifest} />;
    case "quiz":
      return <QuizViewer scope={PUBLIC_SCOPE} manifest={manifest} />;
    case "pdf":
      return <PdfOutputViewer manifest={manifest} file={presentation.file} pdf={presentation.pdf} title={title} />;
    case "table":
      return <TableViewer manifest={manifest} file={presentation.file} />;
    case "interactive":
      return <InteractiveReport artifactId={manifest.artifact_id} generation={manifest.generation} file={presentation.file} onToc={() => {}} onActive={() => {}} />;
    default:
      return <DocumentViewer manifest={manifest} file={"file" in presentation ? presentation.file : undefined} />;
  }
}
