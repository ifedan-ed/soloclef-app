// Every query the phone keeps in its saved cache, by key, and what its data
// must be to be drawn again after a restart (lib/cache/savedContract.ts,
// docs/data.md "The saved cache"). Only these keys are ever written
// (lib/cache/restore.ts `savable`); anything else is read from the server
// at launch. A key's data is the route's answer as the server sent it unless
// the line says otherwise: a screen that keeps something else under its key
// (a field of the answer, or a shape of its own) says so here.
//
// A new query that should work offline adds its key here, in the same commit
// (tests/saved-cache-keys.test.ts lists every key the code builds and fails
// on one that is neither here nor marked noPersist / NOT_SAVED).
import { z } from "zod";

import { artifactManifestSchema } from "../../lib/studio/manifest";
import {
  answerOf,
  ANY,
  atRoot,
  componentField,
  fieldOf,
  pagesOf,
  shaped,
  underAccount,
  zodChecked,
  type SavedContract,
} from "../../lib/cache/savedContract";
import { automationDraftViewSchema } from "../automations/chat/draftsApi";
import { documentContentSchema, documentVersionSchema } from "../sources/api";
import { logSummarySchema, mcpPolicySchema, snapshotSchema } from "../settings/api";

const saved = (key: SavedContract["key"], source: SavedContract["source"], check: SavedContract["check"], thisBuildOnly?: boolean): SavedContract => ({
  key,
  source,
  check,
  ...(thisBuildOnly ? { thisBuildOnly } : {}),
});
const route = (key: SavedContract["key"], r: Parameters<typeof answerOf>[0]) => saved(key, r, answerOf(r));

