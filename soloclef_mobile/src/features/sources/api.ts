// Every call the Sources track makes, typed from openapi.json (lib/api/
// typed.ts): the notebook's sources, the source guide, research, the upload
// dialog's parser choice, the account's documents and folders, Nextcloud,
// Google Drive, and a document's content, original and versions. A path the
// backend lacks fails `tsc`; tests/api-contract.test.ts holds the rest.
import { z } from "zod";

import { parsedAs } from "../../lib/api/answers";
import { openEnum } from "../../lib/api/openEnum";
import { api, backend } from "../../lib/api/instance";
import type { Schemas } from "../../lib/api/typed";

export type SourceTarget = Schemas["SourceTarget"];
export type SourceGuide = Schemas["SourceGuideRead"];
export type EtlCapabilities = Schemas["EtlCapabilitiesRead"];
export type ParserCapability = Schemas["ParserCapabilityRead"];
export type DocumentParser = Schemas["DocumentParser"];
export type DocumentTitle = Schemas["DocumentTitleRead"];
export type Folder = Schemas["FolderRead"];
export type ResearchSourcesStatus = Schemas["ResearchSourcesStatus"];
export type ResearchSearchRequest = Schemas["SearchRequest"];
export type ResearchImportItem = Schemas["ImportItem"];
export type ResearchResult = Schemas["ResultRow"];
export type Paper = Schemas["PaperRef"];
export type RemoteEntry = Schemas["RemoteEntryRead"];
export type NextcloudImportPreview = Schemas["ImportPreview"];
export type NextcloudImportResult = Schemas["ImportResult"];
export type NextcloudImportRequest = Schemas["app__connectors__nextcloud__schemas__ImportRequest"];
export type NextcloudConnection = Schemas["NextcloudConnectionRead"];
export type DriveConnection = Schemas["GoogleDriveConnectionRead"];
export type DocumentViewManifest = Schemas["DocumentViewManifestRead"];
export type DocumentViewFile = Schemas["DocumentViewFileRead"];

/**
 * `GET …/editor-content`: the document's Markdown. openapi.json declares no
 * schema for it, so the answer is read through this one (lib/api/answers.ts
 * parseAnswer): what the document screen draws, and nothing it does not.
 */
export const documentContentSchema = z.object({
  document_id: z.number(),
  title: z.string(),
  document_type: z.string().optional(),
  source_markdown: z.string(),
  /** "monaco" when the web would show the source instead of its editor (over 1 MB or 5000 lines). */
  viewer_mode: openEnum("viewer_mode", ["plate", "monaco"]).optional(),
  updated_at: z.string().nullish(),
});
export type DocumentContent = z.infer<typeof documentContentSchema>;

/** `GET /documents/{id}/versions`: one row (the route declares no schema either). */
export const documentVersionSummarySchema = z.object({ version_number: z.number(), title: z.string(), content_hash: z.string(), created_at: z.string().nullable() });
export type DocumentVersionSummary = z.infer<typeof documentVersionSummarySchema>;
export const documentVersionSchema = documentVersionSummarySchema.extend({ source_markdown: z.string() });
export type DocumentVersion = z.infer<typeof documentVersionSchema>;

const NB = "/api/v1/notebooks/{notebook_id}" as const;

const nb = (notebookId: number) => ({ notebook_id: notebookId });

