// The web's own rules for the settings screens, copied so the phone decides
// exactly as the website does: a public link's address, the instructions
// limit and lint wording, what a model can do, how a connection's switch and
// an MCP server address are judged. Every
// row is the account's own, so nothing here asks who may do what.
import { known } from "../../lib/api/openEnum";

// ----------------------------------------------------------- public links

/** The URL a person opens (features/public-sharing/lib/public-link-url.ts). */
export function publicLinkUrl(origin: string, shareToken: string): string {
  return `${origin.replace(/\/$/, "")}/public/${shareToken}`;
}

// ------------------------------------------------------------ instructions

/** Mirrors InstructionsMaxLength in the server (internal/accountprofile/settings.go). docs/limits.md, "Mirrored from the server". */
export const MAX_INSTRUCTIONS_CHARS = 4000;

export type LintCode = "citations" | "outside_knowledge" | "safety" | "prompt_injection";

const LINT_MESSAGES: Record<LintCode, string> = {
  citations: "This looks like it turns citations off. Answers will still cite their sources; this part will be ignored.",
  outside_knowledge: "This looks like it asks for answers beyond the sources. Answers stay grounded in the sources; this part will be ignored.",
  safety: "This looks like it changes safety behaviour. Safety rules always apply; this part will be ignored.",
  prompt_injection: "This looks like an attempt to override or reveal the assistant's rules. It will be treated as plain text and ignored.",
};

/** The warning for a lint code; a code this build does not know (the server added one) gets a plain sentence. */
export function lintMessage(code: string): string {
  return known(LINT_MESSAGES, code) ?? "This part of your instructions will be ignored.";
}

/** What is saved: trimmed, empty when blank. */
export function savedInstructions(text: string): string {
  return text.trim();
}

export function isOverLimit(text: string): boolean {
  return savedInstructions(text).length > MAX_INSTRUCTIONS_CHARS;
}

// -------------------------------------------------------- models and roles

export type ModelCapability = "chat" | "vision" | "image_gen";

const CAPABILITY_FIELDS = { chat: "supports_chat", vision: "supports_image_input", image_gen: "supports_image_generation" } as const;

export type ModelLike = {
  model_id: string;
  display_name?: string | null;
  supports_chat?: boolean | null;
  supports_image_input?: boolean | null;
  supports_image_generation?: boolean | null;
  capabilities_override?: Record<string, unknown>;
  billing_tier?: string | null;
};

/** Connections whose models may be offered: a switched-off connection keeps its models' own flags (components/settings/model-connections/model-utils.ts). */
export function usableConnections<T extends { enabled?: boolean }>(connections: T[]): T[] {
  return connections.filter((connection) => connection.enabled !== false);
}

export function modelLabel(model: ModelLike): string {
  return model.display_name || model.model_id;
}

export function isPremiumModel(model: { billing_tier?: string | null }): boolean {
  return model.billing_tier?.toLowerCase() === "premium";
}

/** The short tag beside a model: "Premium", nothing for a shared model, else its provider's name. */
export function modelTag(model: { billing_tier?: string | null }, connection: { scope?: string | null; provider: string }, providerName: (provider: string) => string): string | null {
  if (isPremiumModel(model)) return "Premium";
  if (connection.scope === "GLOBAL") return null;
  return providerName(connection.provider);
}

export function capability(model: ModelLike, key: ModelCapability): boolean {
  const field = CAPABILITY_FIELDS[key];
  const overrides = model.capabilities_override;
  if (overrides && field in overrides) return Boolean(overrides[field]);
  if (overrides && key in overrides) return Boolean(overrides[key]);
  return Boolean(model[field]);
}

/** The provider names the web shows (components/settings/model-connections/provider-metadata.tsx). */
const PROVIDER_NAMES: Record<string, string> = {
  anthropic: "Claude",
  azure: "Azure OpenAI",
  bedrock: "Amazon Bedrock",
  lm_studio: "LM Studio",
  ollama_chat: "Ollama",
  openai: "GPT",
  openai_compatible: "OpenAI-Compatible",
  openai_compatible_raw: "OpenAI-Compatible Raw",
  openrouter: "OpenRouter",
  requesty: "Requesty",
  vertex_ai: "Gemini",
};

export function providerName(provider: string): string {
  if (PROVIDER_NAMES[provider]) return PROVIDER_NAMES[provider];
  const fallback = provider
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
  return fallback || provider;
}

// ----------------------------------------------------------------- logs

