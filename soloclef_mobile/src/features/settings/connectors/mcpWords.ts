// Words for an MCP server's row and page: its host, who provided it, how
// it is signed in to, and the headers with their values as the server masks
// them.
import { mcpServerOrigin } from "../rules";

/** "mcp.example.com" from the server's address, or the address itself when it isn't one. */
export function serverHost(url: unknown): string {
  if (typeof url !== "string" || !url) return "No address";
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/**
 * "Your server" (a person's own, with their key) or "Site server" (an
 * administrator's, on the allowed list), from the connection's config
 * (rules.ts mcpServerOrigin); null while that config is not known, so no
 * pill is guessed.
 */
export function serverOriginLabel(connectionConfig: unknown): string | null {
  if (connectionConfig === undefined) return null;
  return mcpServerOrigin(connectionConfig) === "member" ? "Your server" : "Site server";
}

/**
 * How the server is signed in to, in a line, from its read `auth`
 * (server_public.go publicStored): the key as the API masks it, an OAuth
 * server as whether anyone has signed in.
 */
export function authLine(auth: unknown): string {
  const a = auth && typeof auth === "object" ? (auth as Record<string, unknown>) : {};
  switch (a.type) {
    case "none":
      return "No sign-in";
    case "header":
      return `API key in ${typeof a.header_name === "string" ? a.header_name : "a header"}: ${typeof a.value === "string" ? a.value : "••••"}`;
    case "bearer":
      return `Bearer token: ${typeof a.token === "string" ? a.token : "••••"}`;
    case "oauth":
      return a.authorized === true ? "OAuth: signed in" : "OAuth: not signed in yet. Sign in on the website.";
    default:
      return "Sign-in not known";
  }
}

/** The header names, with their values as the server sends them (masked: "••••" and the last four). */
export function headerLines(headers: unknown): { name: string; value: string }[] {
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) return [];
  return Object.entries(headers as Record<string, unknown>).map(([name, value]) => ({ name, value: typeof value === "string" ? value : String(value) }));
}

/** Whether a header value is the server's mask rather than a key typed here. */
export function isMaskedValue(value: string): boolean {
  return /^•+/.test(value);
}
