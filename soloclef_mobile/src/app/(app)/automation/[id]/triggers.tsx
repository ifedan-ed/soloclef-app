import { useLocalSearchParams } from "expo-router";

import { TriggersScreen } from "@/features/automations/TriggersScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function AutomationTriggersPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TriggersScreen automationId={Number(id)} />;
}