export const SAVED_CONTRACTS: readonly SavedContract[] = [
  // Who is signed in (the key every other hangs from).
  route(atRoot("me"), "GET /users/me"),

  // Notebooks: the home list (several screens share the key), one notebook, its parts.
  route(underAccount("notebooks"), "GET /api/v1/notebooks"),
  route(underAccount("notebooks-search", ANY), "GET /api/v1/notebooks/search"),
  route(underAccount("notebook", ANY), "GET /api/v1/notebooks/{notebook_id}"),
  route(underAccount("notebook", ANY, "sources"), "GET /api/v1/notebooks/{notebook_id}/sources"),
  route(underAccount("notebook", ANY, "outputs"), "GET /api/v1/notebooks/{notebook_id}/studio/outputs"),
  route(underAccount("notebook", ANY, "threads"), "GET /api/v1/notebooks/{notebook_id}/threads"),
  route(underAccount("notebook", ANY, "research-sources"), "GET /api/v1/notebooks/{notebook_id}/research/sources"),
  route(underAccount("notebook", ANY, "chat-suggestions"), "GET /api/v1/notebooks/{notebook_id}/studio/suggestions"),
  route(underAccount("notebook", ANY, "suggestions", ANY, ANY, ANY), "GET /api/v1/notebooks/{notebook_id}/studio/suggestions"),
  route(underAccount("notebook", ANY, "source", ANY, "guide"), "GET /api/v1/notebooks/{notebook_id}/sources/{source_id}/guide"),
  route(underAccount("notebook", ANY, "guide", ANY), "GET /api/v1/notebooks/{notebook_id}/sources/{source_id}/guide"),
  route(underAccount("notebook", ANY, "output", ANY, "view"), "GET /api/v1/notebooks/{notebook_id}/studio/outputs/{output_id}/view"),
  route(underAccount("notebook", ANY, "output", ANY, "report-view"), "GET /api/v1/notebooks/{notebook_id}/studio/outputs/{output_id}/report-view"),
  // The notebook's notes: the list page's rows only (useNotesList.ts notebookNotes).
  saved(underAccount("notebook", ANY, "notes"), "GET /api/v1/notes", fieldOf("GET /api/v1/notes", "items")),
  // The chat as this phone last drew it (features/chat/keptChat.ts): the chat engine's own messages, a shape
  // of this build's code (lib/chat/parts.ts), not an answer; an update may change it, so only this build's
  // copy is drawn again. The chat itself is read from the server either way.
  saved(underAccount("notebook", ANY, "chat-kept", ANY), "app:kept chat", shaped({ type: "array", items: { type: "object", required: ["id", "role", "parts"] } }), true),

  // Studio.
  route(underAccount("report-templates"), "GET /api/v1/notebook-report-templates"),
  route(atRoot("podcast-languages"), "GET /api/v1/podcasts/languages"),
  saved(underAccount("artifact", ANY, "manifest"), "GET /api/v1/artifacts/{artifact_id}/manifest", zodChecked(artifactManifestSchema)),
  route(underAccount("deliverable-job", ANY), "GET /api/v1/deliverable-jobs/{job_id}"),

  // The chat's own reads.
  route(underAccount("prompts"), "GET /api/v1/prompts"),
  route(underAccount("agent-tools"), "GET /api/v1/agent/tools"),
  route(underAccount("llm-setup-status"), "GET /api/v1/users/me/llm-setup-status"),
  route(underAccount("chat-model"), "GET /api/v1/users/me/chat-model"),
  route(underAccount("citation", ANY, ANY), "GET /api/v1/chunks/{chunk_id}/document"),
  route(underAccount("automation-eligibility"), "GET /api/v1/automations/model-eligibility"),

  // Documents.
  route(underAccount("document", ANY, "view-manifest"), "GET /api/v1/documents/{document_id}/view-manifest"),
  route(underAccount("document", ANY, "manifest"), "GET /api/v1/documents/{document_id}/view-manifest"),
  saved(underAccount("document", ANY, "content"), "GET /api/v1/documents/{document_id}/editor-content", zodChecked(documentContentSchema)),
  saved(underAccount("document", ANY, "versions", ANY), "GET /api/v1/documents/{document_id}/versions/{version_number}", zodChecked(documentVersionSchema)),
  route(underAccount("document-titles", ANY), "GET /api/v1/documents/search/titles"),
  route(underAccount("mention-documents", ANY), "GET /api/v1/documents/search/titles"),
  route(underAccount("folders"), "GET /api/v1/folders"),
  route(underAccount("etl-capabilities"), "GET /api/v1/etl/capabilities"),

  // Connections.
  route(underAccount("google-drive"), "GET /api/v1/google-drive/connection"),
  route(underAccount("google-drive-connection"), "GET /api/v1/google-drive/connection"),
  route(underAccount("nextcloud"), "GET /api/v1/nextcloud/connection"),
  route(underAccount("nextcloud-connection"), "GET /api/v1/nextcloud/connection"),
  route(underAccount("nextcloud-files", ANY, "folder", ANY), "GET /api/v1/connectors/{connector_id}/nextcloud/browse"),
  route(underAccount("nextcloud-files", ANY, "search", ANY), "GET /api/v1/connectors/{connector_id}/nextcloud/search"),
  // Document id -> connection id (sourceQueries.ts useNextcloudRefreshable), made from the answer's rows.
  saved(underAccount("nextcloud-refreshable"), "GET /api/v1/nextcloud/refreshable-documents", shaped({ type: "object", values: { type: "integer" } })),
  route(underAccount("email-accounts"), "GET /api/v1/connectors/email-imap/accounts"),
  route(underAccount("jmap-accounts"), "GET /api/v1/connectors/jmap/accounts"),
  route(underAccount("microsoft-mail"), "GET /api/v1/connectors/email-imap/microsoft"),
  // Exa, Tavily and Browserbase: the providers list, as the screens keep it (settingsApi.webKeys).
  saved(underAccount("web-keys"), "GET /api/v1/connectors/web-search", fieldOf("GET /api/v1/connectors/web-search", "providers")),
  saved(underAccount("mcp-policy"), "GET /api/v1/connectors/mcp/policy", zodChecked(mcpPolicySchema)),

  // Notes: a list page's rows, and one note as the editor holds it (noteApi.ts OpenedNote).
  saved(underAccount("notes"), "GET /api/v1/notes", fieldOf("GET /api/v1/notes", "items")),
  saved(underAccount("notes", "q", ANY), "GET /api/v1/notes", fieldOf("GET /api/v1/notes", "items")),
  saved(
    underAccount("note", ANY),
    "GET /api/v1/notes/{note_id}",
    shaped({
      type: "object",
      required: ["title", "content", "updatedAt", "origin", "notebook", "sources", "pinned", "chatNotebookId"],
      props: {
        title: { type: "string" },
        content: { type: "string" },
        updatedAt: { type: "string" },
        origin: componentField("NoteRead", "origin"),
        notebook: componentField("NoteRead", "notebook"),
        sources: componentField("NoteRead", "sources"),
        pinned: { type: "boolean" },
        chatNotebookId: componentField("NoteRead", "chat_notebook_id"),
      },
    }),
  ),
  route(underAccount("memory"), "GET /api/v1/users/me/memory"),

  // The Inbox.
  route(underAccount("inbox-unread"), "GET /api/v1/notifications/unread-counts-batch"),
  saved(underAccount("inbox"), "GET /api/v1/notifications", pagesOf("GET /api/v1/notifications")),
  route(underAccount("push-preferences"), "GET /api/v1/push/preferences"),

  // Automations.
  route(underAccount("automations"), "GET /api/v1/automations"),
  route(underAccount("automation", ANY), "GET /api/v1/automations/{automation_id}"),
  route(underAccount("automation", ANY, "runs"), "GET /api/v1/automations/{automation_id}/runs"),
  route(underAccount("automation", ANY, "run", ANY), "GET /api/v1/automations/{automation_id}/runs/{run_id}"),
  route(underAccount("automation-model-eligibility"), "GET /api/v1/automations/model-eligibility"),
  saved(underAccount("automation-draft", ANY), "GET /api/v1/automation-drafts/{draft_id}", zodChecked(automationDraftViewSchema)),

  // Settings.
  route(underAccount("settings"), "GET /api/v1/users/me/settings"),
  route(underAccount("llm-setup"), "GET /api/v1/users/me/llm-setup-status"),
  route(underAccount("model-roles"), "GET /api/v1/users/me/model-roles"),
  route(underAccount("quick-model"), "GET /api/v1/users/me/quick-model"),
  route(underAccount("studio-model"), "GET /api/v1/users/me/studio-model"),
  route(underAccount("logs", ANY), "GET /api/v1/logs"),
  saved(underAccount("logs-summary"), "GET /api/v1/logs/summary", zodChecked(logSummarySchema)),
  saved(underAccount("snapshots"), "GET /api/v1/snapshots", zodChecked(z.array(snapshotSchema))),
  route(underAccount("agent-permission-tools"), "GET /api/v1/agent/permissions/tools"),
  route(underAccount("model-providers"), "GET /api/v1/model-providers"),

  // Report an issue: the server's support address, or null (features/help/report.ts parseSupportEmail).
  saved(atRoot("public", "support-contact", ANY), "GET /api/v1/support-contact", shaped({ type: "string", nullable: true })),
];
