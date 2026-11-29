// A document's kind as the web names and draws it (the website's lib/
// documents/document-type-labels.ts, contracts/enums/connectorIcons.tsx),
// and the file kinds of a picked or remote file (features/nextcloud-files/
// lib/picker-selection.ts' fileKind). tests/sources-web.test.ts
// holds the labels and kinds to the web's.
import { fileExtension } from "../../lib/files/bytes";
import type { IconName } from "../../ui/Icon";

/** The web's document-type-labels.ts, for the types openapi.json's DocumentType lists plus the connector files it draws. */
export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  EXTENSION: "Extension",
  CRAWLED_URL: "Web Page",
  FILE: "File",
  YOUTUBE_VIDEO: "YouTube Video",
  GOOGLE_DRIVE_FILE: "Google Drive",
  NOTE: "Note",
  ARTIFACT: "Artifact",
  LOCAL_FOLDER_FILE: "Local Folder",
  NEXTCLOUD_FILE: "Nextcloud",
};

export function documentTypeLabel(type: string | null | undefined): string {
  if (!type) return "Document";
  return (
    DOCUMENT_TYPE_LABELS[type] ??
    type
      .split("_")
      .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
      .join(" ")
  );
}

/** The web's icon per document type (connectorIcons.tsx), by role. */
export function documentTypeIcon(type: string | null | undefined): IconName {
  switch (type) {
    case "CRAWLED_URL":
      return "globe";
    case "YOUTUBE_VIDEO":
      return "image";
    case "NOTE":
      return "document";
    case "ARTIFACT":
      return "studio";
    case "EXTENSION":
      return "connector";
    case "GOOGLE_DRIVE_FILE":
      return "drive";
    case "NEXTCLOUD_FILE":
      return "cloud";
    case "FILE":
    case "LOCAL_FOLDER_FILE":
      return "file";
    default:
      return "search";
  }
}

export type FileKind = "folder" | "pdf" | "text" | "sheet" | "slides" | "image" | "audio" | "video" | "other";

/** The web's picker-selection.ts KINDS, extension by extension. */
export const FILE_KINDS: Record<string, FileKind> = {
  ".pdf": "pdf",
  ".doc": "text",
  ".docx": "text",
  ".odt": "text",
  ".rtf": "text",
  ".txt": "text",
  ".md": "text",
  ".html": "text",
  ".epub": "text",
  ".xls": "sheet",
  ".xlsx": "sheet",
  ".ods": "sheet",
  ".csv": "sheet",
  ".tsv": "sheet",
  ".ppt": "slides",
  ".pptx": "slides",
  ".odp": "slides",
  ".png": "image",
  ".jpg": "image",
  ".jpeg": "image",
  ".gif": "image",
  ".webp": "image",
  ".heic": "image",
  ".svg": "image",
  ".mp3": "audio",
  ".wav": "audio",
  ".m4a": "audio",
  ".ogg": "audio",
  ".flac": "audio",
  ".mp4": "video",
  ".mkv": "video",
  ".mov": "video",
  ".webm": "video",
  ".avi": "video",
};

export function fileKind(entry: { name: string; is_folder?: boolean }): FileKind {
  if (entry.is_folder) return "folder";
  return FILE_KINDS[fileExtension(entry.name)] ?? "other";
}

export const FILE_KIND_ICONS: Record<FileKind, IconName> = {
  folder: "folder",
  pdf: "document",
  text: "document",
  sheet: "fileSheet",
  slides: "slides",
  image: "fileImage",
  audio: "studio",
  video: "image",
  other: "file",
};
