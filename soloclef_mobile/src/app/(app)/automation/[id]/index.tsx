import { useLocalSearchParams } from "expo-router";

import { AutomationScreen } from "@/features/automations/AutomationScreen";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function AutomationPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AutomationScreen automationId={Number(id)} />;
}
