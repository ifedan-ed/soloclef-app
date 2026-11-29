// Every call the settings screens make (instructions, models, logs, public
// links, connectors, admin), each the account's own, typed
// from openapi.json (lib/api/typed.ts). Where the document leaves an answer
// open (a bare `object` or none), the call is "loose" and the answer is read
// through a zod schema here, so a shape the server changes fails loudly in
// one place.
import { z } from "zod";

import { parsedAs } from "../../lib/api/answers";
import { backend } from "../../lib/api/instance";
import type { Schemas } from "../../lib/api/typed";
import type { McpServerWrite } from "./rules";


// ---------------------------------------------------------------- shapes the
// document leaves open

/**
 * A shared Studio output's link, as GET /api/v1/snapshots lists it. Only
 * what the Public links screen reads is required: the server still sends
 * the keys chat links used to fill (kind, message_count, thread_id) for
 * older app builds, and this build does not depend on them.
 */
export const snapshotSchema = z.object({
  id: z.number(),
  share_token: z.string(),
  created_at: z.string(),
  expires_at: z.string().nullable().optional(),
  is_expired: z.boolean().optional(),
  /** The output's title (the name is the old chat-link one). */
  thread_title: z.string(),
});
export type Snapshot = z.infer<typeof snapshotSchema>;
const snapshotListSchema = z.object({ snapshots: z.array(snapshotSchema) });

export const logSummarySchema = z.object({
  total_logs: z.number(),
  time_window_hours: z.number(),
  by_status: z.record(z.string(), z.number()),
  by_level: z.record(z.string(), z.number()),
  by_source: z.record(z.string(), z.number()),
  active_tasks: z.array(z.object({ id: z.number(), task_name: z.string(), message: z.string(), started_at: z.string(), source: z.string().nullable().optional() })),
  recent_failures: z.array(z.object({ id: z.number(), message: z.string(), source: z.string().nullable().optional(), failed_at: z.string().optional(), created_at: z.string().optional(), task_name: z.string().optional() }).passthrough()),
});
export type LogSummary = z.infer<typeof logSummarySchema>;

export const mcpPolicySchema = z.object({ can_add: z.boolean(), allow_list_applies: z.boolean().optional() });
export type McpPolicy = z.infer<typeof mcpPolicySchema>;

export const mcpTestSchema = z.object({
  status: z.string(),
  message: z.string().nullable().optional(),
  tools: z.array(z.object({ name: z.string(), description: z.string().nullable().optional() }).passthrough()).default([]),
});
export type McpTest = z.infer<typeof mcpTestSchema>;

// ------------------------------------------------------------------ the calls

export type LogRead = Schemas["LogRead"];
export type ConnectorRow = Schemas["SearchSourceConnectorRead"];
export type McpConnector = Schemas["MCPConnectorRead"];
export type McpServerConfig = Schemas["MCPServerConfig"];
export type EmailAccount = Schemas["EmailAccountRead"];
export type EmailAccountCreate = Schemas["EmailAccountCreate"];
export type JmapAccount = Schemas["JmapAccountRead"];
export type JmapAccountCreate = Schemas["JmapAccountCreate"];
export type DriveConnection = Schemas["GoogleDriveConnectionRead"];
export type NextcloudConnection = Schemas["NextcloudConnectionRead"];
/** Exa, Tavily or Browserbase: whether the server has a key, the account's own (masked), which is used. */
export type WebKey = Schemas["WebKeyRead"];
export type WebKeyProvider = Schemas["WebKeyProvider"];
export type WebKeyChoice = Schemas["WebKeyChoice"];
/** One job's model by its proxy name, with the menu (internal/modelchoices, internal/chat/models.go). */
export type ModelChoice = Schemas["ModelChoiceRead"];
export type ModelRoles = Schemas["ModelRolesRead"];
export type ModelConnection = Schemas["ConnectionRead"];
export type ModelRead = Schemas["ModelRead"];
export type AccountSettings = Schemas["AccountSettingsRead"];
export type LintWarning = Schemas["InstructionsLintWarning"];
export type AgentTool = Schemas["AgentTool"];
export type AskFirstChoice = Schemas["AskFirstChoice"];

