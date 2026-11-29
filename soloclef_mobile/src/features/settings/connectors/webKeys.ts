// Exa, Tavily and Browserbase (the website's Web cards): built in. The
// server may have a key of its own for each, which is never shown; the
// person may add their own (Browserbase with its project), checked with the
// provider before it is saved, and chooses which one their account uses.
// Pure rules, so the screen's words and choices are tested without it.
import type { IconName } from "../../../ui/Icon";
import type { WebKey, WebKeyChoice } from "../api";

/**
 * The three, in the website's order. The document's own type is open to a
 * value a newer server adds; the screens know these three.
 */
export const WEB_KEY_PROVIDERS = ["exa", "tavily", "browserbase"] as const;
export type WebKeyProvider = (typeof WEB_KEY_PROVIDERS)[number];

export type WebKeyInfo = {
  title: string;
  icon: IconName;
  /** Where the person makes a key at the provider. */
  keyPage: string;
  /** Browserbase's sessions are opened in a project, which it asks for too. */
  needsProject: boolean;
};

export const WEB_KEY_INFO: Record<WebKeyProvider, WebKeyInfo> = {
  exa: { title: "Exa", icon: "search", keyPage: "https://dashboard.exa.ai/api-keys", needsProject: false },
  tavily: { title: "Tavily", icon: "search", keyPage: "https://app.tavily.com/home", needsProject: false },
  browserbase: { title: "Browserbase", icon: "globe", keyPage: "https://www.browserbase.com/settings", needsProject: true },
};

export function isWebKeyProvider(value: string): value is WebKeyProvider {
  return (WEB_KEY_PROVIDERS as readonly string[]).includes(value);
}

/** The card's one line: whose key is used, or none. */
export function webKeyLine(row: WebKey): string {
  if (row.uses === "server") return "This server's key";
  if (row.uses === "own" && row.own_key) return `Your key ${row.own_key.key_mask}`;
  return "Not set up";
}

/**
 * The choice the page opens on: the key in use; else the person's own when
 * they have one (kept with a choice of a server key the server no longer
 * has) or when the server has none (to be added); else the server's.
 */
export function webKeyChoice(row: WebKey): WebKeyChoice {
  if (row.uses) return row.uses;
  if (row.own_key || !row.server_key) return "own";
  return "server";
}

/**
 * What picking a choice does: store it, when the key chosen is there and is
 * not already the one used; or only show the form, for "My own key" before
 * one is added (adding it chooses it).
 */
export function pickEffect(row: WebKey, picked: WebKeyChoice): "store" | "form" | "nothing" {
  if (picked === "own" && !row.own_key) return "form";
  if (picked === row.uses) return "nothing";
  return "store";
}
