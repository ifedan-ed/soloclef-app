// A Studio output's artifact: the manifest the backend answers (untyped in
// openapi.json, so checked here as the web checks it: the website's 
// features/artifacts/model/artifact.ts), its primary and preview files, and
// which viewer draws it (the web's artifact-resolution.ts and format
// catalog, with the phone's own set of viewers).
import { z } from "zod";

import { openEnum } from "../api/openEnum";

export const artifactFileSchema = z.object({
  file_id: z.number(),
  // Open (lib/api/openEnum.ts): a role the server adds is a file that is neither the primary nor the preview.
  role: openEnum("files[].role", ["primary", "preview"]),
  filename: z.string(),
  mime_type: z.string(),
  size_bytes: z.number(),
  content_url: z.string(),
});

export const artifactManifestSchema = z.object({
  artifact_id: z.number(),
  document_id: z.number(),
  title: z.string(),
  format: z.string(),
  generation: z.number().int().positive(),
  markdown_representation: z.string(),
  files: z.array(artifactFileSchema),
  updated_at: z.string().nullable(),
  legacy: z.object({ kind: z.string(), id: z.number().int().positive() }).optional(),
  flashcard_study_state: z.unknown().optional(),
  quiz_state: z.unknown().optional(),
});

export type ArtifactFile = z.infer<typeof artifactFileSchema>;
export type ArtifactManifest = z.infer<typeof artifactManifestSchema>;

export function primaryFile(manifest: ArtifactManifest | null | undefined): ArtifactFile | undefined {
  return manifest?.files.find((file) => file.role === "primary");
}

export function previewFile(manifest: ArtifactManifest | null | undefined): ArtifactFile | undefined {
  return manifest?.files.find((file) => file.role === "preview");
}

/** The name a download gets: the primary file's, else the title as Markdown. */
export function downloadFilename(manifest: ArtifactManifest | null | undefined, artifactId: number): string {
  return primaryFile(manifest)?.filename ?? (manifest ? `${manifest.title}.md` : `artifact-${artifactId}`);
}

export function normalizeArtifactFormat(format: string | null | undefined): string {
  return format?.trim().toLowerCase() || "file";
}

/** Flashcards and quizzes are not downloadable, as on the web. */
const NON_DOWNLOADABLE_FORMATS = new Set(["flashcards", "quiz"]);

export function isArtifactDownloadable(format: string | null | undefined): boolean {
  return !NON_DOWNLOADABLE_FORMATS.has(normalizeArtifactFormat(format));
}

/** The formats the phone draws from their meaning rather than their file's type. */
export const SEMANTIC_FORMATS = new Set(["mindmap", "flashcards", "quiz"]);

const OFFICE = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

/**
 * Which viewer an artifact gets (plan §2.5):
 * - mindmap, flashcards, quiz: their own native viewers;
 * - audio, video: the native players over a signed media link;
 * - image: expo-image with pinch-zoom (the infographic);
 * - interactive: the sandboxed WebView (an HTML report, the one exception);
 * - pdf: the pages in the app's PDF view (modules/pdf-view), as the web's
 *   PdfFileViewer and PdfPreviewViewer show them: a PDF itself, or a Word
 *   or PowerPoint file's PDF preview (the manifest's "preview" file), with
 *   its text a tap away, and Open in… / Share for the file;
 * - table: a workbook (XLSX: a Data Table) read on the phone into a grid
 *   with sheet tabs (lib/studio/workbook.ts), as the web's XlsxViewer;
 * - document: the text (the Markdown representation) with Open in… and
 *   Share for the file itself (a Word or PowerPoint file with no PDF
 *   preview, a text file);
 * - markdown: the text alone (no file);
 * - file: Open in… / Share only (a type the phone has no viewer for).
 */
export type Presentation =
  | { kind: "mindmap" | "flashcards" | "quiz" }
  | { kind: "audio" | "video" | "image" | "interactive" | "document" | "file" | "table"; file: ArtifactFile }
  /** `pdf` is the file drawn (the file itself, or a Word or PowerPoint file's PDF preview); `file` is the output's own file. */
  | { kind: "pdf"; file: ArtifactFile; pdf: ArtifactFile }
  | { kind: "markdown" };

const isPdf = (file: ArtifactFile) => file.mime_type.toLowerCase() === "application/pdf" || /\.pdf$/i.test(file.filename);

export function resolvePresentation(manifest: ArtifactManifest): Presentation {
  const format = normalizeArtifactFormat(manifest.format);
  if (format === "mindmap" || format === "flashcards" || format === "quiz") return { kind: format };
  const file = primaryFile(manifest);
  if (file) {
    const mime = file.mime_type.toLowerCase();
    if (mime.startsWith("audio/")) return { kind: "audio", file };
    if (mime.startsWith("video/")) return { kind: "video", file };
    if (mime.startsWith("image/")) return { kind: "image", file };
    if (mime.startsWith("text/html")) return { kind: "interactive", file };
    if (mime === "application/pdf") return { kind: "pdf", file, pdf: file };
    if (mime === OFFICE.docx || mime === OFFICE.pptx) {
      // The web's mime-viewer-registry: Word and PowerPoint show their PDF preview.
      const preview = previewFile(manifest);
      return preview && isPdf(preview) ? { kind: "pdf", file, pdf: preview } : { kind: "document", file };
    }
    if (mime === OFFICE.xlsx) return { kind: "table", file };
    if (mime.startsWith("text/")) return { kind: "document", file };
    return { kind: "file", file };
  }
  return manifest.markdown_representation.trim().length > 0 ? { kind: "markdown" } : { kind: "markdown" };
}

/** What the file is, for a row's detail or a share sheet: "PDF", "Word", "PowerPoint", "Excel", "MP4"... */
export function fileTypeLabel(file: ArtifactFile | undefined): string | null {
  if (!file) return null;
  const mime = file.mime_type.toLowerCase();
  if (mime === "application/pdf") return "PDF";
  if (mime === OFFICE.docx) return "Word";
  if (mime === OFFICE.pptx) return "PowerPoint";
  if (mime === OFFICE.xlsx) return "Excel";
  if (mime.startsWith("text/html")) return "HTML";
  const ext = file.filename.split(".").pop();
  return ext && ext !== file.filename ? ext.toUpperCase() : null;
}

/** The viewer JSON (a deck, a quiz) is read only up to 15 MB, as on the web. docs/limits.md, "Studio". */
export const STUDY_MAX_VIEWER_BYTES = 15 * 1024 * 1024;