export const settingsApi = {
  // The account's own settings: the standing chat instructions, citations,
  // and the API-access switch (internal/accountprofile/settings.go). A PATCH
  // names only what it changes.
  settings: () => backend.get("/api/v1/users/me/settings"),
  updateSettings: (body: Schemas["AccountSettingsUpdate"]) => backend.patch("/api/v1/users/me/settings", {}, body),

  // System instructions
  lintInstructions: (text: string) => backend.post("/api/v1/system-instructions/lint", {}, { text, use_model: true }),

  // Models: each job's model is the account's, by the proxy's name; null is the server's default.
  setupStatus: () => backend.get("/api/v1/users/me/llm-setup-status"),
  connections: () => backend.get("/api/v1/model-connections"),
  chatModel: () => backend.get("/api/v1/users/me/chat-model"),
  setChatModel: (model: string | null) => backend.put("/api/v1/users/me/chat-model", {}, { model }),
  modelRoles: () => backend.get("/api/v1/users/me/model-roles"),
  setModelRoles: (body: Schemas["ModelRolesUpdate"]) => backend.put("/api/v1/users/me/model-roles", {}, body),
  quickModel: () => backend.get("/api/v1/users/me/quick-model"),
  setQuickModel: (model: string | null) => backend.put("/api/v1/users/me/quick-model", {}, { model }),
  studioModel: () => backend.get("/api/v1/users/me/studio-model"),
  setStudioModel: (model: string | null) => backend.put("/api/v1/users/me/studio-model", {}, { model }),

  // The activity log
  logs: (filters: { level?: string; status?: string; source?: string }, limit = 200) => backend.get("/api/v1/logs", undefined, { limit, ...filters }),
  logSummary: (hours = 24) => backend.getLoose("/api/v1/logs/summary", undefined, { hours }).then(parsedAs("GET /api/v1/logs/summary", logSummarySchema)),
  deleteLog: (logId: number) => backend.delete("/api/v1/logs/{log_id}", { log_id: logId }),

  // Public links
  snapshots: () => backend.getLoose("/api/v1/snapshots").then(parsedAs("GET /api/v1/snapshots", snapshotListSchema)).then((r) => r.snapshots),
  revokeSnapshot: (snapshotId: number) => backend.delete("/api/v1/snapshots/{snapshot_id}", { snapshot_id: snapshotId }),

  // Connectors: the list, and each connection's own on/off switch
  connectors: () => backend.get("/api/v1/search-source-connectors", undefined, { limit: 200 }),
  updateConnector: (connectorId: number, body: Schemas["SearchSourceConnectorUpdate"]) => backend.put("/api/v1/search-source-connectors/{connector_id}", { connector_id: connectorId }, body),
  indexConnector: (connectorId: number) => backend.post("/api/v1/search-source-connectors/{connector_id}/index", { connector_id: connectorId }),
  setConnectorEnabled: (connectorId: number, enabled: boolean) => backend.put("/api/v1/search-source-connectors/{connector_id}/enabled", { connector_id: connectorId }, { enabled }),

  // Google Drive
  driveConnection: () => backend.get("/api/v1/google-drive/connection"),
  driveDisconnect: (connectorId: number) => backend.delete("/api/v1/connectors/{connector_id}/google-drive/connection", { connector_id: connectorId }),

  // Nextcloud (Login Flow v2; the server holds the poll token)
  nextcloudConnection: () => backend.get("/api/v1/nextcloud/connection"),
  nextcloudLogin: () => backend.post("/api/v1/nextcloud/login", {}),
  nextcloudPoll: (flowId: string) => backend.post("/api/v1/nextcloud/login/{flow_id}/poll", { flow_id: flowId }),
  nextcloudCancel: (flowId: string) => backend.delete("/api/v1/nextcloud/login/{flow_id}", { flow_id: flowId }),
  nextcloudDisconnect: (connectorId: number) => backend.delete("/api/v1/connectors/{connector_id}/nextcloud/connection", { connector_id: connectorId }),

  // Exa, Tavily and Browserbase, built in (soloclef_api/internal/websearchconnect):
  // the account's own key, checked with the provider before it is saved (a
  // refusal is the provider's verdict in a sentence), and which key is used.
  webKeys: () => backend.get("/api/v1/connectors/web-search").then((r) => r.providers),
  addWebKey: (provider: WebKeyProvider, apiKey: string, projectId?: string) =>
    backend.put("/api/v1/connectors/web-search/{provider}", { provider }, projectId === undefined ? { api_key: apiKey } : { api_key: apiKey, project_id: projectId }),
  removeWebKey: (provider: WebKeyProvider) => backend.delete("/api/v1/connectors/web-search/{provider}", { provider }),
  chooseWebKey: (provider: WebKeyProvider, uses: WebKeyChoice) => backend.put("/api/v1/connectors/web-search/{provider}/uses", { provider }, { uses }),

  // Mail: IMAP mailboxes and Microsoft's (one list), and JMAP mailboxes (another).
  emailAccounts: () => backend.get("/api/v1/connectors/email-imap/accounts"),
  addEmailAccount: (body: EmailAccountCreate) =>
    backend
      .postLoose("/api/v1/connectors/email-imap/accounts", {}, body)
      .then(parsedAs("POST /api/v1/connectors/email-imap/accounts", z.object({ id: z.string(), label: z.string() }).passthrough())),
  removeEmailAccount: (accountId: string) => backend.delete("/api/v1/connectors/email-imap/accounts/{account_id}", { account_id: accountId }),
  testEmailAccount: (accountId: string) => backend.post("/api/v1/connectors/email-imap/accounts/{account_id}/test", { account_id: accountId }),
  testEmailSettings: (body: Schemas["RawTestConnectionRequest"]) => backend.post("/api/v1/connectors/email-imap/test", {}, body),
  microsoftMail: () => backend.get("/api/v1/connectors/email-imap/microsoft"),
  microsoftConnect: (returnPath: string, accountId?: string) =>
    backend.post("/api/v1/connectors/email-imap/microsoft/connect", {}, { return_path: returnPath, account_id: accountId ?? null }),

  // JMAP mailboxes, by app password only (soloclef_api/internal/jmapconnect).
  jmapAccounts: () => backend.get("/api/v1/connectors/jmap/accounts"),
  addJmapAccount: (body: JmapAccountCreate) => backend.post("/api/v1/connectors/jmap/accounts", {}, body),
  removeJmapAccount: (accountId: string) => backend.delete("/api/v1/connectors/jmap/accounts/{account_id}", { account_id: accountId }),
  testJmapAccount: (accountId: string) => backend.post("/api/v1/connectors/jmap/accounts/{account_id}/test", { account_id: accountId }),

  // MCP servers
  mcpServers: () => backend.get("/api/v1/connectors/mcp"),
  mcpServer: (connectorId: number) => backend.get("/api/v1/connectors/mcp/{connector_id}", { connector_id: connectorId }),
  createMcp: (body: Schemas["MCPConnectorCreate"]) => backend.post("/api/v1/connectors/mcp", {}, body),
  updateMcp: (connectorId: number, body: Schemas["MCPConnectorUpdate"]) => backend.put("/api/v1/connectors/mcp/{connector_id}", { connector_id: connectorId }, body),
  deleteMcp: (connectorId: number) => backend.delete("/api/v1/connectors/mcp/{connector_id}", { connector_id: connectorId }),
  mcpPolicy: () => backend.getLoose("/api/v1/connectors/mcp/policy").then(parsedAs("GET /api/v1/connectors/mcp/policy", mcpPolicySchema)),
  /** Connects once and lists the tools; a saved server's `connector_id` lets its masked secrets stand for the stored ones. Every failure is the same sentence (server_test_route.go). */
  testMcp: (config: McpServerWrite & { connector_id?: number }) => backend.postLoose("/api/v1/connectors/mcp/test", {}, config).then(parsedAs("POST /api/v1/connectors/mcp/test", mcpTestSchema)),

  // Agent permissions: every tool runs without asking unless the person marks
  // it "ask first" (soloclef_api/internal/agentrules); a connected app's tool
  // carries its connection.
  agentTools: () => backend.get("/api/v1/agent/permissions/tools"),
  setAskFirst: (choice: AskFirstChoice) => backend.put("/api/v1/agent/permissions/ask-first", {}, choice),

  // Administrators (More → Admin: the server's superusers)
  modelProviders: () => backend.get("/api/v1/model-providers"),
  setConnectionEnabled: (connectionId: number, enabled: boolean) => backend.put("/api/v1/model-connections/{connection_id}", { connection_id: connectionId }, { enabled }),
  deleteConnection: (connectionId: number) => backend.delete("/api/v1/model-connections/{connection_id}", { connection_id: connectionId }),
};