export const sourcesApi = {
  add: (notebookId: number, targets: SourceTarget[]) => backend.post(`${NB}/sources`, nb(notebookId), { targets }),
  toggleAll: (notebookId: number, enabled: boolean) => backend.post(`${NB}/sources/toggle`, nb(notebookId), { enabled }),
  toggle: (notebookId: number, sourceId: number, enabled: boolean) =>
    backend.patch(`${NB}/sources/{source_id}`, { ...nb(notebookId), source_id: sourceId }, { enabled }),
  remove: (notebookId: number, sourceId: number) => backend.delete(`${NB}/sources/{source_id}`, { ...nb(notebookId), source_id: sourceId }),
  guide: (notebookId: number, sourceId: number, locale?: string) =>
    backend.get(`${NB}/sources/{source_id}/guide`, { ...nb(notebookId), source_id: sourceId }, locale ? { locale } : undefined),

  /** The path the outbox sends a switch to (lib/outbox/outbox.ts takes a path, not a typed call). */
  togglePath: (notebookId: number, sourceId: number | "all") =>
    sourceId === "all" ? `/api/v1/notebooks/${notebookId}/sources/toggle` : `/api/v1/notebooks/${notebookId}/sources/${sourceId}`,

  researchStatus: (notebookId: number) => backend.get(`${NB}/research/sources`, nb(notebookId)),
  readPage: (notebookId: number, url: string) => backend.post(`${NB}/research/read-page`, nb(notebookId), { url }),
  importResults: (notebookId: number, items: ResearchImportItem[]) => backend.post(`${NB}/research/import`, nb(notebookId), { items }),
  /** Where a search streams from; the stream itself is read in research/researchStream.ts. */
  searchPath: (notebookId: number) => `/api/v1/notebooks/${notebookId}/research/search`,

  etlCapabilities: () => backend.get("/api/v1/etl/capabilities"),

  titleSearch: (title: string, page = 0, pageSize = 20) =>
    backend.get("/api/v1/documents/search/titles", {}, { title, page, page_size: pageSize }),
  folders: () => backend.get("/api/v1/folders", {}, {}),

  nextcloudConnection: () => backend.get("/api/v1/nextcloud/connection", {}),
  nextcloudBrowse: (connectorId: number, path: string) => backend.get("/api/v1/connectors/{connector_id}/nextcloud/browse", { connector_id: connectorId }, { path }),
  nextcloudSearch: (connectorId: number, q: string) => backend.get("/api/v1/connectors/{connector_id}/nextcloud/search", { connector_id: connectorId }, { q }),
  nextcloudPreview: (connectorId: number, body: NextcloudImportRequest) => backend.post("/api/v1/connectors/{connector_id}/nextcloud/import/preview", { connector_id: connectorId }, body),
  nextcloudImport: (connectorId: number, body: NextcloudImportRequest) => backend.post("/api/v1/connectors/{connector_id}/nextcloud/import", { connector_id: connectorId }, body),
  nextcloudRefresh: (connectorId: number, documentId: number) =>
    backend.post("/api/v1/connectors/{connector_id}/nextcloud/documents/{document_id}/refresh", { connector_id: connectorId, document_id: documentId }),
  nextcloudRefreshable: () => backend.get("/api/v1/nextcloud/refreshable-documents", {}),

  driveConnection: () => backend.get("/api/v1/google-drive/connection", {}),

  viewManifest: (documentId: number) =>
    backend.get("/api/v1/documents/{document_id}/view-manifest", { document_id: documentId }),
  content: (documentId: number) =>
    backend
      .get("/api/v1/documents/{document_id}/editor-content", { document_id: documentId })
      .then(parsedAs("GET /api/v1/documents/{document_id}/editor-content", documentContentSchema)),
  versions: (documentId: number) =>
    backend
      .get("/api/v1/documents/{document_id}/versions", { document_id: documentId })
      .then(parsedAs("GET /api/v1/documents/{document_id}/versions", z.array(documentVersionSummarySchema))),
  version: (documentId: number, versionNumber: number) =>
    backend
      .get("/api/v1/documents/{document_id}/versions/{version_number}", { document_id: documentId, version_number: versionNumber })
      .then(parsedAs("GET /api/v1/documents/{document_id}/versions/{version_number}", documentVersionSchema)),
  restoreVersion: (documentId: number, versionNumber: number) =>
    backend.post("/api/v1/documents/{document_id}/versions/{version_number}/restore", { document_id: documentId, version_number: versionNumber }),
  /** The original file's path (streamed with the auth header: lib/files/download.ts). */
  originalPath: (documentId: number) => `/api/v1/documents/${documentId}/download-original`,
  /** A full address for a native loader (expo-image) with the auth header from api.authHeaders(). */
  absolute: (path: string) => api.url(path),
};
