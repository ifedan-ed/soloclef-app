// A document's path in an answer (`/documents/Guidelines/Sepsis.pdf.xml`),
// which the agent writes when it points at a file of the knowledge base: on
// the website it is a chip that opens the document (components/assistant-ui/
// markdown-text.tsx, FilePathLink, without the desktop app's local files),
// here too. The same rules as the web's, copied: an inline code span that is
// such a path (a file, not a folder: its last part has a dot), or a
// paragraph that is only such a path. The chip shows the file's name the
// way the web's lib/chat/virtual-path-display.ts does (no `.xml`, no
// ` (<doc id>)`). A tap asks the server which document it is
// (GET /api/v1/documents/by-virtual-path) and opens its page.
// tests/web/doc-paths.test.ts holds these to the web's own code.

/** The web's LOCAL_FILE_PATH_REGEX: a path of at least two parts under a lower-case mount. */
export const LOCAL_FILE_PATH_REGEX = /^\/[a-z0-9_-]+\/[^\s`]+(?:\/[^\s`]+)*$/;

/** The web's isVirtualFilePathToken. */
export function isVirtualFilePathToken(value: string): boolean {
  if (!LOCAL_FILE_PATH_REGEX.test(value) || value.startsWith("//")) return false;
  const normalized = value.replace(/\/+$/, "");
  return normalized.split("/").filter(Boolean).length >= 2;
}

/** An inline code span that the web draws as a document chip (no desktop app): its path, or null. */
export function inlineDocumentPath(code: string): string | null {
  const value = code.trim();
  const normalized = value.replace(/\/+$/, "");
  const leaf = normalized.split("/").filter(Boolean).at(-1) ?? "";
  const likelyFolder = value.endsWith("/") || !leaf || !leaf.includes(".");
  return isVirtualFilePathToken(value) && !value.startsWith("//") && !likelyFolder && value.startsWith("/documents/") ? value : null;
}

/** The web's isStandaloneDocumentsPathText: a paragraph that is only a document's path. */
export function standaloneDocumentsPath(text: string): string | null {
  const value = text.trim();
  if (!value.startsWith("/documents/")) return null;
  if (value.includes(" ")) return null;
  const normalized = value.replace(/\/+$/, "");
  const leaf = normalized.split("/").filter(Boolean).at(-1) ?? "";
  if (!leaf.includes(".")) return null;
  return value;
}

const XML_EXTENSION_RE = /\.xml$/i;
const DOC_ID_DISAMBIG_RE = /\s\(\d+\)$/;

/** The web's getVirtualPathDisplay: the chip's label, and whether the path is a folder. */
export function virtualPathDisplay(path: string): { displayName: string; isFolder: boolean } {
  const trimmed = (path ?? "").trim();
  if (!trimmed) return { displayName: "", isFolder: false };
  const isFolder = trimmed.endsWith("/");
  const normalized = trimmed.replace(/\/+$/, "");
  const leaf = normalized.split("/").filter(Boolean).at(-1);
  if (!leaf) return { displayName: trimmed, isFolder };
  const displayName = leaf.replace(XML_EXTENSION_RE, "").replace(DOC_ID_DISAMBIG_RE, "");
  return { displayName: displayName || leaf, isFolder };
}