/** The web's success rate: successful logs over all, as a whole percentage (logs/(manage)/page.tsx). */
export function successRate(summary: { total_logs: number; by_status: Record<string, number> }): number {
  return summary.total_logs > 0 ? Math.round(((summary.by_status.SUCCESS || 0) / summary.total_logs) * 100) : 0;
}

export const LOG_LEVELS = ["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] as const;
export const LOG_STATUSES = ["IN_PROGRESS", "SUCCESS", "FAILED"] as const;

// ------------------------------------------------------------ connectors

export type ConnectorKind = "GOOGLE_DRIVE_CONNECTOR" | "NEXTCLOUD_CONNECTOR" | "EMAIL_IMAP_CONNECTOR" | "MCP_CONNECTOR" | "WEBCRAWLER_CONNECTOR";

/** The web's catalog titles (connector-popup/constants/connector-constants.ts). */
export const CONNECTOR_TITLES: Record<string, string> = {
  GOOGLE_DRIVE_CONNECTOR: "Google Drive",
  // Shown as Hearth: the files server people connect is Hearth (it speaks
  // Nextcloud's protocols, so a Nextcloud server works the same). The id
  // and the API keep the protocol's name, NEXTCLOUD_*, which nobody sees.
  NEXTCLOUD_CONNECTOR: "Hearth (WebDAV) connection",
  EMAIL_IMAP_CONNECTOR: "Mail",
  MCP_CONNECTOR: "MCP servers",
  WEBCRAWLER_CONNECTOR: "Web Pages",
};

export function connectorTitle(connectorType: string): string {
  return CONNECTOR_TITLES[connectorType] ?? connectorType;
}

/** The connection fields the "Your connectors" rules read (SearchSourceConnectorRead). */
type ConnectionLike = { connector_type: string; config?: Record<string, unknown> | null; enabled?: boolean | null };

/**
 * Whether a connection is on (its own `enabled`, switched with PUT
 * .../{id}/enabled): every connection is the account's, so there is one
 * switch per connection and nothing per place it is used.
 */
export function isEnabled(connector: Pick<ConnectionLike, "enabled">): boolean {
  return connector.enabled !== false;
}

/** The switch's one name, wherever its state shows (the web's enablement/enabled-switch.tsx). */
export const ENABLED_LABEL = "Enabled";

/** A mail (IMAP) connection whose last mailbox was removed keeps its row but connects nothing, so the lists leave it out (connector-constants.ts). */
export function connectsNothing(connector: ConnectionLike): boolean {
  const accounts = connector.config?.accounts;
  return connector.connector_type === "EMAIL_IMAP_CONNECTOR" && Array.isArray(accounts) && accounts.length === 0;
}

export type ConnectorTypeRow<T> = { type: string; title: string; connectors: T[]; accountCount: number; enabledCount: number };

/** One row per connected connector type (several accounts collapsed), titled and sorted as the web's rail (connector-constants.ts). */
export function groupConnectorsByType<T extends ConnectionLike>(connectors: T[]): ConnectorTypeRow<T>[] {
  const byType = new Map<string, T[]>();
  for (const c of connectors) {
    if (connectsNothing(c)) continue;
    const arr = byType.get(c.connector_type) ?? [];
    arr.push(c);
    byType.set(c.connector_type, arr);
  }
  return [...byType.entries()]
    .map(([type, list]) => ({ type, title: connectorTitle(type), connectors: list, accountCount: list.length, enabledCount: list.filter(isEnabled).length }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

/**
 * The mark at the end of a "Your connectors" row, most important first
 * (your-connectors/connector-row-status.tsx, without the indexing health,
 * which the web reads from its status inbox): "Off" when none is on,
 * "N of M on" when some are off, the count when there are several, else none.
 */
export function connectorRowMark(row: Pick<ConnectorTypeRow<unknown>, "accountCount" | "enabledCount">): string | null {
  if (row.enabledCount === 0) return "Off";
  if (row.enabledCount < row.accountCount) return `${row.enabledCount} of ${row.accountCount} on`;
  if (row.accountCount > 1) return String(row.accountCount);
  return null;
}

/** Whether a card shows "Last indexed" / "Never indexed": not for a live (MCP) connection, and not for mail, which is read when asked and never indexed (account-card.ts). */
export function showsIndexedLine(connector: Pick<ConnectionLike, "connector_type" | "config">): boolean {
  if (connector.config?.server_config) return false;
  return connector.connector_type !== "EMAIL_IMAP_CONNECTOR";
}

/**
 * Where tapping a "Your connectors" row goes (use-connector-dialog.ts): MCP
 * servers to their own list; one connection straight to its page; several
 * to the accounts list, where each one's switch is.
 */
export function rowDestination(row: Pick<ConnectorTypeRow<ConnectionLike>, "type" | "connectors">): "mcp" | "page" | "accounts" {
  if (row.type === "MCP_CONNECTOR") return "mcp";
  if (row.connectors.length === 1) return "page";
  return "accounts";
}

/** What a connection's page offers and how it words Disconnect (connector-configs/views/edit-view-actions.ts). */
export type EditViewActions = { canSave: boolean; canDisconnect: boolean; disconnectWarning: string; subtitle: string; mailboxesNote: string | null };

export const EMAIL_MAILBOXES_NOTE = "Mailboxes are added and removed under Connectors, Mail.";

export function editViewActions(connector: ConnectionLike & { is_indexable?: boolean | null }, { hasSettingsPanel, hasVisionToggle }: { hasSettingsPanel: boolean; hasVisionToggle: boolean }): EditViewActions {
  const isLive = Boolean(connector.config?.server_config);
  const isEmail = connector.connector_type === "EMAIL_IMAP_CONNECTOR";
  const canSave = !isLive && (hasSettingsPanel || !!connector.is_indexable || hasVisionToggle);
  const canDisconnect = !isEmail;
  const disconnectWarning = isLive
    ? "Your agent will lose access to this service"
    : connector.connector_type === "NEXTCLOUD_CONNECTOR"
      ? "This disconnects Hearth. Files you already added stay."
      : connector.connector_type === "GOOGLE_DRIVE_CONNECTOR"
        ? "This disconnects Google Drive. Files you already added stay."
        : "This disconnects it and deletes the documents it brought in.";
  const subtitle = isLive ? "Manage your connected account" : isEmail ? "Whether your chats and automations can read your mail" : "Manage your connector settings and sync configuration";
  return { canSave, canDisconnect, disconnectWarning, subtitle, mailboxesNote: isEmail ? EMAIL_MAILBOXES_NOTE : null };
}

/** The part after " - " of "Google Drive - john@example.com" (tabs/all-connectors-tab.tsx). */
export function connectorDisplayName(fullName: string): string {
  const separatorIndex = fullName.indexOf(" - ");
  return separatorIndex !== -1 ? fullName.substring(separatorIndex + 3) : fullName;
}

/**
 * Who provided an MCP server (the web's lib/mcp/server-origin.ts), read from
 * the connection's own config as GET /api/v1/search-source-connectors shows
 * it (`server_origin`, soloclef_api/internal/searchconnectors public_config.go):
 * the MCP routes' `server_config` never carries it. A server an administrator
 * added (or one from before the split, which has no marker) is a site
 * server, held to the allowed list; a person's own may use any public https
 * address. The API enforces both.
 */
export type McpServerOrigin = "site" | "member";

export function mcpServerOrigin(connectionConfig: unknown): McpServerOrigin {
  const value = connectionConfig && typeof connectionConfig === "object" ? (connectionConfig as Record<string, unknown>).server_origin : undefined;
  return value === "member" ? "member" : "site";
}

/**
 * Whether the server last refused its key: the chat marks the connection
 * `auth_expired` when the server answers 401 (soloclef_assistant/mcptools
 * MarkAuthExpired), so the page asks for the key again.
 */
export function mcpKeyRefused(connectionConfig: unknown): boolean {
  return !!connectionConfig && typeof connectionConfig === "object" && (connectionConfig as Record<string, unknown>).auth_expired === true;
}

/** The address rule, in the words the add and edit forms show. */
export function mcpAddressRule(allowListApplies: boolean): string {
  return allowListApplies ? "on the allowed list" : "a public address";
}

/** The two transports the API takes (server_settings.go: "http" and "stdio" are refused). */
export type McpTransport = "streamable-http" | "sse";
/**
 * How the server is signed in to, as the API takes it (readAuth): exactly
 * one kind and its own fields. A secret the API sent masked ("••••…") and
 * sent back unchanged keeps the stored one.
 */
export type McpAuthWrite =
  | { type: "none" }
  | { type: "header"; header_name: string; value: string }
  | { type: "bearer"; token: string }
  | { type: "oauth"; client_id?: string; client_secret?: string };
/** A server's settings in the shape the create, update and test routes take. */
export type McpServerWrite = { url: string; transport: McpTransport; auth: McpAuthWrite; headers: Record<string, string> };

/**
 * A server's read `auth` (server_public.go publicStored) as the write it
 * stands for: the read adds what only describes the server (OAuth's
 * `authorized`, `authorization_server`, `dynamic_registration`), which the
 * write refuses as unknown settings, and null where nothing is stored. An
 * unknown kind is null: a write guessed from it would save something nobody chose.
 */
export function authForWrite(auth: unknown): McpAuthWrite | null {
  if (!auth || typeof auth !== "object") return null;
  const a = auth as Record<string, unknown>;
  const text = (key: string) => (typeof a[key] === "string" ? (a[key] as string) : undefined);
  switch (a.type) {
    case "none":
      return { type: "none" };
    case "header":
      return { type: "header", header_name: text("header_name") ?? "", value: text("value") ?? "" };
    case "bearer":
      return { type: "bearer", token: text("token") ?? "" };
    case "oauth": {
      const out: McpAuthWrite = { type: "oauth" };
      if (text("client_id")) out.client_id = text("client_id");
      if (text("client_secret")) out.client_secret = text("client_secret");
      return out;
    }
    default:
      return null;
  }
}

/**
 * Parses a pasted MCP server configuration: one object, https only, no
 * local (stdio) servers, a transport the API takes. Its sign-in is its
 * `auth` when it has one (the API's own shape); otherwise an
 * "Authorization: Bearer …" header, the form most servers document, becomes
 * a bearer token (the API refuses the same header given twice), and any other
 * header stays an extra header with no sign-in.
 */
export function parseMcpConfig(configJson: string): { config: McpServerWrite | null; name?: string; error: string | null } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(configJson);
  } catch (error) {
    return { config: null, error: error instanceof Error ? error.message : "Invalid JSON" };
  }
  if (Array.isArray(parsed)) return { config: null, error: "Please provide a single server configuration object, not an array" };
  if (!parsed || typeof parsed !== "object") return { config: null, error: "Please provide a server configuration object" };
  const object = parsed as Record<string, unknown>;
  if ("command" in object || object.transport === "stdio") return { config: null, error: "Local (stdio) MCP servers are not supported. Use a remote https server URL." };
  const url = typeof object.url === "string" ? object.url : "";
  const urlError = mcpUrlError(url);
  if (urlError) return { config: null, error: urlError };
  const headers: Record<string, string> = {};
  if (object.headers !== undefined) {
    if (!object.headers || typeof object.headers !== "object" || Array.isArray(object.headers)) return { config: null, error: "The 'headers' field must be an object of header names and values" };
    for (const [key, value] of Object.entries(object.headers as Record<string, unknown>)) {
      if (typeof value !== "string") return { config: null, error: `The 'headers.${key}' field must be a string` };
      headers[key] = value;
    }
  }
  const transport = object.transport === undefined ? "streamable-http" : object.transport;
  if (transport !== "streamable-http" && transport !== "sse") return { config: null, error: "The 'transport' field must be streamable-http or sse" };
  let auth: McpAuthWrite;
  if (object.auth !== undefined) {
    const given = authForWrite(object.auth);
    if (!given) return { config: null, error: "The 'auth' field must have a type: none, header, bearer or oauth" };
    auth = given;
  } else {
    const authorization = Object.keys(headers).find((key) => key.toLowerCase() === "authorization");
    const bearer = authorization ? /^Bearer\s+(\S.*)$/i.exec(headers[authorization].trim()) : null;
    if (authorization && bearer) {
      auth = { type: "bearer", token: bearer[1] };
      delete headers[authorization];
    } else {
      auth = { type: "none" };
    }
  }
  const name = typeof object.name === "string" && object.name.trim() ? object.name.trim() : undefined;
  return { config: { url, transport, auth, headers }, name, error: null };
}

/** Why a server address is refused: the web's "URL must be a valid URL" and "must start with https://". */
export function mcpUrlError(url: string): string | null {
  if (!url.trim()) return "The 'url' field is required";
  try {
    new URL(url);
  } catch {
    return "URL must be a valid URL";
  }
  if (!url.startsWith("https://")) return "The server URL must start with https://";
  return null;
}

/** An example to paste, written as most servers document theirs (its bearer header becomes the sign-in). */
export const MCP_EXAMPLE_CONFIG = JSON.stringify({ name: "My Remote MCP Server", url: "https://mcp.example.com/mcp", headers: { Authorization: "Bearer your_api_key_here" }, transport: "streamable-http" }, null, 2);

