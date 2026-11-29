// One connector type's connections on this account (plan §2.7): every
// member's that is on here, each with whose it is, and the owner's
// Enabled switch.
import { useLocalSearchParams } from "expo-router";

import { ConnectorAccountsScreen } from "@/features/settings/connectors/ConnectorAccountsScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function Route() {
  const { type } = useLocalSearchParams<{ type: string }>();
  return <ConnectorAccountsScreen type={String(type ?? "")} />;
}
