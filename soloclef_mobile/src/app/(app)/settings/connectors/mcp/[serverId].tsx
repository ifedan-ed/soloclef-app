// One MCP server (plan §2.7).
import { McpServerScreen } from "@/features/settings/connectors/McpServerScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function Route() {
  return <McpServerScreen />;
}
