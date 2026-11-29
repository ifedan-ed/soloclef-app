// The first step of Connect your agent, as the website's AgentKeyStep does it
// (soloclef_web/components/mcp/agent-key-step.tsx): one button that makes an
// API key for the agent and, when the account's API access is off, turns it
// on in the same tap. A key is refused while access is off (internal/
// principal's gate), so a key made without it would be useless and the
// button promises both. Pure, so the order is tested without a screen.
import type { Schemas } from "../../lib/api/typed";

/**
 * The name a key made here is listed under in API access: the day it was
 * made, so a person can tell agent keys apart and delete one. The web's
 * words; Hermes has DateTimeFormat, which is all this needs.
 */
export function agentKeyLabel(now: Date, locale?: string): string {
  return `Agent key, ${new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(now)}`;
}

/** What the button says: both steps when access is off, since it does both. */
export function agentKeyButtonLabel(accessOn: boolean): string {
  return accessOn ? "Create key" : "Turn on and create key";
}

export type AgentKeySteps = {
  /** The account's API access now (users.api_access_enabled). */
  accessOn: boolean;
  /** PATCH /api/v1/users/me/settings { api_access_enabled: true }. */
  enableAccess: () => Promise<unknown>;
  /** POST /api/v1/pats. */
  createKey: (body: Schemas["PATCreate"]) => Promise<Schemas["PATCreated"]>;
  now?: Date;
  locale?: string;
};

/**
 * Access first, then the key: if turning access on fails, no key is made
 * that could never be used; if the key fails, access stays on, which is what
 * the person asked for and harmless without a key. Never expires, as the
 * web's agent key does not (expires_in_days left out). All access, said
 * outright as the web says it: the agent setup's steps assume the whole
 * account, and a narrower key is made in API access (CreateKeySheet).
 */
export async function createAgentKey({ accessOn, enableAccess, createKey, now = new Date(), locale }: AgentKeySteps): Promise<Schemas["PATCreated"]> {
  if (!accessOn) await enableAccess();
  return createKey({ label: agentKeyLabel(now, locale), access: "all", tools: [] });
}
