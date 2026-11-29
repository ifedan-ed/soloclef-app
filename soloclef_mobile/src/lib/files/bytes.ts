// Sizes and names of files, worded as the web words them
// (the website's features/nextcloud-files/lib/picker-selection.ts's
// formatBytes, lib/etl/parser-choice.ts's fileExtension).

/** "512 B", "1.5 KB", "12 MB": the web's own rounding. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** ".pdf" for "Guideline.PDF"; "" when there is none. */
export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot).toLowerCase() : "";
}

/** "PDF" for "a.pdf"; "FILE" when there is no extension (the web's file-format.ts). */
export function extensionLabel(filename: string): string {
  const value = filename.split(".").pop();
  return value && value !== filename ? value.toUpperCase() : "FILE";
}

const MIME_BY_EXTENSION: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".md": "text/markdown",
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".html": "text/html",
  ".json": "application/json",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
};

/** A MIME type for a file the picker named without one. */
export function mimeFor(name: string, given?: string | null): string {
  if (given && given.includes("/")) return given;
  return MIME_BY_EXTENSION[fileExtension(name)] ?? "application/octet-stream";
}
