// Where each connector type's page is, and its icon: More → Settings → Connectors
// → google-drive, nextcloud, mail, exa, tavily, browserbase or mcp
// (app/(app)/settings/connectors/[connectorId].tsx), and one type's
// connections at accounts/[type].
import type { Href } from "expo-router";

import type { IconName } from "../../../ui/Icon";

export type ConnectorPage = "google-drive" | "nextcloud" | "mail" | "exa" | "tavily" | "browserbase" | "mcp";

export const CONNECTOR_PAGE: Record<string, ConnectorPage> = { GOOGLE_DRIVE_CONNECTOR: "google-drive", NEXTCLOUD_CONNECTOR: "nextcloud", EMAIL_IMAP_CONNECTOR: "mail", MCP_CONNECTOR: "mcp" };

export const CONNECTOR_ICON: Record<string, IconName> = { GOOGLE_DRIVE_CONNECTOR: "drive", NEXTCLOUD_CONNECTOR: "cloud", EMAIL_IMAP_CONNECTOR: "mail", MCP_CONNECTOR: "server", WEBCRAWLER_CONNECTOR: "globe" };

export function connectorHref(page: ConnectorPage): Href {
  return { pathname: "/settings/connectors/[connectorId]", params: { connectorId: page } };
}

/** One connector type's connections on this account (ConnectorAccountsScreen). */
export function connectorAccountsHref(type: string): Href {
  return { pathname: "/settings/connectors/accounts/[type]", params: { type } };
}
