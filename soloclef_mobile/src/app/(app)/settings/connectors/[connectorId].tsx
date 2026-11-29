// One kind of connector (plan §2.7): google-drive, nextcloud, mail, exa,
// tavily, browserbase or mcp (the MCP servers list; one server is
// connectors/mcp/[serverId]).
import { useLocalSearchParams } from "expo-router";

import { DriveConnectorScreen } from "@/features/settings/connectors/DriveConnectorScreen";
import { MailConnectorScreen } from "@/features/settings/connectors/MailConnectorScreen";
import { McpServersScreen } from "@/features/settings/connectors/McpServersScreen";
import { NextcloudConnectorScreen } from "@/features/settings/connectors/NextcloudConnectorScreen";
import { UnknownConnectorScreen } from "@/features/settings/connectors/UnknownConnectorScreen";
import { WebKeyScreen } from "@/features/settings/connectors/WebKeyScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function ConnectorRoute() {
  const { connectorId } = useLocalSearchParams<{ connectorId: string }>();
  switch (connectorId) {
    case "google-drive":
      return <DriveConnectorScreen />;
    case "nextcloud":
      return <NextcloudConnectorScreen />;
    case "mail":
      return <MailConnectorScreen />;
    case "mcp":
      return <McpServersScreen />;
    case "exa":
    case "tavily":
    case "browserbase":
      return <WebKeyScreen provider={connectorId} />;
    default:
      return <UnknownConnectorScreen id={String(connectorId ?? "")} />;
  }
}
